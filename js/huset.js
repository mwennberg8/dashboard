/* js/huset.js — Huset ovanifrån: toppen av startsidan (index.html).
 *
 * Bilden av huset med fält för Elnät, Förbrukning, Sol, Batteri och – när en
 * bil laddar – bilen, och vinkelräta ledningar där prickarna rör sig åt det håll
 * strömmen går. Geometrin (HUS_FALT, HUS_LEDN) står i start.js under [huset.js].
 *
 * Filen innehåller BARA funktionsdeklarationer. Allt ritas av husRita(), som
 * render() anropar; finns ingen #huspanel på sidan (index-backup.html) gör den ingenting.
 */

/* Värdena just nu, i W. Tecken: nat + = köper, batt + = laddar ur, bil + = laddar. */
function husVarden(){
  var sol=cap(DEV.solar,'measure_power');
  if(sol==null)sol=cap(DEV.consume,'measure_power.solar');
  var nat=cap(DEV.pulse,'measure_power');
  var last=houseNowW();
  /* Batteriet: samma källa som resten av dashboarden (battVal i grund.js –
     Husbatteri, eller Modbus när Husbatteri hängt sig). Förut lästes Modbus
     direkt här, och när Modbus slutade uppdateras stod effekten och ledningen
     still medan laddnivån (som redan gick via valet) rörde sig.
     energy_power har tecken: + = laddar. Här gäller + = laddar ur. */
  var batt=null,en=null;
  try{en=cap(DEV.battery,'energy_power');}catch(e){}
  if(en!=null&&isFinite(en))batt=-en;
  else{
    var bw=cap(DEV.battery,'measure_power'),bs=cap(DEV.battery,'battery_charging_state');
    if(bw!=null)batt=(bs==='charging')?-Math.abs(bw):(bs==='discharging'?Math.abs(bw):0);
  }
  var soc=cap(DEV.battery,'measure_battery');
  var bil=0;
  try{if(bilDrar())bil=chargerW()||0;}catch(e){}
  /* Vilken bil: den som laddar, annars den som är inkopplad, annars EX40.
     Inkopplad räcker för att bilrutan ska synas – även innan laddningen
     börjat. Laddboxen själv kan också säga att en kabel sitter i. */
  var bilar=[DEV.car2,DEV.car],bilId=DEV.car2,inkopplad=false;
  try{
    bilId=bilar.filter(function(id){return carCharging(id);})[0]||bilar.filter(function(id){return carPlugged(id);})[0]||DEV.car2;
    inkopplad=bilar.some(function(id){return carPlugged(id);});
    var lb=String(cap(DEV.laddbox,'evcharger_charging_state')||'').toLowerCase();
    if(lb.indexOf('plugged_in')>=0||lb.indexOf('connected')>=0)inkopplad=true;
  }catch(e){}
  return {sol:sol,nat:nat,last:last,batt:batt,soc:soc,bil:bil,inkopplad:inkopplad,
    bilNamn:(DATA[bilId]&&DATA[bilId].name)||'Bilen',bilSoc:cap(bilId,'measure_battery')};
}

/* "2,6" + "kW", eller "850" + "W" under en kilowatt. */
function husTal(w){
  if(w==null||!isFinite(w))return ['–',''];
  var a=Math.abs(w);
  if(a<1000)return [String(Math.round(a)),'W'];
  return [(Math.round(a/100)/10).toFixed(1).replace('.',','),'kW'];
}
function husBredd(w){var kw=Math.abs(w||0)/1000;return Math.max(5,Math.min(14,5+kw*1.4));}

/* Bygger bilden, ledningarna och fälten en gång; husRita fyller dem sedan. */
function husBygg(el){
  if(el._byggd)return;
  var NS='http://www.w3.org/2000/svg';
  var h='<div class="hus-karta" id="hus-karta">'
    /* Två bilder: dag i ljust tema, kväll/natt i mörkt (CSS väljer efter
       data-theme). Årstiden (och snön) avgör vilket par – husRita byter. */
    +'<img class="hus-natt" id="hus-img-natt" src="bild/hus-'+husBildNamn()+'-natt.webp" alt="Huset ovanifrån" draggable="false">'
    +'<img class="hus-dag" id="hus-img-dag" src="bild/hus-'+husBildNamn()+'.webp" alt="" draggable="false">'
    +'<svg viewBox="0 0 1040 1120" class="hus-ytor" id="hus-ytor"></svg>'
    +'<svg viewBox="0 0 1040 1120" aria-hidden="true" id="hus-svg"></svg>'
    /* v856: ledningarna i ett eget lager ovanpå. Flödet ritas om i varje
       bildruta; i samma SVG som ljuset (maskar, oskärpa, blandning) ritades då
       hela ljuset om också. Uppmätt ~40 % mindre ritarbete. */
    +'<svg viewBox="0 0 1040 1120" aria-hidden="true" id="hus-ledn-svg"></svg></div>';
  /* Efter det som redan står i panelen (raden #hus-topp överst). En
     halvbyggd karta från ett avbrutet försök tas bort först. */
  var gammal=el.querySelector('.hus-karta');if(gammal)el.removeChild(gammal);
  el.insertAdjacentHTML('beforeend',h);
  var svg=$('hus-svg'),karta=$('hus-karta');
  /* v905: håll inne på husbilden ska inte ge telefonens bildmeny ("Kopiera bild"). */
  try{karta.addEventListener('contextmenu',function(e){e.preventDefault();});}catch(e){}
  try{document.body.classList.add('hus-sida');
    document.body.classList.toggle('vaggplatta',!!arVaggplattaVy());}catch(e){}
  /* Tryckytorna: solpanelerna, uterummet, Breveden, Snickarboa, bilarna. */
  var yt=$('hus-ytor');
  (typeof HUS_YTOR!=='undefined'?HUS_YTOR:[]).forEach(function(y){
    var e=y.p?document.createElementNS(NS,'polygon'):(y.c?document.createElementNS(NS,'circle'):document.createElementNS(NS,'rect'));
    if(y.p)e.setAttribute('points',y.p);
    else if(y.c){e.setAttribute('cx',y.c[0]);e.setAttribute('cy',y.c[1]);e.setAttribute('r',y.c[2]);}
    else{e.setAttribute('x',y.r[0]);e.setAttribute('y',y.r[1]);e.setAttribute('width',y.r[2]);e.setAttribute('height',y.r[3]);e.setAttribute('rx',8);}
    e.setAttribute('class','hus-yta'+(y.hall?' hus-yta-hall':'')+(y.c40?' hus-yta-c40':'')+(y.ex40?' hus-yta-ex40':''));
    if(y.c40)e.style.display='none';   /* v862: visas av husBilarUppd när C40 står där */
    /* v924: en yta med både tryck och håll (Snickarboa) struntar i klicket som
       kommer direkt efter hålltrycket – annars öppnades båda popuperna. */
    if(y.pop)e.setAttribute('onclick',y.hall?"if(Date.now()-(_husHallAt||0)>1200)openDetail('"+y.pop+"')":"openDetail('"+y.pop+"')");
    /* Håll inne: äppelträdet öppnar inställningarna (väggplattan har ingen meny). */
    if(y.hall)try{var hf=new Function(y.hall);hallInne(e,function(){_husHallAt=Date.now();hf();});}catch(x){}
    yt.appendChild(e);});
  try{husBilarBygg(svg,NS);}catch(e){}   /* v858: bilarna, under ljuset */
  try{husTakBygg(svg,NS);}catch(e){}   /* v850: burspråkets tak, under ljuset */
  husLjusBygg(el,svg,NS);
  el._ledn={};
  var lsvg=$('hus-ledn-svg')||svg;   /* v856: eget lager */
  HUS_LEDN.forEach(function(l){
    var bas=document.createElementNS(NS,'path');bas.setAttribute('d',l.d);
    bas.setAttribute('class',l.ledare?'hus-ledare':'hus-bas');
    bas.style.stroke=HUS_FARG[l.typ];lsvg.appendChild(bas);
    if(l.ledare)return;   /* etikettlinje: inget flöde */
    var fl=document.createElementNS(NS,'path');fl.setAttribute('d',l.d);fl.setAttribute('class','hus-flod');
    lsvg.appendChild(fl);el._ledn[l.id]={bas:bas,fl:fl};
  });
  try{husFlodTakt();}catch(e){}   /* v856: väggplattan */
  el._falt={};
  Object.keys(HUS_FALT).forEach(function(k){
    var f=HUS_FALT[k];
    /* v881: elrutan längst ner – samma fält, annat läge, och spotbandet i. En
       div, inte en knapp: spotbandet (en egen klickbar sektion) ligger inuti. */
    if(f.typ==='el'&&husElBotten()){
      f=Object.assign({},f,husElRad5()?HUS_EL_RAD5:HUS_EL_BOTTEN,{botten:true,rad5:husElRad5()});
      if(f.rad5)f.delar=(f.delar||[]).concat([{typ:'spot',pop:null,fn:'pbandTap()'}]);}
    var b=document.createElement(f.botten?'div':'button');
    if(!f.botten)b.type='button';
    b.className='hus-falt'+(f.liten?' liten':'');b.style.setProperty('--f',HUS_FARG[f.typ]);
    b.style.left=(f.x/1040*100)+'%';b.style.top=(f.y/1120*100)+'%';
    b.style.width=(f.w/1040*100)+'%';b.style.height=(f.h/1120*100)+'%';
    /* v886: elrutan längst ner står mot nederkanten och växer uppåt efter
       innehållet – siffrorna har en lägsta storlek i px (telefonen). */
    if(f.botten){b.style.top='auto';b.style.height='auto';b.style.bottom=((1120-(f.y+f.h))/1120*100)+'%';}
    b.setAttribute('onclick',f.fn||("openDetail('"+f.pop+"')"));
    if(f.typ==='vader')b.className+=' hus-vader';
    if(f.hoger)b.className+=' hoger';   /* v850: spegelvänd */
    /* v867: ELRUTAN – Elnät och Förbrukning i samma ruta, var sin halva med
       avdelare (som väderrutan). Halvorna fylls som de gamla rutorna (husFyll
       via el._falt.nat/.last) och öppnar var sin popup. */
    if(f.typ==='el'){
      b.className+=' hus-el'+(f.botten?' botten'+(f.rad5?' rad5':''):((f.delar||[]).length===4?' fyra':''));b.removeAttribute('onclick');
      var mal=b;
      if(f.botten){mal=document.createElement('div');mal.className='hel-rad';b.appendChild(mal);}
      (f.delar||[]).forEach(function(d,i){
        /* Två fält: avdelare emellan. Fyra (v879): rutnät, linjerna i CSS. */
        if(i&&!f.botten&&(f.delar||[]).length!==4)mal.appendChild(Object.assign(document.createElement('span'),{className:'hel-av'}));
        var h=document.createElement('span');h.className='hel-h';h.style.setProperty('--f',HUS_FARG[d.typ]);
        h.setAttribute('onclick',d.fn||("openDetail('"+d.pop+"')"));mal.appendChild(h);el._falt[d.typ]=h;});
      if(f.botten&&!f.rad5){var sp=document.createElement('div');sp.className='hel-spot';sp.id='hel-spot';b.appendChild(sp);}
    }
    /* v867: håll inne – väderrutan ligger över äppelträdet (inställningarna). */
    if(f.hall)try{hallInne(b,new Function(f.hall));}catch(x){}
    karta.appendChild(b);el._falt[k]=b;
  });
  el._byggd=true;
  if(husElBotten())try{spotIn();}catch(e){}   /* v881: spotbandet in i elrutan */
}
/* v881: elrutans läge – i hörnet (som väderrutan) eller längst ner med spotpriset. */
/* v883: längst ner är standard; "I hörnet" är valet. v884: "rad5" – längst
   ner med spotpriset som femte ruta i stället för bandet. */
/* v885: spotpriset som femte ruta är standard. */
function husElLageNu(){var v=(typeof CFG!=='undefined'&&CFG&&CFG.husElLage)||'rad5';return (v==='horn'||v==='botten')?v:'rad5';}
function husElBotten(){return husElLageNu()!=='horn'&&document.body.classList.contains('hus-sida');}
function husElRad5(){return husElLageNu()==='rad5'&&document.body.classList.contains('hus-sida');}
function cfgHusElLage(v){CFG.husElLage=(v==='horn'||v==='botten')?v:'rad5';saveCfg();try{location.reload();}catch(e){}}
/* v884: spotprisrutan – nu, färgat efter var det ligger mellan dygnets lägsta
   och högsta (samma färgskala som bandet), och lägsta/högsta i sina färger. */
function husSpotFyll(b){
  if(!b)return;
  var nu=spotAllIn(elprisNow()),lo=spotAllIn(elprisLo()),hi=spotAllIn(elprisHi());
  var fr=(nu!=null&&lo!=null&&hi!=null&&hi>lo)?Math.max(0,Math.min(1,(nu-lo)/(hi-lo))):0.5;
  var col=priceColor(fr),o=function(v){return v==null?'–':String(Math.round(v*100));};
  b.style.setProperty('--f',col);
  b.innerHTML='<span class="rub"><i></i>Spotpris</span>'
    +'<span class="v" style="color:'+col+'">'+o(nu)+'<small> öre</small></span>'
    +'<span class="u"><b style="color:'+priceColor(0)+'">↓'+o(lo)+'</b> <b style="color:'+priceColor(1)+'">↑'+o(hi)+'</b></span>';
  b.title='Spotpris nu '+o(nu)+' öre · idag '+o(lo)+'–'+o(hi)+' öre';
}
/* Ljuset i nattbilden: varmt sken från fönstren och utelamporna. Ligger under
   ledningarna. CSS visar det bara i mörkt tema. */
/* v858: BILARNA OVANIFRÅN (HUS_BILAR). bilSvg ritar en bil med skugga,
   kaross, rutor, speglar och lampor; färgerna sätts i CSS per modell och tema.
   Ligger under ljuset, så att parkeringslamporna lyser på dem. */
function bilSvg(m,cx,cy,tand){
  var W=m.W,L=m.L,x0=cx-W/2,y0=cy-L/2,p=function(d,kl){return '<path class="'+kl+'" d="'+d+'"/>';};
  var r=function(x,y,w,h,rx,kl){return '<rect class="'+kl+'" x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+rx+'"/>';};
  var g='<g class="hus-bil '+m.kl+(tand?' tand':'')+'" transform="translate('+x0+','+y0+')">';
  /* v874: OLÅST – lamporna lyser: sken på marken framför och bakom bilen
     (under karossen), och ljusare lampor (CSS .tand). */
  if(tand)g+='<ellipse class="bil-sken-fram" cx="'+(W/2)+'" cy="-16" rx="'+(W*0.8)+'" ry="24" fill="url(#bil-g-fram)"/>'
    +'<ellipse class="bil-sken-bak" cx="'+(W/2)+'" cy="'+(L+9)+'" rx="'+(W*0.62)+'" ry="13" fill="url(#bil-g-bak)"/>';
  g+=r(-1,4,W+2,L,m.rx+2,'bil-skugga');
  /* Kaross: rundad nos, rakare bak. */
  g+=p('M'+m.rx+',0 H'+(W-m.rx)+' Q'+W+',0 '+W+','+m.rx+' V'+(L-m.rb)+' Q'+W+','+L+' '+(W-m.rb)+','+L+' H'+m.rb+' Q0,'+L+' 0,'+(L-m.rb)+' V'+m.rx+' Q0,0 '+m.rx+',0 Z','bil-kaross');
  /* Skuldror: ljusare mittparti så karossen får form. */
  g+=r(4,6,W-8,L-12,m.rx-3,'bil-skuldra');
  /* Motorhuv-linjer. */
  g+=p('M'+(W*0.3)+',4 Q'+(W*0.32)+','+(m.vr*0.5)+' '+(W*0.33)+','+(m.vr-2)+' M'+(W*0.7)+',4 Q'+(W*0.68)+','+(m.vr*0.5)+' '+(W*0.67)+','+(m.vr-2),'bil-linje');
  /* Vindruta, tak, bakruta. */
  g+=p('M7,'+m.vr+' Q'+(W/2)+','+(m.vr-(m.vrBue||5))+' '+(W-7)+','+m.vr+' L'+(W-9)+','+m.tak+' H9 Z','bil-glas');
  g+=r(8,m.tak,W-16,m.bak-m.tak,5,'bil-tak');
  if(m.pano)g+=r(11,m.tak+3,W-22,m.bak-m.tak-6,4,'bil-pano');
  if(m.lucka)g+=r(13,m.tak+4,W-26,13,3,'bil-pano');
  if(m.reling){g+=r(9.5,m.tak+2,1.6,m.bak-m.tak-4,.8,'bil-reling');g+=r(W-11.1,m.tak+2,1.6,m.bak-m.tak-4,.8,'bil-reling');}
  if(m.br>0)g+=p('M9,'+m.bak+' H'+(W-9)+' L'+(W-8)+','+(m.bak+m.br)+' Q'+(W/2)+','+(m.bak+m.br+3)+' 8,'+(m.bak+m.br)+' Z','bil-glas');
  if(m.extra)g+=m.extra(W,L);   /* v875: modellens egna detaljer (XC60: bakruta, bromsljuslist) */
  /* Sidorutor som tunna band längs taket. */
  g+=r(5.5,m.vr+3,2.4,m.bak-m.vr-2,1.2,'bil-glas');g+=r(W-7.9,m.vr+3,2.4,m.bak-m.vr-2,1.2,'bil-glas');
  /* Speglar. */
  var sy=(m.spegelY!=null?m.spegelY:m.vr+1);
  g+='<ellipse class="bil-spegel" cx="-1.8" cy="'+sy+'" rx="2.8" ry="1.8"/><ellipse class="bil-spegel" cx="'+(W+1.8)+'" cy="'+sy+'" rx="2.8" ry="1.8"/>';
  /* Lampor fram och bak. */
  g+=m.fram(W,L);g+=m.bakl(W,L);
  return g+'</g>';
}
function husBilModell(namn){
  var M={
  ex40:{kl:'bil-ex40',W:50,L:116,rx:13,rb:10,vr:30,tak:47,bak:88,br:10,pano:true,
  /* "Thors hammare": T-formade ljus i framhörnen. */
  fram:function(W){return '<path class="bil-ljus" d="M4,7.5 Q5,4 10.5,3.4 M5.2,6.2 H11 M'+(W-4)+',7.5 Q'+(W-5)+',4 '+(W-10.5)+',3.4 M'+(W-5.2)+',6.2 H'+(W-11)+'"/>';},
  /* Smala, höga baklampor i hörnen. */
  bakl:function(W,L){return '<path class="bil-bak" d="M1.6,'+(L-16)+' V'+(L-5)+' Q2,'+(L-2)+' 5,'+(L-1.3)+' M'+(W-1.6)+','+(L-16)+' V'+(L-5)+' Q'+(W-2)+','+(L-2)+' '+(W-5)+','+(L-1.3)+'"/>';}},
  /* v862: C40 – coupé-taklinje: kortare tak, längre sluttande bakruta,
     glastak, Thors hammare fram och L-formade baklampor. */
  c40:{kl:'bil-c40',W:50,L:116,rx:13,rb:11,vr:30,tak:46,bak:80,br:17,pano:true,
  fram:function(W){return '<path class="bil-ljus" d="M4,7.5 Q5,4 10.5,3.4 M5.2,6.2 H11 M'+(W-4)+',7.5 Q'+(W-5)+',4 '+(W-10.5)+',3.4 M'+(W-5.2)+',6.2 H'+(W-11)+'"/>';},
  bakl:function(W,L){return '<path class="bil-bak" d="M1.6,'+(L-17)+' V'+(L-5)+' Q2,'+(L-2)+' 5,'+(L-1.3)+' H11 M'+(W-1.6)+','+(L-17)+' V'+(L-5)+' Q'+(W-2)+','+(L-2)+' '+(W-5)+','+(L-1.3)+' H'+(W-11)+'"/>';}},
  /* v875: XC60 2012 efter ovanbilden: lång motorhuv (~23 %), stor välvd
     vindruta, långt tak med silverfärgade takrails (ingen taklucka), en vit
     baklucka med ett tunt bromsljus tvärs över och den mörka bakrutan längst
     bak. Speglarna sitter en bit bakom vindrutans början; baklamporna är korta
     och kraftiga i hörnen och viker in en bit över bakluckan. */
  xc60:{kl:'bil-xc60',W:50,L:122,rx:12,rb:7,vr:28,vrBue:8,tak:51,bak:107,br:0,reling:true,spegelY:38,
  fram:function(W){return '<path class="bil-ljus" d="M3.2,9 Q4,4 11,2.6 M'+(W-3.2)+',9 Q'+(W-4)+',4 '+(W-11)+',2.6"/>';},
  bakl:function(W,L){return '<path class="bil-bak" d="M1.5,'+(L-15)+' V'+(L-6)+' Q1.9,'+(L-1.8)+' 8.5,'+(L-1.6)+' M'+(W-1.5)+','+(L-15)+' V'+(L-6)+' Q'+(W-1.9)+','+(L-1.8)+' '+(W-8.5)+','+(L-1.6)+'"/>';},
  extra:function(W,L){
    return '<rect class="bil-glas" x="7.5" y="'+(L-8.2)+'" width="'+(W-15)+'" height="5.2" rx="2"/>'
      +'<path class="bil-bak bil-bromsljus" d="M'+(W*0.24)+','+(L-12.2)+' H'+(W*0.76)+'"/>';}}
  };
  return M[namn]||null;
}
function husBilarBygg(svg,NS){
  if(typeof HUS_BILAR==='undefined'||!HUS_BILAR)return;
  /* v895: lappen över bildens målade EX40 – syns bara när EX40 inte är hemma. */
  try{if(typeof HUS_EX40_LAPP!=='undefined'&&HUS_EX40_LAPP){var L=HUS_EX40_LAPP;
    var defs=document.createElementNS(NS,'defs');svg.appendChild(defs);
    var lm=document.createElementNS(NS,'mask');lm.setAttribute('id','hus-ex40-mask');lm.setAttribute('maskUnits','userSpaceOnUse');
    lm.setAttribute('x','0');lm.setAttribute('y','0');lm.setAttribute('width','1040');lm.setAttribute('height','1120');
    var lf=document.createElementNS(NS,'filter');lf.setAttribute('id','hus-ex40-f');lf.setAttribute('x','-20%');lf.setAttribute('y','-20%');lf.setAttribute('width','140%');lf.setAttribute('height','140%');
    var fb=document.createElementNS(NS,'feGaussianBlur');fb.setAttribute('stdDeviation',String(L.mjuk||2));lf.appendChild(fb);defs.appendChild(lf);
    var lr=document.createElementNS(NS,'rect');lr.setAttribute('x',L.r[0]);lr.setAttribute('y',L.r[1]);lr.setAttribute('width',L.r[2]);lr.setAttribute('height',L.r[3]);
    lr.setAttribute('fill','#fff');lr.setAttribute('filter','url(#hus-ex40-f)');lm.appendChild(lr);defs.appendChild(lm);
    var lg=document.createElementNS(NS,'g');lg.setAttribute('class','hus-lapp hus-ex40-lapp');lg.setAttribute('mask','url(#hus-ex40-mask)');lg.style.display='none';
    ['natt','dag'].forEach(function(v){var im=document.createElementNS(NS,'image');
      im.setAttribute('class','hus-lapp-'+v);im.setAttribute('x','0');im.setAttribute('y',String(L.dy||0));
      im.setAttribute('width','1040');im.setAttribute('height','1120');im.setAttribute('preserveAspectRatio','none');lg.appendChild(im);});
    svg.appendChild(lg);try{husLappBild();}catch(e){}}}catch(e){}
  var g=document.createElementNS(NS,'g');g.setAttribute('class','hus-bilar');svg.appendChild(g);
  husBilarUppd();
}
/* v862: C40 på uppfarten när den är hemma. Ritas bara om när det ändras. */
function husBilarUppd(){
  var g=document.querySelector('#hus-svg .hus-bilar');if(!g)return;
  var c40=false,ex40=true;
  try{c40=!!(DEV.car&&DATA[DEV.car]&&carHome(DEV.car))&&typeof HUS_BILAR_TRE!=='undefined';}catch(e){}
  /* v895: EX40 bara när den är hemma (som C40). Saknas uppgiften står den kvar. */
  try{if(DEV.car2&&DATA[DEV.car2]&&cap(DEV.car2,'distance')!=null)ex40=!!carHome(DEV.car2);}catch(e){}
  var lista=(c40?HUS_BILAR_TRE:HUS_BILAR).filter(function(b){return ex40||b.modell!=='ex40';});
  /* v874: lamporna tänds när bilen är olåst – bara när den är hemma (annars
     står den inte på uppfarten). Bilar utan Homey-enhet (XC60) lyser aldrig. */
  var tand=lista.map(function(b){try{var id=b.enhet&&DEV[b.enhet];
    return !!(id&&DATA[id]&&cap(id,'locked')===false&&carHome(id));}catch(e){return false;}});
  var nyckel=(c40?'3':'2')+(ex40?'e':'-')+tand.map(function(t){return t?1:0;}).join('');
  if(g._nyckel===nyckel)return;g._nyckel=nyckel;
  var h='<defs><radialGradient id="bil-g-fram"><stop offset="0" stop-color="#fff2c8" stop-opacity=".85"/><stop offset=".55" stop-color="#fff2c8" stop-opacity=".3"/><stop offset="1" stop-color="#fff2c8" stop-opacity="0"/></radialGradient>'
    +'<radialGradient id="bil-g-bak"><stop offset="0" stop-color="#ff3b3b" stop-opacity=".6"/><stop offset="1" stop-color="#ff3b3b" stop-opacity="0"/></radialGradient></defs>';
  lista.forEach(function(b,i){var m=husBilModell(b.modell);if(m)h+=bilSvg(m,b.cx,b.cy,tand[i]);});
  g.innerHTML=h;
  try{document.querySelectorAll('.hus-yta-c40').forEach(function(e){e.style.display=c40?'':'none';});}catch(e){}
  /* v895: EX40 borta – lappen täcker bildens bil, och dess tryckyta försvinner. */
  try{var lp=document.querySelector('#hus-svg .hus-ex40-lapp');if(lp)lp.style.display=ex40?'none':'';}catch(e){}
  try{document.querySelectorAll('.hus-yta-ex40').forEach(function(e){e.style.display=ex40?'':'none';});}catch(e){}
}
/* v856: FLÖDET PÅ VÄGGPLATTAN. En CSS-animation räknas om i varje bildruta;
   på den äldre plattan blev det lagg. Där drivs flödet i stället härifrån med
   HUS_FLOD_FPS steg i sekunden (samma fart och riktning: animationDuration och
   .bak som husRita sätter), och står still när sidan inte syns. CSS stänger av
   animationen (body.vaggplatta .hus-flod). Andra enheter rörs inte. */
function husFlodTakt(){
  if(window._husFlodTakt||!document.body.classList.contains('vaggplatta'))return;
  try{if(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;}catch(e){}
  /* v859: ledningarna och deras fart/riktning läses varannan sekund, inte i
     varje steg (querySelectorAll och stilläsningen var den största posten i
     profilen), och bara ändrade värden skrivs. */
  var lista=[],last=-1e9;
  window._husFlodTakt=setInterval(function(){
    if(document.hidden)return;
    var nu=performance.now();
    if(nu-last>2000){last=nu;lista=[];
      document.querySelectorAll('#hus-ledn-svg .hus-flod').forEach(function(e){
        if(e.classList.contains('av'))return;
        lista.push({e:e,d:parseFloat(e.style.animationDuration)||1.1,bak:e.classList.contains('bak'),v:null});});}
    var t=nu/1000;
    for(var i=0;i<lista.length;i++){var o=lista[i],f=(t/o.d)%1;if(o.bak)f=1-f;
      var v=String(Math.round(-32*f));if(v!==o.v){o.v=v;o.e.style.strokeDashoffset=v;}}
  },Math.round(1000/HUS_FLOD_FPS));
}
/* v850: små tak (HUS_SMATAK) – tre plan, kant och skugga, klippta vid husets
   takkant så att de ligger under hustaket. Färgerna sätts i CSS per tema. */
function husTakBygg(svg,NS){
  if(typeof HUS_SMATAK==='undefined'||!HUS_SMATAK)return;
  var defs=document.createElementNS(NS,'defs');svg.appendChild(defs);
  HUS_SMATAK.forEach(function(t,i){
    /* v869: LAPPEN. Bilden har ett eget målat burspråk i väggen ovanför
       hustaket; när taket dras in under hustaket skulle det synas. Det täcks
       med samma bild flyttad dx i sidled – väggen bredvid, med samma paneler.
       Dag- och nattbilden följer temat som bilderna under (husLappBild). */
    if(t.lapp){
      /* Mjuka kanter: en mask med lätt oskärpa i stället för en hård klippning. */
      var lid='hus-lapp-mask-'+i,lm=document.createElementNS(NS,'mask');lm.setAttribute('id',lid);
      lm.setAttribute('maskUnits','userSpaceOnUse');lm.setAttribute('x','0');lm.setAttribute('y','0');lm.setAttribute('width','1040');lm.setAttribute('height','1120');
      var lf=document.createElementNS(NS,'filter');lf.setAttribute('id',lid+'-f');lf.setAttribute('x','-20%');lf.setAttribute('y','-20%');lf.setAttribute('width','140%');lf.setAttribute('height','140%');
      var fb=document.createElementNS(NS,'feGaussianBlur');fb.setAttribute('stdDeviation',String(t.lapp.mjuk||1.6));lf.appendChild(fb);defs.appendChild(lf);
      var lr=document.createElementNS(NS,'rect');lr.setAttribute('x',t.lapp.r[0]);lr.setAttribute('y',t.lapp.r[1]);
      lr.setAttribute('width',t.lapp.r[2]);lr.setAttribute('height',t.lapp.r[3]);lr.setAttribute('fill','#fff');lr.setAttribute('filter','url(#'+lid+'-f)');
      lm.appendChild(lr);defs.appendChild(lm);
      var lg=document.createElementNS(NS,'g');lg.setAttribute('class','hus-lapp');lg.setAttribute('mask','url(#'+lid+')');
      ['natt','dag'].forEach(function(v){var im=document.createElementNS(NS,'image');
        im.setAttribute('class','hus-lapp-'+v);im.setAttribute('x',String(t.lapp.dx));im.setAttribute('y','0');
        im.setAttribute('width','1040');im.setAttribute('height','1120');im.setAttribute('preserveAspectRatio','none');lg.appendChild(im);});
      svg.appendChild(lg);husLappBild();
    }
    var id='hus-tak-klipp-'+i,cp=document.createElementNS(NS,'clipPath');cp.setAttribute('id',id);
    var r=document.createElementNS(NS,'rect');r.setAttribute('x','0');r.setAttribute('y','0');
    r.setAttribute('width','1040');r.setAttribute('height',String(t.kant));cp.appendChild(r);defs.appendChild(cp);
    var g=document.createElementNS(NS,'g');g.setAttribute('class','hus-tak');g.setAttribute('clip-path','url(#'+id+')');
    var poly=function(kl,pts,extra){var p=document.createElementNS(NS,'polygon');p.setAttribute('class',kl);p.setAttribute('points',pts);
      if(extra)p.setAttribute('transform',extra);g.appendChild(p);};
    poly('tak-skugga',t.skugga,'translate(2.5,3)');
    poly('tak-v',t.v);poly('tak-f',t.f);poly('tak-h',t.h);
    var k=t.v.split(' '),hh=t.h.split(' ');
    poly('tak-kant',[k[0],k[1],hh[0],hh[1]].join(' '));
    var ras=document.createElementNS(NS,'path');ras.setAttribute('class','tak-ras');
    ras.setAttribute('d','M'+k[1]+' L'+k[2]+' L'+hh[0]);g.appendChild(ras);
    svg.appendChild(g);
  });
}
/* v869: lappens bilder följer årstidens bildpar (husRita byter vid behov). */
function husLappBild(){
  var bn=husBildNamn();
  document.querySelectorAll('#hus-svg .hus-lapp image').forEach(function(im){
    var u='bild/hus-'+bn+(im.getAttribute('class')==='hus-lapp-natt'?'-natt':'')+'.webp';
    if(im.getAttribute('href')!==u)im.setAttribute('href',u);});
}
function husLjusBygg(el,svg,NS){
  function ny(t,a){var e=document.createElementNS(NS,t);for(var k in a)e.setAttribute(k,a[k]);return e;}
  var defs=ny('defs',{});
  function radial(id,farg,stops){var r=ny('radialGradient',{id:id});
    stops.forEach(function(st){r.appendChild(ny('stop',{offset:st[0],'stop-color':farg,'stop-opacity':st[1]}));});
    defs.appendChild(r);}
  radial('hus-g-u','#ffd48a',[['0','1'],['.3','.6'],['1','0']]);      /* utelamporna – varmt, som glödlampor */
  radial('hus-g-r','#ffbe63',[['0','.6'],['.45','.32'],['1','0']]);   /* glastaken */
  /* Fönsterskenet: starkast vid fönstret, tonar ut. Ritas i fönstrets egna
     koordinater (ut = +x), så samma gradient fungerar åt alla håll. */
  var lg=ny('linearGradient',{id:'hus-g-f',x1:'0',y1:'0',x2:'1',y2:'0'});
  [['0','.85'],['.35','.42'],['1','0']].forEach(function(st){
    lg.appendChild(ny('stop',{offset:st[0],'stop-color':'#ffb54d','stop-opacity':st[1]}));});
  defs.appendChild(lg);
  var fl=ny('filter',{id:'hus-mjuk',x:'-30%',y:'-30%',width:'160%',height:'160%'});
  fl.appendChild(ny('feGaussianBlur',{stdDeviation:'7'}));
  defs.appendChild(fl);
  /* Mildare suddning för utelamporna nära ett hörn – deras sken är litet. */
  var fl2=ny('filter',{id:'hus-mjuk-l',x:'-30%',y:'-30%',width:'160%',height:'160%'});
  fl2.appendChild(ny('feGaussianBlur',{stdDeviation:'3'}));
  defs.appendChild(fl2);
  /* Taken som mask: vitt = ljus syns, svart (taken) = ljus döljs. */
  /* Två masker: fönstren döljs av HUS_TAK, utelamporna dessutom av de lägre
     taken (poolrummet), som fönstren i stora huset lyser ut över. */
  function takMask(id,lista){
    var mk=ny('mask',{id:id,maskUnits:'userSpaceOnUse',x:'0',y:'0',width:'1040',height:'1120'});
    mk.appendChild(ny('rect',{x:0,y:0,width:1040,height:1120,fill:'#fff'}));
    lista.forEach(function(t){
      mk.appendChild(t.p?ny('polygon',{points:t.p,fill:'#000'}):ny('rect',{x:t.r[0],y:t.r[1],width:t.r[2],height:t.r[3],fill:'#000'}));});
    defs.appendChild(mk);}
  var tak=typeof HUS_TAK!=='undefined'?HUS_TAK:[],lag=typeof HUS_TAK_LAG!=='undefined'?HUS_TAK_LAG:[];
  /* v854: de små taken (burspråket) döljer också fönsterljuset – fönstren går
     in under taket och skenet syns bara utanför takfoten. Konturen tas ur
     HUS_SMATAK, så masken alltid följer taket. */
  try{tak=tak.concat((typeof HUS_SMATAK!=='undefined'?HUS_SMATAK:[]).map(function(t){
    var k=t.v.split(' '),h=t.h.split(' ');return {p:[k[0],k[1],h[0],h[1]].join(' ')};}));}catch(e){}
  takMask('hus-tak-mask',tak);
  takMask('hus-tak-mask-ute',tak.concat(lag));
  svg.appendChild(defs);
  var lj=ny('g',{'class':'hus-ljus'});
  /* Utelamporna maskas också av taken: ljuset från en lampa nära ett hörn
     tonar runt hörnet ute på marken, men aldrig uppe på taket – förut gick
     kilarna rakt över Brevedens tak med en skarp kant. */
  var ute=ny('g',{'class':'hus-ute',mask:'url(#hus-tak-mask-ute)'});
  /* Själva lamporna (de små ljusa punkterna) ligger också under taken: en
     lampa på väggen syns som en halv punkt ut från väggen, en lampa som sitter
     lite in under taket syns inte alls – precis som fönstren. */
  var karnor=ny('g',{'class':'hus-ute-karnor',mask:'url(#hus-tak-mask-ute)'});
  /* Väggens sken: ett halvt sken ut från väggen, ritat i lampans egna
     koordinater (ut = +x) med en gradient kring origo. */
  var gv=ny('radialGradient',{id:'hus-g-v',gradientUnits:'userSpaceOnUse',cx:'0',cy:'0',r:'46'});
  [['0','1'],['.3','.6'],['1','0']].forEach(function(st){
    gv.appendChild(ny('stop',{offset:st[0],'stop-color':'#ffd48a','stop-opacity':st[1]}));});
  defs.appendChild(gv);
  /* En utelampa kan följa en lampa i Homey (sjätte värdet, t.ex.
     'Breveden/Utebelysning'): då lyser den bara när lampan är på. Annars
     lyser den alltid i nattbilden (de tänds automatiskt på kvällen). */
  var uteKallor=[];
  /* Skenen skalas med utelampornas styrka (husUteRita): grundtransform + scale. */
  el._uteSken=[];el._uteGrupp=ute;
  HUS_UTE.forEach(function(p){
    var nyckel=p[5],id=nyckel&&HUS_LAMPOR[nyckel];
    var ute0=ute,karnor0=karnor;
    if(id){
      var gu=ny('g',{'class':'hus-fonster'}),gk=ny('g',{'class':'hus-fonster'});
      ute0.appendChild(gu);karnor0.appendChild(gk);
      uteKallor.push({kalla:{ids:[id],baraPa:true},g:gu},{kalla:{ids:[id],baraPa:true},g:gk});
      ute=gu;karnor=gk;
    }
    ritaUte(p);
    ute=ute0;karnor=karnor0;
  });
  function ritaUte(p){
    if(p.length>2&&p[2]!=null){
      var vg=ny('g',{transform:'translate('+p[0]+','+p[1]+') rotate('+p[2]+')'});
      /* En sektor kring riktningen: 180° på en vägg, 270° på ett hörn. */
      var sp=Math.max(30,Math.min(359,p[3]||180)),R=46;
      function sektor(a0,a1){var r0=a0*Math.PI/180,r1=a1*Math.PI/180;
        return 'M0,0 L'+(R*Math.cos(r0)).toFixed(1)+','+(R*Math.sin(r0)).toFixed(1)
          +' A'+R+','+R+' 0 '+((a1-a0)>180?1:0)+' 1 '+(R*Math.cos(r1)).toFixed(1)+','+(R*Math.sin(r1)).toFixed(1)+' Z';}
      /* Nära ett hörn (femte värdet ±1): ljuset fortsätter mjukt runt hörnet
         på den sidan, i smala kilar som tonar ut över 90°. Halvcirkeln ligger
         då i samma suddade grupp som kilarna – annars syns ett skarpt hopp
         där de möts nedanför hörnet. Mot taken klipper takmasken ändå skarpt. */
      var hs=p[4]===1||p[4]===-1?p[4]:0;
      var huvud=ny('path',{d:sektor(-sp/2,sp/2),fill:'url(#hus-g-v)'});
      if(!hs)vg.appendChild(huvud);
      if(hs){var mj=ny('g',{filter:'url(#hus-mjuk-l)'});mj.appendChild(huvud);
        [.88,.68,.5,.34,.2,.09].forEach(function(o,k){
          var a0=sp/2+k*15,a1=a0+15.5;
          mj.appendChild(ny('path',{d:hs>0?sektor(a0,a1):sektor(-a1,-a0),fill:'url(#hus-g-v)',opacity:o}));});
        vg.appendChild(mj);}
      ute.appendChild(vg);el._uteSken.push({e:vg,t:vg.getAttribute('transform')});
      karnor.appendChild(ny('circle',{cx:p[0],cy:p[1],r:4,fill:'#ffe6b0'}));return;}
    var fg=ny('g',{transform:'translate('+p[0]+','+p[1]+')'});
    fg.appendChild(ny('circle',{cx:0,cy:0,r:36,fill:'url(#hus-g-u)'}));
    ute.appendChild(fg);el._uteSken.push({e:fg,t:fg.getAttribute('transform')});
    karnor.appendChild(ny('circle',{cx:p[0],cy:p[1],r:4,fill:'#ffe6b0'}));}
  lj.appendChild(ute);
  lj.appendChild(karnor);
  /* Glastaken först, så att fönstrens sken ligger ovanpå. */
  /* v890: sken med mask (burspråket) syns bara utanför taken; med lampor följer
     skenet just dem, annars hela rummet. */
  var glasMask=ny('g',{mask:'url(#hus-tak-mask)'});lj.appendChild(glasMask);
  var kallor=HUS_GLASTAK.map(function(t){
    var g=ny('g',{'class':'hus-fonster'});
    g.appendChild(ny('ellipse',{cx:t.sken[0],cy:t.sken[1],rx:t.sken[2],ry:t.sken[3],fill:'url(#hus-g-r)','data-rx':t.sken[2],'data-ry':t.sken[3]}));
    (t.tak||[]).forEach(function(r){
      g.appendChild(ny('rect',{x:r[0],y:r[1],width:r[2],height:r[3],rx:3,fill:'#ffd08a','class':'hus-glastak'}));});
    (t.mask?glasMask:lj).appendChild(g);
    var kalla=(t.lampor&&t.lampor.length)?{ids:t.lampor.map(function(n){return HUS_LAMPOR[n];}).filter(Boolean)}:(HUS_RUM[t.rum]||{});
    return {kalla:kalla,g:g,styrka:t.styrka||1};});
  /* Fönstren: skenet är en kägla som vidgar sig ut från fönstret; längden
     följer dimningen (data-l skalas i husLjusRita). Rutan i väggen är fast.
     Fönster som följer hela rummet delar en grupp; fönster med egna lampor
     (femte värdet) får en grupp per lampval. */
  function fonster(g,p){
    var w=p[3]||28,h=w/2,L=80,S=34;
    var fg=ny('g',{transform:'translate('+p[0]+','+p[1]+') rotate('+p[2]+')'});
    var sk=ny('g',{'data-l':'1'});
    sk.appendChild(ny('polygon',{points:'0,'+(-h)+' 0,'+h+' '+L+','+(h+S)+' '+L+','+(-h-S),
      fill:'url(#hus-g-f)',filter:'url(#hus-mjuk)'}));
    fg.appendChild(sk);
    fg.appendChild(ny('rect',{x:-2.5,y:-h,width:5,height:w,rx:1.5,fill:'#ffe6b3'}));
    g.appendChild(fg);
  }
  /* Fönstren i en egen grupp som maskas av taken. */
  var fonGrp=ny('g',{mask:'url(#hus-tak-mask)'});lj.appendChild(fonGrp);
  HUS_FONSTER.forEach(function(f){
    var grupper={};
    f.p.forEach(function(p){
      var egna=(p[4]&&p[4].length)?p[4]:null,nyckel=egna?egna.join('|'):'';
      if(!grupper[nyckel]){
        var g=ny('g',{'class':'hus-fonster'});fonGrp.appendChild(g);
        var kalla=egna?{ids:egna.map(function(n){return HUS_LAMPOR[n];}).filter(Boolean)}:(HUS_RUM[f.rum]||{});
        grupper[nyckel]=g;kallor.push({kalla:kalla,g:g,fonster:true});}
      fonster(grupper[nyckel],p);});
  });
  el._fonster=kallor.concat(uteKallor);
  svg.appendChild(lj);
}
/* Ljuset från en källa, 0–1, eller null om ingen lampa lyser: den starkast
   dimmade tända lampan. En lampa utan dimning (fönsterlamporna) räknas som
   full. Alla lampor som faktiskt lyser räknas, även de som är dolda i
   rumsvyn (t.ex. Styrbord i uterummet).
   k.zon = lamporna i zonen (utom k.utan), k.bara = en enda lampa,
   k.ids = just de här lamporna (fönster med egna lampor). */
function husKallaLjus(k){
  var max=null;
  Object.keys(DATA).forEach(function(id){
    var d=DATA[id];if(!d)return;
    /* Uttryckligen valda lampor: precis de, oavsett typ. */
    if(k.ids){if(k.ids.indexOf(id)<0||cap(id,'onoff')!==true)return;
      /* Utelamporna: på eller av räcker (Utebelysning rapporterar dim 0 när den är på). */
      if(k.baraPa){max=1;return;}
      var di=cap(id,'dim');di=(di==null||!isFinite(di))?1:Math.max(0,Math.min(1,di));
      max=Math.max(max==null?0:max,di);return;}
    if(HUS_EJ_FONSTER[id])return;
    if(k.bara){if(id!==k.bara)return;}
    else if(!k.zon||d.zone!==k.zon||id===k.utan)return;
    if(!d.capabilitiesObj||!d.capabilitiesObj.onoff)return;
    var lampa=!!(RUM_LAMPA[id]||/fönster/i.test(rNamn(d))||rKlass(d)==='light');
    if(!lampa||cap(id,'onoff')!==true)return;
    var dm=cap(id,'dim');
    /* v951: utan dimning full styrka – utom de lampor HUS_LJUS_UTAN_DIM säger är svagare. */
    dm=(dm==null||!isFinite(dm))?((typeof HUS_LJUS_UTAN_DIM!=='undefined'&&HUS_LJUS_UTAN_DIM[id]!=null)?HUS_LJUS_UTAN_DIM[id]:1):Math.max(0,Math.min(1,dm));
    max=Math.max(max==null?0:max,dm);});
  return max;
}
/* Mängden ljus följer dimningen: både hur starkt och hur långt skenet når.
   En lampa på lägsta dimning ger ett svagt men synligt sken. */
/* Hur mycket fönstren lyser, i procent (Inställningar → Husbilden). 75 som
   standard. Under 100 blir skenet svagare, över 100 både starkare och längre. */
function husFonsterStyrka(){var v=(typeof CFG!=='undefined'&&CFG&&CFG.husFonster!=null)?+CFG.husFonster:75;
  return isFinite(v)?Math.max(0.2,Math.min(1.5,v/100)):0.75;}
/* Utelampornas styrka, i procent (Inställningar → Husbilden). 100 som standard.
   Under 100 blir skenet svagare, över 100 både starkare och större. */
function husUteStyrka(){var v=(typeof CFG!=='undefined'&&CFG&&CFG.husUte!=null)?+CFG.husUte:100;
  return isFinite(v)?Math.max(0.2,Math.min(1.5,v/100)):1;}
function husUteRita(el){
  var u=husUteStyrka(),k=u>1?Math.sqrt(u):1;
  if(el._uteGrupp)el._uteGrupp.style.opacity=String(Math.min(1,u));
  (el._uteSken||[]).forEach(function(x){x.e.setAttribute('transform',x.t+(k!==1?' scale('+k.toFixed(3)+')':''));});
}
function husLjusRita(el){
  try{husUteRita(el);}catch(e){}
  var fs=husFonsterStyrka();
  (el._fonster||[]).forEach(function(f){
    /* v835: ljuset följer dimningen tydligare. Förut gav 1 % och 12 % nästan
       samma sken (0,26 mot 0,34 i styrka). Nu en kurva som liknar hur en
       dimmad lampa upplevs: 1 % ≈ 0,06, 12 % ≈ 0,28, 50 % ≈ 0,66, 100 % = 1.
       Utelamporna (bara på/av) påverkas inte. */
    /* v890: lägre dimning syns mer – exponent 0,45 (förut 0,6) och längre
       sken på låg nivå. 1 % ≈ 0,13, 12 % ≈ 0,38, 30 % ≈ 0,58, 100 % = 1. En
       lampa på 12 % (burspråket) syntes knappt bredvid uterummets 30 %. */
    var l=husKallaLjus(f.kalla),pa=l!=null,u=pa?Math.pow(Math.max(0,Math.min(1,l)),0.45):1;
    var k=pa?0.45+0.55*u:1;
    /* Styrkan i inställningarna gäller fönster, glasdörrar och glastaken –
       förut inte glastaken, som därför lyste starkare än fönstren. */
    var ff=(f.kalla&&f.kalla.baraPa)?1:fs;
    if(ff>1)k*=Math.sqrt(ff);
    f.g.classList.toggle('pa',pa);
    f.g.style.opacity=pa?String(Math.min(1,Math.max(0.06,u)*ff*(f.styrka||1))):'';
    Array.prototype.forEach.call(f.g.querySelectorAll('[data-l]'),function(c){
      c.setAttribute('transform','scale('+k.toFixed(3)+',1)');});
    Array.prototype.forEach.call(f.g.querySelectorAll('[data-rx]'),function(c){
      c.setAttribute('rx',(+c.getAttribute('data-rx')*k).toFixed(1));
      c.setAttribute('ry',(+c.getAttribute('data-ry')*k).toFixed(1));});});
}
/* Väggplattan (kiosk): har ingen rört skärmen på HUS_VILA_MS skrollar sidan
   mjukt upp till huset igen. Inte medan en popup är öppen. */
function husViloKoll(){
  var b=document.body;if(!b||!b.classList.contains('kiosk')||!b.classList.contains('hus-sida'))return;
  /* Bara väggplattan – andra plattor står kvar där man skrollat. */
  try{if(!arVaggplattaVy())return;}catch(e){return;}
  if(Date.now()-_husAktiv<HUS_VILA_MS)return;
  var bk=document.getElementById('dlg-back');if(bk&&bk.classList.contains('open'))return;
  /* Står väggplattan på en annan vy (Väder via väderkortet) går den hem –
     den har ingen meny att gå tillbaka med. */
  try{var hem=document.getElementById('view-flode');if(hem&&hem.classList.contains('hidden')){goHome();return;}}catch(e){}
  if((window.scrollY||document.documentElement.scrollTop||0)>0){
    try{window.scrollTo({top:0,behavior:'smooth'});}catch(e){window.scrollTo(0,0);}}
}
/* Väderkortet: ikon och temperatur, lägst/högst i dag och vind med pil –
   samma värden som väderkortet på Väder-sidan (buildWeatherCompactHTML). */
/* v855: VÄDERKORTET, omgjort. Rad 1: ikon (SMHI:s symbol för timmen, annars
   Homeys väderläge), temperatur, lägst/högst och vind med byar. Rad 2:
   väderläget och upplevd temperatur. Rad 3: de närmaste fem timmarna. */
function husVaderFyll(b){
  if(!b)return;
  var sit=cap(DEV.smhi,'measure_weather_situation_cp'),t=cap(DEV.outdoor,'measure_temperature');
  var kn=cap(DEV.smhi,'air_temperature_feels_like_cp');
  var ex={min:null,max:null};try{ex=tempExtremes(t)||ex;}catch(e){}
  var ws=null,by=null;try{ws=vindMs();by=byMs();}catch(e){}
  var wd=cap(DEV.windNet,'measure_wind_angle');if(wd==null)wd=cap(DEV.smhi,'measure_wind_direction_cp');
  var g=function(v){return v==null||!isFinite(v)?'–':num(v,0)+'°';};
  var nu=Date.now(),fc=(typeof FORECAST!=='undefined'&&FORECAST?FORECAST:[]).filter(function(f){return f.t>=nu-1800000;});
  var ik=fc.length?vpIkon(vpSym(fc[0])[0]):icon(wxIcon(sit));
  /* v865: väder | vind, lika stora, avdelare emellan; "känns" under vädret,
     lägst/högst i dag under vinden. */
  var h='<span class="hv2-topp">'
    +'<span class="hv2-kol"><span class="hv2-rad"><span class="hv2-ic">'+ik+'</span>'
    +'<span class="hv2-t">'+(t==null?'–':num(t,1)+'°')+'</span></span>'
    +'<span class="hv2-sit"><span class="hv2-sitT">'+esc(sit||'Väder')+(kn!=null&&isFinite(kn)?'\u00a0·\u00a0':'')+'</span>'
    +(kn!=null&&isFinite(kn)?'<span class="hv2-kn">känns '+num(kn,0)+'°</span>':'')+'</span></span>'
    +'<span class="hv2-av"></span>'
    +'<span class="hv2-kol"><span class="hv2-rad"><span class="hv2-vic">'+windArrow(wd,null,null)+'</span>'
    +'<span class="hv2-t">'+(ws==null?'–':num(ws,0))+(by!=null&&isFinite(by)?'<small>('+num(by,0)+')</small>':'')+'<small class="hv2-enh">m/s</small></span></span>'
    +'<span class="hv2-sit hv2-hl"><span class="hv2-lag"><i>↓</i>'+g(ex.min)+'</span>\u2002<span class="hv2-hog"><i>↑</i>'+g(ex.max)+'</span></span></span>'
    +'</span>';
  /* De närmaste timmarna: nästa hela timme och fyra till. */
  var tim=fc.filter(function(f){return f.t>nu;}).slice(0,5);
  if(tim.length){
    var torr=!tim.some(function(f){return f.p!=null&&f.p>=0.1;});
    h+='<span class="hv2-tim'+(torr?' torr':'')+'">';
    tim.forEach(function(f){var d=new Date(f.t),sy=vpSym(f);
      h+='<span class="hv2-h"><span class="hv2-hk">'+('0'+d.getHours()).slice(-2)+'</span>'
        +'<span class="hv2-hi">'+vpIkon(sy[0])+'</span>'
        +'<span class="hv2-ht">'+(f.temp==null?'–':num(f.temp,0)+'°')+'</span>'
        +'<span class="hv2-hp">'+(f.p!=null&&f.p>=0.1?num(f.p,1):'')+'</span></span>';});
    h+='</span>';
  }else h+='<span class="hv2-tim hv2-tom">Prognosen hämtas från SMHI\u2026</span>';
  /* v861: oförändrat innehåll ritas inte om (husVaderFyll körs vid varje
     uppdatering). Bara när rutan syns räknas den som klar – annars kan inte
     raden mätas. */
  if(b._hv===h&&b.clientWidth)return;
  b.innerHTML=h;
  b.title=(sit||'Väder')+' – öppna Väder';
  husVaderPassa(b);
  b._hv=b.clientWidth?h:null;
}
/* v861: TOPPRADEN SKA RYMMAS. I kyla och blåst (−12,3°, ↓−15° ↑−10°, 14 (22) m/s)
   gick hög/låg och vinden utanför rutan. Ett steg i taget: huvudtemperaturen och
   ikonen mindre, sedan utan "m/s", sedan hög/låg och vind något mindre. Måtten
   är i cqw och följer rutan, så ett steg som räcker gäller i alla storlekar. */
function husVaderPassa(b){
  try{
    b.classList.remove('tat1','tat2','tat3','tat4','utan-sit');
    /* v865: två halvor – var och en ska rymma sin rad (väder resp. vind). */
    var rader=b.querySelectorAll('.hv2-rad');if(!rader.length||!rader[0].parentNode.clientWidth)return;
    var for_=function(){for(var i=0;i<rader.length;i++){if(rader[i].scrollWidth>rader[i].parentNode.clientWidth+1)return true;}return false;};
    for(var k=1;k<=4&&for_();k++)b.classList.add('tat'+k);
    /* Ryms inte väderläget helt ("Växlande molnighet") står bara "känns" kvar –
       ikonen visar redan läget, och ett avhugget ord säger ingenting. */
    b.classList.remove('utan-sit');
    var st=b.querySelector('.hv2-sitT');if(st&&st.scrollWidth>st.clientWidth+1)b.classList.add('utan-sit');
  }catch(e){}
}

function husFyll(b,rub,w,under){
  var t=husTal(w);
  b.innerHTML='<span class="rub"><i></i>'+esc(rub)+'</span><span class="v">'+t[0]+'<small> '+t[1]+'</small></span>'
    +(under?'<span class="u">'+esc(under)+'</span>':'');
  b.classList.toggle('noll',!(w!=null&&Math.abs(w)>=50));
}
/* Små rutor: en ikon, effekten och ev. en kort tilläggstext (laddnivån). */
function husIkon(typ,niva){
  var a=' viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
  if(typ==='sol')return '<svg'+a+'><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/></svg>';
  if(typ==='bil')return '<svg'+a+'><path d="M5 16.5h14M4 16.5v-3.2l2-4.8a2 2 0 0 1 1.8-1.2h8.4a2 2 0 0 1 1.8 1.2l2 4.8v3.2"/><path d="M4 13.3h16"/><circle cx="7.5" cy="16.8" r="1.6"/><circle cx="16.5" cy="16.8" r="1.6"/></svg>';
  /* Batteriet fylls efter laddnivån. */
  var n=(niva==null||!isFinite(niva))?0:Math.max(0,Math.min(100,niva)),fw=(12.6*n/100).toFixed(1);
  return '<svg'+a+'><rect x="2.5" y="7" width="17" height="10" rx="2.2"/><path d="M21.5 10.5v3"/>'
    +'<rect x="4.7" y="9.2" width="'+fw+'" height="5.6" rx="1" fill="currentColor" stroke="none"/></svg>';
}
function husFyllLiten(b,typ,w,extra,niva){
  var t=husTal(w);
  b.innerHTML='<span class="hik">'+husIkon(typ,niva)+'</span><span class="v">'+t[0]+'<small> '+t[1]+'</small></span>'
    +(extra?'<span class="hx">'+esc(extra)+'</span>':'');
  b.classList.toggle('noll',!(w!=null&&Math.abs(w)>=50));
}
/* ÅRSTIDEN efter kalendern: vår mars–maj, sommar juni–augusti, höst
   september–november, vinter december–februari. Snöbilden bara när det ligger
   snö – då även utanför vintermånaderna; annars vintern utan snö. */
function husArstid(d){var m=(d||new Date()).getMonth();
  return m>=2&&m<=4?'var':(m>=5&&m<=7?'sommar':(m>=8&&m<=10?'host':'vinter'));}
function husBildNamn(){
  if(husSnoNu())return 'vinter';
  var a=husArstid();return a==='vinter'?'vinter-utan-sno':a;}
/* Ligger det snö? Snödjupet från Open-Meteo (minst 1 cm, högst sex timmar
   gammalt), eller dashboardens egen snödetektor som sett snö på panelerna i dag. */
function husSnoNu(){
  try{if(isDemo())return false;}catch(e){}
  var c=_husSno;
  if(c&&c.m!=null&&isFinite(c.m)&&Date.now()-c.t<6*3600000&&c.m>=0.01)return true;
  try{var o=snowGet(),e=o[dayKey()];if(e&&e[0]>0)return true;}catch(e){}
  return false;}
/* Hämtar snödjupet (meter) för timmen närmast nu, högst var 30:e minut. */
function husSnoHamta(){
  if(_husSnoBusy||Date.now()-_husSnoForsok<30*60000)return;
  try{if(isDemo())return;}catch(e){}
  _husSnoBusy=true;_husSnoForsok=Date.now();
  var url='https://api.open-meteo.com/v1/forecast?latitude='+CONFIG.LAT+'&longitude='+CONFIG.LON
    +'&hourly=snow_depth&past_days=1&forecast_days=1&timeformat=unixtime&timezone=UTC';
  fetch(url,{cache:'no-store'}).then(function(r){return r.ok?r.json():null;}).then(function(j){
    var t=j&&j.hourly&&j.hourly.time,v=j&&j.hourly&&j.hourly.snow_depth;if(!t||!v)return;
    var nu=Date.now()/1000,bi=-1,bd=1e12;
    for(var i=0;i<t.length;i++){if(v[i]==null||!isFinite(v[i]))continue;var dd=Math.abs(t[i]-nu);if(dd<bd){bd=dd;bi=i;}}
    if(bi<0)return;
    _husSno={t:Date.now(),m:+v[bi]};
    try{localStorage.setItem('husSno_v1',JSON.stringify(_husSno));}catch(e){}
    try{husRita();}catch(e){}
  }).catch(function(){}).then(function(){_husSnoBusy=false;});}
function husRita(){
  var el=$('huspanel');if(!el)return;
  /* render() kan köras innan start.js hunnit till [huset.js]; då väntar vi. */
  if(typeof HUS_LEDN==='undefined'||!HUS_LEDN||typeof HUS_FONSTER==='undefined'||!HUS_FONSTER)return;
  husBygg(el);
  /* Årstidens bild (och snön). Byts bara när namnet ändras. */
  try{husSnoHamta();}catch(e){}
  var bn=husBildNamn();
  if(el._bild!==bn){var bnat=$('hus-img-natt'),bdag=$('hus-img-dag');
    if(bnat)bnat.src='bild/hus-'+bn+'-natt.webp';if(bdag)bdag.src='bild/hus-'+bn+'.webp';el._bild=bn;
    try{husLappBild();}catch(e){}}
  try{husLjusRita(el);}catch(e){}
  try{husTempRita(el);}catch(e){}   /* v953: temperaturlagret */
  try{husTomteRita(el);}catch(e){}   /* v982: tomten vid skorstenen 23–25 december */
  var v=husVarden();
  /* Solen: vänster tak → nedre mitten → övre mitten → höger tak → elcentralen. */
  var s=Math.max(0,v.sol||0),batt=v.batt||0;
  /* Nätets ledning bär det som köps (säljs = −), från Pulse. Bilen har en
     egen ledning ut från elcentralen; sol och batteri har egna ledningar in. */
  var bil=v.bil>=50?v.bil:0,nat0=v.nat||0;
  /* Solens ledning är lika tjock hela vägen: varje sträcka visar hela
     soleffekten (det finns ändå bara en mätare för alla paneler). */
  var varden={sol1:s,sol2:s,sol3:s,sol4:s,
    nat:nat0,batt:batt,bil:bil};
  HUS_LEDN.forEach(function(l){
    if(l.ledare)return;
    var w=varden[l.id]||0,r=el._ledn[l.id],tom=Math.abs(w)<50,b=husBredd(w);
    r.bas.style.strokeWidth=tom?2.5:b;r.bas.style.opacity=tom?0.25:0.85;
    r.fl.style.strokeWidth=Math.max(2.5,b*0.55);
    r.fl.setAttribute('class','hus-flod'+(tom?' av':'')+(w<0?' bak':''));
    r.fl.style.animationDuration=(tom?0:Math.max(0.45,1.5-Math.abs(w)/1000*0.12))+'s';
  });
  /* Nätets färg efter det som flödar: köpt el (in) = nätets färg, såld el
     (ut från elcentralen) = den största av sol och batteri. */
  function natfarg(w){if(w>-50)return HUS_FARG.nat;return s>=Math.max(0,batt)?HUS_FARG.sol:HUS_FARG.batt;}
  el._ledn.nat.bas.style.stroke=natfarg(nat0);
  /* Bilens gren: tänd när en bil laddar, tunn och blek när en bil bara är
     inkopplad (som de andra ledningarna utan flöde), borta utan bil. */
  el._ledn.bil.bas.style.display=el._ledn.bil.fl.style.display=(bil||v.inkopplad)?'':'none';
  var nat=v.nat,last=v.last;
  /* Andelen eget räknas som "självförsörjt" i energipanelen (renderEnergy):
     sol och batteri mot det som går in i huset, solen högst vad panelerna ger. */
  var natIn=Math.max(0,nat||0),battIn=Math.max(0,v.batt||0);
  var solIn=Math.max(0,Math.min(s,(last||0)-natIn-battIn)),T=natIn+battIn+solIn;
  var eget=(last==null)?null:Math.round((T>0&&last>0?(solIn+battIn)/T:(nat!=null&&nat<0?1:0))*100);
  /* Under 50 W åt något håll visas 0: när batteriet täcker förbrukningen
     pendlar Pulse några watt kring noll. */
  husFyll(el._falt.nat,'Elnät',(nat!=null&&Math.abs(nat)<50)?0:nat,nat==null?'':(nat>=50?'köper':nat<=-50?'säljer':'–'));
  husFyll(el._falt.last,'Förbrukning',last,eget==null?'':(eget+' % eget'));
  /* v879: i elrutan (fyra fält) fylls sol och batteri som Elnät; annars som
     små piller i bilden. */
  var iRuta=function(x){return x&&x.classList&&x.classList.contains('hel-h');};
  if(iRuta(el._falt.spot))try{husSpotFyll(el._falt.spot);}catch(e){}   /* v884 */
  if(iRuta(el._falt.sol)){var sd=cap(DEV.solar,'meter_power.day');
    husFyll(el._falt.sol,'Sol',v.sol,(sd!=null&&isFinite(sd))?('idag '+num(sd,1)+' kWh'):'');}
  else husFyllLiten(el._falt.sol,'sol',v.sol,'');
  /* Batteriet: effekten och laddnivån; riktningen syns på ledningen. */
  if(iRuta(el._falt.batt))
    husFyll(el._falt.batt,'Batteri'+(v.soc==null?'':' '+Math.round(v.soc)+' %'),v.batt,battHusTxt(v.batt));
  else husFyllLiten(el._falt.batt,'batt',v.batt,v.soc==null?'':Math.round(v.soc)+' %',v.soc);
  el._falt.batt.title=v.batt==null?'Batteri':(v.batt>50?'Batteriet laddar ur':v.batt<-50?'Batteriet laddar':'Batteriet vilar');
  /* Bilrutan syns när en bil laddar eller bara är inkopplad (då 0 W, tonad). */
  try{husVaderFyll(el._falt.vader);}catch(e){}
  try{husBilarUppd();}catch(e){}
  var laddar=v.bil>=50;
  husFyllLiten(el._falt.bil,'bil',laddar?v.bil:0,'',null);
  el._falt.bil.title=v.bilNamn+(laddar?' laddar':' inkopplad')+(v.bilSoc!=null?' · '+Math.round(v.bilSoc)+' %':'');
  el._falt.bil.hidden=!(laddar||v.inkopplad);
  try{husBokRita(el);}catch(e){}   /* v1085 */
}
/* v1085: RADEN MED BOKAT OCH PÅ GÅNG (husBokLista). Ligger i bilden ovanför
   elrutan, i höjd med termometerknappen, och tar ingen plats från rutorna
   under. Är elrutan i hörnet står raden längst ner till vänster. Ritas bara om
   när något ändrats, så att ett tryck inte tappas. */
function husBokRita(el){
  var karta=$('hus-karta');if(!karta)return;
  var r=el._bok;
  if(!r){r=document.createElement('div');r.className='hus-bok';karta.appendChild(r);el._bok=r;}
  var h=husBokLista().map(function(x){return '<button type="button" class="hb '+x.cls+'" title="'+esc(x.titel)+'" aria-label="'+esc(x.titel)
    +'" onclick="openDetail(\''+x.pop+'\')">'+icon(x.ic)+'<span>'+(x.ord?'<span class="hb-ord">'+esc(x.ord)+' </span>':'')+esc(x.txt)+'</span></button>';}).join('');
  if(r._h!==h){r._h=h;r.innerHTML=h;}
  r.hidden=!h;
  var H=karta.clientHeight,ruta=el._falt&&el._falt.el,ner=20;
  if(husElBotten()&&ruta&&H&&ruta.offsetHeight)ner=1120-ruta.offsetTop/H*1120+HUS_TEMP_KNAPP.luft;
  var v=(ner/1120*100).toFixed(2)+'%';if(r.style.bottom!==v)r.style.bottom=v;
  r.classList.toggle('horn',!husElBotten());
  /* Första varianten som ryms på en rad: med orden ("Bokad 19:15"), med mindre
     luft, bara klockslagen, och de med mindre luft. Ryms inget blir varje sak en
     egen pille, i två rader. */
  var f=r.firstElementChild,l=r.lastElementChild;
  ['','tat','kort','kort tat','rader'].some(function(k){
    r.classList.remove('tat','kort','rader');k.split(' ').forEach(function(c){if(c)r.classList.add(c);});
    return !(f&&l&&l.offsetTop>f.offsetTop+4);});
}

/* v953: TEMPERATURLAGRET. Termometerknappen (HUS_TEMP_KNAPP) tänder och släcker
   etiketterna med temperaturen i rummen, husen och utrymmena (HUS_TEMP i
   start.js). Valet sparas i CFG.husTemp. */
function husTempPa(){return !!(typeof CFG!=='undefined'&&CFG&&CFG.husTemp);}
/* Medel av givarnas temperatur. enh = DEV-nycklar (eller id), annars givarna i
   zonen: sensorer, termostater, värmepumpar och AC – inte laddboxen eller annat
   som mäter sin egen temperatur. */
function husTempVarde(p){
  if(!p)return null;
  var medel=function(xs){xs=xs.filter(function(v){return v!=null&&isFinite(v);});
    return xs.length?xs.reduce(function(s,v){return s+(+v);},0)/xs.length:null;};
  var v=null;
  if(p.enh)v=medel(p.enh.map(function(k){var id=(DEV&&DEV[k])||k;try{return cap(id,p.kap||'measure_temperature');}catch(e){return null;}}));
  if(v==null&&p.zon){
    var KLASS={sensor:1,thermostat:1,heatpump:1,airconditioning:1,heater:1};
    try{v=medel(rDevsIZon(p.zon).filter(function(d){return KLASS[d.class];}).map(function(d){return capOf(d,'measure_temperature');}));}catch(e){}
  }
  if(v==null&&p.demo!=null)try{if(isDemo())v=p.demo;}catch(e){}   /* v956: batteriet i demon */
  return v;
}
function husTempText(v){return v==null?'–':num(v,1)+'°';}
/* Färgen efter temperaturen: kallt blått, svalt ljusblått, lagom neutralt,
   varmt orange, hett rött. */
function husTempKlass(v){if(v==null)return '';return v<10?'kall':v<18?'sval':v<24?'':v<28?'varm':'het';}
function husTempBygg(el){
  if(el._temp)return;
  var karta=$('hus-karta');if(!karta||typeof HUS_TEMP==='undefined')return;
  var k=HUS_TEMP_KNAPP,b=document.createElement('button');
  b.type='button';b.className='hus-tempknapp';b.id='hus-tempknapp';
  b.style.left=(k.x/1040*100)+'%';b.style.top=(k.y/1120*100)+'%';
  b.style.width=(k.s/1040*100)+'%';b.style.height=(k.s/1120*100)+'%';
  b.setAttribute('aria-label','Visa temperaturerna');b.title='Temperaturer';
  b.innerHTML=icon('thermometer-simple');
  b.setAttribute('onclick','husTempVaxla()');
  var lag=document.createElement('div');lag.className='hus-temp';lag.id='hus-temp';lag.setAttribute('aria-live','polite');
  var et={};
  HUS_TEMP.forEach(function(p,i){
    var e=document.createElement('span');e.className='hus-tet';
    e.style.left=(p.x/1040*100)+'%';e.style.top=(p.y/1120*100)+'%';
    /* v1002: etiketten är en knapp till platsens popup */
    e.setAttribute('role','button');e.tabIndex=0;e.setAttribute('aria-label',p.namn);
    e.setAttribute('onclick','husTempOppna('+i+')');
    e.addEventListener('keydown',function(ev){if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();husTempOppna(i);}});
    lag.appendChild(e);et[i]=e;});
  karta.appendChild(lag);karta.appendChild(b);
  el._temp={knapp:b,lag:lag,et:et};
}
/* v957: knappen står strax ovanför elrutan, vilken av elrutans varianter som
   än används. Elrutans höjd följer texten, så överkanten mäts i stället för
   att räknas från HUS_FALT. */
function husTempPlats(el){
  var t=el._temp,k=HUS_TEMP_KNAPP,karta=$('hus-karta'),ruta=el._falt&&el._falt.el;
  if(!t||!karta)return;
  var H=karta.clientHeight,top=k.y/1120*100;
  if(ruta&&H&&ruta.offsetHeight){
    var ov=ruta.offsetTop/H*1120;
    top=Math.max(0,ov-k.luft-k.s)/1120*100;}
  var v=top.toFixed(2)+'%';if(t.knapp.style.top!==v)t.knapp.style.top=v;
}
/* v1002: TRYCK PÅ EN TEMPERATURETIKETT öppnar platsens popup: pop i HUS_TEMP
   (openDetail), annars zonens rumspopup, annars givarens egen popup. */
function husTempOppna(i){
  var p=(typeof HUS_TEMP!=='undefined')?HUS_TEMP[i]:null;if(!p)return;
  if(p.pop){openDetail(p.pop);return;}
  if(p.zon){openRum(p.zon);return;}
  var k=p.enh&&p.enh[0],id=k?((DEV&&DEV[k])||k):null;if(!id)return;
  openSensorDetail({type:'sensor',device:id,cap:p.kap||'measure_temperature',label:p.namn,unit:'°C',icon:'thermometer'});
}
function husTempVaxla(){
  CFG.husTemp=!husTempPa();
  try{saveCfg();}catch(e){}
  var el=$('huspanel');if(el)try{husTempRita(el);}catch(e){}
}
function husTempRita(el){
  husTempBygg(el);
  var t=el._temp;if(!t)return;
  var pa=husTempPa();
  t.knapp.classList.toggle('pa',pa);t.knapp.setAttribute('aria-pressed',pa?'true':'false');
  t.knapp.setAttribute('aria-label',pa?'Dölj temperaturerna':'Visa temperaturerna');
  t.lag.classList.toggle('pa',pa);
  try{husTempPlats(el);}catch(e){}
  if(!pa)return;
  HUS_TEMP.forEach(function(p,i){
    var e=t.et[i],v=husTempVarde(p),x=p.extra?husTempVarde(p.extra):null,x2=p.extra2?husTempVarde(p.extra2):null;
    if(v==null&&x==null){e.hidden=true;return;}
    e.hidden=false;
    var h='<span class="tn">'+esc(p.namn)+'</span><span class="tv '+husTempKlass(v)+'">'+husTempText(v)+'</span>'
      +(x!=null?'<span class="tx '+husTempKlass(x)+'">'+esc(p.extra.namn)+' '+husTempText(x)+'</span>':'')
      /* v958: en tredje rad, t.ex. poolens inställda temperatur. Ingen färg – det är ett mål, inte en mätning. */
      +(x2!=null?'<span class="tx bor">'+esc(p.extra2.namn)+' '+husTempText(x2)+'</span>':'');
    if(e._h!==h){e.innerHTML=h;e._h=h;}
  });
}

/* v982: TOMTEN VID SKORSTENEN. Den 23–25 december (HUS_TOMTE i start.js)
   klättrar en tomte upp ur skorstenen på vänstra taket, med säcken bredvid.
   Han vinkar, och ett tryck på honom ger en pratbubbla. Ritad för hand i SVG,
   i bildens koordinater med skorstenens mitt som origo. Eget lager ovanpå
   ledningarna (solens ledning går strax under skorstenen sedan v988). */
function husTomteNu(d){
  var t=(typeof HUS_TOMTE!=='undefined')?HUS_TOMTE:null;if(!t)return false;
  d=d||new Date();var md=(d.getMonth()+1)*100+d.getDate();
  return md>=t.fran[0]*100+t.fran[1]&&md<=t.till[0]*100+t.till[1];}
function husTomteSvg(){
  var R='#c8262b',RM='#9e1c22',V='#f7f6f2',VK='#c9ccd3',H='#f2c6a4',M='#2f5d3a',L='#3b2a26';
  return ''
    /* skuggan på taket (ljuset kommer uppifrån vänster som i bilden) */
    +'<ellipse class="tt-skugga" cx="3" cy="6" rx="19" ry="14"/>'
    /* säcken till vänster om skorstenen, med ett paket som sticker upp */
    +'<ellipse class="tt-skugga" cx="-21" cy="17" rx="10" ry="4"/>'
    +'<rect x="-29" y="-6" width="9" height="8" rx="1" fill="#2f7a4a" stroke="'+L+'" stroke-width=".7" transform="rotate(-12 -24 -2)"/>'
    +'<path d="M-28.5,-6 L-20,-7.8 M-24.6,-9.6 L-23.6,0" stroke="#e8c14a" stroke-width="1.4" transform="rotate(-12 -24 -2)"/>'
    +'<path d="M-24,-1 C-32,0 -35,9 -31,15 C-28,18.5 -19,18.5 -16,15 C-13,9 -16,0 -24,-1 Z" fill="#a8763f" stroke="#5d3f22" stroke-width=".8"/>'
    +'<path d="M-27,1 C-25,2 -22,2 -20,1" stroke="#5d3f22" stroke-width="1.6" fill="none" stroke-linecap="round"/>'
    +'<path d="M-28,8 C-27,11 -26,13 -24,14" stroke="#c99a62" stroke-width="1.2" fill="none" stroke-linecap="round"/>'
    /* skorstenen och sotet i den */
    +'<rect class="tt-sk" x="-15" y="-17" width="30" height="34" rx="2.5"/>'
    +'<rect class="tt-sot" x="-11" y="-13" width="22" height="16" rx="1.5"/>'
    /* tomten */
    +'<g class="tt-kropp">'
    +'<path d="M-13,4 C-14,-8 -9,-14 0,-14 C9,-14 14,-8 13,4 Z" fill="'+R+'" stroke="'+RM+'" stroke-width=".8"/>'
    +'<path d="M0,-6 V4" stroke="'+V+'" stroke-width="2.6"/>'
    +'<path d="M-11,-9 Q-15.5,-4.5 -13.5,0.5" stroke="'+R+'" stroke-width="5.2" fill="none" stroke-linecap="round"/>'
    +'<circle cx="-13.5" cy="2.2" r="2.7" fill="'+M+'" stroke="'+L+'" stroke-width=".6"/>'
    +'<path d="M-8,-19 C-9.5,-10 -5,-3.5 0,-2.5 C5,-3.5 9.5,-10 8,-19 Z" fill="'+V+'" stroke="'+VK+'" stroke-width=".7"/>'
    +'<circle cx="0" cy="-21" r="6.6" fill="'+H+'" stroke="#d9a283" stroke-width=".6"/>'
    +'<circle cx="-4.1" cy="-19.4" r="1.5" fill="#ef8f82" opacity=".7"/><circle cx="4.1" cy="-19.4" r="1.5" fill="#ef8f82" opacity=".7"/>'
    +'<circle cx="-2.3" cy="-22.2" r=".9" fill="#2b2b2b"/><circle cx="2.3" cy="-22.2" r=".9" fill="#2b2b2b"/>'
    +'<path d="M0,-18.4 C-2,-20 -5.6,-19.6 -6.2,-17 C-4,-17.5 -1.8,-16.9 0,-17.5 C1.8,-16.9 4,-17.5 6.2,-17 C5.6,-19.6 2,-20 0,-18.4 Z" fill="'+V+'" stroke="'+VK+'" stroke-width=".5"/>'
    +'<circle cx="0" cy="-19.6" r="1.5" fill="#e07b6a"/>'
    +'<path d="M-7,-25.5 C-6,-33 1,-38.5 9,-37.5 C12,-37.2 14.2,-34.5 15,-31.5 L11.4,-31.2 C10.4,-33.2 8.6,-33.6 7.2,-32.6 C5.2,-30.6 6,-27.2 7.4,-25.5 Z" fill="'+R+'" stroke="'+RM+'" stroke-width=".8"/>'
    +'<rect x="-8.6" y="-28" width="17.2" height="4.6" rx="2.3" fill="'+V+'" stroke="'+VK+'" stroke-width=".6"/>'
    +'<circle cx="14.4" cy="-30.6" r="2.9" fill="'+V+'" stroke="'+VK+'" stroke-width=".6"/>'
    /* den vinkande armen: axeln är origo, så att den kan vridas */
    +'<g transform="translate(10.5,-10)"><g class="tt-vink">'
    +'<path d="M0,0 Q6.5,-4.5 8.2,-13" stroke="'+R+'" stroke-width="5.2" fill="none" stroke-linecap="round"/>'
    +'<path d="M5.6,-12.6 L10.8,-11.8" stroke="'+V+'" stroke-width="2" stroke-linecap="round"/>'
    +'<circle cx="8.6" cy="-15.8" r="2.9" fill="'+M+'" stroke="'+L+'" stroke-width=".6"/>'
    +'</g></g>'
    +'</g>'
    /* skorstenens framkant över tomtens midja */
    +'<path class="tt-sk" d="M-15,1 H15 V14.5 A2.5,2.5 0 0 1 12.5,17 H-12.5 A2.5,2.5 0 0 1 -15,14.5 Z"/>'
    +'<path class="tt-kant" d="M-11,1 H11"/>'
    /* pratbubblan (tryck på tomten) */
    +'<g class="tt-bubbla" transform="translate(4,-46)">'
    +'<path d="M0,0 h96 a10,10 0 0 1 10,10 v16 a10,10 0 0 1 -10,10 h-78 l-12,9 l2,-9 h-8 a10,10 0 0 1 -10,-10 v-16 a10,10 0 0 1 10,-10 Z" transform="translate(0,-36)"/>'
    +'<text x="48" y="-12" text-anchor="middle">God jul!</text>'
    +'</g>';
}
function husTomteRita(el){
  var karta=$('hus-karta');if(!karta)return;
  var s=$('hus-tomte-svg'),pa=husTomteNu();
  if(!pa){if(s&&s.parentNode)s.parentNode.removeChild(s);return;}
  if(s)return;
  var t=HUS_TOMTE,NS='http://www.w3.org/2000/svg';
  s=document.createElementNS(NS,'svg');s.setAttribute('viewBox','0 0 1040 1120');s.setAttribute('id','hus-tomte-svg');
  s.setAttribute('class','hus-tomte');
  var g=document.createElementNS(NS,'g');
  g.setAttribute('transform','translate('+t.x+','+t.y+') scale('+t.s+')');
  g.setAttribute('class','tt');g.setAttribute('onclick','husTomteHej()');
  g.setAttribute('role','img');g.setAttribute('aria-label','Tomten vid skorstenen');
  g.innerHTML=husTomteSvg();
  s.appendChild(g);
  /* Direkt efter ledningarna: under rutorna och temperaturetiketterna. */
  var ledn=$('hus-ledn-svg');
  if(ledn&&ledn.parentNode===karta)karta.insertBefore(s,ledn.nextSibling);else karta.appendChild(s);
  /* Han hälsar en gång när han dyker upp. */
  setTimeout(husTomteHej,1500);
}
function husTomteHej(){
  var s=$('hus-tomte-svg');if(!s)return;
  s.classList.add('hej');clearTimeout(window._husTomteHej);
  window._husTomteHej=setTimeout(function(){s.classList.remove('hej');},4500);
}

/* v1008: HUSRAPPORTEN. Håll inne på vedboden (HUS_YTOR) så skriver Homey-appen
   en kort talad rapport om läget just nu och Home Assistant på minidatorn
   läser upp den på Nest Hub i köket med Gemini-rösten (Kore, 60 % sedan v1016). Sidan
   skickar bara det den själv ser just nu, som korta rader; appen lägger till
   priser och batteriplan, låter Gemini skriva texten och skickar den vidare.
   Appen svarar direkt och gör resten i bakgrunden – uppläsningen kommer
   ungefär tio sekunder senare. */
function husRapportFakta(){
  var f=[],lagg=function(t){if(t)f.push(String(t).replace(/\s+/g,' ').trim());};
  var ok=function(v){return v!=null&&isFinite(v);};
  var kw=function(w){return Math.abs(w)<1000?(Math.round(Math.abs(w))+' W'):(num(Math.abs(w)/1000,1)+' kW');};
  /* Vädret: ute nu, vind och SMHI:s närmaste timmar. */
  try{var ute=cap(DEV.outdoor,'measure_temperature'),vind=null;try{vind=vindMs();}catch(e){}
    if(ok(ute))lagg('Ute just nu: '+num(ute,1)+' °C'+(ok(vind)?(', vind '+num(vind,0)+' m/s'):'')+'.');}catch(e){}
  try{if(typeof FORECAST!=='undefined'&&FORECAST&&FORECAST.length){
    var nuH=new Date().getHours(),pk=[];
    for(var h=nuH+1;h<=nuH+9&&pk.length<3;h+=3){var fc=forecastAt(dayStart()+h*3600000);
      if(fc){var s=nmVad(fc);pk.push('kl '+nmHH(h)+' '+(s[1]||'')+(fc.temp!=null?(' '+num(fc.temp,0)+' °C'):''));}}
    if(pk.length)lagg('Prognos (SMHI): '+pk.join(', ')+'.');}}catch(e){}
  /* Elen: sol, batteri, nätet, förbrukningen och priset. */
  try{var v=husVarden();
    if(ok(v.sol))lagg('Solceller nu: '+kw(v.sol)+(function(){var d=cap(DEV.solar,'meter_power.day');return ok(d)?(', idag hittills '+num(d,1)+' kWh'):'';})()+'.');
    if(ok(v.soc))lagg('Husbatteriet: '+Math.round(v.soc)+' %'+(ok(v.batt)?(v.batt>50?(', laddar ur '+kw(v.batt)):v.batt<-50?(', laddar '+kw(v.batt)):', vilar'):'')+'.');
    if(ok(v.nat))lagg('Elnätet: '+(v.nat>=50?('köper '+kw(v.nat)):v.nat<=-50?('säljer '+kw(v.nat)):'nästan inget utbyte')+'.');
    if(ok(v.last))lagg('Huset förbrukar nu: '+kw(v.last)+'.');
    if(v.bil>=50)lagg(v.bilNamn+' laddar med '+kw(v.bil)+(ok(v.bilSoc)?(', bilens batteri '+Math.round(v.bilSoc)+' %'):'')+'.');
    else if(v.inkopplad)lagg(v.bilNamn+' är inkopplad men laddar inte'+(ok(v.bilSoc)?(', bilens batteri '+Math.round(v.bilSoc)+' %'):'')+'.');}catch(e){}
  try{var p=elprisNow();if(ok(p))lagg('Elpriset nu: '+num(p,2)+' kr/kWh.');}catch(e){}
  /* Bokningar och batteriets läge – samma rader som På nu. */
  try{paNuLista().forEach(function(x){lagg((x.varn?'Varning: ':'')+x.txt+'.');});}catch(e){}
  /* Poolen och rummen. */
  try{var pool=cap(DEV.pooltemp,'measure_temperature');if(ok(pool))lagg('Poolvattnet: '+num(pool,1)+' °C.');}catch(e){}
  try{var rum=[];Object.keys(ZK).forEach(function(k){try{var t=zkVarden(k).t;if(ok(t))rum.push(ZK[k].lab+' '+num(t,1)+' °C');}catch(e){}});
    if(rum.length)lagg('Inne nu: '+rum.join(', ')+'.');}catch(e){}
  /* Det som är fel just nu (notisvyns Just nu), allvarligast först. */
  try{notAktLista().slice(0,5).forEach(function(x){lagg((x.niva==='larm'?'Larm: ':'Att veta: ')+x.rubrik+(x.sub?(' ('+x.sub+')'):'')+'.');});}catch(e){}
  return f.slice(0,30);
}
var _husRapportAt=0;
function husRapport(){
  try{if(isDemo()){toast('Husrapporten läses bara upp med Homey, inte i demoläget');return;}}catch(e){}
  if(Date.now()-_husRapportAt<20000){toast('Rapporten är redan på väg');return;}
  _husRapportAt=Date.now();
  toast('Huset skriver en rapport …');
  appPost('/lasupp',{fakta:husRapportFakta(),volym:0.6}).then(function(r){
    if(r&&r.upptagen)toast('En rapport läses redan upp');
    else if(r&&r.ok===false)toast('Rapporten gick inte: '+(r.fel||'okänt fel'));
    else toast('Rapporten läses upp i köket om en liten stund');
  }).catch(function(e){
    /* v1010: anropet kan ha kommit fram fast svaret inte gjorde det (en väg
       till Homey föll, eller tidsgränsen slog till). Fråga appen innan vi
       säger att det gick fel – den vet om en rapport är på gång. */
    var fel=(e&&e.message)||String(e);
    appGet('/lasupp').then(function(s){
      var t=s&&s.tid;t=(typeof t==='number')?t:Date.parse(t||'');
      if(s&&(s.pagar||(isFinite(t)&&Date.now()-t<90000)))toast('Rapporten läses upp i köket om en liten stund');
      else{_husRapportAt=0;toast('Kunde inte nå Homey-appen: '+fel);}
    }).catch(function(){_husRapportAt=0;toast('Kunde inte nå Homey-appen: '+fel);});
  });
}
