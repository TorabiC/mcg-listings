/*! MCG Scroll v1 — scroll-experience effects for Mason Capital Group
 *  Based on the scroll-experience skill (davila7/claude-code-templates, Apache-2.0):
 *  enhance scroll, never hijack it; animate key moments; mobile-light; reduced-motion safe.
 *
 *  Usage (normal Webflow page):
 *    <link rel="stylesheet" href=".../mcg-scroll.css"><script src=".../mcg-scroll.js" defer></script>
 *    <h2 data-sx="split">Headline</h2>  <img data-sx="wipe zoom">  <div data-sx="tilt hover-tilt">
 *  Auto-starts on window scroll. Inside a fixed-height iframe, call
 *    MCGScroll.create({source:'message'}) and have the parent post
 *    {type:'nwkScroll', top:<iframe rect top>, vh:innerHeight, vw:innerWidth}.
 *
 *  One-shot effects : reveal|up|left|right|scale|blur|tilt|split|draw|wipe|curtain|count
 *  Scrubbed effects : zoom|parallax|highlight|drift|skew      (data-sx-speed="0.3")
 *  Pointer effects  : hover-tilt|spotlight
 *  Group stagger    : data-sx-stagger on a parent staggers its [data-sx] children
 */
(function (w, d) {
  'use strict';
  var RM = w.matchMedia && w.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var FINE = w.matchMedia && w.matchMedia('(hover: hover) and (pointer: fine)').matches;

  function absTop(el) { var y = 0; while (el) { y += el.offsetTop; el = el.offsetParent; } return y; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function has(el, fx) { return (' ' + (el.getAttribute('data-sx') || '') + ' ').indexOf(' ' + fx + ' ') > -1; }

  function splitWords(el) {
    if (el.__sxSplit) return; el.__sxSplit = 1;
    var i = 0;
    (function walk(node) {
      [].slice.call(node.childNodes).forEach(function (n) {
        if (n.nodeType === 3) {
          var parts = n.textContent.split(/(\s+)/), frag = d.createDocumentFragment();
          parts.forEach(function (p) {
            if (!p) return;
            if (/^\s+$/.test(p)) { frag.appendChild(d.createTextNode(p)); return; }
            var o = d.createElement('span'); o.className = 'sx-w';
            var s = d.createElement('span'); s.textContent = p; s.style.setProperty('--i', i++);
            o.appendChild(s); frag.appendChild(o);
          });
          n.parentNode.replaceChild(frag, n);
        } else if (n.nodeType === 1 && n.tagName !== 'BR') walk(n);
      });
    })(el);
  }
  function wrapHighlight(el) {
    if (el.__sxHl) return el.__sxHl;
    var words = [];
    (function walk(node) {
      [].slice.call(node.childNodes).forEach(function (n) {
        if (n.nodeType === 3) {
          var frag = d.createDocumentFragment();
          n.textContent.split(/(\s+)/).forEach(function (p) {
            if (!p) return;
            if (/^\s+$/.test(p)) { frag.appendChild(d.createTextNode(p)); return; }
            var s = d.createElement('span'); s.className = 'sx-hl'; s.textContent = p; s.style.opacity = '.18';
            words.push(s); frag.appendChild(s);
          });
          n.parentNode.replaceChild(frag, n);
        } else if (n.nodeType === 1) walk(n);
      });
    })(el);
    el.__sxHl = words; return words;
  }

  function prepCount(el) {
    var t = el.textContent.trim(), m = t.match(/^([^\d]*)(\d[\d,]*(?:\.\d+)?)(.*)$/);
    if (!m || /\d/.test(m[3]) || t.length > 20) return null;
    var raw = m[2], val = parseFloat(raw.replace(/,/g, ''));
    if (!isFinite(val) || val === 0) return null;
    return { pre: m[1], suf: m[3], val: val, dec: (raw.split('.')[1] || '').length, comma: raw.indexOf(',') > -1 };
  }
  function fmt(c, v) {
    var s = v.toFixed(c.dec);
    if (c.comma) { var p = s.split('.'); p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ','); s = p.join('.'); }
    return c.pre + s + c.suf;
  }

  function create(opts) {
    opts = opts || {};
    var root = opts.root || d.body;
    var source = opts.source || 'window';
    var trigger = opts.trigger == null ? 0.12 : opts.trigger;   /* fraction of vh above the bottom edge */
    var view = { top: 0, vh: w.innerHeight || 900, vw: w.innerWidth || 1200 };
    var once = [], scrub = [], counts = [], sections = [], active = null, lastTop = 0, vel = 0, raf = 0, started = false;

    function collect() {
      once = []; scrub = []; counts = [];
      /* group stagger */
      root.querySelectorAll('[data-sx-stagger]').forEach(function (g) {
        var step = parseInt(g.getAttribute('data-sx-stagger'), 10) || 90, k = 0;
        [].forEach.call(g.children, function (c) { if (c.hasAttribute('data-sx')) c.style.setProperty('--sx-d', Math.min(k++, 7) * step + 'ms'); });
      });
      root.querySelectorAll('[data-sx]').forEach(function (el) {
        var o = { el: el, y: 0, h: 0, done: false, speed: parseFloat(el.getAttribute('data-sx-speed') || '0') };
        if (has(el, 'split')) splitWords(el);
        if (has(el, 'count')) { o.c = prepCount(el); if (o.c) counts.push(o); }
        if (has(el, 'highlight')) o.words = wrapHighlight(el);
        if (/(^|\s)(zoom|parallax|highlight|drift|skew)(\s|$)/.test(el.getAttribute('data-sx'))) scrub.push(o);
        if (/(^|\s)(reveal|up|left|right|scale|blur|tilt|split|draw|wipe|curtain)(\s|$)/.test(el.getAttribute('data-sx'))) once.push(o);
        if (has(el, 'hover-tilt') && FINE && !RM) bindTilt(el);
        if (has(el, 'spotlight') && FINE && !RM) bindSpot(el);
        if (has(el, 'zoom')) { var p = el.parentElement; if (p && getComputedStyle(p).overflow === 'visible') p.style.overflow = 'hidden'; }
      });
      if (opts.sections) root.querySelectorAll(opts.sections).forEach(function (s) { sections.push({ el: s, y: 0, h: 0 }); });
      measure();
      if (RM) once.forEach(function (o) { o.el.classList.add('sx-in', 'sx-done'); o.done = true; });
    }
    function measure() {
      [once, scrub, counts, sections].forEach(function (list) { list.forEach(function (o) { o.y = absTop(o.el); o.h = o.el.offsetHeight; }); });
    }

    function runCount(o) {
      o.cDone = true; if (RM) return;
      var c = o.c, t0 = performance.now(), dur = 1500;
      (function step(now) {
        var p = clamp((now - t0) / dur, 0, 1), e = 1 - Math.pow(1 - p, 4);
        o.el.textContent = fmt(c, c.val * e);
        if (p < 1) requestAnimationFrame(step); else o.el.textContent = fmt(c, c.val);
      })(t0);
    }

    function tick() {
      raf = 0;
      var vt = view.top, vh = view.vh, vb = vt + vh, line = vb - vh * trigger, mobile = view.vw < 768;
      vel = vel * 0.8 + (vt - lastTop) * 0.2; lastTop = vt;
      for (var i = 0; i < once.length; i++) { var o = once[i]; if (!o.done && o.y < line) { reveal(o.el); o.done = true; } }
      for (i = 0; i < counts.length; i++) { o = counts[i]; if (!o.cDone && o.y < vb - vh * 0.15 && o.y + o.h > vt) runCount(o); }
      if (!RM) for (i = 0; i < scrub.length; i++) {
        o = scrub[i];
        if (o.y > vb + 200 || o.y + o.h < vt - 200) continue;          /* off-screen: skip work */
        var p = clamp((vb - o.y) / (vh + o.h), 0, 1);                    /* 0 entering → 1 leaving */
        var el = o.el, tf = '';
        if (has(el, 'parallax') && !mobile) tf += 'translate3d(0,' + ((p - 0.5) * (o.speed || 0.25) * -vh).toFixed(1) + 'px,0) ';
        if (has(el, 'drift')) tf += 'translate3d(' + ((p - 0.5) * (o.speed || 0.3) * -view.vw).toFixed(1) + 'px,0,0) ';
        if (has(el, 'zoom')) tf += 'scale(' + (1 + (1 - p) * (o.speed || 0.18)).toFixed(4) + ') ';
        if (has(el, 'skew') && !mobile) tf += 'skewY(' + clamp(vel * 0.05, -2.5, 2.5).toFixed(2) + 'deg) ';
        if (tf) el.style.transform = tf;
        if (o.words) {
          var q = clamp((vb - vh * 0.25 - o.y) / (o.h + vh * 0.35), 0, 1), n = Math.round(q * o.words.length);
          for (var k = 0; k < o.words.length; k++) o.words[k].style.opacity = k < n ? '1' : '.18';
        }
      }
      if (sections.length && opts.onActive) {
        var probe = vt + vh * 0.35, cur = null;
        for (i = 0; i < sections.length; i++) if (sections[i].y <= probe) cur = sections[i];
        if (cur !== active) { active = cur; opts.onActive(cur && cur.el); }
      }
      if (opts.onTick) opts.onTick(vt, vh);
    }
    function reveal(el) {
      el.classList.add('sx-in');
      if (has(el, 'hover-tilt')) setTimeout(function () { el.classList.add('sx-done'); }, 1900);
    }
    function queue() { if (!raf) raf = requestAnimationFrame(tick); }

    function bindTilt(el) {
      el.addEventListener('mousemove', function (e) {
        if (!el.classList.contains('sx-done') && el.hasAttribute('data-sx') && /(^|\s)(tilt|up|reveal|scale)(\s|$)/.test(el.getAttribute('data-sx'))) return;
        var r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
        el.style.transform = 'perspective(900px) rotateY(' + (x * 8).toFixed(2) + 'deg) rotateX(' + (-y * 8).toFixed(2) + 'deg) translateZ(6px)';
      });
      el.addEventListener('mouseleave', function () { el.style.transform = ''; });
    }
    function bindSpot(el) {
      el.addEventListener('mousemove', function (e) {
        var r = el.getBoundingClientRect();
        el.style.setProperty('--sx-mx', (e.clientX - r.left) + 'px'); el.style.setProperty('--sx-my', (e.clientY - r.top) + 'px'); el.style.setProperty('--sx-so', '1');
      });
      el.addEventListener('mouseleave', function () { el.style.setProperty('--sx-so', '0'); });
    }

    function start() {
      if (started) return api; started = true;
      collect();
      if (source === 'window') {
        var own = function () { view.top = w.scrollY; view.vh = w.innerHeight; view.vw = w.innerWidth; queue(); };
        w.addEventListener('scroll', own, { passive: true }); w.addEventListener('resize', function () { measure(); own(); }); own();
      } else {
        var got = false;
        w.addEventListener('message', function (e) {
          var m = e.data || {};
          if (m.type === 'nwkScroll') { got = true; view.top = -m.top; view.vh = m.vh || view.vh; view.vw = m.vw || view.vw; queue(); }
        });
        setTimeout(function () { if (!got) once.forEach(function (o) { if (!o.done) { reveal(o.el); o.done = true; } }); }, opts.fallbackMs || 2500);
      }
      w.addEventListener('load', measure); setTimeout(measure, 700); setTimeout(measure, 2500);
      if (w.ResizeObserver) new ResizeObserver(function () { measure(); queue(); }).observe(root);
      queue();
      return api;
    }
    var api = { start: start, refresh: function () { measure(); queue(); }, absTop: absTop, view: view };
    return api;
  }

  w.MCGScroll = { create: create, version: '1.0.0' };
  /* auto-start on ordinary pages that opt in with <body data-sx-auto> or any [data-sx] when not framed */
  d.addEventListener('DOMContentLoaded', function () {
    if (d.body && d.body.hasAttribute('data-sx-auto')) create({ source: 'window' }).start();
  });
})(window, document);
