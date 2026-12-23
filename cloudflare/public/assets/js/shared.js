/* Shared helpers: slide list, connection, sounds. Used by host, phone and remote pages. */
(function () {
  const S = {};

  S.esc = (v) => String(v == null ? "" : v)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

  S.rand = (n, alphabet) => {
    const a = alphabet || "abcdefghijkmnpqrstuvwxyz23456789";
    const buf = new Uint32Array(n);
    crypto.getRandomValues(buf);
    let s = "";
    for (let i = 0; i < n; i++) s += a[buf[i] % a.length];
    return s;
  };
  S.newCode = () => S.rand(5, "ABCDEFGHJKLMNPQRSTUVWXYZ");

  S.PALETTE = ["#E8B53A", "#F0716B", "#5BB8EA", "#7FD48C", "#B99AF2", "#F493C6",
               "#F5A65B", "#62D6C8", "#CFD86E", "#93AAF7", "#E4D9C4", "#DC9A7A"];

  S.ordinal = (n) => {
    const s = ["th", "st", "nd", "rd"], v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  };

  /* ---------------- Connection ---------------- */
  S.params = new URLSearchParams(location.search);

  /* A live link to the quiz with this code.
     o: { code, role: "host" | "play" | "remote", hello (sent every time it connects), onMessage(kind, data), onStatus(state) }
     Reconnects by itself, quickly at first and then every few seconds. */
  S.join = function (o) {
    let ws = null, wait = 400, dead = false, timer = null, beat = null, heard = 0, online = false;
    const status = (s) => { online = s === "online"; o.onStatus && o.onStatus(s); };
    function open() {
      clearTimeout(timer); if (dead) return;
      const u = (location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/ws/" + o.code + "?role=" + o.role;
      let w; try { w = new WebSocket(u); } catch (e) { retry(); return; }
      ws = w; heard = Date.now();
      const slow = setTimeout(() => { if (w.readyState === 0) w.close(); }, 8000);
      w.onopen = () => {
        if (w !== ws) return;
        clearTimeout(slow); wait = 400; heard = Date.now();
        if (o.hello) w.send(JSON.stringify(typeof o.hello === "function" ? o.hello() : o.hello));
        clearInterval(beat);
        beat = setInterval(() => { if (Date.now() - heard > 38000) { w.close(); drop(w); return; } try { w.send("ping"); } catch (e) {} }, 15000);
        status("online");
      };
      w.onmessage = (e) => {
        if (w !== ws) return;
        heard = Date.now(); if (e.data === "pong") return;
        let m; try { m = JSON.parse(e.data); } catch (x) { return; }
        o.onMessage && o.onMessage(m.t, m.d);
      };
      w.onclose = (e) => { clearTimeout(slow); if (e.code === 4001) { dead = true; clearInterval(beat); status("replaced"); return; } drop(w); };
    }
    function drop(w) { if (w !== ws) return; ws = null; clearInterval(beat); if (!dead) { status("offline"); retry(); } }
    function retry() { clearTimeout(timer); timer = setTimeout(() => { status("connecting"); open(); }, wait); wait = Math.min(5000, wait * 1.8); }
    const now = () => { if (!dead && (!ws || ws.readyState > 1)) { wait = 400; open(); } };
    window.addEventListener("online", now);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") now(); });
    status("connecting"); open();
    return {
      get connected() { return online && !!ws && ws.readyState === 1; },
      send(kind, data) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(Object.assign({ t: kind }, data === undefined ? {} : { d: data }))); },
      retry: now,
      end() { dead = true; clearTimeout(timer); clearInterval(beat); if (ws) try { ws.close(1000); } catch (e) {} ws = null; online = false; }
    };
  };

  /* ---------------- Slides ---------------- */
  // The list a round keeps its questions in, and what each question needs before it can be used.
  S.KINDS = {
    questions: (d) => d.q && d.a, smashes: (d) => d.a && (d.c1 || d.pic) && (d.c2 || d.pic), puzzles: (d) => d.e && d.a,
    categories: (d) => (d.clues || []).some((c) => c.c && c.a), lists: (d) => d.q && (d.answers || []).length, pictures: (d) => d.a,
    phrases: (d) => d.p && d.a, sounds: (d) => d.audio && d.a, conundrums: (d) => d.s && d.a
  };
  S.listOf = (r) => Object.keys(S.KINDS).find((k) => Array.isArray(r[k])) || "questions";
  // A copy of the quiz that's safe to play: unfinished questions and empty rounds are left out.
  S.clean = function (quiz) {
    const Q = JSON.parse(JSON.stringify(quiz));
    Q.rounds = (Q.rounds || []).filter((r) => {
      if (r.draft) return false;
      const k = S.listOf(r);
      r[k] = (r[k] || []).filter((d) => d && S.KINDS[k](d));
      if (k === "categories") r[k].forEach((c) => { c.clues = c.clues.filter((x) => x.c && x.a); });
      if (k === "lists") r[k].forEach((l) => { l.answers = l.answers.filter(Boolean); });
      return r[k].length > 0;
    });
    return S.fill(Q);
  };
  // Blanks for anything missing, so half-written quizzes still show.
  S.fill = function (Q) {
    Q.title = Q.title || "Quiz"; Q.rounds = Q.rounds || []; Q.spares = (Q.spares || []).filter((x) => x && (x.q || x.a));
    Q.rules = Object.assign({ teams: "", buzz: "", type: "", paper: "", extra: "" }, Q.rules); Q.finale = Object.assign({ title: "", line: "", joke: "" }, Q.finale);
    Q.tiebreak = Object.assign({ q: "", a: "", x: "", notes: "" }, Q.tiebreak);
    Q.rounds.forEach((r) => { ["show", "name", "scoring", "blurb", "notes"].forEach((k) => { r[k] = r[k] || ""; }); r.timer = +r.timer || 0; r.points = +r.points || 1; r.half = +r.half || 0;
      if (r.lists) r.lists.forEach((l) => { l.answers = l.answers || []; }); if (r.categories) r.categories.forEach((c) => { c.clues = c.clues || []; }); });
    return Q;
  };

  S.rounds = (Q) => Q.rounds.filter((r) => !r.draft);

  // Written rounds are typed on phones unless the setting says paper.
  S.typing = (settings) => !settings || settings.typing !== false;

  S.buildSlides = function (Q, settings, teamCount) {
    const out = [];
    const buzzersOn = !!(settings && settings.buzzersOn);
    out.push({ kind: "lobby", theme: "studio", steps: 0, label: "Lobby: join the quiz" });
    out.push({ kind: "rules", theme: "studio", steps: 0, label: "How it works" });
    S.rounds(Q).forEach((r, ri) => {
      const roundNo = ri + 1;
      const mode = r.kind === "buzz" && buzzersOn ? "buzz" : S.typing(settings) ? "type" : "paper";
      const base = { round: r, roundNo, theme: r.theme, mode };
      out.push(Object.assign({}, base, { kind: "title", steps: 0, label: "Round " + roundNo + ": " + r.show }));
      if (r.questions) {
        r.questions.forEach((q, qi) => out.push(Object.assign({}, base, {
          kind: "q", qn: qi + 1, of: r.questions.length, data: q, steps: 0, timer: r.timer,
          label: r.show + " Q" + (qi + 1) })));
        out.push(Object.assign({}, base, { kind: "answers", steps: r.questions.length, label: r.show + " answers" }));
      }
      if (r.smashes) r.smashes.forEach((s, si) => out.push(Object.assign({}, base, {
        kind: "smash", qn: si + 1, of: r.smashes.length, data: s, steps: 1, timer: r.timer,
        points: r.points, half: r.half, label: (r.name || r.show) + " " + (si + 1) })));
      if (r.puzzles) r.puzzles.forEach((p, pi) => out.push(Object.assign({}, base, {
        kind: "emoji", qn: pi + 1, of: r.puzzles.length, data: p, steps: 1, timer: r.timer,
        points: r.points, label: r.show + " " + (pi + 1) })));
      if (r.categories) r.categories.forEach((c, ci) => out.push(Object.assign({}, base, {
        kind: "vowels", qn: ci + 1, of: r.categories.length, data: c, steps: c.clues.length * 2 - 1,
        points: r.points, label: (r.name || r.show) + ": " + (c.cat || "") })));
      if (r.lists) r.lists.forEach((l, li) => out.push(Object.assign({}, base, {
        kind: "pointless", qn: li + 1, of: r.lists.length, data: l, steps: 1, timer: r.timer,
        label: r.show + " " + (li + 1) })));
      if (r.pictures) r.pictures.forEach((p, pi) => out.push(Object.assign({}, base, {
        kind: "picture", qn: pi + 1, of: r.pictures.length, data: p, steps: 1, timer: r.timer,
        points: r.points, half: r.half, label: r.show + " " + (pi + 1) })));
      if (r.phrases) r.phrases.forEach((p, pi) => out.push(Object.assign({}, base, {
        kind: "phrase", qn: pi + 1, of: r.phrases.length, data: p, steps: 1, timer: r.timer,
        points: r.points, half: r.half, label: r.show + " " + (pi + 1) })));
      if (r.sounds) r.sounds.forEach((p, pi) => out.push(Object.assign({}, base, {
        kind: "sound", qn: pi + 1, of: r.sounds.length, data: p, steps: 1, timer: r.timer,
        points: r.points, half: r.half, label: r.show + " " + (pi + 1) })));
      if (r.conundrums) r.conundrums.forEach((c, ci) => out.push(Object.assign({}, base, {
        kind: "conundrum", qn: ci + 1, of: r.conundrums.length, data: c, steps: 1, timer: r.timer,
        points: r.points, label: (r.name || r.show) + " " + (ci + 1) })));
      out.push(Object.assign({}, base, { kind: "roundEnd", theme: "studio", steps: 0, label: "End of round " + roundNo }));
    });
    if (Q.tiebreak && Q.tiebreak.q) out.push({ kind: "tiebreak", theme: "studio", steps: 1, label: "Tiebreaker (if needed)" });
    out.push({ kind: "finale", theme: "studio", steps: Math.max(1, teamCount || 0), label: "Final scores" });
    out.forEach((s, i) => { s.i = i; });
    return out;
  };

  // Which steps of a slide take buzzes.
  S.isBuzzStep = function (slide, step) {
    if (!slide || slide.mode !== "buzz") return false;
    if (slide.kind === "vowels") return step % 2 === 0;
    if (["smash", "emoji", "conundrum", "picture", "phrase", "sound"].includes(slide.kind)) return step === 0;
    return false;
  };

  // Plain-text summary of a slide for the quizmaster remote.
  S.info = function (Q, slide, step) {
    const r = slide.round;
    const d = slide.data || {};
    const o = { heading: slide.label, question: "", answer: "", extra: "", notes: "" };
    switch (slide.kind) {
      case "lobby": o.notes = "Teams scan the QR code on screen and type a team name. Press Next when everyone is in."; break;
      case "rules": o.notes = "Explain the buzzer rounds and the written rounds. " + (Q.rules.notes || ""); break;
      case "title": o.question = r.blurb; o.notes = (slide.mode === "type" && r.typeNotes || r.notes) + (slide.mode === "buzz" ? " Buzzers are ON for this round." : slide.mode === "type" ? " Teams type their answers on their phones." : " Paper round: teams write answers."); break;
      case "q": o.question = d.q; o.answer = d.a; o.extra = d.x;
        if (slide.mode === "type" && slide.qn === slide.of) o.notes = "Last question. Give them a few seconds to finish typing: Next locks the phones."; break;
      case "answers": {
        const k = step; const qs = r.questions;
        o.question = k < qs.length ? "Next to reveal: Q" + (k + 1) : slide.mode === "type" ? "All answers shown. The points are already in." : "All answers shown. Next: enter scores at the end of round.";
        o.answer = k < qs.length ? qs[k].a : ""; o.extra = k < qs.length ? qs[k].x : "";
        if (slide.mode === "type" && k === 0) o.notes = "The phones are locked. Check the marking below, then press Next to reveal each answer."; break; }
      case "smash": { const c = [d.c1, d.c2]; if (d.pic) c[d.pic.on - 1] = "[Picture: " + (d.pic.name || c[d.pic.on - 1] || "clue " + d.pic.on) + "]"; o.question = c.join("  +  "); } o.answer = d.a; o.extra = d.parts; o.notes = d.line; break;
      case "emoji": o.question = d.e + (d.suffix || ""); o.answer = d.a; o.extra = d.how; o.notes = d.x; break;
      case "vowels": {
        const ci = Math.floor(step / 2); const c = d.clues[ci] || {};
        o.question = d.cat + ": clue " + (ci + 1) + " of " + d.clues.length + "  " + c.c;
        o.answer = c.a; o.extra = c.x || ""; break; }
      case "pointless": o.question = d.q; o.answer = d.answers.join(", "); o.extra = d.note; o.notes = slide.mode === "type" && r.typeNotes || r.notes; break;
      case "conundrum": o.question = d.s + (d.hint ? " (" + d.hint + ")" : ""); o.answer = d.a; o.notes = d.line || ""; break;
      case "picture": o.question = d.q || "Picture " + slide.qn; o.answer = d.a; o.extra = d.x || ""; o.notes = r.notes || ""; break;
      case "phrase": o.question = "“" + d.p + "”"; o.answer = d.a; o.extra = d.x || ""; o.notes = r.notes || ""; break;
      case "sound": o.question = "Sound " + slide.qn + ". It plays by itself; tap Play sound to hear it again."; o.answer = d.a; o.extra = d.x || ""; o.notes = r.notes || ""; break;
      case "roundEnd": o.notes = slide.mode === "type" ? "The typed answers have been marked and added up. Teams without a phone need their points adding in Scores." : slide.mode === "paper" ? "Paper round: enter each team’s points for this round in Scores before moving on." : "Buzzer round: points were added as you went."; break;
      case "tiebreak": o.question = Q.tiebreak.q; o.answer = Q.tiebreak.a; o.extra = Q.tiebreak.x; o.notes = Q.tiebreak.notes; break;
      case "finale": o.notes = "Each Next reveals one more team, from last place up to the winners."; break;
    }
    return o;
  };

  /* ---------------- Sound (synthesised, no files) ---------------- */
  const Sound = { ctx: null, on: true };
  // Browsers keep pages silent until someone taps or clicks, and can put the sound to sleep later on.
  // Call this on every tap: it starts the sound, or wakes it up again.
  Sound.unlock = function () {
    try {
      if (navigator.audioSession) navigator.audioSession.type = "playback"; // iPhone: play even when it's on silent
    } catch (e) {}
    try {
      if (!Sound.ctx || Sound.ctx.state === "closed") {
        Sound.ctx = new (window.AudioContext || window.webkitAudioContext)();
        Sound.ctx.onstatechange = () => Sound.onchange && Sound.onchange();
      }
      if (Sound.ctx.state !== "running") Sound.ctx.resume().catch(() => {});
    } catch (e) {}
  };
  Sound.ready = () => !!Sound.ctx && Sound.ctx.state === "running";
  // Play now, or as soon as the sound wakes up. Gives up after a second so old buzzes don't all go off late.
  Sound.run = function (fn) {
    if (!Sound.on || !Sound.ctx) return;
    if (Sound.ready()) { fn(); return; }
    const t0 = Date.now();
    try { Sound.ctx.resume().then(() => { if (Date.now() - t0 < 1000) fn(); }).catch(() => {}); } catch (e) {}
  };
  function tone(freq, start, dur, type, vol, slideTo) {
    const c = Sound.ctx; if (!c) return;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type || "sine"; o.frequency.setValueAtTime(freq, c.currentTime + start);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, c.currentTime + start + dur);
    g.gain.setValueAtTime(0.0001, c.currentTime + start);
    g.gain.exponentialRampToValueAtTime(vol || 0.2, c.currentTime + start + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + start + dur);
    o.connect(g); g.connect(c.destination); o.start(c.currentTime + start); o.stop(c.currentTime + start + dur + 0.05);
  }
  // Each team's own buzzer. The sounds live in buzzers.js.
  Sound.buzzer = function (i) {
    if (S.playBuzzer && S.BUZZERS[i]) Sound.run(() => S.playBuzzer(Sound.ctx, i)); else Sound.play("buzz");
  };
  Sound.play = (name) => Sound.run(() => effect(name));
  function effect(name) {
    switch (name) {
      case "buzz": tone(196, 0, 0.55, "square", 0.18, 185); tone(392, 0, 0.55, "sawtooth", 0.06); break;
      case "correct": [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.35, "triangle", 0.2)); break;
      case "wrong": tone(220, 0, 0.3, "sawtooth", 0.15, 180); tone(165, 0.28, 0.5, "sawtooth", 0.15, 130); break;
      case "reveal": tone(880, 0, 0.18, "sine", 0.12); tone(1320, 0.08, 0.3, "sine", 0.1); break;
      case "tick": tone(1200, 0, 0.05, "square", 0.05); break;
      case "end": tone(587, 0, 0.25, "triangle", 0.2); tone(440, 0.22, 0.25, "triangle", 0.2); tone(294, 0.44, 0.6, "triangle", 0.22); break;
      case "join": tone(660, 0, 0.12, "sine", 0.12); tone(990, 0.1, 0.2, "sine", 0.12); break;
      case "fanfare": [392, 523, 659, 784, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.12, 0.4, "triangle", 0.18)); break;
      case "drum": for (let i = 0; i < 10; i++) tone(90 + (i % 2) * 8, i * 0.07, 0.08, "triangle", 0.12); break;
    }
  }
  S.Sound = Sound;

  window.Shared = S;
})();
