/* NC Doing · sitio corporativo (propuesta 2026)
   Idioma ES/EN sin recargar, menú que marca la sección, barra de avance,
   títulos palabra por palabra, apariciones al bajar, formulario de contacto
   (envía a enviar.php) y aviso de cookies. Menú de vidrio líquido: una burbuja que se desliza como gota
   (menú, idioma y barra del celular), desplegable de Productos y refracción
   del vidrio en Chrome. Solo transform/opacity en capas grandes; respeta
   reduced-motion y reduced-transparency.
   Al cambiar de idioma avisa con el evento nc:lang (lo usa catalogo.js). */
(function () {
  'use strict';
  var D = window.NC_I18N || { es: {}, en: {} };
  var root = document.documentElement;
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var params = new URLSearchParams(location.search);
  var stored = null;
  try { stored = localStorage.getItem('nc-lang'); } catch (e) {}
  var lang = params.get('lang') === 'en' ? 'en' : params.get('lang') === 'es' ? 'es' : (stored === 'en' ? 'en' : 'es');

  function escapeHtml(s) { return s.replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  /* ---------- títulos que entran palabra por palabra ---------- */
  function splitTitles(revealNow) {
    document.querySelectorAll('.split').forEach(function (h) {
      var text = h.textContent.replace(/\s+/g, ' ').trim();
      var words = text.split(' ').map(function (w, i) {
        return '<span class="w" aria-hidden="true"><span style="--wi:' + i + '">' + escapeHtml(w) + '</span></span>';
      }).join(' ');
      h.innerHTML = '<span class="sr-only">' + escapeHtml(text) + '</span>' + words;
      if (revealNow) h.classList.add('in');
    });
  }

  /* ---------- idioma ---------- */
  function applyLang(l, first) {
    lang = l;
    var d = D[l] || D.es;
    root.lang = l;
    document.querySelectorAll('[data-i18n]').forEach(function (el) {
      var v = d[el.getAttribute('data-i18n')];
      if (v != null) el.textContent = v;
    });
    document.querySelectorAll('[data-i18n-attr]').forEach(function (el) {
      el.getAttribute('data-i18n-attr').split(';').forEach(function (pair) {
        var i = pair.indexOf(':');
        var v = d[pair.slice(i + 1)];
        if (v != null) el.setAttribute(pair.slice(0, i), v);
      });
    });
    var tk = root.getAttribute('data-title-key');
    if (tk && d[tk]) document.title = d[tk]; // el <title> de cada página, con la marca, lo deja listo build.mjs
    var dk = root.getAttribute('data-desc-key');
    var md = document.querySelector('meta[name="description"]');
    if (dk && d[dk] && md) md.setAttribute('content', d[dk]);
    document.querySelectorAll('.lang button').forEach(function (b) {
      var on = b.getAttribute('data-lang') === l;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    splitTitles(!first);
    var msg = document.getElementById('fmsg');
    if (msg) { msg.textContent = ''; msg.classList.remove('err'); }
    try { localStorage.setItem('nc-lang', l); } catch (e) {}
    try { document.dispatchEvent(new CustomEvent('nc:lang', { detail: l })); } catch (e) {}
  }

  document.querySelectorAll('.lang button').forEach(function (b) {
    b.addEventListener('click', function () {
      applyLang(b.getAttribute('data-lang'), false);
      if (params.has('lang')) { params.delete('lang'); var q = params.toString(); history.replaceState(null, '', location.pathname + (q ? '?' + q : '')); }
    });
  });
  if (lang !== 'es') applyLang(lang, true); else splitTitles(false);

  /* ---------- menú: fondo al bajar, barra de avance y sección actual ---------- */
  var nav = document.querySelector('.nav');
  var prog = document.querySelector('.progress');
  var sections = Array.prototype.slice.call(document.querySelectorAll('[data-nav]'));
  var links = Array.prototype.slice.call(document.querySelectorAll('.links a[data-target], .mbar a[data-target]'));
  var mbar = document.querySelector('.mbar .mtrack');
  var active;
  if (mbar) {
    var edges = function () {
      var l = mbar.scrollLeft > 2, r = mbar.scrollLeft + mbar.clientWidth < mbar.scrollWidth - 2;
      mbar.toggleAttribute('data-l', l); mbar.toggleAttribute('data-r', r);
    };
    mbar.addEventListener('scroll', edges, { passive: true });
    window.addEventListener('resize', edges);
    edges();
  }

  function setActive(id) {
    links.forEach(function (a) {
      if (a.getAttribute('data-target') === id) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    });
    syncDrops();
    var m = mbar && mbar.querySelector('a[aria-current="true"]');
    if (m && mbar.scrollWidth > mbar.clientWidth) {
      mbar.scrollTo({ left: m.offsetLeft - (mbar.clientWidth - m.offsetWidth) / 2, behavior: reduce ? 'auto' : 'smooth' });
    }
  }
  var darkTop = document.querySelector('.hero, .ahead.dark');
  var ticking = false;
  function onScroll() {
    ticking = false;
    var y = window.scrollY || window.pageYOffset;
    // el menú sigue en vidrio oscuro mientras la portada oscura esté debajo; pasa a vidrio claro al llegar al contenido
    var dk = darkTop && darkTop.getBoundingClientRect().bottom > (nav ? nav.offsetHeight / 2 : 0);
    if (nav) nav.classList.toggle('scrolled', y > 40 && !dk);
    var h = document.documentElement.scrollHeight - window.innerHeight;
    if (prog) prog.style.transform = 'scaleX(' + (h > 0 ? Math.min(1, y / h) : 0) + ')';
    var line = window.innerHeight * 0.35, cur = null;
    sections.forEach(function (s) { if (s.getBoundingClientRect().top <= line) cur = s.getAttribute('data-nav'); });
    if (cur !== active) { active = cur; setActive(cur); }
  }
  window.addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  window.addEventListener('resize', onScroll);

  /* ---------- vidrio líquido: la burbuja se desliza como una gota ---------- */
  var hoverOK = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  function liquid(box, items, current, hover) {
    var drop = box && box.querySelector('.drop');
    if (!drop) return function () {};
    var lastL = null, over = null;
    function place(el, instant) {
      items().forEach(function (i) { if (i === el) i.setAttribute('data-on', ''); else i.removeAttribute('data-on'); });
      if (!el || !el.offsetWidth) { drop.style.opacity = '0'; lastL = null; return; }
      var b = box.getBoundingClientRect(), r = el.getBoundingClientRect();
      var l = r.left - b.left - box.clientLeft + box.scrollLeft, t = r.top - b.top - box.clientTop;
      if (lastL !== null && Math.abs(l - lastL) > 1) box.setAttribute('data-dir', l > lastL ? 'r' : 'l');
      var jump = instant || lastL === null || reduce;
      if (jump) drop.classList.add('still');
      drop.style.cssText = '--l:' + l.toFixed(1) + 'px;--r:' + (box.clientWidth - l - r.width).toFixed(1) + 'px;--t:' + t.toFixed(1) + 'px;--h:' + r.height.toFixed(1) + 'px;opacity:1';
      if (jump) { void drop.offsetWidth; drop.classList.remove('still'); }
      lastL = l;
    }
    if (hover && hoverOK) {
      box.addEventListener('pointerover', function (e) {
        var it = items().filter(function (i) { return i.contains(e.target); })[0];
        if (it && it !== over) { over = it; place(over); }
      });
      box.addEventListener('pointerleave', function () { over = null; place(current()); });
    }
    return function (instant) { place(over || current(), instant === true); };
  }
  window.NCLiquid = liquid; // la usa catalogo.js para las pestañas de producto
  var linksBox = document.querySelector('.links');
  var navItems = function () { return linksBox ? Array.prototype.filter.call(linksBox.children, function (c) { return !c.classList.contains('drop'); }) : []; };
  var navSync = liquid(linksBox, navItems, function () {
    var its = navItems(), i, a;
    for (i = 0; i < its.length; i++) {
      a = its[i].matches('a') ? its[i] : its[i].querySelector('a');
      if (a && active && a.getAttribute('data-target') === active) return its[i];
    }
    for (i = 0; i < its.length; i++) if (its[i].getAttribute('aria-current') === 'page' || its[i].querySelector(':scope > [aria-current="page"]')) return its[i];
    return null;
  }, true);
  var langBox = document.querySelector('.lang');
  var langSync = liquid(langBox, function () { return langBox ? Array.prototype.slice.call(langBox.querySelectorAll('button')) : []; },
    function () { return langBox && langBox.querySelector('button.on'); }, false);
  var mSync = liquid(mbar, function () { return mbar ? Array.prototype.slice.call(mbar.querySelectorAll('a')) : []; },
    function () { return mbar && mbar.querySelector('a[aria-current="true"]'); }, false);
  function syncDrops(instant) { navSync(instant); mSync(instant); }
  function syncAll() { syncDrops(true); langSync(true); refractAll(); }
  document.addEventListener('nc:lang', function () { requestAnimationFrame(function () { syncDrops(true); langSync(); refractAll(); }); });
  window.addEventListener('resize', syncAll);
  window.addEventListener('load', syncAll);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(syncAll);

  /* desplegable de Productos: se abre al pasar el puntero o con la flecha; Esc lo cierra */
  var hs = document.querySelector('.has-sub'), st = hs && hs.querySelector('.sub-t');
  if (st) {
    var tm;
    var openSub = function (o) { clearTimeout(tm); hs.toggleAttribute('data-open', o); st.setAttribute('aria-expanded', o ? 'true' : 'false'); };
    // con mouse ya lo abrió el paso del puntero: el clic lo deja abierto; con teclado o dedo, abre y cierra
    st.addEventListener('click', function (e) { e.stopPropagation(); openSub(hoverOK && e.detail > 0 ? true : !hs.hasAttribute('data-open')); });
    hs.addEventListener('click', function (e) { if (e.target.closest('.subm a')) openSub(false); });
    document.addEventListener('click', function (e) { if (!hs.contains(e.target)) openSub(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && hs.hasAttribute('data-open')) { openSub(false); st.focus(); } });
    if (hoverOK) {
      hs.addEventListener('pointerenter', function () { openSub(true); });
      hs.addEventListener('pointerleave', function () { tm = setTimeout(function () { openSub(false); }, 220); });
    }
  }

  /* brillo del vidrio que sigue al puntero */
  if (hoverOK) document.querySelectorAll('.lg').forEach(function (g) {
    g.addEventListener('pointermove', function (e) {
      var r = g.getBoundingClientRect();
      g.style.setProperty('--mx', Math.round(e.clientX - r.left) + 'px');
      g.style.setProperty('--my', Math.round(e.clientY - r.top) + 'px');
    });
  });

  /* refracción del vidrio (solo Chrome y Edge, que aceptan filtros SVG en backdrop-filter):
     un mapa de desplazamiento curva lo que pasa por detrás en el borde de cada cápsula */
  var canRefract = !!navigator.userAgentData && window.matchMedia('(min-width: 1024px)').matches &&
    !window.matchMedia('(prefers-reduced-transparency: reduce)').matches;
  var SVGNS = 'http://www.w3.org/2000/svg', lgSvg = null;
  function refract(el, n) {
    var w = Math.round(el.offsetWidth), h = Math.round(el.offsetHeight);
    if (!w || !h || el._lgk === w + 'x' + h) return;
    el._lgk = w + 'x' + h;
    if (!lgSvg) {
      lgSvg = document.createElementNS(SVGNS, 'svg');
      lgSvg.setAttribute('aria-hidden', 'true');
      lgSvg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
      document.body.appendChild(lgSvg);
    }
    var R = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, w / 2, h / 2), B = Math.min(16, h / 2);
    var cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    var cx = cv.getContext('2d'), im = cx.createImageData(w, h), d = im.data;
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var px = x + 0.5 - w / 2, py = y + 0.5 - h / 2;
      var qx = Math.abs(px) - (w / 2 - R), qy = Math.abs(py) - (h / 2 - R);
      var dist = -(Math.min(Math.max(qx, qy), 0) + Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - R);
      var k = 0, nx = 0, ny = 0;
      if (dist >= 0 && dist < B) {
        k = Math.pow(1 - dist / B, 2);
        if (qx > 0 && qy > 0) { var L = Math.hypot(qx, qy) || 1; nx = qx / L; ny = qy / L; } else if (qx > qy) nx = 1; else ny = 1;
        if (px < 0) nx = -nx;
        if (py < 0) ny = -ny;
      }
      var o = (y * w + x) * 4;
      d[o] = Math.round(128 - nx * k * 127); d[o + 1] = Math.round(128 - ny * k * 127); d[o + 2] = 128; d[o + 3] = 255;
    }
    cx.putImageData(im, 0, 0);
    var id = 'lgr-' + n, f = document.getElementById(id);
    if (!f) { f = document.createElementNS(SVGNS, 'filter'); f.id = id; lgSvg.appendChild(f); }
    f.setAttribute('x', '0'); f.setAttribute('y', '0'); f.setAttribute('width', w); f.setAttribute('height', h);
    f.setAttribute('filterUnits', 'userSpaceOnUse'); f.setAttribute('primitiveUnits', 'userSpaceOnUse');
    f.setAttribute('color-interpolation-filters', 'sRGB');
    f.innerHTML = '<feImage href="' + cv.toDataURL() + '" x="0" y="0" width="' + w + '" height="' + h + '" preserveAspectRatio="none" result="m"/>' +
      '<feDisplacementMap in="SourceGraphic" in2="m" scale="' + Math.round(B * 1.5) + '" xChannelSelector="R" yChannelSelector="G"/>';
    el.style.setProperty('--lgf', 'url(#' + id + ')');
    el.classList.add('lg-r');
  }
  function refractAll() { if (canRefract) Array.prototype.forEach.call(document.querySelectorAll('.links, .lang'), refract); }
  onScroll();

  /* ---------- anclas sin #seccion en la barra ---------- */
  function goTo(el) { el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' }); }
  function cleanUrl() { history.replaceState(null, '', location.pathname + location.search); }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href*="#"]');
    if (!a || a.hasAttribute('data-open')) return; // las fichas del catálogo las abre catalogo.js
    var url = new URL(a.getAttribute('href'), location.href);
    if (url.pathname !== location.pathname || !url.hash) return;
    var el = document.getElementById(decodeURIComponent(url.hash.slice(1)));
    if (!el) return;
    e.preventDefault();
    goTo(el);
    cleanUrl();
  });
  // enlaces directos (otras páginas): /#equipo baja al equipo; una ficha pedida al
  // inicio (/#nanocare) se abre en la página de productos (/productos/#nanocare)
  var vitrina = document.querySelector('[data-catalog]');
  function openHash(smooth) {
    if (!location.hash) return;
    var hid = decodeURIComponent(location.hash.slice(1));
    var target = document.getElementById(hid);
    if (!target) {
      if (vitrina && /^nano[a-z]+$/.test(hid)) location.replace(vitrina.getAttribute('data-catalog') + '#' + hid);
      return;
    }
    var jump = function () { target.scrollIntoView({ block: 'start', behavior: smooth && !reduce ? 'smooth' : 'instant' }); };
    setTimeout(function () { jump(); cleanUrl(); }, 60);
    return jump;
  }
  if (location.hash) {
    // al recargar, el navegador no debe devolver la página arriba después de nuestro salto
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    var t0 = Date.now(), again = openHash(false);
    window.addEventListener('load', function () {
      if (again && Date.now() - t0 < 4000) again();
      setTimeout(function () { if ('scrollRestoration' in history) history.scrollRestoration = 'auto'; }, 150);
    }, { once: true });
  }
  window.addEventListener('hashchange', function () { openHash(true); });

  /* ---------- apariciones al bajar ---------- */
  var toReveal = document.querySelectorAll('.reveal, .split, .stagger');
  if (!('IntersectionObserver' in window) || reduce) {
    toReveal.forEach(function (el) { el.classList.add('in'); });
  } else {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        var el = en.target; el.classList.add('in'); io.unobserve(el);
        if (el.classList.contains('stagger')) setTimeout(function () { el.classList.add('done'); }, 1500);
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    toReveal.forEach(function (el) { io.observe(el); });
  }

  /* ---------- noticias: filtro por tipo con la misma burbuja del menú ---------- */
  var nf = document.querySelector('.nfilter');
  if (nf) {
    var nbtns = Array.prototype.slice.call(nf.querySelectorAll('button[data-f]'));
    var ncards = Array.prototype.slice.call(document.querySelectorAll('.ngrid.all > .ncard'));
    var nfSync = liquid(nf, function () { return nbtns; }, function () { return nf.querySelector('button[aria-pressed="true"]'); }, false);
    var nfPlace = function (instant) { nfSync(instant); nf.setAttribute('data-ready', ''); };
    var nfApply = function (b) {
      var f = b.getAttribute('data-f');
      nbtns.forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
      ncards.forEach(function (c) { c.hidden = f !== 'todo' && c.getAttribute('data-type') !== f; });
      nfSync();
      try { history.replaceState(null, '', location.pathname + location.search + (f === 'todo' ? '' : '#' + f)); } catch (err) {}
    };
    nf.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button[data-f]') : null;
      if (b && b.getAttribute('aria-pressed') !== 'true') nfApply(b);
    });
    // enlace directo: /noticias/#evento abre ya filtrado
    var nf0 = nf.querySelector('button[data-f="' + (location.hash || '').slice(1).replace(/[^a-z]/g, '') + '"]');
    if (nf0) nfApply(nf0);
    if (document.readyState === 'complete') nfPlace(true); else window.addEventListener('load', function () { nfPlace(true); });
    window.addEventListener('resize', function () { nfPlace(true); });
    document.addEventListener('nc:lang', function () { requestAnimationFrame(function () { nfPlace(true); }); });
  }

  /* ---------- quiénes somos: bloques que avanzan solos, con barra de avance ---------- */
  var qx = document.querySelector('.qx');
  if (qx) (function () {
    var items = [].slice.call(qx.querySelectorAll('.qx-item')),
        shots = [].slice.call(qx.querySelectorAll('.qx-shot')),
        list = qx.querySelector('.qx-list'),
        DUR = 6500, cur = 0, t = 0, last = 0, raf = 0, hold = false;
    function paint() { items[cur].style.setProperty('--qp', Math.min(1, t / DUR).toFixed(4)); }
    function show(n) {
      n = (n + items.length) % items.length;
      if (n !== cur) {
        shots.forEach(function (s, k) { s.classList.toggle('prev', k === cur); s.classList.toggle('on', k === n); });
        items.forEach(function (it, k) {
          it.classList.toggle('on', k === n);
          it.querySelector('.qx-tab').setAttribute('aria-expanded', String(k === n));
        });
        cur = n;
      }
      t = 0; paint();
    }
    function tick(now) {
      if (last && !hold && !document.hidden) { t += Math.min(now - last, 100); if (t >= DUR) show(cur + 1); else paint(); }
      last = now;
      raf = requestAnimationFrame(tick);
    }
    function run(on) {
      if (on && !raf && !reduce) { last = 0; raf = requestAnimationFrame(tick); }
      if (!on && raf) { cancelAnimationFrame(raf); raf = 0; }
    }
    items.forEach(function (it, k) {
      it.querySelector('.qx-tab').addEventListener('click', function () { show(k); });
      var p = it.querySelector('.qx-body p');
      p.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') hold = true; });
      p.addEventListener('pointerleave', function () { hold = false; });
    });
    qx.addEventListener('focusin', function (e) { if (e.target.matches && e.target.matches(':focus-visible')) hold = true; });
    qx.addEventListener('focusout', function () { hold = false; });
    /* se reserva el alto del texto más largo, para que la página no salte al cambiar */
    function reserve() {
      var max = 0, closed = 0;
      items.forEach(function (it) {
        max = Math.max(max, it.querySelector('.qx-body > div').scrollHeight);
        closed += it.querySelector('h3').offsetHeight + 2;
      });
      list.style.minHeight = (closed + max + (parseFloat(getComputedStyle(list).rowGap) || 0) * (items.length - 1)) + 'px';
    }
    reserve();
    window.addEventListener('resize', reserve);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(reserve);
    document.addEventListener('nc:lang', function () { requestAnimationFrame(reserve); });
    paint();
    if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { run(es[0].isIntersecting); }, { threshold: 0.3 }).observe(qx);
  })();

  /* ---------- flecha del inicio: se va apenas se empieza a bajar ---------- */
  var cue = document.querySelector('.scroll-cue');
  if (cue) {
    var cueVer = function () { cue.classList.toggle('fuera', window.scrollY > 80); };
    window.addEventListener('scroll', cueVer, { passive: true });
    cueVer();
  }

  /* ---------- formulario de contacto: envía a enviar.php (en este equipo, solo vista previa) ---------- */
  var form = document.getElementById('cform');
  if (form) {
    var cargada = Date.now();
    var fbtn = form.querySelector('button[type="submit"]');
    var fmsg = document.getElementById('fmsg');
    var enviando = false;
    var local = location.protocol === 'file:' || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
    var decir = function (clave, err) {
      var d = D[lang] || D.es;
      fmsg.classList.toggle('err', !!err);
      fmsg.textContent = d[clave] || '';
    };
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (enviando) return;
      if (!form.checkValidity()) {
        decir('contacto.required', true);
        var first = form.querySelector(':invalid'); if (first) first.focus();
        return;
      }
      if (local) { decir('contacto.demo', false); return; }
      var datos = new FormData(form);
      // milisegundos en la página, no la hora: con el reloj del visitante adelantado, el servidor rechazaría el envío
      datos.set('t', String(Math.max(0, Date.now() - cargada)));
      datos.set('lang', lang);
      enviando = true;
      fbtn.disabled = true;
      form.setAttribute('aria-busy', 'true');
      decir('contacto.sending', false);
      var fin = function (ok) {
        enviando = false;
        fbtn.disabled = false;
        form.removeAttribute('aria-busy');
        if (ok) form.reset();
        decir(ok ? 'contacto.ok' : 'contacto.error', !ok);
      };
      fetch('enviar.php', { method: 'POST', body: datos, credentials: 'same-origin', headers: { Accept: 'application/json' } })
        .then(function (r) { return r.json().then(function (j) { return r.ok && !!j && j.ok === true; }); })
        .then(fin, function () { fin(false); });
    });
  }

  /* ---------- aviso de cookies: Google Analytics solo si la persona acepta ---------- */
  var ck = document.querySelector('.ck');
  if (ck) (function () {
    var eleccion = null;
    try { eleccion = localStorage.getItem('nc-consent'); } catch (e) {}
    var quien = null; // botón que reabrió el aviso, para devolverle el foco
    // el aviso se aparta mientras quede sobre el envío del formulario o se esté escribiendo en él
    function acomodar() {
      if (ck.hidden) return;
      var choca = false;
      if (form) {
        if (form.contains(document.activeElement)) choca = true;
        else {
          var w = ck.offsetWidth, h = ck.offsetHeight, cs = getComputedStyle(ck);
          var l = parseFloat(cs.left) || 0, b = window.innerHeight - (parseFloat(cs.bottom) || 0), t = b - h;
          Array.prototype.forEach.call(form.querySelectorAll('.consent, .cactions'), function (el) {
            var partes = el.classList.contains('cactions') ? [fbtn, fmsg] : [el];
            partes.forEach(function (p) {
              var r = p.getBoundingClientRect();
              if (r.width && r.right > l - 8 && r.left < l + w + 8 && r.bottom > t - 12 && r.top < b + 8) choca = true;
            });
          });
        }
      }
      ck.classList.toggle('aparte', choca);
    }
    var pend = false;
    function pronto() { if (pend) return; pend = true; requestAnimationFrame(function () { pend = false; acomodar(); }); }
    function ver(si) {
      ck.hidden = !si;
      root.classList.toggle('ck-on', si);
      if (si) { root.style.setProperty('--ck-h', ck.offsetHeight + 'px'); acomodar(); }
    }
    function borrarGA() {
      var dominios = ['', '; domain=' + location.hostname, '; domain=.' + location.hostname.replace(/^www\./, '')];
      document.cookie.split(';').forEach(function (c) {
        var n = c.split('=')[0].trim();
        if (!/^_ga/.test(n)) return;
        dominios.forEach(function (d) { document.cookie = n + '=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/' + d; });
      });
    }
    ck.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button[data-consent]') : null;
      if (!b) return;
      var v = b.getAttribute('data-consent');
      try { localStorage.setItem('nc-consent', v); } catch (err) {}
      ['G-ZS19WEXYVQ', 'G-2Q0CX9WRB7'].forEach(function (id) { window['ga-disable-' + id] = v !== 'si'; });
      if (v === 'si') { if (window.ncGA) window.ncGA(true); } else borrarGA();
      ver(false);
      if (quien) { quien.focus({ preventScroll: true }); quien = null; }
    });
    document.addEventListener('click', function (e) {
      var o = e.target.closest ? e.target.closest('[data-cookies-open]') : null;
      if (!o) return;
      quien = o;
      ver(true);
      ck.setAttribute('tabindex', '-1'); ck.focus({ preventScroll: true }); // ninguno de los dos botones queda destacado
    });
    window.addEventListener('scroll', pronto, { passive: true });
    window.addEventListener('resize', function () { if (!ck.hidden) { root.style.setProperty('--ck-h', ck.offsetHeight + 'px'); pronto(); } });
    document.addEventListener('focusin', pronto);
    document.addEventListener('focusout', pronto);
    document.addEventListener('nc:lang', function () { requestAnimationFrame(function () { if (!ck.hidden) { root.style.setProperty('--ck-h', ck.offsetHeight + 'px'); acomodar(); } }); });
    if (params.get('cookies') === '1' || (eleccion !== 'si' && eleccion !== 'no')) ver(true);
  })();

  onScroll();
})();
