'use strict';
/* Web Push utan paket: nyttolasten krypteras till mottagarens webbläsare (RFC 8291, aes128gcm)
   och avsändaren visar vem den är med en egen nyckel (VAPID, RFC 8292). Google, Apple och Mozilla
   bär fram meddelandet men kan inte läsa det. */
const crypto = require('crypto');
const b64 = (b) => Buffer.from(b).toString('base64url'), fran = (t) => Buffer.from(t, 'base64url');
const SIDA = 'https://mwennberg8.github.io/dashboard/film/';

function nyttNyckelpar() {
  const e = crypto.createECDH('prime256v1'); e.generateKeys();
  return { publik:b64(e.getPublicKey()), privat:b64(e.getPrivateKey()) };
}
const hkdf = (salt, ikm, info, n) => Buffer.from(crypto.hkdfSync('sha256', ikm, salt, info, n));
/* prov = fast nyckel och salt, för exemplet i RFC 8291. */
function kryptera(text, p256dh, auth, prov) {
  const e = crypto.createECDH('prime256v1'); if (prov) e.setPrivateKey(prov.privat); else e.generateKeys();
  const deras = fran(p256dh), var_ = e.getPublicKey(), salt = prov ? prov.salt : crypto.randomBytes(16);
  const ikm = hkdf(fran(auth), e.computeSecret(deras), Buffer.concat([Buffer.from('WebPush: info\0'), deras, var_]), 32);
  const c = crypto.createCipheriv('aes-128-gcm', hkdf(salt, ikm, 'Content-Encoding: aes128gcm\0', 16), hkdf(salt, ikm, 'Content-Encoding: nonce\0', 12));
  const huvud = Buffer.alloc(21); salt.copy(huvud); huvud.writeUInt32BE(4096, 16); huvud[20] = var_.length;
  return Buffer.concat([huvud, var_, c.update(Buffer.from(text)), c.update(Buffer.from([2])), c.final(), c.getAuthTag()]);
}
function vapid(nycklar, endpoint, nu = Date.now()) {
  const q = fran(nycklar.publik), nyckel = crypto.createPrivateKey({ format:'jwk', key:{ kty:'EC', crv:'P-256', d:nycklar.privat, x:b64(q.subarray(1, 33)), y:b64(q.subarray(33)) } });
  const t = b64('{"typ":"JWT","alg":"ES256"}') + '.' + b64(JSON.stringify({ aud:new URL(endpoint).origin, exp:Math.floor(nu / 1000) + 12 * 3600, sub:SIDA }));
  return 'vapid t=' + t + '.' + b64(crypto.sign('sha256', Buffer.from(t), { key:nyckel, dsaEncoding:'ieee-p1363' })) + ', k=' + nycklar.publik;
}
/* 'ok', 'borta' (mottagaren har stängt av eller bytt) eller 'fel' (prova igen senare).
   Adressen kommer från en telefon och är kontrollerad i rader.js. Omdirigeringar följs aldrig. */
async function skicka(nycklar, [endpoint, p256dh, auth], meddelande) {
  const mal = process.env.FILM_PROV_PUSH ? process.env.FILM_PROV_PUSH + '?till=' + encodeURIComponent(endpoint) : endpoint;
  let body; try { body = kryptera(JSON.stringify(meddelande), p256dh, auth); } catch (e) { return 'borta'; }   // nycklar som inte är en punkt på kurvan
  const r = await fetch(mal, { method:'POST', redirect:'manual', signal:AbortSignal.timeout(15000), body,
    headers:{ Authorization:vapid(nycklar, endpoint), 'Content-Encoding':'aes128gcm', 'Content-Type':'application/octet-stream', TTL:'172800', Urgency:'high' } });
  await r.arrayBuffer().catch(() => {});
  return r.ok ? 'ok' : r.status === 404 || r.status === 410 ? 'borta' : 'fel ' + r.status;
}
module.exports = { nyttNyckelpar, kryptera, vapid, skicka };
