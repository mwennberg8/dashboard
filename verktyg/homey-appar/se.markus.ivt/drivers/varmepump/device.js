'use strict';

const Homey = require('homey');
const k40 = require('../../lib/k40');

/* Det som läses, var för sig: capability ← första sökvägen som svarar.
 * Sökvägar som gatewayen inte har (404) provas igen en gång per dygn.
 * En capability som ingen sökväg ger något för tas bort efter första läsningen. */
const PUNKTER = [
  ['measure_power.kompressor', ['/heatSources/compressor/powerElecActual', '/heatSources/hs1/refrigerant/compressorElecPowerActual']],
  ['measure_power.elpatron', ['/heatSources/eHeater/powerElecActual']],
  ['measure_temperature.framledning', ['/heatSources/actualSupplyTemperature', '/heatSources/hs1/supplyFlowCondenserTemp']],
  ['measure_temperature.retur', ['/heatSources/returnTemperature', '/heatSources/hs1/returnFlowTemp']],
  ['measure_temperature.framledning_bor', ['/heatSources/currentSupplySetpoint']],
  ['measure_temperature.varmvatten', ['/dhwCircuits/dhw1/actualTemp', '/heatSources/dhw/cylinderTemperature']],
  ['measure_temperature.varmvatten_topp', ['/heatSources/dhw/cylinderUpperTemp']],
  ['measure_temperature.kb_in', ['/heatSources/hs1/brineCircuit/collectorInflowTemp']],
  ['measure_temperature.kb_ut', ['/heatSources/hs1/brineCircuit/collectorOutflowTemp']],
  ['measure_temperature.ute', ['/system/sensors/temperatures/outdoor_t1']],
  ['measure_temperature.rum', ['/heatingCircuits/hc1/roomtemperature']],
  ['measure_temperature.pool', ['/pool/currentTemp']],
  ['ivt_modulering', ['/heatSources/actualModulation']],
  ['ivt_starter', ['/heatSources/hs1/numberOfStarts', '/heatSources/numberOfStarts']],
];
/* 1.0.1: emStatus är energihanterarens status (EEBus), inte pumpens läge – den
   säger "notConnected" även när pumpen värmer. Värmebehovet först. */
const LAGE = ['/heatSources/actualHeatDemand', '/dhwCircuits/dhw1/overallStatus'];
/* Energin: kWh sedan start, var för sig för värme och varmvatten. */
const ENERGI = { tot: '/heatSources/emon/totalConsumption', ch: '/heatSources/emon/chConsumption', dhw: '/heatSources/emon/dhwConsumption' };

const ENERGI_MS = 15 * 60 * 1000;
/* 1.1.0: poolens börvärde läses ur Boschs moln, sparsamt. */
const POOL_MS = 15 * 60 * 1000;
const POOL_CAP = 'target_temperature.pool';
/* Capabilities som kommit till efter 1.0.1 och läggs till på en befintlig enhet. */
const NYA = ['measure_temperature.pool'];
/* Poolens börvärde i molnet: floatValue, skrivbar, 10–45 °C hos IVT med K 40 RF. */
const KANDA_POOL = ['/pool/setpointTemp', '/pool/setpoint'];
const OMPROVA_MS = 24 * 3600 * 1000;

const LAGE_TXT = {
  activech: 'Värme', activedhw: 'Varmvatten', inactive: 'Vila', notconnected: 'Ej ansluten',
  ch: 'Värme', dhw: 'Varmvatten', frost: 'Frostskydd', off: 'Vila', none: 'Vila', idle: 'Vila',
  defrost: 'Avfrostning', cooling: 'Kyla', pool: 'Pool',
};

function tal(v) { const n = Number(v); return Number.isFinite(n) ? n : null; }

class VarmepumpDevice extends Homey.Device {

  async onInit() {
    this._saknas = {};        /* sökväg → när den svarade 404 */
    this._vald = {};          /* capability → sökvägen som fungerar */
    this._energiAt = 0;
    this._forstaKlar = false;
    this._fel = 0;
    this._poolAt = 0;
    const borttagna = this.getStoreValue('borttagna') || [];
    for (const cap of NYA) {
      if (!this.hasCapability(cap) && !borttagna.includes(cap)) await this.addCapability(cap).catch(e => this.error(cap, e.message));
    }
    this._poolLyssnare();
    this._starta();
    this.homey.setTimeout(() => this.uppdatera(true).catch(() => {}), 2000);
  }

  _starta() {
    if (this._timer) this.homey.clearInterval(this._timer);
    const s = Math.max(15, Number(this.getSetting('intervall')) || 60);
    this._timer = this.homey.setInterval(() => this.uppdatera(false).catch(e => this.error(e)), s * 1000);
  }

  onDeleted() { if (this._timer) this.homey.clearInterval(this._timer); }

  async onSettings({ changedKeys }) {
    if (changedKeys.includes('intervall')) this._starta();
    if (changedKeys.includes('host')) this.homey.setTimeout(() => this.uppdatera(true).catch(() => {}), 500);
    if (changedKeys.includes('pool_sokvag')) {
      this._poolAt = 0;
      this.homey.setTimeout(() => this.hittaPool().catch(e => this.logga('Pool: ' + e.message)), 500);
    }
  }

  /* ---- Poolens börvärde via Boschs moln (1.1.0) ---- */

  get molnet() { return this.homey.app.moln; }
  get poolSokvag() { return String(this.getSetting('pool_sokvag') || '').trim(); }

  _poolLyssnare() {
    if (this._lyssnar || !this.hasCapability(POOL_CAP)) return;
    this._lyssnar = true;
    this.registerCapabilityListener(POOL_CAP, v => this.stallPool(v, true));
  }

  /* Letar upp börvärdet under /pool i molnet (om det inte redan står i inställningarna)
   * och lägger till reglaget. Hela listan loggas så att man ser vad pumpen har. */
  async hittaPool() {
    if (!this.molnet || !this.molnet.inloggad) throw new Error('Inte inloggad i Boschs moln.');
    let sokvag = this.poolSokvag;
    let info = null;
    /* 1.1.1: molnet släpper bara igenom kända sökvägar (403 på /pool själv), så
       den kända sökvägen provas först. Funnen hos IVT med K 40 RF 2026-12-06. */
    if (!sokvag) {
      for (const kand of KANDA_POOL) {
        try {
          const j = await this.molnet.hamta(kand);
          if (j && j.value != null) { sokvag = kand; info = j; await this.setSettings({ pool_sokvag: kand }).catch(() => {}); break; }
        } catch (e) { if (e.status === 429) throw e; }
      }
    }
    if (!sokvag) {
      const lista = await this.molnet.utforska('/pool', 30);
      this.logga('Molnet, /pool: ' + (lista.map(x => x.fel ? x.id + ' (' + x.fel.slice(0, 60) + ')' : x.id + '=' + JSON.stringify(x.value) + (x.unit ? ' ' + x.unit : '') + (x.writeable ? ' [skrivbar]' : '')).join(' · ') || 'inget'));
      const kand = lista.filter(x => !x.fel && Number(x.writeable) === 1 && x.type === 'floatValue' && !/current|actual/i.test(x.id) && /setpoint|settemp|temp/i.test(x.id));
      info = kand.find(x => /setpoint/i.test(x.id)) || kand[0] || null;
      if (!info) throw new Error('Hittade inget skrivbart börvärde under /pool. Se loggen och skriv sökvägen i enhetens inställningar.');
      sokvag = info.id;
      await this.setSettings({ pool_sokvag: sokvag }).catch(() => {});
    } else if (!info) {
      info = await this.molnet.hamta(sokvag);
      if (!info || info.value == null) throw new Error(sokvag + ' gav inget värde.');
      if (Number(info.writeable) !== 1) this.logga('Varning: ' + sokvag + ' är markerad som ej skrivbar i molnet.');
    }
    if (!this.hasCapability(POOL_CAP)) await this.addCapability(POOL_CAP);
    const min = tal(info.minValue != null ? info.minValue : info.min), max = tal(info.maxValue != null ? info.maxValue : info.max);
    await this.setCapabilityOptions(POOL_CAP, {
      title: { en: 'Pool setpoint', sv: 'Pool, börvärde' },
      min: min != null ? min : 5, max: max != null ? max : 40, step: 0.5, decimals: 1,
    }).catch(e => this.error('pool-alternativ', e.message));
    this._poolLyssnare();
    const v = tal(info.value);
    if (v != null) await this.satt(POOL_CAP, v);
    this._poolAt = Date.now();
    this.logga('Pool: börvärdet är ' + sokvag + (v != null ? ' (' + v + ' °C' + (min != null ? ', ' + min + '–' + max : '') + ')' : '') + '.');
    return { sokvag, varde: v, min, max };
  }

  async stallPool(t, franReglaget) {
    const sokvag = this.poolSokvag;
    if (!sokvag) throw new Error('Poolens börvärde är inte hittat ännu. Logga in i Boschs moln i appens inställningar.');
    let v = Number(t);
    if (!Number.isFinite(v)) throw new Error('Ogiltig temperatur.');
    const o = this.hasCapability(POOL_CAP) ? this.getCapabilityOptions(POOL_CAP) : {};
    const min = tal(o.min), max = tal(o.max);
    if (min != null && v < min) throw new Error('Lägsta pooltemperatur är ' + min + ' °C.');
    if (max != null && v > max) throw new Error('Högsta pooltemperatur är ' + max + ' °C.');
    v = Math.round(v * 2) / 2;
    await this.molnet.skriv(sokvag, v);
    this.logga('Pool: börvärdet satt till ' + v + ' °C' + (franReglaget ? ' (reglaget)' : ''));
    if (!franReglaget) await this.satt(POOL_CAP, v);
    /* Molnet släpar: läs igen om en minut för att se att pumpen tog emot det. */
    this._poolAt = Date.now() - POOL_MS + 60 * 1000;
  }

  async _lasPool() {
    if (!this.poolSokvag || !this.molnet || !this.molnet.inloggad || !this.hasCapability(POOL_CAP)) return;
    if (Date.now() - this._poolAt < POOL_MS) return;
    this._poolAt = Date.now();
    try {
      const j = await this.molnet.hamta(this.poolSokvag);
      const v = tal(k40.varde(j));
      if (v != null) await this.satt(POOL_CAP, v);
    } catch (e) {
      if (!this._poolFelAt || Date.now() - this._poolFelAt > 6 * 3600 * 1000) { this._poolFelAt = Date.now(); this.logga('Pool: kunde inte läsa börvärdet: ' + e.message); }
    }
  }

  get host() { return String(this.getSetting('host') || '').trim(); }
  logga(t) { this.homey.app.logga(this.getName() + ': ' + t); }

  async satt(cap, v) {
    if (v == null || (typeof v === 'number' && !Number.isFinite(v))) return;
    if (!this.hasCapability(cap)) return;
    if (this.getCapabilityValue(cap) !== v) await this.setCapabilityValue(cap, v).catch(e => this.error(cap, e.message));
  }

  async _las(sokvag) {
    const s = this._saknas[sokvag];
    if (s && Date.now() - s < OMPROVA_MS) return { saknas: true };
    try {
      const j = await k40.las(this.host, this.getStoreValue('token'), sokvag);
      delete this._saknas[sokvag];
      return { j };
    } catch (e) {
      if (e.status === 404 || e.status === 400) { this._saknas[sokvag] = Date.now(); return { saknas: true }; }
      throw e;
    }
  }

  async uppdatera(allt) {
    if (this._pagar) return this._pagar;
    this._pagar = this._uppdatera(allt).finally(() => { this._pagar = null; });
    return this._pagar;
  }

  async _uppdatera(allt) {
    if (!this.host || !this.getStoreValue('token')) {
      await this.setUnavailable('Ingen koppling till gatewayen. Välj Reparera.').catch(() => {});
      return;
    }
    let lyckade = 0, natverk = 0, behorig = false;
    const fel = [];
    const borta = [];

    for (const [cap, vagar] of PUNKTER) {
      if (!this.hasCapability(cap)) continue;
      let fick = false;
      const ordning = this._vald[cap] ? [this._vald[cap]].concat(vagar.filter(v => v !== this._vald[cap])) : vagar;
      for (const v of ordning) {
        try {
          const r = await this._las(v);
          if (r.saknas) continue;
          const x = tal(k40.varde(r.j));
          if (x == null) continue;
          if (cap === 'ivt_starter' && x === 0) continue;   /* 1.0.1: 0 = sökvägen ger inget, prova nästa */
          this._vald[cap] = v;
          await this.satt(cap, Math.round(x * 10) / 10);
          fick = true; lyckade++;
          break;
        } catch (e) {
          if (e.status === 401 || e.status === 403) behorig = true;
          else if (e.natverk) natverk++;
          fel.push(v + ': ' + e.message);
          break;
        }
      }
      if (!fick && !this._forstaKlar && ordning.every(v => this._saknas[v])) borta.push(cap);
    }

    /* Effekt totalt = kompressor + elpatron. */
    const pk = this.getCapabilityValue('measure_power.kompressor'), pe = this.getCapabilityValue('measure_power.elpatron');
    if (pk != null || pe != null) await this.satt('measure_power', Math.round((pk || 0) + (pe || 0)));

    /* Läget. */
    for (const v of LAGE) {
      try {
        const r = await this._las(v);
        if (r.saknas) continue;
        const x = k40.varde(r.j);
        if (x == null || x === '' || /^notconnected$/i.test(String(x))) continue;
        const t = LAGE_TXT[String(x).toLowerCase().replace(/[^a-z]/g, '')] || String(x);
        await this.satt('ivt_lage', t);
        break;
      } catch (e) { if (e.status === 401 || e.status === 403) behorig = true; break; }
    }

    /* Energin, var 15:e minut. */
    if (allt || Date.now() - this._energiAt > ENERGI_MS) {
      try {
        const r = await this._las(ENERGI.tot);
        if (!r.saknas) {
          const j = r.j;
          const el = tal(k40.hitta(j, 'electricity')), kp = tal(k40.hitta(j, 'compressor')), eh = tal(k40.hitta(j, 'eheater')), ut = tal(k40.hitta(j, 'outputProduced'));
          /* 1.0.1: "electricity" kan stå på 0 medan kompressor och elpatron har
             sina värden – då är summan av dem det riktiga. */
          const delar = (kp != null || eh != null) ? (kp || 0) + (eh || 0) : null;
          const elTot = (el != null && el > 0) ? el : delar;
          if (elTot != null) await this.satt('meter_power', Math.round(elTot * 10) / 10);
          await this.satt('meter_power.kompressor', kp != null ? Math.round(kp * 10) / 10 : null);
          await this.satt('meter_power.elpatron', eh != null ? Math.round(eh * 10) / 10 : null);
          await this.satt('ivt_producerad', ut != null ? Math.round(ut) : null);
          if (ut != null && elTot > 0) await this.satt('ivt_cop', Math.round(ut / elTot * 100) / 100);
          if (!this._energiLoggad && (el == null || el === 0)) {
            this._energiLoggad = true;
            this.logga('Energins svar (för kontroll): ' + JSON.stringify(j).slice(0, 600));
          }
          this._energiAt = Date.now(); lyckade++;
        } else if (!this._forstaKlar) borta.push('meter_power', 'meter_power.kompressor', 'meter_power.elpatron', 'ivt_producerad', 'ivt_cop');
        for (const [k, cap] of [['ch', 'meter_power.varme'], ['dhw', 'meter_power.varmvatten']]) {
          const q = await this._las(ENERGI[k]);
          if (q.saknas) { if (!this._forstaKlar) borta.push(cap); continue; }
          const el = tal(k40.hitta(q.j, 'electricity'));
          const kp = tal(k40.hitta(q.j, 'compressor')), eh = tal(k40.hitta(q.j, 'eheater'));
          const d2 = (kp != null || eh != null) ? (kp || 0) + (eh || 0) : null;
          const v = (el != null && el > 0) ? el : d2;
          await this.satt(cap, v != null ? Math.round(v * 10) / 10 : null);
        }
      } catch (e) {
        if (e.status === 401 || e.status === 403) behorig = true;
        else if (e.natverk) natverk++;
        fel.push('energi: ' + e.message);
      }
    }

    /* Poolens börvärde ur molnet (fel där påverkar inte resten). */
    await this._lasPool();

    /* Första läsningen: ta bort det pumpen inte har, och logga vad den har. */
    if (!this._forstaKlar && lyckade) {
      this._forstaKlar = true;
      for (const cap of new Set(borta)) {
        if (this.hasCapability(cap)) await this.removeCapability(cap).catch(() => {});
      }
      const bort = new Set(this.getStoreValue('borttagna') || []);
      for (const cap of borta) if (NYA.includes(cap)) bort.add(cap);
      await this.setStoreValue('borttagna', [...bort]).catch(() => {});
      this.logga('Första läsningen klar. ' + Object.keys(this._vald).length + ' värden hittade' + (borta.length ? '; finns inte på den här pumpen: ' + [...new Set(borta)].join(', ') : '') + '.');
    }

    if (behorig) {
      await this.setUnavailable('Gatewayen godtar inte längre kopplingen. Välj Reparera och koppla igen.').catch(() => {});
      this.logga('Gatewayen svarade 401/403 – kopplingen behöver göras om.');
    } else if (lyckade) {
      this._fel = 0;
      const t = new Date().toLocaleTimeString('sv-SE', { timeZone: 'Europe/Stockholm', hour: '2-digit', minute: '2-digit' });
      await this.satt('ivt_uppdaterad', t);
      await this.unsetWarning().catch(() => {});
      await this.setAvailable().catch(() => {});
    } else if (fel.length || natverk) {
      this._fel++;
      /* Står kvar med senaste värdena; en varning, och otillgänglig först efter 10 missar i rad. */
      if (this._fel >= 10) await this.setUnavailable('Når inte gatewayen på ' + this.host + '.').catch(() => {});
      else await this.setWarning('Når inte gatewayen just nu – försöker igen.').catch(() => {});
      if (this._fel === 1 || this._fel % 30 === 0) this.logga('Kunde inte läsa (' + this._fel + ' gånger i rad): ' + fel.slice(0, 2).join(' · '));
    }
  }

  statusText() {
    return {
      namn: this.getName(), host: this.host, tillganglig: this.getAvailable(), uppdaterad: this.getCapabilityValue('ivt_uppdaterad'), vagar: this._vald,
      pool: this.poolSokvag ? { sokvag: this.poolSokvag, bor: this.hasCapability(POOL_CAP) ? this.getCapabilityValue(POOL_CAP) : null } : null,
    };
  }
}

module.exports = VarmepumpDevice;
