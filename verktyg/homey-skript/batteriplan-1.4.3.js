// batteriplan-1.4.3.js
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
// pris, lastKw, socSlut, uteC], …], vinst}. Läser bara, utom battplan (och
// skickar en kopia till energiloggen, 1.4.0).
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
// 1.4.0 (2026-12-21): UTETEMPERATUREN OCH 5 kW (Markus). Jämförelsen mot utfallet
//   14–21 dec: en dag då huset drog runt 4 kW stämde "tomt kl" på 10 minuter, men
//   en kall dag (huset 6–7 kW) var batteriet tomt en timme tidigare än planen
//   trodde. Två orsaker, båda rättade:
//   * UR_KW 4,0 → 5,0. Batteriet ger 5 kW i normal drift när huset drar mer
//     (uppmätt 14 dec); 3,9–4 kW var bara vad huset drog när det mättes.
//   * Förbrukningen följer utetemperaturen. Husets last utan bil 11–21 dec
//     (Home Assistant, 237 timmar, −7 till +8 °C): ca 3,7 kW över +4 °C och
//     TEMP_K = 0,39 kW mer för varje grad under VARM_C = 4 °C (−6 °C ≈ 7,5 kW).
//     Profilen lär sig nu lasten MINUS värmedelen, värme(T) = TEMP_K × (VARM_C − T)
//     när det är kallare än VARM_C, och prognosen för en timme blir profilen +
//     värme(timmens temperatur). Under KALL_C räknas inte mer (bara 3 kalla
//     dygn i underlaget). prof.t minns också timmens temperatur (glidande
//     medel) och används om prognosen saknas. prof.tv = 1 när profilen är
//     omräknad (första körningen drar av värmedelen för de senaste dagarnas
//     temperaturer). Temperaturen kommer från Open-Meteo (samma punkt som
//     dashboardens väder), hämtas en gång i timmen och används både för att
//     lära och för prognosen. Svarar inte Open-Meteo lär sig profilen inte den
//     timmen, och prognosen använder prof.t.
//   * battplan.h får en sjätte siffra per timme: utetemperaturen planen räknat med.
//   * Varje gång battplan skrivs skickas den också till energiloggen på
//     minidatorn (POST LOGG_URL), så att prognoserna kan jämföras med utfallet.
//     Svarar minidatorn inte händer inget annat.
// 1.4.1 (2026-12-27): SPARA ÄVEN SMÅ MÄNGDER (Markus). Batteriet laddade ur solelen
//   direkt fast elen var billigast mitt på dagen. Två orsaker, båda rättade:
//   * MIN_SOC 5 → 1. Under 5 % räknade planen batteriet som tomt, så spara och ur
//     kostade lika mycket och ur vann. Batteriet går i verkligheten ner till 1 %.
//   * Trögheten TROG_KR (25 öre) gäller bara när ladda är inblandat – det var där
//     planen hoppade. Från ur till spara räcker TROG_LITEN_KR när som helst. Från
//     spara till ur räcker det bara i timmens första TIMSKIFTE_MS, annars krävs
//     TROG_UR_KR – så blir det högst ett par byten per timme.
//   * battplan får golv = MIN_SOC, så att dashboarden räknar om kWh till % rätt.
// 1.4.2 (2026-12-27): TOMT BATTERI SPARAR OCKSÅ. Vid 1 % kostade spara och ur lika
//   mycket, så planen körde normal drift och den lilla solelen gick ut igen direkt –
//   batteriet nådde aldrig 2 %. Med mindre än ett steg (STEG_KWH) kvar väljs nu mellan
//   spara och ur som om ett steg fanns i batteriet.
// 1.4.3 (2027-01-01): LADDAR NÄR DET LÖNAR SIG (Markus). Nyårsnatten kostade elen
//   1,50 kr och kvällen därpå 2,25, men batteriet stod tomt. Tre orsaker:
//   * ETA 0,89 → 0,93. Uppmätt 24–30 dec: 24,6–24,8 kWh in gav 20,9–21,4 kWh ut,
//     alltså 0,85–0,88 tur och retur. 0,89 åt varje håll ger bara 0,79.
//   * Laddtakten. Planen trodde 1,0 kW vid 10 °C, men batteriet laddade med 5,0 kW
//     vid 11 °C (27 dec). Den uppmätta takten gäller nu rakt av i LARD_MS (förut
//     vägdes den mot tabellen, kapades vid 2,6 och glömdes efter 48 h), så länge
//     batteriet inte är mer än LARD_C kallare än när den mättes. Är takten lägre än
//     väntat lär sig planen det under laddningen.
//   * Trögheten TROG_KR (25 öre) stoppade planens egna laddtimmar när de väl kom. Nu
//     räcker TROG_TIM_KR i timmens första TIMSKIFTE_MS; mitt i timmen gäller 25 öre.
const VERSION = '1.4.3';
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
const ETA = 0.93;                    // 1.4.3: verkningsgrad per håll (0,93² ≈ 0,87, uppmätt 0,85–0,88; var 0,89)
const SLITAGE = 0.30;                // kr per kWh laddad från nätet (som sparaigen 1.6.0)
const UR_KW = 5.0;                   // 1.4.0: växelriktarens max i normal drift (5 kW uppmätt 14 dec)
const MIN_SOC = 1;                   // 1.4.1: % – så långt ner batteriet verkligen går (var 5)
const KAP_RESERV = 24.1;             // kWh om Modbus inte svarar
const STEG_KWH = 0.25;
const SLUTVARDE = 0.9;
const LAST_START = [3.4, 3.2, 3.2, 3.2, 3.1, 3.2, 3.2, 3.4, 3.7, 3.9, 3.5, 3.4, 3.7, 3.8, 3.9, 3.9, 3.6, 3.6, 3.7, 3.8, 3.8, 3.8, 3.6, 3.5];
const LAST_ALFA = 0.2;               // vikt för senaste timmen i medlet
const OMRAKNA_MS = 5 * 60000;        // räkna om minst så här ofta
const SKRIV_MS = 15 * 60000;         // skriv battplan minst så här ofta (annars bara vid ändring)
const HIST_MS = 48 * 3600000;        // 1.1.0: så länge lägesbytena sparas
const TROG_KR = 0.25;                // 1.2.0: byt innevarande timmes läge bara om det sparar så här mycket (när ladda är inblandat)
const TROG_LITEN_KR = 0.002;         // 1.4.1: …och så här mycket mellan ur och spara
const TROG_UR_KR = 0.10;             // 1.4.1: …men så här mycket från spara till ur mitt i timmen
const TIMSKIFTE_MS = 6 * 60000;
const TROG_TIM_KR = 0.05;            // 1.4.3: …och så här mycket till eller från ladda vid timskiftet
const LADD_MAX_KW = 5.0;             // 1.4.3: högsta laddeffekt (uppmätt 27 dec)
const LARD_MS = 14 * 24 * 3600000;   // 1.4.3: så länge gäller den uppmätta laddtakten (var 48 h)
const LARD_C = 2;                    // 1.4.3: …ner till så här många grader under den då uppmätta
const LARD_C_START = 11;             // 1.4.3: temperaturen för en takt som sparats utan (27 dec)
const LAT = 57.3915, LON = 12.0191;  // 1.4.0: huset (som dashboardens WX_HOME)
const VADER_URL = `https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}&hourly=temperature_2m&past_days=5&forecast_days=3&timezone=UTC&timeformat=unixtime`;
const VADER_MS = 60 * 60000;         // hämta prognosen så här ofta
const VADER_IGEN_MS = 10 * 60000;    // …och så här snart igen om det inte gick
const VADER_MAX_MS = 36 * 3600000;   // äldre prognos än så används inte
const TEMP_K = 0.39;                 // kW mer per grad under VARM_C (HA-statistik 11–21 dec)
const VARM_C = 4;                    // över detta ändras lasten knappt med temperaturen
const KALL_C = -10;                  // under detta räknas ingen mer värme (inga data)
const TEMP_MIN_KW = 1.0;             // prognosen går aldrig under detta
const LOGG_URL = 'http://192.168.50.13:8090/battplan';   // energiloggen på minidatorn
const LOGG_TIMEOUT_MS = 3000;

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
/* Laddtakt (kW från nätet): den uppmätta om den är färsk och batteriet ungefär lika
   varmt, annars efter temperaturen: 8 °C 0,4 kW (nov), 11 °C och varmare 4,5 kW (dec). */
function laddTakt(temp, lard) {
  const harT = Number.isFinite(temp);
  const lardT = lard && Number.isFinite(lard.t) ? lard.t : LARD_C_START;
  let m = harT ? Math.max(0.4, Math.min(4.5, 0.4 + (temp - 8) * (4.1 / 3))) : 1.9;
  if (lard && Number.isFinite(lard.kw) && lard.kw > 0.2 && (!harT || temp >= lardT - LARD_C)) m = Math.min(LADD_MAX_KW, lard.kw);
  return Math.round(m * 100) / 100;
}

/* ===== 1.4.0: UTETEMPERATUREN =====
   Open-Meteo ger temperaturen vid varje hel timme (UTC). En timmes temperatur
   är medel av dess början och slut. v = {t0, v:[°C per timme]}. */
function tempTimme(v, t0) {
  if (!v || !Array.isArray(v.v)) return null;
  const i = Math.round((t0 - v.t0) / 3600000);
  const a = v.v[i], b = v.v[i + 1];
  const ok = (x) => typeof x === 'number' && Number.isFinite(x);
  if (ok(a) && ok(b)) return (a + b) / 2;
  return ok(a) ? a : ok(b) ? b : null;
}
/* Värmedelen av lasten (kW) vid utetemperaturen t. */
function varme(t) { return TEMP_K * (VARM_C - Math.max(KALL_C, Math.min(VARM_C, t))); }
/* Prognos för en timme: profilen (lasten utan värmedelen) + värmedelen vid
   timmens temperatur – eller vid profilens egen temperatur om prognosen saknas.
   En profil som inte räknats om (prof.tv) används som förut. */
function lastVid(prof, typ, h, temp) {
  const L = prof[typ][h];
  if (!prof.tv) return L;
  const tp = prof.t && prof.t[typ] ? prof.t[typ][h] : null;
  const t = Number.isFinite(temp) ? temp : tp;
  return Number.isFinite(t) ? Math.max(TEMP_MIN_KW, L + varme(t)) : L;
}
/* Startvärden för profilens temperaturer: medel för varje klockslag de senaste
   dagarna (ungefär lika långt minne som profilens glidande medel). */
function tempStart(v, nu) {
  const sum = new Array(24).fill(0), n = new Array(24).fill(0);
  if (v && Array.isArray(v.v)) for (let i = 0; i < v.v.length; i++) {
    const t0 = v.t0 + i * 3600000; if (t0 + 3600000 > nu) break;
    const t = tempTimme(v, t0); if (t == null) continue;
    const h = svDag(t0).h; sum[h] += t; n[h] += 1;
  }
  return sum.map((s, h) => (n[h] ? Math.round(s / n[h] * 10) / 10 : null));
}
/* HomeyScript har inte setTimeout, men wait(ms). */
function medTid(p, ms) {
  return Promise.race([p, wait(ms).then(() => { throw new Error('tog för lång tid'); })]);
}
/* Prognosen från global bp_vader, hämtad på nytt en gång i timmen. */
async function hamtaVader(g, nu, js) {
  const giltig = (x) => (x && x.at && nu - x.at < VADER_MAX_MS && Array.isArray(x.v) ? x : null);
  let v = js(g.get('bp_vader')) || {};
  if (nu - (v.forsok || 0) < (v.ok ? VADER_MS : VADER_IGEN_MS)) return giltig(v);
  try {
    const r = await medTid(fetch(VADER_URL), 8000);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await medTid(r.json(), 4000);
    const tid = j && j.hourly && j.hourly.time, tv = j && j.hourly && j.hourly.temperature_2m;
    if (!Array.isArray(tid) || !Array.isArray(tv) || !tid.length) throw new Error('inga timvärden');
    v = { ok: true, at: nu, forsok: nu, t0: tid[0] * 1000, v: tv.map((x) => (typeof x === 'number' ? Math.round(x * 10) / 10 : null)) };
  } catch (e) {
    console.log(`batteriplan ${VERSION}  utetemperaturen kunde inte hämtas: ${e.message}`);
    v = Object.assign({}, v, { ok: false, forsok: nu });   // den gamla prognosen gäller tills vidare
  }
  g.set('bp_vader', JSON.stringify(v));
  return giltig(v);
}
/* Planen till energiloggen på minidatorn. Fel tystas – det får aldrig stoppa styrningen. */
async function tillLoggen(g, txt) {
  try {
    const r = await medTid(fetch(LOGG_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: txt }), LOGG_TIMEOUT_MS);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    g.set('bp_logg', JSON.stringify({ ok: Date.now() }));
  } catch (e) {
    let s = {}; try { s = JSON.parse(g.get('bp_logg') || '{}') || {}; } catch (x) {}
    if (!s.fel || Date.now() - s.fel > 6 * 3600000) console.log(`batteriplan ${VERSION}  energiloggen svarade inte: ${e.message}`);
    g.set('bp_logg', JSON.stringify(Object.assign(s, { fel: Date.now(), varfor: String(e.message).slice(0, 80) })));
  }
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
    let b = basta(soc, i, Vs[i + 1]);
    /* 1.4.2: nästan tomt – välj mellan spara och ur som om ett steg fanns kvar. */
    if (soc < STEG_KWH && b.a !== 'ladda') { const b1 = basta(STEG_KWH, i, Vs[i + 1]); if (b1.a !== 'ladda') b = b1; }
    let a = b.a;
    /* 1.2.0: TRÖGHET i innevarande timme – behåll förra läget om det nya inte
       sparar minst TROG_KR. 1.4.1: mellan spara och ur räcker mindre. */
    const skifte = x.nu - x.tim[0].t0 < TIMSKIFTE_MS;
    const trog = x.forra === 'ladda' || b.a === 'ladda' ? (skifte ? TROG_TIM_KR : TROG_KR)   // 1.4.3
      : x.forra === 'spara' && !skifte ? TROG_UR_KR : TROG_LITEN_KR;
    if (i === 0 && x.forra && b.q[x.forra] != null && b.q[x.forra] <= b.c + trog) a = x.forra;
    const r = steg(soc, i, a); kost += r.kost; soc = r.soc;
    const rN = steg(socN, i, 'ur'); kostN += rN.kost; socN = rN.soc;
    const ute = x.ute && Number.isFinite(x.ute[i]) ? Math.round(x.ute[i] * 10) / 10 : null;   // 1.4.0
    h.push([x.tim[i].t0, a, Math.round(x.tim[i].kr * 1000) / 1000, Math.round(x.last[i] * 10) / 10, Math.round(soc * 10) / 10, ute]);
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

  /* 1. Lär husets förbrukning: timmens medel (last − bil) in i profilen vid timskifte.
     1.4.0: och timmens utetemperatur i prof.t, med samma glidande medel. */
  const lastW = Number(cv(fb, 'measure_power.load')), bilW = Number(cv(lb, 'measure_power')) || 0;
  const prof = js(g.get('bp_prof')) || { vardag: LAST_START.slice(), helg: LAST_START.slice(), n: 0 };
  const vader = await hamtaVader(g, nu, js);
  if (!prof.tv && vader) {
    /* 1.4.0: räkna om profilen en gång – dra av värmedelen för de senaste dagarnas temperatur. */
    const s = tempStart(vader, nu);
    if (s.every((t) => t != null)) {
      for (const typ of ['vardag', 'helg']) prof[typ] = prof[typ].map((L, h) => Math.round(Math.max(0.5, L - varme(s[h])) * 100) / 100);
      prof.t = { vardag: s.slice(), helg: s.slice() }; prof.tv = 1;
      g.set('bp_prof', JSON.stringify(prof));
      console.log(`batteriplan ${VERSION}  profilen omräknad för utetemperaturen (${Math.min(...s)}–${Math.max(...s)} °C)`);
    }
  }
  let tim = js(g.get('bp_tim'));
  const timNu = Math.floor(nu / 3600000);
  if (tim && tim.h !== timNu && tim.n >= 20) {
    const typ = helg(tim.h * 3600000) ? 'helg' : 'vardag', hh = svDag(tim.h * 3600000).h;
    const tt = tempTimme(vader, tim.h * 3600000), Lt = tim.sum / tim.n / 1000;
    /* 1.4.0: en omräknad profil lär sig lasten utan värmedelen – och bara när timmens temperatur är känd. */
    const Ln = prof.tv ? (tt != null ? Math.max(0.5, Lt - varme(tt)) : null) : Lt;
    if (Ln != null) {
      prof[typ][hh] = Math.round(((1 - LAST_ALFA) * prof[typ][hh] + LAST_ALFA * Ln) * 100) / 100;
      prof.n = (prof.n || 0) + 1;
    }
    if (tt != null && prof.t && prof.t[typ]) {
      const f = prof.t[typ][hh];
      prof.t[typ][hh] = Math.round((Number.isFinite(f) ? (1 - LAST_ALFA) * f + LAST_ALFA * tt : tt) * 10) / 10;
    }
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
    const bt = Number(cv(mb, 'measure_temperature.battery'));   // 1.4.3
    lard = { kw: lard && nu - lard.at < LARD_MS ? Math.round((0.95 * lard.kw + 0.05 * kw) * 100) / 100 : kw, at: nu, t: Number.isFinite(bt) ? bt : undefined };
    g.set('bp_ladd', JSON.stringify(lard));
  }
  if (lard && nu - lard.at > LARD_MS) lard = null;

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
  const nyckel = [timNu, timmar.length, timmar.length ? timmar[timmar.length - 1].t0 : 0, Math.round(soc / 5), laddKw, vader ? vader.at : 0].join('|');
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
  const ute = timmar.map((t) => tempTimme(vader, t.t0));   // 1.4.0
  const last = timmar.map((t, i) => lastVid(prof, helg(t.t0) ? 'helg' : 'vardag', svDag(t.t0).h, ute[i]));
  /* 1.2.0: läget som gäller för innevarande timme sedan tidigare (tröghet). */
  let hist0 = js(g.get('bp_hist')); if (!Array.isArray(hist0)) hist0 = [];
  const sist = hist0[hist0.length - 1];
  const lageGaller = (sist && nu - sist[0] < 48 * 3600000) ? sist[1] : null;   // läget som gäller nu
  const p = planera({ nu, tim: timmar, last, ute, socKwh, maxKwh, laddKw, forra: lageGaller });
  if (p) {
  /* 1.1.0: minns lägesbytena för innevarande timme (48 h bakåt). */
  let hist = js(g.get('bp_hist')); if (!Array.isArray(hist)) hist = [];
  hist = hist.filter((x) => Array.isArray(x) && nu - x[0] < HIST_MS);
  const lagePlan = p.h[0][1];
  if (!hist.length || hist[hist.length - 1][1] !== lagePlan) { hist.push([Math.floor(nu / 60000) * 60000, lagePlan]); g.set('bp_hist', JSON.stringify(hist)); }
  const sb = styrBeslut(Object.assign({}, styrX, { onskat: lageNu0(p) }), eget0);
  const ut = { v: 1, version: VERSION, at: nu, styr: sb.styr, auto: autoPa, man: sb.man || null, soc: Math.round(soc), kap: Math.round(maxKwh * 10) / 10, golv: MIN_SOC, laddKw, temp: Number.isFinite(temp) ? Math.round(temp * 10) / 10 : null,
    vinst: p.vinst, h: p.h, f: hist, uteK: TEMP_K, vader: vader ? vader.at : null };
  /* Skriv vid ändrade lägen, eller var 15:e minut för färsk laddnivå. */
  const lagen = p.h.map((x) => x[1][0]).join('');
  if (forra.lagen !== lagen || nu - (forra.skrivet || 0) >= SKRIV_MS || forra.styrNyckel !== styrNyckel) {
    const v = arr.find((y) => y && y.name === VAR_UT), txt = JSON.stringify(ut);
    try {
      if (v) await Homey.logic.updateVariable({ id: v.id, variable: { value: txt } });
      else await Homey.logic.createVariable({ variable: { name: VAR_UT, type: 'string', value: txt } });
      forra.skrivet = nu;
    } catch (e) { console.log(`batteriplan ${VERSION}  kunde inte skriva ${VAR_UT}: ${e.message}`); }
    await tillLoggen(g, txt);   // 1.4.0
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
