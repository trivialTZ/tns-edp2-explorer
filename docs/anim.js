/* TNS x EDP2 Explorer — the supernova as an animation of real DP2 nights (team access or the private build).
 *
 * build/dp2_anim.py puts one strip per sample event into shards of their own (followup.anim0 + column edp2_fu_anim, key K.ANIM_KEY):
 * {row: {im, b, t, n, w, o, h[, g]}}. im = squares of 120 px (0.2 arcsec, north up) side by side: the DP2 template of band b, one square per
 * night t [MJD], and with o = 1 our template without supernova light. All have the same grid, PSF width w and stretch. n = visits per night. g = gaps of the
 * DP2 template (a bright star that is missing there), [[arcsec east, arcsec north, radius], ...].
 * Phases come from the fit shown in this layer. The object page has the panel (template | animation | our template) with a small light
 * curve and a GIF download; the cards of the samples page play in their stamp while they are in view. X.anim.on() is the switch for all
 * of them; it starts off where the system asks for reduced motion. */
(function () {
  'use strict';
  var X = window.TNSXApp, S = X.S, U = X.U, K = X.K, esc = U.esc, V = U.V;
  var PX = 120, STEP = 450, LAST = 1100, STORE = 'tnsx-anim', imgs = {}, players = [], raf = 0, io = null, watched = new Map(), panel = null;
  var A = X.anim = {};

  // ------------------------------------------------------------------ switch
  A.on = function () {
    var v = U.lsGet(STORE);
    if (v === 'on' || v === 'off') return v === 'on';
    return !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  };
  A.toggleHtml = function () {
    return '<label class="toggle anim-sw" title="Play the animations of the supernovae on this site"><input type="checkbox" data-anim-switch' + (A.on() ? ' checked' : '') + '><span>Animations</span></label>';
  };
  document.addEventListener('change', function (e) {
    if (!e.target || !e.target.hasAttribute || !e.target.hasAttribute('data-anim-switch')) return;
    U.lsSet(STORE, e.target.checked ? 'on' : 'off');
    U.$all('[data-anim-switch]').forEach(function (b) { b.checked = A.on(); });
    if (panel) setPlay(A.on());
    if (A.on()) watched.forEach(function (w, el) { if (w.seen) start(el, w); });
    else { players.slice().forEach(function (p) { if (p.card) stop(p); }); }
  });

  // ------------------------------------------------------------------ data
  A.has = function (i) { return U.isNum(V(i, 'edp2_fu_anim')) && U.isNum((S.meta.followup || {}).anim0); };
  A.load = function (i) {
    var name = String(V(i, 'name'));
    if (!A.has(i)) return Promise.resolve(null);
    return imgs[name] || (imgs[name] = X.loadShard(S.meta.followup.anim0 + V(i, 'edp2_fu_anim')).then(function (d) {
      var o = ((d || {})[K.ANIM_KEY] || {})[name];
      if (!o) return null;
      return new Promise(function (res, rej) {
        var im = new Image();
        im.onload = function () { res({ b: o.b, t: o.t, n: o.n, w: o.w, o: o.o, g: o.g || [], h: o.h, im: im }); };
        im.onerror = function () { rej(new Error('animation image')); };
        im.src = o.im;
      });
    }).catch(function (e) { delete imgs[name]; throw e; }));
  };
  A.day = function (i, t) { return (t - V(i, 'edp2_salt_t0')) / (1 + V(i, 'edp2_salt_z')); };      // rest-frame days from peak of the shown fit
  function dayText(d) { return 'day ' + (Math.round(d) > 0 ? '+' : Math.round(d) < 0 ? '−' : '') + Math.abs(Math.round(d)); }
  function draw(ctx, im, k, s) { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(im, k * PX, 0, PX, PX, 0, 0, s, s); }
  // a dashed ring around each gap of the DP2 template (a = the animation, s = side of the square [px], its corner at x, y)
  function rings(ctx, a, x, y, s) {
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, s, s); ctx.clip(); ctx.strokeStyle = '#9fb4c0'; ctx.lineWidth = s / 240; ctx.setLineDash([s / 40, s / 60]);
    a.g.forEach(function (g) { ctx.beginPath(); ctx.arc(x + s / 2 - g[0] / 24 * s, y + s / 2 - g[1] / 24 * s, Math.max(1.5, g[2] + 0.4) / 24 * s, 0, 2 * Math.PI); ctx.stroke(); });
    ctx.restore();
  }
  // the gap in words: which star of the nights is missing in the template
  A.gapText = function (g) {
    if (!g || !g.length) return '';
    var w = g.map(function (q) {
      var r = Math.hypot(q[0], q[1]), k = Math.round(Math.atan2(q[0], q[1]) / (Math.PI / 4) + 8) % 8;
      return Math.round(r) + '″ ' + ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'][k];
    });
    return (g.length > 1 ? 'Bright stars ' : 'A bright star ') + w.join(' and ') + ' of the event ' + (g.length > 1 ? 'are' : 'is') + ' missing in the DP2 template (dashed ring), not new: ' +
      'DP2 left ' + (g.length > 1 ? 'their' : 'its') + ' pixels out of the template and filled them in.';
  };
  // the listed neighbour is a star: the bright source beside the crosshair is not the supernova
  A.starText = function (i, h) {                       // h: share of steady light at the event
    return h >= 0.7 && /next to the event is a star/.test(String(V(i, 'edp2_fu_hnote') || '')) ? 'The bright source beside the crosshair is a star and stays the same. The supernova is at the crosshair and much fainter, so it is hard to see here; ' +
      'the light curve comes from the difference images.' : '';
  };
  // flux [zero level removed] of band b at time t: the nightly point of that night, else the model
  function fluxAt(pts, model, t) {
    var best = null, d = 0.6;
    pts.forEach(function (p) { var e = Math.abs(p[0] - t); if (e < d && U.isNum(p[1])) { d = e; best = p[1]; } });
    return best != null ? best : model(t);
  }
  function modelAt(t0, dt, m) {
    return function (t) { var x = (t - t0) / dt, k = Math.floor(x); if (k < 0) return 0; if (k >= m.length - 1) return m[m.length - 1] || 0; return m[k] + (x - k) * (m[k + 1] - m[k]); };
  }

  // ------------------------------------------------------------------ player: one clock for all
  function tick(now) {
    raf = 0;
    players.forEach(function (p) {
      if (!p.next) p.next = now + STEP;
      if (now < p.next) return;
      p.k = (p.k + 1) % p.len;
      p.next = now + (p.k === p.len - 1 ? LAST : STEP);
      p.show(p.k);
    });
    if (players.length) raf = requestAnimationFrame(tick);
  }
  function play(p) { if (players.indexOf(p) < 0) { p.next = 0; players.push(p); } if (!raf) raf = requestAnimationFrame(tick); }
  function stop(p) { var j = players.indexOf(p); if (j >= 0) players.splice(j, 1); }

  // ------------------------------------------------------------------ cards of the samples page
  A.clear = function () { if (io) io.disconnect(); watched.clear(); players.slice().forEach(function (p) { if (p.card) stop(p); }); };
  // el: the image box of the card (the coadd stamp stays underneath), svg: its light curve, o: the gallery card data
  A.watch = function (el, i, lc, o) {
    if (!A.has(i) || !window.IntersectionObserver || watched.has(el)) return;
    if (!io) io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        var w = watched.get(e.target);
        if (!w) return;
        w.seen = e.isIntersecting;
        if (w.seen && A.on()) start(e.target, w); else if (w.p) stop(w.p);
      });
    }, { threshold: 0.35 });
    watched.set(el, { i: i, lc: lc, o: o, seen: false, p: null });
    io.observe(el);
  };
  function start(el, w) {
    if (w.p) { play(w.p); return; }
    A.load(w.i).then(function (a) {
      if (!a || !a.t.length || watched.get(el) !== w || w.p) return;
      var cv = document.createElement('canvas'), day = document.createElement('span'), now = w.lc && w.lc.querySelector('.now'), map = now && now.parentNode.getAttribute('data-map');
      cv.width = cv.height = 208; day.className = 'day';
      el.insertBefore(cv, el.querySelector('i')); el.appendChild(day);
      var ctx = cv.getContext('2d'), m = map ? map.split(',').map(Number) : null, o = w.o, md = o && o.m && o.m[a.b] ? modelAt(o.t0, o.dt, o.m[a.b]) : function () { return 0; };
      var pts = ((o && o.p && o.p[a.b]) || []).map(function (p) { return [p[0] + o.t0, p[1]]; });
      w.p = { card: true, k: -1, len: a.t.length, show: function (k) {
        draw(ctx, a.im, k + 1, 208);
        day.textContent = dayText(A.day(w.i, a.t[k]));
        if (m) {
          var f = Math.max(m[4], Math.min(m[5], fluxAt(pts, md, a.t[k])));
          now.setAttribute('cx', ((a.t[k] - o.t0 - m[0]) / (m[1] - m[0]) * 300).toFixed(1)); now.setAttribute('cy', (m[2] + m[3] - (f - m[4]) / (m[5] - m[4]) * m[3]).toFixed(1));
          now.setAttribute('fill', U.famColor(a.b)); now.removeAttribute('display');
        }
      } };
      w.p.k = 0; w.p.show(0);
      if (w.seen && A.on()) play(w.p);
    }).catch(function (e) { console.warn(e.message); });
  }

  // ------------------------------------------------------------------ panel of the object page
  A.panelHtml = function (i) { return A.has(i) ? '<div id="anim-slot"><div class="sk" style="height:300px"></div></div>' : ''; };
  A.leave = function () { if (panel) { stop(panel.p); panel = null; } };
  function fig(cap, id, day) {
    return '<figure class="anim-fig"><div class="anim-box"><canvas width="480" height="480" id="' + id + '"></canvas>' + X.RETICLE + (day ? '<span class="day" id="anim-day"></span>' : '') + '</div><figcaption>' + cap + '</figcaption></figure>';
  }
  // why there is no third image; pre = nights before the supernova in this band (the zero-level table)
  A.whyNone = function (i, b, pre) {
    var t = String(V(i, 'edp2_fu_tmpl') || '');
    if (t.indexOf(b) >= 0) return 'Our template without supernova light is shown below.';
    if (t) return 'Our template without supernova light is verified in ' + t.split('').join(', ') + ' only; see below.';
    return pre < 2 ? 'No template of our own: DP2 has ' + (pre ? 'one night' : 'no night') + ' before the supernova in this band.' : 'No template of our own is shown for this event.';
  };
  // pts: [[mjd, flux without the zero level, used]], salt: the model of the shown fit (docs/object.js)
  A.fill = function (i, pts, salt) {
    var slot = document.getElementById('anim-slot');
    if (!slot) return;
    A.load(i).then(function (a) {
      if (document.getElementById('anim-slot') !== slot) return;
      if (!a) { slot.innerHTML = ''; return; }
      var b = a.b, bl = salt && salt.bl && U.isNum(salt.bl[b]) ? salt.bl[b] : 0, m = salt && salt.m && salt.m[b] ? salt.m[b].map(function (v) { return v - bl; }) : [0, 0];
      var L = { i: i, a: a, pts: pts.filter(function (p) { return p.b === b; }).map(function (p) { return [p.t, p.f - bl, !p.u]; }), t0: salt ? salt.t0 : 0, dt: salt ? salt.dt : 1, m: m };
      L.md = modelAt(L.t0, L.dt, m);
      var n = a.t.length, why = a.o ? '' : A.whyNone(i, b, ((salt || {}).pre || {})[b] || 0);
      slot.innerHTML = '<div class="anim-row">' + fig('<b>DP2 template</b> · ' + b + ' band. The image that was subtracted from every visit.', 'anim-c0') +
        (n ? fig('<b>The supernova</b> · ' + n + ' DP2 nights, ' + b + ' band', 'anim-c1', true) : '') +
        (a.o ? fig('<b>Our template</b> · from DP2 visits before the supernova', 'anim-c2') : '') + '</div>' +
        (n ? '<svg class="anim-lc" id="anim-lc" role="img" aria-label="Light curve in the ' + b + ' band; the ring marks the night shown"></svg><div class="anim-ctl"><button type="button" class="btn btn-sm" id="anim-play"></button>' +
          '<input type="range" id="anim-pos" min="0" max="' + (n - 1) + '" step="1" value="0" aria-label="Night"><span class="anim-read tabular" id="anim-read"></span>' + A.toggleHtml() +
          '<button type="button" class="btn btn-sm" id="anim-gif" title="Animation with the template and the light curve, for talks">' + U.icon('download', 1.9) + 'GIF</button></div>' :
          '<p class="host-note">No animation: fewer than four good nights in ' + b + '.</p>') +
        [A.starText(i, a.h), A.gapText(a.g), why].filter(Boolean).map(function (s) { return '<p class="host-note">' + esc(s) + '</p>'; }).join('') +
        '<p class="host-note muted">24″ · north up, east left · one stretch and one PSF width (' + U.fx(a.w, 1) + '″) for all images' + (n ? ' · only real nights, no frame in between is made up · days are rest-frame days from the peak of the fit on this page' : '') + '</p>';
      var put = function (id, k) { var c = document.getElementById(id); if (c) draw(c.getContext('2d'), a.im, k, 480); };
      put('anim-c0', 0); rings(document.getElementById('anim-c0').getContext('2d'), a, 0, 0, 480); put('anim-c2', n + 1);
      if (!n) return;
      var svg = document.getElementById('anim-lc'), g = lcGeom(L, 760, 130), ctx = document.getElementById('anim-c1').getContext('2d'), pos = document.getElementById('anim-pos');
      svg.setAttribute('viewBox', '0 0 760 130'); svg.innerHTML = lcMarkup(L, g);
      var p = { k: 0, len: n, show: function (k) {
        draw(ctx, a.im, k + 1, 480); pos.value = k;
        var t = a.t[k], c = svg.querySelector('.now');
        document.getElementById('anim-day').textContent = dayText(A.day(i, t));
        document.getElementById('anim-read').textContent = dayText(A.day(i, t)) + ' from peak · MJD ' + U.fx(t, 2) + ' · ' + U.plural(a.n[k], 'visit');
        c.setAttribute('cx', g.x(t).toFixed(1)); c.setAttribute('cy', g.y(fluxAt(L.pts, L.md, t)).toFixed(1));
      } };
      A.leave(); panel = { p: p, L: L };
      p.show(0); setPlay(A.on());
      document.getElementById('anim-play').onclick = function () { setPlay(players.indexOf(p) < 0); };
      pos.oninput = function () { setPlay(false); p.k = +pos.value; p.show(p.k); };
      document.getElementById('anim-gif').onclick = function () { download(this); };
    }).catch(function (e) { console.warn(e.message); slot.innerHTML = '<p class="host-note muted">The animation could not be loaded.</p>'; });
  };
  function setPlay(on) {
    if (on) play(panel.p); else stop(panel.p);
    var b = document.getElementById('anim-play');
    if (b) { b.textContent = on ? 'Pause' : 'Play'; b.setAttribute('aria-pressed', String(on)); }
  }
  function lcGeom(L, W, H) {
    var t = L.a.t, a = Math.min(t[0], L.t0) - 4, b = Math.max(t[t.length - 1], L.t0 + L.dt * (L.m.length - 1) * 0.8) + 4, top = Math.max.apply(null, L.m.concat([1])), hi = 1.15 * top, lo = -0.15 * top;
    L.pts.forEach(function (p) { if (p[2] && p[0] > a && p[0] < b && p[1] < 1.6 * top) hi = Math.max(hi, 1.05 * p[1]); });
    return { a: a, b: b, W: W, H: H, x: function (v) { return 10 + (v - a) / (b - a) * (W - 20); }, y: function (f) { return 6 + (H - 26) * (1 - (Math.max(lo, Math.min(hi, f)) - lo) / (hi - lo)); } };
  }
  function ticks(L, g) {
    var out = [], z = 1 + V(L.i, 'edp2_salt_z'), t0 = V(L.i, 'edp2_salt_t0');
    for (var d = -100; d <= 120; d += 20) { var t = t0 + d * z; if (t > g.a + 2 && t < g.b - 2) out.push([g.x(t), d === 0 ? 'peak' : (d > 0 ? '+' : '−') + Math.abs(d)]); }
    return out;
  }
  function curve(L, g) { return L.m.map(function (f, k) { return [L.t0 + k * L.dt, f]; }).filter(function (p) { return p[0] >= g.a && p[0] <= g.b; }).map(function (p) { return [g.x(p[0]), g.y(p[1])]; }); }
  function lcMarkup(L, g) {
    var c = U.famColor(L.a.b), f1 = function (v) { return v.toFixed(1); };
    return '<line class="zero" x1="0" x2="' + g.W + '" y1="' + f1(g.y(0)) + '" y2="' + f1(g.y(0)) + '"/>' +
      ticks(L, g).map(function (t) { return '<text x="' + f1(t[0]) + '" y="' + (g.H - 4) + '" text-anchor="middle">' + t[1] + '</text>'; }).join('') +
      '<path d="M' + curve(L, g).map(function (p) { return f1(p[0]) + ' ' + f1(p[1]); }).join('L') + '" fill="none" stroke="' + c + '" stroke-width="1.6"/>' +
      L.pts.filter(function (p) { return p[0] > g.a && p[0] < g.b; }).map(function (p) { return '<circle cx="' + f1(g.x(p[0])) + '" cy="' + f1(g.y(p[1])) + '" r="2.4" fill="' + c + '"' + (p[2] ? '' : ' opacity="0.3"') + '/>'; }).join('') +
      '<circle class="now" r="6.5" fill="' + c + '"/>';
  }

  // ------------------------------------------------------------------ GIF: template | animation [| our template], light curve, source line
  A.gifFrames = function (L, canvas) {                  // canvas: () -> a new canvas; one RGBA array per night
    var a = L.a, P = 240, np = 2 + (a.o ? 1 : 0), W = np * P + (np + 1) * 8, LH = 104, H = P + 16 + LH + 20, g = lcGeom(L, W - 16, LH), col = K.FAM_COLORS.light[a.b] || '#444', out = [], i = L.i;
    for (var k = 0; k < a.t.length; k++) {
      var cv = canvas(); cv.width = W; cv.height = H;
      var c = cv.getContext('2d', { willReadFrequently: true });
      c.fillStyle = '#fff'; c.fillRect(0, 0, W, H); c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
      [[0, 'DP2 template, ' + a.b], [k + 1, dayText(A.day(i, a.t[k]))]].concat(a.o ? [[a.t.length + 1, 'Our template, ' + a.b]] : []).forEach(function (q, j) {
        var x = 8 + j * (P + 8), z = x + P / 2, y = 8 + P / 2;
        c.drawImage(a.im, q[0] * PX, 0, PX, PX, x, 8, P, P);
        if (!j) rings(c, a, x, 8, P);
        c.strokeStyle = '#ff46a0'; c.lineWidth = 2; c.beginPath();
        [[-26, 0, -11, 0], [11, 0, 26, 0], [0, -26, 0, -11], [0, 11, 0, 26]].forEach(function (s) { c.moveTo(z + s[0], y + s[1]); c.lineTo(z + s[2], y + s[3]); }); c.stroke();
        c.font = '600 14px Inter, Helvetica, Arial, sans-serif'; c.fillStyle = '#000'; c.fillRect(x, 8 + P - 24, c.measureText(q[1]).width + 12, 24); c.fillStyle = '#fff'; c.fillText(q[1], x + 6, 8 + P - 7);
      });
      c.save(); c.translate(8, P + 14);
      c.strokeStyle = '#c4c9ce'; c.lineWidth = 1; c.beginPath(); c.moveTo(0, g.y(0)); c.lineTo(W - 16, g.y(0)); c.stroke();
      c.fillStyle = '#5b676e'; c.font = '11px Inter, Helvetica, Arial, sans-serif'; c.textAlign = 'center'; ticks(L, g).forEach(function (t) { c.fillText(t[1], t[0], LH - 4); });
      c.strokeStyle = col; c.lineWidth = 2; c.beginPath(); curve(L, g).forEach(function (p, j) { if (j) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); }); c.stroke();
      var dot = function (x, y, r) { c.beginPath(); c.arc(x, y, r, 0, 2 * Math.PI); };
      L.pts.forEach(function (p) { if (p[2] && p[0] > g.a && p[0] < g.b) { c.fillStyle = col; dot(g.x(p[0]), g.y(p[1]), 2.2); c.fill(); } });
      c.fillStyle = col; c.strokeStyle = '#111'; dot(g.x(a.t[k]), g.y(fluxAt(L.pts, L.md, a.t[k])), 6); c.fill(); c.stroke();
      c.restore(); c.textAlign = 'left'; c.fillStyle = '#5b676e'; c.font = '11px Inter, Helvetica, Arial, sans-serif'; c.fillText(U.fullName(i) + ' · Rubin DP2 data, for data-rights holders', 8, H - 7);
      out.push(c.getImageData(0, 0, W, H).data);
    }
    return { frames: out, w: W, h: H };
  };
  function download(btn) {
    if (!panel) return;
    var L = panel.L, h = btn.innerHTML;
    btn.disabled = true; btn.textContent = 'Making the GIF…';
    setTimeout(function () {
      try {
        var r = A.gifFrames(L, function () { return document.createElement('canvas'); }), n = r.frames.length;
        var u = URL.createObjectURL(new Blob([X.gif(r.frames, r.frames.map(function (f, k) { return k === n - 1 ? LAST : STEP; }), r.w, r.h)], { type: 'image/gif' })), a = document.createElement('a');
        a.href = u; a.download = String(V(L.i, 'name')) + '_' + L.a.b + '_dp2.gif'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 5000);
      } catch (e) { console.warn('gif: ' + e.message); }
      btn.disabled = false; btn.innerHTML = h;
    }, 30);
  }
  A.lc = { geom: lcGeom, markup: lcMarkup, modelAt: modelAt, fluxAt: fluxAt };       // for build/test_followup_ui.js
})();
