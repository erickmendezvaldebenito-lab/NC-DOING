/* Intranet NC DOING: abre el índice con la clave (AES-GCM) y descifra cada archivo recién al descargarlo.
   En el servidor real los archivos se piden a acceso.php (clave y sesión en el servidor); sin acceso.php
   (vista previa) se leen de d/ como archivos estáticos. */
(function () {
  var gate = document.querySelector('.intra-gate'), lib = document.querySelector('.intra-lib');
  if (!gate || !lib) return;
  var B = location.pathname.replace(/\/?(index\.html)?$/, '/'), D = B + 'd/', A = B + 'acceso.php', SK = 'nc-intranet';
  var srv = false;
  var form = gate.querySelector('form'), input = form.querySelector('input'), err = form.querySelector('.intra-err'),
      btn = form.querySelector('button[type=submit]'), tabs = lib.querySelector('.intra-tabs'),
      out = lib.querySelector('.intra-out'), search = lib.querySelector('input[type=search]');
  var key = null, data = null, sel = 'todo';
  function lang() { return (document.documentElement.lang || 'es').indexOf('en') === 0 ? 'en' : 'es'; }
  function T(k) { var d = window.NC_I18N && window.NC_I18N[lang()]; return (d && d['intranet.' + k]) || k; }
  function b64d(s) { var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  function b64e(u) { var s = ''; for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); }
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function norm(s) { return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  // ¿Hay acceso.php? Deja srv en true si contesta {servidor:true} y devuelve si ya hay sesión.
  function estado() {
    return fetch(A + '?estado', { cache: 'no-store', credentials: 'same-origin' }).then(function (r) {
      if (!r.ok || (r.headers.get('content-type') || '').indexOf('json') < 0) return null;
      return r.json();
    }).catch(function () { return null; }).then(function (j) {
      srv = !!(j && j.servidor === true);
      return srv && j.sesion === true;
    });
  }
  function ruta(n) { return srv ? A + '?f=' + encodeURIComponent(n) : D + n; }
  function pedir(n, op) {
    return fetch(ruta(n), op).then(function (r) {
      if (srv && r.status === 401) throw new Error('sesion');
      if (!r.ok) throw new Error('red');
      return r;
    }, function () { throw new Error('red'); });
  }
  function meta() {
    return pedir('meta.json', { cache: 'no-store' }).then(function (r) { return r.json(); });
  }
  function entrar(pass) {
    if (!srv) return Promise.resolve();
    return fetch(A, { method: 'POST', cache: 'no-store', credentials: 'same-origin', body: new URLSearchParams({ clave: pass }) }).then(function (r) {
      if (r.ok) return;
      if (r.status === 401) throw new Error('clave');
      if (r.status === 429) throw new Error('limite');
      throw new Error('red');
    }, function () { throw new Error('red'); });
  }
  function aviso(x) {
    var c = x && x.message;
    if (c === 'limite') return lang() === 'en' ? 'Too many attempts. Wait 15 minutes and try again.' : 'Demasiados intentos. Espera 15 minutos y vuelve a intentar.';
    return T(c === 'red' || c === 'sesion' ? 'sinDatos' : 'error');
  }
  function cerrar() {
    try { sessionStorage.removeItem(SK); } catch (e) {}
    key = null; data = null; out.textContent = ''; tabs.textContent = ''; lib.querySelectorAll('.intra-informe').forEach(function (f) { f.remove(); }); lib.hidden = true; gate.hidden = false; input.focus();
  }
  function derive(pass, m) {
    return crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveBits']).then(function (k) {
      return crypto.subtle.deriveBits({ name: 'PBKDF2', salt: b64d(m.s), iterations: m.i, hash: 'SHA-256' }, k, 256);
    }).then(function (b) { return new Uint8Array(b); });
  }
  function abrir(buf) {
    var u = new Uint8Array(buf);
    return crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.subarray(0, 12) }, key, u.subarray(12));
  }
  function usar(raw) {
    return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']).then(function (k) {
      key = k;
      return pedir('indice.bin', { cache: 'no-store' }).then(function (r) { return r.arrayBuffer(); });
    }).then(abrir).then(function (p) { data = JSON.parse(new TextDecoder().decode(p)); });
  }
  function peso(n) {
    if (n < 1e6) return Math.max(1, Math.round(n / 1e3)) + ' KB';
    var s = (n / 1e6).toFixed(n < 1e7 ? 1 : 0);
    return (lang() === 'es' ? s.replace('.', ',') : s) + ' MB';
  }
  function bajar(f, b) {
    b.disabled = true;
    pedir(f.b).then(function (r) {
      var rd = r.body.getReader(), parts = [], got = 0, total = f.t + 28;
      return rd.read().then(function paso(x) {
        if (x.done) { var u = new Uint8Array(got), o = 0; parts.forEach(function (p) { u.set(p, o); o += p.length; }); return u.buffer; }
        parts.push(x.value); got += x.value.length;
        b.textContent = Math.min(99, Math.round(got / total * 100)) + ' %';
        return rd.read().then(paso);
      });
    }).then(abrir).then(function (p) {
      var url = URL.createObjectURL(new Blob([p], { type: f.m })), a = el('a');
      a.href = url; a.download = f.f; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
      b.textContent = T('descargar');
    }).catch(function (x) { if (x && x.message === 'sesion') cerrar(); else b.textContent = T('fallo'); }).then(function () { b.disabled = false; });
  }
  function tarjeta(f) {
    var a = el('article', 'intra-file'), th = el('div', 'intra-thumb');
    if (f.p) { var im = el('img'); im.src = 'data:image/jpeg;base64,' + f.p; im.alt = ''; im.loading = 'lazy'; th.appendChild(im); }
    else th.appendChild(el('b', '', f.x));
    var inf = el('div', 'intra-info');
    inf.appendChild(el('h3', '', f.n));
    inf.appendChild(el('small', '', f.x + ' · ' + peso(f.t)));
    var b = el('button', 'intra-bajar', T('descargar')); b.type = 'button';
    b.addEventListener('click', function () { bajar(f, b); });
    inf.appendChild(b); a.appendChild(th); a.appendChild(inf); return a;
  }
  function pintar() {
    var L = lang(), q = norm(search.value.trim()), hay = 0;
    tabs.textContent = ''; out.textContent = '';
    var total = data.cats.reduce(function (s, c) { return s + c.files.length; }, 0);
    [{ id: 'todo', nom: T('todo'), n: total }].concat(data.cats.map(function (c) { return { id: c.id, nom: c[L], n: c.files.length }; })).forEach(function (c) {
      var b = el('button', '', c.nom); b.type = 'button'; b.setAttribute('aria-pressed', String(c.id === sel));
      b.appendChild(el('i', '', String(c.n)));
      b.addEventListener('click', function () { sel = c.id; pintar(); });
      tabs.appendChild(b);
    });
    data.cats.forEach(function (c) {
      if (sel !== 'todo' && sel !== c.id) return;
      var fs = c.files.filter(function (f) { return !q || norm(f.n + ' ' + c[L]).indexOf(q) > -1; });
      if (q && !fs.length) return;
      hay += fs.length;
      var s = el('section', 'intra-sec'), h = el('h2', '', c[L]);
      h.appendChild(el('i', '', fs.length + ' ' + T(fs.length === 1 ? 'archivo' : 'archivos')));
      s.appendChild(h);
      if (!fs.length) s.appendChild(el('p', 'intra-vacio', T('vacio')));
      else { var g = el('div', 'intra-grid'); fs.forEach(function (f) { g.appendChild(tarjeta(f)); }); s.appendChild(g); }
      out.appendChild(s);
    });
    if (q && !hay) out.appendChild(el('p', 'intra-vacio', T('nada')));
  }
  function vista(v) {
    lib.querySelectorAll('[data-vista]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.vista === v)); });
    lib.querySelectorAll('[data-panel]').forEach(function (p) { p.hidden = p.dataset.panel !== v; });
    if (v !== 'trafico') return;
    // informe de Analytics dentro de la intranet: su enlace viaja cifrado en el índice
    var u = data && data.trafico, p = lib.querySelector('[data-panel=trafico]');
    if (!u || !/^https:\/\/(lookerstudio|datastudio)\.google\.com\/embed\//.test(u) || p.querySelector('iframe')) return;
    var fr = el('iframe', 'intra-informe'); fr.src = u; fr.title = T('vTrafico'); fr.allowFullscreen = true;
    fr.setAttribute('sandbox', 'allow-storage-access-by-user-activation allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox');
    p.querySelector('.intra-kpis').hidden = true; p.querySelector('.intra-ga').hidden = true; p.insertBefore(fr, p.firstChild);
  }
  lib.querySelectorAll('[data-vista]').forEach(function (b) { b.addEventListener('click', function () { vista(b.dataset.vista); }); });
  function mostrar() { gate.hidden = true; lib.hidden = false; vista('material'); pintar(); window.scrollTo(0, 0); }
  form.addEventListener('submit', function (e) {
    e.preventDefault(); err.hidden = true;
    if (!input.value) { input.focus(); return; }
    btn.disabled = true; btn.textContent = T('entrando');
    var raw, m, pass = input.value.trim().normalize('NFC');
    estado().then(function () { return entrar(pass); }).then(meta).then(function (x) { m = x; return derive(pass, m); })
      .then(function (r) { raw = r; return usar(raw); })
      .then(function () {
        try { sessionStorage.setItem(SK, JSON.stringify({ s: m.s, k: b64e(raw) })); } catch (e) {}
        input.value = ''; mostrar();
      }).catch(function (x) {
        err.textContent = aviso(x); err.hidden = false; input.select();
      }).then(function () { btn.disabled = false; btn.textContent = T('entrar'); });
  });
  lib.querySelector('.intra-salir').addEventListener('click', function () {
    if (srv) fetch(A + '?salir', { method: 'POST', credentials: 'same-origin', keepalive: true }).catch(function () {});
    cerrar();
  });
  search.addEventListener('input', function () { if (data) pintar(); });
  document.addEventListener('nc:lang', function () { if (data) requestAnimationFrame(pintar); });
  var saved = null; try { saved = JSON.parse(sessionStorage.getItem(SK) || 'null'); } catch (e) {}
  if (saved) estado().then(function (sesion) { if (srv && !sesion) throw new Error('sesion'); return meta(); }).then(function (m) { if (m.s !== saved.s) throw new Error('vieja'); return usar(b64d(saved.k)); }).then(mostrar).catch(function () { try { sessionStorage.removeItem(SK); } catch (e) {} });
})();
