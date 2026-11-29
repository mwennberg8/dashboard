'use strict';

/* IVT (lokal) – värmepumpen via gatewayen K 40 RF och Boschs lokala API.
 * Allt läses direkt från gatewayen på det egna nätet, utan moln. Appen håller
 * en logg (appens inställningar) över kopplingen och det som inte gick att läsa. */

const Homey = require('homey');

class IvtApp extends Homey.App {
  async onInit() {
    this.logga('Appen startade (version ' + this.manifest.version + ')');
    this.homey.flow.getActionCard('uppdatera_nu').registerRunListener(a => a.device.uppdatera(true).then(() => true));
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
    try {
      return this.homey.drivers.getDriver('varmepump').getDevices().map(d => d.statusText());
    } catch (e) { return []; }
  }
}

module.exports = IvtApp;
