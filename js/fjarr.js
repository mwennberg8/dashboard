/* js/fjarr.js — Andra skärmars layout: se och ändra väggplattans (och de andra
 * skärmarnas) layout från telefonen.
 *
 * Filen innehåller BARA funktionsdeklarationer. Konstanter, tillstånd och allt
 * som körs direkt vid laddning ligger i js/start.js, som laddas sist, under
 * rubriken [fjarr.js] – den står FÖRST i start.js, eftersom förhandsvisningens
 * lagring måste vara på plats innan något annat läser localStorage.
 *
 * v985 (Markus 2026-12-13). Sedan v973 har varje skärm sin egen layout, och den
 * fanns bara i skärmen själv. Nu:
 *
 *   1. VARJE SKÄRM LÄGGER UPP SIN LAYOUT i dashboard-appens backup, under
 *      skarm_<enhetsid> (fjPublicera). När den ändrats, och minst var 30:e
 *      minut så att telefonen ser att skärmen lever.
 *   2. FAST BACKUP. Första gången v985 körs sparas layouten som den är, en gång
 *      för alla: lokalt (fjarr_backup_v1) och i appen (skarmbackup_<id>). Den
 *      skrivs aldrig över, och "Återställ backup" lägger tillbaka den.
 *   3. TELEFONEN öppnar skärmen i en ram med skärmens egna mått (fjOppna). Inne
 *      i ramen går ALLA skrivningar till localStorage till ett lager i
 *      telefonens minne (fjarrRamStart) – telefonens egen layout rörs aldrig –
 *      och inget annat än GET går ut på nätet: ingen synk, ingen styrning.
 *   4. SKICKA lägger ändringarna i skarmin_<id>. Skärmen frågar efter den varje
 *      minut (fjKoll), sparar sin nuvarande layout som "före" (för Ångra),
 *      lägger in ändringen, kvitterar i skarmkvitt_<id> och laddar om sig.
 */

/* ===== I RAMEN ===== */
/* Körs först av allt i start.js. Returnerar ramens uppgifter, eller null när
   sidan inte är en förhandsvisning. */
function fjarrRamStart(){
  try{
    if(window.self===window.top)return null;
    var m=/[?&]fjarr=([a-z0-9]+)/i.exec(location.search||'');
    if(!m)return null;
    var F=null;
    try{F=window.parent.__fjarr;}catch(e){}
    /* Ingen värdsida (ramen laddad för sig): isolera ändå, men tomt. */
    if(!F||F.id!==m[1])F={id:m[1],lager:{},snap:{nycklar:{}},tom:1};
    var L=F.lager;
    /* Lagret fylls med skärmens layout första gången. Laddar ramen om sig
       (ny version, vyval) står ändringarna kvar – lagret bor i värdsidan. */
    if(!F.fylld){
      var n=(F.snap&&F.snap.nycklar)||{};
      FJ_LAYOUT.forEach(function(k){L[k]=(n[k]!=null)?String(n[k]):null;});
      FJ_VIRT.forEach(function(k){if(!(k in L))L[k]=null;});
      L.enhetsid_v1=F.id;
      if(L.view_mode_v1==null&&F.snap&&F.snap.klass)
        L.view_mode_v1=(F.snap.klass==='telefon')?'phone':'tablet';
      F.fylld=1;}
    var P=Storage.prototype,g=P.getItem,s=P.setItem,r=P.removeItem,har=Object.prototype.hasOwnProperty;
    var lok=function(o){try{return o===window.localStorage;}catch(e){return false;}};
    P.getItem=function(k){
      if(lok(this)){k=String(k);if(har.call(L,k))return L[k];}
      return g.apply(this,arguments);};
    P.setItem=function(k,v){
      if(lok(this)){L[String(k)]=String(v);return;}
      return s.apply(this,arguments);};
    P.removeItem=function(k){
      if(lok(this)){L[String(k)]=null;return;}
      return r.apply(this,arguments);};
    /* Bara läsningar går ut. En ruta som slår på en lampa, en synk som skriver
       till Homey, en logg – allt som inte är GET stoppas här. */
    /* v986: meddelandet bara när DU tryckt på något. Sidan gör egna
       skrivningar i bakgrunden hela tiden (rum till appen, loggar) – de
       stoppas tyst, annars poppade rutan upp gång på gång. */
    var tryck=0,visat=0;
    try{document.addEventListener('pointerdown',function(){tryck=Date.now();},true);}catch(e){}
    var f0=window.fetch;
    if(f0)window.fetch=function(u,o){
      var met=String((o&&o.method)||(u&&typeof u==='object'&&u.method)||'GET').toUpperCase();
      if(met!=='GET'&&met!=='HEAD'){
        var nu=Date.now();
        if(nu-tryck<2500&&nu-visat>8000){visat=nu;
          try{if(typeof toast==='function')toast('Styrning är avstängd i förhandsvisningen');}catch(e){}}
        return Promise.reject(new Error('förhandsvisning – bara läsning'));}
      return f0.apply(this,arguments);};
    try{document.documentElement.classList.add('fjarr-ram');}catch(e){}
    return F;
  }catch(e){return null;}
}
/* Värdsidan körde demoläget: visa demodata, men med skärmens layout (setupDemo
   nollställer storlekarna, det ska inte hända här). */
function fjRamDemo(){
  try{
    SOURCE='demo-data';BASE='';CONFIG.TOKEN='';
    DATA=applyScenario(0);
    if(typeof seedHistory==='function')try{seedHistory();}catch(e){}
    render();
    try{goHome();}catch(e){}
  }catch(e){}}
function fjRamDemoKoll(){return !!(FJ_RAM&&FJ_RAM.demo);}

/* ===== PÅ VARJE SKÄRM ===== */
function fjLayoutNu(){
  var o={};
  FJ_LAYOUT.forEach(function(k){var v=null;try{v=localStorage.getItem(k);}catch(e){}if(v!=null)o[k]=v;});
  return o;}
function fjLasLokal(k){try{var o=JSON.parse(localStorage.getItem(k)||'null');return (o&&typeof o==='object')?o:null;}catch(e){return null;}}
/* Den fasta backupen. Tas en gång, innan något i v985 hunnit röra layouten. */
function fjBackupSakra(){
  try{
    if(FJ_RAM||window.self!==window.top)return;
    if(localStorage.getItem(FJ_BACKUP))return;
    /* Ingen APP_VERSION här: den är inte deklarerad än när det här körs. */
    localStorage.setItem(FJ_BACKUP,JSON.stringify({at:Date.now(),nycklar:fjLayoutNu()}));
  }catch(e){}}
function fjNamn(id,snap){
  if(_fjNamn&&_fjNamn[id])return String(_fjNamn[id]);
  var o={};try{o=enhAlla();}catch(e){}
  var e=o[id];
  return (e&&e.namn)||(snap&&snap.namn)||'Skärmen';}
function fjSnap(){
  var id=enhetsId(),vy='';
  try{vy=enhVy((enhAlla()[id]||{}).vy||'');}catch(e){}
  var modell='';try{modell=enhModell();}catch(e){}
  return {id:id,namn:fjNamn(id,{namn:enhetsNamn()}),klass:secKlass(),modell:modell,
    vy:vy,vagg:IS_SAMSUNG_TABLET?1:0,ver:APP_VERSION,sida:location.pathname,at:Date.now(),
    nycklar:fjLayoutNu()};}
function fjJson(v){
  if(v==null)return null;
  if(typeof v==='string'){if(!v.length)return null;try{return JSON.parse(v);}catch(e){return null;}}
  return (typeof v==='object')?v:null;}
async function fjHamta(k){try{return fjJson(await appGet('/backup?key='+encodeURIComponent(k)));}catch(e){return null;}}
async function fjLagg(k,obj){var b={};b[k]=JSON.stringify(obj);return appPost('/backup',b);}
/* Lägger upp skärmens layout när den ändrats, och annars var 30:e minut. */
async function fjPublicera(tvinga){
  var s=fjSnap();
  var h=strHash(JSON.stringify([s.nycklar,s.klass,s.vy,s.namn,s.ver]));
  var f=fjLasLokal(FJ_PUB)||{};
  if(!tvinga&&f.h===h&&Date.now()-(f.at||0)<30*60000)return false;
  await fjLagg(FJ_PFX.snap+s.id,s);
  try{localStorage.setItem(FJ_PUB,JSON.stringify({h:h,at:Date.now()}));}catch(e){}
  return true;}
/* Varje minut, på alla skärmar utom i förhandsvisningen. */
/* v986: hur det gick senast, så att det syns på skärmen själv varför den
   inte kommer med i listan på telefonen. */
function fjStatusSatt(ok,txt){try{localStorage.setItem(FJ_STATUS,JSON.stringify({at:Date.now(),ok:!!ok,txt:txt}));}catch(e){}}
async function fjKoll(tvinga){
  if(FJ_RAM)return false;
  /* Inte i ramar alls: plattläget på telefonen är också en ram, med telefonens
     id – den skulle annars lägga upp sig som en platta. */
  if(window.self!==window.top){fjStatusSatt(false,'visas i plattläget – skärmen läggs bara upp i telefonläget');return false;}
  if(_fjBusy)return false;
  try{if(!appKan()){fjStatusSatt(false,'ingen direktkoppling till Homey-appen (demo eller ej ansluten)');return false;}}catch(e){return false;}
  _fjBusy=true;
  try{
    var id=enhetsId();
    /* Den fasta backupen upp i appen en gång – utan att skriva över en som
       redan ligger där (rensad webbläsare med samma id finns inte, men ändå). */
    if(!localStorage.getItem(FJ_BKUP_UPP)){
      var b=fjLasLokal(FJ_BACKUP);
      if(b){var fanns=await fjHamta(FJ_PFX.backup+id);
        if(!fanns)await fjLagg(FJ_PFX.backup+id,b);
        localStorage.setItem(FJ_BKUP_UPP,'1');}}
    /* v986: namnet som satts från en annan enhet, var tionde minut. */
    if(tvinga||Date.now()-_fjNamnAt>10*60000){
      _fjNamnAt=Date.now();
      var nm=await fjHamta(FJ_NAMN_KEY);
      if(nm){_fjNamn=nm;
        var mitt=nm[id],reg=(enhAlla()[id]||{}).namn||'';
        if(mitt&&mitt!==reg)try{enhSattNamn(mitt);}catch(e){}}}
    var inn=await fjHamta(FJ_PFX.in+id);
    if(inn&&inn.at){
      var tagen=parseInt(localStorage.getItem(FJ_TAGEN)||'0',10)||0;
      var fodd=(fjLasLokal(FJ_BACKUP)||{}).at||0;
      /* Bara nya ändringar, och aldrig en som skickades innan den här
         webbläsaren började föra layoutbok (en gammal post till samma id). */
      if(inn.at>tagen&&inn.at>fodd-60000&&Date.now()-inn.at<7*86400000){
        await fjTaEmot(inn);_fjBusy=false;return true;}}
    await fjPublicera(!!tvinga);
    fjStatusSatt(true,'upplagd i Homey');
  }catch(e){fjStatusSatt(false,'kunde inte lägga upp: '+((e&&e.message)||'okänt fel'));}
  _fjBusy=false;
  return true;}
/* Lägger in en ändring (eller ångrar, eller återställer backupen). */
async function fjTaEmot(inn){
  var fore=fjLayoutNu(),nycklar=null,hel=false,fel='';
  if(inn.atgard==='angra'){
    var f=fjLasLokal(FJ_FORE);
    if(f&&f.nycklar){nycklar=f.nycklar;hel=true;}else fel='det finns inget att ångra';}
  else if(inn.atgard==='backup'){
    var b=fjLasLokal(FJ_BACKUP);
    if(!b||!b.nycklar)b=await fjHamta(FJ_PFX.backup+enhetsId());
    if(b&&b.nycklar){nycklar=b.nycklar;hel=true;}else fel='backupen saknas';}
  else nycklar=(inn.nycklar&&typeof inn.nycklar==='object')?inn.nycklar:null;
  var n=0;
  if(nycklar){
    try{localStorage.setItem(FJ_FORE,JSON.stringify({at:Date.now(),fran:inn.fran||'',nycklar:fore}));}catch(e){}
    FJ_LAYOUT.forEach(function(k){
      var finns=Object.prototype.hasOwnProperty.call(nycklar,k);
      if(!finns&&!hel)return;
      var v=finns?nycklar[k]:null;
      if(v!=null&&typeof v!=='string'){try{v=JSON.stringify(v);}catch(e){return;}}
      var nu=fore[k]!=null?fore[k]:null;
      if(v===nu)return;
      /* Engångsflaggor tas aldrig bort: utan dem körs en omräkning igen. */
      if(v==null&&FJ_FLAGGOR.indexOf(k)>=0)return;
      try{if(v==null)localStorage.removeItem(k);else localStorage.setItem(k,v);n++;}catch(e){}});
    /* Rutorna är nu den här skärmens egna – mallen ska aldrig läsas in över dem. */
    try{localStorage.setItem(EGEN_KEY,'1');}catch(e){}}
  try{localStorage.setItem(FJ_TAGEN,String(inn.at||Date.now()));}catch(e){}
  var kv={at:inn.at||0,klar:Date.now(),atgard:inn.atgard||'layout',ok:!fel,fel:fel,n:n,namn:fjNamn(enhetsId())};
  try{if(appKan())await fjLagg(FJ_PFX.kvitt+enhetsId(),kv);}catch(e){}
  try{if(appKan())await fjPublicera(true);}catch(e){}
  try{loggSkriv('layout från '+(inn.fran||'annan enhet'),{atgard:kv.atgard,nycklar:n,orsak:fel||undefined});}catch(e){}
  if(n)fjLaddaOm(0);
  return kv;}
/* Ladda om när ingen håller på med något (öppen ruta), men högst efter 5 min. */
function fjLaddaOm(t){
  var bk=$('dlg-back');
  if(t<300&&bk&&bk.classList&&bk.classList.contains('open')){setTimeout(function(){fjLaddaOm(t+5);},5000);return;}
  try{location.reload();}catch(e){}}

/* ===== PÅ TELEFONEN: LISTAN ===== */
function openSkarmar(){
  if(FJ_RAM){try{toast('Inte i förhandsvisningen');}catch(e){}return;}
  var dlg=$('dlg');if(dlg&&dlg.classList){dlg.classList.remove('wide');dlg.classList.remove('edit');}
  _popupRebuild=null;
  setT('dlg-title','Andra skärmars layout');setIcon('dlg-ic','desktop');
  var bd=$('dlg-body');if(bd)bd.innerHTML='<div class="setup-t">Hämtar skärmarna från Homey…</div>';
  var bk=$('dlg-back');if(bk&&bk.classList)bk.classList.add('open');
  dlgTop();
  /* Lägg upp den här skärmen först, så att den alltid är med och visar sitt läge. */
  _fjBusy=false;
  fjKoll(true).then(fjListaHamta,fjListaHamta);}
async function fjListaHamta(){
  var bd=$('dlg-body');if(!bd)return;
  if(!appKan()){bd.innerHTML=fjListaHTML(null,'Kräver anslutning till Homey (dashboard-appen).');return;}
  var lista=null;
  try{lista=await appGet('/backup');}catch(e){}
  if(!lista||!lista.nycklar){bd.innerHTML=fjListaHTML(null,'Kunde inte läsa från Homey.');return;}
  var ids=Object.keys(lista.nycklar).filter(function(k){return k.indexOf(FJ_PFX.snap)===0;})
    .map(function(k){return k.slice(FJ_PFX.snap.length);}).filter(function(id){return /^[a-z0-9]+$/i.test(id);});
  if(FJ_NAMN_KEY in lista.nycklar){var nm=await fjHamta(FJ_NAMN_KEY);if(nm)_fjNamn=nm;}
  var rader=[];
  for(var i=0;i<ids.length;i++){
    var id=ids[i],s=await fjHamta(FJ_PFX.snap+id);
    if(!s||!s.nycklar)continue;
    if(Date.now()-(s.at||0)>30*86400000)continue;      /* borta en månad: visas inte */
    var inn=(FJ_PFX.in+id in lista.nycklar)?await fjHamta(FJ_PFX.in+id):null;
    var kv=(FJ_PFX.kvitt+id in lista.nycklar)?await fjHamta(FJ_PFX.kvitt+id):null;
    rader.push({id:id,s:s,inn:inn,kv:kv,bkup:(FJ_PFX.backup+id in lista.nycklar)});}
  var jag=enhetsId();
  /* Den här skärmen visas alltid, även om den inte kom upp – med orsaken. */
  if(!rader.some(function(r){return r.id===jag;}))
    rader.push({id:jag,s:fjSnap(),inn:null,kv:null,ute:1});
  rader.sort(function(a,b){return (a.id===jag)-(b.id===jag)||(b.s.vagg||0)-(a.s.vagg||0)||(b.s.at||0)-(a.s.at||0);});
  _fjLista=rader;
  var bd2=$('dlg-body');if(bd2&&_fjLista===rader)bd2.innerHTML=fjListaHTML(rader,'');}
function fjStatus(r){
  if(!r.inn||!r.inn.at)return '';
  var vad={angra:'Ångra',backup:'Återställ backup'}[r.inn.atgard]||'Ändring';
  var fran=r.inn.fran?(' från '+r.inn.fran):'';
  if(r.kv&&r.kv.at===r.inn.at){
    if(!r.kv.ok)return '<span class="fj-st fel">'+esc(vad+fran+' gick inte: '+(r.kv.fel||'okänt fel'))+'</span>';
    return '<span class="fj-st ok">'+esc(vad+fran+' mottagen '+enhNar(r.kv.klar))+'</span>';}
  return '<span class="fj-st vant">'+esc(vad+fran+' väntar sedan '+enhNar(r.inn.at))+'</span>';}
function fjListaHTML(rader,fel){
  var h='<div class="setup-t">Varje skärm lägger upp sin layout i Homey. Öppna en skärm för att se den '
    +'precis som den ser ut där, ändra som vanligt (håll in en ruta, ordna avsnitt) och tryck <b>Skicka</b>. '
    +'Skärmen tar emot ändringen inom en minut. Din egen layout rörs inte.</div>';
  if(fel)return h+dRow('Gick inte',esc(fel));
  if(!rader||!rader.length)return h+'<div class="setup-t">Ingen skärm har lagt upp sin layout än. De gör det inom någon minut efter att de laddat v985.</div>';
  var jag=enhetsId();
  rader.forEach(function(r,i){
    var s=r.s,arJag=r.id===jag;
    h+='<div class="enh fj-kort'+(arJag?' jag':'')+'">'
      +'<div class="enh-h"><b>'+esc(fjNamn(r.id,s))+'</b>'
      +(arJag?'<span class="enh-du">den här</span>':'')
      +'<span class="enh-t">'+esc(enhNar(s.at))+'</span></div>'
      +'<div class="enh-m">'+esc(s.klass||'?')+' · '+esc(s.modell||'?')+' · '+esc(s.vy||'?')+' · '+esc(s.ver||'?')+'</div>'
      +(fjStatus(r)?'<div class="enh-m">'+fjStatus(r)+'</div>':'')
      +(arJag?'<div class="enh-m">'+fjEgetLage()+'</div>':'');
    if(!arJag)h+='<div class="seg-row" style="margin-top:8px"><button class="seg-btn on" onclick="fjOppna('+i+')">Visa och ändra layout</button></div>';
    h+='<div class="seg-row" style="margin-top:6px">'
      +(arJag?'':'<button class="seg-btn" id="fj-a-angra-'+i+'" onclick="fjAtgard('+i+',\'angra\')">Ångra senaste</button>')
      +'<button class="seg-btn" id="fj-a-backup-'+i+'" onclick="fjAtgard('+i+',\'backup\')">Återställ backup</button></div>'
      +'<div class="seg-row" style="margin-top:6px"><button class="seg-btn" onclick="fjBytNamn('+i+')">Byt namn</button></div>'
      +'</div>';});
  h+='<div class="cfg-hint" style="margin-top:8px"><b>Återställ backup</b> lägger tillbaka layouten som skärmen hade när den här funktionen kom (v985). '
    +'<b>Ångra senaste</b> backar den senaste ändringen som skickats till skärmen.</div>';
  return h;}
function fjEgetLage(){
  var s=fjLasLokal(FJ_STATUS);
  if(!s)return '<span class="fj-st vant">Inte upplagd i Homey än</span>';
  var kl=new Date(s.at||0),t=('0'+kl.getHours()).slice(-2)+':'+('0'+kl.getMinutes()).slice(-2);
  return '<span class="fj-st '+(s.ok?'ok':'fel')+'">'+esc((s.ok?'Upplagd i Homey ':'Inte upplagd: '+s.txt+' – ')+t)+'</span>';}
/* v986: BYT NAMN på vilken skärm som helst. Namnen ligger i ETT gemensamt
   fack i appen (skarmnamn_v1) – skärmens egen post i enhetsregistret skrivs av
   skärmen själv och hade skrivit tillbaka det gamla namnet. Skärmen hämtar
   sitt nya namn inom tio minuter och lägger in det i registret. */
async function fjBytNamn(i){
  var r=_fjLista&&_fjLista[i];if(!r)return;
  var n=null;try{n=prompt('Namn på skärmen',fjNamn(r.id,r.s));}catch(e){}
  if(n==null)return;
  n=String(n).trim().slice(0,32);
  try{
    var nm=(await fjHamta(FJ_NAMN_KEY))||{};
    if(n)nm[r.id]=n;else delete nm[r.id];
    await fjLagg(FJ_NAMN_KEY,nm);
    _fjNamn=nm;
    if(r.id===enhetsId()&&n)try{enhSattNamn(n);}catch(e){}
    try{toast(n?'Namnet sparat':'Namnet borttaget');}catch(e){}
  }catch(e){try{toast('Kunde inte spara namnet i Homey');}catch(e2){}}
  fjListaHamta();}
/* Ångra och Återställ: två tryck, inget dialogfönster. */
function fjAtgard(i,vad){
  var r=_fjLista&&_fjLista[i];if(!r)return;
  var knapp=$('fj-a-'+vad+'-'+i),nyck=r.id+'|'+vad;
  if(_fjBekrafta!==nyck){
    _fjBekrafta=nyck;
    if(knapp)knapp.textContent='Tryck igen';
    setTimeout(function(){if(_fjBekrafta===nyck){_fjBekrafta='';var k=$('fj-a-'+vad+'-'+i);
      if(k)k.textContent=(vad==='angra'?'Ångra senaste':'Återställ backup');}},4000);
    return;}
  _fjBekrafta='';
  var inn={at:Date.now(),fran:fjNamn(enhetsId(),{namn:enhetsNamn()}),franId:enhetsId(),atgard:vad};
  if(knapp)knapp.textContent='Skickar…';
  /* Den här enheten: gör det direkt. */
  if(r.id===enhetsId()){fjTaEmot(inn).then(function(kv){try{toast(kv.ok?'Backupen är tillbaka – laddar om':'Gick inte: '+kv.fel);}catch(e){}});return;}
  fjLagg(FJ_PFX.in+r.id,inn).then(function(){
    try{toast('Skickat till '+fjNamn(r.id,r.s));}catch(e){}
    fjListaHamta();},function(){try{toast('Kunde inte skicka till Homey');}catch(e){}fjListaHamta();});}

/* ===== PÅ TELEFONEN: FÖRHANDSVISNINGEN ===== */
function fjOppna(i){
  var r=_fjLista&&_fjLista[i];if(!r)return;
  fjStang(true);
  var s=r.s,m=/^(\d+)\D+(\d+)$/.exec(String(s.vy||''));
  var W=m?+m[1]:0,H=m?+m[2]:0;
  if(!(W>=200&&H>=200)){W=(s.klass==='telefon')?412:800;H=(s.klass==='telefon')?915:1280;}
  window.__fjarr={id:r.id,snap:s,namn:fjNamn(r.id,s),lager:{},bas:null,W:W,H:H,demo:isDemo()};
  try{closeDetail();}catch(e){}
  var d=document.createElement('div');d.id='fj-vy';d.className='fj-vy';
  d.innerHTML='<div class="fj-bar">'
    +'<button class="fj-knapp" id="fj-avbryt" onclick="fjAvbryt()">Avbryt</button>'
    +'<div class="fj-t"><b>'+esc(window.__fjarr.namn)+'</b><span id="fj-info">Laddar…</span></div>'
    +'<button class="fj-knapp fj-skicka" id="fj-skicka" onclick="fjSkicka()" disabled>Skicka</button></div>'
    +'<div class="fj-yta" id="fj-yta"></div>'
    +'<div class="fj-fot"><button class="fj-knapp" onclick="fjIRamen(\'sek\')">Ordna avsnitt</button>'
    +'<button class="fj-knapp" onclick="fjIRamen(\'cfg\')">Inställningar</button></div>';
  document.body.appendChild(d);
  document.body.classList.add('fj-oppen');
  var sida=(s.sida&&/^\/[\w\/.-]*$/.test(s.sida))?s.sida:location.pathname;
  var src=sida+'?ram=1&fjarr='+encodeURIComponent(r.id);
  var f=document.createElement('iframe');
  f.id='fj-ram';f.title='Förhandsvisning av '+window.__fjarr.namn;
  f.width=W;f.height=H;f.style.width=W+'px';f.style.height=H+'px';
  f.addEventListener('load',function(){
    /* Grundläget tas när ramen landat: det ramen själv skriver vid start
       (omräkningar, fasta rutor) räknas inte som en ändring. */
    if(!window.__fjarr||window.__fjarr.bas)return;
    setTimeout(function(){var F=window.__fjarr;if(F&&!F.bas){F.bas=fjLagerLayout(F);fjInfo();}},3500);});
  f.src=src;
  $('fj-yta').appendChild(f);
  fjPassa();
  window.addEventListener('resize',fjPassa);
  _fjTimer=setInterval(fjInfo,1000);}
function fjPassa(){
  var F=window.__fjarr,f=$('fj-ram'),y=$('fj-yta');if(!F||!f||!y)return;
  var vw=y.clientWidth||window.innerWidth,vh=y.clientHeight||window.innerHeight;
  var sc=Math.min(vw/F.W,vh/F.H);
  f.style.transform='translate('+((vw-F.W*sc)/2).toFixed(1)+'px,0) scale('+sc.toFixed(5)+')';}
/* Knapparna under förhandsvisningen öppnar ramens egna sidor – i miniatyr är
   de svåra att träffa annars. Rutorna ändras med hålltryck som vanligt. */
function fjIRamen(vad){
  try{var w=$('fj-ram').contentWindow;
    if(vad==='sek')w.openSecMove('energy');else w.cfgGo(null);}catch(e){}}
function fjLagerLayout(F){var o={};FJ_LAYOUT.forEach(function(k){o[k]=(F.lager[k]!=null)?F.lager[k]:null;});return o;}
function fjAndringar(){
  var F=window.__fjarr;if(!F||!F.bas)return null;
  var nu=fjLagerLayout(F),d={},n=0;
  /* egenlayout_v1 sätts av ramen själv när rutorna sparas; skärmen sätter den
     ändå när den tar emot – det är ingen ändring att räkna eller skicka. */
  FJ_LAYOUT.forEach(function(k){if(k!=='egenlayout_v1'&&nu[k]!==F.bas[k]){d[k]=nu[k];n++;}});
  return {d:d,n:n};}
function fjInfo(){
  var F=window.__fjarr,el=$('fj-info'),k=$('fj-skicka');if(!F||!el)return;
  if(F.skickat&&!F.kvitto)return;
  if(!F.bas){el.textContent='Laddar…';return;}
  var a=fjAndringar(),n=a?a.n:0;
  if(k)k.disabled=!n;
  if(F.kvitto&&!n){el.textContent=F.kvitto;return;}
  F.kvitto='';
  el.textContent=n?(n+(n===1?' ändring':' ändringar')+' – inte skickat än'):'Håll in en ruta eller ordna avsnitt';}
function fjAvbryt(){
  var a=fjAndringar(),k=$('fj-avbryt');
  if(a&&a.n&&!_fjSlang){_fjSlang=true;if(k)k.textContent='Släng?';
    setTimeout(function(){_fjSlang=false;var k2=$('fj-avbryt');if(k2)k2.textContent='Avbryt';},3500);return;}
  _fjSlang=false;fjStang(false);}
function fjStang(tyst){
  if(_fjTimer){clearInterval(_fjTimer);_fjTimer=null;}
  if(_fjKvittoT){clearTimeout(_fjKvittoT);_fjKvittoT=null;}
  var d=$('fj-vy');if(d&&d.parentNode)d.parentNode.removeChild(d);
  try{document.body.classList.remove('fj-oppen');}catch(e){}
  var varOppen=!!window.__fjarr;
  window.__fjarr=null;
  if(!tyst&&varOppen)openSkarmar();}
async function fjSkicka(){
  var F=window.__fjarr,a=fjAndringar(),k=$('fj-skicka'),el=$('fj-info');
  if(!F||!a||!a.n)return;
  if(k)k.disabled=true;
  var inn={at:Date.now(),fran:fjNamn(enhetsId(),{namn:enhetsNamn()}),franId:enhetsId(),atgard:'layout',nycklar:a.d};
  F.skickat=inn.at;F.kvitto='';
  if(el)el.textContent='Skickar…';
  try{await fjLagg(FJ_PFX.in+F.id,inn);}
  catch(e){F.skickat=0;if(el)el.textContent='Kunde inte skicka till Homey – försök igen';if(k)k.disabled=false;return;}
  /* Det skickade är nytt grundläge: fortsätter man ändra räknas bara det nya. */
  F.bas=fjLagerLayout(F);
  if(el)el.textContent='Skickat – väntar på '+F.namn+'…';
  fjVantaKvitto(inn.at,0);}
function fjVantaKvitto(at,n){
  var F=window.__fjarr;if(!F||F.skickat!==at)return;
  _fjKvittoT=setTimeout(async function(){
    var F2=window.__fjarr;if(!F2||F2.skickat!==at)return;
    var kv=await fjHamta(FJ_PFX.kvitt+F2.id);
    var el=$('fj-info');
    if(kv&&kv.at===at){
      F2.kvitto=kv.ok?(F2.namn+' har tagit emot ändringen ✓'):('Gick inte: '+(kv.fel||'okänt fel'));
      F2.skickat=0;if(el)el.textContent=F2.kvitto;return;}
    if(n>=45){F2.kvitto='Inte mottaget än – '+F2.namn+' hämtar ändringen när den är igång';F2.skickat=0;
      if(el)el.textContent=F2.kvitto;return;}
    fjVantaKvitto(at,n+1);},4000);}
