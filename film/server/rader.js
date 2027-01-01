'use strict';
/* Raderna i film_sedda_v2 (se film/film.js) och vad en inbjuden får skriva.
   Används av både gast.js, som tar emot, och brygga.js, som inte litar på gast.js. */
const RAD = /^(p|j|n[a-z0-9]{8}|[srb]?[mt]\d{1,9})\.([a-z0-9]{1,12})$/;
/* Hit får en avisering skickas: webbläsarnas egna tjänster. Adressen kommer utifrån, och
   bryggan står på hemnätet, så inget annat får släppas igenom. */
const PUSH = /^https:\/\/(fcm\.googleapis\.com|[a-z0-9]+\.google\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)\/[\w\-.~:/?=&%+]{1,900}$/;
const MAX_RADER = 20000, MAX_TIPS = 20, MAX_HALSNING = 140;
const heltal = (x) => Number.isSafeInteger(x) && x >= 0;

/* En giltig rad, omskriven så att inget annat än det väntade följer med, eller null. */
function rad(nyckel, v, nu) {
  const m = RAD.exec(nyckel); if (!m || !Array.isArray(v) || !heltal(v[1])) return null;
  const t = Math.min(v[1], nu);   // en telefon med fel klocka ska inte kunna låsa raden
  if (m[1] === 'p') {
    const namn = typeof v[0] === 'string' ? v[0].trim().replace(/\s+/g, ' ') : '';
    return namn && namn.length <= 20 ? [namn, t] : null;
  }
  if (m[1] === 'j') {
    return Array.isArray(v[0]) && v[0].length <= 100 && v[0].every((x) => typeof x === 'string' && /^[\w:.+-]{1,40}$/.test(x)) ? [v[0].slice(), t] : null;
  }
  /* En enhet som vill ha aviseringar: adress, nyckel och hemlighet från webbläsaren. 0 = avslaget. */
  if (m[1][0] === 'n') {
    if (v[0] === 0) return [0, t];
    return Array.isArray(v[0]) && v[0].length === 3 && v[0].every((x) => typeof x === 'string') && PUSH.test(v[0][0]) && /^[\w-]{87}$/.test(v[0][1]) && /^[\w-]{22}$/.test(v[0][2]) ? [v[0].slice(), t] : null;
  }
  /* Ett tips: vem som får det, när det skickades och en hälsning. */
  if (m[1][0] === 'r') {
    if (!Array.isArray(v[0]) || v[0].length > MAX_TIPS || !v[0].every((x) => Array.isArray(x) && typeof x[0] === 'string' && /^[a-z0-9]{1,12}$/.test(x[0]) && heltal(x[1]) && typeof x[2] === 'string' && x[2].length <= MAX_HALSNING)) return null;
    return [v[0].map((x) => [x[0], Math.min(x[1], nu), x[2]]), t];
  }
  /* Mottagaren har stängt tipset: tiden då det gjordes. */
  if (m[1][0] === 'b') return heltal(v[0]) ? [Math.min(v[0], nu), t] : null;
  if (!heltal(v[0]) || v[0] > (m[1][0] === 's' ? 1 : 10) || !heltal(v[2])) return null;
  return [v[0], t, Math.min(v[2], nu)];
}
/* Personens egna, giltiga rader ur det som skickats. */
function egna(rader, id, nu) {
  const ut = {}; let n = 0;
  if (!rader || typeof rader !== 'object' || Array.isArray(rader)) return ut;
  for (const k of Object.keys(rader)) {
    const m = RAD.exec(k); if (!m || m[2] !== id) continue;
    const r = rad(k, rader[k], nu); if (r && ++n <= MAX_RADER) ut[k] = r;
  }
  return ut;
}
/* Det i b som är nyare än i a. Samma innehåll med annan tid räknas inte som nytt. */
function nyare(a, b) {
  const ut = {};
  for (const k of Object.keys(b)) if (!a[k] || (b[k][1] > a[k][1] && JSON.stringify(b[k][0]) !== JSON.stringify(a[k][0]))) ut[k] = b[k];
  return ut;
}
/* Raden som någon av personerna i vilka får se den, eller null. Namn och betyg får alla se.
   Sparade, tjänster, stängda tips och enheter med aviseringar är personens egna. Av andras tips syns bara de
   som är till en själv, inte vilka fler som fick dem. */
function synlig(k, v, vilka) {
  const m = RAD.exec(k); if (!m || !Array.isArray(v)) return null;
  if (/^[pmt]/.test(k) || vilka.includes(m[2])) return v;
  if (k[0] !== 'r' || !Array.isArray(v[0])) return null;
  const till = v[0].filter((x) => Array.isArray(x) && vilka.includes(x[0]));
  return till.length ? [till, v[1]] : null;
}
module.exports = { RAD, rad, egna, nyare, synlig };
