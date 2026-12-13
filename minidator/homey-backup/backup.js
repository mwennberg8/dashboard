'use strict';
// homey-backup 1.0.0 – nattlig säkerhetskopia av båda Homey.
// Läser bara (GET). Skriver aldrig något till Homey.
// Använder Homey CLI:ns inloggning (~/.athom-cli/settings.json) via CLI:ns egen AthomApi,
// så att token förnyas på samma sätt som när CLI:t körs.
//
// Körs av kor.sh, som sedan gör en git-commit om något ändrats.
// node backup.js [gottskar|goteborg]   (utan argument: båda)

const fs = require('fs');
const path = require('path');
const os = require('os');

const VERSION = '1.0.0';
const ROT = __dirname;
const CLI = process.env.HOMEY_CLI_DIR
  || path.join(os.homedir(), '.local/node/lib/node_modules/homey');
const PAUS_MS = 300; // paus mellan anrop, så att Homey inte bromsar

const HUS = [
  {
    namn: 'gottskar',
    id: '65ae5b626f8c3918be8a18e2',
    // Lokalt i första hand, molnet som reserv
    strategi: ['localSecure', 'local', 'remoteForwarded', 'cloud'],
  },
  {
    namn: 'goteborg',
    id: '65857c585f407045e73ddfdc',
    // Göteborg har samma nät (192.168.50.x) som Gottskär, så aldrig lokalt
    strategi: ['remoteForwarded', 'cloud'],
  },
];

const vanta = (ms) => new Promise((r) => setTimeout(r, ms));
const logg = (...a) => console.log(new Date().toISOString(), ...a);

// Sorterade nycklar ger stabila diffar i git
function sortera(v) {
  if (Array.isArray(v)) return v.map(sortera);
  if (v && typeof v === 'object') {
    const ut = {};
    for (const k of Object.keys(v).sort()) ut[k] = sortera(v[k]);
    return ut;
  }
  return v;
}
const json = (v) => JSON.stringify(sortera(v), null, 2) + '\n';

// Filnamn: läsbart namn + början av id, så att det går att hitta och är unikt
function filnamn(namn, id) {
  const s = String(namn || 'namnlos')
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '')
    .slice(0, 60) || 'namnlos';
  return `${s}_${String(id).slice(0, 8)}`;
}

function utan(obj, nycklar) {
  const ut = { ...obj };
  for (const k of nycklar) delete ut[k];
  return ut;
}

function behall(obj, nycklar) {
  const ut = {};
  for (const k of nycklar) if (obj[k] !== undefined) ut[k] = obj[k];
  return ut;
}

// Skriver en kategori till en tillfällig mapp och byter ut den gamla först när allt lyckats.
// Misslyckas något behålls förra nattens filer.
async function kategori(husMapp, namn, fn) {
  const mal = path.join(husMapp, namn);
  const tmp = `${mal}.ny`;
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp, { recursive: true });
  const filer = await fn(tmp);
  fs.rmSync(mal, { recursive: true, force: true });
  fs.renameSync(tmp, mal);
  return filer;
}

async function hamtaHus(cloud, hus, s) {
  const husMapp = path.join(ROT, hus.namn);
  fs.mkdirSync(husMapp, { recursive: true });

  const homeys = await cloud.getHomeys({ local: false });
  const h = homeys.find((x) => x.id === hus.id);
  if (!h) throw new Error(`Homey ${hus.id} finns inte på kontot`);
  const api = await h.authenticate({ strategy: hus.strategi });
  logg(hus.namn, 'ansluten', h.name);

  const get = async (p) => {
    await vanta(PAUS_MS);
    return api.call({ method: 'GET', path: p });
  };

  // valfri: saknas den delen på en Homey blir det en varning, inte ett fel
  const steg = async (namn, fn, valfri = false) => {
    try {
      const n = await fn();
      s.ok.push(`${namn} ${n}`);
      logg(hus.namn, namn, n);
    } catch (e) {
      (valfri ? s.varningar : s.fel).push(`${namn}: ${e.message}`);
      logg(hus.namn, valfri ? 'VARNING' : 'FEL', namn, e.message);
    }
  };

  // System och Homeys egen molnbackup
  await steg('system', async () => {
    const info = await get('/api/manager/system/');
    const sys = behall(info, ['homeyVersion', 'homeyModelId', 'homeyModelName', 'homeyPlatform',
      'homeyPlatformVersion', 'hostname', 'language', 'country', 'timezone']);
    sys.namn = h.name;
    try {
      sys.molnbackupPa = await get('/api/manager/backup/option/automaticBackupsEnabled');
      sys.molnbackupSenast = await get('/api/manager/backup/option/lastSuccessfulBackup');
    } catch (e) { sys.molnbackupFel = e.message; }
    fs.writeFileSync(path.join(husMapp, 'system.json'), json(sys));
    return 1;
  });

  // Flöden: en fil per flöde
  await steg('floden', async () => kategori(husMapp, 'floden', async (dir) => {
    const floden = await get('/api/manager/flow/flow');
    for (const f of Object.values(floden)) {
      fs.writeFileSync(path.join(dir, filnamn(f.name, f.id) + '.json'),
        json(utan(f, ['triggerable', 'broken'])));
    }
    return Object.keys(floden).length;
  }));

  await steg('avancerade-floden', async () => kategori(husMapp, 'avancerade-floden', async (dir) => {
    const floden = await get('/api/manager/flow/advancedflow');
    for (const f of Object.values(floden)) {
      fs.writeFileSync(path.join(dir, filnamn(f.name, f.id) + '.json'),
        json(utan(f, ['triggerable', 'broken'])));
    }
    return Object.keys(floden).length;
  }));

  await steg('flodesmappar', async () => {
    const m = await get('/api/manager/flow/flowfolder');
    fs.writeFileSync(path.join(husMapp, 'flodesmappar.json'), json(m));
    return Object.keys(m).length;
  });

  // Logic-variabler (innehåller API-nycklar – lämnar aldrig datorn)
  await steg('variabler', async () => {
    const v = await get('/api/manager/logic/variable');
    fs.writeFileSync(path.join(husMapp, 'variabler.json'), json(v));
    return Object.keys(v).length;
  });

  // HomeyScript-biblioteket: koden som .js, resten som .json
  await steg('homeyscript', async () => kategori(husMapp, 'homeyscript', async (dir) => {
    const lista = await get('/api/app/com.athom.homeyscript/script');
    const skript = Array.isArray(lista) ? lista : Object.values(lista || {});
    for (const sk of skript) {
      const hel = sk.code !== undefined ? sk
        : await get(`/api/app/com.athom.homeyscript/script/${encodeURIComponent(sk.id)}`);
      const bas = filnamn(hel.name, hel.id);
      fs.writeFileSync(path.join(dir, bas + '.js'), String(hel.code ?? ''));
      fs.writeFileSync(path.join(dir, bas + '.json'),
        json(utan(hel, ['code', 'lastExecuted', 'lastExecutedAt'])));
    }
    return skript.length;
  }));

  // Enheter utan mätvärden (annars blir det ändringar varje natt)
  await steg('enheter', async () => {
    const d = await get('/api/manager/devices/device');
    const ut = {};
    for (const [id, e] of Object.entries(d)) {
      const x = utan(e, ['capabilitiesObj', 'available', 'unavailableMessage', 'warningMessage',
        'ready', 'lastSeenAt', 'energyObj', 'images', 'insights']);
      x.capabilities = e.capabilities;
      ut[id] = x;
    }
    fs.writeFileSync(path.join(husMapp, 'enheter.json'), json(ut));
    return Object.keys(ut).length;
  });

  await steg('rum', async () => {
    const z = await get('/api/manager/zones/zone');
    const ut = {};
    for (const [id, r] of Object.entries(z)) {
      ut[id] = utan(r, ['active', 'activeLastUpdated', 'activeOrigins']);
    }
    fs.writeFileSync(path.join(husMapp, 'rum.json'), json(ut));
    return Object.keys(ut).length;
  });

  // Appar med versioner, och varje apps inställningar
  let appar = {};
  await steg('appar', async () => {
    appar = await get('/api/manager/apps/app');
    const ut = {};
    for (const [id, a] of Object.entries(appar)) {
      ut[id] = behall(a, ['id', 'name', 'version', 'origin', 'channel', 'enabled',
        'autoupdate', 'sdk', 'permissions']);
    }
    fs.writeFileSync(path.join(husMapp, 'appar.json'), json(ut));
    return Object.keys(ut).length;
  });

  await steg('appinstallningar', async () => kategori(husMapp, 'appinstallningar', async (dir) => {
    let n = 0;
    for (const id of Object.keys(appar).sort()) {
      try {
        const inst = await get(`/api/manager/apps/app/${encodeURIComponent(id)}/setting`);
        fs.writeFileSync(path.join(dir, `${id}.json`), json(inst));
        n++;
      } catch (e) {
        fs.writeFileSync(path.join(dir, `${id}.fel.txt`), `${e.message}\n`);
      }
    }
    return n;
  }));

  for (const [namn, p, valfri] of [
    ['stamningar', '/api/manager/moods/mood', false],
    ['anvandare', '/api/manager/users/user', false],
    ['dashboards', '/api/manager/dashboards/dashboard', true],
    ['larm', '/api/manager/alarms/alarm', true],
  ]) {
    await steg(namn, async () => {
      let d = await get(p);
      if (namn === 'anvandare') {
        d = Object.fromEntries(Object.entries(d).map(([id, u]) =>
          [id, utan(u, ['present', 'asleep', 'avatar', 'presenceLastUpdated'])]));
      }
      fs.writeFileSync(path.join(husMapp, `${namn}.json`), json(d));
      return Object.keys(d || {}).length;
    }, valfri);
  }
}

async function main() {
  const val = process.argv[2];
  const hus = val ? HUS.filter((x) => x.namn === val) : HUS;
  if (!hus.length) throw new Error(`Okänt hus: ${val}`);

  const AthomApi = require(path.join(CLI, 'lib/AthomApi.js'));
  const cloud = new AthomApi();

  const sammanfattning = [];
  for (const x of hus) {
    const s = { hus: x.namn, ok: [], fel: [], varningar: [] };
    sammanfattning.push(s);
    try {
      await hamtaHus(cloud, x, s);
    } catch (e) {
      logg(x.namn, 'FEL', e.message);
      s.fel.push(`anslutning: ${e.message}`);
    }
  }

  const status = {
    version: VERSION,
    klar: new Date().toISOString(),
    hus: sammanfattning,
  };
  fs.writeFileSync(path.join(ROT, 'status.json'), json(status));
  const fel = sammanfattning.reduce((n, s) => n + s.fel.length, 0);
  logg('klar,', fel, 'fel');
  process.exit(fel ? 2 : 0);
}

main().catch((e) => {
  logg('FEL', e.stack || e.message);
  process.exit(1);
});
