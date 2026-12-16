/* NC Doing · página de productos (el catálogo integrado al sitio).
   Mismo contenido y componentes de Catalogo Web: tarjetas, guía rápida, detalle,
   comparador, industrias y tecnología. Los datos vienen de catalogo-datos.js
   (lo genera _fuente/build.mjs desde _fuente/catalogo.mjs) y los textos de
   interfaz, del diccionario del sitio (claves catalogo.*).
   Las funciones de dibujo (NCCatalogo) también las usa el armado para dejar la
   página escrita en el HTML, así Google y los buscadores con IA la leen sin JS. */
(function (G) {
  'use strict';
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function list(a) { return '<ul>' + a.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>'; }
  function index(D) { var o = {}; D.products.forEach(function (p) { o[p.id] = p; }); return o; }

  // c = { D: datos, L: 'es'|'en', t: textos de interfaz (sin escapar), img: ruta del frasco }
  var R = {
    cards: function (c) {
      return c.D.products.map(function (p) {
        return '<button class="card" type="button" style="--c:' + p.color + '" data-open="' + p.id + '">' +
          '<span class="ph"><img src="' + c.img(p.id) + '" alt="' + esc(p.name) + '" width="512" height="640" loading="lazy"></span>' +
          '<h3><span class="dot"></span>' + esc(p.name) + '</h3>' +
          '<p>' + esc(p.tag[c.L]) + '</p><span class="more">' + esc(c.t('l.more')) + '</span></button>';
      }).join('');
    },
    tabs: function (c, current) {
      return '<span class="drop" aria-hidden="true"></span>' + c.D.products.map(function (p) {
        var on = p.id === current;
        return '<button class="tab" type="button" role="tab" id="tab-' + p.id + '" style="--c:' + p.color + '" data-tab="' + p.id + '" aria-selected="' + on + '" tabindex="' + (on ? 0 : -1) + '" aria-controls="detail"><i class="dot" aria-hidden="true"></i>' + esc(p.name) + '</button>';
      }).join('');
    },
    // ficha: frasco sin marco con flechas, cifras en línea y las tres listas en un selector
    detail: function (c, id, bi) {
      var p = index(c.D)[id];
      bi = bi || 0;
      var arrow = function (d) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="' + (d < 0 ? 'M15 18l-6-6 6-6' : 'M9 18l6-6-6-6') + '"/></svg>'; };
      var kpis = p.kpi.map(function (k) { return '<div class="kpi"><b>' + esc(k.v) + '</b><span>' + esc(k.l[c.L]) + '</span></div>'; }).join('');
      var lists = [['benefits', p.benefits], ['value', p.value], ['impact', p.impact]];
      return '<div class="d-media">' +
        '<button class="d-arrow" type="button" data-step="-1" aria-label="' + esc(c.t('l.prev')) + '">' + arrow(-1) + '</button>' +
        '<span class="ph"><img src="' + c.img(p.id) + '" alt="' + esc(p.name) + '" width="512" height="640"></span>' +
        '<button class="d-arrow" type="button" data-step="1" aria-label="' + esc(c.t('l.next')) + '">' + arrow(1) + '</button></div>' +
        '<div class="d-info">' +
        '<div class="d-title"><h3>' + esc(p.name) + '</h3><span class="badge">' + esc(p.size) + '</span></div>' +
        '<p class="d-tag">' + esc(p.tag[c.L]) + '</p>' +
        '<p class="d-use"><b>' + esc(c.t('l.use')) + ':</b> ' + esc(p.use[c.L]) + '</p>' +
        '<div class="d-kpis">' + kpis + '</div>' +
        '<div class="blk-tabs" role="group"><span class="drop" aria-hidden="true"></span>' + lists.map(function (l, i) {
          return '<button type="button" data-blk="' + i + '" aria-pressed="' + (i === bi) + '">' + esc(c.t('l.' + l[0])) + '</button>';
        }).join('') + '</div>' +
        lists.map(function (l, i) {
          return '<ul class="blk-list" data-i="' + i + '"' + (i === bi ? '' : ' hidden') + '>' + l[1][c.L].map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>';
        }).join('') +
        '<button class="share" type="button" data-share><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg><span>' + esc(c.t('l.share')) + '</span></button></div>';
    },
    // todas las fichas en la página y solo una a la vista: así Google y la IA leen los cinco productos
    panels: function (c, current, bi) {
      return c.D.products.map(function (p) {
        return '<div class="d-panel" data-panel="' + p.id + '"' + (p.id === current ? '' : ' hidden') + '>' + R.detail(c, p.id, bi) + '</div>';
      }).join('');
    },
    needs: function (c, need) {
      return c.D.needs.map(function (n, i) {
        return '<button class="need' + (i === need ? ' on' : '') + '" type="button" data-need="' + i + '" aria-pressed="' + (i === need) + '">' + esc(n.t[c.L]) + '</button>';
      }).join('');
    },
    answer: function (c, need) {
      if (need < 0) return '';
      var by = index(c.D);
      return '<p class="rec">' + esc(c.t('l.rec')) + ':</p><div class="rec-grid">' + c.D.needs[need].p.map(function (id) {
        var p = by[id];
        return '<button class="rec-card" type="button" style="--c:' + p.color + '" data-open="' + id + '"><span class="ph"><img src="' + c.img(id) + '" alt="" aria-hidden="true" width="512" height="640"></span><span><b>' + esc(p.name) + '</b>' + esc(p.tag[c.L]) + '<em>' + esc(c.t('l.more')) + '</em></span></button>';
      }).join('') + '</div>';
    },
    compare: function (c) {
      var m = c.D.matrix, by = index(c.D);
      var head = '<thead><tr><th>' + esc(c.t('l.prod')) + '</th>' + m.cols.map(function (id) {
        var p = by[id];
        return '<th style="--c:' + p.color + '"><a href="#detalle" data-open="' + id + '"><img src="' + c.img(id) + '" alt="" aria-hidden="true"><span><i>Nano</i>' + esc(p.name.replace('Nano', '')) + '</span></a></th>';
      }).join('') + '</tr></thead>';
      var yes = c.L === 'en' ? 'Yes' : 'Sí';
      var body = '<tbody>' + m.rows.map(function (r) {
        return '<tr><td>' + esc(r.k[c.L]) + '</td>' + r.v.map(function (v, i) {
          var p = by[m.cols[i]];
          return '<td style="--c:' + p.color + '">' + (v ? '<span class="yes" role="img" aria-label="' + yes + '"><svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2.2 6.4l2.4 2.4 5.2-5.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></span>' : '<span class="no" role="img" aria-label="No">—</span>') + '</td>';
        }).join('') + '</tr>';
      }).join('') + '</tbody>';
      return head + body;
    },
    industries: function (c) {
      var by = index(c.D);
      return c.D.industries.map(function (i) {
        return '<article class="ind" style="--c:' + i.color + '"><h3>' + esc(i.name[c.L]) + '</h3><p class="claim">' + esc(i.claim[c.L]) + '</p>' +
          '<span class="lab">' + esc(c.t('l.challenge')) + '</span><p>' + esc(i.challenge[c.L]) + '</p>' +
          '<span class="lab">' + esc(c.t('l.apps')) + '</span><p>' + esc(i.apps[c.L]) + '</p>' +
          '<span class="lab">' + esc(c.t('l.products')) + '</span><div class="pills">' + i.products.map(function (id) {
            return '<button class="pill" type="button" style="--c:' + by[id].color + '" data-open="' + id + '">' + esc(by[id].name) + '</button>';
          }).join('') + '</div><p class="case">' + esc(i.case[c.L]) + '</p></article>';
      }).join('');
    },
    stats: function (c) { return c.D.stats.map(function (s) { return '<div class="stat"><span class="v">' + esc(s.v) + '</span><span>' + esc(s.l[c.L]) + '</span></div>'; }).join(''); },
    features: function (c) { return c.D.features.map(function (f) { return '<div class="f"><h4>' + esc(f.t[c.L]) + '</h4><p>' + esc(f.d[c.L]) + '</p></div>'; }).join(''); },
    steps: function (c) { return c.D.steps[c.L].map(function (s) { return '<li><b>' + esc(s[0]) + '</b><span>' + esc(s[1]) + '</span></li>'; }).join(''); }
  };
  G.NCCatalogo = R;

  // ------------------------------------------------------------------ navegador
  if (typeof document === 'undefined' || !document.getElementById('detalle') || !G.NC_CATALOGO) return;
  var D = G.NC_CATALOGO, DICT = G.NC_I18N || { es: {}, en: {} };
  var root = document.documentElement;
  var base = document.body.getAttribute('data-base') || '';
  var reduce = G.matchMedia && G.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var by = index(D);
  var lang = root.lang === 'en' ? 'en' : 'es';
  var current = D.products[0].id, need = -1, blkIdx = 0, tabsSync = null, blkSync = null, blkSyncs = {}, detLang = null;
  var $ = function (s) { return document.querySelector(s); };
  var ctx = function () {
    return { D: D, L: lang, img: function (id) { return base + 'assets/img/productos/frasco-' + id + '.png'; },
      t: function (k) { var d = DICT[lang] || DICT.es; var v = d['catalogo.' + k]; return v == null ? k : v; } };
  };

  function countUp(el) {
    if (reduce) return;
    var txt = el.getAttribute('data-final') || el.textContent;
    el.setAttribute('data-final', txt);
    var m = txt.match(/^(\d+(?:[.,]\d+)?)(.*)$/);
    if (!m || /^[–:\-\d]/.test(m[2])) { el.textContent = txt; return; } // rangos, razones y códigos no se animan
    var thousands = /^\d{1,3}(\.\d{3})+$/.test(m[1]);
    var target = parseFloat(thousands ? m[1].replace(/\./g, '') : m[1].replace(',', '.'));
    var dec = thousands ? 0 : ((m[1].split(/[.,]/)[1] || '').length);
    var start = null, dur = 1000;
    function fmt(v) { return thousands ? Math.round(v).toLocaleString('es-CL') : v.toFixed(dec).replace('.', ','); }
    function step(ts) {
      if (start === null) start = ts;
      var k = Math.min(1, (ts - start) / dur);
      el.textContent = fmt(target * (1 - Math.pow(1 - k, 3))) + m[2];
      if (k < 1) requestAnimationFrame(step); else el.textContent = txt;
    }
    el.textContent = fmt(0) + m[2];
    requestAnimationFrame(step);
  }

  function liquid(box, items, cur) { return G.NCLiquid && box ? G.NCLiquid(box, items, cur, false) : null; }
  function renderDetail(animate, dir) {
    var c = ctx(), det = $('#detail'), tabs = $('#tabs');
    if (!tabs.querySelector('.tab')) tabs.innerHTML = R.tabs(c, current);
    Array.prototype.forEach.call(tabs.querySelectorAll('.tab'), function (b) {
      var on = b.getAttribute('data-tab') === current;
      b.setAttribute('aria-selected', on ? 'true' : 'false'); b.tabIndex = on ? 0 : -1;
      if (on && tabs.scrollWidth > tabs.clientWidth) tabs.scrollTo({ left: b.offsetLeft - (tabs.clientWidth - b.offsetWidth) / 2, behavior: reduce ? 'auto' : 'smooth' });
    });
    tabs.style.setProperty('--dc', by[current].color);
    if (!tabsSync) tabsSync = liquid(tabs, function () { return Array.prototype.slice.call(tabs.querySelectorAll('.tab')); }, function () { return tabs.querySelector('.tab[aria-selected="true"]'); });
    if (tabsSync) tabsSync(!animate);
    det.style.setProperty('--c', by[current].color);
    if (detLang !== lang) { det.innerHTML = R.panels(c, current, blkIdx); detLang = lang; blkSyncs = {}; }
    det.removeAttribute('data-anim');
    var pan = null;
    Array.prototype.forEach.call(det.querySelectorAll('.d-panel'), function (p) {
      var on = p.getAttribute('data-panel') === current;
      p.hidden = !on;
      if (on) pan = p;
    });
    showBlk(pan);
    if (animate) { void det.offsetWidth; det.setAttribute('data-anim', dir || 'r'); Array.prototype.forEach.call(pan.querySelectorAll('.kpi b'), countUp); }
    var bt = pan.querySelector('.blk-tabs');
    if (!blkSyncs[current]) blkSyncs[current] = liquid(bt, function () { return Array.prototype.slice.call(bt.querySelectorAll('[data-blk]')); }, function () { return bt.querySelector('[aria-pressed="true"]'); });
    blkSync = blkSyncs[current];
    if (blkSync) blkSync(true);
  }
  function showBlk(box) {
    Array.prototype.forEach.call(box.querySelectorAll('[data-blk]'), function (b) { b.setAttribute('aria-pressed', +b.getAttribute('data-blk') === blkIdx ? 'true' : 'false'); });
    Array.prototype.forEach.call(box.querySelectorAll('.blk-list'), function (u) { u.hidden = +u.getAttribute('data-i') !== blkIdx; });
  }
  function renderNeeds() { var c = ctx(); $('#needs').innerHTML = R.needs(c, need); $('#answer').innerHTML = R.answer(c, need); }
  function renderAll() {
    var c = ctx();
    $('#cards').innerHTML = R.cards(c);
    renderNeeds();
    renderDetail(false);
    $('#cmp').innerHTML = R.compare(c);
    $('#ind').innerHTML = R.industries(c);
    $('#stats').innerHTML = R.stats(c);
    $('#feat').innerHTML = R.features(c);
    $('#steps').innerHTML = R.steps(c);
  }
  function toDetail(smooth) { $('#detalle').scrollIntoView({ block: 'start', behavior: smooth && !reduce ? 'smooth' : 'instant' }); }
  function select(id, scroll) {
    if (!by[id]) return;
    var P = D.products, from = P.indexOf(by[current]), to = P.indexOf(by[id]);
    if (id !== current) { current = id; renderDetail(true, to < from ? 'l' : 'r'); }
    if (scroll) toDetail(true);
  }
  function step(n) { var P = D.products, i = P.indexOf(by[current]); select(P[(i + n + P.length) % P.length].id, false); }

  document.addEventListener('click', function (e) {
    var o = e.target.closest('[data-open]');
    if (o) { e.preventDefault(); select(o.getAttribute('data-open'), true); return; }
    var nd = e.target.closest('[data-need]');
    if (nd) { var n = +nd.getAttribute('data-need'); need = need === n ? -1 : n; renderNeeds(); return; }
    var tb = e.target.closest('[data-tab]');
    if (tb) { select(tb.getAttribute('data-tab'), false); return; }
    var sp = e.target.closest('[data-step]');
    if (sp) { step(+sp.getAttribute('data-step')); return; }
    var bk = e.target.closest('[data-blk]');
    if (bk) {
      blkIdx = +bk.getAttribute('data-blk');
      showBlk($('#detail'));
      if (blkSync) blkSync();
      return;
    }
    var sh = e.target.closest('[data-share]');
    if (sh) {
      var url = location.origin + location.pathname + '#' + current;
      var c = ctx();
      var lab = sh.querySelector('span') || sh;
      var done = function () { lab.textContent = c.t('l.copied'); setTimeout(function () { lab.textContent = c.t('l.share'); }, 1800); };
      if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, done); else done();
    }
  });
  // pestañas con teclado: flechas, Inicio y Fin
  $('#tabs').addEventListener('keydown', function (e) {
    var P = D.products, i = P.indexOf(by[current]), n = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: P.length - 1 }[e.key];
    if (n == null) return;
    e.preventDefault();
    var id = P[(n + P.length) % P.length].id;
    select(id, false);
    var b = document.getElementById('tab-' + id); if (b) b.focus();
  });
  // las cifras de Tecnología cuentan al aparecer
  var stats = $('#stats');
  if (stats && !reduce && 'IntersectionObserver' in G) {
    var so = new IntersectionObserver(function (en) {
      if (!en[0].isIntersecting) return;
      so.disconnect();
      Array.prototype.forEach.call(stats.querySelectorAll('.v'), countUp);
    }, { threshold: 0.45 });
    so.observe(stats);
  }
  G.addEventListener('resize', function () { if (tabsSync) tabsSync(true); if (blkSync) blkSync(true); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (tabsSync) tabsSync(true); if (blkSync) blkSync(true); });
  // el sitio avisa cuando cambia el idioma (app.js)
  document.addEventListener('nc:lang', function (e) { lang = e.detail === 'en' ? 'en' : 'es'; renderAll(); });

  // enlace directo (QR, publicaciones, tarjetas del inicio): /productos/#nanocare abre esa ficha
  var h = decodeURIComponent(location.hash.slice(1));
  if (by[h]) current = h;
  renderAll();
  if (by[h]) {
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    setTimeout(function () { toDetail(false); }, 60);
    G.addEventListener('load', function () { toDetail(false); }, { once: true });
  }
  G.addEventListener('hashchange', function () { var x = decodeURIComponent(location.hash.slice(1)); if (by[x]) select(x, true); });
})(typeof window !== 'undefined' ? window : this);
