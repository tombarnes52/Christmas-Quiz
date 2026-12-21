/* Twenty buzzer sounds, one per team. All made in the browser, so there are no sound files to load. */
(function () {
  "use strict";
  const S = window.Shared || (window.Shared = {});

  /* ---------- Building blocks. k = { c: audio context, out: where to play, t: start time } ---------- */
  function env(k, at, dur, vol, attack, release) {
    const g = k.c.createGain(), s = k.t + at;
    attack = attack == null ? 0.008 : attack; release = release == null ? dur * 0.6 : release;
    g.gain.setValueAtTime(0.0001, s);
    g.gain.exponentialRampToValueAtTime(vol, s + attack);
    g.gain.setValueAtTime(vol, Math.max(s + attack, s + dur - release));
    g.gain.exponentialRampToValueAtTime(0.0001, s + dur);
    return g;
  }
  // pts: a single pitch, or [[time, pitch], ...] for a slide.
  function osc(k, type, pts, at, dur, vol, o) {
    o = o || {};
    const n = k.c.createOscillator(), s = k.t + at, g = env(k, at, dur, vol, o.a, o.r);
    n.type = type;
    if (typeof pts === "number") n.frequency.setValueAtTime(pts, s);
    else pts.forEach((p, i) => (i ? n.frequency.exponentialRampToValueAtTime(p[1], s + p[0]) : n.frequency.setValueAtTime(p[1], s)));
    if (o.vib) { const v = k.c.createOscillator(), vg = k.c.createGain(); v.frequency.value = o.vib[0]; vg.gain.value = o.vib[1]; v.connect(vg); vg.connect(n.frequency); v.start(s); v.stop(s + dur); }
    let last = n;
    (o.f || []).forEach((f) => { const q = filt(k, f, s); last.connect(q); last = q; });
    last.connect(g); g.connect(o.to || k.out);
    n.start(s); n.stop(s + dur + 0.02);
    return n;
  }
  // f: { t: type, f: frequency or slide points, q }
  function filt(k, f, s) {
    const b = k.c.createBiquadFilter(); b.type = f.t; b.Q.value = f.q || 0.7;
    if (typeof f.f === "number") b.frequency.setValueAtTime(f.f, s);
    else f.f.forEach((p, i) => (i ? b.frequency.exponentialRampToValueAtTime(p[1], s + p[0]) : b.frequency.setValueAtTime(p[1], s)));
    return b;
  }
  function noise(k, at, dur, vol, o) {
    o = o || {};
    const len = Math.max(1, Math.floor(k.c.sampleRate * (dur + 0.05))), buf = k.c.createBuffer(1, len, k.c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const n = k.c.createBufferSource(); n.buffer = buf;
    const g = env(k, at, dur, vol, o.a, o.r); let last = n;
    (o.f || []).forEach((f) => { const q = filt(k, f, k.t + at); last.connect(q); last = q; });
    last.connect(g); g.connect(o.to || k.out); n.start(k.t + at); n.stop(k.t + at + dur + 0.02);
  }
  // Rapid on-off flutter, for anything flappy.
  function flutter(k, pts, dur, depth) {
    const g = k.c.createGain(), l = k.c.createOscillator(), lg = k.c.createGain();
    g.gain.value = 1 - depth / 2; lg.gain.value = depth / 2; l.type = "sawtooth";
    pts.forEach((p, i) => (i ? l.frequency.linearRampToValueAtTime(p[1], k.t + p[0]) : l.frequency.setValueAtTime(p[1], k.t)));
    l.connect(lg); lg.connect(g.gain); g.connect(k.out); l.start(k.t); l.stop(k.t + dur); return g;
  }
  const bell = (k, f, at, dur, vol) => [[0.5, 0.35], [1, 0.7], [1.19, 0.4], [1.5, 0.3], [2, 0.5], [2.74, 0.22], [3.76, 0.12]].forEach(([m, v], i) => osc(k, "sine", f * m, at, dur / (1 + i * 0.22), vol * v, { a: 0.003, r: dur / (1 + i * 0.22) - 0.004 }));

  /* g evens out the loudness between sounds. */
  S.BUZZERS = [
    { name: "Classic buzzer", e: "🚨", g: 1.86, make(k) {
      [110, 111.5, 220].forEach((f) => osc(k, "sawtooth", f, 0, 0.75, 0.22, { r: 0.05, f: [{ t: "lowpass", f: 2200 }] })); osc(k, "square", 55, 0, 0.75, 0.2, { r: 0.05 }); } },
    { name: "Sleigh bells", e: "🛷", g: 2.09, make(k) {
      for (let i = 0; i < 7; i++) { const at = i * 0.15; noise(k, at, 0.12, 0.3, { a: 0.002, r: 0.115, f: [{ t: "bandpass", f: 5200, q: 1.1 }] });
        [2350, 3140, 3950, 4990].forEach((f) => osc(k, "sine", f * (1 + (i % 2) * 0.012), at, 0.17, 0.13, { a: 0.002, r: 0.165 })); } } },
    { name: "Whoopee cushion", e: "💨", g: 3.15, make(k) {
      const g = flutter(k, [[0, 34], [0.35, 26], [0.9, 15], [1.15, 30]], 1.2, 0.95);
      osc(k, "sawtooth", [[0, 118], [0.12, 92], [0.5, 104], [0.85, 70], [1.0, 96], [1.15, 150]], 0, 1.15, 0.6, { a: 0.02, r: 0.12, to: g, f: [{ t: "lowpass", f: 900, q: 2 }] });
      osc(k, "square", [[0, 59], [0.5, 52], [0.85, 36], [1.15, 74]], 0, 1.15, 0.25, { a: 0.02, r: 0.12, to: g, f: [{ t: "bandpass", f: 420, q: 1.5 }] }); } },
    { name: "Toilet flush", e: "🚽", g: 1.47, make(k) {
      osc(k, "sine", [[0, 900], [0.05, 260]], 0, 0.07, 0.4); 
      noise(k, 0.08, 1.7, 0.6, { a: 0.18, r: 0.9, f: [{ t: "bandpass", f: [[0, 700], [0.5, 1500], [1.6, 260]], q: 0.8 }] });
      noise(k, 0.08, 1.7, 0.35, { a: 0.25, r: 0.8, f: [{ t: "lowpass", f: 380 }] });
      [1.15, 1.32, 1.46, 1.58].forEach((at, i) => osc(k, "sine", [[0, 210 - i * 20], [0.1, 420 - i * 30]], at, 0.11, 0.45)); } },
    { name: "Duck", e: "🦆", g: 1.62, make(k) {
      [0, 0.27, 0.5].forEach((at, i) => osc(k, "sawtooth", [[0, 330 - i * 14], [0.04, 395 - i * 14], [0.19, 215]], at, 0.2, 0.9, { a: 0.012, r: 0.08, vib: [95, 60], f: [{ t: "bandpass", f: [[0, 1050], [0.18, 780]], q: 3.2 }] })); } },
    { name: "Air horn", e: "📣", g: 1.16, make(k) {
      [[0, 0.16], [0.2, 0.16], [0.4, 0.8]].forEach(([at, d]) => [466, 470, 587, 699].forEach((f) => osc(k, "sawtooth", [[0, f * 0.94], [0.03, f]], at, d, 0.16, { r: 0.05, f: [{ t: "lowpass", f: 5200 }] }))); } },
    { name: "Boing", e: "🦘", g: 1.39, make(k) {
      osc(k, "triangle", [[0, 130], [0.09, 330], [1.2, 185]], 0, 1.25, 0.75, { a: 0.004, r: 1.1, vib: [15, 62] });
      osc(k, "sine", [[0, 260], [0.09, 660], [1.2, 370]], 0, 0.9, 0.25, { a: 0.004, r: 0.8, vib: [15, 120] }); } },
    { name: "Ambulance", e: "🚑", g: 0.84, make(k) {
      [0, 1, 2, 3].forEach((i) => { const f = i % 2 ? 660 : 880; osc(k, "square", f, i * 0.34, 0.35, 0.2, { a: 0.01, r: 0.03, f: [{ t: "lowpass", f: 2600 }] }); osc(k, "sawtooth", f * 1.004, i * 0.34, 0.35, 0.14, { a: 0.01, r: 0.03, f: [{ t: "lowpass", f: 2600 }] }); }); } },
    { name: "Church bell", e: "🔔", g: 1.37, make(k) { bell(k, 392, 0, 1.9, 0.5); bell(k, 294, 0.5, 1.8, 0.5); } },
    { name: "Slide whistle", e: "🎢", g: 0.32, make(k) {
      osc(k, "sine", [[0, 520], [0.55, 1900], [1.3, 380]], 0, 1.32, 0.65, { a: 0.03, r: 0.15, vib: [7, 14] });
      noise(k, 0, 1.3, 0.05, { a: 0.03, r: 0.2, f: [{ t: "bandpass", f: 2600, q: 0.8 }] }); } },
    { name: "Sad trombone", e: "🎺", g: 0.84, make(k) {
      [[0, 0.28, 311], [0.31, 0.28, 294], [0.62, 0.28, 277], [0.93, 0.95, 262]].forEach(([at, d, f], i) => osc(k, "sawtooth", i === 3 ? [[0, f], [0.35, f], [0.95, f * 0.9]] : [[0, f * 0.97], [0.05, f]], at, d, 0.6, { a: 0.03, r: 0.08, vib: i === 3 ? [6, 9] : null, f: [{ t: "lowpass", f: [[0, 500], [0.12, 1500], [d, 620]], q: 2.5 }] })); } },
    { name: "Drum and cymbal", e: "🥁", g: 2.49, make(k) {
      [[0, 190], [0.17, 135]].forEach(([at, f]) => { osc(k, "sine", [[0, f * 1.5], [0.05, f], [0.2, f * 0.7]], at, 0.22, 0.95, { a: 0.002, r: 0.2 }); noise(k, at, 0.06, 0.35, { a: 0.001, r: 0.055, f: [{ t: "lowpass", f: 2400 }] }); });
      noise(k, 0.46, 0.95, 0.5, { a: 0.002, r: 0.94, f: [{ t: "highpass", f: 6200 }] }); osc(k, "sine", [[0, 110], [0.12, 48]], 0.46, 0.25, 0.9, { a: 0.002, r: 0.23 }); } },
    { name: "Party blower", e: "🥳", g: 0.98, make(k) {
      osc(k, "sawtooth", [[0, 300], [0.22, 455], [0.6, 440], [0.78, 270]], 0, 0.8, 0.55, { a: 0.03, r: 0.1, vib: [34, 48], f: [{ t: "bandpass", f: 1250, q: 1.1 }] });
      osc(k, "square", [[0, 302], [0.22, 459], [0.6, 444], [0.78, 272]], 0, 0.8, 0.22, { a: 0.03, r: 0.1, vib: [34, 48], f: [{ t: "highpass", f: 900 }] }); } },
    { name: "Cuckoo clock", e: "🐦", g: 0.56, make(k) {
      [0, 0.62].forEach((at) => { [[0, 740], [0.24, 587]].forEach(([d, f]) => { osc(k, "sine", f, at + d, 0.21, 0.6, { a: 0.015, r: 0.1 }); osc(k, "triangle", f * 2, at + d, 0.19, 0.12, { a: 0.015, r: 0.1 }); noise(k, at + d, 0.09, 0.07, { f: [{ t: "bandpass", f: 1600, q: 0.8 }] }); }); }); } },
    { name: "Champagne cork", e: "🍾", g: 1.37, make(k) {
      osc(k, "sine", [[0, 240], [0.03, 780], [0.09, 320]], 0, 0.11, 1, { a: 0.002, r: 0.08 }); noise(k, 0, 0.05, 0.8, { a: 0.001, r: 0.045, f: [{ t: "bandpass", f: 1100, q: 1 }] });
      noise(k, 0.1, 1.2, 0.3, { a: 0.05, r: 1.1, f: [{ t: "highpass", f: 4200 }] });
      for (let i = 0; i < 9; i++) osc(k, "sine", [[0, 900 + (i * 377) % 900], [0.04, 1600 + (i * 511) % 1200]], 0.22 + i * 0.1, 0.05, 0.16); } },
    { name: "Reversing lorry", e: "🚛", g: 0.59, make(k) {
      [0, 0.45, 0.9].forEach((at) => { osc(k, "square", 1230, at, 0.27, 0.3, { a: 0.004, r: 0.02, f: [{ t: "lowpass", f: 4200 }] }); }); noise(k, 0, 1.25, 0.12, { a: 0.05, r: 0.2, f: [{ t: "lowpass", f: 160 }] }); } },
    { name: "Laser", e: "🛸", g: 0.93, make(k) {
      [0, 0.19, 0.38, 0.57].forEach((at) => osc(k, "sawtooth", [[0, 2400], [0.16, 130]], at, 0.18, 0.4, { a: 0.002, r: 0.08, f: [{ t: "lowpass", f: 5000 }] })); } },
    { name: "Cow", e: "🐄", g: 0.84, make(k) {
      osc(k, "sawtooth", [[0, 128], [0.3, 172], [0.9, 158], [1.35, 104]], 0, 1.38, 0.9, { a: 0.12, r: 0.35, vib: [5, 3], f: [{ t: "lowpass", f: [[0, 260], [0.35, 900], [1.3, 320]], q: 3 }] });
      osc(k, "sawtooth", [[0, 129], [0.3, 173], [0.9, 159], [1.35, 105]], 0, 1.38, 0.5, { a: 0.12, r: 0.35, f: [{ t: "bandpass", f: 620, q: 4 }] }); } },
    { name: "Old car horn", e: "🚗", g: 1.00, make(k) {
      [[0, [[0, 210], [0.14, 380], [0.3, 370]], 0.32], [0.34, [[0, 520], [0.1, 640], [0.3, 300], [0.62, 190]], 0.64]].forEach(([at, p, d]) => { osc(k, "sawtooth", p, at, d, 0.45, { a: 0.02, r: 0.08, f: [{ t: "bandpass", f: 1100, q: 1.2 }] }); osc(k, "square", p.map(([a, f]) => [a, f * 1.01]), at, d, 0.22, { a: 0.02, r: 0.08, f: [{ t: "lowpass", f: 3000 }] }); }); } },
    { name: "Old telephone", e: "☎️", g: 1.11, make(k) {
      [0, 0.6].forEach((at) => { for (let i = 0; i < 10; i++) [1760, 2217].forEach((f, j) => { if (i % 2 === j) { osc(k, "sine", f, at + i * 0.042, 0.075, 0.4, { a: 0.002, r: 0.07 }); osc(k, "sine", f * 2.41, at + i * 0.042, 0.05, 0.13, { a: 0.002, r: 0.045 }); } }); }); } }
  ];

  const CURVE = new Float32Array(2049);
  for (let i = 0; i < 2049; i++) CURVE[i] = Math.tanh(((i - 1024) / 1024) * 4);

  S.playBuzzer = function (c, i, vol, out) {
    const b = S.BUZZERS[i]; if (!b || !c) return;
    // Even out the loudness, round off any peaks so they can't crackle, then set the volume.
    const m = c.createGain(), w = c.createWaveShaper(), v = c.createGain();
    m.gain.value = b.g / 4; w.curve = CURVE; v.gain.value = vol == null ? 0.9 : vol;
    m.connect(w); w.connect(v); v.connect(out || c.destination);
    b.make({ c, out: m, t: c.currentTime + 0.01 });
  };
})();
