'use strict';

const Homey = require('homey');
const k40 = require('../../lib/k40');

/* Parning: adress, Login och Pass från etiketten, knapptryck på gatewayen →
 * en token som aldrig går ut → enheten. Reparera = hämta en ny token. */
class VarmepumpDriver extends Homey.Driver {

  _koppling(session, klar, reparation) {
    session.setHandler('reparation', async () => !!reparation);
    session.setHandler('forslag', async () => {
      const h = this.homey.app.hittade();
      return { hittade: h, host: (h[0] && h[0].host) || '' };
    });
    session.setHandler('koppla', async (d) => {
      const host = String(d.host || '').trim().replace(/^https?:\/\//, '').replace(/[:/].*$/, '');
      if (!host) throw new Error('Fyll i gatewayens adress.');
      if (!d.login || !d.pass) throw new Error('Fyll i Login och Pass från etiketten på gatewayen.');
      const token = await k40.hamtaToken(host, d.login, d.pass, 'Homey');
      let info = {};
      try {
        const [brand, fw, typ] = await Promise.all([
          k40.las(host, token, '/gateway/brand').catch(() => null),
          k40.las(host, token, '/gateway/versionFirmware').catch(() => null),
          k40.las(host, token, '/system/type').catch(() => null),
        ]);
        info = { brand: k40.varde(brand), fw: k40.varde(fw), typ: k40.varde(typ) };
      } catch (e) { /* bara information */ }
      this.homey.app.logga('Kopplad till gatewayen ' + host + ' (' + [info.brand, info.typ, info.fw && 'fw ' + info.fw].filter(Boolean).join(', ') + ')');
      await klar({ host, token, info });
      return info;
    });
  }

  async onPair(session) {
    let ny = null;
    this._koppling(session, async (x) => { ny = x; });
    session.setHandler('list_devices', async () => {
      if (!ny) throw new Error('Koppla gatewayen först.');
      return [{
        name: 'Värmepump' + (ny.info.brand ? ' (' + ny.info.brand + ')' : ''),
        data: { id: 'k40-' + ny.host },
        store: { token: ny.token },
        settings: { host: ny.host },
      }];
    });
  }

  async onRepair(session, device) {
    this._koppling(session, async (x) => {
      await device.setStoreValue('token', x.token);
      await device.setSettings({ host: x.host }).catch(() => {});
      this.homey.app.logga('Reparerad: ny token för ' + x.host);
      await device.uppdatera(true).catch(() => {});
    }, true);
  }
}

module.exports = VarmepumpDriver;
