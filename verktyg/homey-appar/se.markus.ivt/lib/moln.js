'use strict';

/* Boschs moln (POINTT) – samma väg som mobilappen IVT Anywhere II.
 *
 * Gatewayens lokala API går bara att läsa. För att ändra något (t.ex. poolens
 * börvärde) skickas värdet till Boschs server, och gatewayen hämtar det inom
 * ungefär 30 sekunder.
 *
 *  - Inloggning: SingleKey ID med OAuth-kod och PKCE. SingleKey godtar bara
 *    Bosch-appens egen adress att skicka tillbaka till, så webbläsaren kan inte
 *    lämna koden till Homey: man loggar in i webbläsaren och klistrar in
 *    adressen den försökte öppna (com.bosch.tt.dashtt.pointt://app/login?code=…).
 *  - Uppdateringsnyckeln (refresh token) går bara att använda en gång och byts
 *    vid varje förnyelse, så förnyelserna körs en i taget och den nya sparas direkt.
 *  - Inte officiellt. För många anrop ger 429 och kan stänga ute även mobilappen
 *    en stund, så anropen går i kö med paus emellan och appen läser sparsamt.
 *
 * Fakta om API:t från serbanb11/homecom_alt och beolink/HA-IVT-Bosch-Rego-Local-Easyconf
 * (lästa 2026-12-06): GET gateways/, GET|PUT gateways/<id>/resource<sökväg>
 * med {"value": …}. En "mapp" svarar med references, ett värde med value.
 */

const https = require('https');
const crypto = require('crypto');

const AUTHORIZE = 'https://singlekey-id.com/auth/connect/authorize';
const TOKEN_URL = 'https://singlekey-id.com/auth/connect/token';
const CLIENT_ID = '762162C0-FA2D-4540-AE66-6489F189FADC';
const REDIRECT = 'com.bosch.tt.dashtt.pointt://app/login';
const STIL = 'tt_bsch';
const SCOPE = 'openid email profile offline_access pointt.gateway.claiming pointt.gateway.removal '
  + 'pointt.gateway.list pointt.gateway.users pointt.gateway.resource.dashapp '
  + 'pointt.castt.flow.token-exchange bacon hcc.tariff.read';
const API = 'https://pointt-api.bosch-thermotechnology.com/pointt-api/api/v1/';

const PAUS_MS = 1500;               /* minst så här länge mellan två anrop */
const VILA_429_MS = 15 * 60 * 1000; /* efter 429: inga anrop på en kvart */

function b64url(buf) { return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }

/* En ny inloggning: adressen att öppna och verifieraren som ska sparas till koden kommer. */
function nyInloggning() {
  const verifier = b64url(crypto.randomBytes(64)).slice(0, 86);
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  const q = new URLSearchParams({
    redirect_uri: REDIRECT, client_id: CLIENT_ID, response_type: 'code', prompt: 'login',
    state: b64url(crypto.randomBytes(16)), nonce: b64url(crypto.randomBytes(16)), scope: SCOPE,
    code_challenge: challenge, code_challenge_method: 'S256', style_id: STIL,
  });
  return { verifier, url: AUTHORIZE + '?' + q.toString() };
}

/* Koden ur det som klistrades in: hela adressen, konsolraden eller bara koden. */
function kodFran(text) {
  const t = String(text || '').trim();
  const m = t.match(/[?&]code=([^&'"\s]+)/);
  return decodeURIComponent(m ? m[1] : t.replace(/^['"\s]+|['"\s]+$/g, ''));
}

function begaran(url, opt) {
  opt = opt || {};
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = https.request({
      host: u.hostname, path: u.pathname + u.search, method: opt.method || 'GET',
      headers: Object.assign({ Accept: 'application/json' }, opt.headers || {}),
      timeout: opt.timeout || 20000,
    }, (res) => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { data += c; });
      res.on('end', () => {
        let j = null;
        try { j = data ? JSON.parse(data) : null; } catch (e) { /* ej json */ }
        resolve({ status: res.statusCode, j, text: data });
      });
    });
    req.on('timeout', () => req.destroy(Object.assign(new Error('Boschs server svarar inte'), { natverk: true })));
    req.on('error', (e) => { e.natverk = true; reject(e); });
    if (opt.body) req.write(opt.body);
    req.end();
  });
}

async function tokenAnrop(form) {
  const body = new URLSearchParams(form).toString();
  const r = await begaran(TOKEN_URL, {
    method: 'POST', body, timeout: 60000,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) },
  });
  if (r.status !== 200 || !r.j || !r.j.access_token) {
    const fel = new Error('SingleKey ID godtog inte inloggningen (' + r.status + '): ' + String(r.text || '').slice(0, 160));
    fel.inloggning = true;
    throw fel;
  }
  return r.j;
}

/* När åtkomstnyckeln går ut (läses ur nyckeln utan kontroll, den är bara en klocka). */
function utgar(token) {
  try { return JSON.parse(Buffer.from(String(token).split('.')[1], 'base64').toString('utf8')).exp * 1000; } catch (e) { return 0; }
}

class Moln {

  /* lagra(): { access, refresh, gateway } ur appens inställningar; spara(x) skriver tillbaka. */
  constructor(lagra, spara, logga) {
    this._lagra = lagra;
    this._spara = spara;
    this._logga = logga || (() => {});
    this._ko = Promise.resolve();
    this._senast = 0;
    this._vilaTill = 0;
    this._tokenPagar = null;
  }

  get inloggad() { const s = this._lagra() || {}; return !!(s.refresh && s.gateway); }
  get gateway() { return (this._lagra() || {}).gateway || null; }

  /* Koden från webbläsaren → nycklar → gatewayen på kontot. */
  async loggaIn(kod, verifier) {
    const j = await tokenAnrop({ code: kodFran(kod), grant_type: 'authorization_code', redirect_uri: REDIRECT, client_id: CLIENT_ID, code_verifier: verifier });
    this._spara({ access: j.access_token, refresh: j.refresh_token, gateway: null });
    const lista = await this.anrop('GET', 'gateways/');
    const gw = (Array.isArray(lista) ? lista : []).filter(g => g && g.deviceId);
    if (!gw.length) throw new Error('Inloggad, men kontot har ingen gateway.');
    const vald = gw.find(g => /k40/i.test(g.deviceType || '')) || gw[0];
    this._spara(Object.assign({}, this._lagra(), { gateway: String(vald.deviceId), typ: vald.deviceType || null }));
    this._logga('Molnet: inloggad, gateway ' + vald.deviceId + ' (' + (vald.deviceType || '?') + ')' + (gw.length > 1 ? ', ' + gw.length + ' gatewayer på kontot' : ''));
    return { gateway: String(vald.deviceId), typ: vald.deviceType || null, antal: gw.length };
  }

  loggaUt() { this._spara({}); this._logga('Molnet: utloggad'); }

  async _token(tvinga) {
    const s = this._lagra() || {};
    if (!tvinga && s.access && utgar(s.access) - Date.now() > 5 * 60 * 1000) return s.access;
    if (this._tokenPagar) return this._tokenPagar;
    this._tokenPagar = (async () => {
      const nu = this._lagra() || {};
      if (!nu.refresh) throw Object.assign(new Error('Inte inloggad i Boschs moln. Logga in i appens inställningar.'), { inloggning: true });
      try {
        const j = await tokenAnrop({ grant_type: 'refresh_token', client_id: CLIENT_ID, refresh_token: nu.refresh });
        this._spara(Object.assign({}, nu, { access: j.access_token, refresh: j.refresh_token || nu.refresh }));
        return j.access_token;
      } catch (e) {
        if (e.inloggning) this._logga('Molnet: förnyelsen nekades – logga in igen i appens inställningar.');
        throw e;
      }
    })().finally(() => { this._tokenPagar = null; });
    return this._tokenPagar;
  }

  /* Alla anrop går i kö, ett i taget med paus emellan. */
  anrop(method, sokvag, body) {
    const jobb = this._ko.then(() => this._anrop(method, sokvag, body));
    this._ko = jobb.catch(() => {});
    return jobb;
  }

  async _anrop(method, sokvag, body) {
    if (Date.now() < this._vilaTill) throw new Error('Boschs moln bad oss vänta (429). Försöker igen efter ' + new Date(this._vilaTill).toLocaleTimeString('sv-SE', { timeZone: 'Europe/Stockholm', hour: '2-digit', minute: '2-digit' }) + '.');
    const vanta = this._senast + PAUS_MS - Date.now();
    if (vanta > 0) await new Promise(r => setTimeout(r, vanta));
    let r;
    for (const forsok of [0, 1]) {
      const token = await this._token(forsok === 1);
      const data = body === undefined ? null : JSON.stringify(body);
      const headers = { Authorization: 'Bearer ' + token };
      if (data) { headers['Content-Type'] = 'application/json; charset=UTF-8'; headers['Content-Length'] = Buffer.byteLength(data); }
      this._senast = Date.now();
      r = await begaran(API + sokvag, { method, headers, body: data });
      if (r.status !== 401) break;
    }
    if (r.status === 429) {
      this._vilaTill = Date.now() + VILA_429_MS;
      this._logga('Molnet: 429 – för många anrop. Pausar en kvart.');
      throw new Error('Boschs moln ber oss sakta ner (429).');
    }
    if (r.status >= 400) {
      const fel = new Error('Boschs moln svarade ' + r.status + ' på ' + method + ' ' + sokvag + (r.text ? ': ' + r.text.slice(0, 160) : ''));
      fel.status = r.status;
      throw fel;
    }
    return r.j;
  }

  hamta(sokvag) { return this.anrop('GET', 'gateways/' + encodeURIComponent(this.gateway) + '/resource' + sokvag); }

  async skriv(sokvag, value) {
    await this.anrop('PUT', 'gateways/' + encodeURIComponent(this.gateway) + '/resource' + sokvag, { value });
    this._logga('Molnet: skrev ' + sokvag + ' = ' + JSON.stringify(value));
  }

  /* Går igenom en "mapp" och dess undermappar. Ger en lista med värden:
   * { id, type, writeable, value, unit, min, max, allowed }. Högst max anrop. */
  async utforska(start, max) {
    max = max || 40;
    const ut = [];
    const ko = [start];
    let anrop = 0;
    while (ko.length && anrop < max) {
      const s = ko.shift();
      let j;
      try { anrop++; j = await this.hamta(s); } catch (e) { ut.push({ id: s, fel: e.message }); if (e.status === 429) break; continue; }
      if (!j) continue;
      if (Array.isArray(j.references)) {
        for (const r of j.references) if (r && r.id) ko.push(String(r.id));
      } else {
        ut.push({ id: j.id || s, type: j.type, writeable: j.writeable, value: j.value, unit: j.unitOfMeasure, min: j.minValue, max: j.maxValue, allowed: j.allowedValues });
      }
    }
    if (ko.length) ut.push({ id: '…', fel: 'Slutade efter ' + max + ' anrop, kvar: ' + ko.slice(0, 10).join(', ') });
    return ut;
  }
}

module.exports = { Moln, nyInloggning, kodFran };
