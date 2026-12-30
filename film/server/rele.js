'use strict';
/* Tar emot på 127.0.0.1 (dit Tailscale Funnel skickar /film) och för bytesen vidare
   till gast.js, som saknar nätverk. Läser inte innehållet. */
const net = require('net');
const SOCKET = process.env.FILM_SOCKET || '/ut/film.sock', PORT = Number(process.env.FILM_PORT) || 8766;
const s = net.createServer((a) => {
  const b = net.connect(SOCKET);
  a.pipe(b).pipe(a);
  for (const [x, y] of [[a, b], [b, a]]) { x.setTimeout(30000, () => x.destroy()); x.on('error', () => y.destroy()); x.on('close', () => y.destroy()); }
});
s.maxConnections = 60;
s.listen(PORT, '127.0.0.1', () => console.log('lyssnar på 127.0.0.1:' + PORT));
for (const x of ['SIGTERM', 'SIGINT']) process.on(x, () => process.exit(0));
