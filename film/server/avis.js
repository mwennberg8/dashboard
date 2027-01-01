'use strict';
/* Film & Serier: aviseringar till telefonerna. Körs av brygga.js efter varje varv.

   - Ett nytt tips skickas direkt.
   - En gång om dagen, klockan 17, jämförs var de sparade titlarna går att se med hur det var
     förut. Har en titel kommit till en tjänst som personen har får hen veta det.
   - En enhet som just slagit på aviseringar får en första, så att man ser att det fungerar.

   Enheterna står i film_sedda_v2 som 'n<enhet>.<person>' : [[adress, nyckel, hemlighet], ändrad],
   eller 0 i stället för listan när det är avslaget. Det som ska kommas ihåg, och den privata
   nyckeln, ligger i mappen MINNE som bara bryggan ser. */
const fs = require('fs'), path = require('path');
const { nyttNyckelpar, skicka } = require('./push.js'), { tjanst } = require('./tjanster.js');

const MINNE = process.env.FILM_MINNE || '/minne', FIL = path.join(MINNE, 'avis.json');
const TMDB = process.env.FILM_PROV_TMDB || 'https://api.themoviedb.org/3/', TIMME = Number(process.env.FILM_TIMME || 17);
const PAUS = Number(process.env.FILM_PAUS) || 3e5;
const DYGN = 86400, KVAR = 14, MAX_ENHETER = 10;   // KVAR: dagar en titel får saknas hos en tjänst utan att räknas som ny igen

let m = null, skrivet = '';
/* Den publika nyckeln, eller '' när mappen saknas. Då är aviseringarna avstängda. */
function starta(logga) {
  try {
    try { m = JSON.parse(fs.readFileSync(FIL, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; m = { nycklar:nyttNyckelpar() }; spara(); logga('ny nyckel för aviseringar'); }
    return m.nycklar.publik;
  } catch (e) { m = null; logga('aviseringar är av: ' + e.message); return ''; }
}
function spara() {
  const t = JSON.stringify(m); if (t === skrivet) return;
  fs.writeFileSync(FIL + '.ny', t, { mode:0o600 }); fs.renameSync(FIL + '.ny', FIL); skrivet = t;
}

async function tmdb(nyckel, vag) {
  const kort = /^[0-9a-f]{32}$/i.test(nyckel), url = TMDB + vag + (vag.includes('?') ? '&' : '?') + (kort ? 'api_key=' + nyckel : '');
  const r = await fetch(url, { headers:{ accept:'application/json', ...(kort ? {} : { Authorization:'Bearer ' + nyckel }) }, signal:AbortSignal.timeout(12000) });
  if (!r.ok) throw Object.assign(new Error('TMDB svarade ' + r.status), { status:r.status }); return r.json();
}
const vagen = (k) => (k[0] === 't' ? 'tv/' : 'movie/') + k.slice(1), sidan = (k) => '#' + (k[0] === 't' ? 'serie' : 'film') + '/' + k.slice(1);
async function titel(nyckel, k) {
  try { const t = await tmdb(nyckel, vagen(k) + '?language=sv-SE'); return { namn:String(t.title || t.name || ''), bild:/^\/[\w.-]+$/.test(t.backdrop_path || '') ? 'https://image.tmdb.org/t/p/w780' + t.backdrop_path : '' }; } catch (e) { return { namn:'', bild:'' }; }
}

/* Enheterna som ska ha aviseringar: { person: [rad, …] }. En avstängd länk stänger också av dem. */
function enheter(sedda, inbjudan) {
  const ut = {};
  for (const n of Object.keys(sedda)) {
    const x = /^n[a-z0-9]{8}\.([a-z0-9]{1,12})$/.exec(n), p = x && sedda['p.' + x[1]], l = x && inbjudan[x[1]];
    if (x && Array.isArray(sedda[n][0]) && p && p[0] && !(Array.isArray(l) && !l[2])) (ut[x[1]] = ut[x[1]] || []).push(n);
  }
  for (const p of Object.keys(ut)) ut[p] = ut[p].sort((a, b) => sedda[b][1] - sedda[a][1]).slice(0, MAX_ENHETER);
  return ut;
}
/* Samma regel som arSparad i film.js: ett nyare betyg flyttar titeln till Sedda. */
function sparade(sedda, p) {
  return Object.keys(sedda).filter((n) => /^s[mt]\d+\./.test(n) && n.endsWith('.' + p)).filter((n) => { const s = sedda[n], b = sedda[n.slice(1)]; return Number(s[0]) > 0 && !(b && Number(b[0]) > 0 && b[1] >= s[1]); }).map((n) => n.slice(1).split('.')[0]);
}

const iKo = (rader, d) => { const t = Math.floor(Date.now() / 1000); for (const rad of rader || []) m.ko.push({ rad, t, d }); };

async function nyaTips(sedda, vilka, nyckel, nu) {
  const fore = m.tips, tips = {};
  for (const n of Object.keys(sedda)) {
    const x = /^r([mt]\d+)\.([a-z0-9]+)$/.exec(n); if (!x || !Array.isArray(sedda[n][0])) continue;
    for (const y of sedda[n][0]) {
      if (!Array.isArray(y)) continue;
      const [till, tid, text] = y, k = x[1], marke = k + '.' + x[2] + '.' + till; tips[marke] = tid;
      if (!fore || fore[marke] >= tid || tid < nu - 2 * DYGN || !vilka[till] || till === x[2]) continue;
      const fran = sedda['p.' + x[2]], stangt = sedda['b' + k + '.' + till], b = sedda[k + '.' + till];
      if (!fran || !fran[0] || (stangt && stangt[0] >= tid) || (b && Number(b[0]) > 0 && b[1] >= tid)) continue;
      const t = await titel(nyckel, k);
      iKo(vilka[till], { titel:fran[0] + ' tipsar dig' + (t.namn ? ' om ' + t.namn : ''), text:text ? '”' + text + '”' : 'Tryck för att läsa mer.', url:sidan(k), bild:t.bild, marke:'tips-' + k });
    }
  }
  /* En gammal sida kan skriva över raderna en stund. Det redan skickade glöms därför inte direkt. */
  m.tips = fore ? Object.fromEntries(Object.entries({ ...fore, ...tips }).filter(([x, t]) => x in tips || t > nu - 3 * DYGN)) : tips;
}

async function nyaPaTjanst(sedda, vilka, app, nyckel, dag, logga) {
  const mina = (p) => { const j = sedda['j.' + p], g = app.mina && app.mina.v; return j && Array.isArray(j[0]) ? j[0] : Array.isArray(g) ? g : []; };
  const listor = Object.fromEntries(Object.keys(vilka).map((p) => [p, sparade(sedda, p)])), alla = [...new Set(Object.values(listor).flat())];
  /* Räknas från förra kontrollen, så att ett långt uppehåll inte gör allt nytt. */
  const traffar = {}, grans = (m.senast || dag) - KVAR; let hamtade = 0, felet = null;
  m.utbud = Object.fromEntries(Object.entries(m.utbud).filter(([k]) => alla.includes(k)));
  for (const k of alla) {
    let se; try { se = ((await tmdb(nyckel, vagen(k) + '/watch/providers')).results || {}).SE || {}; hamtade++; } catch (e) { felet = e; if (e.status === 404) { hamtade++; continue; } if (e.status === 401 || !hamtade) break; continue; }
    const fore = m.utbud[k], finns = new Map([...(se.flatrate || []), ...(se.free || []), ...(se.ads || [])].map(tjanst));
    const nyss = (x) => !!fore && fore[x] >= grans;
    /* Första gången en titel ses finns inget att jämföra med. */
    if (fore) for (const p of Object.keys(listor)) {
      const har = mina(p), nya = [...finns.keys()].filter((x) => har.includes(x) && !nyss(x));
      if (nya.length && listor[p].includes(k) && !har.some(nyss)) (traffar[p] = traffar[p] || []).push([k, finns.get(nya[0])]);
    }
    m.utbud[k] = Object.fromEntries([...Object.entries(fore || {}).filter(([, d]) => d >= grans), ...[...finns.keys()].map((x) => [x, dag])]);
  }
  for (const p of Object.keys(traffar)) {
    const l = traffar[p], t = await Promise.all(l.slice(0, 4).map(([k]) => titel(nyckel, k)));
    if (l.length === 1) iKo(vilka[p], { titel:(t[0].namn || 'En titel du har sparat') + ' finns nu på ' + l[0][1], text:'Den ligger i din lista Sparade.', url:sidan(l[0][0]), bild:t[0].bild, marke:'ny-' + l[0][0] });
    else iKo(vilka[p], { titel:l.length + ' titlar du har sparat går att se nu', text:t.map((x, i) => (x.namn || 'En titel') + ' på ' + l[i][1]).join(', ') + (l.length > 4 ? ' och ' + (l.length - 4) + ' till' : '') + '.', url:'#minlista', bild:t[0].bild, marke:'nya' });
  }
  if (alla.length) logga('sparade titlar: ' + hamtade + ' av ' + alla.length + ' kontrollerade, ' + Object.values(traffar).flat().length + ' nya på någons tjänst' + (felet ? ' (' + felet.message + ')' : ''));
  return hamtade > 0 || !alla.length || (!!felet && felet.status === 401);
}

/* Skickar det som står i kö. Ger raderna som inte längre går att nå. */
async function skickaKon(sedda, nu, logga) {
  const borta = new Set(), kvar = [], ko = m.ko; let antal = 0;
  if (Date.now() < (m.paus || 0)) return [];
  m.ko = []; m.paus = 0;
  for (const x of ko) {
    const s = sedda[x.rad]; if (!s || !Array.isArray(s[0]) || borta.has(x.rad) || x.t < nu - 2 * DYGN) continue;
    let r; try { r = await skicka(m.nycklar, s[0], x.d); } catch (e) { r = 'fel ' + (e.cause && e.cause.code || e.name); }
    if (r === 'ok') antal++; else if (r === 'borta') borta.add(x.rad); else { kvar.push(x); m.paus = Date.now() + PAUS; logga('avisering: ' + r + ', försöker igen senare'); }
  }
  m.ko = [...kvar, ...m.ko].slice(-200); if (antal) logga(antal + (antal === 1 ? ' avisering skickad' : ' aviseringar skickade'));
  return [...borta].map((n) => [n, JSON.stringify(sedda[n][0])]);
}

/* Ett varv. Ger [[rad, dess innehåll], …] för enheter som inte finns kvar. */
async function kor(sedda, inbjudan, app, logga) {
  if (!m) return [];
  const nu = Math.floor(Date.now() / 1000), vilka = enheter(sedda, inbjudan), nyckel = (app.nyckel && app.nyckel.v) || '';
  m.ko = m.ko || []; m.utbud = m.utbud || {}; m.halsad = m.halsad || [];
  m.halsad = m.halsad.filter((n) => !sedda[n] || Array.isArray(sedda[n][0]));
  for (const n of Object.values(vilka).flat()) if (!m.halsad.includes(n)) { m.halsad.push(n); iKo([n], { titel:'Aviseringarna är på', text:'Du får veta när någon tipsar dig, och när något du har sparat kommer till en av dina tjänster.', url:'#', marke:'pa' }); }
  await nyaTips(sedda, vilka, nyckel, nu);
  const d = new Date(), idag = d.toLocaleDateString('sv-SE', { timeZone:'Europe/Stockholm' }), timme = Number(d.toLocaleTimeString('sv-SE', { timeZone:'Europe/Stockholm', hour:'2-digit' }).slice(0, 2));
  if (nyckel && m.dag !== idag && timme >= TIMME && Date.now() >= (m.igen || 0)) {
    if (await nyaPaTjanst(sedda, vilka, app, nyckel, Math.floor(Date.parse(idag) / 864e5), logga)) { m.dag = idag; m.senast = Math.floor(Date.parse(idag) / 864e5); m.igen = 0; } else m.igen = Date.now() + 18e5;
  }
  spara();   // före utskicket, så att inget skickas två gånger om bryggan startar om
  const borta = await skickaKon(sedda, nu, logga); spara(); return borta;
}
module.exports = { starta, kor };
