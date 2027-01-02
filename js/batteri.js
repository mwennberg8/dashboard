/* js/batteri.js — Batteriet: På nu-raden, bokningarna (Ladda, Spara, Normal, Auto), batteripopupen, batteriplanen och sparandet till den dyra perioden.
 *
 * Filen innehåller BARA funktionsdeklarationer. Konstanter, tillstånd och allt
 * som körs direkt vid laddning ligger i js/start.js, som laddas sist, under
 * rubriken [batteri.js]. En funktion går att anropa oavsett vilken fil den står
 * i, men kod som körs vid laddning kan här anropa en funktion i en fil som inte
 * hunnit laddas. Lägg den därför aldrig här.
 */

/* Klockslag för ett stopp: "till 17:00", eller "tills vidare" (v920). */
function tillKl(ms){return Number(ms)>=SPARA_TV_MS?'tills vidare':'till '+regelKl(ms);}

/* ===== MANUELLT ELLER AUTO (v888) =====
   Dashboarden skriver battladd_kalla när du själv trycker Ladda, Spara eller
   Normal drift, och när den själv gör något automatiskt. Andra lägesbyten
   (energistyr, bilvakten, bokningar) räknas som auto. */
function battKallaSkriv(k,vad,av){
  var o={k:k,vad:vad,av:av||'dashboard',at:Date.now()};
  try{_regel=_regel||{};_regel.kalla=o;}catch(e){}
  try{localStorage.setItem(BATT_KALLA_LS,JSON.stringify(o));}catch(e){}
  if(typeof SOURCE!=='undefined'&&SOURCE==='demo-data')return;
  try{logicList().then(function(l){return logicWrite(l,'battladd_kalla',JSON.stringify(o));}).catch(function(){});}catch(e){}
}
/* Lägesgrupp: ladda (även fullt efter Ladda max), spara eller normal. */
function battKallaGrupp(lage){
  if(lage==='ladda'||lage==='fullt')return 'ladda';
  if(lage==='spara')return 'spara';
  if(lage==='normal'||lage==='egen')return 'normal';
  return null;
}
function battKallaSenast(){
  var o=null;try{o=_regel&&_regel.kalla;}catch(e){}
  if(!o){try{o=JSON.parse(localStorage.getItem(BATT_KALLA_LS)||'null');}catch(e){}}
  return (o&&o.vad&&Number(o.at))?o:null;
}
/* 'manuellt', 'auto' eller '' (läget okänt). Följer också upp: har läget varit
   ett annat än det manuella valet efter släpptiden är valet förbrukat – nästa
   gång samma läge kommer är det inte ditt gamla tryck som gjort det. */
function battKalla(lage){
  var g=battKallaGrupp(lage);if(!g)return '';
  var o=battKallaSenast(),nu=Date.now();
  if(!o||nu-Number(o.at)>BATT_KALLA_MAX_MS)return 'auto';
  var slut='';try{slut=localStorage.getItem(BATT_KALLA_SLUT_LS)||'';}catch(e){}
  if(slut===String(o.at))return 'auto';
  if(o.vad!==g){
    if(nu-Number(o.at)>BATT_KALLA_SLAPP_MS){try{localStorage.setItem(BATT_KALLA_SLUT_LS,String(o.at));}catch(e){}}
    return 'auto';}
  return o.k==='manuell'?'manuellt':'auto';
}
function battKallaTxt(lage){var k='';try{k=battKalla(lage);}catch(e){}return k?' · '+k:'';}

/* v944: VARFÖR BATTERIET SPARAR ELLER LADDAR – när det INTE är prisplanen
   (Markus). Batteriplanen och dina egna tryck ger ingen text (planen är
   normalfallet, ditt tryck står redan som "manuellt"). Annars det senaste
   kommandot i tidslinjen (energi_tidslinje) med sin källa, och bilen först:
   batteriplanen säger själv man:'bil' när bilvakten håller batteriet. */
function battOrsak(lage){
  var nu=Date.now();
  /* v945: Ladda max med sänkt laddeffekt – bilen går först eller säkringen. */
  if(lage==='ladda'){try{var bg=_regel&&_regel.bgrans;
    if(bg&&nu-Number(bg.at||0)<12*3600000){var w=Number(bg.w);
      return (w>0?(w%1000===0?String(w/1000):num(w/1000,1))+' kW':'pausad')+(/bil/.test(String(bg.skal||''))?', bilen går först':' för säkringen');}}catch(e){}}
  try{var P=battPlanData();
    if(battAutoPa()&&P&&P.man==='bil'&&P.at&&nu-P.at<15*60000)return 'bilen laddar';}catch(e){}
  var D=null;try{D=tlData();}catch(e){}
  var h=(D&&Array.isArray(D.h))?D.h:[],x=null;
  for(var i=h.length-1;i>=0;i--){var y=h[i];
    if(!y||(y[1]!=='batt'&&y[1]!=='bok')||(y[2]!=='auto'&&y[2]!=='manuell'&&y[2]!=='varn'))continue;
    if(!/^(Du|Dashboarden|Energistyrningen|Bilvakten|Laddvakten|Sparplanen|Batteriplanen):/.test(String(y[3]||'')))continue;
    x=y;break;}
  if(!x||nu-x[0]>BATT_ORSAK_MAX_MS)return '';
  var t=String(x[3]),k=t.slice(0,t.indexOf(':')),r=t.slice(k.length+1).trim();
  if(k==='Batteriplanen'||k==='Du'||k==='Dashboarden')return '';
  if(k==='Bilvakten')return 'bilen laddar';
  if(k==='Sparplanen')return 'sparplanen';
  if(k==='Laddvakten')return 'laddvakten';
  /* Energistyrningen: skälet står först i texten. */
  if(/^fullt/i.test(r))return 'fullt – sparas till dyr tid';
  if(/^påfyllning/i.test(r))return 'påfylls före dyr tid';
  if(/sparavakten|inbokad|^spara \(ingen|^stopp/i.test(r))return 'bokning';
  if(/bil/i.test(r))return 'bilen laddar';
  return 'energistyrningen';
}
/* Texten efter läget i På nu: orsaken om den finns, annars manuellt/auto. */
function battOrsakTxt(lage){var o='';try{o=battOrsak(lage);}catch(e){}
  if(lage==='fullt'&&/^fullt/.test(o))o='';   /* "Batteriet fullt · fullt …" */
  return o?' · '+o:battKallaTxt(lage);}

/* ===== "PÅ NU"-RADEN (v688) =====
   Vad som är igång, ur samma källor som rutorna och knapparna använder.
   Knappar (CONFIG.BUTTONS) som är på blir egna brickor och öppnar Hem-rutans
   popup — utom de som hör till en egen ruta (poolvärme, Breveden, disk, ladda
   max), som öppnar den rutans popup. */
function paNuLista(){
  var ut=[],sett={};
  /* En bricka per sak: allt som hör till en egen ruta (pool, Breveden, disk,
     batteri, bil) räknas en gång, det mest beskrivande först — enhetens eget
     läge ("Breveden värmer") går före knappens namn ("Breveden"). */
  var lagg=function(txt,pop,gul,varn,egen){var nyck=egen||((pop==='hem')?('h:'+txt):pop);if(!txt||sett[nyck])return;sett[nyck]=1;ut.push({txt:txt,pop:pop,gul:!!gul,varn:!!varn});};
  /* v873: BARA BOKNINGAR, BATTERIET OCH VARNINGAR. Det som bara är igång –
     poolvärme, Breveden värmer, disk pågår, bilen laddar, påslagna knappar –
     syns redan i sina rutor och i husbilden och står inte längre här. */
  sett['pool']=1;sett['breveden']=1;
  /* DISKEN (v693): bara när den faktiskt diskar eller är bokad med
     diskknappen — samma regler som diskknappen (diskKor/diskBokad). Att
     maskinen står påslagen betyder ingenting: diskKor ser på hur framsteg och
     tid RÖR sig, och ett stillastående tal räknas som att den bara står på. */
  try{if(typeof diskKor==='function'&&diskKor()){}   /* v873: pågår – ingen bricka */
    else if(typeof diskBokad==='function'&&diskBokad())lagg('Disk bokad'+((typeof diskNar==='function'&&diskNar())?' '+diskNar():''),'dish',true);}catch(e){}
  sett['dish']=1;
  /* v704: vad batteriet faktiskt gör, och en varning när läget och effekten
     inte stämmer (spara/ladda men urladdning över 300 W). */
  /* v747: MED KLOCKSLAG. Läget säger vad batteriet gör, bokningen (samma som
     batterirutans bricka, battBokning) säger till när – "Batteriet sparar till
     15:00", "Batteriet laddar till 05:00". En bokning som inte börjat än blir en gul
     bricka med starttiden. */
  try{var L0=regelLage(),Rb=_regel||{},nuB=Date.now(),sp0=null,bs0=null;
    try{sp0=battSparaLage();}catch(e){}
    try{bs0=battStartAktiv();}catch(e){}
    /* Homeys battladd_start i första hand (bokat från vilken enhet som helst),
       den lokala ekot i andra – som batterirutans egen läsning. */
    var bst=(Rb.start>nuB)?Rb.start:((bs0&&bs0>nuB)?bs0:0);
    /* v842: en bricka per sak – sparar batteriet i väntan på en bokad
       laddning står laddtiden i samma bricka ("Batteriet sparar · laddar
       21:00"). Förut tog spara-brickan platsen och bokningen syntes inte. */
    var sparTill=bst?(' · laddning bokad '+bilKlText(bst)):((sp0&&sp0.aktiv&&sp0.till)?(' '+tillKl(sp0.till)):'');
    var laddTill='';
    /* v749: Ladda på = markören eller knappens läge, inte bara registret. Precis
       efter start står Modbus ofta still → läget "oklart", och då föll brickan
       till knappens "Batteriet laddar" utan stopptid. */
    var laddPa=false;try{laddPa=battMaxMark()===1||battLaddLage()===true;}catch(e){}
    var fulltTxt=(Rb.stopp>nuB)?(' · fullt sparas '+tillKl(Rb.stopp)):'';
    if(L0&&L0.lage==='ladda'){var avk0=null;try{avk0=battAvstangKl();}catch(e){}
      laddTill=avk0?(' till '+avk0):fulltTxt;}
    /* v888: manuellt eller auto efter varje läge. */
    /* v944: orsaken (bilen, fullt, bokning …) i stället för bara auto när det inte är prisplanen. */
    var kT=function(l){return (l==='normal'||l==='egen')?battKallaTxt(l):battOrsakTxt(l);};
    if(laddPa&&L0&&(L0.lage==='oklart'||L0.lage==null)&&!L0.varn)lagg('Batteriet laddar'+fulltTxt+kT('ladda'),'batt');
    if(L0&&L0.lage&&L0.lage!=='normal'){
      if(L0.varn)lagg((L0.lage==='spara'?'Batteriet sparar'+sparTill:'Batteriet laddar'+laddTill)+' – men '+L0.varn,'batt',false,true);
      else if(L0.lage==='fullt')lagg('Batteriet fullt'+(Rb.stopp>nuB?(' · sparas '+tillKl(Rb.stopp)):'')+kT('fullt'),'batt');
      /* v749: "oklart" med Ladda på har redan fått sin bricka ovan. */
      else if(L0.lage==='ladda')lagg('Batteriet laddar'+laddTill+kT('ladda'),'batt');
      else if(L0.lage==='spara')lagg('Batteriet sparar'+sparTill+kT('spara'),'batt');}
    /* v888: NORMAL DRIFT – laddar eller laddar ur batteriet (över 300 W), och
       om det är ditt val (Normal drift i dashboarden) eller automatiken. */
    if(L0&&(L0.lage==='normal'||L0.lage==='egen')&&!L0.varn){
      var wN=null;try{wN=battEffektNu();}catch(e){}
      if(wN!=null&&isFinite(wN)&&Math.abs(wN)>=BATT_VARN_W){
        var kwN=Math.abs(wN)>=1000?num(Math.abs(wN)/1000,1)+' kW':Math.round(Math.abs(wN))+' W';
        /* Egen nyckel: en bokning framåt ("sparar från 21:00") ska synas bredvid. */
        lagg('Batteriet '+(wN>0?'laddar ':'laddar ur ')+kwN+kT(L0.lage),'batt',false,false,'battNu');}}
    /* Bokat men inte påbörjat: före "styrs – egenförbrukning", som inte säger
       något man behöver veta. */
    /* Kort – brickan ska rymmas på en telefon. Resten står i batterirutan. */
    if(bst)lagg('Batteriet bokat '+bilKlText(bst),'batt',true);
    else if(Rb.spara>nuB)lagg('Batteriet sparar från '+regelKl(Rb.spara),'batt',true);
    if(L0&&L0.lage&&L0.lage!=='normal'&&L0.lage!=='oklart'&&L0.lage!=='ladda'&&L0.lage!=='spara'&&L0.lage!=='fullt'&&!L0.varn)
      /* v714: oklart läge ger ingen bricka – popupen säger det */
      lagg('Batteriet '+L0.txt.charAt(0).toLowerCase()+L0.txt.slice(1),'batt');}catch(e){}
  /* v937: en bil som är offline i Homey – en varningsbricka per bil.
     v1017: inte för C40 (Markus). Den tappar kontakten ofta, och att värdena är
     gamla står redan i bilrutan och bilpopupen. */
  try{[DEV.car2].forEach(function(id){if(bilOffline(id))lagg(((DATA[id]&&DATA[id].name)||'Bilen')+' offline · värden från '+bilAlderText(id),'cars',false,true,'bilOff:'+id);});}catch(e){}
  /* v705: bokad billaddning syns som gul bricka tills den startar. */
  try{var bb=bilBokad();if(bb&&!bilDrar())lagg('Bilen bokad '+bilKlText(bb),'cars',true);}catch(e){}
  /* BILEN (v694): styrningens läge säger varför den laddar.
     v710: bara när bilen FAKTISKT drar ström (bilDrar). Läget "manuell" ligger
     kvar i energistyr upp till 18 h och sa "laddar manuellt" utan någon
     kontroll alls, även när laddboxen stod i SuspendedEV med 1 W. */
  /* v873: bilen som laddar syns i husbilden (bilrutan) – ingen bricka här. */
  try{(CONFIG.BUTTONS||[]).forEach(function(b){
    if(!b||!btnState(b))return;
    var l=String(b.label||'').trim();
    var dst=knappTill(b);
    if(dst==='batt')lagg('Batteriet laddar'+((_regel&&_regel.stopp>Date.now())?' · fullt sparas '+tillKl(_regel.stopp):''),'batt');
    else if(dst==='dish')lagg('Disk bokad','dish',true);
    /* v873: övriga påslagna knappar (Breveden, poolvärme, ljus, Auto …) ger ingen bricka. */
    });}catch(e){}
  return ut;
}
/* v1085: BOKAT OCH PÅ GÅNG – raden i husbilden (Markus, skiss B). Ersätter På
   nu-raden, som låg över rutorna och tryckte ner dem. Samma källor: batteriets
   läge och bokningar, bokad disk, bilens bokade start, och varningarna (läget
   stämmer inte med effekten, EX40 offline). Det som bara är igång syns redan i
   fälten. Ger {ic, ord, txt, cls, pop, titel} per sak. ord ("Bokad") står
   framför bara när allt får plats på raden (v1086, husBokRita). */
function husBokLista(){
  var ut=[],b=null;
  try{b=battHusBok();}catch(e){}
  if(b&&b.txt)ut.push({ic:battIcon(cap(DEV.battery,'measure_battery')),ord:b.ord,txt:b.txt,cls:b.cls,pop:'batt',titel:'Batteriet: '+(b.ord?b.ord+' ':'')+b.txt});
  try{if(!diskKor()&&diskBokad())ut.push({ic:'fork-knife',ord:'Bokad',txt:diskNar(),cls:'gul',pop:'dish',titel:'Disk bokad '+diskNar()});}catch(e){}
  try{var bk=bilBokad();if(bk&&!bilDrar())ut.push({ic:'car-profile',ord:'Bokad',txt:husKl(bk),cls:'gul',pop:'cars',titel:'Bilen bokad '+bilKlText(bk)});}catch(e){}
  try{if(bilOffline(DEV.car2)){var nm=(DATA[DEV.car2]&&DATA[DEV.car2].name)||'Bilen';
    ut.push({ic:'warning',txt:nm+' offline',cls:'varn',pop:'cars',titel:nm+' '+bilOfflineText(DEV.car2)});}}catch(e){}
  return ut;
}
/* Batteriets del: {ord, txt, cls}, eller null när inget är bokat. */
function battHusBok(){
  var nu=Date.now(),R=_regel||{},L=regelLage()||{},lage=battHusLage(L),sp=battSparaLage(),bs=battStartAktiv();
  var start=(R.start>nu)?R.start:((bs&&bs>nu)?bs:0);
  var till=function(ms){return Number(ms)>=SPARA_TV_MS?'tills vidare':'till '+husKl(ms);};
  if(L.varn)return {txt:lage==='spara'?'Ska spara':'Ska ladda',cls:'varn'};
  if(start)return {txt:'Laddas '+husKl(start),cls:'gul'};
  if(lage==='spara'&&sp.aktiv&&sp.till)return {ord:'Sparar',txt:till(sp.till),cls:'bla'};
  if(lage==='fullt'&&R.stopp>nu)return {ord:'Sparar',txt:till(R.stopp),cls:'bla'};
  if(lage==='ladda'&&R.stopp>nu)return {txt:Number(R.stopp)>=SPARA_TV_MS?'Sparas sen':'Spar '+till(R.stopp),cls:'bla'};
  if(R.spara>nu)return {txt:'Sparas '+husKl(R.spara),cls:'bla'};
  return null;
}
/* Läget, med Ladda på även när registret är oklart (precis efter start). */
function battHusLage(L){
  if((L.lage==='oklart'||L.lage==null)&&!L.varn&&(battMaxMark()===1||battLaddLage()===true))return 'ladda';
  return L.lage;
}
/* Underraden i batterifältet. w: + = laddar ur (som i husVarden). */
function battHusTxt(w){
  if(w==null)return '';
  try{var L=regelLage()||{},l=battHusLage(L);
    if(!L.varn&&(l==='spara'||l==='fullt')&&w<=50)return 'sparar';}catch(e){}
  return w>50?'laddar ur':w<-50?'laddar':'vilar';
}
/* Klockslag i husbilden: "17:00", med veckodag bara när det är mer än ett dygn
   bort ("tis 17:00") – "imorgon" får inte plats. */
function husKl(ms){return (ms-Date.now()>=86400000?avlDagKl(ms).slice(0,3)+' ':'')+avlKl(ms);}
function paNuRita(){
  var el=$('panu');if(!el)return;
  /* Egen klass på body — "panu" är radens klass, och .panu{display:none}
     gömde hela sidan när body fick samma namn. */
  document.body.classList.toggle('panu-pa',!!(CFG&&CFG.paNu));
  if(!(CFG&&CFG.paNu)){el.innerHTML='';return;}
  /* Rutorna för knapparnas popuper — en gång, när de egna knapparna finns.
     Här och inte bara vid start: knapparna kan komma senare via synken. */
  try{rutorPaNu();}catch(e){}
  try{regelHamta(false);}catch(e){}
  /* v1084: med husbilden står bokningarna i den (husBokLista) och raden
     visas inte. index-backup.html har ingen husbild och behåller raden.
     paNuLista lever vidare: notisvyns Just nu tar varningarna därifrån. */
  if($('huspanel')){el.innerHTML='';el.classList.add('panu-tomt');return;}
  var L=paNuLista();
  /* v696: ingenting igång → raden göms helt, så luften ovanför korten blir
     densamma som under dem (rutnätets egen kantluft). */
  el.innerHTML=L.length?L.map(function(x){return '<button type="button" class="panu-c'+(x.gul?' gul':'')+(x.varn?' varn':'')+'" onclick="openDetail(\''+x.pop+'\')">'+(x.varn?icon('warning'):'')+esc(x.txt)+'</button>';}).join(''):'';
  el.classList.toggle('panu-tomt',!L.length);
  try{paNuLinjera(el);}catch(e){}
}
/* v757: FÖRSTA CHIPSETS VÄNSTERKANT = FÖRSTA RUTANS VÄNSTERKANT (Markus).
   Chipsen är lika breda som texten (som före v755). Raden och rutnätet har
   samma inre luft i CSS, och i provmiljön linjerade de redan – men inte på
   Markus enhet, av skäl jag inte kunnat återskapa. Därför mäts kanterna och
   radens vänsterluft justeras med skillnaden. Ingen layout (jsdom) → inget görs. */
function paNuLinjera(el){
  if(!el)return;el.style.removeProperty('padding-left');el.style.removeProperty('margin-left');
  var c=el.firstElementChild,t=document.querySelector('#stats-flode .stat');
  if(!c||!t||!c.offsetWidth||!t.offsetWidth)return;
  /* Mät och justera om, högst tre varv: i kioskläget är raden krympt till
     innehållet och centrerad, så ändrad luft flyttar hela raden (uppmätt). */
  for(var i=0;i<3;i++){
    var d=t.getBoundingClientRect().left-c.getBoundingClientRect().left;
    if(Math.abs(d)<0.5)return;
    var cs=getComputedStyle(el),p=parseFloat(cs.paddingLeft)||0,m=parseFloat(cs.marginLeft)||0;
    /* Inre luft räcker → ändra den; annars flyttas raden med marginalen. */
    if(p+d>=0)el.style.setProperty('padding-left',(p+d)+'px','important');
    else{el.style.setProperty('padding-left','0px','important');el.style.setProperty('margin-left',(m+p+d)+'px','important');}
  }
}
/* VARJE KNAPP I SIN RUTAS POPUP (v690). Knappen som hör till en ruta ligger
   i den rutans popup: boka disk i diskmaskinens, poolvärmen i poolens, ladda
   max i husbatteriets. Breveden har sina tre lägen i sin popup redan, så dess
   knapp behövs inte där. Resten — Auto, Tänd, Skivspelare — ligger i Hem.
   Knapparna är exakt de som knappavsnittet ritar (renderControls ritar vidare
   i det dolda avsnittet), så flöden, bekräftelse och väntelägen följer med. */
function knappTill(b){
  if(!b)return null;var l=String(b.label||'');
  if(b.type==='disk'||/disk/i.test(l))return 'dish';
  if(b.type==='breveden'||/breveden/i.test(l))return 'breveden';
  if(b.type==='battladd')return 'batt';
  if(/pool/i.test(l))return 'pool';
  /* v972: skivspelaren och förstärkaren styrs i Musik-popupen. */
  if((typeof MUSIK_SKIV!=='undefined'&&(b.device===MUSIK_SKIV||b.device===MUSIK_AMP))||/skivspel|förstärk/i.test(l))return 'musik';
  return 'hem';
}
function popKnappar(dest,utom){
  var c=$('controls');if(!c||!c.querySelectorAll)return '';
  var ut=[];
  Array.prototype.forEach.call(c.querySelectorAll('.ctl[data-bi]'),function(b){
    var i=+b.getAttribute('data-bi');if(i!==utom&&knappTill(CONFIG.BUTTONS[i])===dest)ut.push(b.outerHTML);});
  if(dest==='batt'){try{ut.push(battSparaKnapp());}catch(e){}try{ut.push(battAutoKnapp());}catch(e){}}   /* v708, v921 */
  if(!ut.length)return '';
  /* Högst fyra per rad. */
  var h='';for(var r=0;r<ut.length;r+=4)h+='<div class="ctl-row">'+ut.slice(r,r+4).join('')+'</div>';
  return '<div class="controls hem-pop" id="popk-'+dest+'">'+h+'</div>';
}
/* v713: knappar läggs till direkt i belysningsrutans popup. Håll in en knapp
   i popupen för att ändra, ta bort eller lägga till ("Lägg till ny knapp" i
   redigeraren). v725: "+ Lägg till knapp" och hjälptexten visas bara när
   popupen saknar knappar – annars finns ingen knapp att hålla in.
   En knapp hamnar här så länge den inte hör till en annan ruta (disk, pool,
   Breveden, batteriet) – se knappTill. */
/* v972: BELYSNINGSPOPUPEN (Markus: ⋯-menyn bort, rutan öppnar en popup där
   man tänder och släcker). Överst läget och hur många lampor som lyser, sedan
   Tänd/Släck allt (ljusknappens mood, samma som rutans tryck gjorde förut),
   lamporna rum för rum som kort (samma som i rumspopuperna: vippan slår av och
   på, tryck på en dimbar lampa visar reglaget) och sist övriga knappar som
   hör till Hem, t.ex. Auto. Skivspelaren ligger i Musik. */
function hemLampor(){
  var ut=[];
  try{Object.keys(ZONES||{}).forEach(function(k){
    var z0=ZONES[k];if(!z0)return;var z={id:z0.id||k,name:z0.name||''};
    var l=rLjusIZon(z.id).filter(function(d){return !zkDold(d.id);});
    if(l.length)ut.push({z:z,l:l});});}catch(e){}
  return ut.sort(function(a,b){return rumRang(a.z)-rumRang(b.z)||a.z.name.localeCompare(b.z.name,'sv');});}
function hemPopup(){
  var h=popStil('gold');
  var li=ljusKnapp(),lb=(li>=0)?CONFIG.BUTTONS[li]:null;
  var rum=hemLampor(),alla=[];rum.forEach(function(r){alla=alla.concat(r.l);});
  var tand=function(d){return capOf(d,'onoff')===true;};
  var n=alla.filter(tand).length;
  var pa=lb?btnState(lb):n>0;
  var vt=(_ljusVanta&&Date.now()-_ljusVanta.t<12000&&_ljusVanta.pa!==pa)?_ljusVanta:null;
  var rumNamn=rum.filter(function(r){return r.l.some(tand);}).map(function(r){return r.z.name;});
  h+=popHero({tal:pa?'Tänt':'Släckt',lab:alla.length?(n?n+' av '+alla.length+' lampor tända':'Alla lampor släckta'):'Inga lampor hittades',
    sub:vt?(vt.pa?'Tänder…':'Släcker…'):esc(rumNamn.slice(0,3).join(', ')+(rumNamn.length>3?' och '+(rumNamn.length-3)+' till':'')),
    mat:alla.length?n/alla.length*100:null});
  if(lb)h+='<div class="mu-stora"><button class="mu-stor bred'+(pa?' pa':'')+'" onclick="hemLjusTryck()">'
    +'<span class="mu-ic">'+icon(pa?'lightbulb-off':'lightbulb')+'</span><b>'+(pa?'Släck allt':'Tänd allt')+'</b>'
    +'<small>'+(pa?'Släcker':'Tänder')+' lamporna i huset</small></button></div>';
  rum.forEach(function(r){
    var p=r.l.filter(tand).length;
    h+='<div class="dsec zk-sec"><span>'+esc(r.z.name||'')+'</span><span class="zk-cnt">'+p+' av '+r.l.length+' tända</span>'
      +(p?'<button class="zk-slack" onclick="hemSlackRum(\''+r.z.id+'\')">Släck</button>':'')+'</div>';
    h+=zkKortRutnat(r.l);});
  setTimeout(zkHallInit,0);
  var k=popKnappar('hem',li);
  if(k)h+=dSec('Knappar')+k;
  else if(!lb)h+='<div class="hem-ny"><button type="button" class="te-alt" onclick="beAdd()">＋ Lägg till knapp</button></div>';
  return h;
}
function hemLjusTryck(){
  ljusTryck();rumPopupUppdatera();
  setTimeout(rumPopupUppdatera,1600);setTimeout(rumPopupUppdatera,4200);}
async function hemSlackRum(zid){
  var l=rLjusIZon(zid).filter(function(d){return capOf(d,'onoff')===true;});
  if(!l.length)return;
  /* v990: släcks på skärmen direkt, tänds igen om Homey inte följer. */
  var fel=await rVaxlaFlera(l,'onoff',false);
  if(fel)rumToast(vaxlaFelText(fel,l.length));
  else rumToast(l.length===1?'Släckte '+rNamn(l[0]):'Släckte '+l.length+' lampor');}
function regelSpara(R){try{localStorage.setItem(REGEL_LS,JSON.stringify({start:R.start||0,spara:R.spara||0,stopp:R.stopp||0,
  max:(R.max==null?null:R.max),bilBokad:R.bilBokad||0,bilStrom:R.bilStrom||0,at:Date.now()}));}catch(e){}}
function regelLasLokal(){
  try{var o=JSON.parse(localStorage.getItem(REGEL_LS)||'null');
    if(!o||!(Date.now()-Number(o.at)<REGEL_LS_MAX))return null;
    return {start:Number(o.start)||0,spara:Number(o.spara)||0,stopp:Number(o.stopp)||0,lista:null,bil:'',
      bilBokad:Number(o.bilBokad)||0,bilStrom:Number(o.bilStrom)||0,
      /* v752: läget sparas inte över omladdningen – bara klockslagen. Färskt
         läge kommer ur battMax_v1 (högst 10 min) eller registret. */
      max:null,lokal:true};}catch(e){return null;}}
function regelHamta(tvinga){
  if(_regelLaddar)return _regelP;
  if(!tvinga&&Date.now()-_regelAt<15000)return null;   /* v853: var 15:e sekund (förut 30) – alla Logic-variabler, ~90 kB, är för mycket var 5:e */
  _regelLaddar=true;
  return _regelP=Promise.resolve().then(logicList).then(function(list){
    var r={};
    logicArr(list).forEach(function(v){if(v&&REGEL_VARS.indexOf(v.name)>=0)r[v.name]=v.value;});
    var kalla=null;try{kalla=JSON.parse(String(r.battladd_kalla||'')||'null');}catch(e){}
    var tl=null;try{tl=JSON.parse(String(r.energi_tidslinje||'')||'null');}catch(e){}   /* v894 */
    var bplan=null;try{bplan=JSON.parse(String(r.battplan||'')||'null');}catch(e){}   /* v896 */
    _regel={bplan:(bplan&&Array.isArray(bplan.h))?bplan:null,tl:(tl&&Array.isArray(tl.h))?tl:null,kalla:(kalla&&typeof kalla==='object')?kalla:null,start:Number(r.battladd_start)||0,spara:Number(r.battladd_spara)||0,
      stopp:Number(r.battladd_stopp)||0,lista:list,
      /* v694: verkställarens bilstyrning, "läge|förklaring" (energistyr 2.0.0). */
      bil:String(r.energi_bil||''),
      /* v705: bilens bokade start (ms) och laddström (A). Verkställs av energistyr 2.3.0. */
      bilBokad:Number(r.billadd_bokad)||0,bilStrom:Number(r.billadd_strom)||0,
      bilTyp:String(r.billadd_typ||''),   /* v891 */
      /* v715: Ladda max-markören (energistyr 3.1.0 / batteriflödena). null = variabeln saknas. */
      max:(r.battladd_max==null||r.battladd_max==='')?null:Number(r.battladd_max),
      /* v921: Auto – batteriplanen styr (batteriplan 1.3.0). */
      auto:Number(r.battplan_auto)===1,
      /* v978: Musik-popupens senast valda källa, delad mellan skärmarna. */
      musik:(function(){var m=/^([a-z]+)\|(\d+)$/.exec(String(r.musik_kalla||''));return m?{k:m[1],t:Number(m[2])}:null;})(),
      /* v945: batterivakten har sänkt laddeffekten: {w, skal, at} (energistyr 3.23.0). */
      bgrans:(function(){try{var b=JSON.parse(String(r.battladd_grans||'')||'null');return (b&&isFinite(Number(b.w)))?b:null;}catch(e){return null;}})(),
      at:Date.now()};
    try{if(_regel.max!=null)localStorage.setItem('battMax_v1',JSON.stringify({v:_regel.max,at:Date.now()}));}catch(e){}
    battAutoMinns(_regel.auto);
    regelSpara(_regel);_regelFel='';
  }).catch(function(e){_regelFel=((e&&e.message)||String(e))+' ('+avlKl(Date.now())+')';}).then(function(){   /* v899: felet sparas för batteriplanen */
    _regelAt=Date.now();_regelLaddar=false;
    try{if(_regel){if(('bokad' in _bilLokal)&&_regel.bilBokad===_bilLokal.bokad)delete _bilLokal.bokad;
      if(('strom' in _bilLokal)&&_regel.bilStrom===_bilLokal.strom)delete _bilLokal.strom;
      if(('typ' in _bilLokal)&&_regel.bilTyp===_bilLokal.typ)delete _bilLokal.typ;}}catch(e){}
    if(_dlgWhich==='cars'||_dlgWhich==='billadd'){try{bilStyrOm();}catch(e){}}
    try{var vn=document.getElementById('view-notiser');if(_tlOppen&&vn&&!vn.classList.contains('hidden'))renderNotiser();}catch(e){}   /* v894 */
    /* v751: På nu ritas om direkt när bokningarna kommit, inte först vid nästa
       uppdatering 15 s senare. */
    try{paNuRita();}catch(e){}
    try{husRita();}catch(e){}   /* v1084: bokningarna står i husbilden */
    if(_dlgWhich==='batt'&&typeof _grafOmRita==='function'){try{_grafOmRita();}catch(e){}}
    /* Prisgrafens batteriprognos använder bokningarna — rita om när de kommit. */
    else if(_dlgWhich==='cost'){try{var b=$('dlg-body');if(b&&_popupRebuild)b.innerHTML=_popupRebuild();}catch(e){}}
  });
}
function regelKl(ms){
  if(Number(ms)>=SPARA_TV_MS)return 'tills vidare';   /* v920 */
  var d=svDatum(ms),i=svDatum(Date.now());
  var dag=(d.y===i.y&&d.m===i.m&&d.d===i.d)?'':
    ((svMidnatt(d.y,d.m,d.d)-svMidnatt(i.y,i.m,i.d)===86400000)?' imorgon':(' '+avlDag(ms)));
  return avlKl(ms)+dag;
}
/* v716: Modbus räknas som inaktuell (registret går inte att lita på) när
   Husbatteri ändrats mer än BATT_HB_GAMMAL_MS efter Modbus senaste ändring –
   alltså när Modbus bevisligen stått still medan batteriet rört sig. Står båda
   still (fullt, vilar) litar vi på registret. */
function battModbusFarsk(){try{cap(DEV.battery,'measure_battery');cap(DEV.battery,'measure_power');
  var s=_battTider.soc||{},p=_battTider.pow||{};
  var mb=Math.max(s.mb||0,p.mb||0),hb=Math.max(s.hb||0,p.hb||0);
  return !(hb>mb+BATT_HB_GAMMAL_MS);}catch(e){return true;}}
/* v715: LADDA MAX UR MARKÖREN, inte ur registret. battladd_max sätts av
   flödena själva (ladda max → 1, spara/normal/sol → 0), så den är rätt även när
   Modbus-registret står kvar på 4/3 – som 2026-10-11 kl 16–18, då batteriet
   laddade ur 4 kW till huset. Innan variablerna hämtats används senast kända
   värde (localStorage); saknas variabeln helt gäller registret som förut. */
function battMaxMark(){
  /* v752: även minnets läge åldras – en sida som legat i bakgrunden över natten
     har kvar kvällens max. Hämtat för mer än BATT_MAX_LS_MS sedan gäller inte. */
  try{if(_regel&&_regel.max!=null&&isFinite(_regel.max)&&!(_regel.at&&Date.now()-_regel.at>=BATT_MAX_LS_MS))return _regel.max===1?1:0;}catch(e){}
  /* v752: bara en FÄRSK sparad markör (BATT_MAX_LS_MS). Ett läge blir gammalt
     på ett sätt som ett klockslag inte blir: 2026-10-19 07:32 stod det "Laddar
     max" efter natten, fast Ladda max slagit av 02:37 – markören var från
     kvällen innan. Äldre värden, och det gamla formatet utan tid, gäller inte;
     då avgör registret tills variablerna hämtats. */
  try{var o=JSON.parse(localStorage.getItem('battMax_v1')||'null');
    if(o&&typeof o==='object'&&Date.now()-Number(o.at)<BATT_MAX_LS_MS){if(Number(o.v)===1)return 1;if(Number(o.v)===0)return 0;}}catch(e){}
  return null;
}
function battNatLaddar(w){
  if(w==null||!isFinite(w)||w<BATT_NAT_W)return false;
  var g=cap(DEV.pulse,'measure_power'),sol=cap(DEV.solar,'measure_power');
  if(g==null||!isFinite(g)||g<BATT_IMPORT_W)return false;
  return w>(Number(sol)||0)+BATT_IMPORT_W;
}
function regelLage(){
  var L=regelLageReg();
  if(L.lage===null)return L;
  var mk=battMaxMark();
  if(mk===0&&L.lage==='ladda')L={txt:'Normal drift',lage:'normal',fjarr:false,varn:null,regLadda:true};
  else if(mk===1&&L.lage!=='ladda')L={txt:'Laddar från nätet',lage:'ladda',fjarr:true,varn:null};
  var w=null;try{w=battEffektNu();}catch(e){}
  var soc=cap(DEV.battery,'measure_battery'),full=(soc!=null&&isFinite(soc)&&soc>=BATT_FULLT);
  if(battNatLaddar(w)){
    if(L.lage!=='ladda')L={txt:'Laddar från nätet',lage:'ladda',fjarr:true,varn:null,bedomd:true};
    return L;}
  if(L.lage!=='normal'&&!battModbusFarsk())
    return full?{txt:'Batteriet fullt',lage:'fullt',fjarr:true,varn:null}
               :{txt:'Läget oklart – Modbus står still',lage:'oklart',fjarr:true,varn:null};
  if(L.lage==='ladda'&&full&&!(w!=null&&w>BATT_TROSKEL_W))return {txt:'Batteriet fullt',lage:'fullt',fjarr:true,varn:null};
  /* v860: REGISTRET SLÄPAR EFTER ETT SLÄPP. Växelriktarens läge (4/1) står kvar
     flera minuter efter att spara släppts (2026-11-07 15:22: bilvakten släppte,
     batteriet gav 4 kW, men dashboarden sa "Sparar – men laddar ur 4 kW" tills
     registret hann ikapp). Laddar batteriet ur och inget spara är bokat
     (battladd_stopp framåt) är det normal drift. Varningen står kvar när ett
     bokat spara faktiskt inte håller. */
  if(L.lage==='spara'&&w!=null&&isFinite(w)&&w<-BATT_VARN_W&&_regel&&!(Number(_regel.stopp)>Date.now()))
    return {txt:'Normal drift',lage:'normal',fjarr:false,varn:null,bedomd:true};
  if((L.lage==='spara'||L.lage==='ladda')&&w!=null&&isFinite(w)&&w<-BATT_VARN_W)
    L.varn='laddar ur '+(Math.abs(w)>=1000?num(Math.abs(w)/1000,1)+' kW':Math.round(Math.abs(w))+' W');
  return L;
}
function regelLageReg(){
  var km=cap(BATT_MODBUS,'storagecontrolmode');
  if(km==null)return {txt:'ingen kontakt med växelriktaren',fjarr:null,lage:null,varn:null};
  if(String(km)!=='4')return {txt:'Normal drift',fjarr:false,lage:'normal',varn:null};
  var dm=String(cap(BATT_MODBUS,'storagedefaultmode'));
  /* v911: spara är 4/7 med urladdningsgränsen 0 W (solöverskottet laddar),
     förut 4/1 – som aldrig laddade med överskottet. Båda räknas som spara. */
  var ds=cap(BATT_MODBUS,'measure_power.dischargesetting'),ds0=(ds!=null&&isFinite(Number(ds))&&Number(ds)<=50);
  var L;
  if(dm==='3')L={txt:'Laddar från nätet',lage:'ladda'};
  else if(dm==='1'||(dm==='7'&&ds0))L={txt:'Sparar – ingen urladdning',lage:'spara'};
  else if(dm==='7')L={txt:'Styrs – egenförbrukning',lage:'egen'};
  else L={txt:'Styrs – '+(BATT_DM_TXT[dm]||('läge '+dm)),lage:'annat'};
  L.fjarr=true;L.varn=null;
  return L;
}
async function regelNormal(){
  try{
    var list=await logicList();
    await logicWrite(list,'battladd_start',0);
    await logicWrite(list,'battladd_spara',0);
    await logicWrite(list,'battladd_stopp',0);
    if(_regel){_regel.start=0;_regel.spara=0;_regel.stopp=0;}
    try{localStorage.removeItem(BATT_START_KEY);}catch(e){}
  }catch(e){toast('Kunde inte nollställa bokningen: '+((e&&e.message)||'okänt'));return;}
  battKallaSkriv('manuell','normal');   /* v888 */
  try{await homeyTriggerFlow('standard',BATT_FLOW_AV);toast('Normal drift');}
  catch(e){toast('Normal drift skickat – Homey svarade: '+((e&&e.message)||'okänt'));}
  setTimeout(function(){try{load();}catch(e){}},1500);
  regelHamta(true);
}
function svKlMs(y,m,d,h){
  var vagg=Date.UTC(y,m-1,d,h,0,0);
  var off=function(ms){var q={};new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Stockholm',year:'numeric',
      month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'})
    .formatToParts(new Date(ms)).forEach(function(p){q[p.type]=p.value;});
    return Date.UTC(+q.year,+q.month-1,+q.day,+q.hour,+q.minute,+q.second)-Math.floor(ms/1000)*1000;};
  var ms=vagg-off(vagg);
  return vagg-off(ms);
}
/* Ren funktion. pts0/pts1 = prisDygn(0)/prisDygn(1) ([[timme, kr], …], timmar
   eller kvartar). Returnerar {franMs, tillMs, snitt} eller null.
   v728: franMs (valfri) = räkna från en senare tid, t.ex. en bokad laddstart.
   Dygnen förankras fortfarande i nuMs – pts0 är alltid dagens priser. */
function sparaMal(pts0,pts1,nuMs,franMs){
  var d0=svDatum(nuMs),m0=svMidnatt(d0.y,d0.m,d0.d),d1=svDatum(m0+36*3600000);
  var tim=[];
  [[pts0,d0],[pts1,d1]].forEach(function(x){
    var pts=x[0],d=x[1];if(!Array.isArray(pts))return;
    var sum={},n={};
    pts.forEach(function(p){var h=Math.floor(p[0]);if(h<0||h>23||!isFinite(p[1]))return;sum[h]=(sum[h]||0)+p[1];n[h]=(n[h]||0)+1;});
    for(var h=0;h<24;h++)if(n[h]){var t0=svKlMs(d.y,d.m,d.d,h);tim.push({t0:t0,t1:t0+3600000,kr:sum[h]/n[h]});}
  });
  var fr0=(franMs>nuMs)?franMs:nuMs;
  var fr=tim.filter(function(t){return t.t1>fr0;});
  if(fr.length<2)return null;
  var v=fr.map(function(t){return t.kr;}),lo=Math.min.apply(null,v),hi=Math.max.apply(null,v);
  if(!(hi-lo>0.05))return null;
  var gr=lo+(hi-lo)*SPARA_DYR_FRAC;
  fr.forEach(function(t){t.dyr=t.kr>=gr;});
  var prev=fr[0].dyr,start=-1;
  for(var i=1;i<fr.length;i++){if(fr[i].dyr&&!prev){start=i;break;}prev=fr[i].dyr;}
  if(start<0)return null;
  var slut=start,s=0;while(slut<fr.length&&fr[slut].dyr){s+=fr[slut].kr;slut++;}
  return {franMs:fr[start].t0,tillMs:fr[slut-1].t1,snitt:s/(slut-start)};
}
/* Pågår eller är spara bokat? Ett stopp framåt utan inbokad laddstart. */
function battSparaLage(){
  var R=_regel,nu=Date.now();
  /* v728: ett stopp skrivs nu även av Ladda max (spara efter fullt). Medan
     laddningen pågår är det alltså inte spara – det blir det först när
     energistyr slagit om vid fullt (battladd_max → 0). */
  var laddar=false;try{laddar=battMaxMark()===1||battLaddLage()===true;}catch(e){}
  /* v920: bokat spara som inte börjat än. */
  if(R&&R.spara>nu&&R.stopp>R.spara)return {aktiv:false,bokad:true,fran:R.spara,till:R.stopp};
  if(R&&R.stopp>nu&&!(R.start>nu)&&!laddar)return {aktiv:true,till:R.stopp};
  return {aktiv:false};
}
/* ===== FULLT BATTERI SPARAS TILL DEN DYRA PERIODEN (v728) =====
   Ladda max och bokad laddning från dashboarden skriver battladd_stopp =
   början på nästa dyra period efter laddstarten (samma beräkning som
   Spara-knappen). energistyr 3.2.0 ser stoppet när batteriet blir fullt och
   går då i spara i stället för normal drift; stoppet slår om till normal drift
   när den dyra perioden börjar. 0 = ingen dyr period i sikte → normal drift
   vid fullt, som förut. */
function battSparaTill(franMs){
  try{var m=sparaMal(prisDygn(0),prisDygn(1),Date.now(),franMs);return m?m.franMs:0;}catch(e){return 0;}
}
/* Skriver stoppet (och nollar ett gammalt spara) i Homey. Svaret inväntas inte
   av knapparna; nästa hämtning rättar bilden. */
function battStoppSkriv(ms){
  var v=(ms>0)?Number(ms):0;
  try{_regel=_regel||{};_regel.stopp=v;if(v)_regel.spara=0;}catch(e){}
  try{
    return logicList().then(function(list){
      return logicWrite(list,'battladd_stopp',v).then(function(){return v?logicWrite(list,'battladd_spara',0):null;});
    }).catch(function(){});
  }catch(e){return null;}
}
/* v920: KNAPPEN ÖPPNAR SPARA-POPUPEN. Där väljs spara till nästa dyra period,
   tills vidare eller ett bokat från–till, och det som pågår eller är bokat
   avbryts. Förut sparade ett tryck direkt till den dyra perioden. */
function battSparaKnapp(){
  var L=battSparaLage(),lbl;
  if(L.aktiv)lbl='Sparar '+tillKl(L.till);
  else if(L.bokad)lbl='Spara '+regelKl(L.fran);
  else lbl='Spara';
  return '<button type="button" class="ctl'+(L.aktiv?' on':'')+(L.bokad?' bokad':'')+'" data-spara="1" onclick="battSparaTryck()">'
    +'<span class="ctl-ic">'+icon('lock-simple')+'</span><span class="ctl-l">'+esc(lbl)+'</span></button>';
}
/* v932: BATTERIETS FYRA KNAPPAR, två per rad: Ladda och Auto överst, Spara
   och Normal under. Samma knappar i batteripopupen och El-popupen. Andra
   knappar som hör till batteriet (knappTill) läggs på egna rader under –
   utom en egen Ladda-knapp, som Ladda här ersätter. */
function battLaddaKnapp(){
  var l=null,bok=null;try{l=battLaddLage();}catch(e){}try{bok=battStartAktiv();}catch(e){}
  var fram=bok!=null&&bok>Date.now();
  var lbl=l?'Laddar':(fram?'Bokad \u00b7 '+battKlAv(bok):'Ladda');   /* v1012: samma text som bilens knapp */
  return '<button type="button" class="ctl'+(l?' on':'')+(fram?' bokad':'')+'" data-ladda="1" onclick="openBattLadd()"><span class="ctl-ic">'+icon('battery-charging')+'</span><span class="ctl-l">'+esc(lbl)+'</span></button>';
}
function battNormalKnapp(){
  var L=null;try{L=regelLage();}catch(e){}
  var pa=!!(L&&L.lage==='normal')&&!battAutoPa();
  return '<button type="button" class="ctl'+(pa?' on':'')+'" data-normal="1" onclick="regelNormal()"><span class="ctl-ic">'+icon('arrows-clockwise')+'</span><span class="ctl-l">Normal</span></button>';
}
function battKnapparHTML(){
  var extra=[];
  try{var c=$('controls');
    if(c&&c.querySelectorAll)Array.prototype.forEach.call(c.querySelectorAll('.ctl[data-bi]'),function(b){
      var bk=CONFIG.BUTTONS[+b.getAttribute('data-bi')];
      if(bk&&knappTill(bk)==='batt'&&bk.type!=='battladd')extra.push(b.outerHTML);});}catch(e){}
  var rader=[[battLaddaKnapp(),battAutoKnapp()],[battSparaKnapp(),battNormalKnapp()]];
  for(var i=0;i<extra.length;i+=2)rader.push(extra.slice(i,i+2));
  return '<div class="controls hem-pop" id="popk-batt">'+rader.map(function(r){return '<div class="ctl-row">'+r.join('')+'</div>';}).join('')+'</div>';
}
/* Läget i klartext för raden "Läge": det växelriktaren gör nu (sparar, laddar
   från nätet, normal drift …). */
function battLageKort(){
  var L=null;try{L=regelLage();}catch(e){}
  if(!L||L.lage==null)return (L&&L.txt)||'–';
  var m={ladda:'Laddar från nätet',spara:'Sparar',normal:'Normal drift',fullt:'Fullt',egen:'Egenförbrukning'};
  /* v1084: orsaken (bilen, bokning …) eller "manuellt" – stod förut bara i På nu-raden. */
  var o='';try{o=battOrsak(L.lage)||(battKalla(L.lage)==='manuellt'?'manuellt':'');if(L.lage==='fullt'&&/^fullt/.test(o))o='';}catch(e){}
  return (m[L.lage]||L.txt)+(o?' · '+o:'')+(battAutoPa()?' · auto':'');
}
function battSparaTryck(){_spFran=0;_spTill=0;_spVal='fran';
  /* v1001: en bokning gjord på tidslinjen visas där – handtagen läggs på den. */
  try{var L=battSparaLage(),k=spKalla(L);
    if(k==='boka'){_spFran=L.bokad?L.fran:Date.now();_spTill=L.till;}}catch(e){}
  openDetail('battspara');}
function sparaPopHTML(){
  /* v1001 (Markus): ingen "Just nu"-rad och ingen separat Avbryt-knapp längre.
     Knappen som startade sparandet visar det, och två tryck avbryter
     (det första frågar) – som Lägsta pris och Boka i Ladda-rutan. */
  var L=battSparaLage(),k=spKalla(L),h=kvittoHTML()+'<div class="ladd-pop">';
  var m=null;try{m=sparaMal(prisDygn(0),prisDygn(1),Date.now());}catch(e){}
  var dyr=(k==='dyr')?spKnappLage('dyr',L):null,tv=(k==='tv')?spKnappLage('tv',L):null;
  h+='<div class="dsec">Spara nu</div><div class="bl-val">'
    +(dyr?'<button class="bl-b pri'+dyr.cls+'" onclick="spTryck(\'dyr\',this)"><b>'+esc(dyr.b)+'</b><small>'+esc(dyr.s)+'</small></button>'
      :m?'<button class="bl-b pri" onclick="spTryck(\'dyr\',this)"><b>Till dyr period</b><small>till '+esc(regelKl(m.franMs))+'</small></button>'
       :'<button class="bl-b pri" disabled><b>Till dyr period</b><small>ingen dyr period i sikte</small></button>')
    +(tv?'<button class="bl-b bl-pris'+tv.cls+'" onclick="spTryck(\'tv\',this)"><b>'+esc(tv.b)+'</b><small>'+esc(tv.s)+'</small></button>'
      :'<button class="bl-b bl-pris" onclick="spTryck(\'tv\',this)"><b>Tills vidare</b><small>tills du avbryter</small></button>')
    +'</div>';
  return popStil('ok')+battTillbakaHTML()+h+sparaTidslinjeHTML()+'</div>';   /* v963: nya stilen; v999: tillbaka */
}
/* Skriver bokningen: stoppet först (verkställaren ska aldrig se ett spara utan
   slut), sedan starten. Börjar det nu skickas spara direkt. */
async function sparaSkriv(fran,till,txt){
  if(typeof SOURCE!=='undefined'&&SOURCE==='demo-data'){kvittoVisa('Demoläge','Inget bokas i demoläget.','fel');return false;}
  var nu=Date.now(),direkt=!(fran>nu+60000);
  /* v996: rutan står kvar med ett kvitto i stället för att stängas. */
  var sub=direkt?('Husbatteriet laddas inte ur'+(till>=SPARA_TV_MS?' förrän du avbryter':' förrän '+regelKl(till))+'. Normal drift sedan.')
                :('Husbatteriet börjar spara '+regelKl(fran)+' och går tillbaka till normal drift '+regelKl(till)+'.');
  kvittoVisa(txt,sub,'vantar');
  try{
    var list=await logicList();
    await logicWrite(list,'battladd_stopp',till);
    await logicWrite(list,'battladd_spara',direkt?nu:fran);
    await logicWrite(list,'battladd_start',0);
    _regel=_regel||{};_regel.stopp=till;_regel.spara=direkt?nu:fran;_regel.start=0;
    try{localStorage.removeItem(BATT_START_KEY);}catch(e){}
  }catch(e){kvittoVisa('Kunde inte boka',(e&&e.message)||'okänt fel','fel');return false;}
  kvittoVisa(txt,sub,'ok','Sparat i Homey');
  if(direkt){battKallaSkriv('manuell','spara');try{await homeyTriggerFlow('standard',BATT_FLOW_SPARA);}catch(e){}}
  try{renderControls();}catch(e){}
  regelHamta(true);
  if(direkt)setTimeout(function(){try{load();}catch(e){}},1500);
  return true;
}
function sparaKvitto(el){try{if(el&&el.classList)el.classList.add('bl-vald');}catch(e){}}
function battSparaDyr(el){
  var m=null;try{m=sparaMal(prisDygn(0),prisDygn(1),Date.now());}catch(e){}
  if(!m){toast('Ingen dyr period i sikte i elpriset');return;}
  sparaKvitto(el);return sparaSkriv(Date.now(),m.franMs,'Sparar till '+regelKl(m.franMs));
}
function battSparaTV(el){sparaKvitto(el);return sparaSkriv(Date.now(),SPARA_TV_MS,'Sparar tills vidare');}
async function battSparaAvbryt(){
  var L=battSparaLage();
  if(typeof SOURCE!=='undefined'&&SOURCE==='demo-data'){toast('Demoläge – inget ändras');return;}
  if(L.aktiv){kvittoVisa('Spara avbrutet','Husbatteriet går tillbaka till normal drift.','vantar');
    await regelNormal();try{renderControls();}catch(e){}kvittoRitaOm();return;}
  /* Bokat men inte börjat: bara bokningen bort, läget rörs inte. */
  try{
    var list=await logicList();
    await logicWrite(list,'battladd_spara',0);
    await logicWrite(list,'battladd_stopp',0);
    if(_regel){_regel.spara=0;_regel.stopp=0;}
  }catch(e){kvittoVisa('Kunde inte avboka',(e&&e.message)||'okänt fel','fel');return;}
  kvittoVisa('Spara avbokat','Bokningen är borttagen. Husbatteriet fortsätter i normal drift.','ok');
  try{renderControls();}catch(e){}
  regelHamta(true);
}
/* ---- Tidslinjen: två handtag, Från och Till, i kvartar inom nästa dygn. ---- */
function spNorm(){
  var F=blFonster(),nu=Date.now(),Q=900000,lo=Math.floor(nu/Q)*Q;
  if(!_spFran)_spFran=Math.ceil((nu+60000)/3600000)*3600000;
  _spFran=Math.max(lo,Math.min(F.t1-Q,_spFran));
  if(!_spTill){var m=null;try{m=sparaMal(prisDygn(0),prisDygn(1),nu,_spFran);}catch(e){}
    _spTill=(m&&m.franMs>=_spFran+2*Q&&m.franMs<=F.t1)?m.franMs:_spFran+3*3600000;}
  _spTill=Math.max(_spFran+Q,Math.min(F.t1,_spTill));
}
function spKl(ms){return ms<=Date.now()+60000?'nu':regelKl(ms);}
function spLangd(){var m=Math.round((_spTill-Math.max(_spFran,Date.now()))/60000),h=Math.floor(m/60);m=m%60;
  return (h?h+' h'+(m?' '+m+' min':''):m+' min');}
function spBokaTxt(){return (_spFran<=Date.now()+60000?'Spara nu till ':'Boka spara '+avlKl(_spFran)+'–')+regelKl(_spTill);}
function sparaTidslinjeHTML(){
  spNorm();
  var F=blFonster(),P=blPrisTim(),S=blStaplar(F,P);
  var pct=function(t){return ((t-F.t0)/(24*3600000)*100).toFixed(3)+'%';};
  var info='Batteriet sparas (ingen urladdning) från Från till Till – nästa dygn, i kvartar. '
    +'Dra i tidslinjen: handtaget närmast fingret flyttas. Eller välj Från eller Till och finjustera med −15 och +15. '
    +'Börjar det nu sparas det direkt. Staplarna är elpriset per timme, färgen mot de senaste 14 dygnen.';
  return '<div class="dsec">Boka spara'+infoBlock('sparabok',esc(info))+'</div>'
    +'<div class="seg-row sp-val"><button type="button" class="seg-btn'+(_spVal==='fran'?' on':'')+'" id="sp-v-fran" onclick="spValj(\'fran\')">Från <span id="sp-fran">'+esc(spKl(_spFran))+'</span></button>'
    +'<button type="button" class="seg-btn'+(_spVal==='till'?' on':'')+'" id="sp-v-till" onclick="spValj(\'till\')">Till <span id="sp-till">'+esc(regelKl(_spTill))+'</span></button></div>'
    +'<div class="bl-tl-lab"><button type="button" class="bl-knuff" onclick="spKnuff(-15)" aria-label="15 minuter tidigare">\u221215</button>'
    +'<div class="bl-tl-st"><b id="sp-kl">'+esc(avlKl(Math.max(_spFran,Date.now()))+'–'+avlKl(_spTill))+'</b><small id="sp-sub">'+esc(spLangd())+'</small></div>'
    +'<button type="button" class="bl-knuff" onclick="spKnuff(15)" aria-label="15 minuter senare">+15</button></div>'
    +'<div class="bl-tl" id="sp-tl" onpointerdown="spNer(event)" onpointermove="spDra(event)" onpointerup="spUpp(event)" onpointercancel="spUpp(event)">'
    +'<div class="bl-tl-plot" id="sp-plot">'+S.bars
    +'<span class="sp-zon" id="sp-zon" style="left:'+pct(_spFran)+';width:'+(((_spTill-_spFran)/(24*3600000))*100).toFixed(3)+'%"></span>'
    +'<span class="bl-tl-nu" style="left:'+pct(F.nu)+'"></span>'
    +'<span class="bl-tl-h sp-h'+(_spVal==='fran'?' akt':'')+'" id="sp-h-fran" style="left:'+pct(_spFran)+'"></span>'
    +'<span class="bl-tl-h sp-h'+(_spVal==='till'?' akt':'')+'" id="sp-h-till" style="left:'+pct(_spTill)+'"></span></div>'
    +'<div class="bl-tl-ax">'+S.ax+'</div></div>'
    +spBokaKnappHTML();
}
/* ===== v1001: SPARA-KNAPPARNA VISAR SITT LÄGE =====
   spKalla: vilken knapp som äger det som pågår eller är bokat –
   'tv' (Tills vidare), 'dyr' (Till dyr period), 'boka' (tidslinjen) eller ''. */
function spKalla(L){
  if(!L||(!L.aktiv&&!L.bokad))return '';
  if(L.aktiv&&L.till>=SPARA_TV_MS)return 'tv';
  if(L.aktiv){var m=null;try{m=sparaMal(prisDygn(0),prisDygn(1),Date.now());}catch(e){}
    if(m&&Math.abs(m.franMs-L.till)<60000)return 'dyr';}
  return 'boka';}
function spArmad(k){return _spArm.k===k&&Date.now()-_spArm.t<4000;}
/* Står handtagen på det som pågår eller är bokat? */
function spPaBokning(L){
  if(!L||spKalla(L)!=='boka')return false;
  if(Math.abs(_spTill-L.till)>=60000)return false;
  return L.bokad?Math.abs(_spFran-L.fran)<60000:_spFran<=Date.now()+60000;}
function spKnappLage(k,L){
  var av=L.aktiv?'avbryta':'avboka';
  if(spArmad(k))return {cls:' arm',b:(L.aktiv?'Avbryt spara?':'Avboka spara?'),s:'tryck igen för att '+av};
  var b=L.aktiv?(L.till>=SPARA_TV_MS?'Sparar tills vidare':'Sparar till '+regelKl(L.till))
               :'Bokat '+avlKl(L.fran)+'\u2013'+regelKl(L.till);
  return {cls:' pa',b:b,s:'tryck för att '+av};}
function spBokaLage(){
  var L=battSparaLage();
  if(spPaBokning(L))return spKnappLage('boka',L);
  var s='ingen urladdning under tiden';
  if(L.aktiv||L.bokad)s='ersätter: '+(L.aktiv?(L.till>=SPARA_TV_MS?'sparar tills vidare':'sparar till '+regelKl(L.till))
    :'bokat '+avlKl(L.fran)+'\u2013'+regelKl(L.till));
  return {cls:'',b:spBokaTxt(),s:s};}
function spBokaKnappHTML(){
  var B=spBokaLage();
  return '<button type="button" class="bl-boka bl-boka-stor sp-boka'+B.cls+'" id="sp-boka" onclick="spTryck(\'boka\',this)"><b id="sp-boka-t">'+esc(B.b)+'</b>'
    +'<small id="sp-boka-s">'+esc(B.s)+'</small></button>';}
function spOmRita(){
  if(_dlgWhich!=='battspara')return;var b=$('dlg-body');if(b)b.innerHTML=sparaPopHTML();}
/* Tryck på Till dyr period / Tills vidare / Boka. Äger knappen det som pågår
   frågar första trycket, andra avbryter. Annars startas eller bokas det. */
function spTryck(k,el){
  var L=battSparaLage(),egen=(k==='boka')?spPaBokning(L):(spKalla(L)===k);
  if(egen){
    if(spArmad(k)){_spArm={k:'',t:0};battSparaAvbryt();return;}
    _spArm={k:k,t:Date.now()};spOmRita();
    setTimeout(function(){if(_spArm.k===k&&Date.now()-_spArm.t>=3900){_spArm={k:'',t:0};spOmRita();}},4000);
    return;}
  _spArm={k:'',t:0};
  if(k==='tv')battSparaTV(el);else if(k==='dyr')battSparaDyr(el);else spBoka(el);}
/* Ritar bara om handtagen och texterna – fingret ska inte tappa linjen. */
function spVisa(){
  spNorm();
  var F=blFonster(),pct=function(t){return ((t-F.t0)/(24*3600000)*100).toFixed(3)+'%';};
  var e;
  if((e=$('sp-h-fran'))){e.style.left=pct(_spFran);e.classList.toggle('akt',_spVal==='fran');}
  if((e=$('sp-h-till'))){e.style.left=pct(_spTill);e.classList.toggle('akt',_spVal==='till');}
  if((e=$('sp-zon'))){e.style.left=pct(_spFran);e.style.width=(((_spTill-_spFran)/(24*3600000))*100).toFixed(3)+'%';}
  if((e=$('sp-fran')))e.textContent=spKl(_spFran);
  if((e=$('sp-till')))e.textContent=regelKl(_spTill);
  if((e=$('sp-v-fran')))e.classList.toggle('on',_spVal==='fran');
  if((e=$('sp-v-till')))e.classList.toggle('on',_spVal==='till');
  if((e=$('sp-kl')))e.textContent=avlKl(Math.max(_spFran,Date.now()))+'–'+avlKl(_spTill);
  if((e=$('sp-sub')))e.textContent=spLangd();
  _spArm={k:'',t:0};   /* v1001: flyttas handtagen gäller ingen fråga längre */
  var B=spBokaLage();
  if((e=$('sp-boka')))e.className='bl-boka bl-boka-stor sp-boka'+B.cls;
  if((e=$('sp-boka-t')))e.textContent=B.b;
  if((e=$('sp-boka-s')))e.textContent=B.s;
}
function spValj(v){_spVal=v;spVisa();}
function spSatt(ms){
  var Q=900000;ms=Math.round(ms/Q)*Q;var fore=_spFran+'|'+_spTill;
  if(_spVal==='fran'){_spFran=ms;if(_spTill<_spFran+Q)_spTill=_spFran+Q;}
  else{_spTill=ms;if(_spTill<_spFran+Q)_spTill=_spFran+Q;}
  if(_spDrar&&fore!==_spFran+'|'+_spTill)fjkTick();   /* v996: knäpp per kvart när man drar */
  spVisa();
}
function spKnuff(min){spSatt((_spVal==='fran'?_spFran:_spTill)+min*60000);}
function spTid(e){
  var p=$('sp-plot');if(!p)return null;var r=p.getBoundingClientRect();if(!r.width)return null;
  var F=blFonster(),f=Math.max(0,Math.min(1,(e.clientX-r.left)/r.width));
  return F.t0+f*24*3600000;
}
function spNer(e){
  var t=spTid(e);if(t==null)return;
  /* Handtaget närmast fingret tar draget. */
  _spVal=(Math.abs(t-_spFran)<=Math.abs(t-_spTill))?'fran':'till';
  _spDrar=true;try{e.currentTarget.setPointerCapture(e.pointerId);}catch(x){}
  spSatt(t);
}
function spDra(e){if(!_spDrar)return;var t=spTid(e);if(t!=null)spSatt(t);}
function spUpp(e){_spDrar=false;}
function spBoka(el){
  spNorm();sparaKvitto(el);
  var nu=Date.now(),fran=_spFran<=nu+60000?nu:_spFran;
  return sparaSkriv(fran,_spTill,(fran===nu?'Sparar till ':'Spara bokat '+regelKl(fran)+'–')+regelKl(_spTill));
}
/* ===== v921: AUTO – BATTERIPLANEN STYR =====
   Knappen skriver battplan_auto (1/0). Batteriplanen 1.3.0 styr då batteriet
   efter planen varje minut; en bokning eller ditt eget Ladda max går före, och
   sparplanen (sparaigen 1.8.0) står still. */
/* v936: Auto ur registret när det är hämtat (eller just ändrat), annars det
   senast kända på skärmen – förut blev det provläge tills hämtningen var klar. */
function battAutoPa(){
  if(_regel&&typeof _regel.auto==='boolean')return _regel.auto;
  try{var o=JSON.parse(localStorage.getItem(BATT_AUTO_LS)||'null');if(o&&Date.now()-Number(o.at)<BATT_AUTO_LS_MAX)return o.v===1;}catch(e){}
  return false;
}
function battAutoMinns(pa){try{localStorage.setItem(BATT_AUTO_LS,JSON.stringify({v:pa?1:0,at:Date.now()}));}catch(e){}}
/* v997: ETT MANUELLT LADDA MAX OCH AUTO UTESLUTER VARANDRA (Markus). Medan
   ditt eget Ladda max går är Auto släckt; ett tryck på Auto stänger av det och
   låter planen bestämma igen. battplan_auto skrivs inte om när Ladda max
   startas – planen pausar själv (batteriplan 1.3.0, man:'ladda') och tar över
   när Ladda max är av, så Auto kommer tillbaka av sig själv. */
function battManLaddaPa(){
  /* Ett tryck som väntar på batteriet avgör: på = ditt Ladda max, av = inte längre. */
  try{var v=battVantar();if(v)return !!v.pa;}catch(e){}
  var l=false;try{l=battMaxMark()===1||battLaddLage()===true;}catch(e){}
  if(!l)return false;
  var P=null;try{P=battPlanData();}catch(e){}
  if(P&&P.man==='ladda')return true;
  try{return battKalla('ladda')==='manuellt';}catch(e){return false;}}
/* Ladda max som planen själv startat (Auto på, inte ditt). */
function battPlanLaddar(){
  if(!battAutoPa()||battManLaddaPa())return false;
  try{return battMaxMark()===1||battLaddLage()===true;}catch(e){return false;}}
/* Stänger av ditt Ladda max. tillAuto: Auto slås också på (Auto-knappen).
   Med Auto på tar planen över inom en minut, annars normal drift. */
async function battLaddMaxAv(tillAuto){
  if(typeof SOURCE!=='undefined'&&SOURCE==='demo-data'){kvittoVisa('Demoläge','Inget ändras i demoläget.','fel');return;}
  var auto=battAutoPa()||!!tillAuto,bk=battStartAktiv();
  battStartSatt(null);battStoppSkriv(0);battVantaSatt(false);
  try{battKallaSkriv(auto?'auto':'manuell','normal');}catch(e){}
  kvittoVisa(auto?'Laddningen stoppas – Auto styr igen':'Laddningen stoppas',
    (auto?'Batteriplanen bestämmer igen inom en minut.':'Husbatteriet går till normal drift.')+bokBortTxt(bk),'vantar');
  try{renderControls();}catch(e){}
  if(tillAuto&&!battAutoPa()){
    try{var list=await logicList();await logicWrite(list,'battplan_auto',1,'number');_regel=_regel||{};_regel.auto=true;battAutoMinns(true);}
    catch(e){toast('Kunde inte slå på Auto: '+((e&&e.message)||'okänt'));}}
  try{await homeyTriggerFlow('standard',BATT_FLOW_AV);toast(auto?'Normal drift skickat – planen tar över':'Normal drift skickat');}
  catch(e){var m=(e&&e.message)?e.message:'okänt';
    toast(isAbort(e)?'Stänger av… (Homey svarade inte i tid)':'Stänger av… (Homey svarade: '+m+')');}
  try{renderControls();}catch(e){}
  setTimeout(function(){try{load();}catch(e){}},1500);
  try{regelHamta(true);}catch(e){}}
/* v999: TILLBAKA till batteripopupen från Ladda- och Spara-rutorna (Markus). */
function battTillbakaHTML(){return tillbakaHTML('batt','Husbatteri');}
function tillbakaHTML(till,namn){   /* v1013: även bilens laddruta → Bilar */
  return '<button type="button" class="ac-tbk" onclick="openDetail(\''+till+'\')">'+icon('arrow-left')+'<span>'+esc(namn)+'</span></button>';}
/* Ritar om batteriknapparna – i knapprutan och i den öppna popupen. */
function battKnapparOm(){
  try{renderControls();}catch(e){}
  try{var b=$('dlg-body');if(!b)return;
    if(typeof _popupRebuild==='function')b.innerHTML=_popupRebuild();
    else if(typeof _grafOmRita==='function')_grafOmRita();}catch(e){}}
function battAutoArmad(){return !!(_autoArm&&Date.now()-_autoArm<4000);}
function battAutoKnapp(){
  var auto=battAutoPa(),man=battManLaddaPa(),pa=auto&&!man,P=null;try{P=battPlanData();}catch(e){}
  var lbl=man?(auto?'Auto · pausad':'Auto av'):(!auto?'Auto av':(P&&P.man==='bokat'?'Auto · väntar':'Auto · plan'));
  /* v999: att stänga av Auto kräver två tryck. */
  var arm=pa&&battAutoArmad();if(arm)lbl='Stäng av Auto?';
  return '<button type="button" class="ctl'+(pa&&!arm?' on':'')+(arm?' arm':'')+'" data-auto="1" onclick="battAutoTryck()">'
    +'<span class="ctl-ic">'+icon('sparkle')+'</span><span class="ctl-l">'+esc(lbl)+'</span></button>';
}
async function battAutoTryck(){
  if(typeof SOURCE!=='undefined'&&SOURCE==='demo-data'){toast('Demoläge – inget ändras');return;}
  /* v997: går ditt Ladda max stänger Auto av det och planen bestämmer igen. */
  if(battManLaddaPa()){await battLaddMaxAv(true);return;}
  /* v999: BEKRÄFTA AVSTÄNGNING. Första trycket frågar, det andra inom 4 s
     stänger av. Att slå på Auto går på ett tryck. */
  if(battAutoPa()&&!battAutoArmad()){
    _autoArm=Date.now();battKnapparOm();
    setTimeout(function(){if(_autoArm&&Date.now()-_autoArm>=3900){_autoArm=0;battKnapparOm();}},4000);
    return;}
  _autoArm=0;
  var ny=battAutoPa()?0:1;
  try{var list=await logicList();await logicWrite(list,'battplan_auto',ny,'number');}
  catch(e){toast('Kunde inte ändra Auto: '+((e&&e.message)||'okänt'));return;}
  _regel=_regel||{};_regel.auto=ny===1;battAutoMinns(_regel.auto);
  toast(ny?'Auto på – batteriplanen styr batteriet. Dina bokningar och Ladda max går före.'
          :'Auto av – planen styr inte längre. Stod den i ladda eller spara går batteriet till normal drift.');
  try{renderControls();}catch(e){}
  try{var b=$('dlg-body');if(b&&_popupRebuild&&_dlgWhich==='batt')b.innerHTML=_popupRebuild();}catch(e){}
  regelHamta(true);
}
/* Dina bokningar och ditt Ladda max som block {l, t0, t1, man:1}, i samma form
   som planens (battPlanSegment), så att de kan läggas ovanpå planen i grafen. */
function battManSegment(){
  var R=_regel||{},nu=Date.now(),slut=nu+48*3600000,ut=[],P=null;try{P=battPlanData();}catch(e){}
  var lagg=function(l,a,b){a=Math.max(a,nu-60000);b=Math.min(b,slut);if(b>a)ut.push({l:l,t0:a,t1:b,man:1});};
  if(R.start>nu){
    var lb=R.spara>R.start?R.spara:(R.stopp>R.start?R.stopp:R.start+3*3600000);
    lagg('ladda',R.start,lb);
    if(R.spara>R.start&&R.stopp>R.spara)lagg('spara',R.spara,R.stopp);
    else if(R.stopp>lb)lagg('spara',lb,R.stopp);
    return ut;
  }
  var laddar=false;try{laddar=battMaxMark()===1||battLaddLage()===true;}catch(e){}
  var manL=false;try{manL=laddar&&battKalla('ladda')==='manuellt';}catch(e){}
  if(manL){
    /* Till fullt med planens laddtakt, annars två timmar; sedan spara till stoppet. */
    var kvar=2*3600000;
    try{if(P&&P.kap&&P.laddKw&&P.soc!=null)kvar=Math.max(15*60000,(P.kap*(100-P.soc)/100)/P.laddKw*3600000);}catch(e){}
    var lt=nu+kvar;if(R.stopp>nu&&R.stopp<lt)lt=R.stopp;
    lagg('ladda',nu,lt);
    if(R.stopp>lt)lagg('spara',lt,R.stopp);
    return ut;
  }
  var sp=battSparaLage();
  if(sp.aktiv)lagg('spara',nu,sp.till);
  else if(sp.bokad)lagg('spara',sp.fran,sp.till);
  return ut;
}
/* Planens block med dina bokningar ovanpå: där du bokat gäller din bokning. */
function battPlanMedMan(seg){
  var man=battManSegment();if(!man.length)return seg;
  var ut=[];
  seg.forEach(function(s){
    var delar=[[s.t0,s.t1]];
    man.forEach(function(m){var ny=[];delar.forEach(function(d){
      if(m.t1<=d[0]||m.t0>=d[1]){ny.push(d);return;}
      if(m.t0>d[0])ny.push([d[0],m.t0]);if(m.t1<d[1])ny.push([m.t1,d[1]]);});delar=ny;});
    delar.forEach(function(d){if(d[1]>d[0])ut.push({l:s.l,r:s.r,t0:d[0],t1:d[1]});});
  });
  return ut.concat(man).sort(function(a,b){return a.t0-b.t0;});
}
function byggBatt(){
  var bw=cap(DEV.battery,'measure_power'),bsx=cap(DEV.battery,'battery_charging_state'),bp=cap(DEV.battery,'measure_battery'),bt=battTimeStr(),bTemp=cap(BATT_MODBUS,'measure_temperature.battery');
  if(bTemp==null&&SOURCE==='demo-data')bTemp=12.5;   /* demon har ingen Modbus-enhet */
  /* v963: laddnivån stort överst med en stapel, vad batteriet gör bredvid och
     räcker/temperatur i raden under. Rutorna under Nu är därför borta. */
  var vad=(bw==null)?'–':((Math.abs(bw)<50||bsx==='idle')?'Vilar':((bsx==='charging'?'Laddar ':bsx==='discharging'?'Matar ut ':'')+W(Math.abs(bw))));
  return popStil('ok')+kvittoHTML()+popHero({tal:bp==null?null:Math.round(bp),enhet:'%',lab:vad,sub:'Läge: '+esc(battLageKort()),mat:bp,
      falt:[[bsx==='charging'?'Fulladdat':'Räcker',bt||null,'ok'],['Temperatur',bTemp==null?null:num(bTemp,1)+' °C','warm']]})
    +grafRubrik('g2-batt','Batteri',infoBlock('battgraf',
      'Skalan är watt. Effekten är positiv och grön när batteriet laddas, negativ '
      +'och gul när det matar ut. Laddnivån har en egen 0–100-skala '
      +'och batteriets temperatur (Modbus, röd) en egen skala. Kallt batteri '
      +'laddar långsammare. Dra i grafen för att läsa av alla vid en viss tidpunkt.'))
    +popKort(battGrafHTML('g2-batt')+grafTidsval('g2-batt'))
    /* v719: Ladda och Spara direkt under tidsvalet. */
    +battKnapparHTML();   /* v932: fyra knappar, två per rad */
    /* v932: Läge = växelriktarens läge (sparar, laddar från nätet …). v841:
       batteriets temperatur bor här i stället för i temperaturgrafen. */
    /* v843: temperaturgrafen är borta – kurvan ligger i batterigrafen ovan.
       v933: laddregelns avsnitt är borta – laddregeln används inte längre;
       batteriplanen och bokningarna styr. */
}
/* Utbruten så _popupRebuild kan rita om den när Tibbers prisserie landar.
   Symtom före v624: första gången rutan öppnades efter uppstart hade
   prisVarHamta() inte hunnit hem, grafen ritades från den lokala prisloggen
   (bara de priser dashboarden själv sett — en handfull steg och ett enda
   jätteintervall, "861 minuter kvar"), och eftersom rutan aldrig byggdes om
   stod den kvar så tills man växlade Idag/Imorgon för hand. */
/* ===== BATTERIPLANEN (v896) =====
   Dygnsplanen som skriptet "Energi · batteriplan" räknar varje timme: för
   varje timme ladda (från nätet), spara eller ur (batteriet täcker huset).
   I provläget (styr = false) styr den ingenting – den visar vad den skulle göra. */
var BP_FARG={ladda:'var(--blue)',spara:'var(--gold)',ur:'var(--ok)',tom:'var(--faint)'};
var BP_NAMN={ladda:'Ladda',spara:'Spara',ur:'Ur',tom:'Tomt'};
function battPlanData(){
  if(typeof SOURCE!=='undefined'&&SOURCE==='demo-data'){
    var h0=Math.floor(Date.now()/3600000)*3600000,dag=dayStart(),ut=[];
    for(var i=0;i<30;i++){var t=h0+i*3600000,hh=new Date(t).getHours();
      var a=(hh>=6&&hh<9)||(hh>=16&&hh<21)?'ur':((hh>=10&&hh<14)||(hh>=1&&hh<5)?'ladda':'spara');ut.push([t,a,1.5,3.5,10]);}
    return {v:1,at:Date.now(),styr:false,soc:62,kap:23.1,laddKw:1.9,temp:12,vinst:14.2,h:ut};
  }
  if(_regel&&_regel.bplan)return _regel.bplan;
  /* v899: reserv – läs planen direkt ur Homeys variabellista om den finns. */
  try{var v=logicArr(_regel&&_regel.lista).filter(function(x){return x&&x.name==='battplan';})[0];
    var j=v?JSON.parse(String(v.value||'')||'null'):null;if(j&&Array.isArray(j.h))return j;}catch(e){}
  return null;
}
/* v899: varför planen saknas – visas i stället för bara "hämtar". */
function battPlanVarfor(){
  if(typeof _regelFel!=='undefined'&&_regelFel)return 'Homey svarade inte: '+_regelFel;
  if(!_regel)return 'inget hämtat från Homey än';
  if(_regel.lokal)return 'bara sparade värden – Homey har inte svarat sedan sidan laddades';
  var l=logicArr(_regel.lista),v=l.filter(function(x){return x&&x.name==='battplan';})[0];
  if(!l.length)return 'Homey skickade inga variabler';
  if(!v)return 'variabeln battplan finns inte bland Homeys '+l.length+' variabler';
  return 'battplan kunde inte läsas ('+String(v.value||'').length+' tecken)';
}
/* v897: FRÅN NU OCH FRAMÅT, oberoende av Idag/Imorgon. Förut visade raden bara
   den valda dagens timmar medan texten beskrev morgondagen ("ur 16–00" utan
   "i morgon"), och grått för spara såg ut som en tom ruta. Nu: en stapel där
   varje block är så långt som det varar och har sitt namn, och under den en
   rad per block med tid, läge och laddnivå. */
function battPlanTid(ms,slut){
  /* {dag, kl}: dag = '' i dag, 'i morgon' eller veckodag. Ett block som slutar
     vid midnatt skrivs 24 på dagen innan, inte 00 nästa. */
  var t=(slut&&/^00:00/.test(regelKl(ms)))?ms-60000:ms;   /* midnatt i svensk tid */
  var s=regelKl(t),m=s.match(/^(\d\d:\d\d)(?: (.*))?$/)||[s,s,''];
  var kl=(t!==ms)?'24':m[1].replace(/:00$/,'');
  return {dag:(m[2]||'').replace('imorgon','i morgon'),kl:kl};
}
/* "nu – i morgon 16", "i morgon 16–24", "22 – i morgon 06". */
function battPlanSpann(t0,t1,arNu){
  var a=battPlanTid(t0),b=battPlanTid(t1,true);
  var fa=arNu?'nu':((a.dag?a.dag+' ':'')+a.kl);
  if(!arNu&&a.dag===b.dag)return fa+'–'+b.kl;
  return fa+' – '+(b.dag?b.dag+' ':'')+b.kl;
}
/* v1023: TOMT BATTERI. Planens Ur är normal drift, och med tomt batteri gör den
   ingenting – raden sa ändå "Ur 2 → 5 %" (golvet är 5 %, batteriet stod på 2).
   En Ur-timme som börjar med tomt batteri heter nu Tomt, och nivån stiger bara
   när planen laddar. Ger {l, r, t0, slut} per plantimme, slut = laddnivå i %.
   v1065: även en Spara-timme med tomt batteri heter Tomt. Med tomt batteri gör
   spara och ur samma sak (huset tar från nätet), men planen väljer ändå ett av
   dem efter priset, och raderna växlade Spara/Tomt hela dygnet på 1 %.
   r = läget planen verkligen har valt; solprognosens batterilinje räknar med
   det, för i spara stannar solelen i batteriet. */
/* v1036: så tomt räknar planen batteriet som slut (golv, batteriplan 1.4.1).
   Äldre planer saknar fältet och hade 5 %. */
function battTomNiva(P){return P&&P.golv>0?Number(P.golv):BP_TOM;}
function battPlanTimmar(P){
  var golv=battTomNiva(P),kap=Number(P.kap)||23,niva=(P.soc!=null&&isFinite(P.soc))?Number(P.soc):null;
  return (P.h||[]).map(function(x){
    var p=Math.round(x[4]/kap*(100-golv)+golv),tom=x[1]!=='ladda'&&niva!=null&&niva<=golv;
    if(niva==null||x[1]==='ladda')niva=Math.max(p,niva||0);
    else if(!tom)niva=Math.min(niva,p);
    return {l:tom?'tom':x[1],r:x[1],t0:x[0],slut:niva};});
}
/* Samma sak bakåt: delar ett Ur- eller Spara-block (lage) där batteriet enligt
   historiken var tomt. */
function battTomtBakat(lage,t0,t1,golv){
  var d0=dayStart(),p=((HIST7&&HIST7['battpct'])||[]).filter(function(q){return q&&q.t<d0;})
    .concat((HIST['batt']||[]).filter(function(q){return q&&q.t>=d0;}))
    .filter(function(q){return q.v!=null&&isFinite(q.v)&&q.t<t1;}).sort(function(a,b){return a.t-b.t;});
  var ut=[],l=lage,a=t0;
  p.forEach(function(q){var ny=q.v<=(golv||BP_TOM)?'tom':lage;if(ny===l)return;
    if(q.t>a){ut.push({l:l,t0:a,t1:q.t});a=q.t;}
    l=ny;});
  ut.push({l:l,t0:a,t1:t1});
  return ut;
}
/* v902: planens tidslinje som block {l, r, t0, t1} (r bara framåt, se ovan): det som redan hänt ur
   battplan.f (lägesbytena, batteriplan 1.1.0) fram till nu, och sedan planen
   framåt ur battplan.h. */
function battPlanSegment(P){
  var nu=Date.now(),ut=[],f=Array.isArray(P.f)?P.f:[];
  for(var i=0;i<f.length;i++){var x=f[i];if(!x||!BP_NAMN[x[1]])continue;
    var t1=Math.min(nu,(i+1<f.length)?f[i+1][0]:nu);if(t1<=x[0])continue;
    if(x[1]!=='ladda')ut=ut.concat(battTomtBakat(x[1],x[0],t1,battTomNiva(P)));else ut.push({l:x[1],t0:x[0],t1:t1});}
  battPlanTimmar(P).forEach(function(x){var t0=Math.max(x.t0,nu),t1=x.t0+3600000;
    if(t1>nu&&BP_NAMN[x.l])ut.push({l:x.l,r:x.r,t0:t0,t1:t1});});
  return ut;
}
/* v902: gårdagens beslut som rader, i stället för planen framåt. */
function battPlanIgarHTML(){
  var P=battPlanData(),rubrik='<div class="ww-h bp-h">Batteriplanen igår '+battPlanMarke()+'</div>';
  if(!P)return '<div class="bp">'+rubrik+'<div class="bp-txt">Hämtar planen från Homey… <small style="display:block;opacity:.8;margin-top:3px">'+esc(battPlanVarfor())+'</small></div></div>';
  var d1=dayStart(),d0=d1-86400000,bl=[];
  battPlanSegment(P).forEach(function(x){var a=Math.max(d0,x.t0),b=Math.min(d1,x.t1);if(b<=a)return;
    var s=bl[bl.length-1];if(s&&s.l===x.l&&Math.abs(s.t1-a)<60000)s.t1=b;else bl.push({l:x.l,t0:a,t1:b});});
  if(!bl.length){
    var f=Array.isArray(P.f)?P.f:[];
    return '<div class="bp">'+rubrik+'<div class="bp-txt">'+(f.length
      ?'Planen började spara sina beslut '+esc(regelKl(f[0][0]))+' – gårdagen syns från i morgon.'
      :'Planen sparar sina beslut från och med batteriplan 1.1.0 – gårdagen syns från i morgon.')+'</div></div>';
  }
  var kl=function(ms){var s=avlKl(ms);return s.replace(/:00$/,'');};
  var rader=bl.map(function(b){var slut=(b.t1>=d1)?'24':kl(b.t1);
    return '<div class="bp-r"><i class="bp-pr bp-'+b.l+'"></i><span class="bp-rt">'+esc(kl(b.t0)+'–'+slut)+'</span><b>'+BP_NAMN[b.l]+'</b><span class="bp-rn"></span></div>';}).join('');
  var tack=(bl[0].t0>d0+60000)?'<div class="bp-txt">Före '+esc(kl(bl[0].t0))+' finns inga sparade beslut.</div>':'';
  return '<div class="bp">'+rubrik+'<div class="bp-rader">'+rader+'</div>'+tack+'</div>';
}
/* v900: planens block som SVG-lager i prisgrafen för dygnet offset (0 i dag,
   1 i morgon). X räknar klocktimmar 0–24 till grafens x; y0/y1 är kurvans yta. */
function pgPlanLager(offset,X,y0,y1){
  var P=battPlanData();if(!P||!P.h||!P.h.length)return '';
  var bl=[];
  /* v921: dina bokningar och ditt Ladda max ligger ovanpå planen, i samma färger
     men med kant, så att man ser vad som faktiskt gäller. */
  var seg=battPlanSegment(P);try{seg=battPlanMedMan(seg);}catch(e){}
  seg.forEach(function(x){
    var a=klockTimmar(x.t0)-offset*24,b=klockTimmar(x.t1)-offset*24;
    if(b<=0||a>=24)return;a=Math.max(0,a);b=Math.min(24,b);
    var s=bl[bl.length-1];if(s&&s.l===x.l&&!!s.man===!!x.man&&Math.abs(s.b-a)<0.01)s.b=b;else bl.push({l:x.l,a:a,b:b,man:!!x.man});});
  var ut='';
  bl.forEach(function(k){var xa=X(k.a),w=Math.max(0.5,X(k.b)-xa-0.6),m=k.man?' pg-bp-man':'';
    ut+='<rect class="pg-bp pg-bp-'+k.l+m+'" x="'+xa.toFixed(1)+'" y="'+y0+'" width="'+w.toFixed(1)+'" height="'+(y1-y0)+'"/>'
      +'<rect class="pg-bpl pg-bp-'+k.l+m+'" x="'+xa.toFixed(1)+'" y="'+(y1+3)+'" width="'+w.toFixed(1)+'" height="6" rx="1.5"/>';});
  return ut;
}
/* v922: planen syns alltid när Auto är på, annars när man tryckt fram den. */
function pgPlanSyns(){return !!_pgVisaPlan||battAutoPa();}
/* v921: provläge när Auto är av, annars auto. */
/* v963: märket (provläge/auto) är borttaget – Markus: provläget finns inte längre. */
function battPlanMarke(){return '';}
/* v921: dina bokningar som rader, överst – de går före planen. */
function battManRader(){
  var man=[];try{man=battManSegment();}catch(e){}
  if(!man.length)return '';
  return '<div class="bp-txt bp-man-t">'+(battAutoPa()?'Går före planen:':'Bokat:')+'</div>'+man.map(function(b){
    var tid=battPlanSpann(b.t0,b.t1,b.t0<=Date.now()+60000);
    if(b.t1>=Date.now()+47*3600000)tid=(b.t0<=Date.now()+60000?'nu':regelKl(b.t0))+' – tills vidare';
    return '<div class="bp-r bp-r-man"><i class="bp-pr bp-'+b.l+'"></i><span class="bp-rt">'+esc(tid)+'</span><b>'+BP_NAMN[b.l]+'</b><span class="bp-rn">bokat</span></div>';}).join('');
}
function battPlanHTML(off){
  var P=battPlanData(),nu=Date.now();
  /* v898: avsnittet syns alltid – saknas planen eller är den gammal står det varför. */
  var rubrik='<div class="ww-h bp-h">Batteriplan '+battPlanMarke()+'</div>';
  if(!P||!P.h||!P.h.length)return '<div class="bp">'+rubrik+'<div class="bp-txt">Hämtar planen från Homey… <small style="display:block;opacity:.8;margin-top:3px">'+esc(battPlanVarfor())+'</small></div></div>';
  if(P.at&&nu-P.at>2*3600000)return '<div class="bp">'+rubrik+'<div class="bp-txt">Planen har inte uppdaterats sedan '+esc(regelKl(P.at))
    +'. Kontrollera flödet "Energi · batteriplan (kod)" i Homey.</div></div>';
  /* Blocken från nu, med laddnivån i början och slutet. */
  var bl=[],soc0=(P.soc!=null)?P.soc:null;
  battPlanTimmar(P).forEach(function(x){if(x.t0+3600000<=nu)return;var s=bl[bl.length-1],t1=x.t0+3600000;
    if(s&&s.a===x.l&&s.t1===x.t0){s.t1=t1;s.slut=x.slut;}
    else bl.push({a:x.l,t0:Math.max(x.t0,nu),t1:t1,start:s?s.slut:soc0,slut:x.slut});});
  if(!bl.length)return '<div class="bp">'+rubrik+'<div class="bp-txt">Inga priser framåt än – planen räknas när de kommer.</div></div>';
  var rader=bl.map(function(b,k){
    var tid=battPlanSpann(b.t0,b.t1,k===0);
    var niva=(b.start!=null&&b.slut!==b.start)?(b.start+' → '+b.slut+' %'):(b.slut+' %');
    return '<div class="bp-r"><i class="bp-pr bp-'+b.a+'"></i><span class="bp-rt">'+esc(tid)+'</span><b>'+BP_NAMN[b.a]+'</b><span class="bp-rn">'+niva+'</span></div>';}).join('');
  var info='Batteriplanen räknas varje timme i Homey (skriptet "Energi · batteriplan") för alla timmar med kända priser – i dag, och efter ca 13 även i morgon. '
    +'Varje timme får ett läge: <b>ladda</b> från nätet, <b>spara</b> (ingen urladdning – huset tar från nätet) eller <b>ur</b> – batteriet täcker huset. <b>Tomt</b> betyder att batteriet är slut och att huset tar från nätet tills planen laddar igen. '
    +'Den väljer det billigaste schemat med elpris och avgifter, 79 % verkningsgrad, 0,30 kr slitage per laddad kWh, husets förbrukning '
    +'per timme (som den lär sig, vardag och helg för sig) och hur fort batteriet kan ladda vid sin temperatur'
    +(P.laddKw?' (nu '+num(P.laddKw,1)+' kW'+(P.temp!=null?' vid '+num(P.temp,0)+' °C':'')+')':'')+'. '
    +'Procenten är laddnivån planen räknar med i slutet av blocket. '
    +(battAutoPa()?'<b>Auto är på:</b> planen styr batteriet varje minut. En bokning (Spara eller Ladda med tid) eller ett Ladda max du själv startat går före – planen tar över igen när den är slut. Laddar bilen och planen vill köra ur håller bilvakten batteriet. Bokningarna syns med kant i grafen.'
      :'<b>Provläge:</b> planen styr ingenting – den visar vad den skulle göra. Slå på <b>Auto</b> i batteripopupen så styr den. Sparplanen och energistyrningen gör som förut.');
  var lageTxt='';
  if(battAutoPa()){
    if(P.man==='bokat')lageTxt='Din bokning gäller just nu – planen väntar.';
    else if(P.man==='ladda')lageTxt='Ditt Ladda max gäller just nu – planen väntar.';
    else if(P.man==='bil')lageTxt='Bilen laddar – bilvakten håller batteriet.';
    else if(P.auto===false)lageTxt='Väntar på att batteriplanen i Homey ska se Auto (inom en minut).';
  }
  /* v1023: tomt och ingen laddning på gång – säg varför inget händer. */
  if(!lageTxt&&bl[0].a==='tom'&&!bl.some(function(b){return b.a==='ladda';})&&!battManSegment().length)
    lageTxt='Batteriet är tomt. Prisskillnaden är för liten för att det ska löna sig att ladda från nätet.';
  return '<div class="bp"><div class="ww-h bp-h">Batteriplan '+battPlanMarke()+infoBlock('bplan',info)+'</div>'
    +(lageTxt?'<div class="bp-txt bp-lage">'+esc(lageTxt)+'</div>':'')
    /* v923: blockstapeln borttagen – planen syns i remsan under prisgrafen. */
    +battManRader()
    +'<div class="bp-rader">'+rader+'</div>'
    +(P.vinst!=null&&P.vinst>=1?'<div class="bp-txt">ca '+Math.round(P.vinst)+' kr billigare än bara normal drift</div>':'')
    +'</div>';
}
/* v915: vad grafens färger räknas mot, i kronor. */
function prisRefRad(){
  var r=prisRef();if(!r)return '';
  var kr=function(v){return v.toFixed(2).replace('.',',');};
  return '<div class="pg-ref"><i style="background:'+((PAL[curTheme]||PAL.dark).green)+'"></i>Lågt '+kr(r.lo)+' kr'
    +(r.med!=null?' · normalt '+kr(r.med)+' kr':'')
    +' · <i style="background:'+((PAL[curTheme]||PAL.dark).hot)+'"></i>högt '+kr(r.hi)+' kr <span>senaste 14 dygnen</span></div>';
}
function buildCostPopup(){
    var pdOff=_priceDay||0;
    /* v902: Igår – priset ur Insights, batteri och sol ur sjudygnsserierna,
       och vad batteriplanen beslutade (battplan.f). */
    if(pdOff===-1)pgIgarHamta();
    var tog='<div class="seg-row" style="margin-bottom:10px"><button class="seg-btn'+(pdOff===-1?' on':'')+'" onclick="priceDaySet(-1)">Igår</button><button class="seg-btn'+(pdOff===0?' on':'')+'" onclick="priceDaySet(0)">Idag</button><button class="seg-btn'+(pdOff===1?' on':'')+'" onclick="priceDaySet(1)">Imorgon</button></div>';
    /* v923: raden lågt/normalt/högt under grafen borttagen. */
    /* v963: priset just nu stort överst; lägst, högst och hittills (snitt för
       igår/imorgon) i raden under – de följer valt dygn. */
    var mm=prisMinMaxKl(pdOff),ore=function(v){return (v==null||!isFinite(v))?null:Math.round(v*100)+' öre';};
    var pr=elprisNow(),niv=priceLevelSv(cap(DEV.tibber,'measure_price_info_level')||cap(DEV.tibber,'price_level'))||'';if(niv==='–')niv='';
    var hero=popHero({tal:pr==null?null:num(pr,2),enhet:'kr',lab:'per kWh just nu',sub:esc(niv?niv.charAt(0).toUpperCase()+niv.slice(1):''),
      falt:[['Lägst'+(pdOff?(pdOff<0?' igår':' imorgon'):''),ore(mm.lo),'ok'],['Högst',ore(mm.hi),'hot'],
        pdOff?['Snitt',ore(mm.snitt),'warm']:['Hittills',num(cap(DEV.pulse,'accumulatedCost'),2)+' kr','warm']]});
    var body=popStil('warm')+hero+tog+popKort('<div class="pgraph">'+dayPriceGraphSVG(pdOff)+'</div>'
      /* v901: en riktig knapp – v900:s textrad bland kurvförklaringarna syntes inte.
         v922: med Auto på syns planen alltid – knappen behövs bara när den är av.
         v963: bara "Visa planen" – inget provlägesmärke. */
      +(battAutoPa()?'':'<button type="button" class="bp-knapp'+(_pgVisaPlan?' on':'')+'" onclick="pgLagerTog(\'plan\')"><i class="pg-bp-i"></i>'
        +(_pgVisaPlan?'Dölj planen':'Visa planen')+'</button>')
      /* v964: batteriplanen i samma kort som grafen. */
      +(function(){if(!pgPlanSyns())return '';try{return pdOff===-1?battPlanIgarHTML():battPlanHTML();}catch(e){return '<div class="bp"><div class="bp-txt">Batteriplanen kunde inte visas: '+esc((e&&e.message)||'okänt fel')+'</div></div>';}})())   /* v896–v898 */

      +kostDagarHTML()+kostManadHTML()   /* v1019 */
      +'<button type="button" class="bp-knapp" onclick="kostHistOppna()">'+icon('chart-line')+'Prognos mot utfall</button>';   /* v1020 */
  return body;
}
/* ===== v1019: DYGNETS OCH MÅNADENS KOSTNAD MED PROGNOS =====
   Staplarna läste days_v1, som bara fylls medan sidan är öppen och vars kopia i
   Homey blev trasig (oläsbar JSON) i mitten av december – då blev rutan tom.
   Nu kommer dygnen ur Tibbers facit, som Homey-appen hämtar i bakgrunden
   (monSrcDag: Tibber, sedan Insights, sedan den egna loggen). Beloppen är
   Tibbers, alltså elpriset utan elnätsavgift – samma mått som "Hittills". */
function kostDag(dk){
  if(SOURCE==='demo-data'){var n=+dk.slice(8,10)*7+(+dk.slice(5,7))*3;return 34+(n*13)%29;}
  var o=monGet();if(!o.tib&&_tibMinne)o.tib=_tibMinne;
  var x=monSrcDag(o,dk);return (x&&x.k!=null&&isFinite(x.k))?Number(x.k):null;}
/* Medel av de sju senaste hela dygnen (minst tre). Sju är valt mot utfallet
   september–december 2026: jämnt med tre och tio dygn, men lugnare än tre. */
function kostSnitt(){
  var s=0,n=0;for(var i=1;i<=7;i++){var v=kostDag(dagNyckelPlus(-i));if(v!=null){s+=v;n++;}}
  return n>=3?s/n:null;}
function kostKwhSnitt(){
  var s=0,n=0,o=monGet();if(!o.tib&&_tibMinne)o.tib=_tibMinne;
  for(var i=1;i<=7;i++){var x=monSrcDag(o,dagNyckelPlus(-i));if(x&&x.ki>0){s+=x.ki;n++;}}
  return n>=3?s/n:null;}
/* Tibbers eget timpris (okalibrerat), samma bas som accumulatedCost. */
function kostPris(t){
  var d=new Date(t),r=_prisJ&&_prisJ.d&&_prisJ.d[dayKey(d)];if(!Array.isArray(r))return null;
  if(r.length<=48)return typeof r[d.getHours()]==='number'?r[d.getHours()]:null;
  var s=0,n=0;for(var q=0;q<4;q++){var v=r[d.getHours()*4+q];if(typeof v==='number'){s+=v;n++;}}
  return n?s/n:null;}
/* Vad elen väntas kosta mellan två tider, timme för timme: batteriplanens
   förbrukning och batteriladdning minus solprognosen, gånger timpriset. Utan
   plan används veckans medelförbrukning. null om någon timme saknar pris. */
function kostVantad(fran,till){
  var P=null;try{P=battPlanData();}catch(e){}
  var h=(P&&P.h&&P.h.length&&(!P.at||Date.now()-P.at<2*3600000))?P.h:[],kap=Number(P&&P.kap)||22,verk=0.89;   /* 0,89 in och ut = planens 79 % */
  var plan={};h.forEach(function(x,i){
    var fore=i?h[i-1][4]:(P.soc!=null?Math.max(0,(P.soc-5)/95*kap):x[4]);
    plan[x[0]]={pris:x[2],last:x[3],batt:x[4]-fore};});
  var medel=kostKwhSnitt(),summa=0;
  for(var t=Math.floor(fran/3600000)*3600000;t<till;t+=3600000){
    var del=(Math.min(till,t+3600000)-Math.max(fran,t))/3600000,x=plan[t],kwh,pris=x&&isFinite(x.pris)?x.pris:kostPris(t);
    if(pris==null)return null;
    if(x&&isFinite(x.last)){
      kwh=x.last+(P.styr===false||!isFinite(x.batt)?0:(x.batt>0?x.batt/verk:x.batt*verk));
      var e=null;try{e=_prog&&_prog.dagar&&_prog.dagar[dayKey(new Date(t))];}catch(e1){}
      var sol=e&&e.timmar&&e.timmar.length===24?e.timmar[new Date(t).getHours()]:0;
      if(isFinite(sol))kwh-=sol/1000;
    }else if(medel!=null)kwh=medel/24;
    else return null;
    summa+=Math.max(0,kwh)*pris*del;
  }
  return summa;}
function kostMidnatt(n){var d=new Date();return new Date(d.getFullYear(),d.getMonth(),d.getDate()+n).getTime();}
function kostIdag(){
  var hit=cap(DEV.pulse,'accumulatedCost'),nu=Date.now(),slut=kostMidnatt(1);
  hit=(hit!=null&&isFinite(hit))?Number(hit):null;
  var kvar=kostVantad(nu,slut);
  if(kvar==null){var s=kostSnitt();if(s!=null)kvar=s*(slut-nu)/86400000;}
  return {hit:hit,tot:(hit!=null&&kvar!=null)?hit+kvar:null};}
function kostKr(v){return Math.round(v).toLocaleString('sv-SE');}
function kostDagarHTML(){
  var I=kostIdag(),DN=['sö','må','ti','on','to','fr','lö'],dagar=[];
  for(var i=7;i>=1;i--){var dk=dagNyckelPlus(-i);dagar.push({v:kostDag(dk),namn:DN[new Date(dk+'T12:00:00').getDay()]});}
  var finns=dagar.some(function(d){return d.v!=null;});
  if(!finns&&I.hit==null)return dSec('Senaste dagarna')+popKort('<div class="viz-empty">Inga dygn från Tibber än</div>');
  var topp=I.tot!=null?I.tot:(I.hit||0),mx=Math.max.apply(null,dagar.map(function(d){return d.v||0;}).concat([topp,1]));
  var hojd=function(v){return Math.max(3,Math.round(v/mx*56));};
  var h='<div class="dbars kd">'+dagar.map(function(d){
    return '<div class="dbar"><span class="dbar-v">'+(d.v==null?'–':kostKr(d.v))+'</span>'+(d.v==null?'':'<i style="height:'+hojd(d.v)+'px;background:var(--warm)"></i>')
      +'<span class="dbar-d">'+d.namn+'</span></div>';}).join('');
  var hH=hojd(topp),hF=I.hit!=null?Math.min(hH,Math.round(I.hit/mx*56)):0;
  h+='<div class="dbar kd-idag"><span class="dbar-v">'+(I.hit==null?'–':(I.tot!=null?'ca ':'')+kostKr(topp))+'</span>'
    +'<i class="kd-prog" style="height:'+hH+'px"><b style="height:'+hF+'px"></b></i><span class="dbar-d">idag</span></div></div>';
  var rad=I.hit==null?'Dagens kostnad har inte kommit från Tibber än'
    :'<span><b>'+kostKr(I.hit)+' kr</b> hittills idag</span>'+(I.tot!=null?'<span>landar på <b>ca '+kostKr(I.tot)+' kr</b></span>':'');
  return dSec('Senaste dagarna')+popKort(h+'<div class="kd-rad">'+rad+'</div>');}
/* v1021: VAD n DAGAR SOM ÅTERSTÅR AV EN MÅNAD VÄNTAS KOSTA. Bara snittet av de
   sju senaste dygnen (s) slår fel tidigt i månaden: en dyr vecka i slutet av
   november gav 12 347 kr för hela december. Är det mer än en vecka kvar vägs
   därför samma månad förra året in (Tibbers månadssumma), till hälften från
   två veckor. Prövat mot september–december 2026: snittfelet 19 % mot 26 %.
   Högst en vecka kvar, eller inget fjolår: bara snittet. */
function kostRest(n,s,mk){
  if(!(n>0)||s==null)return 0;
  var fk=mk?(+mk.slice(0,4)-1)+mk.slice(4):'',m=(SOURCE==='demo-data'||!fk)?null:((monGet().tib||_tibMinne||{}).m||{})[fk];
  var fjol=m&&m[0]>0?m[0]/+kostManSlut(fk).slice(8):null;
  if(fjol==null||n<=7||!(s>0))return n*s;
  var w=n>=14?0.5:1-(n-7)/14;
  return n*Math.pow(s,w)*Math.pow(fjol,1-w);}
/* Prognoser från 1 000 kr visas i jämna tiotal – samma siffra i popupen och vyn. */
function kostCa(v){return kostKr(v>=1000?Math.round(v/10)*10:v);}
/* v1020: utfall och väntat slut för en period (nycklar första–sista dygn) som
   pågår. hit = förbrukat hittills, tot = vad perioden väntas landa på. */
function kostPeriodNu(forsta,sista){
  var idag=dayKey(),klart=0,saknas=0,kvarD=0,s=kostSnitt(),I=kostIdag();
  for(var dk=forsta;dk<=sista;dk=kostPlus(dk,1)){
    if(dk<idag){var v=kostDag(dk);if(v==null)saknas++;else klart+=v;}
    else if(dk>idag)kvarD++;}
  var hit=klart+(I.hit||0);
  if(s==null&&(saknas||kvarD||I.tot==null))return {hit:hit,tot:null,saknas:saknas,kvarD:kvarD,snitt:s};
  var tot=klart+(I.tot!=null?I.tot:Math.max(I.hit||0,s))+saknas*(s||0);
  if(kvarD){
    var im=kostVantad(kostMidnatt(1),kostMidnatt(2)),mk=(forsta.slice(8)==='01'&&sista===kostManSlut(forsta.slice(0,7)))?forsta.slice(0,7):null;
    tot+=im!=null?im+kostRest(kvarD-1,s,mk):kostRest(kvarD,s,mk);}
  return {hit:hit,tot:tot,saknas:saknas,kvarD:kvarD,snitt:s};}
/* Datumnyckel ± n kalenderdagar. */
function kostPlus(dk,n){var p=dk.split('-');return new Date(Date.UTC(+p[0],+p[1]-1,+p[2]+n,12)).toISOString().slice(0,10);}
function kostManSlut(mk){return mk+'-'+('0'+new Date(+mk.slice(0,4),+mk.slice(5,7),0).getDate()).slice(-2);}
function kostManad(){
  var mk=dayKey().slice(0,7),M=kostPeriodNu(mk+'-01',kostManSlut(mk));M.man=+mk.slice(5,7)-1;return M;}
function kostManadHTML(){
  var M=kostManad(),namn=INS_MON[M.man];
  var info='Det som är klart är Tibbers belopp för månadens dygn plus dagens kostnad hittills. Resten av idag räknas timme för timme: '
    +'batteriplanens förbrukning och laddning, minus solprognosen, gånger timpriset. Morgondagen räknas likadant när priserna har kommit (ca 13). '
    +'Övriga dagar antas kosta som snittet av de sju senaste'+(M.snitt!=null?' ('+kostKr(M.snitt)+' kr per dag)':'')+'. '
    +'Är det mer än en vecka kvar vägs också samma månad förra året in. '
    +'Billaddning som inte har börjat syns inte i dagens prognos. Elnätsavgiften ingår inte.';
  var rub='<div class="dsec">Prognos för '+namn+' '+infoBlock('kostman',info)+'</div>';
  if(M.tot==null)return rub+popKort('<div class="kd-rad"><span><b>'+kostKr(M.hit)+' kr</b> hittills</span><span>för få dygn för en prognos</span></div>');
  var pct=M.tot>0?Math.min(100,Math.round(M.hit/M.tot*100)):0;
  return rub+popKort('<div class="km-topp"><b>ca '+kostCa(M.tot)+' <small>kr</small></b><span>'+pct+' % av prognosen hittills</span></div>'
    +'<div class="zk-mat km-mat"><i style="width:'+pct+'%"></i></div>'
    +'<div class="kd-rad"><span><b>'+kostKr(M.hit)+' kr</b> hittills</span><span><b>ca '+kostCa(Math.max(0,M.tot-M.hit))+' kr</b> kvar'
      +(M.kvarD?' · '+M.kvarD+(M.kvarD===1?' dag':' dagar'):' idag')+'</span></div>'
    +(M.saknas?'<div class="dbar-cap">'+M.saknas+' dygn saknas hos Tibber och räknas som snittet</div>':''));}
/* ===== v1020: PROGNOS MOT UTFALL, per dag, vecka och månad =====
   PROGNOSLOGGEN (kostprog_v1) har en rad per dygn, sparad dygnet INNAN det
   börjar: [väntad kostnad, snittet av de sju senaste dygnen, tid, typ]. Typ 2 =
   batteriplanen och timpriserna, 1 = timpriserna, 0 = bara snittet. Veckans och
   månadens prognos är den som gällde när perioden började: första dygnets
   prognos plus kostRest för resten. v1021: en period som PÅGÅR visar i stället
   prognosen som den står nu, samma siffra som i kostnadspopupen. Loggen ligger i Homey-appens backup under
   egen nyckel och slås ihop dygn för dygn, så alla skärmar fyller på samma.
   Dygn före loggen får prognosen räknad i efterhand: snittet av de sju dygnen
   före, samma regel som dashboarden använder när priserna inte är kända. */
function kostProgGet(){try{var o=JSON.parse(localStorage.getItem(KOSTPROG_KEY)||'null');return (o&&o.d)?o:{d:{}};}catch(e){return {d:{}};}}
function kostProgIhop(a,b){
  var d=Object.assign({},a&&a.d),y=(b&&b.d)||{};
  Object.keys(y).forEach(function(k){if(!Array.isArray(y[k]))return;if(!d[k]||(y[k][2]||0)>(d[k][2]||0))d[k]=y[k];});
  var ks=Object.keys(d).sort();while(ks.length>KOSTPROG_DYGN)delete d[ks.shift()];
  return {d:d};}
/* Läser Homeys logg och slår ihop. Kastar om Homey inte svarar, så att en
   tappad läsning aldrig leder till att loggen skrivs över. */
async function kostProgHamta(){
  var o=kostProgIhop(kostProgGet(),fjJson(await appGet('/backup?key='+KOSTPROG_KEY)));
  try{localStorage.setItem(KOSTPROG_KEY,JSON.stringify(o));}catch(e){}
  return o;}
/* Ska morgondagens prognos sparas (igen)? Första gången, när priserna kommit
   och en sista gång efter kl 21. */
function kostProgBehov(rad,typ){
  if(!rad)return true;
  if(typ>rad[3])return true;
  var kl21=kostMidnatt(0)+21*3600000;
  return typ>=rad[3]&&Date.now()>=kl21&&rad[2]<kl21;}
async function kostProgTick(){
  if(FJ_RAM||isDemo()||SOURCE==='demo-data'||_timeActive||!appKan()||_kostProgPagar)return;
  if(Date.now()-_kostProgAt<10*60000)return;
  _kostProgAt=Date.now();
  var s=kostSnitt();if(s==null)return;
  var mal=dagNyckelPlus(1),v=kostVantad(kostMidnatt(1),kostMidnatt(2)),typ=0;
  if(v!=null){var P=null;try{P=battPlanData();}catch(e){}
    typ=(P&&P.h&&P.h.some(function(x){return x[0]===kostMidnatt(2)-3600000;}))?2:1;}
  if(!kostProgBehov(kostProgGet().d[mal],typ))return;
  _kostProgPagar=true;
  try{
    var o=await kostProgHamta();
    if(kostProgBehov(o.d[mal],typ)){
      o.d[mal]=[Math.round((v!=null?v:s)*10)/10,Math.round(s*10)/10,Date.now(),typ];
      await fjLagg(KOSTPROG_KEY,o);
      try{localStorage.setItem(KOSTPROG_KEY,JSON.stringify(o));}catch(e){}
    }
  }catch(e){}
  finally{_kostProgPagar=false;}}
/* Alla kända dygn före idag: {dygn: kr}. Tibber går före, som i monSrcDag. */
function kostKarta(){
  var ut={},idag=dayKey();
  if(SOURCE==='demo-data'){for(var i=1;i<=150;i++){var dk=dagNyckelPlus(-i);ut[dk]=kostDag(dk);}return ut;}
  var o=monGet(),t=(o.tib&&o.tib.d)||{};
  [o.bf,o.d].forEach(function(src){Object.keys(src||{}).forEach(function(k){if(k<idag&&src[k]&&isFinite(src[k].k))ut[k]=Number(src[k].k);});});
  [t,_tibMinne&&_tibMinne.d,_tibAlla].forEach(function(src){Object.keys(src||{}).forEach(function(k){if(k<idag&&src[k])ut[k]=Number(src[k][0])||0;});});
  return ut;}
/* Prognosen som gällde när dygnet började: {p, s, efter}, eller null. */
function kostProgFor(dk,karta,logg){
  var r=logg.d[dk];if(r)return {p:r[0],s:r[1],efter:false};
  var s=0,n=0;for(var i=1;i<=7;i++){var v=karta[kostPlus(dk,-i)];if(v!=null){s+=v;n++;}}
  return n>=5?{p:s/n,s:s/n,efter:true}:null;}
/* Raderna för vyn, äldst först: {fran, till, prog, blev, tot (pågår)}. */
function kostHistRader(per){
  var karta=kostKarta(),logg=kostProgGet(),idag=dayKey(),ks=Object.keys(karta).sort(),ut=[];
  var fran=ks.length?ks[0]:idag,start;
  if(per==='vecka'){var wd=(new Date(fran+'T12:00:00').getDay()+6)%7;start=wd?kostPlus(fran,7-wd):fran;}
  else if(per==='manad')start=fran.slice(8)==='01'?fran:kostPlus(kostManSlut(fran.slice(0,7)),1);
  else start=fran;
  for(var a=start;a<=idag;){
    var b=per==='vecka'?kostPlus(a,6):per==='manad'?kostManSlut(a.slice(0,7)):a;
    var n=0,summa=0,saknas=0,f=kostProgFor(a,karta,logg);
    for(var dk=a;dk<=b;dk=kostPlus(dk,1)){n++;if(dk<idag){if(karta[dk]==null)saknas++;else summa+=karta[dk];}}
    var mk=per==='manad'?a.slice(0,7):null;
    var rad={fran:a,till:b,prog:f?(f.efter?kostRest(n,f.s,mk):f.p+kostRest(n-1,f.s,mk)):null,blev:saknas?null:summa,tot:null,pagar:b>=idag};
    if(rad.pagar){var N=kostPeriodNu(a,b);rad.blev=N.hit;rad.tot=N.tot;rad.prog=N.tot;}
    ut.push(rad);a=kostPlus(b,1);
  }
  /* Äldre månader finns bara som Tibbers månadssumma – utfall utan prognos. */
  if(per==='manad'&&SOURCE!=='demo-data'){
    var m=(monGet().tib||_tibMinne||{}).m||{},forsta=ut.length?ut[0].fran.slice(0,7):idag.slice(0,7);
    ut=Object.keys(m).filter(function(k){return k<forsta&&m[k];}).sort().map(function(k){
      return {fran:k+'-01',till:kostManSlut(k),prog:null,blev:Number(m[k][0])||0,tot:null,pagar:false};}).concat(ut);
  }
  return ut;}
function kostVecka(dk){   /* ISO-vecka */
  var d=new Date(dk+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+3-(d.getUTCDay()+6)%7);
  var j=new Date(Date.UTC(d.getUTCFullYear(),0,4,12));
  return 1+Math.round(((d-j)/86400000-3+(j.getUTCDay()+6)%7)/7);}
function kostHistNamn(per,r,kort){
  var d=new Date(r.fran+'T12:00:00'),dn=['sö','må','ti','on','to','fr','lö'];
  if(per==='vecka')return kort?String(kostVecka(r.fran)):'Vecka '+kostVecka(r.fran);
  if(per==='manad')return kort?MABBR[d.getMonth()]:INS_MON[d.getMonth()].replace(/^./,function(c){return c.toUpperCase();})+' '+d.getFullYear();
  return kort?String(d.getDate()):dn[d.getDay()].replace(/^./,function(c){return c.toUpperCase();})+' '+d.getDate()+' '+MABBR[d.getMonth()];}
/* Avvikelsen i kronor och procent av prognosen. */
function kostHistDiff(r){
  if(r.prog==null||r.blev==null||r.pagar)return null;
  var d=r.blev-r.prog;return {kr:d,pct:r.prog>0?Math.round(d/r.prog*100):null};}
function kostTecken(v){var a=Math.round(v);return (a>0?'+':a<0?'−':'±')+kostKr(Math.abs(a));}
function kostHistOppna(){_khPer='manad';_khSida=0;_khVald=null;openDetail('kosthist');}
function kostHistRita(){var b=$('dlg-body');if(b&&_dlgWhich==='kosthist')b.innerHTML=kostHistHTML();}
function kostHistPer(p){_khPer=p;_khSida=0;_khVald=null;kostHistRita();}
function kostHistBladdra(n){_khSida=Math.max(0,_khSida+n);_khVald=null;kostHistRita();}
function kostHistValj(k){_khVald=k;kostHistRita();}
/* v1035: utfallet fyller prognosens stapel nerifrån, lika brett. Blev det dyrare
   än prognosen är den delen röd ovanför. h räknar om kronor till procent av höjden. */
function kostHistStapel(r,h){
  var p=Math.max(0,r.prog||0),b=Math.max(0,r.blev||0),del=function(k,v){return v>0?'<i class="'+k+'" style="flex:'+h(v)+' 1 0"></i>':'';};
  if(!(p||b))return '';
  return '<span class="kh-st" style="height:'+h(Math.max(p,b))+'%">'
    +(r.prog==null?del('kh-blev',b):del('kh-blev',Math.min(p,b))+del('kh-prog',p-b)+del('kh-over',b-p))+'</span>';}
function kostHistHTML(){
  var per=_khPer,alla=kostHistRader(per),antal=per==='dag'?14:12;
  var maxSida=Math.max(0,Math.ceil(alla.length/antal)-1);_khSida=Math.min(_khSida,maxSida);
  var slut=alla.length-_khSida*antal,vis=alla.slice(Math.max(0,slut-antal),slut);
  var ord={dag:'dag',vecka:'vecka',manad:'månad'}[per],klara=vis.filter(function(r){return kostHistDiff(r);});
  var sp=0,sb=0,sf=0;klara.forEach(function(r){sp+=r.prog;sb+=r.blev;sf+=Math.abs(r.blev-r.prog);});
  var fel=sb>0?Math.round(sf/sb*100):null;
  var body=popStil('warm')+tillbakaHTML('cost','Kostnad & pris')
    +popHero({tal:fel,enhet:'%',lab:'fel i snitt per '+ord,sub:klara.length?klara.length+' avslutade '+{dag:'dagar',vecka:'veckor',manad:'månader'}[per]+' i grafen':'Ingen avslutad period att jämföra',
      falt:klara.length?[['Prognos',kostKr(sp)+' kr','blue'],['Blev',kostKr(sb)+' kr','warm'],['Skillnad',kostTecken(sb-sp)+' kr',sb>sp?'hot':'ok']]:[]})
    +'<div class="seg-row" style="margin:12px 0 10px">'+[['dag','Dag'],['vecka','Vecka'],['manad','Månad']].map(function(x){
      return '<button class="seg-btn'+(per===x[0]?' on':'')+'" onclick="kostHistPer(\''+x[0]+'\')">'+x[1]+'</button>';}).join('')+'</div>';
  if(!vis.length)return body+popKort('<div class="viz-empty">Inga dygn från Tibber än</div>');
  var vald=vis.filter(function(r){return r.fran===_khVald;})[0]||vis[vis.length-1];
  var mx=Math.max.apply(null,vis.map(function(r){return Math.max(r.prog||0,r.blev||0,r.tot||0);}).concat([1]));
  var h=function(v){return Math.max(0,Math.min(100,v/mx*100)).toFixed(1);};
  var forsta=vis[0],sista=vis[vis.length-1],ar=function(r){return per==='manad'||per==='dag'?kostHistNamn(per,r):kostHistNamn(per,r)+' '+kostPlus(r.fran,3).slice(0,4);};
  var graf='<div class="kh-nav"><button type="button" class="graf-pil" aria-label="Äldre"'+(_khSida>=maxSida?' disabled':'')+' onclick="kostHistBladdra(1)">'+icon('caret-left')+'</button>'
      +'<span>'+ar(forsta)+' – '+ar(sista)+'</span>'
      +'<button type="button" class="graf-pil" aria-label="Nyare"'+(_khSida<=0?' disabled':'')+' onclick="kostHistBladdra(-1)">'+icon('caret-right')+'</button></div>'
    +'<div class="kh-graf"><span class="kh-max">'+kostKr(mx)+' kr</span>'+vis.map(function(r){
      return '<button type="button" class="kh-kol'+(r===vald?' vald':'')+'" aria-label="'+esc(kostHistNamn(per,r))+'" onclick="kostHistValj(\''+r.fran+'\')"><span class="kh-yta">'
        +kostHistStapel(r,h)
        +'</span><small>'+kostHistNamn(per,r,true)+'</small></button>';}).join('')+'</div>'
    +'<div class="kh-forkl"><span><i class="kh-f-blev"></i>Blev</span>'
      +(vis.some(function(r){return r.prog!=null;})?'<span><i class="kh-f-prog"></i>Prognos</span>':'')
      +(vis.some(function(r){return r.prog!=null&&r.blev>r.prog;})?'<span><i class="kh-f-over"></i>Över prognosen</span>':'')+'</div>';
  var D=kostHistDiff(vald),dt='';
  if(vald.pagar)dt='Prognos <b>ca '+(vald.tot!=null?kostCa(vald.tot):'–')+' kr</b>, <b>'+kostKr(vald.blev)+' kr</b> hittills'
    +(vald.tot>0?' ('+Math.min(100,Math.round(vald.blev/vald.tot*100))+' %)':'');
  else if(D)dt='Prognos <b>'+kostKr(vald.prog)+' kr</b>, blev <b>'+kostKr(vald.blev)+' kr</b>. Det är '+(Math.round(D.kr)===0?'precis som prognosen'
      :kostKr(Math.abs(D.kr))+' kr '+(D.kr>0?'mer':'mindre')+(D.pct!=null&&Math.abs(D.pct)<=999?' ('+Math.abs(D.pct)+' %)':''));
  else dt=vald.blev!=null?'Blev <b>'+kostKr(vald.blev)+' kr</b>. Ingen prognos finns':'Dygn saknas hos Tibber';
  graf+='<div class="kh-vald"><b>'+esc(kostHistNamn(per,vald))+'</b><span>'+dt+'.</span></div>';
  var info='<b>Perioden som pågår</b> visar prognosen som den står just nu, samma som i Kostnad & pris. '
    +'<b>Avslutade perioder</b> visar prognosen som gällde när perioden började. Från och med 27 december 2026 sparas den dagen innan. '
    +'Längre bak finns ingen sparad prognos, där är den uträknad: dagar och veckor ur snittet av de sju dygnen före, '
    +'månader ur det snittet vägt med samma månad förra året. Beloppen är Tibbers, utan elnätsavgift.';
  var tab='<div class="dsec">Alla i grafen '+infoBlock('kosthist',info)+'</div>'
    +popKort('<table class="kh-tab"><thead><tr><th>'+{dag:'Dag',vecka:'Vecka',manad:'Månad'}[per]+'</th><th>Prognos</th><th>Blev</th><th>Skillnad</th></tr></thead><tbody>'
      +vis.slice().reverse().map(function(r){var d=kostHistDiff(r);
        return '<tr'+(r===vald?' class="vald"':'')+' onclick="kostHistValj(\''+r.fran+'\')"><td>'+esc(kostHistNamn(per,r))+'</td><td>'+(r.prog==null?'–':r.pagar?'ca '+kostCa(r.prog):kostKr(r.prog))+'</td><td>'
          +(r.blev==null?'–':kostKr(r.blev))+'</td><td>'+(r.pagar?'pågår':d?kostTecken(d.kr):'–')+'</td></tr>';}).join('')+'</tbody></table>');
  return body+popKort(graf)+tab;}
function dlgAga(){try{if(_dlgObs)_dlgObs.takeRecords();}catch(e){}}
function openDetail(which){var r=openDetailKarna(which);dlgAga();return r;}
function openDetailKarna(which){
  _grafOmRita=null;
  if(_suppressClick){_suppressClick=false;_tapCfg=null;return;}
  /* v877: förra popupens omritare nollas. AC-kortet i Breveden öppnar
     fjärrkontrollen i samma ruta – rummets omritare låg kvar och ritade rummet
     över fjärrkontrollen vid nästa hämtning, så den såg ut att stängas själv. */
  _popupRebuild=null;
  zkPopAv();   /* v959: rumspopupens utseende följer inte med till nästa popup */
  let _dlgWide=false;
  /* v980: popupens huvudvärde (popStil+popHero) står i topp, så att brickans
     graf hamnar under det i stället för överst i rutan. */
  let topp='';
  _dlgWhich=which;
  const tcfg=_tapCfg;_tapCfg=null;
  {const _d=$('dlg');if(_d&&_d.classList)_d.classList.remove('nohead');}
  const icn={kallare:'stairs',hall:'door',kosthist:'chart-line',sun:'sun',grid:'lightning',fas:'lightning',batt:'battery-high',self:'leaf',cost:'coins',pool:'swimming-pool',cars:'car-profile',tv:'television',air:'wind',sold:'lightning',boughtyear:'plug',weather:'cloud-sun',humidity:'drop-half-bottom',rain:'cloud-rain',pressure:'gauge',wind:'wind',forecast:'cloud-sun',dish:'fork-knife',hem:'lightbulb',musik:'music-notes',battladd:'battery-charging',billadd:'battery-charging',battspara:'lock-simple',el:'lightning',seatemp:'waves',indoor:'house',uterum:'uterum',snickarboa:'hammer',poolrum:'swimming-pool',vardagsrum:'couch',temps:'house',breveden:'stuga',ac:'snowflake',kok:'fork-knife',bvp:'thermometer-hot'}[which]||'gauge';let title='',body='';
  if(which==='sun'){title='Solpaneler';const perf=solPerfPct(),theo=solTheoW();
    /* GÅRDAGENS FAKTISKA LIGGER I SJUDYGNSSERIEN, och den hämtades bara när
       historikrutan öppnades. Öppnade man Solpaneler → Igår direkt var
       HIST7['solar'] tom och kurvan uteblev — dagens fungerade, för den läser
       HIST['solar'] som alltid finns. Hämtningen har egen cache på tio
       minuter, så det här kostar inget när den redan är gjord. */
    hist7Hamta(false);
    /* PROGNOSEN ÖVERST. Det är den man öppnar rutan för — hur dagen ser ut
       framåt. Mätarställningarna är uppslagsverk och hör hemma under. */
    /* v963: produktionen nu stort överst, dag/månad/år i raden under. Den
       nya produktionsgrafen har periodväljare; prognosen har sitt dygnsval. */
    var solTE=popTalEnhet(W(cap(DEV.solar,'measure_power')||0));
    body=popStil('gold')+popHero({tal:solTE[0],enhet:solTE[1],lab:'Produktion nu',
        sub:(perf!=null?'Prestanda '+perf+' % av möjligt':'')+(theo>=400?(perf!=null?' · ':'')+'möjligt ~'+W(theo):''),
        falt:[['Idag',num(cap(DEV.solar,'meter_power.day'),1)+' kWh','gold'],['Månad',num(cap(DEV.solar,'meter_power.month'),0)+' kWh','gold'],['I år',num(cap(DEV.solar,'meter_power.year'),0)+' kWh','gold']]})
      +'<div id="prog-sec">'+progAvsnitt()+'</div>'
      +dSec('Senaste dagarna')+popKort(dayBarsHTML('sol','kWh sol','sun'));
    /* v964: ett val i periodväljaren (grafSattTim) byter grafen till produktion för perioden. */
    _solPeriod=false;
    _grafOmRita=function(){var g=$('prog-sec');if(g)g.innerHTML=progAvsnitt();};
    /* RITA OM DELEN, inte hela rutan. Förut anropades openDetail('sun') härifrån,
       som körde samma rad igen — och eftersom progHamta() svarar direkt ur cachen
       löstes löftet omedelbart varje gång. Resultatet var en oändlig loop som
       låste hela sidan; man kunde inte ens stänga popupen. */
    if(!_prog)progHamta().then(function(){progUppdatera();});
  }else if(which==='grid'){const pw=cap(DEV.pulse,'measure_power'),exp=pw!=null&&pw<0;title='Elnät · Pulse';
    /* Tidsseriegraf: registrera byggare + omritning så tidsval och helskärm
       kan rita om just den här vyn. */
    _grafByggare['grid']={titel:'Elnät · Pulse',full:function(cid){return gridPowerSVG(histV('grid',cid||'grid'),cid||'grid');}};
    _grafOmRita=function(){var b=$('dlg-body');if(b)b.innerHTML=byggGrid();};
    body=byggGrid();
  }else if(which==='fas'){title='Ström per fas';   /* v948: egen popup, bakåt till Elnät */
    _grafByggare['fas']={titel:'Ström per fas',full:function(cid){return fasGrafHTML(cid||'fas');}};   /* v929 */
    _grafOmRita=function(){var b=$('dlg-body');if(b)b.innerHTML=fasPopHTML();};
    body=fasPopHTML();   /* v847: raderna som stod här (ett fristående uttryck som räknades och kastades) finns redan i byggGrid */
  }else if(which==='batt'){title='Husbatteri';
    _grafByggare['g2-batt']={titel:'Husbatteri',full:function(cid){return battGrafHTML(cid||'g2-batt');}};
    _grafOmRita=function(){var b=$('dlg-body');if(b)b.innerHTML=byggBatt();};
    body=byggBatt();
  }else if(which==='self'){const sW=cap(DEV.solar,'measure_power')||0,hW=houseNowW(),pw=cap(DEV.pulse,'measure_power'),bw=cap(DEV.battery,'measure_power')||0,bsx=cap(DEV.battery,'battery_charging_state');
    const gi=(pw!=null&&pw>0)?pw:0,bi=(bsx==='discharging')?Math.abs(bw):0,si=Math.max(0,(hW||0)-gi-bi);title='Självförsörjning';
    /* v980: nya stilen – andelen egen el stort, varifrån elen kommer i fälten. */
    const eg=hW?Math.round((si+bi)/hW*100):(pw!=null&&pw<0?100:0);
    topp=popStil('ok')+popHero({tal:eg,enhet:'%',lab:'Egen el just nu',sub:hW==null?'':'Huset drar '+W(hW),mat:eg,
      falt:[['Sol',W(si),'gold',si>0],['Batteri',W(bi),'ok',bi>0],['Nätet',W(gi),'blue',gi>0]]});
    body=pw!=null&&pw<0?dRow('Säljer till nätet',W(Math.abs(pw))):'';
  }else if(which==='kopt'){
    var per=(CFG.ks&&CFG.ks.per)||'month';
    var perTxt={day:'idag',week:'denna vecka',month:'denna månad',year:'i år'}[per]||'';
    var perLbl={day:'Idag',week:'Vecka',month:'Månad',year:'År'}[per]||'';
    title='Köpt / sålt';
    var r=monPer(per);
    var rk=Math.round(r.k||0), rs=Math.round(r.s||0), net=rk-rs;
    var kInt=function(v){return String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g,'\u00a0');};
    var pers=[['day','Idag'],['week','Vecka'],['month','Månad'],['year','År']];
    var seg='<div class="seg-row" style="margin-bottom:12px">';
    for(var pi=0;pi<pers.length;pi++)seg+='<button class="seg-btn'+(per===pers[pi][0]?' on':'')+'" onclick="ksSetPerDetail(\''+pers[pi][0]+'\')">'+pers[pi][1]+'</button>';
    seg+='</div>';
    /* v980: nya stilen – nettot stort, köpt och sålt i fälten. */
    topp=popStil('warm')+popHero({tal:r.st?(net>0?'−':net<0?'+':'')+kInt(Math.abs(net)):null,enhet:'kr',
      lab:'Netto '+perTxt,sub:r.st?(net>0?'Mer köpt än sålt':net<0?'Mer sålt än köpt':'Jämnt'):'Ingen logg ännu',
      falt:[['Köpt',r.st?kInt(rk)+' kr':'–','hot'],['Sålt',r.st?kInt(rs)+' kr':'–','ok']]});
    body=seg
      +dRow('Köpt energi',r.ki?kInt(Math.round(r.ki))+' kWh':'–')
      +dRow('Såld energi',r.so?kInt(Math.round(r.so))+' kWh':'–');
    var note='Köpt är Tibbers egen siffra. Sålt är en uppskattning från hur många kWh elmätaren rapporterat ut på nätet.';
    body+='<div class="det-note">'+note+'</div>';
  }else if(which==='temps'){title='Temperaturer';
    _grafByggare['temps']={titel:'Temperaturer',full:function(cid){return multiTempSVG(cid||'temps');}};
    _grafOmRita=function(){var b=$('dlg-body');if(b)b.innerHTML=byggTemps();};
    body=byggTemps();
  }else if(which==='el'){title='El';   /* v924: allt om el på ett ställe (js/el.js) */
    _popupRebuild=elPopHTML;
    if(!_prisJ){_prisAt=0;try{prisVarHamta();}catch(e){}}
    try{regelHamta(false);}catch(e){}
    body=elPopHTML();
  }else if(which==='battspara'){title='Spara husbatteriet';_spArm={k:'',t:0};   /* v920 */
    _popupRebuild=sparaPopHTML;
    if(!_prisJ){_prisAt=0;try{prisVarHamta();}catch(e){}}
    body=sparaPopHTML();
  }else if(which==='battladd'){title='Ladda husbatteriet';_blMal='batt';_blAvArm=0;_blPrisArm=0;_blNuArm=0;
    try{var _bk=blBokadMs();if(_bk)_blStart=_bk;}catch(e){}   /* v997: markören på bokningen */
    /* Rutan ritas om när priserna landar, så prisvalen dyker upp av sig själva. */
    _popupRebuild=battLaddHTML;
    if(!_prisJ){_prisAt=0;try{prisVarHamta();}catch(e){}}
    body=battLaddHTML();
  }else if(which==='bvp'){title='Bergvärmepump';   /* v967: js/enheter.js */
    _popupRebuild=bvpPopHTML;
    _grafByggare['bvp']={titel:'Bergvärmepump',full:function(cid){return bvpGraf(cid||'bvp');}};
    _grafOmRita=function(){var b=$('dlg-body');if(b)b.innerHTML=bvpPopHTML();};
    try{bvpDygnHamta(false);}catch(e){}
    body=bvpPopHTML();
  }else if(which==='ac'){title=(acCfg().namn||'')+' · AC';
    /* v876: fjärrkontrollen för en AC (openAc sätter _acId). Breveden-popupen är
       numera rummets popup med AC:n som ett av korten. */
    body=brvPopHTML();
  }else if(which==='kosthist'){title='Prognos mot utfall';   /* v1020 */
    _popupRebuild=kostHistHTML;
    if(!isDemo()&&appKan())kostProgHamta().then(kostHistRita,function(){});
    body=kostHistHTML();
  }else if(which==='cost'){title='Kostnad & pris';
    _popupRebuild=buildCostPopup;
    try{regelHamta(false);}catch(e){}   /* v898: batteriplanen hämtas när rutan öppnas */
    /* Saknas Tibber-serien: hämta nu, förbi 15-minuterscachen. Rutan ritas
       om av _popupRebuild när svaret kommer. */
    if(!_prisJ){_prisAt=0;try{prisVarHamta();}catch(e){}}
    body=buildCostPopup();
  }else if(which==='pool'){title='Pool';const rt=poolRate(),ph=cap(DEV.poolheat,'onoff'),pv=cap(DEV.pooltemp,'measure_temperature');
    _grafByggare['pool']={titel:'Pooltemperatur',full:function(cid){return histSVG(poolHistKey(),{unit:'°C',icon:'swimming-pool'},cid||'pool');}};
    /* Raderna räknas inline nedan med lokala variabler, så omritningen byter
       bara grafdelen (#pool-graf) och lämnar raderna som de är. */
    _grafOmRita=function(){var g=$('pool-graf');if(g)g.innerHTML=byggPool();};
    let prog='';if(rt!=null&&rt>=0.05&&pv!=null){const nextDeg=Math.floor(pv)+1,hrs=(nextDeg-pv)/rt;if(hrs>0&&hrs<24)prog='når '+nextDeg+'° ca '+hhmm(new Date(Date.now()+hrs*3600000));}
    /* Dygnets förändring. Mätserien börjar vid midnatt om sidan varit igång, annars
       vid första mätvärdet efter att den öppnades – klockslaget skrivs ut så det syns
       vilken period siffran faktiskt gäller. */
    /* Appen räknar poolens dygn ur hela Insights-serien, oavsett om sidan varit
       öppen. Egen historik används när appen inte svarar. */
    let idag=poolDygnRader();
    /* v980: nya stilen, som Poolrummets popup – vattnet stort med börvärde och
       trend, poolvärmen och poolrummet i fälten. */
    const psub=[],pon=(ph==='on'||ph===true),prT=cap('261bb3cf-1d26-4aba-8f36-f5858b40cc20','measure_temperature'),prH=cap('261bb3cf-1d26-4aba-8f36-f5858b40cc20','measure_humidity');
    const pbv=poolBorObj()?poolBorVarde():null;
    if(pbv!=null)psub.push('Börvärde '+poolBorText(pbv)+' °');
    if(rt!=null&&Math.abs(rt)>=0.05)psub.push('<span class="zk-trend '+(rt>=0?'upp':'ner')+'">'+(rt>=0?'▲ +':'▼ −')+num(Math.abs(rt),1)+' °/h</span>');
    if(prog)psub.push(prog);
    topp=popStil('cyan')+popHero({tal:pv==null?null:num(pv,1),enhet:'°',lab:'Poolvattnet',sub:psub.join(' · '),
      falt:[['Poolvärme',pon?'på':'av','warm',pon],['Poolrum',prT==null?null:num(prT,1)+'°','ok'],['Luftfukt',prH==null?null:num(prH,0)+' %','blue']]});
    body='<div id="pool-graf">'+byggPool()+'</div>'
      +(idag?dSec('Idag')+idag:'')
      /* Poolvärmens knapp i poolens popup när knappavsnittet är gömt (v690:
         den riktiga knappen ur knappavsnittet). */
      +((CFG&&CFG.paNu)?popKnappar('pool'):'');
  }else if(which==='tv'){title='TV';
    /* v713: samma innehåll som den gamla TV-rutans fjärrkontroll. */
    /* v980: nya ramen (fjärrkontrollen har inget huvudvärde). */
    _popupRebuild=function(){return popStil('violet')+gtvHTML();};
    if(gtvFinns()){const _d=$('dlg');if(_d&&_d.classList)_d.classList.add('nohead');}   /* v1048: appen är rubriken */
    body=_popupRebuild();
  }else if(which==='hem'){title='Belysning';
    /* v972: belysningsrutan öppnar den här: Tänd/Släck allt, lamporna rum för
       rum och knapparna som hör till Hem (Auto). Ritas om med rummen
       (rumPopupUppdatera ser _zk). */
    _popupRebuild=hemPopup;hemPopup._zk=true;_zkVald=null;_zkMeny=null;
    _grafOmRita=function(){var b=$('dlg-body');if(b)b.innerHTML=hemPopup();};
    body=hemPopup();
  }else if(which==='musik'){title='Musik';
    /* v972: förstärkaren och skivspelaren (js/enheter.js). */
    _popupRebuild=musikPopHTML;musikPopHTML._zk=true;_musikFel=null;
    body=musikPopHTML();
  }else if(which==='dish'){title='Diskmaskin';const lg=diskLage(),kor=(lg==='kor'),pr=parsePct(cap(DEV.dish,'bshc_string.progress')),rem=parseRemain(cap(DEV.dish,'bshc_string.remaining_time'));
    /* v980: nya stilen – läget stort, förloppet som stapel, tid kvar i fälten. */
    const kvar=(kor&&rem!=null&&rem>0)?'~'+(rem>=60?Math.floor(rem/60)+' h '+(rem%60)+' min':rem+' min'):null;
    topp=popStil('blue')+popHero({tal:kor?(pr!=null?pr:'Diskar'):(lg==='redo'?'Redo':'Av'),enhet:kor&&pr!=null?'%':'',
      lab:kor?'Diskar':(lg==='redo'?'Går inte just nu':'Avstängd'),sub:kvar?'Klar ca '+finishTime(rem):'',mat:kor?pr:null,
      falt:kor?[['Tid kvar',kvar,'blue'],['Klar ca',kvar?finishTime(rem):null,'ok']]:[]});
    body=((CFG&&CFG.paNu)?popKnappar('dish'):'');
  }else if(which==='cars'){title='Bilar';
    /* Egen byggare, så växlarna kan rita om rutan utan att bygga om allt. */
    _popupRebuild=bilarPopHTML;
    _grafByggare['laddbox']={titel:'Laddboxens effekt',full:function(cid){return laddboxGraf(cid||'laddbox');}};   /* v1014 */
    _grafOmRita=function(){var b=$('dlg-body');if(b)b.innerHTML=bilarPopHTML();};
    _bilStromUtk=null;try{regelHamta(false);}catch(e){}
    body=bilarPopHTML();
  }else if(which==='billadd'){title='Ladda bilen';_blMal='bil';_blAvArm=0;_blPrisArm=0;_blNuArm=0;
    try{var _bk2=blBokadMs();if(_bk2)_blStart=_bk2;}catch(e){}   /* v997: markören på bokningen */
    /* v719: bilens laddruta. Ritas om när priserna landar, som husbatteriets. */
    _popupRebuild=bilLaddPopHTML;_bilStromUtk=null;
    if(!_prisJ){_prisAt=0;try{prisVarHamta();}catch(e){}}
    try{regelHamta(false);}catch(e){}
    body=bilLaddPopHTML();
  }else if(which==='air'){title='Luft i köket';
    body=dRow('CO₂',num(cap(DEV.vader,'measure_co2'),0)+' ppm')+dRow('Temperatur',num(cap(DEV.vader,'measure_temperature'),1)+' °C')+dRow('Luftfukt',num(cap(DEV.vader,'measure_humidity'),0)+' %')+dRow('Ljudnivå',num(cap(DEV.vader,'measure_noise'),0)+' dB');
  }else if(which==='sold'){title='Elnät · totalt';
    /* v980: nya stilen – mätarens netto stort. */
    const mi=cap(DEV.pulse,'meter_power.imported'),me=cap(DEV.pulse,'meter_power.exported');
    topp=popStil('blue')+popHero({tal:(mi==null&&me==null)?null:num(((mi||0)-(me||0))/1000,1),enhet:'MWh',lab:'Netto köpt',sub:'Elmätaren sedan start',
      falt:[['Köpt totalt',mi==null?'–':num(mi,0)+' kWh','hot'],['Sålt totalt',me==null?'–':num(me,0)+' kWh','ok']]});
  }else if(which==='boughtyear'){const dlgw=$('dlg');if(dlgw&&dlgw.classList)dlgw.classList.add('wide');
    setT('dlg-title','Förbrukning & historik');setIcon('dlg-ic','plug');
    const bdb=$('dlg-body');if(bdb)bdb.innerHTML=popStil('warm')+buildBoughtYear();   /* v980: nya ramen */
    const bkb=$('dlg-back');if(bkb&&bkb.classList)bkb.classList.add('open');dlgTop();return;
  }else if(which==='weather'){title='Väder · Onsala';
    /* v766: läget nu som rutor och SMHI:s prognos – se vpHTML. Har prognosen
       inte kommit än hämtas den, och prognosdelen ritas om när den landat. */
    body=vpHTML();
    if(!FORECAST)fetchSmhiForecast().then(function(){var e=$('vp-prog');
      if(e&&_dlgWhich==='weather'){e.innerHTML=vpPrognosHTML();}});
  }else if(which==='humidity'){title='Luftfuktighet';
    /* v980: nya stilen – utomhus stort, inne och poolrummet i fälten. */
    const hu=cap(DEV.outdoor,'measure_humidity'),hk=cap(DEV.vader,'measure_humidity'),hp=cap('261bb3cf-1d26-4aba-8f36-f5858b40cc20','measure_humidity');
    topp=popStil('blue')+popHero({tal:hu==null?null:num(hu,0),enhet:'%',lab:'Utomhus',sub:hu==null?'':(hu<35?'Torr luft':hu<75?'Normalt':hu<90?'Fuktig luft':'Mycket fuktigt'),mat:hu,
      falt:[['Inne · kök',hk==null?null:num(hk,0)+' %','ok'],['Poolrum',hp==null?null:num(hp,0)+' %','cyan']]});
  }else if(which==='rain'){title='Regn';
    /* v980: nya stilen – dygnets regn stort. */
    const r24=cap(DEV.rain,'measure_rain.24h'),r1=cap(DEV.rain,'measure_rain.1h'),rn=cap(DEV.rain,'measure_rain'),ras=cap(DEV.smhi,'measure_thunder_probability_cp');
    topp=popStil('blue')+popHero({tal:r24==null?null:num(r24,1),enhet:'mm',lab:'Senaste dygnet',sub:rn!=null&&rn>0?'Regnar nu, '+num(rn,1)+' mm/h':'Regnar inte just nu',
      falt:[['Senaste timmen',r1==null?null:num(r1,1)+' mm','blue',r1>0],['Åska',ras==null?null:Math.round(ras)+' %','gold']]});
    body=dRow('SMHI-läge',esc(cap(DEV.smhi,'measure_precipitation_situation_cp')||'–'));
  }else if(which==='pressure'){const pr=cap(DEV.vader,'measure_pressure')||cap(DEV.smhi,'measure_air_pressure_cp'),tr=pressureTrend(pr);title='Lufttryck';
    /* v980: nya stilen – trycket stort, trenden bredvid. */
    topp=popStil('violet')+popHero({tal:pr==null?null:num(pr,0),enhet:'hPa',lab:tr>0?'Stigande ↑':tr<0?'Sjunkande ↓':'Stabilt →',
      sub:'Tyder ofta på '+(tr>0?'uppklarnande väder':tr<0?'sämre väder på väg':'oförändrat väder'),
      falt:[['Trend 3 h',tr>0?'stiger':tr<0?'sjunker':'stabilt','violet'],['Läge',pr==null?null:(pr<1000?'lågtryck':pr>1022?'högtryck':'normalt'),'blue']]});
  }else if(which==='wind'){const wdir=windDeg();title='Vind';
    /* Raden "Enhetens text" visade vindmätarens egen textcapability när den sa
   något annat än den uppmätta vinkeln. Den lades till i v291 för att spåra
   den fastnade VSV-texten. Vanligtvis är skillnaden bara att texten släpar
   efter någon minut, så raden är borttagen. Vinkeln styr fortfarande. */
    /* Grafen längst upp i rutan, före sifferraderna. Samma mönster som
       elrutorna: rubrik, graf, tidsval, helskärm. */
    _grafByggare['wind']={titel:'Vind',full:function(cid){return windChartHTML(cid||'wind');}};
    _grafOmRita=function(){var w2=$('wind-sec');if(w2)w2.innerHTML=windSectionHTML();};
    /* v980: nya stilen – vinden nu stort med ord och riktning, byvind,
       dygnets högsta och SMHI i fälten. */
    const vms=vindMs(),bms=byMs(),vdM=windDayMax('wind'),vsm=cap(DEV.smhi,'measure_wind_speed_cp'),vo=windDesc(vms,bms);
    topp=popStil('cyan')+popHero({tal:vms==null?null:num(vms,1),enhet:'m/s',lab:vo.charAt(0).toUpperCase()+vo.slice(1),
      sub:(windDirTxt(wdir)?'Från '+esc(windDirTxt(wdir))+(wdir!=null?' · '+num(wdir,0)+'°':''):''),
      falt:[['Byvind',bms==null?null:num(bms,1)+' m/s','cyan'],['Högst idag',vdM&&vdM.v!=null?num(vdM.v,1)+' m/s':null,'blue'],['SMHI',vsm==null?null:num(vsm,1)+' m/s','violet']]});
    body='<div id="wind-sec">'+windSectionHTML()+'</div>';
    windInsFetch();                                  /* dygnets toppar ur Insights */
    _dlgWide=true;                                   /* grafen behöver bredden */
  }else if(which==='seatemp'){title='Badtemp · '+(CONFIG.BATH_NAME||'havet');
    _grafByggare['seatemp']={titel:'Badtemperatur',full:function(cid){return histSVG('k:seatemp',{unit:'°C',icon:'waves'},cid||'seatemp');}};
    _grafOmRita=function(){var g=$('sea-graf');if(g)g.innerHTML=byggSeatemp();};
    const t=(typeof FEED!=='undefined')?FEED.sea:null;
    let lo=null,hi=null;try{const e=learnGet()['k:seatemp'];if(e&&e.s&&e.s.length){const cut=Date.now()-24*3600000;const vs=e.s.filter(p=>p[0]>=cut).map(p=>p[1]);if(vs.length){lo=Math.min.apply(null,vs);hi=Math.max.apply(null,vs);}}}catch(e){}
    const cls=t==null?'':(t>=20?'skönt':t>=17?'friskt':t>=14?'svalt':'kallt');
    /* v980: nya stilen – havet stort, dygnets lägsta/högsta och poolen i fälten. */
    const pvt=cap(DEV.pooltemp,'measure_temperature');
    topp=popStil('cyan')+popHero({tal:t==null?null:num(t,1),enhet:'°',lab:'Havet vid '+esc(CONFIG.BATH_NAME||'badplatsen'),
      sub:cls?cls.charAt(0).toUpperCase()+cls.slice(1):'',
      falt:[['Lägst dygnet',lo==null?null:num(lo,1)+'°','blue'],['Högst dygnet',hi==null?null:num(hi,1)+'°','warm'],['Poolen',pvt==null?null:num(pvt,1)+'°','cyan']]});
    body='<div id="sea-graf">'+byggSeatemp()+'</div>'
      +dSec('Om mätningen')
      +dRow('Plats',esc(CONFIG.BATH_NAME||'havet')+' ('+num(CONFIG.BATH_LAT,3)+', '+num(CONFIG.BATH_LON,3)+')')
      +dRow('Källa','SMHI/Open-Meteo · ytvattentemp');
  }else if(which==='indoor'){title='Inomhus';
    const tv=cap(DEV.vard,'measure_temperature'),tk=cap(DEV.vader,'measure_temperature'),avg=indoorAvgTemp();
    body=ptsLineSVG(indoorAvgSeries('indoor'),'warm','°C','indoor',HIST_H,'Inomhus')+grafTidsval('indoor')
      +dRow('Medel',avg==null?'–':num(avg,1)+' °C')
      +dRow('Vardagsrum',tv==null?'–':num(tv,1)+' °C')
      +dRow('Kök',tk==null?'–':num(tk,1)+' °C')
      +dRow('Uterum',(function(){const u=cap(DEV.uterum,'measure_temperature');return u==null?'–':num(u,1)+' °C';})());
  }else if(which==='uterum'||which==='snickarboa'||which==='poolrum'||which==='vardagsrum'||which==='breveden'||which==='kok'||which==='kallare'||which==='hall'){title=ZK[which].lab;
    /* v736: rumsrutans popup – graf, läget nu och rummets enheter. Ritas om vid
       varje hämtning (_popupRebuild) och när en enhet växlas (rumPopupUppdatera). */
    _zkVald=null;
    _popupRebuild=function(){return zkPopHTML(which);};_popupRebuild._zk=true;
    _grafOmRita=function(){var b=$('dlg-body');if(b)b.innerHTML=zkPopHTML(which);};
    body=zkPopHTML(which);
  /* 'temprange' (Utomhustemperatur) borttagen i v654 — den visade samma serie
     som Ute-zonen i temperaturrutan, plus dygnets högsta och lägsta som nu
     står i raderna där. */
  }else if(which==='energyfull'){const dlgw=$('dlg');if(dlgw&&dlgw.classList){dlgw.classList.add('wide');}
    /* v964: rubrik och ikon som de andra popuperna (förut utan rubrik). */
    setT('dlg-title','Förbrukning');setIcon('dlg-ic','plug');
    _popupRebuild=energyPopupRender;
    /* Tidsvalet på förbrukning nu-grafen (g2-day) ritar om via _grafOmRita. */
    _grafOmRita=function(){var b=$('dlg-body');if(b)b.innerHTML=energyPopupRender();};
    const bde=$('dlg-body');if(bde)bde.innerHTML=energyPopupRender();
    const bke=$('dlg-back');if(bke&&bke.classList)bke.classList.add('open');dlgTop();return;
  }else if(which==='wxwind'){const dlgw=$('dlg');if(dlgw&&dlgw.classList){dlgw.classList.add('wide');dlgw.classList.add('nohead');}
    _popupRebuild=buildWxWindPopup;setT('dlg-title','Väder & vind');setIcon('dlg-ic','cloud-sun');
    const bdw=$('dlg-body');if(bdw)bdw.innerHTML=buildWxWindPopup();
    const bkw=$('dlg-back');if(bkw&&bkw.classList)bkw.classList.add('open');dlgTop();return;
  }else if(which==='forecast'){
    const dlgw=$('dlg');if(dlgw&&dlgw.classList)dlgw.classList.add('wide');
    setT('dlg-title','Väder · detaljerat');setIcon('dlg-ic','cloud-sun');
    const bd0=$('dlg-body');if(bd0)bd0.innerHTML=buildForecastHTML();
    const bk0=$('dlg-back');if(bk0&&bk0.classList)bk0.classList.add('open');dlgTop();
    return;
  }
  /* Klasserna nollställs här, efter grenarna. En gren som behöver en bred ruta
     sätter därför _dlgWide i stället för att lägga på klassen själv – annars
     plockas den bort igen på raden nedan. */
  const dlgn=$('dlg');if(dlgn&&dlgn.classList){dlgn.classList.toggle('wide',!!_dlgWide);dlgn.classList.remove('edit');}
  /* 'batt' tillkom i v598: batteripopupen har en egen tolvtimmarsgraf sedan
     v597, och brickans generella histSVG lade en andra graf ovanpå den — två
     bilder av samma batteri i samma ruta, med olika fönster och olika skala.
     Samma skäl som 'grid' redan står här av. */
  if(tcfg&&tcfg.graph!==false&&which!=='cost'&&which!=='sun'&&which!=='forecast'&&which!=='grid'&&which!=='batt'&&which!=='wind'&&which!=='pool'&&which!=='seatemp'&&which!=='temps'&&!(typeof ZK!=='undefined'&&ZK[which])){const gv=metricVizHTML(tcfg,!!topp);if(gv)body=metricVizIsBars(tcfg)?(body+gv):(gv+body);}
  body=topp+body;   /* v980: huvudvärdet överst, brickans graf under det */
  setT('dlg-title',title);setIcon('dlg-ic',icn);const bd=$('dlg-body');if(bd)bd.innerHTML=body;
  const back=$('dlg-back');if(back&&back.classList)back.classList.add('open');dlgTop();}
function closeDetail(e){if(e){const t=e.target,onX=t&&t.closest&&t.closest('.dlg-x'),onBack=t&&t.classList&&t.classList.contains('dlg-back');if(!onX&&!onBack)return;}
  const back=$('dlg-back');if(back&&back.classList)back.classList.remove('open');const dl=$('dlg');if(dl&&dl.classList)dl.classList.remove('nohead');_popupRebuild=null;zkPopAv();
  /* v709: popupens omritare följer inte med till nästa popup. */
  _grafOmRita=null;_dlgWhich=null;
  /* v984: nästa gång börjar Inställningar på första sidan. */
  _cfgSec=null;_cfgRetur=false;
  if(_dlgIdle){clearTimeout(_dlgIdle);_dlgIdle=null;}
  /* v975: ändrades layouten i popupen tas en ny skiss när den stängts. */
  if(_skissTvinga)setTimeout(function(){try{skissSpara();}catch(e){}},700);}
function openReport(){if(_suppressClick){_suppressClick=false;return;}
  const dlgn=$('dlg');if(dlgn&&dlgn.classList){dlgn.classList.remove('wide');dlgn.classList.remove('edit');}
  const list=(_warnList&&_warnList.length)?_warnList:[['okc','leaf','Inget att rapportera – allt ser bra ut','']];
  let body='<div class="rep-list">';
  list.forEach(a=>{const cls=a[0],ic=a[1],txt=a[2],lvl=a[3];
    const acc=cls==='crit'?'acc-hot':cls==='okc'?'acc-green':'acc-warm';
    body+='<div class="rep-row"><span class="rep-ic '+acc+'">'+icon(ic)+'</span><span class="rep-tx">'+txt+'</span>'+(lvl?'<span class="rep-lv">'+esc(lvl)+'</span>':'')+'</div>';});
  body+='</div>';
  setT('dlg-title','Rapport');setIcon('dlg-ic','warning');
  const bd=$('dlg-body');if(bd)bd.innerHTML=body;
  const back=$('dlg-back');if(back&&back.classList)back.classList.add('open');dlgTop();}

/* ---- flikar ---- */
function showView(tab){if(!tab)return;
  document.querySelectorAll('.tab').forEach(x=>x.classList.toggle('active',x.dataset.tab===tab));
  document.querySelectorAll('.view').forEach(v=>v.classList.toggle('hidden',v.id!=='view-'+tab));
  try{flikradAktiv();}catch(e){}}
function gbgKnappSyns(){
  try{var h=JSON.parse(localStorage.getItem(HUSENHET_KEY)||'null');
    if(h&&h.v==='nej')return false;if(h&&h.v==='ja')return true;}catch(e){}
  try{var v=localStorage.getItem(PIXEL_KEY);if(v==='1')return true;if(v==='0')return false;}catch(e){}
  try{var ua=String(navigator.userAgent||'');if(/Pixel(?! ?Tablet)/i.test(ua)&&!/Tablet/i.test(ua))return true;}catch(e){}
  return false;}
function arPixelModell(m){return /Pixel/i.test(String(m||''))&&!/Tablet/i.test(String(m||''));}
function gbgKnappKoll(){try{
  var q=(location.search||'').match(/[?&]gbgknapp=([01])/);
  if(q){localStorage.setItem(PIXEL_KEY,q[1]);return;}
  if(localStorage.getItem(PIXEL_KEY)!=null)return;
  var uad=navigator.userAgentData;
  if(!uad||typeof uad.getHighEntropyValues!=='function'){localStorage.setItem(PIXEL_KEY,gbgKnappSyns()?'1':'0');return;}
  uad.getHighEntropyValues(['model']).then(function(r){
    var ja=arPixelModell(r&&r.model);
    try{localStorage.setItem(PIXEL_KEY,ja?'1':'0');}catch(e){}
    if(ja){try{flikradBygg();}catch(e){}}
  }).catch(function(){});
}catch(e){}}
function flikradBygg(){
  if(!document.body)return;
  var mob=document.body.classList.contains('mobile');
  /* Toppradens vyknappar märks så CSS kan gömma dem i mobilläget. */
  document.querySelectorAll('.en-top button').forEach(function(b){
    var oc=b.getAttribute('onclick')||'';
    if(b.classList.contains('en-hem')||/openInsikter|openCompare|openVader/.test(oc))b.classList.add('en-nav');});
  var nav=document.getElementById('flikrad');
  if(!nav){nav=document.createElement('nav');nav.id='flikrad';nav.className='flikrad';
    nav.setAttribute('aria-label','Vyer');}
  /* Mobilen: fast längst ned på skärmen (body). Plattan: sist i .wrap, som en
     del av den låsta ramen — då räknar fitScreen in den och ingenting hamnar
     bakom den. */
  var hem=mob?document.body:(document.querySelector('.wrap')||document.body);
  if(nav.parentElement!==hem)hem.appendChild(nav);
  var flikar=FLIKAR.slice();
  if(gbgKnappSyns())flikar.push(['gbg','arrows-left-right','Göteborg','husVaxla()']);
  /* Med husbilden ligger klockan och pricken i menyn (mobilTopp). Rädda dem
     innan menyn ritas om – innerHTML skulle annars ta bort dem. */
  var hh=document.getElementById('en-hogra');if(hh&&nav.contains(hh))document.body.appendChild(hh);
  nav.innerHTML=flikar.map(function(f){return '<button type="button" class="flik" data-flik="'+f[0]+'" onclick="'+f[3]+'">'
    +icon(f[1])+'<span>'+f[2]+'</span></button>';}).join('');
  hallInne(nav.querySelector('[data-flik="flode"]'),function(){openConfig();});
  flikradAktiv();
  mobilTopp(mob);
  /* v833: med husbilden glider menyn undan vid skrollning även på plattorna. */
  if(mob||document.body.classList.contains('hus-sida'))flikSkroll();
  /* v934: datorläget har Inställningar sist i listen – läggs till igen efter
     varje omritning (t.ex. när Göteborg-knappen dyker upp). */
  try{if(document.body.classList.contains('dator'))datorMeny(true);}catch(e){}
}
/* TOPPRADEN BORT I MOBILLÄGET (v676). Vyerna finns i flikraden; klockan och
   liveprickan flyttar in i energirutan, till höger om brickorna Självförsörjt
   och Elpris uppe till höger (v677). Toppraden
   syns bara i historikläget — där bär den tidstexten. */
function mobilTopp(mob){
  var h=document.getElementById('en-hogra');if(!h)return;
  ['en-notis','en-status'].forEach(function(id){var e=document.getElementById(id);if(e&&e.parentElement!==h)h.appendChild(e);});
  /* Med husbilden står raden (väder, soltider, klockan, pricken) ovanför den
     i #hus-topp i stället för i energipanelen. Finns ingen sådan plats
     (index.html) gäller allt nedan som förut. */
  var husTopp=document.getElementById('hus-topp');
  if(husTopp){
    /* v830: notisklockan och livepricken ligger sist i menyn (flikraden).
       Raden ovanför huset används inte längre. */
    var nav=document.getElementById('flikrad'),mal=husTopp;
    if(nav){var f=document.getElementById('flik-status');
      if(!f||f.parentElement!==nav){f=document.createElement('div');f.id='flik-status';f.className='flik-status';nav.appendChild(f);}
      mal=f;}
    if(h.parentElement!==mal)mal.appendChild(h);
    document.body.classList.add('topp-flyttad');return;}
  /* ALTERNATIV A (v678): två fasta rader. Rad 1 = förbrukningen och, till
     höger, klockan och pricken. Rad 2 = Självförsörjt och elpriset, lika
     breda kant i kant. Ordningen läggs om i DOM:en i stället för med
     display:contents, så layouten går att mäta i wkhtmltoimage. */
  /* På plattan ryms allt på en rad: talet till vänster, brickorna, klockan och
     pricken till höger (klockan och pricken ligger kvar i brickgruppen). Två
     rader (alternativ A) bara på mobilen. */
  var hero=h.closest('.en-hero'),main=hero&&hero.querySelector('.en-hero-main'),spot=hero&&hero.querySelector('.en-spot');
  /* Väggplattan (kiosk) får också två rader: avsnitten är förstorade där, och
     då ryms inte talet och alla fyra brickorna på en rad (uppmätt). */
  var tvaRader=(mob!==false)||document.body.classList.contains('kiosk');
  if(!tvaRader){
    /* Tillbaka till en rad (t.ex. plattan vriden till liggande). */
    var grp=hero&&hero.querySelector('.en-hoger');
    if(grp&&spot&&spot.parentElement!==grp){grp.style.display='';grp.insertBefore(spot,grp.firstChild);grp.appendChild(h);}
    if(hero)hero.classList.remove('en-hero-a');
    document.body.classList.add('topp-flyttad');return;}
  if(hero&&main&&spot){
    if(main.nextElementSibling!==h)hero.insertBefore(h,main.nextSibling);
    if(hero.lastElementChild!==spot)hero.appendChild(spot);
    var tom=hero.querySelector('.en-hoger');if(tom&&!tom.children.length)tom.style.display='none';
    hero.classList.add('en-hero-a');
  }
  document.body.classList.add('topp-flyttad');
}
function flikSkroll(){
  if(window._flikSkrollPa)return;window._flikSkrollPa=true;
  _flikY=window.scrollY||0;
  window.addEventListener('scroll',function(){
    var y=window.scrollY||0,nav=document.getElementById('flikrad');if(!nav)return;
    /* v739: "nära toppen" är högst en tredjedel av hur långt sidan går att
       skrolla. Med en fast gräns på 40 px gömdes raden aldrig på en sida som
       bara gick att skrolla 30–40 px – först när rummen fälldes ut. */
    var max=Math.max(0,(document.documentElement.scrollHeight||0)-(window.innerHeight||0));
    var topp=Math.min(40,max/3);
    if(y<=topp)nav.classList.remove('dold');
    else if(y>_flikY+8)nav.classList.add('dold');
    else if(y<_flikY-8)nav.classList.remove('dold');
    else return;
    _flikY=y;
  },{passive:true});
}
function flikradAktiv(){
  var nav=document.getElementById('flikrad');if(!nav)return;
  var syns=null;document.querySelectorAll('.view').forEach(function(v){if(!v.classList.contains('hidden'))syns=v.id.replace('view-','');});
  nav.querySelectorAll('.flik').forEach(function(b){var a=b.getAttribute('data-flik')===syns;
    b.classList.toggle('akt',a);if(a)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
}

/* ---- energipanel (källmix + kort) ---- */
function renderEnergy(){
  const p=PAL[curTheme]||PAL.dark;
  const solarW=cap(DEV.solar,'measure_power')||0,houseW=houseNowW(),pulseW=cap(DEV.pulse,'measure_power');
  const battPct=cap(DEV.battery,'measure_battery'),battW=cap(DEV.battery,'measure_power')||0,bs=cap(DEV.battery,'battery_charging_state');
  const importing=pulseW!=null&&pulseW>0,exporting=pulseW!=null&&pulseW<0,charging=bs==='charging',discharging=bs==='discharging';
  setT('en-house',houseW==null?'–':W(houseW));
  // källmix mot förbrukning
  const gridIn=importing?pulseW:0, battIn=discharging?Math.abs(battW):0;
  /* Solen till huset kan aldrig vara mer än vad panelerna faktiskt producerar just nu.
     Utan taket blev varje oförklarad watt (mätglapp, batteri som inte rapporterar
     'discharging') felaktigt märkt som sol – t.ex. mitt i natten. */
  const solToHouse=Math.max(0,Math.min(solarW,(houseW||0)-gridIn-battIn));
  const T=(houseW&&houseW>0)?(gridIn+battIn+solToHouse):0;
  const pct=v=>T>0?(v/T*100):0;
  const ms=$('mix-sol'),mb=$('mix-batt'),mg=$('mix-grid');
  if(ms&&ms.style)ms.style.width=pct(solToHouse).toFixed(1)+'%';
  if(mb&&mb.style)mb.style.width=pct(battIn).toFixed(1)+'%';
  if(mg&&mg.style)mg.style.width=pct(gridIn).toFixed(1)+'%';
  const of=T>0?((solToHouse+battIn)/T):(exporting?1:0);
  const badge=$('en-self-badge');if(badge){badge.textContent=houseW==null?'–':Math.round(of*100)+'% självförsörjt';if(badge.classList)badge.classList.toggle('imp',of<0.999&&!exporting);}
  // legend
  const leg=$('mix-leg');if(leg){leg.innerHTML=
    '<span><i style="background:'+p.sun+'"></i>Sol '+W(solToHouse)+'</span>'
    +'<span><i style="background:'+p.cyan+'"></i>Batteri '+W(battIn)+'</span>'
    +'<span><i style="background:'+p.warm+'"></i>Nät '+W(gridIn)+'</span>';}
  renderTiles('energy');
}
