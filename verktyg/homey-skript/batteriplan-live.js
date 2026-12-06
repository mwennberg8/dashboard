// batteriplan-1.3.3.js
// DYGNSPLANEN FÖR HUSBATTERIET (Markus 2026-11-13). Körs var 1:e minut som
// HomeyScript från advanced flowet "Energi · batteriplan (kod)".
//
// 1.0.0 ÄR PROVLÄGE: planen räknas och visas i dashboarden (Kostnad & pris),
// men STYR INGENTING (STYR = false). Sparplanen (sparaigen) och energistyr
// gör som förut. När planen sett rimlig ut några dygn kopplas styrningen på.
//
// VARJE TIMME (och när priserna, laddnivån eller förbrukningen ändras) räknas
// det billigaste schemat för alla timmar med kända priser – idag, och efter
// ca 13:00 även imorgon. Varje timme får ett av tre lägen:
//   ladda  – Ladda max från nätet (så fort batteriet klarar vid sin temperatur)
//   spara  – ingen urladdning (huset tar från nätet, solen får ladda)
//   ur     – normal drift: batteriet täcker huset, högst UR_KW
// Kostnaden är det huset köper: (pris + PASLAG) per kWh, plus SLITAGE per kWh
// som laddas från nätet. Verkningsgrad ETA åt varje håll (0,89² ≈ 0,79 runtur,
// som sparaigen). Det som finns kvar i batteriet när priserna tar slut värderas
// till 90 % av horisontens snittpris – annars skulle planen tömma batteriet
// precis innan morgondagens priser är kända.
// Metoden är dynamisk programmering över laddnivån i steg om STEG_KWH: den
// hittar det verkligt billigaste schemat, inte bara "spara till nästa dyra".
//
// HUSETS FÖRBRUKNING per timme lärs här: husets last (Förbrukning) minus
// bilens laddning, som ett glidande medel per timme, separat för vardag och
// helg (startvärden från vecka 45). Billaddning planeras inte – den är din.
//
// LADDTAKTEN beror på batteriets temperatur (BMS:en begränsar i kyla: 8 °C
// ~0,4 kW, 15 °C ~2,6 kW, uppmätt 4–5 nov). Uppmätt takt i Ladda max lärs
// också och vägs in när den är färsk.
//
// UT: Logic-variabeln battplan = {v:1, at, styr, soc, kap, laddKw, h:[[t0, läge,
// pris, lastKw, socSlut], …], vinst}. Läser bara, utom battplan.
// SOLEN räknas inte än (november). Före våren behöver planen en solprognos.
//
// 1.1.0 (2026-11-14): planen minns sina beslut. battplan.f = [[ms, läge], …] är
// de senaste 48 timmarnas lägesbyten för innevarande timme, så dashboarden kan
// visa gårdagens plan i prisgrafen bredvid hur batteriet faktiskt gick.
//
// 1.2.0 (2026-11-15): planen hoppade mellan ladda och spara/ur var 6:e minut
// (88 byten på ett dygn). Orsak: laddnivån avrundades till steg om STEG_KWH,
// och det batteriet hinner ladda under resten av timmen (laddKw × kvarvarande
// del) avrundades ibland upp ett helt steg och ibland till noll. Nu
// interpoleras värdet mellan stegen, valet görs på den verkliga laddnivån, och
// innevarande timmes läge byts bara om det nya är minst TROG_KR billigare.
//
// 1.3.0 (2026-11-21): PLANEN STYR NÄR AUTO ÄR PÅ. Dashboardens Auto-knapp
// skriver Logic-variabeln battplan_auto (1 = på). Då styr planen batteriet
// varje minut efter innevarande timmes läge, med samma flöden som
// energistyrningen: ladda → Ladda max, spara → spara, ur → normal drift.
//   * DITT GÅR FÖRE: en bokning framåt (battladd_start, battladd_spara eller
//     battladd_stopp – Spara-knappen, Ladda med spara efteråt, laddregeln) eller
//     ett Ladda max som du själv startat (battladd_kalla = manuell ladda, eller
//     läge 4/3 utan battladd_max). Planen rör inget så länge; när bokningen är
//     slut tar planen över igen.
//   * BILVAKTEN GÅR FÖRE: laddar bilen (≥ 1 kW) och planen vill köra ur rör
//     planen inget – batteriet ska inte laddas ur i bilen.
//   * Enheten Automatik av: planen styr inget. Auto av: står planen i ladda
//     eller spara skickas normal drift en gång.
//   * Ett kommando som inte syns i registren skickas igen efter IGEN_MS, högst
//     IGEN_MAX gånger; spara och ladda förnyas var FORNYA_MS (växelriktaren
//     släpper fjärrkommandon efter 6 h). Fullt batteri (≥ FULL_SOC) laddas inte.
//   * Varje kommando sparas med sitt skäl i es_hand_batteriplan (tidslinjen).
//   * battplan får styr (styr just nu), auto och man (vad som går före).

'use strict';

// 1.3.1 (2026-11-29): laddtakten lärs inte medan energistyrningens batterivakt
//   (3.23.0) har sänkt laddeffekten för bilen eller säkringen (global es_batt).
// 1.3.2 (2026-11-29): inte heller under Ladda max-flödets mjukstart (laddgränsen
//   under 5 kW, energistyr 3.24.0).
// 1.3.3 (2026-12-06): LADDA TILL 100 % (Markus). Förut bytte planen ladda mot
//   spara vid 98 %, och batteriet stod på 98 % varje natt sedan 25 nov. Nu två
//   gränser: en NY laddning startar bara under FULL_SOC (98 %), men en laddning
//   som redan pågår (planens senaste kommando var ladda) fortsätter till
//   TOPP_SOC (100 %) – ingen pendling runt gränsen. Når batteriet aldrig 100 %
//   (kyla, BMS) räknas det som fullt när det stått på minst STILLA_SOC och
//   laddat under STILLA_W i STILLA_MS – men inte medan batterivakten eller
//   mjukstarten håller nere effekten. Laddtakten lärs inte över LAR_MAX_SOC:
//   sista biten mot 100 % går långsamt och skulle dra ner den inlärda takten.
const VERSION = '1.3.3';
const MODBUS = '438aa2c6-7413-4b1e-9e9a-ec66ed54baff';
const HUSBATT = '331c4824-2fc0-4ebb-90e3-2c6591bba254';
const FORBRUKNING = 'f01cb4ed-5f43-4e19-84b1-6bcec40e1049';
const LADDBOX = '760b8980-64e5-4321-a03c-8f15cf7864bc';
const AUTO = '40ec296b-6e13-4abc-998b-e2242ba23f6e';        // enheten Automatik – huvudbrytaren
const FLOW_PA = '565bae12-d675-4bc6-93b4-d3a03edc7af2';     // Batteri · ladda max 5000 W
const FLOW_SPARA = '9d41e63b-eec8-4673-a304-f74521f356b0';  // Batteri · spara (ingen urladdning)
const FLOW_NORMAL = '0e9598ed-9c6b-4a94-9869-5c3d5c69bb39'; // Batteri · normal drift
const VAR_AUTO = 'battplan_auto';    // 1.3.0: 1 = planen styr (dashboardens Auto)
const IGEN_MS = 4 * 60000;           // läget syns inte i registren → nytt försök
const IGEN_MAX = 3;
const FORNYA_MS = 5 * 3600000;       // förnya spara/ladda (växelriktaren släpper efter 6 h)
const BIL_W = 1000;                  // bilen laddar (som bilvakten)
const FULL_SOC = 98;                 // så här fullt startas ingen ny laddning
const TOPP_SOC = 100;                // 1.3.3: en pågående laddning fortsätter hit
const STILLA_SOC = 99;               // 1.3.3: …eller tills den stannat här:
const STILLA_W = 300;                //   laddar under så här mycket
const STILLA_MS = 10 * 60000;        //   så här länge
const LAR_MAX_SOC = 95;              // 1.3.3: laddtakten lärs inte över detta
const VAR_UT = 'battplan';
const PASLAG = 0.70;                 // kr/kWh utöver tibber_pris (som sparaigen)
const ETA = 0.89;                    // verkningsgrad per håll
const SLITAGE = 0.30;                // kr per kWh laddad från nätet (som sparaigen 1.6.0)
const UR_KW = 4.0;                   // uppmätt urladdning 3,9–4 kW
const MIN_SOC = 5;                   // % – växelriktarens golv ("tomt" vid 5 %)
const KAP_RESERV = 24.1;             // kWh om Modbus inte svarar
const STEG_KWH = 0.25;
const SLUTVARDE = 0.9;
const LAST_START = [3.4, 3.2, 3.2, 3.2, 3.1, 3.2, 3.2, 3.4, 3.7, 3.9, 3.5, 3.4, 3.7, 3.8, 3.9, 3.9, 3.6, 3.6, 3.7, 3.8, 3.8, 3.8, 3.6, 3.5];
const LAST_ALFA = 0.2;               // vikt för senaste timmen i medlet
const OMRAKNA_MS = 5 * 60000;        // räkna om minst så här ofta
const SKRIV_MS = 15 * 60000;         // skriv battplan minst så här ofta (annars bara vid ändring)
const HIST_MS = 48 * 3600000;        // 1.1.0: så länge lägesbytena sparas
const TROG_KR = 0.25;                // 1.2.0: byt innevarande timmes läge bara om det sparar så här mycket

/* ===== TID OCH PRISER ===== */
function svDag(ms) {
  const q = {};
  for (const p of new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', weekday: 'short', hourCycle: 'h23' }).formatToParts(new Date(ms))) q[p.type] = p.value;
  return { y: +q.year, m: +q.month, d: +q.day, h: +q.hour, vd: q.weekday };
}
function svKlMs(y, m, d, h) {
  const off = (ms) => {
    const q = {};
    for (const p of new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms))) q[p.type] = p.value;
    return Date.UTC(+q.year, +q.month - 1, +q.day, +q.hour, +q.minute, +q.second) - Math.floor(ms / 1000) * 1000;
  };
  const vagg = Date.UTC(y, m - 1, d, h, 0, 0);
  return vagg - off(vagg - off(vagg));
}
const helg = (ms) => /^(lör|sön)/i.test(svDag(ms).vd);
/* Timpriser från och med innevarande timme: [{t0, kr}], kvartar som timmedel. */
function prisTimmar(prisJ, nu) {
  if (!prisJ || typeof prisJ !== 'object' || !prisJ.d) return [];
  const d0 = svDag(nu), d1 = svDag(svKlMs(d0.y, d0.m, d0.d, 12) + 24 * 3600000);
  const nyck = (d) => d.y + '-' + String(d.m).padStart(2, '0') + '-' + String(d.d).padStart(2, '0');
  const ut = [];
  [d0, d1].forEach((d) => {
    const rad = prisJ.d[nyck(d)];
    if (!Array.isArray(rad)) return;
    const steg = rad.length > 48 ? 0.25 : 1, sum = {}, n = {};
    const mid = svKlMs(d.y, d.m, d.d, 0), antal = Math.round(rad.length * steg);
    rad.forEach((v, i) => {
      if (typeof v !== 'number' || !Number.isFinite(v)) return;
      const h = Math.floor(i * steg); if (h >= antal || h > 24) return;
      sum[h] = (sum[h] || 0) + v; n[h] = (n[h] || 0) + 1;
    });
    for (let h = 0; h < 25; h++) if (n[h]) ut.push({ t0: mid + h * 3600000, kr: sum[h] / n[h] });
  });
  return ut.sort((a, b) => a.t0 - b.t0).filter((t) => t.t0 + 3600000 > nu);
}
/* Laddtakt (kW från nätet) vid batteriets temperatur, ev. vägd med uppmätt. */
function laddTakt(temp, lard) {
  let m = 1.9;
  if (Number.isFinite(temp)) m = Math.max(0.4, Math.min(2.5, 0.4 + (temp - 8) * (2.2 / 7)));
  if (lard && Number.isFinite(lard.kw) && lard.kw > 0.2) m = (m + Math.min(2.6, lard.kw)) / 2;
  return Math.round(m * 100) / 100;
}

/* ===== PLANEN – ren funktion =====
   x = { nu, tim: [{t0, kr}], last: [kW per timme], socKwh, maxKwh, laddKw, forra }.
   forra = läget som gäller för innevarande timme sedan förra beräkningen (eller null).
   Returnerar { h: [[t0, läge, kr, lastKw, socSlutKwh]], vinst } eller null. */
function planera(x) {
  const H = x.tim.length; if (!H) return null;
  const NS = Math.round(x.maxKwh / STEG_KWH) + 1;
  const del = (i) => (i === 0 ? Math.max(0.05, (x.tim[0].t0 + 3600000 - x.nu) / 3600000) : 1);
  const steg = (soc, i, a) => {
    const f = del(i), L = x.last[i] * f, allt = x.tim[i].kr + PASLAG;
    if (a === 'ladda') { const in_ = Math.min(x.laddKw * f * ETA, x.maxKwh - soc); const ac = in_ / ETA; return { soc: soc + in_, kost: (L + ac) * allt + ac * SLITAGE }; }
    if (a === 'spara') return { soc, kost: L * allt };
    const d = Math.min(L, UR_KW * f, soc * ETA); return { soc: soc - d / ETA, kost: (L - d) * allt };
  };
  /* 1.2.0: värdet vid en godtycklig laddnivå – linjärt mellan stegen, så att en
     liten laddning ger lite värde i stället för noll eller ett helt steg. */
  const vid = (V, soc) => {
    const p = Math.max(0, Math.min(NS - 1, soc / STEG_KWH)), i0 = Math.floor(p), i1 = Math.min(NS - 1, i0 + 1), f = p - i0;
    return V[i0] * (1 - f) + V[i1] * f;
  };
  const medel = x.tim.reduce((a, t) => a + t.kr, 0) / H;
  const vEnd = ETA * (medel + PASLAG) * SLUTVARDE;
  const Vs = new Array(H + 1);
  Vs[H] = new Array(NS).fill(0).map((_, s) => -s * STEG_KWH * vEnd);
  const LAGEN = ['ur', 'spara', 'ladda'];   // vid lika: ur före spara före ladda
  const basta = (soc, i, V) => {
    let best = Infinity, ba = 'spara'; const q = {};
    for (const a of LAGEN) { const r = steg(soc, i, a); const c = r.kost + vid(V, r.soc); q[a] = c; if (c < best - 1e-6) { best = c; ba = a; } }
    return { a: ba, c: best, q };
  };
  for (let i = H - 1; i >= 1; i--) {
    const V = Vs[i + 1], nyV = new Array(NS);
    for (let s = 0; s < NS; s++) nyV[s] = basta(s * STEG_KWH, i, V).c;
    Vs[i] = nyV;
  }
  /* Spela upp planen från nuvarande laddnivå – varje val görs på den verkliga
     laddnivån – och jämför med "bara normal drift". */
  let soc = Math.max(0, Math.min(x.maxKwh, x.socKwh)), socN = soc, kost = 0, kostN = 0;
  const h = [];
  for (let i = 0; i < H; i++) {
    const b = basta(soc, i, Vs[i + 1]);
    let a = b.a;
    /* 1.2.0: TRÖGHET i innevarande timme – behåll förra läget om det nya inte
       sparar minst TROG_KR. */
    if (i === 0 && x.forra && b.q[x.forra] != null && b.q[x.forra] <= b.c + TROG_KR) a = x.forra;
    const r = steg(soc, i, a); kost += r.kost; soc = r.soc;
    const rN = steg(socN, i, 'ur'); kostN += rN.kost; socN = rN.soc;
    h.push([x.tim[i].t0, a, Math.round(x.tim[i].kr * 1000) / 1000, Math.round(x.last[i] * 10) / 10, Math.round(soc * 10) / 10]);
  }
  /* Vinsten räknas med samma värde på det som blir kvar i batteriet. */
  const vinst = (kostN - socN * vEnd) - (kost - soc * vEnd);
  return { h, vinst: Math.round(vinst * 10) / 10 };
}

/* ===== 1.3.0: STYRNINGEN – ren funktion =====
   x = { nu, auto, automatik, bokat, manLadda, lageNu ('ladda'|'spara'|'normal'|
   'fjarr'|null), onskat ('ladda'|'spara'|'ur'|null), soc, bilW }.
   e0 = planens senaste kommando {lage, at, n}. Returnerar { gor: null|'ladda'|
   'spara'|'normal', e, skal, styr }. */
function styrBeslut(x, e0) {
  const e = Object.assign({ lage: null, at: 0, n: 0 }, e0 || {});
  const NOLL = { lage: null, at: 0, n: 0 };
  if (!x.auto || x.automatik === false) {
    const slapp = x.auto === false && (e.lage === 'ladda' || e.lage === 'spara') && !x.bokat && !x.manLadda;
    return { gor: slapp ? 'normal' : null, e: NOLL, skal: x.auto ? 'Automatik av' : 'Auto av', styr: false };
  }
  if (x.bokat) return { gor: null, e: NOLL, skal: 'bokning går före', styr: false, man: 'bokat' };
  if (x.manLadda) return { gor: null, e: NOLL, skal: 'ditt Ladda max går före', styr: false, man: 'ladda' };
  let o = x.onskat;
  if (!o) return { gor: null, e, skal: 'ingen plan', styr: false };
  /* 1.3.3: ny laddning bara under FULL_SOC; en pågående går till TOPP_SOC eller tills den stannat. */
  if (o === 'ladda' && Number(x.soc) >= FULL_SOC && !(e.lage === 'ladda' && Number(x.soc) < TOPP_SOC && !x.stilla)) o = 'spara';
  if (o === 'ur' && Number(x.bilW) >= BIL_W && e.lage !== 'ur') return { gor: null, e, skal: 'bilen laddar – bilvakten håller batteriet', styr: true, man: 'bil' };
  const stammer = (l) => (o === 'ur' ? (l === 'normal' || l === 'fjarr') : l === o);
  const gor = o === 'ur' ? 'normal' : o;
  if (o !== e.lage) {
    if (x.lageNu != null && stammer(x.lageNu)) return { gor: null, e: { lage: o, at: x.nu, n: 0 }, skal: o + ' (stod redan så)', styr: true };
    return { gor, e: { lage: o, at: x.nu, n: 1 }, skal: o, styr: true };
  }
  if (x.lageNu == null) return { gor: null, e, skal: o + ' (registren svarar inte)', styr: true };
  if (!stammer(x.lageNu)) {
    if (x.nu - e.at >= IGEN_MS && e.n < IGEN_MAX) return { gor, e: { lage: o, at: x.nu, n: e.n + 1 }, skal: o + ' igen (' + x.lageNu + ')', styr: true };
    return { gor: null, e, skal: o + ' (väntar på registren)', styr: true };
  }
  if (o !== 'ur' && x.nu - e.at >= FORNYA_MS) return { gor, e: { lage: o, at: x.nu, n: 1 }, skal: o + ' förnyat', styr: true };
  return { gor: null, e, skal: o, styr: true };
}
function battLage(km, dm, ds) {
  if (km == null) return null;
  if (String(km) !== '4') return 'normal';
  const d = String(dm);
  if (d === '1') return 'spara';
  if (d === '3') return 'ladda';
  if (d === '7' && ds != null && Number.isFinite(Number(ds)) && Number(ds) <= 50) return 'spara';
  return 'fjarr';
}
function handelse(txt) {
  try {
    const k = 'es_hand_batteriplan', a = JSON.parse(global.get(k) || '[]');
    a.push([Date.now(), String(txt).slice(0, 200)]);
    global.set(k, JSON.stringify(a.slice(-40)));
  } catch (e) {}
}
const NAMN = { ladda: 'Ladda max', spara: 'spara', normal: 'normal drift' };

/* ===== HOMEY ===== */
async function kor() {
  const nu = Date.now(), g = global;
  const cap = async (id) => { try { const d = await Homey.devices.getDevice({ id }); return (d && d.capabilitiesObj) || {}; } catch (e) { return {}; } };
  const cv = (c, k) => (c && c[k] && c[k].value != null ? c[k].value : null);
  const js = (s) => { try { return JSON.parse(String(s || '') || 'null'); } catch (e) { return null; } };
  const [mb, hb, fb, lb] = await Promise.all([MODBUS, HUSBATT, FORBRUKNING, LADDBOX].map(cap));

  /* 1. Lär husets förbrukning: timmens medel (last − bil) in i profilen vid timskifte. */
  const lastW = Number(cv(fb, 'measure_power.load')), bilW = Number(cv(lb, 'measure_power')) || 0;
  const prof = js(g.get('bp_prof')) || { vardag: LAST_START.slice(), helg: LAST_START.slice(), n: 0 };
  let tim = js(g.get('bp_tim'));
  const timNu = Math.floor(nu / 3600000);
  if (tim && tim.h !== timNu && tim.n >= 20) {
    const typ = helg(tim.h * 3600000) ? 'helg' : 'vardag', hh = svDag(tim.h * 3600000).h;
    prof[typ][hh] = Math.round(((1 - LAST_ALFA) * prof[typ][hh] + LAST_ALFA * (tim.sum / tim.n / 1000)) * 100) / 100;
    prof.n = (prof.n || 0) + 1;
    g.set('bp_prof', JSON.stringify(prof));
  }
  if (!tim || tim.h !== timNu) tim = { h: timNu, sum: 0, n: 0 };
  if (Number.isFinite(lastW) && lastW > 0) { tim.sum += Math.max(0, lastW - bilW); tim.n += 1; }
  g.set('bp_tim', JSON.stringify(tim));

  /* 2. Lär laddtakten när batteriet laddar i Ladda max (4/3). */
  const km = cv(mb, 'storagecontrolmode'), dm = cv(mb, 'storagedefaultmode');
  const hs = cv(hb, 'battery_charging_state'), hp = Math.abs(Number(cv(hb, 'measure_power')));
  let lard = js(g.get('bp_ladd'));
  const strypt = (() => { const b = js(g.get('es_batt')); return !!(b && b.satt != null); })() || Number(cv(mb, 'measure_power.chargesetting')) < 4900;   // 1.3.1, 1.3.2
  const socLar = Number(cv(hb, 'measure_battery'));   // 1.3.3
  if (String(km) === '4' && String(dm) === '3' && hs === 'charging' && Number.isFinite(hp) && hp > 200 && !strypt && !(socLar > LAR_MAX_SOC)) {
    const kw = hp / 1000;
    lard = { kw: lard && nu - lard.at < 48 * 3600000 ? Math.round((0.95 * lard.kw + 0.05 * kw) * 100) / 100 : kw, at: nu };
    g.set('bp_ladd', JSON.stringify(lard));
  }
  if (lard && nu - lard.at > 48 * 3600000) lard = null;

  /* 3. Räkna om när det behövs (styrningen nedan körs varje minut). */
  const alla = await Homey.logic.getVariables();
  const arr = Array.isArray(alla) ? alla : Object.values(alla || {});
  const vPris = arr.find((y) => y && y.name === 'tibber_pris');
  const timmar = prisTimmar(js(vPris && vPris.value), nu);
  let soc = Number(cv(hb, 'measure_battery')); if (!Number.isFinite(soc) || soc <= 0) soc = Number(cv(mb, 'measure_battery'));
  const kap = Number(cv(mb, 'batterymaxcap')) > 5 ? Number(cv(mb, 'batterymaxcap')) : KAP_RESERV;
  const temp = Number(cv(mb, 'measure_temperature.battery'));
  const laddKw = laddTakt(temp, lard);
  const forra = js(g.get('bp_sist')) || {};
  const nyckel = [timNu, timmar.length, timmar.length ? timmar[timmar.length - 1].t0 : 0, Math.round(soc / 5), laddKw].join('|');
  /* 1.3.0: styrningens läge just nu – skrivs med planen och tvingar en skrivning när det ändras. */
  const vAuto = arr.find((y) => y && y.name === VAR_AUTO);
  const autoPa = !!vAuto && Number(vAuto.value) === 1;
  let automatik = null;
  try { const d = await Homey.devices.getDevice({ id: AUTO }); const c = (d && d.capabilitiesObj) || {}; if (c.onoff && typeof c.onoff.value === 'boolean') automatik = c.onoff.value; } catch (e) {}
  const varde = (n) => { const q = arr.find((y) => y && y.name === n); return q ? Number(q.value) || 0 : 0; };
  const bokat = ['battladd_start', 'battladd_spara', 'battladd_stopp'].some((n) => varde(n) > nu);
  const maxPa = varde('battladd_max') === 1;
  const eget0 = js(g.get('bp_eget')) || {};
  const kalla = js((arr.find((y) => y && y.name === 'battladd_kalla') || {}).value);
  const lageNu = battLage(km, dm, cv(mb, 'measure_power.dischargesetting'));
  const manLadda = (maxPa && !!kalla && kalla.k === 'manuell' && kalla.vad === 'ladda' && Number(kalla.at) > (Number(eget0.at) || 0) && nu - Number(kalla.at) < 24 * 3600000)
    || (lageNu === 'ladda' && !maxPa);
  /* 1.3.3: har laddningen stannat nära fullt? (Inte när effekten hålls nere med flit.) */
  const laddW = Math.max(Number(cv(mb, 'measure_power.batt_charge')) || 0, hs === 'charging' && Number.isFinite(hp) ? hp : 0);
  let stillaSedan = Number(g.get('bp_stilla')) || 0;
  if (lageNu === 'ladda' && !strypt && Number(soc) >= STILLA_SOC && laddW < STILLA_W) { if (!stillaSedan) stillaSedan = nu; } else stillaSedan = 0;
  g.set('bp_stilla', String(stillaSedan));
  const stilla = stillaSedan > 0 && nu - stillaSedan >= STILLA_MS;
  const styrX = { nu, auto: autoPa, automatik, bokat, manLadda, lageNu, soc, bilW, stilla };
  const styrNyckel = [autoPa, automatik, bokat, manLadda].join('|');
  const behover = !(forra.nyckel === nyckel && nu - (forra.at || 0) < OMRAKNA_MS) || forra.styrNyckel !== styrNyckel;
  if (behover) {
  if (!timmar.length || !Number.isFinite(soc)) { console.log(`batteriplan ${VERSION}  inga priser eller ingen laddnivå – ingen plan`); }
  else {
  const maxKwh = kap * (100 - MIN_SOC) / 100, socKwh = Math.max(0, (soc - MIN_SOC) / 100 * kap);
  const last = timmar.map((t) => prof[helg(t.t0) ? 'helg' : 'vardag'][svDag(t.t0).h]);
  /* 1.2.0: läget som gäller för innevarande timme sedan tidigare (tröghet). */
  let hist0 = js(g.get('bp_hist')); if (!Array.isArray(hist0)) hist0 = [];
  const sist = hist0[hist0.length - 1];
  const lageGaller = (sist && nu - sist[0] < 48 * 3600000) ? sist[1] : null;   // läget som gäller nu
  const p = planera({ nu, tim: timmar, last, socKwh, maxKwh, laddKw, forra: lageGaller });
  if (p) {
  /* 1.1.0: minns lägesbytena för innevarande timme (48 h bakåt). */
  let hist = js(g.get('bp_hist')); if (!Array.isArray(hist)) hist = [];
  hist = hist.filter((x) => Array.isArray(x) && nu - x[0] < HIST_MS);
  const lagePlan = p.h[0][1];
  if (!hist.length || hist[hist.length - 1][1] !== lagePlan) { hist.push([Math.floor(nu / 60000) * 60000, lagePlan]); g.set('bp_hist', JSON.stringify(hist)); }
  const sb = styrBeslut(Object.assign({}, styrX, { onskat: lageNu0(p) }), eget0);
  const ut = { v: 1, version: VERSION, at: nu, styr: sb.styr, auto: autoPa, man: sb.man || null, soc: Math.round(soc), kap: Math.round(maxKwh * 10) / 10, laddKw, temp: Number.isFinite(temp) ? Math.round(temp * 10) / 10 : null,
    vinst: p.vinst, h: p.h, f: hist };
  /* Skriv vid ändrade lägen, eller var 15:e minut för färsk laddnivå. */
  const lagen = p.h.map((x) => x[1][0]).join('');
  if (forra.lagen !== lagen || nu - (forra.skrivet || 0) >= SKRIV_MS || forra.styrNyckel !== styrNyckel) {
    const v = arr.find((y) => y && y.name === VAR_UT), txt = JSON.stringify(ut);
    try {
      if (v) await Homey.logic.updateVariable({ id: v.id, variable: { value: txt } });
      else await Homey.logic.createVariable({ variable: { name: VAR_UT, type: 'string', value: txt } });
      forra.skrivet = nu;
    } catch (e) { console.log(`batteriplan ${VERSION}  kunde inte skriva ${VAR_UT}: ${e.message}`); }
    if (forra.lagen !== lagen) console.log(`batteriplan ${VERSION}  ${Math.round(soc)} %, ${laddKw} kW: ${lagen} (vinst ${p.vinst} kr)`);
  }
  g.set('bp_sist', JSON.stringify({ nyckel, at: nu, lagen, skrivet: forra.skrivet || 0, styrNyckel, nuLage: lagePlan }));
  }
  }
  }

  /* 4. 1.3.0: STYR efter innevarande timmes läge, från senaste beräkningen
     (minst var 5:e minut – en äldre än 20 min räknas inte). */
  const sist1 = js(g.get('bp_sist')) || {};
  const onskat = (sist1.nuLage && nu - (sist1.at || 0) < 20 * 60000) ? sist1.nuLage : null;
  const b = styrBeslut(Object.assign({}, styrX, { onskat }), eget0);
  g.set('bp_eget', JSON.stringify(b.e));
  if (b.gor) {
    const id = b.gor === 'ladda' ? FLOW_PA : b.gor === 'spara' ? FLOW_SPARA : FLOW_NORMAL;
    const txt = b.skal === 'Auto av' ? 'Auto av – normal drift' : 'planen: ' + NAMN[b.gor] + (b.skal !== onskat ? ' (' + b.skal + ')' : '') + ` · ${Math.round(soc)} %`;
    handelse(txt);
    if (id === FLOW_SPARA) { try { g.set('es_sparaAt', String(Date.now())); } catch (e) {} }   // som energistyr och bilvakten
    try { await Homey.flow.triggerFlow({ id }); console.log(`batteriplan ${VERSION}  ${txt}`); }
    catch (e) { console.log(`batteriplan ${VERSION}  ${txt} skickat, Homey svarade: ${e.message}`); }
  }
  return true;
}
/* Planens läge för innevarande timme. */
function lageNu0(p) { return p && p.h && p.h.length ? p.h[0][1] : null; }

await kor();
