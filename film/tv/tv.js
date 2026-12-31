'use strict';
/* Film & Serier på tv. Laddas bara med ?tv=1, före film.js, och innehåller därför
   bara sådant som inte rör film.js förrän sidan är igång.
   Tv-appen (tv/app) visar sidan i helskärm och skickar fjärrkontrollens knappar till
   tvKnapp() och Tillbaka till tvBak(). Den finns i sidan som TvApp. */
const TVAPP = window.TvApp || null;

/* ===================== Koppla =====================
   Tv:n visar en QR-kod med sin adress på hemnätet och en engångskod. Ägarens telefon
   lämnar tv:ns inbjudan till appens lilla server (visaTvPar i film.js), som säger till här.
   Servern är bara igång medan koden visas. */
let TVINFO = null;
function tvStart() {
  topp(APPNAMN);
  const steg = (rubrik, text, till) => '<div class="tvkoppla"><div><h2>' + rubrik + '</h2>' + text + '</div>' + (till || '') + '</div>';
  const g = gast();
  if (g) {
    hem.innerHTML = steg(GASTLAGE === 'okand' ? 'Kopplingen fungerar inte' : GASTLAGE === 'nat' ? 'Får ingen kontakt' : 'Kopplar tv:n',
      '<p>' + (GASTLAGE === 'okand' ? 'Koppla tv:n en gång till.' : GASTLAGE === 'nat' ? 'Kontrollera att tv:n har internet. Appen försöker igen av sig själv.' : 'Första gången kan det ta en halv minut.') + '</p>'
      + (GASTLAGE ? '<div class="knappar"><button class="knapp" data-gor="gastigen">Försök igen</button><button class="knapp" data-gor="tvkopplafran">Koppla på nytt</button></div>' : ''));
    return;
  }
  if (!TVAPP) { hem.innerHTML = steg('Öppna appen på tv:n', '<p>Den här sidan hör till tv-appen. På telefonen och datorn finns den vanliga appen.</p><div class="knappar"><a class="knapp pri" href="./">Öppna ' + esc(APPNAMN) + '</a></div>'); return; }
  try { TVINFO = JSON.parse(TVAPP.lyssna(true)); } catch (e) { TVINFO = null; }
  if (!TVINFO || !TVINFO.ip || !TVINFO.port) { hem.innerHTML = steg('Tv:n har inget nätverk', '<p>Koppla tv:n till hemmets wifi och försök igen.</p><div class="knappar"><button class="knapp pri" data-gor="igen">Försök igen</button></div>'); return; }
  const q = qrcode(0, 'M'); q.addData(ADRESS + '#tv/' + TVINFO.ip + ':' + TVINFO.port + '-' + TVINFO.kod); q.make();
  hem.innerHTML = steg('Koppla tv:n med telefonen', '<ol><li>Anslut telefonen till samma wifi som tv:n.</li><li>Skanna koden med telefonens kamera och öppna den i Chrome.</li><li>Tryck på Koppla tv:n i telefonen.</li></ol>'
    + '<p>Koden behöver skannas med ägarens telefon, den där ' + esc(APPNAMN) + ' redan är igång.</p>', '<div class="tvqr">' + q.createSvgTag({ cellSize:4, margin:0, scalable:true }) + '</div>');
}
/* Appen har fått en inbjudan från telefonen. */
function tvKopplad() {
  if (!TVAPP) return;
  let l = null; try { l = JSON.parse(TVAPP.koppling() || 'null'); } catch (e) {}
  if (!l || !/^https:\/\/[a-z0-9.-]+\.ts\.net(:\d+)?(\/[\w/-]*)?$/.test(l.a) || !/^[\w-]{40,100}$/.test(l.k)) return;
  TVAPP.lyssna(false); sattGast({ a:l.a, k:l.k }); HEMMARKE = ''; if (location.hash) location.replace('#'); else visa_();
  synka().then(efterSynk);
}
function tvGlom() {
  GAST = { av:1 }; lsSet(GASTSPAR, GAST); GASTLAGE = ''; for (const f of ['nyckel', 'prisnyckel', 'imdbnyckel']) delete S[f];
  lsSet(SPAR, S); MINNE.clear(); UTBUD = null; HEMMARKE = ''; stegIn = 0; if (location.hash) location.replace('#'); else visa_();
}
/* Hur långt in menyn börjar. Hur mycket som skärs bort skiljer sig mellan tv-apparater, så det
   ställs in på tv:n, och menyn flyttar sig medan man trycker. */
const TVIN = { fran:0, till:15, vanlig:5 };   // steg om 4 px
const tvInne = () => { const n = lsGet('film_tvkant', TVIN.vanlig); return Number.isInteger(n) && n >= TVIN.fran && n <= TVIN.till ? n : TVIN.vanlig; };
function tvKant(d) {
  if (d) lsSet('film_tvkant', Math.max(TVIN.fran, Math.min(TVIN.till, tvInne() + d)));
  document.documentElement.style.setProperty('--in', tvInne() * 4 + 'px');
  const e = $('tvinne'); if (e) e.textContent = tvInne();
}
/* Sidan Inställningar: allt om själva tv:n. Tjänster visar bara tjänsterna. */
function tvInstallningar() {
  topp('Inställningar', true);
  ovrig.innerHTML = '<div class="tvinst"><div class="kort"><h3>Menyns avstånd till kanten</h3><p>Menyn till vänster flyttar sig medan du trycker.</p><div class="knappar tvkant"><button class="knapp" data-gor="tvut">Närmare kanten</button><b id="tvinne">' + tvInne() + '</b><button class="knapp" data-gor="tvin">Längre in</button></div></div>'
    + temaKort().replace('</h3>', '</h3><p>Gäller bara den här tv:n.</p>') + (gast() ? '<div class="kort"><h3>Den här tv:n</h3><p>Kopplad som en egen användare, som ser allas betyg.</p><div class="knappar"><button class="knapp" data-gor="tvkopplafran">Koppla från tv:n</button></div></div>' : '') + '</div>';
}

/* ===================== Öppna tjänsten =====================
   Titelns egen adress öppnas i tjänstens app. Appen letar i första hand efter paketet
   och annars efter namnet bland tv:ns appar, så att den fungerar även när ett paketnamn byts. */
const TVPAKET = { netflix:'com.netflix.ninja', disney:'com.disney.disneyplus', prime:'com.amazon.amazonvideo.livingroom', primebutik:'com.amazon.amazonvideo.livingroom',
  tv4:'se.tv4.tv4playtab', svt:'se.svt.android.svtplay', youtube:'com.google.android.youtube.tv', appletv:'com.apple.atve.androidtv.appletv', applebutik:'com.apple.atve.androidtv.appletv',
  hbo:'com.wbd.stream', viaplay:'com.viaplay.android', skyshowtime:'com.skyshowtime.skyshowtime.google', rakuten:'tv.wuaki.apptv' };
const TVNAMN = { applebutik:'Apple TV', primebutik:'Prime Video', google:'Google TV' };
function tvOppna(a) {
  const k = a.dataset.tjanst || (/^https:\/\/www\.youtube\.com\//.test(a.href) ? 'youtube' : ''), namn = TVNAMN[k] || (TJ[k] && TJ[k].namn) || (a.querySelector('b') || a).textContent.trim();
  if (!TVAPP) { toast(namn + ' öppnas på tv:n'); return; }
  if (!TVAPP.oppna(a.href, TVPAKET[k] || '', namn)) toast(namn + ' finns inte bland tv:ns appar');
}
document.addEventListener('click', (e) => {
  const a = e.target.closest && e.target.closest('a[target=_blank]'); if (!a) return;
  e.preventDefault(); e.stopPropagation(); tvOppna(a);
}, true);

/* ===================== Menyn =====================
   Till vänster på alla sidor utom titelsidan. Bara ikoner tills man går dit. */
const TVMENY = [
  ['movie', 'Filmer', '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="14" rx="2.5"/><path d="M8 5v14M16 5v14M3.5 12h17M3.5 8.500H8M3.500 15.500H8M16 8.500h4.500M16 15.500h4.500"/></svg>'],
  ['tv', 'Serier', '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.500" y="7.500" width="17" height="12" rx="2.500"/><path d="m8.500 3.500 3.500 4 3.500-4"/></svg>'],
  ['#slumpa', 'Slumpa', 'tarning'], ['#sokning', 'Filter', 'filter'], ['#sedda', 'Allas betyg', 'stjarna'], ['#tjanster', 'Tjänster', '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="6.500" height="6.500" rx="1.800"/><rect x="13.500" y="4" width="6.500" height="6.500" rx="1.800"/><rect x="4" y="13.500" width="6.500" height="6.500" rx="1.800"/><rect x="13.500" y="13.500" width="6.500" height="6.500" rx="1.800"/></svg>'],
  ['#installningar', 'Inställningar', 'installningar']];
const tvMenyn = () => document.getElementById('tvmeny');
function tvMeny() {
  let m = tvMenyn(); if (!m) { m = document.createElement('nav'); m.id = 'tvmeny'; m.setAttribute('aria-label', 'Meny'); document.querySelector('.wrap').prepend(m); tvKant(); }
  m.hidden = !(DEMO || val('nyckel')); if (m.hidden) return;
  if (!m.firstChild) m.innerHTML = '<img src="ikon-192.png" alt="">' + TVMENY.map((x) => '<button data-tvmeny="' + x[0] + '">' + (IK[x[2]] || x[2]) + '<span>' + x[1] + '</span></button>').join('');
  const h = location.hash === '#slumpfilter' ? '#slumpa' : location.hash, nu = TVMENY.some((x) => x[0] === h) ? h : TYP;
  for (const b of m.querySelectorAll('button')) if (b.dataset.tvmeny === nu) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
}
function tvTillMeny(v) {
  const e = document.activeElement; if (e && e.blur) e.blur(); e.classList.remove('tvf'); tvRort = false; tvSenast = null; tvPlats = null;
  if (v[0] === '#') {
    delete TVMINNE[v]; if (v === location.hash) { scrollTo(0, 0); tvSkot(); return; }
    if (v === '#sokning') SOKT = '';
    if (location.hash.length > 1) location.replace(v); else { stegIn++; location.hash = v; }
    return;
  }
  /* Tillbaka ska inte leda in på sidan man lämnade. */
  delete TVMINNE['']; TYP = v; lsSet('film_typ', v); hemScroll = 0; scrollTo(0, 0);
  if (location.hash.length > 1) location.replace('#'); else visaHem(); tvSkotSnart();
}
document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-tvmeny]'); if (b) { e.stopPropagation(); tvTillMeny(b.dataset.tvmeny); } }, true);

/* ===================== Scenen =====================
   Överst på startsidan står det som är markerat: stor bild, handling, betyg och var det
   går att se. Från början är det dagens förslag, och sedan titeln man står på i raderna. */
const TVTITLAR = new Map(); let TVBYTE = 0, tvScenTid = 0;
const tvMinns = (typ, t) => { TVTITLAR.set(adress(typ, t.id), { typ, t }); };
function tvScen(x, stor) {
  let s = document.getElementById('tvscen');
  if (!x) { if (s) s.remove(); return; }
  if (!s) { s = document.createElement('div'); s.id = 'tvscen'; s.innerHTML = '<div class="tvbild"></div><div class="tvtext"></div>'; hem.prepend(s); }
  const { typ, t } = x, k = typ[0] + t.id, marke = k + (stor ? '+' : '-'); if (s.dataset.k === marke) return;
  s.dataset.k = marke; s.classList.toggle('stor', !!stor); const jag = ++TVBYTE, plats = s.firstChild, text = s.lastChild, galler = () => jag === TVBYTE && s.isConnected;
  /* Den gamla bilden ligger kvar tills den nya är hämtad. */
  if (plats.dataset.k !== k) {
    plats.dataset.k = k; const ny = t.backdrop_path ? new Image() : document.createElement('span'); if (!t.backdrop_path) { ny.className = 'tvtom'; ny.style.setProperty('--h', (t.id * 47) % 360); }
    const in_ = () => { if (!galler() && plats.dataset.k !== k) return; const gamla = [...plats.children]; plats.append(ny); void ny.offsetWidth; ny.classList.add('syns'); setTimeout(() => gamla.forEach((e) => e.remove()), 450); };
    if (t.backdrop_path) { ny.alt = ''; ny.onload = in_; ny.src = bild(t.backdrop_path, 'w1280'); } else in_();
  }
  const b = harImdb() ? imdbSparat(typ, t) : 0, tal = b || (t.vote_count > 10 && t.vote_average);
  const genrer = genreNamn(typ, t.genre_ids).slice(0, 3).map((g) => GENRER.find((y) => y[0] === g)[1]).join(', ');
  const var_ = (d) => (d ? '<span class="slv ' + d.typ + '">' + (d.t ? logga(d.t) : '') + esc(varText(t, d)) + '</span>' : '');
  text.innerHTML = (x.marke ? '<i>' + esc(x.marke) + '</i>' : '') + '<h2>' + esc(titelAv(t)) + '</h2><p class="fakta"><span class="betyg">' + (tal ? IK.stjarna + '<b>' + betygText(tal) + '</b> ' + (b ? 'IMDb' : 'TMDB') : '') + '</span>'
    + [arAv(t), genrer].filter(Boolean).map((y) => '<span>' + esc(y) + '</span>').join('') + '</p><p class="tvhandling">' + esc(t.overview || '') + '</p><div class="tvrad"><span class="tvvar">' + var_(x.d) + '</span>' + seddMarke(k) + '</div>';
  if (!x.d) tmdb(typ + '/' + t.id + '/watch/providers').then((w) => { x.d = domFor(KALLA, erbjudanden(w)); if (galler()) text.querySelector('.tvvar').innerHTML = var_(x.d); }).catch(() => {});
  if (!t.overview) tmdb(typ + '/' + t.id, { language:'en-US' }).then((y) => { t.overview = y.overview || ' '; if (galler()) { const h = text.querySelector('.tvhandling'); h.lang = 'en'; h.textContent = y.overview || ''; } }).catch(() => {});
}
/* Dagens förslag, ett i taget. Vänster och höger byter, annars byts de av sig själva. */
let TVFORSLAG = null;
function tvForslag(plats, l) {
  let i = 0, vila = 0; clearInterval(karTid);
  plats.innerHTML = '<div class="karusell" role="group" aria-label="Dagens förslag"><a class="hero"></a><div class="prickar">' + l.map(() => '<button tabindex="-1"></button>').join('') + '</div></div>';
  const a = plats.querySelector('.hero'), p = [...plats.querySelectorAll('.prickar button')];
  const visa = () => {
    const x = l[i]; a.href = adress(x.typ, x.t.id); a.innerHTML = IK.spela + (x.typ === 'tv' ? 'Visa serien' : 'Visa filmen');
    p.forEach((y, n) => { if (n === i) y.setAttribute('aria-current', 'true'); else y.removeAttribute('aria-current'); });
    if (!hem.classList.contains('tvrader')) tvScen(x, true);
  };
  const steg = (d) => { i = (i + d + l.length) % l.length; visa(); };
  KARUSELL = { steg:(d) => { vila = Date.now() + 15000; steg(d); }, nu:() => a, forst:() => i === 0 }; TVFORSLAG = { visa }; visa();
  karTid = setInterval(() => { if (!a.isConnected) { clearInterval(karTid); return; } if (!document.hidden && !hem.hidden && !hem.classList.contains('tvrader') && Date.now() > vila) steg(1); }, 8000);
}
/* Var på startsidan man står: i förslaget och knapparna, eller i en av raderna. */
function tvStall(e) {
  const sek = e && e.closest('.sek'); if (!hem.contains(e)) return;
  if (!hem.querySelector('#heroplats')) { hem.classList.remove('tvrader'); return; }
  hem.classList.toggle('tvrader', !!sek);
  for (const x of hem.querySelectorAll('.sek')) x.classList.toggle('har', x === sek);
  clearTimeout(tvScenTid);
  if (!sek) { if (TVFORSLAG) TVFORSLAG.visa(); return; }
  /* Håller man in pilen byts bilden först när man stannar. */
  const x = TVTITLAR.get(e.getAttribute('href')); if (x) tvScenTid = setTimeout(() => { if (document.activeElement === e) tvScen({ ...x }, false); }, 140);
}

/* ===================== Fjärrkontrollen =====================
   Pilarna går till närmaste sak åt det hållet. Karusellen är en enda sak: vänster och
   höger byter bild, OK öppnar den. */
const TVRAD = 264;           // hur långt ner raden man står i ligger på startsidan
const TVMINNE = {};          // vad som var markerat på varje sida
let tvRort = false, tvSida = null, tvSenast = null, tvPlats = null;
const tvRot = () => document.querySelector('dialog[open]') || document.querySelector('.wrap');
/* Det som ligger i en hopfälld ruta har en plats på sidan fast det inte syns. */
const tvSynlig = (e) => { if (e.closest('details:not([open])') && !e.matches('summary')) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
function tvAlla() {
  return [...tvRot().querySelectorAll('.karusell,a[href],button,select,summary')].filter((e) => !e.disabled && !e.closest('.prickar') && !(e.closest('.karusell') && !e.matches('.karusell')) && tvSynlig(e));
}
/* Ett märke som går att hitta igen när sidan ritats om. */
function tvMarke(e) {
  if (e.matches('.karusell')) return '.karusell';
  if (e.id) return '#' + CSS.escape(e.id);
  const h = e.getAttribute('href'); if (h) return 'a[href="' + CSS.escape(h) + '"]';
  for (const a of e.attributes) if (a.name.startsWith('data-') && a.value) return e.localName + '[' + a.name + '="' + CSS.escape(a.value) + '"]';
  return e.localName;
}
function tvForst(l) {
  l = l.filter((x) => !x.closest('#tvmeny'));
  for (const s of ['.karusell', '#filtrerat a.tit', '#vagar .val', '.slump>.knapp.pri', '.tvkoppla .knapp', '.filtersida button', '#seddval select', '#vy select', '#vy a,#vy button,#vy summary']) { const e = l.find((x) => x.matches(s)); if (e) return e; }
  return l[0] || null;
}
function tvMarkera(e, mjukt) {
  if (!e) return;
  if (e.matches('.karusell')) e.tabIndex = -1;
  for (const x of document.querySelectorAll('.tvf')) if (x !== e) x.classList.remove('tvf');
  const ruta = e.matches('select') ? e.parentElement : e; ruta.classList.add('tvf');
  e.focus({ preventScroll:true }); tvSenast = e;
  const meny = !!e.closest('#tvmeny'); if (meny) { tvPlats = null; return; }
  if (!e.closest('dialog')) TVMINNE[location.hash] = tvMarke(e);
  tvStall(e);
  /* Överst på sidan ska rubriken synas, inte bara knappen. */
  const r = e.getBoundingClientRect(), hog = r.height > innerHeight * .6;
  const behavior = mjukt ? 'smooth' : 'instant', rad = e.closest('.rad,.chips,.sltitt');
  if (rad) rad.scrollBy({ left:r.left + r.width / 2 - (rad.getBoundingClientRect().left + rad.clientWidth / 2), behavior });
  if (e.closest('dialog')) ruta.scrollIntoView({ block:'nearest' });
  else if (hem.contains(e) && hem.querySelector('#heroplats')) { const k = e.closest('.sek'); scrollTo({ top:k ? k.getBoundingClientRect().top + scrollY - TVRAD : 0, behavior }); }
  else if (!e.closest('.fot')) scrollTo({ top:r.bottom + scrollY <= innerHeight - 8 ? 0 : scrollY + (hog ? r.top - 40 : r.top + r.height / 2 - innerHeight / 2), behavior });
  tvPlats = { x:r.left + r.width / 2, y:r.top + r.height / 2 };
}
/* Sidan har ritats om: håll markeringen kvar på samma sak, eller den närmaste. */
function tvSkot() {
  const h = location.hash, l = tvAlla(), nu = document.activeElement;
  if (tvSida !== h) { tvSida = h; tvRort = false; tvPlats = null; tvSenast = null; }
  if (!l.length) return;
  const kvar = l.includes(nu) && nu === tvSenast;
  if (kvar && (tvRort || TVMINNE[h] !== undefined && tvSenast.dataset.tvhittad)) { (nu.matches('select') ? nu.parentElement : nu).classList.add('tvf'); return; }
  const m = TVMINNE[h], minns = m && l.find((e) => e.matches(m));
  if (minns) { if (minns !== nu || !minns.classList.contains('tvf')) tvMarkera(minns); minns.dataset.tvhittad = '1'; return; }
  if (tvSenast && tvSenast.closest('#tvmeny') && l.includes(nu)) return;
  if (tvRort && tvPlats) {
    const av = (e) => { const r = e.getBoundingClientRect(); return Math.hypot(r.left + r.width / 2 - tvPlats.x, r.top + r.height / 2 - tvPlats.y); };
    const p = l.filter((e) => !e.closest('#tvmeny')); if (p.length) tvMarkera(p.reduce((a, b) => (av(b) < av(a) ? b : a))); return;
  }
  /* Inget tryckt än: det viktigaste på sidan, som kan ha dykt upp först nu. Minns det inte. */
  const f = tvForst(l); if (f && f !== nu) { tvMarkera(f); delete TVMINNE[h]; }
}
let tvSkots = 0;
const tvSkotSnart = () => { if (!tvSkots) tvSkots = requestAnimationFrame(() => { tvSkots = 0; tvSkot(); }); };

function tvGa(hall) {
  const l = tvAlla(), nu = document.activeElement;
  const zon = (e) => (e.closest('#tvmeny') ? 'meny' : e.closest('.fot') ? 'fot' : 'sida'), min = l.includes(nu) ? zon(nu) : '', meny = l.filter((e) => zon(e) === 'meny');
  const tillMeny = () => { const m = meny.find((e) => e.hasAttribute('aria-current')) || meny[0]; if (m) tvMarkera(m); };
  if (!min) { tvSkot(); if (document.activeElement === document.body && hall === 'vanster') tillMeny(); return; }
  /* Ut ur menyn: tillbaka till det man stod på. */
  if (min === 'meny' && (hall === 'hoger' || hall === 'vanster')) { if (hall === 'hoger') { const p = l.filter((e) => zon(e) === 'sida'), m = TVMINNE[location.hash]; tvMarkera(m && p.find((e) => e.matches(m)) || tvForst(p)); } return; }
  if (nu.matches('.karusell') && KARUSELL && (hall === 'vanster' || hall === 'hoger')) { if (hall === 'vanster' && KARUSELL.forst && KARUSELL.forst()) tillMeny(); else KARUSELL.steg(hall === 'hoger' ? 1 : -1); return; }
  const a = nu.getBoundingClientRect(), lodratt = hall === 'upp' || hall === 'ned', fram = hall === 'ned' || hall === 'hoger';
  const s = (r) => (lodratt ? { b:r.top, e:r.bottom, m:(r.top + r.bottom) / 2, tb:r.left, te:r.right } : { b:r.left, e:r.right, m:(r.left + r.right) / 2, tb:r.top, te:r.bottom }), A = s(a);
  const iFot = min === 'fot'; let bast = null, minst = Infinity, rakt = false;
  for (const e of l) {
    if (e === nu || nu.contains(e) || e.contains(nu) || (zon(e) === 'meny') !== (min === 'meny')) continue;
    /* Knapparna i filtrets kant står still medan sidan rullar, och nås bara åt sidan. */
    const fot = !!e.closest('.fot'); if (fot !== iFot && lodratt) continue;
    const r = e.getBoundingClientRect(), B = s(r);
    if (fram ? B.m <= A.m + 1 : B.m >= A.m - 1) continue;
    const bort = Math.max(0, fram ? B.b - A.e : A.b - B.e), sida = Math.max(0, B.tb - A.te, A.tb - B.te);
    if (lodratt) {
      /* Visa alla nås med upp från raden, så att ned går rad för rad. */
      if (hall === 'ned' && e.closest('.sek-h')) continue;
      /* Bredvid varandra på samma rad räknas inte, även om den ena är lite högre. */
      if (Math.min(A.e, B.e) - Math.max(A.b, B.b) > Math.min(A.e - A.b, B.e - B.b) * .5) continue;
      /* Saker som rullat ut ur sin rad räknas inte uppifrån eller nerifrån. */
      if (r.right < 8 || r.left > innerWidth - 8) continue;
    } else if (sida > 0 && fot === iFot && sida > 260) continue;
    /* Uppåt och nedåt: närmaste raden först, sedan närmast i sidled. Åt sidan: helst samma rad. */
    const mitt = Math.abs((B.tb + B.te) / 2 - (A.tb + A.te) / 2);
    const p = lodratt ? bort * 4 + sida * 2 + Math.min(mitt, 400) * .05 : bort + (sida > 0 ? 500 + sida * 4 : 0);
    if (p < minst) { minst = p; bast = e; rakt = sida === 0; }
  }
  if (hall === 'vanster' && min === 'sida' && !rakt && meny.length) { tillMeny(); return; }
  /* Sist på raden: vidare till knapparna i kanten om de finns, inte till raden under. */
  if (hall === 'hoger' && min === 'sida' && !rakt) { bast = l.find((e) => zon(e) === 'fot' && e.matches('.pri')); if (!bast) return; }
  if (min === 'meny' && !bast) return;
  /* In till knapparna i kanten: alltid den röda först, aldrig Rensa av misstag. */
  if (min === 'sida' && bast && zon(bast) === 'fot') bast = l.find((e) => zon(e) === 'fot' && e.matches('.pri')) || bast;
  const steg = innerHeight * .55 * (fram ? 1 : -1);
  if (!bast) { if (lodratt) scrollBy({ top:steg, behavior:'smooth' }); return; }
  /* En lång text emellan ska gå att läsa innan markeringen hoppar vidare. */
  if (lodratt && !iFot) { const b = bast.getBoundingClientRect(); if (fram ? b.top > innerHeight * 1.35 : b.bottom < -innerHeight * .35) { scrollBy({ top:steg, behavior:'smooth' }); return; } }
  /* Till raden med tjänster: börja på den som är vald. */
  if (hall === 'ned' && bast.matches('.slk a')) bast = l.find((e) => e.matches('.slk a'));
  if (lodratt && bast.closest('.hemrad') && !nu.closest('.hemrad')) bast = l.find((e) => e.matches('.hemrad [data-kalla][aria-pressed=true]')) || bast;
  tvMarkera(bast, true);
}
function tvOk() {
  const e = document.activeElement; if (!tvAlla().includes(e)) { tvSkot(); return; }
  if (e.matches('.karusell')) { const b = KARUSELL && KARUSELL.nu(); if (b) b.click(); return; }
  if (e.matches('select')) { tvValj(e); return; }
  e.click();
}
/* Webbläsarens egen lista går inte att styra med fjärrkontrollen. */
function tvValj(s) {
  let d = document.getElementById('tvval'); if (!d) { d = document.createElement('dialog'); d.id = 'tvval'; document.body.append(d); }
  d.setAttribute('aria-label', s.getAttribute('aria-label') || 'Välj');
  d.innerHTML = '<h2>' + esc(s.getAttribute('aria-label') || 'Välj') + '</h2><div>' + [...s.options].map((o, i) => '<button data-tvval="' + i + '" aria-pressed="' + o.selected + '">' + esc(o.text) + (o.selected ? IK.bock : '') + '</button>').join('') + '</div>';
  d.onclick = (e) => {
    const b = e.target.closest('[data-tvval]'); if (!b) return; e.stopPropagation(); d.close(); tvMarkera(s);
    if (s.selectedIndex !== +b.dataset.tvval) { s.selectedIndex = +b.dataset.tvval; s.dispatchEvent(new Event('change', { bubbles:true })); }
  };
  d.showModal(); tvMarkera(d.querySelector('[aria-pressed=true]') || d.querySelector('button'));
}
function tvKnapp(k) {
  if (!tvSenast) tvSkot();
  tvRort = true; if (k === 'ok') tvOk(); else tvGa(k);
}
/* true = sidan tog hand om knappen, annars stänger appen. */
function tvBak() {
  const d = document.querySelector('dialog[open]');
  if (d) { d.close(); tvSkot(); return true; }
  if (location.hash.length > 1) { delete TVMINNE[location.hash]; bakat(); return true; }
  const f = tvForst(tvAlla()); if (scrollY > 40 && f) { tvRort = true; tvMarkera(f, true); scrollTo({ top:0, behavior:'smooth' }); return true; }
  return false;
}
addEventListener('DOMContentLoaded', () => {
  const m = new MutationObserver(tvSkotSnart); m.observe(document.querySelector('.wrap'), { childList:true, subtree:true, attributes:true, attributeFilter:['hidden', 'open'] });
  addEventListener('hashchange', tvSkotSnart); tvSkotSnart(); tvKopplad();
  /* Står appen framme länge hämtas nya betyg ändå. */
  setInterval(() => { if (!document.hidden && gast()) hamtaBetyg(3e4); }, 3e5);
});
/* Tangentbord, för prov på en dator. Tv-appen skickar knapparna direkt. */
document.addEventListener('keydown', (e) => {
  const k = { ArrowUp:'upp', ArrowDown:'ned', ArrowLeft:'vanster', ArrowRight:'hoger', Enter:'ok' }[e.key];
  if (k) { e.preventDefault(); e.stopPropagation(); if (k !== 'ok' || !e.repeat) tvKnapp(k); }
  else if (e.key === 'Escape' || e.key === 'Backspace') { e.preventDefault(); e.stopPropagation(); tvBak(); }
}, true);
