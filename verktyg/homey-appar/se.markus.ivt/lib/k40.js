'use strict';

/* Boschs lokala API för gatewayen K 40 RF (github.com/bosch-home-comfort/api-docs).
 *
 *  - HTTPS. Port 9442 för token (POST /auth/token), port 9443 för att läsa.
 *  - Token: tryck WLAN + Wireless på gatewayen i en sekund, sedan inom fem
 *    minuter POST med Login och Pass från etiketten (Pass utan bindestreck).
 *    Token går aldrig ut.
 *  - Gatewayens certifikat är självsignerat och utställt på ett enhets-id, inte
 *    på adressen – därför kontrolleras det inte (bara på det egna nätet).
 *  - Bara läsning.
 */

const https = require('https');

const AGENT = new https.Agent({ rejectUnauthorized: false, keepAlive: true, maxSockets: 4 });

function anrop(host, port, sokvag, opt) {
  opt = opt || {};
  return new Promise((resolve, reject) => {
    const req = https.request({
      host, port, path: sokvag, method: opt.method || 'GET', agent: AGENT,
      headers: Object.assign({ Accept: 'application/json' }, opt.headers || {}),
      timeout: opt.timeout || 15000,
    }, (res) => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { data += c; });
      res.on('end', () => {
        let j = null;
        try { j = data ? JSON.parse(data) : null; } catch (e) { /* ej json */ }
        if (res.statusCode >= 200 && res.statusCode < 300) return resolve(j);
        const fel = new Error(sokvag + ' svarade ' + res.statusCode + (j && (j.error_description || j.error) ? ': ' + (j.error_description || j.error) : (data ? ': ' + data.slice(0, 160) : '')));
        fel.status = res.statusCode;
        fel.kod = j && j.error;
        reject(fel);
      });
    });
    req.on('timeout', () => { req.destroy(Object.assign(new Error('Gatewayen svarar inte (' + host + ')'), { natverk: true })); });
    req.on('error', (e) => { if (!e.natverk) e.natverk = true; reject(e); });
    if (opt.body) req.write(opt.body);
    req.end();
  });
}

async function hamtaToken(host, login, pass, namn) {
  const body = new URLSearchParams({
    grant_type: 'password',
    username: String(login || '').trim(),
    password: String(pass || '').replace(/-/g, '').replace(/\s/g, ''),
    client_name: namn || 'Homey',
  }).toString();
  try {
    const j = await anrop(host, 9442, '/auth/token', {
      method: 'POST', body,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) },
    });
    if (!j || !j.access_token) throw new Error('Gatewayen gav ingen token.');
    return j.access_token;
  } catch (e) {
    if (e.status === 412) throw new Error('Tryck på WLAN- och Wireless-knapparna på gatewayen samtidigt i en sekund (lamporna blinkar blått) och försök igen inom fem minuter.');
    if (e.status === 400) throw new Error('Login eller Pass stämmer inte. Skriv dem exakt som på etiketten på gatewayen.');
    if (e.status === 507) throw new Error('Gatewayen har för många kopplade program. Återställ gatewayen eller ta bort gamla kopplingar.');
    if (e.natverk) throw new Error('Når inte gatewayen på ' + host + '. Kontrollera adressen och att Homey är på samma nät.');
    throw e;
  }
}

async function las(host, token, sokvag) {
  return anrop(host, 9443, sokvag, { headers: { Authorization: 'Bearer ' + token } });
}

/* Ett värde ur ett svar: {value} för enkla värden. För energin ({values} eller
 * en lista) letas nyckeln upp var den än ligger. */
function varde(j) {
  if (j == null) return null;
  if (typeof j !== 'object') return j;
  if ('value' in j && (typeof j.value !== 'object' || j.value === null)) return j.value;
  return null;
}
function hitta(j, nyckel, djup) {
  djup = djup || 0;
  if (j == null || djup > 6) return null;
  if (Array.isArray(j)) {
    for (const x of j) {
      if (x && typeof x === 'object' && (x.id === nyckel || x.name === nyckel || x.type === nyckel) && 'value' in x && typeof x.value !== 'object') return x.value;
      const r = hitta(x, nyckel, djup + 1);
      if (r != null) return r;
    }
    return null;
  }
  if (typeof j === 'object') {
    if (nyckel in j) {
      const v = j[nyckel];
      if (typeof v === 'number' || typeof v === 'string') return v;
      if (v && typeof v === 'object' && 'value' in v && typeof v.value !== 'object') return v.value;
    }
    for (const k of Object.keys(j)) {
      const r = hitta(j[k], nyckel, djup + 1);
      if (r != null) return r;
    }
  }
  return null;
}

module.exports = { hamtaToken, las, varde, hitta };
