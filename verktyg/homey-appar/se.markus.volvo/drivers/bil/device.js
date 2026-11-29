'use strict';

const Homey = require('homey');

const SNABB_MS = 5 * 60 * 1000;          /* batteri, laddning, position, lås */
const LADDAR_MS = 2 * 60 * 1000;         /* när bilen laddar eller klimatet går */
const LANGSAM_MS = 30 * 60 * 1000;       /* mätarställning */

const LADDSTATUS = {
  CHARGING: 'Laddar', IDLE: 'Ansluten', SCHEDULED: 'Schemalagd', DONE: 'Klar',
  DISCHARGING: 'Laddar ur', ERROR: 'Fel', SMART_CHARGING: 'Smart laddning',
};

function varde(o, k) {
  const x = o && o[k];
  if (x == null) return null;
  if (typeof x !== 'object') return x;
  if (x.status && String(x.status).toUpperCase() === 'ERROR') return null;
  return x.value != null ? x.value : null;
}
function avstandKm(a1, o1, a2, o2) {
  const r = Math.PI / 180, R = 6371;
  const da = (a2 - a1) * r, dn = (o2 - o1) * r;
  const h = Math.sin(da / 2) ** 2 + Math.cos(a1 * r) * Math.cos(a2 * r) * Math.sin(dn / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

class BilDevice extends Homey.Device {

  async onInit() {
    this.vin = this.getData().id;
    this._snabbAt = 0;
    this._langsamAt = 0;
    this._felI = 0;
    this.registerCapabilityListener('locked', async (las) => {
      await this.kommando(las ? 'lock' : 'unlock');
      this.homey.setTimeout(() => this.uppdatera(true).catch(() => {}), 20000);
    });
    this.registerCapabilityListener('bil_klimat', async (pa) => {
      await this.klimat(pa, true);
    });
    this._timer = this.homey.setInterval(() => this.tick().catch(e => this.error(e)), 60 * 1000);
    this.homey.setTimeout(() => this.uppdatera(true).catch(() => {}), 3000);
  }

  onDeleted() { if (this._timer) this.homey.clearInterval(this._timer); }

  get app() { return this.homey.app; }
  get konto() { return this.getStore().konto; }
  logga(t) { this.app.logga(this.getName() + ': ' + t); }

  async tick() {
    const laddar = this.getCapabilityValue('bil_laddstatus') === 'Laddar' || this.getCapabilityValue('bil_klimat') === true;
    const intervall = laddar ? LADDAR_MS : SNABB_MS;
    if (Date.now() - this._snabbAt >= intervall) await this.uppdatera(false);
  }

  async inloggningKlar() {
    await this.unsetWarning().catch(() => {});
    await this.setAvailable().catch(() => {});
    await this.uppdatera(true);
  }
  async inloggningGick() {
    await this.setUnavailable('Inloggningen hos Volvo har gått ut. Välj Reparera och logga in igen med "Kom ihåg mig" ikryssat.').catch(() => {});
  }

  async satt(cap, v) {
    if (v == null || (typeof v === 'number' && !isFinite(v))) return;
    if (!this.hasCapability(cap)) return;
    if (this.getCapabilityValue(cap) !== v) await this.setCapabilityValue(cap, v).catch(e => this.error(cap, e.message));
  }

  /* Hämtar allt. Varje del för sig – fallerar en fortsätter de andra. */
  async uppdatera(allt) {
    if (this._uppdaterar) return this._uppdaterar;
    this._uppdaterar = (async () => {
      const v = encodeURIComponent(this.vin);
      const fel = [];
      let lyckade = 0, ogiltig = false, natverk = false;
      const del = async (namn, f) => {
        try { await f(); lyckade++; } catch (e) {
          if (e.ogiltig) ogiltig = true;
          if (e.natverk) natverk = true;
          fel.push(namn + ': ' + e.message);
        }
      };

      await del('energi', async () => {
        const j = await this.app.api(this.konto, '/energy/v2/vehicles/' + v + '/state');
        const d = (j && j.data) || j || {};
        await this.satt('measure_battery', varde(d, 'batteryChargeLevel'));
        await this.satt('bil_rackvidd', varde(d, 'electricRange'));
        const ansl = varde(d, 'chargerConnectionStatus');
        const st = varde(d, 'chargingStatus');
        if (ansl != null) await this.satt('bil_ansluten', String(ansl).toUpperCase() === 'CONNECTED');
        let txt = null;
        if (ansl != null && String(ansl).toUpperCase() !== 'CONNECTED') txt = 'Ej ansluten';
        else if (st != null) txt = LADDSTATUS[String(st).toUpperCase()] || String(st);
        await this.satt('bil_laddstatus', txt);
        await this.satt('bil_laddeffekt', varde(d, 'chargingPower'));
        await this.satt('bil_tid_kvar', varde(d, 'estimatedChargingTimeToTargetBatteryChargeLevel'));
        await this.satt('bil_laddmal', varde(d, 'targetBatteryChargeLevel'));
        await this.satt('bil_laddstrom', varde(d, 'chargingCurrentLimit'));
      });

      await del('position', async () => {
        const j = await this.app.api(this.konto, '/location/v1/vehicles/' + v + '/location');
        const g = j && j.data && j.data.geometry;
        const c = g && g.coordinates;
        if (!c || c.length < 2) return;
        const lon = Number(c[0]), lat = Number(c[1]);
        await this.satt('bil_position', lat.toFixed(5) + ', ' + lon.toFixed(5));
        let hemLat = null, hemLon = null;
        try { hemLat = this.homey.geolocation.getLatitude(); hemLon = this.homey.geolocation.getLongitude(); } catch (e) { /* okänt */ }
        if (hemLat != null && hemLon != null) {
          const km = avstandKm(hemLat, hemLon, lat, lon);
          await this.satt('bil_avstand', Math.round(km * 10) / 10);
          await this.satt('bil_hemma', km < 0.2);
        }
      });

      await del('lås', async () => {
        const j = await this.app.api(this.konto, '/connected-vehicle/v2/vehicles/' + v + '/doors');
        const l = varde((j && j.data) || {}, 'centralLock');
        if (l != null) await this.satt('locked', String(l).toUpperCase() === 'LOCKED');
      });

      await del('motor', async () => {
        const j = await this.app.api(this.konto, '/connected-vehicle/v2/vehicles/' + v + '/engine-status');
        const m = varde((j && j.data) || {}, 'engineStatus');
        if (m != null) await this.satt('bil_motor', String(m).toUpperCase() === 'RUNNING');
      });

      if (allt || Date.now() - this._langsamAt > LANGSAM_MS) {
        await del('mätare', async () => {
          const j = await this.app.api(this.konto, '/connected-vehicle/v2/vehicles/' + v + '/odometer');
          await this.satt('bil_matare', varde((j && j.data) || {}, 'odometer'));
          this._langsamAt = Date.now();
        });
      }

      this._snabbAt = Date.now();
      if (ogiltig) {
        await this.inloggningGick();
      } else if (lyckade) {
        const t = new Date().toLocaleTimeString('sv-SE', { timeZone: 'Europe/Stockholm', hour: '2-digit', minute: '2-digit' });
        await this.satt('bil_uppdaterad', t + (fel.length ? ' (delvis)' : ''));
        await this.unsetWarning().catch(() => {});
        await this.setAvailable().catch(() => {});
        if (fel.length && Date.now() - this._felI > 6 * 3600 * 1000) { this._felI = Date.now(); this.logga('Delvis uppdaterad: ' + fel.join(' · ')); }
      } else if (fel.length) {
        /* Inget gick: bilen står kvar med senaste värdena och en varning – den försvinner inte. */
        await this.setWarning(natverk ? 'Når inte Volvo just nu – försöker igen.' : ('Kunde inte hämta: ' + fel[0])).catch(() => {});
        this.logga('Kunde inte uppdatera: ' + fel.join(' · '));
      }
    })();
    try { await this._uppdaterar; } finally { this._uppdaterar = null; }
  }

  async kommando(namn, body) {
    const j = await this.app.api(this.konto, '/connected-vehicle/v2/vehicles/' + encodeURIComponent(this.vin) + '/commands/' + namn, { method: 'POST', body: body || {}, timeout: 60000 });
    const st = j && j.data && (j.data.invokeStatus || j.data.status);
    this.logga('Kommando ' + namn + ': ' + (st || 'skickat') + (j && j.data && j.data.message ? ' – ' + j.data.message : ''));
    if (st && /FAIL|REJECT|TIMEOUT|ERROR|NOT_ALLOWED|UNKNOWN_CAR/i.test(String(st))) throw new Error('Bilen svarade ' + st);
    return st;
  }

  async klimat(pa, franKnapp) {
    await this.kommando(pa ? 'climatization-start' : 'climatization-stop');
    if (!franKnapp) await this.satt('bil_klimat', !!pa);
    return true;
  }
}

module.exports = BilDevice;
