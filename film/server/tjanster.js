'use strict';
/* Vilken tjänst en leverantör hos TMDB är. Samma nycklar, namn och mönster som TJANSTER i
   film/film.js, för det är nycklarna därifrån som står i "Dina tjänster". Butikerna är med
   för att inte blandas ihop med abonnemangen. prov.js säger till om listorna skiljer sig. */
const TJANSTER = [
  { k:'netflix', namn:'Netflix', re:/^netflix\b/i },
  { k:'prime', namn:'Prime Video', re:/^amazon prime video( with ads)?$|^prime video$/i },
  { k:'disney', namn:'Disney+', re:/^disney ?(\+|plus)$/i },
  { k:'hbo', namn:'HBO Max', re:/^(hbo )?max$/i },
  { k:'appletv', namn:'Apple TV', id:350, re:/^apple tv ?(\+|plus)$/i },
  { k:'svt', namn:'SVT Play', re:/^svt( ?play)?$/i },
  { k:'tv4', namn:'TV4 Play', re:/^tv4( ?play)?$/i },
  { k:'viaplay', namn:'Viaplay', re:/^viaplay$/i },
  { k:'skyshowtime', namn:'SkyShowtime', re:/^skyshowtime$/i },
  { k:'cineasterna', namn:'Cineasterna', re:/^cineasterna$/i },
  { k:'applebutik', namn:'Apple TV (butiken)', id:2, re:/^(apple tv store|apple itunes|itunes)$/i },
  { k:'google', namn:'Google Play', re:/^google play/i },
  { k:'primebutik', namn:'Prime Video (butiken)', re:/^amazon video$/i },
  { k:'sfanytime', namn:'SF Anytime', re:/^sf ?anytime$/i },
  { k:'rakuten', namn:'Rakuten TV', re:/^rakuten tv$/i },
  { k:'youtube', namn:'YouTube', re:/^youtube$/i },
];
/* [nyckel, namn] */
function tjanst(p) {
  const namn = String(p.provider_name || '').trim(), t = TJANSTER.find((x) => x.id && x.id === p.provider_id) || TJANSTER.find((x) => x.re.test(namn));
  return t ? [t.k, t.namn] : ['p' + p.provider_id, namn];
}
module.exports = { TJANSTER, tjanst };
