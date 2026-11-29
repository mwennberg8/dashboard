'use strict';

/* Volvo (egen) – Homey-app för Volvos officiella API (developer.volvocars.com).
 *
 * Varför en egen app: inloggningen hålls av EN tokenhanterare per Volvo-konto,
 * som alla bilar på kontot delar. Volvo byter refresh-token vid varje förnyelse
 * (rotation) – om två bilar förnyar var för sig med samma token gör den ena den
 * andras ogiltig, och bilen "tappar kontakten". Här förnyas en gång i taget.
 *
 *  - Förnyas i god tid (två minuter före utgång) och dessutom minst var 20:e
 *    minut, så att Volvos inloggningssession aldrig hinner gå i vila (30 min).
 *  - Nätfel rör aldrig inloggningen: appen försöker igen och bilarna står kvar
 *    med senaste värdena och en varning. Bara när Volvo uttryckligen säger att
 *    inloggningen är ogiltig (invalid_grant) behöver man logga in igen.
 *  - Allt som händer med inloggningen skrivs i loggen (appens inställningar),
 *    bland annat hur länge Volvo säger att refresh-token gäller.
 */

const Homey = require('homey');
const crypto = require('crypto');

const AUTH = 'https://auth.volvocars.com/realms/volvocars/protocol/openid-connect';
const API = 'https://api.volvocars.com';
const REDIRECT = 'https://callback.athom.com/oauth2/callback';

/* Scopes: läsning av bil, energi och position, samt lås och klimat. offline_access
 * ger en inloggning som inte hänger på webbsessionen – den läggs till om man väljer det. */
const SCOPES = [
  'openid',
  'conve:vehicle_relation', 'conve:odometer_status', 'conve:lock_status', 'conve:doors_status',
  'conve:engine_status', 'conve:battery_charge_level',
  'energy:state:read', 'energy:capability:read',
];
/* Styrning och position. Volvo kan begränsa dem för opublicerade API-applikationer –
 * avmarkera dem i nyckelsteget om inloggningen säger "invalid_scope". */
const SCOPES_STYR = [
  'conve:commands', 'conve:command_accessibility', 'conve:lock', 'conve:unlock',
  'conve:climatization_start_stop', 'location:read',
];

const FORNYA_FORE_MS = 2 * 60 * 1000;      /* förnya när access-token har mindre kvar än så */
const HALL_VID_MS = 20 * 60 * 1000;        /* förnya minst så här ofta, även om token gäller */
const KONTROLL_MS = 60 * 1000;             /* hur ofta tokenhanteraren tittar */

function b64url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function jwtNyttolast(t) {
  try { return JSON.parse(Buffer.from(String(t).split('.')[1], 'base64').toString('utf8')); } catch (e) { return null; }
}
function klocka(ms) {
  if (!ms) return '–';
  const d = new Date(ms);
  return d.toLocaleString('sv-SE', { timeZone: 'Europe/Stockholm' });
}
function minuter(ms) { return Math.round(ms / 60000); }

class VolvoApp extends Homey.App {

  async onInit() {
    this._fornyar = {};            /* kontoId → pågående förnyelse (en i taget) */
    this._backoff = {};            /* kontoId → nästa försök efter nätfel */
    this.logga('Appen startade (version ' + this.manifest.version + ')');
    this.homey.setInterval(() => this.hallVid().catch(e => this.error(e)), KONTROLL_MS);
    this.trigInloggning = this.homey.flow.getDeviceTriggerCard('inloggning_kravs');
    this.homey.flow.getActionCard('klimat_start').registerRunListener(a => a.device.klimat(true));
    this.homey.flow.getActionCard('klimat_stopp').registerRunListener(a => a.device.klimat(false));
    this.homey.flow.getActionCard('uppdatera_nu').registerRunListener(a => a.device.uppdatera(true).then(() => true));
  }

  /* ---------- logg ---------- */
  logga(text) {
    this.log(text);
    const l = this.homey.settings.get('logg') || [];
    l.unshift({ t: Date.now(), m: String(text).slice(0, 500) });
    this.homey.settings.set('logg', l.slice(0, 300));
  }

  /* ---------- nycklar (från developer.volvocars.com) ---------- */
  nycklar() { return this.homey.settings.get('nycklar') || {}; }
  sparaNycklar(n) {
    const ny = {
      clientId: String(n.clientId || '').trim(),
      secret: String(n.secret || '').trim(),
      apiKey: String(n.apiKey || '').trim(),
      offline: n.offline !== false,
      styr: n.styr !== false,
    };
    if (!ny.clientId || !ny.secret || !ny.apiKey) throw new Error('Fyll i klient-id, klienthemlighet och VCC API-nyckel.');
    this.homey.settings.set('nycklar', ny);
    return ny;
  }

  /* ---------- konton och tokens ---------- */
  konton() { return this.homey.settings.get('konton') || {}; }
  konto(id) { return this.konton()[id] || null; }
  sparaKonto(k) {
    const alla = this.konton();
    alla[k.id] = k;
    this.homey.settings.set('konton', alla);
  }

  /* Inloggningsadressen, med PKCE. Verifieraren behålls av anroparen till koden kommer. */
  inloggning() {
    const n = this.nycklar();
    if (!n.clientId) throw new Error('Nycklarna saknas.');
    const verifierare = b64url(crypto.randomBytes(48));
    const utmaning = b64url(crypto.createHash('sha256').update(verifierare).digest());
    const scopes = SCOPES.concat(n.styr !== false ? SCOPES_STYR : [], n.offline ? ['offline_access'] : []);
    const q = new URLSearchParams({
      response_type: 'code',
      client_id: n.clientId,
      redirect_uri: REDIRECT,
      scope: scopes.join(' '),
      state: b64url(crypto.randomBytes(12)),
      code_challenge: utmaning,
      code_challenge_method: 'S256',
    });
    return { url: AUTH + '/auth?' + q.toString(), verifierare };
  }

  async _token(form, n) {
    n = n || this.nycklar();
    let res;
    try {
      res = await fetch(AUTH + '/token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Authorization: 'Basic ' + Buffer.from(n.clientId + ':' + n.secret).toString('base64'),
          Accept: 'application/json',
        },
        body: new URLSearchParams(form).toString(),
        signal: AbortSignal.timeout(20000),
      });
    } catch (e) {
      const fel = new Error('Når inte Volvos inloggning (' + (e.name === 'TimeoutError' ? 'svarar inte på 20 s' : e.message) + ')');
      fel.natverk = true;
      throw fel;
    }
    const text = await res.text();
    let j = null;
    try { j = JSON.parse(text); } catch (e) { /* ej json */ }
    if (!res.ok) {
      const fel = new Error('Volvos inloggning svarade ' + res.status + ': ' + ((j && (j.error_description || j.error)) || text.slice(0, 200)));
      fel.status = res.status;
      fel.oauth = j && j.error;
      if (res.status >= 500) fel.natverk = true;      /* tillfälligt fel hos Volvo */
      throw fel;
    }
    return j;
  }

  _tillKonto(j, fore) {
    const nu = Date.now();
    const p = jwtNyttolast(j.id_token) || jwtNyttolast(j.access_token) || {};
    const k = Object.assign({}, fore || {}, {
      id: (fore && fore.id) || p.sub || ('konto-' + nu),
      namn: p.email || p.preferred_username || (fore && fore.namn) || '',
      access: j.access_token,
      accessUtgar: nu + (Number(j.expires_in) || 1800) * 1000,
      refresh: j.refresh_token || (fore && fore.refresh),
      /* Keycloak berättar hur länge refresh-token gäller. 0 = så länge sessionen lever (offline). */
      refreshUtgar: j.refresh_expires_in ? nu + Number(j.refresh_expires_in) * 1000 : 0,
      senastFornyad: nu,
      ogiltig: false,
      fel: '',
    });
    return k;
  }

  async loggaIn(kod, verifierare) {
    const j = await this._token({ grant_type: 'authorization_code', code: kod, redirect_uri: REDIRECT, code_verifier: verifierare });
    const sub = (jwtNyttolast(j.id_token) || jwtNyttolast(j.access_token) || {}).sub;
    const fore = sub ? this.konto(sub) : null;
    const k = this._tillKonto(j, fore);
    this.sparaKonto(k);
    this.logga('Inloggad som ' + (k.namn || k.id) + '. Access-token gäller ' + minuter(k.accessUtgar - Date.now()) + ' min, '
      + (k.refreshUtgar ? 'refresh-token ' + minuter(k.refreshUtgar - Date.now()) + ' min' : 'refresh-token utan utgångstid (offline)')
      + (j.scope ? '. Scopes: ' + j.scope : ''));
    if (k.refreshUtgar && k.refreshUtgar - Date.now() < 2 * 3600 * 1000) {
      this.logga('OBS: Volvo ger bara en kort inloggning. Kryssa i "Kom ihåg mig" när du loggar in, annars går den ut.');
    }
    this.homey.api.realtime('konto', { id: k.id });
    /* Bilar på kontot som väntat på inloggning får försöka igen. */
    this.bilar(k.id).forEach(d => d.inloggningKlar().catch(() => {}));
    return k.id;
  }

  bilar(kontoId) {
    try {
      return this.homey.drivers.getDriver('bil').getDevices().filter(d => !kontoId || d.getStore().konto === kontoId);
    } catch (e) { return []; }
  }

  /* Förnya, en i taget per konto. */
  fornya(kontoId, varfor) {
    if (this._fornyar[kontoId]) return this._fornyar[kontoId];
    const p = (async () => {
      const k = this.konto(kontoId);
      if (!k || !k.refresh) throw Object.assign(new Error('Inte inloggad.'), { ogiltig: true });
      if (k.ogiltig) throw Object.assign(new Error('Inloggningen har gått ut – logga in igen.'), { ogiltig: true });
      try {
        const j = await this._token({ grant_type: 'refresh_token', refresh_token: k.refresh });
        const ny = this._tillKonto(j, k);
        this.sparaKonto(ny);
        delete this._backoff[kontoId];
        this.logga('Förnyad (' + (varfor || 'behov') + '). Access ' + minuter(ny.accessUtgar - Date.now()) + ' min, '
          + (ny.refreshUtgar ? 'refresh ' + minuter(ny.refreshUtgar - Date.now()) + ' min' : 'refresh utan utgångstid')
          + (j.refresh_token && j.refresh_token !== k.refresh ? ', ny refresh-token' : ''));
        return ny.access;
      } catch (e) {
        if (e.natverk) {
          const f = this._backoff[kontoId] || { n: 0 };
          f.n = Math.min(f.n + 1, 6);
          f.efter = Date.now() + [0, 30, 60, 120, 300, 600, 900][f.n] * 1000;
          this._backoff[kontoId] = f;
          this.logga('Förnyelsen misslyckades, försöker igen om ' + Math.round((f.efter - Date.now()) / 1000) + ' s: ' + e.message);
          throw e;
        }
        if (e.oauth === 'invalid_grant' || e.status === 400 || e.status === 401) {
          k.ogiltig = true;
          k.fel = e.message;
          this.sparaKonto(k);
          this.logga('Inloggningen avvisades av Volvo: ' + e.message + '. Senast förnyad ' + klocka(k.senastFornyad)
            + ', refresh-token skulle gälla till ' + (k.refreshUtgar ? klocka(k.refreshUtgar) : 'okänt') + '.');
          this.bilar(kontoId).forEach(d => {
            d.inloggningGick().catch(() => {});
            this.trigInloggning.trigger(d, {}, {}).catch(() => {});
          });
          e.ogiltig = true;
        } else {
          this.logga('Förnyelsen misslyckades: ' + e.message);
        }
        throw e;
      }
    })();
    this._fornyar[kontoId] = p;
    p.catch(() => {}).finally(() => { delete this._fornyar[kontoId]; });
    return p;
  }

  async accessToken(kontoId) {
    const k = this.konto(kontoId);
    if (!k) throw Object.assign(new Error('Inte inloggad.'), { ogiltig: true });
    if (k.ogiltig) throw Object.assign(new Error('Inloggningen har gått ut – logga in igen.'), { ogiltig: true });
    if (k.access && Date.now() < k.accessUtgar - FORNYA_FORE_MS) return k.access;
    const b = this._backoff[kontoId];
    if (b && Date.now() < b.efter && k.access && Date.now() < k.accessUtgar) return k.access;
    return this.fornya(kontoId, 'går ut');
  }

  /* Varje minut: förnya det som snart går ut, och håll sessionen vid liv. */
  async hallVid() {
    const alla = this.konton();
    for (const id of Object.keys(alla)) {
      const k = alla[id];
      if (!k || k.ogiltig || !k.refresh) continue;
      const b = this._backoff[id];
      if (b && Date.now() < b.efter) continue;
      const nu = Date.now();
      let varfor = null;
      if (nu > k.accessUtgar - FORNYA_FORE_MS) varfor = 'går ut';
      else if (nu - (k.senastFornyad || 0) > HALL_VID_MS) varfor = 'håller sessionen vid liv';
      else if (k.refreshUtgar && k.refreshUtgar - nu < 10 * 60 * 1000) varfor = 'refresh-token går ut snart';
      if (varfor) await this.fornya(id, varfor).catch(() => {});
    }
  }

  /* ---------- API ---------- */
  async api(kontoId, sokvag, opt) {
    opt = opt || {};
    const n = this.nycklar();
    for (let forsok = 0; forsok < 2; forsok++) {
      const token = forsok === 0 ? await this.accessToken(kontoId) : await this.fornya(kontoId, 'API sa 401');
      let res;
      try {
        res = await fetch(API + sokvag, {
          method: opt.method || 'GET',
          headers: Object.assign({
            Authorization: 'Bearer ' + token,
            'vcc-api-key': n.apiKey,
            Accept: 'application/json',
          }, opt.body ? { 'Content-Type': 'application/json' } : {}),
          body: opt.body ? JSON.stringify(opt.body) : undefined,
          signal: AbortSignal.timeout(opt.timeout || 30000),
        });
      } catch (e) {
        const fel = new Error('Når inte Volvos API (' + (e.name === 'TimeoutError' ? 'svarar inte' : e.message) + ')');
        fel.natverk = true;
        throw fel;
      }
      if (res.status === 401 && forsok === 0) continue;
      const text = await res.text();
      let j = null;
      try { j = text ? JSON.parse(text) : {}; } catch (e) { /* ej json */ }
      if (!res.ok) {
        const fel = new Error(sokvag + ' svarade ' + res.status + ': ' + ((j && (j.error && (j.error.message || j.error.description) || j.message)) || text.slice(0, 200)));
        fel.status = res.status;
        if (res.status >= 500 || res.status === 429) fel.natverk = true;
        throw fel;
      }
      return j;
    }
    throw new Error('Volvos API godtar inte inloggningen.');
  }

  /* För inställningssidan. */
  status() {
    const nu = Date.now();
    return Object.values(this.konton()).map(k => ({
      id: k.id, namn: k.namn, ogiltig: !!k.ogiltig, fel: k.fel || '',
      senastFornyad: klocka(k.senastFornyad),
      accessKvar: minuter(k.accessUtgar - nu),
      refreshKvar: k.refreshUtgar ? minuter(k.refreshUtgar - nu) : null,
      bilar: this.bilar(k.id).map(d => d.getName()),
    }));
  }
}

module.exports = VolvoApp;
module.exports.REDIRECT = REDIRECT;
