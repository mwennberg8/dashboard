'use strict';
/* Film & Serier: jobbet på insidan. Flyttar uppgifter mellan Homey (Gottskär) och
   gast.js, som är den del inbjudna når. Har ingen öppen port.

     Homey film_inbjudan_v1 + film_sedda_v2 + film_app_v1  ->  IN/fran_homey.json
     UT/gast.json (det inbjudna skickat, kontrolleras igen)  ->  Homey film_sedda_v2
     adressen utifrån                                        ->  Homey film_adress_v1
     den publika nyckeln för aviseringar                     ->  Homey film_push_v1

   Använder Homey CLI:ns inloggning, som backupen. Skriver bara de tre variablerna ovan.
   Skickar också aviseringarna, se avis.js. */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { RAD, rad, egna, nyare, synlig } = require('./rader.js'), avis = require('./avis.js');

const IN = process.env.FILM_IN || '/in', UT = process.env.FILM_UT || '/ut', ADRESS = process.env.FILM_ADRESS || '';
const HOMEY_ID = process.env.HOMEY_ID || '65ae5b626f8c3918be8a18e2';
const VARV = Number(process.env.FILM_VARV) || 20000;
const VAG = '/api/manager/logic/variable/';
const logga = (t) => console.log(new Date().toISOString() + ' ' + t);
const PUSHNYCKEL = avis.starta(logga);

async function anslut() {
  if (process.env.FILM_PROV) return require(process.env.FILM_PROV);
  const AthomApi = require(path.join(process.env.HOMEY_CLI_DIR || '/homey', 'lib/AthomApi.js'));
  const h = (await new AthomApi().getHomeys({ local:false })).find((x) => x.id === HOMEY_ID);
  if (!h) throw new Error('Homey finns inte på kontot');
  return h.authenticate({ strategy:['localSecure', 'local', 'remoteForwarded', 'cloud'] });
}

let api = null, id = {}, senast = '';
async function hittaVariabler() {
  const alla = Object.values(await api.call({ method:'GET', path:VAG }));
  id = {}; for (const v of alla) if (/^film_(sedda_v2|app_v1|inbjudan_v1|adress_v1|push_v1)$/.test(v.name)) id[v.name] = v.id;
}
async function las(namn) {
  if (!id[namn]) return {};
  const v = await api.call({ method:'GET', path:VAG + id[namn] });
  const o = JSON.parse(v.value || '{}'); if (!o || typeof o !== 'object') throw new Error(namn + ' går inte att läsa'); return o;
}
async function skrivVar(namn, value) {
  if (id[namn]) await api.call({ method:'PUT', path:VAG + id[namn], body:{ value } });
  else id[namn] = (await api.call({ method:'POST', path:VAG, body:{ name:namn, type:'string', value } })).id;
}

let varv = 0;
async function varvet() {
  /* Variabeln med inbjudningar skapas av appen, så den letas upp då och då. */
  if (varv++ % 180 === 0 || !id.film_sedda_v2 || (!id.film_inbjudan_v1 && varv % 2)) await hittaVariabler();
  if (!id.film_sedda_v2) return;
  const [inbjudan, app] = [await las('film_inbjudan_v1'), await las('film_app_v1')];
  let sedda = await las('film_sedda_v2');

  /* Bara rader som tillhör någon med en öppen inbjudan får in i Homey. */
  const inbjudna = {}, oppna = [];
  for (const pid of Object.keys(inbjudan)) {
    const r = inbjudan[pid]; if (!/^[a-z0-9]{1,12}$/.test(pid) || !Array.isArray(r) || typeof r[0] !== 'string' || r[0].length < 40) continue;
    inbjudna[crypto.createHash('sha256').update(r[0]).digest('hex')] = { id:pid, pa:!!r[2] }; if (r[2]) oppna.push(pid);
    for (const gammal of Array.isArray(r[3]) ? r[3] : []) if (/^[0-9a-f]{64}$/.test(gammal) && !inbjudna[gammal]) inbjudna[gammal] = { id:pid, pa:false };
  }
  let g = {}; try { g = JSON.parse(fs.readFileSync(path.join(UT, 'gast.json'), 'utf8')).rader; } catch (e) {}
  const nu = Math.floor(Date.now() / 1000), in_ = Object.assign({}, ...oppna.map((p) => egna(g, p, nu)));
  if (Object.keys(nyare(sedda, in_)).length) {
    sedda = await las('film_sedda_v2');   // så nära skrivningen som möjligt: telefonerna skriver också
    const nya = nyare(sedda, in_), n = Object.keys(nya).length;
    if (n) { Object.assign(sedda, nya); await skrivVar('film_sedda_v2', JSON.stringify(sedda)); logga(n + ' rader till Homey'); }
  }

  /* Den öppna delen får inte mer än den behöver: de andras betyg och namn och tipsen till
     de inbjudna, men inte de andras listor och tjänster. */
  const rader = {};
  for (const k of Object.keys(sedda)) { const m = RAD.exec(k); const v = m && m[2] !== '0' ? synlig(k, sedda[k], oppna) : null; if (v) rader[k] = v; }
  const v = (f) => (app[f] && app[f].v) || '';
  const text = JSON.stringify(oppna.length ? { inbjudna, rader, falt:{ nyckel:v('nyckel'), prisnyckel:v('prisnyckel'), imdbnyckel:v('imdbnyckel') }, mina:v('mina') || [], push:PUSHNYCKEL } : { inbjudna, rader:{}, falt:{}, mina:[] });
  if (text !== senast) { const f = path.join(IN, 'fran_homey.json'); fs.writeFileSync(f + '.ny', text, { mode:0o640 }); fs.renameSync(f + '.ny', f); senast = text; }

  if (varv % 180 === 1) for (const [namn, varde] of [['film_adress_v1', ADRESS], ['film_push_v1', PUSHNYCKEL]]) {
    if (!varde) continue;
    const har = id[namn] ? (await api.call({ method:'GET', path:VAG + id[namn] })).value : '';
    if (har !== varde) { await skrivVar(namn, varde); logga(namn + ' lades i Homey'); }
  }
  avisera(sedda, inbjudan, app);
}
/* Vid sidan av varvet, så att en seg filmdatabas inte försenar betygen. */
let aviserar = false;
async function avisera(sedda, inbjudan, app) {
  if (aviserar || !PUSHNYCKEL) return; aviserar = true;
  try {
    /* Raderna från telefonerna hemma har inte gått genom gast.js och kontrolleras här. */
    const nu = Math.floor(Date.now() / 1000), rena = {};
    for (const k of Object.keys(sedda)) { const v = k[0] === 'n' ? rad(k, sedda[k], nu) : sedda[k]; if (Array.isArray(v)) rena[k] = v; }
    const borta = await avis.kor(rena, inbjudan, app, logga); if (!borta.length) return;
    const nya = await las('film_sedda_v2'); let n = 0;
    for (const [k, innehall] of borta) if (nya[k] && JSON.stringify(nya[k][0]) === innehall) { nya[k] = [0, Math.max(nu, nya[k][1] + 1)]; n++; }
    if (n) { await skrivVar('film_sedda_v2', JSON.stringify(nya)); logga(n + ' enheter har slutat ta emot aviseringar'); }
  } catch (e) { logga('FEL aviseringar: ' + (e && e.message)); } finally { aviserar = false; }
}

(async () => {
  let fel = 0;
  for (;;) {
    try {
      if (!api) { api = await anslut(); id = {}; varv = 0; logga('ansluten till Homey'); }
      await varvet(); fel = 0;
    } catch (e) {
      /* Längre och längre paus, så att en trasig inloggning inte provas om och om igen. */
      if (++fel === 1 || fel % 10 === 0) logga('FEL ' + (e && e.message));
      if (fel >= 5) api = null; id = {};
    }
    await new Promise((r) => setTimeout(r, fel ? Math.min(6e5, VARV * 2 ** Math.min(fel, 5)) : VARV));
  }
})();
for (const x of ['SIGTERM', 'SIGINT']) process.on(x, () => process.exit(0));
