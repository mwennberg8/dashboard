/* film/avis.js — tar emot aviseringarna till Film & Serier.
 *
 * Registreras för film/avis/, en adress som inte finns. Dashboardens sw.js sköter därför
 * sidan som förut (cache när nätet är borta), och den här bara aviseringarna: dashboarden har
 * redan en egen prenumeration med en annan nyckel, och en registrering kan bara ha en.
 * Meddelandet kommer från film/server/avis.js på minidatorn. */
'use strict';
const SIDA = new URL('./', self.location.href).href;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data.json(); } catch (x) {}
  /* Något måste visas varje gång, annars visar Chrome en egen text. */
  e.waitUntil(self.registration.showNotification(String(d.titel || 'Film & Serier'), {
    body:String(d.text || 'Tryck för att öppna appen.'), icon:SIDA + 'ikon-192.png', badge:SIDA + 'marke-96.png', lang:'sv',
    ...(/^https:\/\/image\.tmdb\.org\//.test(d.bild || '') ? { image:d.bild } : {}),
    ...(d.marke ? { tag:String(d.marke), renotify:true } : {}),
    data:{ url:/^#[\w/]*$/.test(d.url || '') ? d.url : '#' },
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const h = (e.notification.data && e.notification.data.url) || '#';
  e.waitUntil((async () => {
    /* Är appen redan öppen byter den sida själv. */
    const l = (await self.clients.matchAll({ type:'window', includeUncontrolled:true })).filter((c) => c.url.startsWith(SIDA) && !/[?&](tv|vagg|demo)=1/.test(c.url));
    for (const c of l) try { const f = await c.focus(); (f || c).postMessage({ filmGa:h }); return; } catch (x) {}
    await self.clients.openWindow(SIDA + h);
  })());
});
