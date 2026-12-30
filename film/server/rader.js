'use strict';
/* Raderna i film_sedda_v2 (se film/film.js) och vad en inbjuden får skriva.
   Används av både gast.js, som tar emot, och brygga.js, som inte litar på gast.js. */
const RAD = /^(p|j|s?[mt]\d{1,9})\.([a-z0-9]{1,12})$/;
const MAX_RADER = 20000;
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
module.exports = { RAD, egna, nyare };
