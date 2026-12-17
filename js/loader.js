/* Asset download with byte progress. Plain script so it starts before three.js arrives from the CDN.
   The story itself is real-time 3D (story.js), played by the module below once everything is built. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const JC = window.JC = { ready: false, started: false };

  // the host serves .json but not .glb, so each GLB travels base64-wrapped as {"b64": "..."} (work/game/glb2json.py)
  // SIZES are only estimates for the bar until content-length arrives. OPTIONAL files may be missing (resolve to null).
  const SIZES = { 'kitchen-glb.json': 7220467, 'cat-glb.json': 1067607, 'mouse-glb.json': 524247, 'realcat-glb.json': 1401547, 'colliders.json': 7659 };
  const OPTIONAL = { 'realcat-glb.json': 1 };
  function unwrapGlb(u8) {
    const s = JSON.parse(new TextDecoder().decode(u8)).b64;
    const bin = atob(s), out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out.buffer;
  }
  const NAMES = Object.keys(SIZES);
  const got = {}, tot = {};
  const lb = $('lb');
  let lastW = '';
  function setBar() {
    let g = 0, t = 0;
    for (const k of NAMES) { g += got[k] || 0; t += tot[k] !== undefined ? tot[k] : SIZES[k]; }
    const w = (Math.min(1, g / Math.max(t, 1)) * 100).toFixed(1) + '%';
    if (w !== lastW) { lastW = w; lb.style.width = w; }
  }
  async function fetchBuf(name) {
    // colliders.json has no hash in its URL: version it so a recalculated collider set is never served stale from cache
    const res = await fetch(name === 'colliders.json' ? name + '?v=2' : name);
    if (!res.ok) {
      if (OPTIONAL[name]) { got[name] = tot[name] = 0; setBar(); return null; }
      throw new Error(name + ' ' + res.status);
    }
    const len = +res.headers.get('content-length') || 0;
    if (len) tot[name] = len;
    const glb = name.endsWith('-glb.json');
    if (!res.body || !res.body.getReader) {
      const b = await res.arrayBuffer(); got[name] = tot[name] = b.byteLength; setBar();
      return glb ? unwrapGlb(new Uint8Array(b)) : b;
    }
    const rd = res.body.getReader(), parts = [];
    let n = 0;
    for (;;) {
      const r = await rd.read();
      if (r.done) break;
      parts.push(r.value); n += r.value.length; got[name] = n;
      if (n > (tot[name] || 0)) tot[name] = n;
      setBar();
    }
    const out = new Uint8Array(n);
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    got[name] = tot[name] = n; setBar();
    return glb ? unwrapGlb(out) : out.buffer;
  }
  // resolves to an object keyed by file name (null for a missing optional file)
  JC.assets = Promise.all(NAMES.map(n => fetchBuf(n).catch(e => { if (OPTIONAL[n]) return null; throw e; })))
    .then(list => { const o = {}; NAMES.forEach((n, i) => { o[n] = list[i]; }); return o; });
  JC.assets.catch(e => console.error(e));

  // hide the loading bar (called by the story when its first shot is on screen, or by the game when it starts)
  JC.hideLoad = function () {
    const ld = $('load');
    if (!ld || ld.classList.contains('out')) return;
    ld.classList.add('out');
    setTimeout(() => ld.remove(), 700);
  };
  JC.reveal = function () { JC.started = true; JC.hideLoad(); };
  addEventListener('contextmenu', e => e.preventDefault());
})();
