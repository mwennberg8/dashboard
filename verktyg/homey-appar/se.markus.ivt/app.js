'use strict';

/* IVT (lokal) – värmepumpen via gatewayen K 40 RF och Boschs lokala API.
 * Allt läses direkt från gatewayen på det egna nätet, utan moln. Appen håller
 * en logg (appens inställningar) över kopplingen och det som inte gick att läsa. */

const Homey = require('homey');
const { Moln, nyInloggning } = require('./lib/moln');

class IvtApp extends Homey.App {
  async onInit() {
    this.logga('Appen startade (version ' + this.manifest.version + ')');
    this.homey.flow.getActionCard('uppdatera_nu').registerRunListener(a => a.device.uppdatera(true).then(() => true));

    /* 1.1.0: Boschs moln för det som ska ändras (lokalt går det bara att läsa). */
    this.moln = new Moln(
      () => this.homey.settings.get('moln') || {},
      (x) => this.homey.settings.set('moln', x),
      (t) => this.logga(t),
    );
    this.homey.flow.getActionCard('stall_pool').registerRunListener(a => a.device.stallPool(a.temperatur).then(() => true));
    this.homey.flow.getActionCard('skriv_varde').registerRunListener(async (a) => {
      const sokvag = String(a.sokvag || '').trim();
      if (!/^\/[A-Za-z0-9_/]+$/.test(sokvag)) throw new Error('Sökvägen ska se ut som /pool/setpoint.');
      const t = String(a.varde).trim();
      const v = t !== '' && Number.isFinite(Number(t)) ? Number(t) : t;
      await this.moln.skriv(sokvag, v);
      return true;
    });
  }

  /* Inställningssidan: steg 1 ger adressen att öppna, steg 2 tar emot det som klistras in. */
  molnStart() {
    const l = nyInloggning();
    this.homey.settings.set('moln_verifier', l.verifier);
    return { url: l.url };
  }

  async molnKod(kod) {
    const verifier = this.homey.settings.get('moln_verifier');
    if (!verifier) throw new Error('Tryck på Logga in först.');
    const r = await this.moln.loggaIn(kod, verifier);
    this.homey.settings.unset('moln_verifier');
    /* Leta upp poolens börvärde direkt. */
    for (const d of this._pumpar()) await d.hittaPool().catch(e => this.logga('Pool: ' + e.message));
    return r;
  }

  molnUt() {
    this.moln.loggaUt();
    return { ok: true };
  }

  molnStatus() {
    const m = this.homey.settings.get('moln') || {};
    return { inloggad: this.moln.inloggad, gateway: m.gateway || null, typ: m.typ || null };
  }

  /* Visar vad gatewayen har under en sökväg i molnet (för felsökning och för att hitta nya värden). */
  async molnUtforska(sokvag, max) {
    if (!this.moln.inloggad) throw new Error('Inte inloggad i Boschs moln.');
    const s = String(sokvag || '/pool').trim();
    if (!/^\/[A-Za-z0-9_/]*$/.test(s)) throw new Error('Ogiltig sökväg.');
    return this.moln.utforska(s, Math.min(80, Number(max) || 40));
  }

  _pumpar() {
    try { return this.homey.drivers.getDriver('varmepump').getDevices(); } catch (e) { return []; }
  }

  logga(text) {
    this.log(text);
    const l = this.homey.settings.get('logg') || [];
    l.unshift({ t: Date.now(), m: String(text).slice(0, 600) });
    this.homey.settings.set('logg', l.slice(0, 300));
  }

  /* Gatewayer som hittats med mDNS (_hvac-open-api._tcp). */
  hittade() {
    try {
      const r = this.homey.discovery.getStrategy('k40').getDiscoveryResults();
      return Object.values(r || {}).map(x => ({ host: x.address, namn: x.name || x.host || x.address })).filter(x => x.host);
    } catch (e) { return []; }
  }

  status() {
    return this._pumpar().map(d => d.statusText());
  }
}

module.exports = IvtApp;
