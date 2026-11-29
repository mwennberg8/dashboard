'use strict';

const Homey = require('homey');

/* Parning: nycklarna (en gång) → logga in hos Volvo → välj bilarna på kontot.
 * Alla bilar på samma konto delar inloggningen. Två bilar på olika Volvo-konton
 * läggs till var för sig (logga in med det andra kontot andra gången). */
class BilDriver extends Homey.Driver {

  async onInit() {
    this.log('Bil-drivrutinen startade');
  }

  _inloggningsSteg(session, klar) {
    let verifierare = null;
    session.setHandler('hamta_nycklar', async () => {
      const n = this.homey.app.nycklar();
      return { clientId: n.clientId || '', apiKey: n.apiKey || '', harSecret: !!n.secret, offline: n.offline !== false, styr: n.styr !== false, redirect: require('../../app').REDIRECT };
    });
    session.setHandler('spara_nycklar', async (n) => {
      const fore = this.homey.app.nycklar();
      if (!n.secret && fore.secret) n.secret = fore.secret;   /* tomt fält = behåll den sparade */
      this.homey.app.sparaNycklar(n);
      return true;
    });
    session.setHandler('showView', async (vy) => {
      if (vy !== 'login_oauth2') return;
      const { url, verifierare: v } = this.homey.app.inloggning();
      verifierare = v;
      const cb = await this.homey.cloud.createOAuth2Callback(url);
      cb.on('url', u => session.emit('url', u))
        .on('code', async (kod) => {
          if (kod instanceof Error) {
            this.homey.app.logga('Inloggningen avbröts: ' + kod.message);
            session.emit('error', kod.message);
            return;
          }
          try {
            const kontoId = await this.homey.app.loggaIn(kod, verifierare);
            await klar(kontoId);
            session.emit('authorized');
          } catch (e) {
            this.homey.app.logga('Inloggningen misslyckades: ' + e.message);
            session.emit('error', e.message);
          }
        });
    });
  }

  async onPair(session) {
    let kontoId = null;
    this._inloggningsSteg(session, async (id) => { kontoId = id; });
    session.setHandler('list_devices', async () => {
      if (!kontoId) throw new Error('Logga in först.');
      const lista = await this.homey.app.api(kontoId, '/connected-vehicle/v2/vehicles');
      const vins = ((lista && lista.data) || []).map(v => v.vin).filter(Boolean);
      if (!vins.length) throw new Error('Volvo-kontot har inga bilar kopplade till den här API-applikationen.');
      const ut = [];
      for (const vin of vins) {
        let modell = 'Volvo';
        try {
          const d = await this.homey.app.api(kontoId, '/connected-vehicle/v2/vehicles/' + encodeURIComponent(vin));
          const x = (d && d.data) || {};
          modell = ((x.descriptions && x.descriptions.model) || 'Volvo') + (x.modelYear ? ' ' + x.modelYear : '');
        } catch (e) { this.homey.app.logga('Kunde inte läsa modell för ' + vin.slice(-6) + ': ' + e.message); }
        ut.push({ name: modell + ' (' + vin.slice(-4) + ')', data: { id: vin }, store: { konto: kontoId } });
      }
      this.homey.app.logga('Bilar på kontot: ' + ut.map(d => d.name).join(', '));
      return ut;
    });
  }

  /* Reparera: logga in igen. Bilen (och alla bilar på samma konto) får den nya inloggningen. */
  async onRepair(session, device) {
    this._inloggningsSteg(session, async (kontoId) => {
      const gammalt = device.getStore().konto;
      for (const d of this.getDevices()) {
        if (d === device || d.getStore().konto === gammalt) {
          await d.setStoreValue('konto', kontoId);
          await d.inloggningKlar().catch(() => {});
        }
      }
      this.homey.app.logga('Reparerad: ' + device.getName() + (gammalt !== kontoId ? ' (nytt konto)' : ''));
    });
  }
}

module.exports = BilDriver;
