/* js/enheter.js — Breveden (värmepumpen i gäststugan), diskmaskinen och
 * bergvärmepumpen (v967).
 *
 * Filen innehåller BARA funktionsdeklarationer. Konstanter, tillstånd och allt
 * som körs direkt vid laddning ligger i js/start.js, som laddas sist, under
 * rubriken [enheter.js]. En funktion går att anropa oavsett vilken fil den står
 * i, men kod som körs vid laddning kan här anropa en funktion i en fil som inte
 * hunnit laddas. Lägg den därför aldrig här.
 */

/* ===== Breveden — värmepumpen i gäststugan =====
   HomeyScriptet "breveden" äger all bedömning. Dashboarden läser variabeln,
   triggar rätt flow och visar tillståndet. Trycket blockeras ALDRIG här, inte
   ens när nastaLage är 'ok' — då svarar skriptet med en push, och det är
   avsiktligt att den vägen går genom Homey. */

/* ===== BREVEDEN: HELA AC:N I EN RUTA =====
   Knappen startade och stoppade genom HomeyScriptet och det var allt. Nu
   öppnar den en ruta där allt går att ställa, med skriptets gamla beteende
   kvar som en av snabbknapparna.

   INGA LÄGESLISTOR SKRIVNA FÖR HAND. Enheten (Attefall, MELCloud) rapporterar
   själv vilka lägen, fläktsteg och spjällägen den har, och listorna skiljer
   sig mellan modeller. De läses därför ur enhetens egen capability vid
   ritning. Saknas listan ritas inga knappar för just den — ett värde jag inte
   kan belägga ska inte se ut som ett val.

   SKRIPTET ÄGER FORTFARANDE AUTOMATIKEN. Ett manuellt läge kan skrivas över
   nästa gång breveden-skriptet kör; det står i rutans infotext. Dashboarden
   har medvetet ingen egen bedömning av om kyla eller värme behövs. */
function brvDev(){return _acId||DEV.attefall;}
/* v876: vilken AC fjärrkontrollen styr just nu (AC_ENH i start.js). */
function acCfg(){return (typeof AC_ENH!=='undefined'&&AC_ENH[brvDev()])||{lage:'thermostat_mode',flakt:'fan_speed',snabb:BRV_SNABB,spjall:true,hist:'t_breveden',namn:'Breveden',zk:'breveden',skript:true};}
function openAc(id){
  if(_suppressClick){_suppressClick=false;return;}
  _acId=id||DEV.attefall;_brvMer=false;_brvUtkast=null;_brvFel=null;
  openDetail('ac');}
function brvCapObj(c){
  var d=DATA[brvDev()];
  return (d&&d.capabilitiesObj&&d.capabilitiesObj[c])?d.capabilitiesObj[c]:null;
}
/* Uppräkningsvärden ur enheten. Homey lämnar dem som values:[{id,title}], men
   fältet har hetat olika i olika versioner, så båda formerna tas emot. */
function brvVal(c){
  var o=brvCapObj(c);
  var v=o&&(o.values||o.options);
  if(!Array.isArray(v)||!v.length)return null;
  var ut=[];
  for(var i=0;i<v.length;i++){
    var x=v[i];
    if(x&&typeof x==='object'){if(x.id!=null)ut.push({id:x.id,namn:x.title||x.label||String(x.id)});}
    else if(x!=null)ut.push({id:x,namn:String(x)});
  }
  return ut.length?ut:null;
}
/* Talvärden med få steg (fläkten) ritas också som knappar. Är steget så fint
   att det blir ett dussin knappar duger de inte som knapprad. */
function brvNumVal(c){
  var o=brvCapObj(c);
  if(!o||o.type!=='number')return null;
  var mn=(o.min!=null)?o.min:null, mx=(o.max!=null)?o.max:null, st=o.step||1;
  if(mn==null||mx==null||!(mx>mn)||!(st>0))return null;
  if((mx-mn)/st>9)return null;
  var ut=[];
  for(var v=mn;v<=mx+1e-9;v+=st)ut.push({id:Math.round(v*1000)/1000,namn:String(Math.round(v*1000)/1000)});
  return ut;
}
function brvLageNamn(id){
  var v=brvVal(acCfg().lage);
  if(v)for(var i=0;i<v.length;i++)if(v[i].id===id)return acModeSv(id,true)||v[i].namn;
  return acModeSv(id,true);
}
function brvHarLage(id){
  var v=brvVal(acCfg().lage);
  if(!v)return true;                  /* listan okänd – hindra inte */
  for(var i=0;i<v.length;i++)if(v[i].id===id)return true;
  return false;
}
/* (Före v682: Auto och Håll 21 delade läge.) Regeln är kvar för det fall att två val delar läge. Utan den hade båda lyst så fort
   auto-läget var på med 21 inställt, och då säger markeringen ingenting. */
function brvSnabbPa(q,acOn,acMode,acTgt){
  if(q.av)return acOn===false;
  if(acOn!==true||acMode!==q.lage)return false;
  if(q.temp!=null)return acTgt===q.temp;
  var SN=acCfg().snabb||[];
  for(var i=0;i<SN.length;i++){
    var o=SN[i];
    if(o!==q&&o.lage===q.lage&&o.temp!=null&&acTgt===o.temp)return false;
  }
  return true;
}
function brvSnabbLista(){
  var ut=[],SN=acCfg().snabb||[];
  for(var i=0;i<SN.length;i++){
    var q=SN[i];
    if(q.lage&&!brvHarLage(q.lage))continue;
    ut.push(q);
  }
  return ut;
}
function brvMerTog(){_brvMer=!_brvMer;brvPopRita();}
async function brvSnabb(k){
  var q=null,SN=acCfg().snabb||[];
  for(var i=0;i<SN.length;i++)if(SN[i].k===k)q=SN[i];
  if(!q)return;
  if(q.av){await brvSkriv([['onoff',false]]);return;}
  var steg=[];
  if(q.lage)steg.push([acCfg().lage,q.lage]);
  if(q.temp!=null)steg.push(['target_temperature',q.temp]);
  steg.push(['onoff',true]);
  await brvSkriv(steg);
}
/* Skriver en sekvens och läser tillbaka. homeyPut svarar inte med värdet, så
   det som visas direkt efteråt är optimistiskt — nästa hämtning rättar det. */
/* v1007 (Markus): DIREKT, SOM LAMPKNAPPARNA (v990). Det nya värdet visas när
   man trycker; skrivningen går sedan i kö (tryck i följd skrivs i ordning, inget
   tryck slängs). Ger Homey fel växlar det tillbaka direkt, och följer enheten
   inte inom VANTA_MS växlar vantaTillampa tillbaka vid nästa hämtning. */
function brvSkriv(steg){
  var id=brvDev();_brvFel=null;
  if(isDemo()){steg.forEach(function(s){rSpegla(id,s[0],s[1]);});brvPopRita();return Promise.resolve();}
  var ps=steg.map(function(s){return rForvanta(id,s[0],s[1]);});
  brvPopRita();
  _brvKo=_brvKo.then(async function(){
    try{
      for(var i=0;i<steg.length;i++){
        await homeyPut(id,steg[i][0],steg[i][1]);
        if(!ps[i])rSpegla(id,steg[i][0],steg[i][1]);
      }
    }catch(e){_brvFel=(e&&e.message)||'kunde inte nå Homey';
      ps.forEach(function(p){rForvantaAter(p);});brvPopRita();return;}
    vantaKoll();
    /* Skriptets logikvariabel läses om: den styr brickans läge och "Auto"-valet,
       och den vet inget om att vi just ställt om enheten för hand. */
    if(acCfg().skript)try{brvHamta();}catch(e){}
  });
  return _brvKo;
}
/* Löftet lämnas vidare, inte bara startas: annars går det inte att veta när
   skrivningen är klar — varken i ett prov eller i en framtida kedja. */
function brvSattLage(m){var L=acCfg().lage;return brvSkriv(m==='off'?[[L,'off']]:[[L,m],['onoff',true]]);}
function brvTempGr(){
  var o=brvCapObj('target_temperature');
  return {v:(o&&typeof o.value==='number')?o.value:null,st:(o&&o.step)||1,
    mn:(o&&o.min!=null)?o.min:10,mx:(o&&o.max!=null)?o.max:30};
}
function brvTempKlamp(v,g){return Math.max(g.mn,Math.min(g.mx,Math.round(v/g.st)*g.st));}
function brvUtkastText(v){return v==null?'Skickas när du trycker OK':'Nu '+num(v,0)+' \u00b0C \u2013 skickas när du trycker OK';}
function brvTempVisa(){
  var g=brvTempGr(),u=(_brvUtkast!=null)?_brvUtkast:g.v;
  var f=$('brv-tal-in'),ok=$('brv-ok'),mi=$('brv-minus'),pl=$('brv-plus');
  if(f&&document.activeElement!==f)f.value=(u==null?'':String(u));
  var andrat=(_brvUtkast!=null&&_brvUtkast!==g.v);
  if(ok){ok.disabled=!andrat||!!_brvSkriver;ok.classList.toggle('on',andrat);}
  var ut=$('brv-utkast');if(ut)ut.textContent=andrat?brvUtkastText(g.v):'';
  if(mi)mi.disabled=(u!=null&&u<=g.mn);
  if(pl)pl.disabled=(u!=null&&u>=g.mx);
}
function brvSattTemp(d){
  var g=brvTempGr(),u=(_brvUtkast!=null)?_brvUtkast:(g.v!=null?g.v:19);
  _brvUtkast=brvTempKlamp(Math.round((u+d*g.st)*10)/10,g);
  var f=$('brv-tal-in');if(f)f.value=String(_brvUtkast);
  brvTempVisa();
}
/* Inmatning i fältet. Kommatecken tas som decimaltecken; ett tomt eller
   ofullständigt fält lämnar utkastet orört tills det går att tolka. */
function brvTempIn(el){
  var t=String(el&&el.value||'').replace(',','.').trim();
  var g=brvTempGr(),ok=$('brv-ok'),x=Number(t);
  /* Utanför enhetens gränser (eller halvskrivet, som "2" på väg till "22")
     går inte att skicka. Inget klipps tyst — det som står är det som skickas. */
  if(!/^\d{1,2}(\.\d)?$/.test(t)||x<g.mn||x>g.mx){if(ok){ok.disabled=true;ok.classList.remove('on');}return;}
  _brvUtkast=x;brvTempVisa();
}
function brvTempOk(){
  var f=$('brv-tal-in'),g=brvTempGr();
  if(f){var t=String(f.value||'').replace(',','.').trim(),x=Number(t);
    /* Ett ogiltigt fält skickar ingenting — inte heller ett äldre utkast. */
    if(!/^\d{1,2}(\.\d)?$/.test(t)||x<g.mn||x>g.mx)return Promise.resolve();
    _brvUtkast=x;}
  if(_brvUtkast==null||_brvUtkast===g.v)return Promise.resolve();
  var v=brvTempKlamp(_brvUtkast,g);
  try{if(f&&f.blur)f.blur();}catch(e){}
  _brvUtkast=null;   /* v1007: det nya värdet står kvar direkt */
  return brvSkriv([['target_temperature',v]]);
}
function brvSattCap(c,v){return brvSkriv([[c,v]]);}

/* En pil från spjället. Två linjer: en bred genomskinlig att träffa med
   fingret, och en smal synlig. Spetsen ritas som en liten triangel. */
/* Längden klipps mot bildens kant. En fast längd räckte inte: de brantaste
   pilarna sköt ut ovanför och under ramen och kapades av svg:n. Nu slutar
   varje pil vid väggen, vilket dessutom läser som luft som fyller rummet. */
function brvNaKant(x0,y0,dx,dy,W,H,mar){
  var t=1e9;
  if(dx>1e-6)t=Math.min(t,(W-mar-x0)/dx);
  if(dx<-1e-6)t=Math.min(t,(mar-x0)/dx);
  if(dy>1e-6)t=Math.min(t,(H-mar-y0)/dy);
  if(dy<-1e-6)t=Math.min(t,(mar-y0)/dy);
  return t;
}
function brvPil(x0,y0,vinkel,maxlangd,pa,cid,id,W,H){
  var r=vinkel*Math.PI/180, dx=Math.sin(r), dy=-Math.cos(r);
  var langd=Math.max(34,Math.min(maxlangd,brvNaKant(x0,y0,dx,dy,W,H,11)));
  var ax=x0+dx*12, ay=y0+dy*12, bx=x0+dx*langd, by=y0+dy*langd;
  var col=pa?'var(--blue)':'var(--line)';
  var sp=6, px=bx-dx*sp, py=by-dy*sp, nx=-dy*sp*0.62, ny=dx*sp*0.62;
  return '<g class="tr" onclick="brvSattCap(\''+cid+'\',\''+id+'\')">'
    +'<line x1="'+x0.toFixed(1)+'" y1="'+y0.toFixed(1)+'" x2="'+bx.toFixed(1)+'" y2="'+by.toFixed(1)
      +'" stroke="transparent" stroke-width="26" stroke-linecap="round"/>'
    +'<line x1="'+ax.toFixed(1)+'" y1="'+ay.toFixed(1)+'" x2="'+px.toFixed(1)+'" y2="'+py.toFixed(1)
      +'" stroke="'+col+'" stroke-width="'+(pa?3:2)+'" stroke-linecap="round"/>'
    +'<path d="M'+bx.toFixed(1)+' '+by.toFixed(1)+' L'+(px+nx).toFixed(1)+' '+(py+ny).toFixed(1)
      +' L'+(px-nx).toFixed(1)+' '+(py-ny).toFixed(1)+' Z" fill="'+col+'"/></g>';
}
/* Inomhusdelen, sedd framifrån eller ovanifrån beroende på vridning. */
function brvEnhetRit(x,y,b,h){
  return '<rect x="'+x+'" y="'+y+'" width="'+b+'" height="'+h+'" rx="'+(h/2.6).toFixed(1)
    +'" fill="var(--inset)" stroke="var(--line)" stroke-width="1.5"/>'
    +'<line x1="'+(x+7)+'" y1="'+(y+h-5).toFixed(1)+'" x2="'+(x+b-7)+'" y2="'+(y+h-5).toFixed(1)
    +'" stroke="var(--line)" stroke-width="2" stroke-linecap="round"/>';
}
/* Bilden för ett spjäll. lodratt=true ger sidvy, annars vy uppifrån.
   Lägen som saknas i kartan hamnar i knappraden under bilden. */
function brvSpjallFig(cid,karta,lodratt,rubrik,ikon){
  var lista=brvVal(cid);
  if(!lista||!lista.length)return '';
  var vald=cap(brvDev(),cid);
  var pilar=[],ovriga=[],i;
  for(i=0;i<lista.length;i++){
    if(karta[lista[i].id]!=null)pilar.push(lista[i]);else ovriga.push(lista[i]);
  }
  var h='<div class="cfg-sec brv-sekh">'+icon(ikon)+'<span>'+esc(rubrik)+'</span></div>';
  if(pilar.length){
    var W=300,H=126,sv='<svg class="brv-fig" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+esc(rubrik)+'">';
    if(lodratt){
      /* Sidvy: enheten till vänster, luften ut åt höger. Pilvinkeln räknas
         från rakt upp, så 90 grader är rakt fram. */
      sv+=brvEnhetRit(10,44,64,34);
      for(i=0;i<pilar.length;i++)
        sv+=brvPil(78,61,90+karta[pilar[i].id],200,pilar[i].id===vald,cid,pilar[i].id,W,H);
    }else{
      /* Vy uppifrån: enheten överst, luften nedåt i rummet. */
      sv+=brvEnhetRit(105,8,90,26);
      for(i=0;i<pilar.length;i++)
        sv+=brvPil(150,38,180-karta[pilar[i].id],110,pilar[i].id===vald,cid,pilar[i].id,W,H);
    }
    h+=sv+'</svg>';
    var namn='';
    for(i=0;i<lista.length;i++)if(lista[i].id===vald)namn=lista[i].namn;
    h+='<div class="brv-figtxt">'+esc(namn||'\u2013')+'</div>';
  }
  if(ovriga.length)h+=brvKnappRad(cid,vald,ovriga);
  return h;
}
function brvPa(){var o=brvCapObj('onoff');return o?!!o.value:false;}
function brvTog(){return brvSkriv([['onoff',!brvPa()]]);}

/* Ritar om BARA rutans innehåll, inte hela vyn: att gå via openDetail hade
   rullat tillbaka till toppen mitt i en inställning. */
function brvPopRita(){
  try{
    if(_dlgWhich!=='ac')return;
    var b=$('dlg-body');
    if(b)fjkOmRita(b,brvPopHTML());   /* v1007: tryckfyllningen följer med */
  }catch(e){}
}
/* rahtml=true betyder att fmt lämnar färdig HTML (en ikon plus text) och inte
   ska escapas. Utan flaggan hade ikonens svg-taggar skrivits ut som text. */
function brvKnappRad(cap,vald,lista,fmt,rahtml){
  if(!lista||!lista.length)return '';
  var h='<div class="cfg-btns">';
  for(var i=0;i<lista.length;i++){
    var x=lista[i], pa=(x.id===vald);
    var txt=fmt?fmt(x):x.namn;
    h+='<button class="cfg-opt'+(pa?' on':'')+'" onclick="brvSattCap(\''+cap+'\','
      +(typeof x.id==='number'?x.id:('\''+String(x.id).replace(/'/g,'')+'\''))+')">'
      +(rahtml?txt:esc(txt))+'</button>';
  }
  return h+'</div>';
}
function brvPopHTML(){
  var ac=brvDev(),A=acCfg();
  var acT=cap(ac,'measure_temperature'),acTgt=cap(ac,'target_temperature'),
      acMode=cap(ac,A.lage),acOn=cap(ac,'onoff'),acFan=cap(ac,A.flakt),
      acPw=cap(ac,'measure_power'),acKwh=cap(ac,'meter_power'),
      acDag=cap(ac,'meter_power.daily'),acOut=cap(ac,'measure_temperature.outdoor');
  var B=brvState();
  /* v876: tillbaka till rummets popup, där AC-kortet ligger. */
  var h='<button class="ac-tbk" onclick="openDetail(\''+(A.zk||'breveden')+'\')">'+icon('arrow-left')+'<span>'+esc(A.namn||'Rummet')+'</span></button>';

  h+='<div class="dsec">Snabbval'
    +infoBlock('brvsnabb',(A.skript?'<b>Auto</b> startar enheten i dess eget auto-läge '
      +'med den temperatur som redan är inställd.<br>'
      +'<b>Värm 15</b> värmer till 15° och kyler aldrig.<br>'
      +'<b>Stäng av</b> stänger av enheten.<br><br>'
      +'Ett handpålagt läge kan skrivas över nästa gång breveden-skriptet kör. '
      +'Skriptet äger automatiken — dashboarden har med flit ingen egen bedömning.'
      :'<b>Kyla</b> och <b>Värme</b> startar enheten i det läget med den temperatur som redan är inställd. '
      +'<b>Stäng av</b> stänger av den. Enheten styrs med IR – Homey vet inte säkert vad den gör, '
      +'bara vad som senast skickades.'))
    +'</div>';
  var sn=brvSnabbLista();
  h+='<div class="brv-snabb">';
  for(var i=0;i<sn.length;i++){
    var q=sn[i];
    var pa=brvSnabbPa(q,acOn,acMode,acTgt);
    h+='<button class="brv-q'+(pa?' on':'')+'" onclick="brvSnabb(\''+q.k+'\')">'
      +icon(q.ic)+'<span>'+esc(q.lbl)+'</span></button>';
  }
  h+='</div>';
  /* v1007: ingen "Skickar…"-rad – knappen visar valet direkt, bara fel syns. */
  if(_brvFel)h+='<div class="brv-status brv-fel">Gick inte: '+esc(_brvFel)+'</div>';

  /* FRAMME: temperaturen. Den ändrar man ofta och den hör ihop med snabbvalen. */
  var tO=brvCapObj('target_temperature');
  if(tO){
    /* Knapparna gråas när enhetens egen gräns är nådd — ett tryck som ändå
       skickar samma värde ser ut som att ingenting händer. */
    var tmn=(tO.min!=null)?tO.min:10, tmx=(tO.max!=null)?tO.max:30;
    var tu=(_brvUtkast!=null)?_brvUtkast:acTgt, tAndrat=(_brvUtkast!=null&&_brvUtkast!==acTgt);
    h+='<div class="dsec">Inställd temperatur</div>'
      +'<div class="brv-temp">'
      +'<button class="brv-step" id="brv-minus"'+((tu!=null&&tu<=tmn)?' disabled':'')
      +' onclick="brvSattTemp(-1)">\u2212</button>'
      +'<label class="brv-falt"><input id="brv-tal-in" type="text" inputmode="decimal" maxlength="4" autocomplete="off"'
      +' value="'+(tu==null?'':esc(String(tu)))+'" oninput="brvTempIn(this)"'
      +' onkeydown="if(event.key===\'Enter\'){event.preventDefault();brvTempOk();}"'
      +' aria-label="Inställd temperatur"><span>\u00b0C</span></label>'
      +'<button class="brv-step" id="brv-plus"'+((tu!=null&&tu>=tmx)?' disabled':'')
      +' onclick="brvSattTemp(1)">+</button>'
      +'<button class="brv-ok'+(tAndrat?' on':'')+'" id="brv-ok"'+((!tAndrat||_brvSkriver)?' disabled':'')
      +' onclick="brvTempOk()">OK</button></div>'
      +'<div class="brv-utkast" id="brv-utkast">'+(tAndrat?brvUtkastText(acTgt):'')+'</div>';
  }

  /* HOPFÄLLT: på/av, läge, fläkt och spjäll. Byggs bara om enheten har något
     att visa — en tom "visa mer" är värre än ingen alls. */
  var doldt='';
  doldt+='<div class="cfg-sec">På eller av</div>'
    +'<div class="cfg-btns"><button class="cfg-opt'+(acOn===true?' on':'')
    +'" onclick="brvTog()">'+(acOn===true?'På':'Av')+'</button></div>';
  var lagen=brvVal(A.lage);
  if(lagen){
    doldt+='<div class="cfg-sec brv-sekh">'+icon('thermometer-simple')+'<span>Läge</span></div>'
      +brvKnappRad(A.lage,acMode,lagen,function(x){
         return (BRV_MODE_IC[x.id]?icon(BRV_MODE_IC[x.id]):'')+'<span>'
           +esc(acModeSv(x.id,true)||x.namn)+'</span>';},true);
  }
  var flakt=brvVal(A.flakt)||brvNumVal(A.flakt);
  if(flakt)doldt+='<div class="cfg-sec brv-sekh">'+icon('fan')+'<span>Fläkt</span></div>'
    +brvKnappRad(A.flakt,acFan,flakt);
  if(A.spjall){
    doldt+=brvSpjallFig('vertical',BRV_LOD,true,'Luftriktning lodrätt','arrow-up');
    doldt+=brvSpjallFig('horizontal',BRV_SID,false,'Luftriktning i sidled','wind');}
  if(doldt){
    var op=_brvMer?' open':'';
    h+='<button class="brv-mer'+op+'" id="brv-mer-btn" onclick="brvMerTog()">'
      +(_brvMer?'Visa mindre':'Visa mer')+icon('caret-down')+'</button>'
      +'<div class="brv-doldt'+op+'" id="brv-doldt">'+doldt+'</div>';
  }

  h+='<div class="dsec">Nu</div>'
    +dRow('Läge',esc(acModeSv(acMode,acOn)))
    +dRow('Inställd temperatur',acTgt==null?'\u2013':num(acTgt,0)+' \u00b0C')
    /* v876: bara det enheten faktiskt rapporterar (IR-AC:n i vardagsrummet har
       ingen egen givare eller elmätare). */
    +(acT!=null?dRow('Temperatur nu',num(acT,1)+' \u00b0C'):'')
    +(acT!=null&&acTgt!=null?dRow('Mot målet',(acT-acTgt>=0?'+':'')+num(acT-acTgt,1)+' \u00b0C'):'')
    +(acFan!=null?dRow('Fläkt',String(acFan)):'')
    +(acPw!=null?dRow('Effekt nu',num(acPw,0)+' W'):'')
    +(acDag!=null?dRow('Förbrukat idag',num(acDag,1)+' kWh'):'')
    +(acKwh!=null?dRow('Förbrukat totalt',num(acKwh,1)+' kWh'):'')
    +(acOut!=null?dRow('Ute (AC)',num(acOut,1)+' \u00b0C'):'')
    +((A.status&&cap(ac,A.status))?dRow('Status',esc(String(cap(ac,A.status)))):'');
  return popStil('blue')+'<div class="brv-pop">'+h+'</div>';   /* v964: nya stilen */
}
function diskState(){return _disk;}
/* Bokad = ett objekt med en starttid som inte redan passerat med marginal.
   Vakten städar bort gamla bokningar, men den går bara var 15:e minut. */
function diskBokad(){
  var b=_disk;
  if(!b||!b.start)return false;
  return Date.now()<b.start+2*3600000;
}
/* MASKINENS EGEN STATUS.
   Home Connect rapporterar framsteg och återstående tid som TEXT — "42%" och
   "280:00" (minuter:sekunder, inte timmar). Därför plockas siffran ut med ett
   mönster i stället för att läsas som tal. */
function diskProc(){
  var r=cap(DISK_DEV,'bshc_string.progress');
  if(r==null)return null;
  var m=String(r).match(/(\d+(?:[.,]\d+)?)/);
  if(!m)return null;
  var v=parseFloat(m[1].replace(',','.'));
  return isFinite(v)?Math.max(0,Math.min(100,v)):null;
}
function diskMinKvar(){
  var r=cap(DISK_DEV,'bshc_string.remaining_time');
  if(r==null)return null;
  var m=String(r).match(/^(\d+):(\d+)/);
  if(!m)return null;
  return parseInt(m[1],10);            /* första talet är minuter */
}
function diskObsLas(){
  if(_diskObs)return _diskObs;
  try{_diskObs=JSON.parse(localStorage.getItem(OBS_KEY)||'null');}catch(e){}
  if(!_diskObs||typeof _diskObs!=='object')_diskObs={r:null,p:null,kor:false,t:0};
  if(_diskObs.p===undefined)_diskObs.p=null;   /* aldre minne utan framsteg */
  if(_diskObs.t===undefined)_diskObs.t=0;
  return _diskObs;
}
function diskObsSpara(){try{localStorage.setItem(OBS_KEY,JSON.stringify(_diskObs));}catch(e){}}
function diskObs(){
  var o=diskObsLas();
  var pa=cap(DISK_DEV,'onoff')===true,p=diskProc(),r=diskMinKvar(),nu=Date.now();
  if(!pa){
    if(o.kor||o.r!=null||o.p!=null||o.t){o.kor=false;o.r=null;o.p=null;o.t=0;diskObsSpara();}
    return;
  }
  var slut=false,igang=false;
  if(p!=null&&o.p!=null&&p<o.p)slut=true;        /* framsteget gick bakat */
  if(p!=null&&p>=100)slut=true;
  if(r!=null&&r<=0)slut=true;
  if(r!=null&&o.r!=null&&r>o.r)slut=true;        /* tiden hoppade upp */
  if(p!=null&&p>0&&p<100)igang=true;
  if(r!=null&&o.r!=null&&r<o.r)igang=true;       /* den raknar ner */
  var ny=o.kor;
  /* Slut vager tyngre an igang: den situation som last knappen var just att
     ett slut inte kande igen sig, och en falsk slackning rattar sig sjalv vid
     nasta avlasning medan ett falskt tant lage inte gor det. */
  if(slut)ny=false; else if(igang)ny=true;
  var rort=(p!==o.p||r!==o.r);
  if(rort||!o.t)o.t=nu;
  else if(ny&&(nu-o.t)>DISK_STILLA)ny=false;     /* helt stilla = star bara pa */
  if(ny!==o.kor||r!==o.r||p!==o.p){o.kor=ny;o.r=r;o.p=p;diskObsSpara();}
}
/* Laget kommer fran diskObs, som ar den enda som ser hur talen ROR sig.
   Genvagen "framsteg mellan 1 och 99 = igang" finns kvar men BARA innan nagot
   observerats: annars kunde den halla knappen tand mot bade bakat-regeln och
   stilleståndsregeln, som ju bygger pa att ett fruset tal inte betyder nagot.
   Det var samma sorts genvag som lat det gamla laset sitta kvar. */
function diskKor(){
  if(cap(DISK_DEV,'onoff')!==true)return false;
  var o=diskObsLas();
  if(!o.t){var p=diskProc();if(p!=null&&p>0&&p<100)return true;}
  return !!o.kor;
}
/* v760: ETT LÄGE FÖR ALLA VISNINGAR. Rutan, popupen, glöden och enhetslistan
   läste bara onoff – och maskinen står på dygnet runt med "0 %" och "280:00",
   så allt sade "kör" och visade ett klockslag för klar även när den stod still.
   Knappen och På nu använde redan diskKor(). Nu gör alla det.
     'av'   onoff = false
     'redo' på, men går inte (står i vila med sitt förvalda program)
     'kor'  går – framsteg och tid kvar visas bara då
   diskObs() körs här också: förut kördes den bara när knapparna ritades. */
function diskLage(){
  /* Inte i historikläget: då svarar cap() med gamla värden, och observationen
     av hur talen rör sig skulle skrivas över med dem. */
  if(typeof _timeActive==='undefined'||!_timeActive){try{diskObs();}catch(e){}}
  if(cap(DISK_DEV,'onoff')!==true)return 'av';
  return diskKor()?'kor':'redo';
}
function diskKl(){
  var b=_disk;
  if(!b||!b.start)return '';
  return hhmm(new Date(b.start));
}
/* "03:00" om det är idag, annars "sön 03:00" — en bokning till natten efter
   ska inte se ut som om den startar om en kvart. */
function diskNar(){
  var b=_disk;if(!b||!b.start)return '';
  var idag=dayKey(new Date()), da=dayKey(new Date(b.start));
  if(idag===da)return diskKl();
  var v=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Stockholm',weekday:'short'}).format(new Date(b.start));
  return v.replace('.','')+' '+diskKl();
}
async function diskHamta(){
  if(_diskHamtar)return _disk;
  _diskHamtar=true;
  var tk=CONFIG.WRITE_TOKEN||CONFIG.TOKEN, vagar=brvVagar();
  for(var i=0;i<vagar.length;i++){
    try{
      var t=withTimeout(8000);
      /* Hela listan, och plocka vår ur den. Ett anrop i stället för två, och
         det fungerar även första gången innan id:t är känt. */
      var r=await fetch(vagar[i]+'/api/manager/logic/variable/',
        {headers:{Authorization:'Bearer '+tk},signal:t.signal});
      t.clear();
      if(!r.ok)throw new Error('HTTP '+r.status);
      var lista=await r.json();
      var arr=Array.isArray(lista)?lista:Object.values(lista||{});
      var v=null;
      for(var q=0;q<arr.length;q++)if(arr[q]&&arr[q].name===DISK_VAR_NAMN){v=arr[q];break;}
      if(!v){_disk=null;_diskAt=Date.now();break;}
      _diskVarId=v.id;
      var raa=(v.value!=null)?v.value:'';
      /* Tom sträng är ett giltigt svar: ingen bokning. Den ska nolla knappen,
         inte lämna den tänd med gammal tid. */
      if(typeof raa==='string'&&!raa.trim()){_disk=null;_diskAt=Date.now();break;}
      var o=(typeof raa==='string')?JSON.parse(raa):raa;
      if(o&&typeof o==='object'){_disk=o;_diskAt=Date.now();break;}
    }catch(e){/* nästa väg; faller alla behålls senast kända läge */}
  }
  _diskHamtar=false;
  try{renderControls();}catch(e){}
  return _disk;}
/* Bokar eller avbokar. Samma vägval som Breveden: ett misslyckat anrop över
   lokalt nät ska inte betyda att knappen är död när man är borta. */
async function diskTryck(){
  var flow=diskBokad()?DISK_FLOW_AVBOKA:DISK_FLOW_BOKA;
  _diskVanta=Date.now();
  try{renderControls();}catch(e){}
  var tk=CONFIG.WRITE_TOKEN||CONFIG.TOKEN, vagar=brvVagar(), ok=false;
  for(var i=0;i<vagar.length&&!ok;i++){
    try{
      var t=withTimeout(9000);
      var r=await fetch(vagar[i]+'/api/manager/flow/flow/'+flow+'/trigger',
        {method:'POST',headers:{Authorization:'Bearer '+tk,'Content-Type':'application/json'},
         body:'{}',signal:t.signal});
      t.clear();
      if(r.ok)ok=true;
    }catch(e){}
  }
  /* Skriptet behöver en stund på sig innan variabeln är skriven. */
  setTimeout(function(){_diskVanta=0;diskHamta();},2500);
  setTimeout(function(){diskHamta();},7000);
  return ok;}

function brvState(){return _brv;}
/* v702: värmepumpens läge just nu, direkt ur enheten. Arbetar = påslagen och
   drar mer än 150 W (samma gräns som På nu-raden). I läget auto säger enheten
   inte om den kyler eller värmer; riktningen tas då ur rumstemperaturen mot
   börvärdet — en härledning, inte ett värde enheten rapporterar. */
function brvNu(){
  var d=DATA&&DATA[DEV.attefall];if(!d||!d.capabilitiesObj)return null;
  var t=cap(DEV.attefall,'measure_temperature'),on=cap(DEV.attefall,'onoff'),
      w=cap(DEV.attefall,'measure_power'),md=cap(DEV.attefall,'thermostat_mode'),mal=cap(DEV.attefall,'target_temperature');
  if(t==null&&on==null)return null;
  var pa=(on===true),arbetar=pa&&Number(w)>150,lage=String(md||'');
  if(lage!=='cool'&&lage!=='heat'&&t!=null&&mal!=null)lage=(t>mal)?'cool':(t<mal?'heat':lage);
  t=(t!=null&&isFinite(t))?t:null;mal=(mal!=null&&isFinite(mal))?mal:null;
  /* v1039: PÅ VÄG mot börvärdet, samma villkor som "värmer mot X" i brvLageText.
     Effekten räcker inte ensam: MELCloud ger den en gång i timmen, i steg om
     100 W, så den säger inte vad enheten gör just nu. */
  var motMal=arbetar&&(t==null||mal==null||(lage==='heat'&&t<mal)||(lage==='cool'&&t>mal));
  return {temp:t,pa:pa,arbetar:arbetar,motMal:motMal,lage:lage,mal:mal};
}
/* v741: TEXTEN FÅR ALDRIG MOTSÄGA BÖRVÄRDET. "värmer mot 16°" stod när rummet
   var 17°: värmepumpen arbetar för att HÅLLA 16 efter sin egen givare, som
   rapporterar i halva grader och ofta ligger under rumsvärdet som visas.
   Nu: "värmer mot X" bara när rummet är under X, "kyler mot X" bara när det är
   över X – annars "håller X°". Utan rumstemperatur sägs ingen riktning mot X. */
function brvLageText(N){
  var t=N.temp,m=N.mal,M=(m!=null)?num(m,0)+'°':'';
  if(N.lage==='heat'){if(t==null||m==null)return 'värmer';return (t<m)?('värmer mot '+M):('håller '+M);}
  if(N.lage==='cool'){if(t==null||m==null)return 'kyler';return (t>m)?('kyler mot '+M):('håller '+M);}
  return (m!=null)?('håller '+M):'igång';}
/* Äldre än 45 minuter räknas som osäkert — Homey uppdaterar var 15:e minut. */
function brvGammal(B){
  if(!B)return true;
  var t=B.uppdaterad||_brvAt;
  return !t||(Date.now()-t)>45*60000;}
function brvSedan(start){
  var m=Math.round((Date.now()-start)/60000);
  if(m<1)return 'nyss';
  if(m<60)return m+' min';
  var h=Math.floor(m/60),r=m-h*60;
  return h+'h'+(r?' '+r+'min':'');}

/* Vägar att prova, i tur och ordning: den som redan fungerar först, sedan
   molnet. Borta hemifrån svarar inte det lokala nätet, och den ordinarie
   basvalsslingan hinner inte alltid byta väg innan man trycker. Att prova
   molnet direkt efteråt är billigare än att låta trycket falla. */
function brvVagar(){
  var ut=[],b=BASE&&BASE.replace(/\/$/,'');
  if(b)ut.push(b);
  try{var mo=credMoln();if(mo&&ut.indexOf(mo)<0)ut.push(mo);}catch(e){}
  try{var ln=credLan();if(ln&&ut.indexOf(ln)<0)ut.push(ln);}catch(e){}
  if(!ut.length){try{ut=candidates();}catch(e){}}
  return ut;}

async function brvHamta(){
  if(_brvHamtar)return _brv;
  _brvHamtar=true;
  var tk=CONFIG.WRITE_TOKEN||CONFIG.TOKEN, vagar=brvVagar();
  for(var i=0;i<vagar.length;i++){
    try{
      var t=withTimeout(8000);
      var r=await fetch(vagar[i]+'/api/manager/logic/variable/'+BRV_VAR,
        {headers:{Authorization:'Bearer '+tk},signal:t.signal});
      t.clear();
      if(!r.ok)throw new Error('HTTP '+r.status);
      var j=await r.json();
      var raa=(j&&j.value!=null)?j.value:null;
      var o=(typeof raa==='string')?JSON.parse(raa):raa;
      if(o&&typeof o==='object'){
        _brv=o;_brvAt=Date.now();
        /* Fungerade en annan väg än den valda, låt resten av dashboarden
           få veta — annars fortsätter den mot ett nät som inte svarar. */
        if(vagar[i]!==BASE){BASE=vagar[i];_baseAt=Date.now();}
        break;
      }
    }catch(e){
      /* Nästa väg. Faller alla: BEHÅLL senast kända värde. Ett nätfel ska inte
         tömma kortet — det markeras som gammalt, vilket är ärligare. */
    }
  }
  _brvHamtar=false;
  try{renderTiles('flode');}catch(e){}
  try{renderControls();}catch(e){}
  return _brv;}

/* INGEN ANROPARE KVAR sedan v608. Knappen i knapprutan öppnar rutan (v606) och
   snabbvalet Auto ställer numera enhetens eget auto-läge i stället för att
   trigga skriptets flow. Funktionen står kvar orörd — skriptet finns och
   flowet finns, det är bara vägen dit från dashboarden som är borta. Säg till
   om den ska tillbaka som ett eget val. */
async function brvTryck(){
  var B=_brv;
  var flow=(B&&B.aktiv)?BRV_FLOW_AV:BRV_FLOW_PA;
  _brvVanta=Date.now();
  try{renderTiles('flode');}catch(e){}
  /* Trycket provar samma vägar som läsningen. Ett misslyckat anrop över det
     lokala nätet ska inte betyda att knappen är död när man är borta. */
  var tk=CONFIG.WRITE_TOKEN||CONFIG.TOKEN, vagar=brvVagar(), gick=false;
  for(var i=0;i<vagar.length&&!gick;i++){
    try{
      var t=withTimeout(9000);
      var r=await fetch(vagar[i]+'/api/manager/flow/flow/'+flow+'/trigger',
        {method:'POST',headers:{Authorization:'Bearer '+tk,'Content-Type':'application/json'},
         body:'{}',signal:t.signal});
      t.clear();
      if(!r.ok)throw new Error('HTTP '+r.status);
      gick=true;
      if(vagar[i]!==BASE){BASE=vagar[i];_baseAt=Date.now();}
    }catch(e){}
  }
  if(!gick){_brvVanta=0;try{toast&&toast('Kunde inte nå Homey');}catch(e){}
    try{renderTiles('flode');renderControls();}catch(e){}return;}
  /* Variabeln uppdateras inom någon sekund. Hämta om några gånger i stället
     för att vänta på nästa ordinarie cykel. */
  [2000,5000,10000].forEach(function(ms){setTimeout(function(){brvHamta();diskHamta();},ms);});
  setTimeout(function(){_brvVanta=0;try{renderTiles('flode');}catch(e){}},11000);}

async function homeyTriggerFlow(type,id){const tk=CONFIG.WRITE_TOKEN||CONFIG.TOKEN,t=withTimeout(8000);
  const path=type==='advanced'?'/api/manager/flow/advancedflow/':'/api/manager/flow/flow/';
  const r=await fetch(BASE.replace(/\/$/,'')+path+id+'/trigger',{method:'POST',headers:{Authorization:'Bearer '+tk,'Content-Type':'application/json'},body:'{}',signal:t.signal});
  t.clear();if(!r.ok)throw new Error('HTTP '+r.status);return true;}

/* ===== v967: BERGVÄRMEPUMPEN (IVT med K 40 RF, appen se.markus.ivt) =====
   Ruta och popup. BARA LÄSNING: pumpens lokala API går inte att skriva till,
   och dashboarden styr ingenting i pumpen härifrån. Poolens börvärde (som
   appen skriver via Boschs moln) ställs i Poolrum-popupen sedan v958.
   Serierna bvp_* spelas in som övriga (TRACK, TRACK_DEV, LANG_KALLA) och
   elförbrukningen per dygn räknas ur mätarens logg i Insights. */
function bvpTal(c){var v=cap(DEV.bvp,c);return (typeof v==='number'&&isFinite(v))?v:null;}
/* "06:43" (pumpens senaste läsning) → minuter sedan. Över midnatt räknas rätt. */
function bvpAlderMin(){
  var m=/^(\d{1,2}):(\d{2})$/.exec(String(cap(DEV.bvp,'ivt_uppdaterad')||'').trim());if(!m)return null;
  var n=new Date(),d=(n.getHours()*60+n.getMinutes())-(+m[1]*60+(+m[2]));
  if(d<-5)d+=1440;return Math.max(0,d);}
/* Läget just nu. gar = kompressorn går; elp = elpatronen går; farsk = appen
   har läst pumpen de senaste 20 minuterna (den läser varje minut). */
function bvpNu(){
  if(!DATA||!DATA[DEV.bvp])return null;
  var w=bvpTal('measure_power'),k=bvpTal('measure_power.kompressor'),e=bvpTal('measure_power.elpatron'),a=bvpAlderMin();
  var kw=(k!=null)?k:w;
  return {w:w,komp:kw,elpW:e,elp:(e!=null&&e>20),gar:(kw!=null&&kw>50),mod:bvpTal('ivt_modulering'),
    lage:String(cap(DEV.bvp,'ivt_lage')||''),alder:a,farsk:(a==null||a<=20)};}
/* Läget i ord. Appen skriver Värme/Varmvatten/Vila … – annat (pumpens råa
   koder) används inte för rubriken, där avgör effekten. */
function bvpLageOrd(n){
  if(!n)return 'Ingen kontakt';
  if(n.elp&&!n.gar)return 'Elpatronen går';
  if(!n.gar)return /avfrost/i.test(n.lage)?'Avfrostar':'Vilar';
  if(/varmvatten/i.test(n.lage))return 'Gör varmvatten';
  if(/^pool$/i.test(n.lage))return 'Värmer poolen';
  if(/kyla/i.test(n.lage))return 'Kyler';
  return n.elp?'Värmer · elpatron på':'Värmer';}
/* Rutan. Värdet är effekten; under den läget och varmvattnet. */
function bvpRuta(){
  var n=bvpNu(),lab='Bergvärme',ic='thermometer-hot';
  if(!n)return {label:lab,icon:ic,icc:'var(--faint)',v:'–',sub:'ingen kontakt',meta:'ingen kontakt',det:'bvp'};
  var sub;
  if(!n.farsk)sub='gammalt värde';
  /* Kort – telefonens ruta rymmer ungefär "värmer · VV 57°". Varvtalet står i popupen. */
  else if(n.elp)sub='elpatron';
  else if(n.gar)sub=(bvpLageOrd(n)==='Gör varmvatten')?'gör VV':'värmer';
  else sub='vilar';
  var vv=bvpTal('measure_temperature.varmvatten');
  if(n.farsk&&vv!=null)sub+=' · VV '+Math.round(vv)+'°';
  return {label:lab,icon:ic,icc:(n.farsk&&(n.gar||n.elp))?'var(--warm)':'',v:n.w==null?'–':W(n.w),
    sub:esc(sub),meta:sub,det:'bvp',on:n.gar};}
/* Seriens punkter. I demon (inga mätningar) en påhittad kurva runt värdet nu. */
function bvpSerie(k,cid){
  var pts=histV(k,cid)||[];
  if(pts.length>=3||!isDemo())return pts;
  var bas={bvp_w:1180,bvp_fram:38.7,bvp_ret:34.5,bvp_vv:56.9,bvp_kbin:3.2,bvp_kbut:0.1}[k];if(bas==null)return pts;
  var f=grafFonster(cid),ut=[],steg=Math.max(600000,(f.t1-f.t0)/160);
  for(var t=f.t0;t<=f.t1;t+=steg){var h=t/3600000,x;
    if(k==='bvp_w')x=bas*(0.75+0.35*Math.sin(h/3.1)+0.1*Math.sin(h*1.7));
    else if(k==='bvp_vv')x=bas-3+3*Math.sin(h/5);
    else if(k==='bvp_kbin'||k==='bvp_kbut')x=bas+0.6*Math.sin(h/4);
    else x=bas+1.5*Math.sin(h/3.1);
    ut.push({t:t,v:x});}
  return ut;}
/* EN GRAF: temperaturerna på gemensam skala, effekten på egen (som
   batteriets temperatur i förbrukningsgrafen). Förklaringen under grafen
   lyfter fram en kurva. */
function bvpGraf(cid){
  cid=cid||'bvp';
  var P=PAL[curTheme]||PAL.dark,f=grafFonster(cid),gr=function(v){return num(v,1)+' °C';};
  var lines=[['bvp_fram','Framledning',P.hot],['bvp_ret','Retur',P.gold],['bvp_vv','Varmvatten',P.cyan],
      ['bvp_kbin','Köldbärare in',P.blue],['bvp_kbut','Köldbärare ut',P.violet]]
    .map(function(x){return {key:x[0],label:x[1],col:x[2],pts:bvpSerie(x[0],cid),fmt:gr};});
  var extra=[{key:'bvp_w',label:'Effekt',col:P.green,pts:bvpSerie('bvp_w',cid),minSpan:500,fmt:function(v){return W(v);}}];
  return dayChart(lines,{cid:cid,t0:f.t0,t1:f.t1,tat:true,minSpan:4,extra:extra,fyll:'bvp_fram'});}
/* ELFÖRBRUKNING PER DYGN ur mätarens logg (meter_power, timvärden sju dygn
   bakåt). Sista värdet per svenskt dygn sparas; dygnets förbrukning är
   skillnaden mot dygnet före. Idag räknas mot mätaren just nu. */
function bvpDagNyckel(t){var q=svDatum(t);return q.y+'-'+('0'+q.m).slice(-2)+'-'+('0'+q.d).slice(-2);}
function bvpMatareSpara(pts){
  var sist={};
  (pts||[]).slice().sort(function(a,b){return a.t-b.t;}).forEach(function(p){
    if(p&&isFinite(p.v)&&p.v>0)sist[bvpDagNyckel(p.t)]=p.v;});
  _bvpMatare=sist;}
async function bvpDygnHamta(tvinga){
  if(_bvpDygnLaddar||isDemo())return;
  if(!tvinga&&_bvpDygnAt&&Date.now()-_bvpDygnAt<30*60000)return;
  _bvpDygnLaddar=true;var ok=false;
  try{
    var logs=_langLogs;
    if(!logs||Date.now()-_langLogsAt>3600000){
      var lr=await insGet('/api/manager/insights/log/',15000);
      if(!lr.data)return;
      logs=_langLogs=lr.data;_langLogsAt=Date.now();}
    var lg=exaktLogg(logs,DEV.bvp,['meter_power']);if(!lg)return;
    var e=await insGet('/api/manager/insights/log/'+lg.uri+'/'+lg.id+'/entry?resolution=last7Days',25000);
    if(!e.data)return;
    bvpMatareSpara(parseEntries(e.data));_bvpDygnAt=Date.now();ok=true;
  }catch(er){}
  finally{_bvpDygnLaddar=false;}
  if(ok&&_dlgWhich==='bvp'){try{var b=$('dlg-body');if(b)b.innerHTML=bvpPopHTML();}catch(er){}}}
/* [{k:'2026-12-07', d:Date, kwh}] för de dygn där dygnet före också finns. */
function bvpDygn(){
  var m=Object.assign({},_bvpMatare||{}),live=bvpTal('meter_power'),idag=bvpDagNyckel(Date.now());
  if(isDemo()&&!Object.keys(m).length){var v=8600;
    for(var i=7;i>=1;i--){v+=26+9*Math.sin(i*1.3);m[bvpDagNyckel(Date.now()-i*86400000)]=v;}}
  if(live!=null&&live>0)m[idag]=isDemo()?(m[bvpDagNyckel(Date.now()-86400000)]||0)+11.4:live;
  var ks=Object.keys(m).sort(),ut=[];
  for(var j=1;j<ks.length;j++){
    var t1=Date.parse(ks[j]+'T12:00:00'),t0=Date.parse(ks[j-1]+'T12:00:00');
    if(Math.abs(t1-t0-86400000)>3*3600000)continue;            /* ett dygn saknas emellan */
    var d=m[ks[j]]-m[ks[j-1]];if(d<0||d>300)continue;
    ut.push({k:ks[j],d:new Date(t1),kwh:d});}
  return ut.slice(-7);}
function bvpStaplar(dy){
  if(!dy.length)return '<div class="viz-empty">'+(_bvpDygnLaddar||!_bvpDygnAt?'Hämtar mätarens historik…':'Ingen historik från mätaren än.')+'</div>';
  var P=PAL[curTheme]||PAL.dark,mx=Math.max.apply(null,dy.map(function(x){return x.kwh;}))||1,DN=['sö','må','ti','on','to','fr','lö'],idag=bvpDagNyckel(Date.now());
  return '<div class="dbars">'+dy.map(function(x){var h=Math.max(3,Math.round(x.kwh/mx*44)),i=(x.k===idag);
    return '<div class="dbar"><span class="dbar-v">'+num(x.kwh,x.kwh<10?1:0)+'</span><i style="height:'+h+'px;background:'+P.warm+(i?';opacity:.55':'')+'"></i>'
      +'<span class="dbar-d">'+(i?'idag':DN[x.d.getDay()])+'</span></div>';}).join('')
    +'</div><div class="dbar-cap">kWh per dygn · idag hittills</div>';}
function bvpPopHTML(){
  var n=bvpNu();
  var h=popStil('warm');
  if(!n)return h+popHero({tal:'–',lab:'Ingen kontakt',sub:'Bergvärmepumpen finns inte i Homeys svar just nu.'});
  var dy=bvpDygn(),idag=bvpDagNyckel(Date.now()),dI=dy.filter(function(x){return x.k===idag;})[0]||null;
  var gI=dy.filter(function(x){return x.k===bvpDagNyckel(Date.now()-86400000);})[0]||null;
  /* HUVUDVÄRDET: effekten nu, läget och kompressorns varvtal (stapeln). */
  var te=popTalEnhet(n.w==null?'–':W(n.w)),sub=[];
  if(n.mod!=null&&n.gar)sub.push('Kompressorn '+Math.round(n.mod)+' %');
  if(n.elp)sub.push('elpatron '+W(n.elpW));
  if(!n.farsk)sub.push('<span class="zk-varn">senast läst '+esc(String(cap(DEV.bvp,'ivt_uppdaterad')||''))+'</span>');
  var vv=bvpTal('measure_temperature.varmvatten'),ute=bvpTal('measure_temperature.ute');
  h+=popHero({tal:te[0],enhet:te[1],lab:bvpLageOrd(n),sub:sub.join(' · '),mat:n.gar?n.mod:null,
    falt:[['Idag',dI?num(dI.kwh,1)+' kWh':null,'warm'],['Varmvatten',vv==null?null:num(vv,1)+'°','cyan'],['Ute',ute==null?null:num(ute,1)+'°','blue']]});
  /* GRAFEN, med periodväljare och helskärm. */
  h+=grafRubrik('bvp','Temperaturer &amp; effekt',infoBlock('bvpgraf',
      'Temperaturerna delar skala. Effekten (elen pumpen drar) har egen skala. '
      +'Tryck på en kurva under grafen för att lyfta fram den. Dra i grafen för att läsa av vid en viss tidpunkt.'))
    +popKort(bvpGraf('bvp')+grafTidsval('bvp'));
  /* ELFÖRBRUKNINGEN per dygn. */
  var sum7=dy.reduce(function(a,x){return a+x.kwh;},0);
  h+='<div class="dsec">Elförbrukning'+infoBlock('bvpel',
      'Räknas ur pumpens elmätare i Homey: skillnaden i mätarställning från dygn till dygn. '
      +'Dagens stapel är hittills idag. Kompressor och elpatron är totalt sedan pumpen installerades, enligt pumpen själv.')+'</div>'
    +popKort(bvpStaplar(dy));
  if(gI)h+=dRow('Igår',num(gI.kwh,1)+' kWh');
  if(dy.length>1)h+=dRow('Senaste '+dy.length+' dygnen',num(sum7,0)+' kWh');
  var mk=bvpTal('meter_power.kompressor'),me=bvpTal('meter_power.elpatron');
  if(mk!=null)h+=dRow('Kompressor totalt',num(mk,0)+' kWh');
  if(me!=null)h+=dRow('Elpatron totalt',num(me,0)+' kWh');
  /* TEMPERATURERNA NU (varmvatten och ute står överst). */
  h+=dSec('Temperaturer nu');
  var fr=bvpTal('measure_temperature.framledning'),fb=bvpTal('measure_temperature.framledning_bor'),re=bvpTal('measure_temperature.retur');
  if(fr!=null)h+=dRow('Framledning',num(fr,1)+' °C'+(fb!=null?' · börvärde '+num(fb,1)+' °C':''));
  if(re!=null)h+=dRow('Retur',num(re,1)+' °C'+(fr!=null?' · '+num(fr-re,1)+' ° lägre':''));
  var ki=bvpTal('measure_temperature.kb_in'),ku=bvpTal('measure_temperature.kb_ut');
  if(ki!=null||ku!=null)h+=dRow('Köldbärare in / ut',num(ki,1)+' / '+num(ku,1)+' °C');
  var rum=bvpTal('measure_temperature.rum');if(rum!=null)h+=dRow('Rum (pumpens givare)',num(rum,1)+' °C');
  var pv=bvpTal('measure_temperature.pool'),pb=bvpTal('target_temperature.pool');
  if(pv!=null)h+=dRow('Pool',num(pv,1)+' °C'+(pb!=null?' · börvärde '+num(pb,1)+' °C':''));
  /* PUMPEN SJÄLV. */
  h+='<div class="dsec">Pumpen'+infoBlock('bvpinfo',
      'Dashboarden läser bara pumpen – den styr ingenting här. Poolens börvärde ställs i Poolrum. '
      +'Värmefaktorn är producerad värme delat med använd el sedan pumpen installerades.')+'</div>';
  var cop=bvpTal('ivt_cop'),pr=bvpTal('ivt_producerad'),st=bvpTal('ivt_starter');
  if(n.lage&&!/_/.test(n.lage))h+=dRow('Läge enligt pumpen',esc(n.lage));
  if(cop!=null)h+=dRow('Värmefaktor sedan start',num(cop,2));
  if(pr!=null)h+=dRow('Producerad värme',num(pr,0)+' kWh');
  if(st!=null)h+=dRow('Kompressorstarter',num(st,0));
  var upd=cap(DEV.bvp,'ivt_uppdaterad');if(upd)h+=dRow('Senast läst',esc(String(upd)));
  return h;}

/* ===== v972: MUSIK – förstärkaren och skivspelaren =====
   Konstanterna (enheterna, källorna) står under [enheter.js] i js/start.js. */
function musikAmp(){return DATA[MUSIK_AMP]||null;}
function musikAmpPa(){var d=musikAmp();return !!(d&&capOf(d,'onoff')===true);}
function musikSkivPa(){var d=DATA[MUSIK_SKIV];return !!(d&&capOf(d,'onoff')===true);}
function musikKallaDef(k){return MUSIK_KALLOR.filter(function(x){return x[0]===k;})[0]||null;}
/* Senast vald källa {k, t}. Bara ett minne: förstärkaren säger inget själv. */
function musikKalla(){
  var lok=null,hem=null;
  try{var o=JSON.parse(localStorage.getItem(MUSIK_KALLA_KEY)||'null');if(o&&musikKallaDef(o.k))lok=o;}catch(e){}
  try{if(_regel&&_regel.musik&&musikKallaDef(_regel.musik.k))hem=_regel.musik;}catch(e){}
  if(lok&&hem)return (hem.t>lok.t)?hem:lok;
  return lok||hem;}
/* Sparas lokalt direkt och i Homey (musik_kalla) så att alla skärmar ser den. */
function musikKallaSpara(k){
  var t=Date.now();
  try{localStorage.setItem(MUSIK_KALLA_KEY,JSON.stringify({k:k,t:t}));}catch(e){}
  try{if(_regel)_regel.musik={k:k,t:t};}catch(e){}
  if(isDemo())return;
  Promise.resolve().then(logicList).then(function(l){return logicWrite(l,MUSIK_KALLA_VAR,k+'|'+t);}).catch(function(){});}
/* Vilket av de två stora lägena som spelar: Chromecast (förstärkaren på V.AUX
   och skivspelaren av) eller skivspelaren (påslagen). */
function musikLage(){
  if(musikSkivPa())return 'skiv';
  var k=musikKalla();
  return (musikAmpPa()&&k&&k.k==='vaux')?'cc':null;}
function musikKallaNamn(k){var x=musikKallaDef(k);return x?x[1]:'';}
function musikVantar(){return (_musikVanta&&Date.now()-_musikVanta.t<15000)?_musikVanta.txt:null;}
function musikSov(ms){return new Promise(function(r){setTimeout(r,ms);});}
/* En skrivning till förstärkaren. I demon speglas bara värdet. */
function musikSkriv(id,c,v){
  if(isDemo()){rSpegla(id,c,v);return Promise.resolve(true);}
  return homeyPut(id,c,v).then(function(){rSpegla(id,c,v);return true;});}
/* Ritar om rutan och, om den står öppen, popupen. */
function musikOm(){
  try{renderTiles('flode');}catch(e){}
  try{if(_dlgWhich==='musik'){var b=$('dlg-body');if(b)b.innerHTML=musikPopHTML();}}catch(e){}}
function musikFel(e){_musikFel=(e&&e.message)||'Homey svarade inte';try{rumToast('Kunde inte nå Homey');}catch(_){}}

/* Rutan: förstärkaren på eller av, under den källan eller skivspelaren. */
function musikRuta(){
  var d=musikAmp(),pa=musikAmpPa(),sk=musikSkivPa(),k=musikKalla(),vt=musikVantar();
  if(!d&&!DATA[MUSIK_SKIV])return {label:'Musik',icon:'music-notes',icc:'var(--faint)',v:'–',sub:'ingen kontakt',meta:'ingen kontakt',det:'musik'};
  var sub;
  if(vt)sub=vt;
  else if(pa)sub=(sk&&k&&k.k==='phono')?'skivspelaren':(k?musikKallaNamn(k.k):'förstärkaren på')+(sk?' · skivspelaren':'');
  else sub=sk?'skivspelaren på':'avstängd';
  return {label:'Musik',icon:'music-notes',icc:(pa||sk)?'var(--violet)':'',
    v:pa?'På':'Av',sub:esc(sub),meta:sub,det:'musik',on:pa};}

function musikPopHTML(){
  var h=popStil('violet');
  var d=musikAmp(),pa=musikAmpPa(),sk=musikSkivPa(),k=musikKalla(),vt=musikVantar();
  var kn=k?musikKallaNamn(k.k):null;
  /* HUVUDVÄRDET: förstärkaren, och vad som spelar. */
  var sub;
  if(vt)sub=esc(vt);
  else if(_musikFel)sub='<span class="zk-varn">Gick inte: '+esc(_musikFel)+'</span>';
  else if(!d)sub='Förstärkaren finns inte i Homeys svar just nu.';
  else if(pa)sub=kn?('Källa '+esc(kn)+' · vald '+esc(hhmm(new Date(k.t)))):'Källan okänd – välj nedan';
  else sub='Avstängd';
  /* Inga fält under: källan står här och skivspelaren på sin knapp. */
  h+=popHero({tal:pa?'På':'Av',lab:'Förstärkaren',sub:sub});
  /* DE TVÅ STORA: Chromecast och skivspelaren. */
  var lg=musikLage(),cc=(lg==='cc');
  h+='<div class="mu-stora">'
    +'<button class="mu-stor'+(cc?' pa':'')+'"'+(_musikUpptagen?' disabled':'')+' onclick="musikChromecast()">'
      +'<span class="mu-ic">'+icon('screencast')+'</span><b>Chromecast</b>'
      +'<small>'+(cc?'Spelar · tryck för av':(sk?'Byter från skivspelaren':'Slår på och väljer V.AUX'))+'</small></button>'
    +(DATA[MUSIK_SKIV]?'<button class="mu-stor'+(sk?' pa':'')+'"'+(_musikUpptagen?' disabled':'')+' onclick="musikSkivspelare()">'
      +'<span class="mu-ic">'+icon('vinyl-record')+'</span><b>Skivspelare</b>'
      +'<small>'+(sk?'Spelar · tryck för av':(cc?'Byter från Chromecast':'Slår på och väljer PHONO'))+'</small></button>':'')
    +'</div>';
  if(!d)return h;
  /* FÖRSTÄRKAREN: volym och tysta. Håll in + eller − för fler steg.
     v983: ingen på/av-knapp (Markus) – bara Chromecast och Skivspelare slår
     på och av förstärkaren. */
  h+='<div class="dsec">Förstärkare'+infoBlock('musikamp',
      'Förstärkaren styrs med IR från Homey. Varje tryck på + eller − är '+MUSIK_VOL_STEG+' steg; håll in för att fortsätta. '
      +'Homey kan inte läsa av volymen eller vilken källa som är vald – källan här är den som senast valdes från dashboarden. '
      +'När förstärkaren slås på i Homey ansluter minidatorn Nest Hub över Bluetooth, och när den slås av kopplas Huben bort. '
      +'Chromecast-knappen ställer Nest Hub på volym '+Math.round(MUSIK_HUB_PA*100)+' % när den slår på och '+Math.round(MUSIK_HUB_AV*100)+' % när den stänger av.')+'</div>';
  var vol=function(upp){return ' onpointerdown="musikVolStart('+upp+',event)" onpointerup="musikVolStopp()" onpointerleave="musikVolStopp()" onpointercancel="musikVolStopp()"'
    +' onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();musikVolFlera('+upp+',MUSIK_VOL_STEG);}" oncontextmenu="return false"';};
  h+='<div class="gtv-rad">'
    +'<button class="gtv-k" aria-label="Sänk volymen" title="Sänk volymen"'+vol(false)+'>'+icon('speaker-low')+'<span class="mu-pm">−</span></button>'
    +'<button class="gtv-k" aria-label="Tysta" title="Tysta" onclick="musikMute()">'+icon('speaker-x')+'</button>'
    +'<button class="gtv-k" aria-label="Höj volymen" title="Höj volymen"'+vol(true)+'>'+icon('speaker-high')+'<span class="mu-pm">+</span></button>'
    +'</div>';
  /* KÄLLAN. v983: byter bara källa när förstärkaren är på – avstängd är
     knapparna gråa och slår inte på något. */
  h+=dSec(pa?'Källa':'Källa · förstärkaren är av');
  h+='<div class="gtv-rad">'+MUSIK_KALLOR.map(function(x){
    var akt=pa&&k&&k.k===x[0];
    return '<button class="gtv-a mu-kalla'+(akt?' pa':'')+'"'+(pa?'':' disabled')+' onclick="musikKallaVal(\''+x[0]+'\')">'+icon(x[2])+'<span>'+esc(x[1])+'</span></button>';}).join('')
    +'</div>';
  return h;}

async function musikPa(pa){
  if(_musikUpptagen)return;
  _musikUpptagen=true;_musikFel=null;_musikVanta={t:Date.now(),txt:pa?'Slår på…':'Stänger av…'};musikOm();
  try{await musikSkriv(MUSIK_AMP,'onoff',!!pa);rumToast(pa?'Förstärkaren på':'Förstärkaren av');}
  catch(e){musikFel(e);}
  finally{_musikUpptagen=false;_musikVanta=null;musikOm();if(!isDemo())setTimeout(load,900);}}
/* CHROMECAST (v978): som en strömbrytare. Spelar Chromecast redan stängs
   förstärkaren av. Annars stängs skivspelaren av om den är på, förstärkaren
   slås på (då ansluter minidatorn Nest Hub) och källan blir V.AUX. Påslaget
   skickas även om Homey tror att den redan är på – den kan ha stängts av med
   fjärrkontrollen. Efter ett påslag väntar vi tills den tar emot IR igen. */
async function musikChromecast(){
  if(_musikUpptagen)return;
  if(musikLage()==='cc'){await musikPa(false);musikHubVol(MUSIK_HUB_AV);return;}
  var varPa=musikAmpPa(),vx=musikKallaDef('vaux');
  _musikUpptagen=true;_musikFel=null;
  try{
    if(musikSkivPa()){_musikVanta={t:Date.now(),txt:'Stänger av skivspelaren…'};musikOm();
      await musikSkriv(MUSIK_SKIV,'onoff',false);}
    _musikVanta={t:Date.now(),txt:varPa?'Byter till V.AUX…':'Slår på förstärkaren…'};musikOm();
    await musikSkriv(MUSIK_AMP,'onoff',true);
    if(!isDemo())await musikSov(varPa?800:MUSIK_UPPSTART_MS);
    _musikVanta={t:Date.now(),txt:'Väljer V.AUX…'};musikOm();
    await musikSkriv(MUSIK_AMP,vx[3],true);
    musikKallaSpara('vaux');
    musikHubVol(MUSIK_HUB_PA);
    rumToast('Chromecast: förstärkaren på, V.AUX');
  }catch(e){musikFel(e);}
  finally{_musikUpptagen=false;_musikVanta=null;musikOm();if(!isDemo())setTimeout(load,900);}}
/* v1004: Nest Hubs volym (0–1). Skrivs direkt och en gång till efter
   MUSIK_HUB_IGEN_MS, när Bluetooth hunnit kopplas upp eller ned. Ett fel
   stoppar inte resten av knappen. */
function musikHubVol(v){
  if(_musikHubT)clearTimeout(_musikHubT);_musikHubT=null;
  /* v1006: felet visas i popupen med Homeys svar (förut en toast som
     Chromecast-knappens egen toast skrev över direkt). */
  var fel=function(e){_musikFel='Nest Hubs volym: '+((e&&e.message)||'Homey svarade inte');
    try{console.warn('Nest Hub-volym misslyckades:',e);}catch(_){}musikOm();};
  var skriv=function(){return musikSkriv(MUSIK_HUB,'volume_set',v);};
  skriv().catch(fel);
  if(!isDemo())_musikHubT=setTimeout(function(){_musikHubT=null;skriv().catch(fel);},MUSIK_HUB_IGEN_MS);}
async function musikKallaVal(k){
  var x=musikKallaDef(k);if(!x||_musikUpptagen)return;
  /* v983: bara när förstärkaren är på – källknapparna slår inte på den. */
  if(!musikAmpPa()){rumToast('Förstärkaren är av');return;}
  _musikUpptagen=true;_musikFel=null;
  try{
    _musikVanta={t:Date.now(),txt:'Väljer '+x[1]+'…'};musikOm();
    await musikSkriv(MUSIK_AMP,x[3],true);
    musikKallaSpara(k);rumToast('Källa: '+x[1]);
  }catch(e){musikFel(e);}
  finally{_musikUpptagen=false;_musikVanta=null;musikOm();}}
/* SKIVSPELAREN (v978): som Chromecast. Spelar den redan stängs både den och
   förstärkaren av. Annars slås den på, förstärkaren slås på (om den spelade
   Chromecast fortsätter den vara på) och källan blir PHONO. */
async function musikSkivspelare(){
  if(_musikUpptagen)return;
  _musikFel=null;
  if(musikSkivPa()){
    _musikUpptagen=true;_musikVanta={t:Date.now(),txt:'Stänger av…'};musikOm();
    try{await musikSkriv(MUSIK_SKIV,'onoff',false);
      if(musikAmp())await musikSkriv(MUSIK_AMP,'onoff',false);
      rumToast('Skivspelaren och förstärkaren av');}
    catch(e){musikFel(e);}
    finally{_musikUpptagen=false;_musikVanta=null;musikOm();if(!isDemo())setTimeout(load,900);}
    return;}
  var varPa=musikAmpPa(),ph=musikKallaDef('phono'),varCc=(musikLage()==='cc');
  _musikUpptagen=true;_musikVanta={t:Date.now(),txt:'Slår på skivspelaren…'};musikOm();
  try{
    await musikSkriv(MUSIK_SKIV,'onoff',true);
    if(musikAmp()&&ph){
      _musikVanta={t:Date.now(),txt:varPa?'Byter till PHONO…':'Slår på förstärkaren…'};musikOm();
      await musikSkriv(MUSIK_AMP,'onoff',true);
      if(!isDemo())await musikSov(varPa?800:MUSIK_UPPSTART_MS);
      _musikVanta={t:Date.now(),txt:'Väljer PHONO…'};musikOm();
      await musikSkriv(MUSIK_AMP,ph[3],true);
      musikKallaSpara('phono');}
    /* v1004: skivspelaren tar över från Chromecast = Chromecast stängs av. */
    if(varCc)musikHubVol(MUSIK_HUB_AV);
    rumToast('Skivspelaren på, PHONO');
  }catch(e){musikFel(e);}
  finally{_musikUpptagen=false;_musikVanta=null;musikOm();if(!isDemo())setTimeout(load,900);}}
function musikVol(upp){
  return musikSkriv(MUSIK_AMP,upp?'volume_up':'volume_down',true).catch(function(e){musikVolStopp();musikFel(e);musikOm();throw e;});}
/* v978: ett tryck = MUSIK_VOL_STEG steg, ett i taget efter varandra. */
async function musikVolFlera(upp,n){
  for(var i=0;i<n;i++){try{await musikVol(upp);}catch(e){return false;}
    if(!isDemo()&&i<n-1)await musikSov(120);}
  return true;}
function musikMute(){musikSkriv(MUSIK_AMP,'button.mute_toggle',true).then(function(){rumToast('Tysta av/på');},function(e){musikFel(e);musikOm();});}
/* Håll in: ett steg direkt, sedan ett steg efter varje svar från Homey
   (högst 30, så en tappad pointerup inte skruvar upp hela vägen). */
function musikVolStart(upp,ev){
  try{if(ev&&ev.preventDefault)ev.preventDefault();}catch(e){}
  musikVolStopp();_musikVolN=0;
  var forsta=musikVolFlera(upp,MUSIK_VOL_STEG);
  /* Håll inne: när första trycket gått fram, ett steg i taget tills släppt. */
  _musikVolT=setTimeout(function steg(){
    if(!_musikVolT||_dlgWhich!=='musik'||++_musikVolN>30){musikVolStopp();return;}
    forsta.then(function(){return musikVol(upp);}).then(function(){forsta=Promise.resolve();if(_musikVolT)_musikVolT=setTimeout(steg,isDemo()?250:120);},function(){});
  },600);}
function musikVolStopp(){if(_musikVolT)clearTimeout(_musikVolT);_musikVolT=null;}
