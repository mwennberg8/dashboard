'use strict';
/* node prov.js [--kvar]: gast, rele och brygga mot en låtsad Homey. Med --kvar står de kvar för appens prov. */
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), crypto = require('crypto'), { spawn } = require('child_process');
const M = fs.mkdtempSync(path.join(os.tmpdir(), 'film-')), HPORT = Number(process.env.PROV_PORT) || 8790, PORT = HPORT + 1, KVAR = process.argv.includes('--kvar');
for (const m of ['in', 'ut', 'minne']) fs.mkdirSync(path.join(M, m));
const nu = Math.floor(Date.now() / 1000), KOD = crypto.randomBytes(32).toString('base64url'), AV = crypto.randomBytes(32).toString('base64url');
const vars = {};
const satt = (namn, o) => { const v = Object.values(vars).find((x) => x.name === namn), id = v ? v.id : crypto.randomUUID(); vars[id] = { id, name:namn, type:'string', value:typeof o === 'string' ? o : JSON.stringify(o) }; };
const las = (namn) => { const v = Object.values(vars).find((x) => x.name === namn); return v && (v.value[0] === '{' ? JSON.parse(v.value) : v.value); };
satt('film_app_v1', { nyckel:{ v:'provnyckel', t:1 }, mina:{ v:['netflix'], t:1 }, lista:{ v:['m1'], t:1 } });
satt('film_sedda_v2', { 'p.aa':['Alex', 5], 'p.gg':['Gäst', 5], 'p.xx':['Stängd', 5], 'm603.aa':[8, 5, 5], 'sm9.aa':[1, 5, 5], 'j.aa':[['svt'], 5], 'm1.0':[3, 1, 1],
  'rm30.aa':[[['gg', 5, 'Se den'], ['xx', 5, 'hemlig hälsning']], 5], 'rm31.aa':[[['xx', 5, 'hemlig hälsning']], 5], 'bm32.aa':[5, 5] });
if (!KVAR) satt('film_inbjudan_v1', { gg:[KOD, 5, 1], xx:[AV, 5, 0] });
/* Två telefoner med aviseringar, och det som skickats till dem, uppackat som webbläsaren gör det. */
const telefon = (namn) => { const e = crypto.createECDH('prime256v1'); e.generateKeys(); const auth = crypto.randomBytes(16); return { e, auth, fatt:[], svar:201, rad:['https://fcm.googleapis.com/fcm/send/' + namn, e.getPublicKey('base64url'), auth.toString('base64url')] }; };
const TELEFONER = { hemma:telefon('hemma'), gast:telefon('gast') };
function packaUpp(t, b) {
  const h = (salt, ikm, info, n) => Buffer.from(crypto.hkdfSync('sha256', ikm, salt, info, n)), salt = b.subarray(0, 16), deras = b.subarray(21, 86), rest = b.subarray(86);
  const ikm = h(t.auth, t.e.computeSecret(deras), Buffer.concat([Buffer.from('WebPush: info\0'), t.e.getPublicKey(), deras]), 32);
  const d = crypto.createDecipheriv('aes-128-gcm', h(salt, ikm, 'Content-Encoding: aes128gcm\0', 16), h(salt, ikm, 'Content-Encoding: nonce\0', 12)); d.setAuthTag(rest.subarray(-16));
  const ut = Buffer.concat([d.update(rest.subarray(0, -16)), d.final()]); if (ut[ut.length - 1] !== 2) throw new Error('fel slut'); return JSON.parse(ut.subarray(0, -1));
}
function signerad(huvud, publik) {
  const m = /^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/.exec(huvud || ''); if (!m || m[4] !== publik) return false;
  const q = Buffer.from(publik, 'base64url'), j = JSON.parse(Buffer.from(m[2], 'base64url')), key = crypto.createPublicKey({ format:'jwk', key:{ kty:'EC', crv:'P-256', x:q.subarray(1, 33).toString('base64url'), y:q.subarray(33).toString('base64url') } });
  return j.aud === 'https://fcm.googleapis.com' && j.exp * 1000 > Date.now() && crypto.verify('sha256', Buffer.from(m[1] + '.' + m[2]), { key, dsaEncoding:'ieee-p1363' }, Buffer.from(m[3], 'base64url'));
}
/* Pushtjänsten och filmdatabasen. */
const UTBUD = { 9:{ flatrate:[{ provider_id:8, provider_name:'Netflix' }] } }; let osignerade = 0;
http.createServer((q, s) => {
  const u = new URL(q.url, 'http://x'), delar = []; q.on('data', (d) => delar.push(d)); q.on('end', () => {
    if (u.pathname === '/push') {
      const t = TELEFONER[u.searchParams.get('till').split('/').pop()]; if (!signerad(q.headers.authorization, las('film_push_v1'))) osignerade++;
      s.statusCode = t.svar; if (t.svar === 201) t.fatt.push(packaUpp(t, Buffer.concat(delar))); s.end(); return;
    }
    const m = /^\/3\/(movie|tv)\/(\d+)(\/watch\/providers)?$/.exec(u.pathname); s.end(JSON.stringify(m[3] ? { results:{ SE:UTBUD[m[2]] || {} } } : { title:'Film ' + m[2], backdrop_path:'/b.jpg' }));
  });
}).listen(HPORT + 2);
/* Den låtsade Homey: samma svar som /api/manager/logic/variable, med CORS för appens prov. */
http.createServer((q, s) => {
  let b = ''; q.on('data', (d) => { b += d; }); q.on('end', () => {
    s.setHeader('Access-Control-Allow-Origin', '*'); s.setHeader('Access-Control-Allow-Headers', '*'); s.setHeader('Access-Control-Allow-Methods', '*');
    if (q.method === 'OPTIONS') { s.end(); return; }
    const id = q.url.split('/').pop(), o = b ? JSON.parse(b) : {};
    if (q.method === 'PUT') vars[id].value = o.value;
    if (q.method === 'POST') { satt(o.name, o.value); s.end(JSON.stringify(Object.values(vars).find((x) => x.name === o.name))); return; }
    s.end(JSON.stringify(id ? vars[id] : vars));
  });
}).listen(HPORT);
fs.writeFileSync(path.join(M, 'homey.js'), `module.exports={call:async({method,path,body})=>{const r=await fetch('http://127.0.0.1:${HPORT}'+path,{method,body:body&&JSON.stringify(body)});return r.json();}};`);
const env = { ...process.env, FILM_IN:path.join(M, 'in'), FILM_UT:path.join(M, 'ut'), FILM_SOCKET:path.join(M, 'ut/film.sock'), FILM_PORT:PORT, FILM_VARV:300, FILM_PROV:path.join(M, 'homey.js'), FILM_ADRESS:'https://prov.example.ts.net:8443/film', FILM_MINNE:path.join(M, 'minne'), FILM_PROV_PUSH:process.env.FILM_PROV_PUSH || `http://127.0.0.1:${HPORT + 2}/push`, FILM_TIMME:0, FILM_PAUS:600, FILM_PROV_TMDB:`http://127.0.0.1:${HPORT + 2}/3/`, ...(KVAR ? { FILM_URSPRUNG:process.env.FILM_URSPRUNG } : {}) };
const startaDel = (f) => spawn(process.execPath, [path.join(__dirname, f + '.js')], { env, stdio:'inherit' }), barn = ['gast', 'rele', 'brygga'].map(startaDel);
const slut = (k) => { barn.forEach((b) => b.kill()); fs.rmSync(M, { recursive:true, force:true }); process.exit(k); };
process.on('SIGTERM', () => slut(0)); process.on('SIGINT', () => slut(0));
const vanta = (ms) => new Promise((r) => setTimeout(r, ms));
const synk = async (kod, rader, o = {}) => { const r = await fetch('http://127.0.0.1:' + PORT + (o.vag || '/synk'), { method:o.metod || 'POST', headers:{ Authorization:'Bearer ' + kod, Origin:o.fran || 'https://mwennberg8.github.io' }, body:o.metod ? undefined : o.kropp || JSON.stringify({ rader }) }); const t = await r.text(); return { kod:r.status, cors:r.headers.get('access-control-allow-origin'), ...(t ? JSON.parse(t) : {}) }; };
let fel = 0; const prov = (namn, ok) => { console.log((ok ? 'ok   ' : 'FEL  ') + namn); if (!ok) fel++; };

if (!KVAR) (async () => {
  await vanta(1500);
  let r = await synk(KOD, {});
  prov('rätt kod släpps in som rätt person', r.kod === 200 && r.id === 'gg');
  prov('namn, andras betyg, nyckel och gemensamma tjänster följer med', r.rader['p.aa'][0] === 'Alex' && r.rader['m603.aa'][0] === 8 && r.falt.nyckel === 'provnyckel' && r.mina[0] === 'netflix');
  prov('andras Sparade, tjänster och betyg utan namn följer inte med', !r.rader['sm9.aa'] && !r.rader['j.aa'] && !r.rader['m1.0']);
  prov('bara appens adress får CORS', r.cors === 'https://mwennberg8.github.io' && !(await synk(KOD, {}, { fran:'https://ond.example' })).cors);
  prov('svaret innehåller varken koder eller deras hash', !/inbjudna/.test(JSON.stringify(r)) && !JSON.stringify(r).includes(KOD));
  prov('avstängd kod får 403', (await synk(AV, {})).kod === 403);
  prov('okänd kod får 401', (await synk('x'.repeat(43), {})).kod === 401 && (await synk('__proto__', {})).kod === 401);
  prov('andra vägar och sätt nekas', (await synk(KOD, {}, { vag:'/api' })).kod === 404 && (await synk(KOD, {}, { metod:'GET' })).kod === 405);
  r = await synk(KOD, { 'm13.gg':[9, nu, nu], 'sm14.gg':[1, nu, nu], 'j.gg':[['svt', 'max'], nu], 'm603.aa':[1, nu, nu], 'p.gg':['<img src=x onerror=alert(1)>', nu], 'm15.gg':[99, nu, nu], 'm16.gg':['8', nu, nu], 'm17.gg':[7, nu + 9e6, nu], '__proto__.gg':[1, nu, nu], 'j.zz':[['svt'], nu], 'm18.gg':[5, nu, nu, 'skräp'] });
  prov('egna rader tas emot direkt', r.rader['m13.gg'][0] === 9 && r.rader['j.gg'][0].length === 2);
  prov('andras och ogiltiga rader nekas', r.rader['m603.aa'][0] === 8 && r.rader['p.gg'][0] === 'Gäst' && !r.rader['m15.gg'] && !r.rader['m16.gg'] && !r.rader['j.zz']);
  prov('en klocka som går fel låser inte raden, och skräp följer inte med', r.rader['m17.gg'][1] <= nu + 5 && r.rader['m18.gg'].length === 3);
  await vanta(1000);
  let h = las('film_sedda_v2');
  prov('raderna kom till Homey och de andras är orörda', h['m13.gg'][0] === 9 && h['sm14.gg'][0] === 1 && h['m603.aa'][0] === 8 && h['sm9.aa'][0] === 1 && h['m1.0'][0] === 3);
  prov('adressen kom till Homey', las('film_adress_v1') === 'https://prov.example.ts.net:8443/film');
  prov('film_app_v1 är orörd', las('film_app_v1').lista.v[0] === 'm1');
  /* Tips. */
  r = await synk(KOD, { 'rm40.gg':[[['aa', nu, 'Den här!']], nu], 'bm30.gg':[nu, nu], 'rm41.aa':[[['gg', nu, 'x']], nu], 'rm42.gg':[[['aa', nu, 'x'.repeat(141)]], nu], 'rm43.gg':[[['<b>', nu, 'x']], nu], 'rm44.gg':[Array(21).fill(['aa', nu, '']), nu], 'rm45.gg':[[['aa', nu + 9e6, 'x', 'skräp']], nu], 'bm46.gg':['x', nu] });
  prov('tips till en själv syns, men inte vilka fler som fick det', JSON.stringify(r.rader['rm30.aa'][0]) === '[["gg",5,"Se den"]]');
  prov('andras tips och stängda tips syns inte', !r.rader['rm31.aa'] && !r.rader['bm32.aa'] && !JSON.stringify(r).includes('hemlig') && !fs.readFileSync(path.join(M, 'in/fran_homey.json'), 'utf8').includes('hemlig'));
  prov('egna tips tas emot, ogiltiga och andras nekas', r.rader['rm40.gg'][0][0][2] === 'Den här!' && r.rader['bm30.gg'][0] === nu && !r.rader['rm41.aa'] && !r.rader['rm42.gg'] && !r.rader['rm43.gg'] && !r.rader['rm44.gg'] && !r.rader['bm46.gg'] && r.rader['rm45.gg'][0][0].length === 3 && r.rader['rm45.gg'][0][0][1] <= nu + 5);
  await vanta(800); h = las('film_sedda_v2');
  prov('tipset kom till Homey, och hemmets tips är orörda', h['rm40.gg'][0][0][0] === 'aa' && h['rm30.aa'][0].length === 2 && h['rm31.aa']);
  /* Aviseringar. */
  const { kryptera } = require('./push.js'), { TJANSTER } = require('./tjanster.js');
  prov('krypteringen stämmer med exemplet i RFC 8291', kryptera('When I grow up, I want to be a watermelon', 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', 'BTBZMqHH6r4Tts7J_aSIgg', { privat:Buffer.from('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', 'base64url'), salt:Buffer.from('DGv6ra1nlYgDCS1FRnbzlw', 'base64url') }).toString('base64url') === 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
  const appens = /const TJANSTER = (\[[\s\S]*?\n\]);/.exec(fs.readFileSync(path.join(__dirname, '../film.js'), 'utf8')), lika = (l) => l.map((t) => [t.k, t.namn, t.id, String(t.re)].join()).join('\n');
  prov('tjänsterna är desamma som i appen', lika(require('vm').runInNewContext(appens[1])) === lika(TJANSTER));
  const { hemma:T1, gast:T2 } = TELEFONER, minne = () => JSON.parse(fs.readFileSync(path.join(M, 'minne/avis.json'), 'utf8')), ny = (ms = 1300) => vanta(ms), t1 = () => T1.fatt.splice(0), t2 = () => T2.fatt.splice(0);
  prov('den publika nyckeln kom till Homey och till den inbjudna', /^[\w-]{87}$/.test(las('film_push_v1')) && (await synk(KOD, {})).push === las('film_push_v1'));
  prov('den privata nyckeln syns inte för den öppna delen', !fs.readFileSync(path.join(M, 'in/fran_homey.json'), 'utf8').includes(minne().nycklar.privat));
  h['naaaaaaaa.aa'] = [T1.rad, nu]; h['j.aa'] = [['netflix', 'svt'], nu]; satt('film_sedda_v2', h);
  r = await synk(KOD, { 'ngggggggg.gg':[T2.rad, nu], 'nhhhhhhhh.gg':[['https://192.168.50.1/x', ...T2.rad.slice(1)], nu], 'niiiiiiii.gg':[['https://fcm.googleapis.com.ond.example/x', ...T2.rad.slice(1)], nu], 'njjjjjjjj.gg':[['https://fcm.googleapis.com@192.168.50.1/x', ...T2.rad.slice(1)], nu] });
  prov('bara webbläsarnas egna adresser tas emot, och bara ens egna enheter syns', r.rader['ngggggggg.gg'] && !r.rader['nhhhhhhhh.gg'] && !r.rader['niiiiiiii.gg'] && !r.rader['njjjjjjjj.gg'] && !r.rader['naaaaaaaa.aa']);
  await ny(); let a = t1(), b = t2();
  prov('en första avisering till varje ny enhet, och inga om gamla tips', a.length === 1 && b.length === 1 && a[0].titel === 'Aviseringarna är på' && !osignerade);
  h = las('film_sedda_v2'); h['rm50.aa'] = [[['gg', nu + 1, 'Se den']], nu + 1]; satt('film_sedda_v2', h); await ny(); b = t2();
  prov('ett tips skickas en gång, bara till mottagaren', b.length === 1 && b[0].titel === 'Alex tipsar dig om Film 50' && b[0].text === '”Se den”' && b[0].url === '#film/50' && !t1().length);
  T1.svar = 500; await synk(KOD, { 'rt51.gg':[[['aa', nu + 1, '']], nu + 1] }); await ny(); const forst = t1().length; T1.svar = 201; await ny(); a = t1();
  prov('ett tips som inte gick fram skickas igen', !forst && a.length === 1 && a[0].url === '#serie/51' && a[0].titel.startsWith('Gäst'));
  h = las('film_sedda_v2'); Object.assign(h, { 'sm60.aa':[1, nu, nu], 'sm61.aa':[1, nu, nu], 'sm62.aa':[1, nu, nu], 'm62.aa':[7, nu + 1, nu], 'sm63.gg':[1, nu, nu] }); satt('film_sedda_v2', h);
  /* En ny dag: bryggan startas om med minnet från i går. */
  const nyDag = async (dagar = 1) => { barn[2].kill(); await vanta(200); const o = minne(); o.dag = ''; o.senast -= dagar; for (const k of Object.keys(o.utbud)) for (const x of Object.keys(o.utbud[k])) o.utbud[k][x] -= dagar; fs.writeFileSync(path.join(M, 'minne/avis.json'), JSON.stringify(o)); barn[2] = startaDel('brygga'); await vanta(2000); };
  await nyDag(); prov('det som redan går att se när det sparas ger ingen avisering', !t1().length && !t2().length);
  UTBUD[60] = { flatrate:[{ provider_id:1796, provider_name:'Netflix Standard with Ads' }] }; UTBUD[61] = { flatrate:[{ provider_id:76, provider_name:'Viaplay' }], rent:[{ provider_id:8, provider_name:'Netflix' }] }; UTBUD[62] = UTBUD[63] = UTBUD[60];
  await nyDag(); a = t1(); b = t2();
  prov('en sparad titel som kommer till ens tjänst, men inte hyrfilm, sedda eller andras tjänster', a.length === 1 && a[0].titel === 'Film 60 finns nu på Netflix' && a[0].url === '#film/60' && !b.length);
  const u60 = UTBUD[60]; delete UTBUD[60]; await nyDag(); UTBUD[60] = u60; await nyDag(2); prov('en titel som saknas någon dag räknas inte som ny igen', !t1().length);
  await nyDag(40); prov('ett långt uppehåll gör inte allt nytt', !t1().length);
  UTBUD[61] = { free:[{ provider_id:493, provider_name:'SVT' }] }; h = las('film_sedda_v2'); h['sm64.aa'] = [1, nu, nu]; satt('film_sedda_v2', h); await nyDag(); t1(); delete UTBUD[61]; await nyDag(); await nyDag(20); UTBUD[61] = { free:[{ provider_id:493, provider_name:'SVT' }] }; UTBUD[64] = UTBUD[60]; await nyDag(); a = t1();
  prov('flera titlar samma dag blir en avisering', a.length === 1 && a[0].titel === '2 titlar du har sparat går att se nu' && a[0].url === '#minlista' && /SVT Play/.test(a[0].text));
  T1.svar = 410; h = las('film_sedda_v2'); h['rm52.gg'] = [[['aa', nu + 2, '']], nu + 2]; satt('film_sedda_v2', h); await ny(); T1.svar = 201;
  prov('en enhet som slutat ta emot tas bort', las('film_sedda_v2')['naaaaaaaa.aa'][0] === 0 && las('film_sedda_v2')['m603.aa'][0] === 8);
  await synk(KOD, { 'ngggggggg.gg':[0, nu + 3] }); await ny(); h = las('film_sedda_v2'); h['rm53.aa'] = [[['gg', nu + 2, '']], nu + 2]; satt('film_sedda_v2', h); await ny();
  prov('avslagna aviseringar skickas inte', !t2().length && !t1().length); h = las('film_sedda_v2');
  /* Ett betyg som sätts hemma syns, och en övertagen öppen del kan inte skriva åt andra. */
  h['m20.aa'] = [6, nu, nu]; satt('film_sedda_v2', h); await vanta(1000);
  prov('nytt betyg hemma når den inbjudna', (await synk(KOD, {})).rader['m20.aa'][0] === 6);
  fs.writeFileSync(path.join(M, 'ut/gast.json'), JSON.stringify({ rader:{ 'm603.aa':[1, nu + 5, nu], 'm21.xx':[1, nu, nu], 'm22.gg':[4, nu, nu] } })); await vanta(1000);
  h = las('film_sedda_v2'); prov('bryggan släpper bara in rader för öppna inbjudningar', h['m603.aa'][0] === 8 && !h['m21.xx'] && h['m22.gg'][0] === 4);
  prov('för stor kropp nekas', (await synk(KOD, {}, { kropp:'x'.repeat(2e6) }).catch(() => ({ kod:413 }))).kod === 413);
  prov('trasig json nekas', (await synk(KOD, {}, { kropp:'{' })).kod === 400);
  const KOD2 = crypto.randomBytes(32).toString('base64url'); satt('film_inbjudan_v1', { gg:[KOD2, 6, 1, [crypto.createHash('sha256').update(KOD).digest('hex')]] }); await vanta(1000);
  prov('ny länk gäller och den gamla är avstängd', (await synk(KOD2, {})).kod === 200 && (await synk(KOD, {})).kod === 403);
  let sista; for (let i = 0; i < 30; i++) sista = (await synk('y'.repeat(43), {})).kod;
  prov('upprepade felförsök stoppas, rätt kod fungerar ändå', sista === 429 && (await synk(KOD2, {})).kod === 200);
  satt('film_inbjudan_v1', { gg:[KOD2, 7, 0] }); await vanta(1000);
  prov('avstängd: 403, och inga betyg eller nycklar ligger kvar i den öppna delen', (await synk(KOD2, {})).kod === 403 && !/provnyckel|Alex/.test(fs.readFileSync(path.join(M, 'in/fran_homey.json'), 'utf8')));
  console.log(fel ? fel + ' FEL' : 'allt ok'); slut(fel ? 1 : 0);
})();
