'use strict';
/* Film & Serier: den del som inbjudna når utifrån.
   Körs i en behållare utan nätverk, med en skrivskyddad disk och utan inloggning
   till något. Den hörs bara genom en unix-socket och ser bara två mappar:

     IN/fran_homey.json   skrivs av brygga.js: vilka koder som gäller (bara deras
                          sha256), allas betyg och namn, och nycklarna till filmdatabaserna
     UT/gast.json         det inbjudna har skickat, hämtas av brygga.js

   POST /synk  Authorization: Bearer <koden i länken>   {rader:{…}}
     200 {id, rader, falt, mina, push}   401 okänd kod   403 avstängd   429 för många */
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { egna, nyare, synlig } = require('./rader.js');

const IN = process.env.FILM_IN || '/in', UT = process.env.FILM_UT || '/ut', SOCKET = process.env.FILM_SOCKET || path.join(UT, 'film.sock');
const URSPRUNG = process.env.FILM_URSPRUNG || 'https://mwennberg8.github.io';
const MAX_KROPP = 1024 * 1024, MAX_FEL = 20, MAX_ANROP = 60;   // de två sista per minut

let huset = null, husetTid = -1, gast = {};
try { gast = JSON.parse(fs.readFileSync(path.join(UT, 'gast.json'), 'utf8')).rader || {}; } catch (e) {}
function lasHuset() {
  const f = path.join(IN, 'fran_homey.json');
  try { const t = fs.statSync(f).mtimeMs; if (t !== husetTid) { huset = JSON.parse(fs.readFileSync(f, 'utf8')); husetTid = t; } } catch (e) {}
  return huset;
}
function skriv() {
  const f = path.join(UT, 'gast.json'); fs.writeFileSync(f + '.ny', JSON.stringify({ rader:gast })); fs.renameSync(f + '.ny', f);
}

const raknat = new Map();
function forMycket(vem, max) {
  const m = Math.floor(Date.now() / 6e4), r = raknat.get(vem);
  if (!r || r[0] !== m) { raknat.set(vem, [m, 1]); return false; }
  return ++r[1] > max;
}

function synk(kod, kropp) {
  const h = lasHuset(); if (!h) return [503, { fel:'startar' }];
  const hash = crypto.createHash('sha256').update(kod).digest('hex');
  const i = kod.length >= 40 && Object.prototype.hasOwnProperty.call(h.inbjudna, hash) ? h.inbjudna[hash] : null;
  if (!i) return forMycket('fel', MAX_FEL) ? [429, { fel:'vänta' }] : [401, { fel:'okänd' }];
  if (!i.pa) return [403, { fel:'avstängd' }];
  if (forMycket(i.id, MAX_ANROP)) return [429, { fel:'vänta' }];
  let in_; try { in_ = JSON.parse(kropp || '{}'); } catch (e) { return [400, { fel:'inte json' }]; }
  /* Det som redan finns i Homey behöver inte ligga kvar här. */
  gast = nyare(h.rader, gast);
  const nytt = nyare(Object.assign({}, h.rader, gast), egna(in_ && in_.rader, i.id, Math.floor(Date.now() / 1000)));
  if (Object.keys(nytt).length) { Object.assign(gast, nytt); skriv(); }
  /* Listorna Sparade, tjänsterna och tipsen är personliga och lämnas bara till den det gäller. */
  const alla = Object.assign({}, h.rader, gast), rader = {};
  for (const k of Object.keys(alla)) { const v = synlig(k, alla[k], [i.id]); if (v) rader[k] = v; }
  return [200, { id:i.id, rader, falt:h.falt, mina:h.mina, push:h.push || '' }];
}

const server = http.createServer((q, s) => {
  const svar = (kod, o) => {
    const b = o ? JSON.stringify(o) : '', hu = { 'Content-Type':'application/json; charset=utf-8', 'Content-Length':Buffer.byteLength(b), 'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff', Vary:'Origin' };
    if (q.headers.origin === URSPRUNG) Object.assign(hu, { 'Access-Control-Allow-Origin':URSPRUNG, 'Access-Control-Allow-Methods':'POST', 'Access-Control-Allow-Headers':'Authorization, Content-Type', 'Access-Control-Max-Age':'600' });
    if (!s.headersSent) { s.writeHead(kod, hu); s.end(b); }
  };
  if (!/^(\/film)?\/synk$/.test(q.url)) { svar(404, { fel:'finns inte' }); q.destroy(); return; }
  if (q.method === 'OPTIONS') { svar(204); return; }
  if (q.method !== 'POST') { svar(405, { fel:'bara POST' }); return; }
  const kod = /^Bearer ([\w-]{1,100})$/.exec(q.headers.authorization || '');
  const delar = []; let n = 0, stor = false;
  q.on('data', (d) => { n += d.length; if (n > MAX_KROPP) { if (!stor) { stor = true; svar(413, { fel:'för stort' }); s.on('finish', () => q.destroy()); } } else delar.push(d); });
  q.on('end', () => { if (stor) return; try { svar(...synk(kod ? kod[1] : '', Buffer.concat(delar).toString('utf8'))); } catch (e) { console.error(e); svar(500, { fel:'fel' }); } });
  q.on('error', () => {});
});
server.requestTimeout = 15000; server.headersTimeout = 8000; server.maxConnections = 40;
try { fs.unlinkSync(SOCKET); } catch (e) {}
server.listen(SOCKET, () => { fs.chmodSync(SOCKET, 0o660); console.log('lyssnar på ' + SOCKET); });
for (const x of ['SIGTERM', 'SIGINT']) process.on(x, () => process.exit(0));
