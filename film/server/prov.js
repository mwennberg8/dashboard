'use strict';
/* node prov.js [--kvar]: gast, rele och brygga mot en låtsad Homey. Med --kvar står de kvar för appens prov. */
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), crypto = require('crypto'), { spawn } = require('child_process');
const M = fs.mkdtempSync(path.join(os.tmpdir(), 'film-')), HPORT = Number(process.env.PROV_PORT) || 8790, PORT = HPORT + 1, KVAR = process.argv.includes('--kvar');
for (const m of ['in', 'ut']) fs.mkdirSync(path.join(M, m));
const nu = Math.floor(Date.now() / 1000), KOD = crypto.randomBytes(32).toString('base64url'), AV = crypto.randomBytes(32).toString('base64url');
const vars = {};
const satt = (namn, o) => { const v = Object.values(vars).find((x) => x.name === namn), id = v ? v.id : crypto.randomUUID(); vars[id] = { id, name:namn, type:'string', value:typeof o === 'string' ? o : JSON.stringify(o) }; };
const las = (namn) => { const v = Object.values(vars).find((x) => x.name === namn); return v && (v.value[0] === '{' ? JSON.parse(v.value) : v.value); };
satt('film_app_v1', { nyckel:{ v:'provnyckel', t:1 }, mina:{ v:['netflix'], t:1 }, lista:{ v:['m1'], t:1 } });
satt('film_sedda_v2', { 'p.aa':['Alex', 5], 'p.gg':['Gäst', 5], 'p.xx':['Stängd', 5], 'm603.aa':[8, 5, 5], 'sm9.aa':[1, 5, 5], 'j.aa':[['svt'], 5], 'm1.0':[3, 1, 1],
  'rm30.aa':[[['gg', 5, 'Se den'], ['xx', 5, 'hemlig hälsning']], 5], 'rm31.aa':[[['xx', 5, 'hemlig hälsning']], 5], 'bm32.aa':[5, 5] });
if (!KVAR) satt('film_inbjudan_v1', { gg:[KOD, 5, 1], xx:[AV, 5, 0] });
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
const env = { ...process.env, FILM_IN:path.join(M, 'in'), FILM_UT:path.join(M, 'ut'), FILM_SOCKET:path.join(M, 'ut/film.sock'), FILM_PORT:PORT, FILM_VARV:300, FILM_PROV:path.join(M, 'homey.js'), FILM_ADRESS:'https://prov.example.ts.net:8443/film', ...(KVAR ? { FILM_URSPRUNG:process.env.FILM_URSPRUNG } : {}) };
const barn = ['gast', 'rele', 'brygga'].map((f) => spawn(process.execPath, [path.join(__dirname, f + '.js')], { env, stdio:'inherit' }));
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
