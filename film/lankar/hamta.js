'use strict';
/* Hämtar vilka titlar TV4 Play, SVT Play och Viaplay har, ur deras egna sitemaps, så att
   Film & Serier kan länka rakt till titeln. De andra tjänsternas adresser kommer från
   Movie of the Night. Körs varje vecka av .github/workflows/film-lankar.yml, eller för hand:
     node film/lankar/hamta.js
   Svarar en tjänst inte, eller orimligt kort, behålls den gamla filen. */
const fs = require('fs'), path = require('path');
const adresser = async (url) => {
  const r = await fetch(url, { signal:AbortSignal.timeout(60000), headers:{ 'User-Agent':'film-och-serier' } });
  if (!r.ok) throw new Error(url + ' svarade ' + r.status);
  return [...(await r.text()).matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => decodeURI(m[1]));
};
const plocka = (l, re) => l.map((u) => re.exec(u)).filter(Boolean);
/* { namn: id }. Har två titlar samma namn går det inte att veta vilken som menas, och då utelämnas den. */
function unika(par) {
  const ut = {}, dubbla = new Set();
  for (const [namn, id] of par) { if (namn in ut && ut[namn] !== id) dubbla.add(namn); ut[namn] = id; }
  for (const d of dubbla) delete ut[d];
  return ut;
}
const HAMTA = {
  async tv4() {
    return { id:unika(plocka(await adresser('https://www.tv4play.se/sitemaps/sitemap-programs.xml'), /\/program\/([a-z0-9]+)\/([^/]+)$/).map((m) => [m[2], m[1]])) };
  },
  async svt() {
    const [serier, filmer] = await Promise.all(['sitemap-details', 'sitemap-details-singles'].map((n) => adresser('https://www.svtplay.se/' + n + '.xml')));
    return { serie:plocka(serier, /^https:\/\/www\.svtplay\.se\/([^/]+)$/).map((m) => m[1]), id:unika(plocka(filmer, /\/video\/(\w+)\/([^/]+)$/).map((m) => [m[2], m[1]])) };
  },
  async viaplay() {
    const [filmer, serier] = await Promise.all(['movies', 'series'].map((n) => adresser('https://viaplay.se/sitemap-' + n + '-se.xml')));
    const ur = (l, del) => plocka(l, new RegExp('^https://viaplay\\.se/' + del + '/([^/]+)$')).map((m) => m[1]);
    return { film:ur(filmer, 'film'), butik:ur(filmer, 'store'), serie:ur(serier, 'serier') };
  },
};
const antal = (o) => Object.values(o).reduce((n, x) => n + (Array.isArray(x) ? x.length : Object.keys(x).length), 0);
(async () => {
  for (const [namn, hamta] of Object.entries(HAMTA)) {
    const fil = path.join(__dirname, namn + '.json');
    try {
      const ny = await hamta(), n = antal(ny), fore = fs.existsSync(fil) ? antal(JSON.parse(fs.readFileSync(fil, 'utf8'))) : 0;
      if (n < 300 || n < fore / 2) throw new Error('bara ' + n + ' titlar, förut ' + fore);
      for (const k of Object.keys(ny)) ny[k] = Array.isArray(ny[k]) ? [...new Set(ny[k])].sort() : Object.fromEntries(Object.entries(ny[k]).sort((a, b) => (a[0] < b[0] ? -1 : 1)));
      fs.writeFileSync(fil, JSON.stringify(ny).replace(/","/g, '",\n"') + '\n'); console.log(namn, n, 'titlar, förut', fore);
    } catch (e) { console.log(namn, 'behålls:', e.message); process.exitCode = 1; }
  }
})();
