/* Quiz screen: runs on the laptop connected to the projector. */
(function () {
  "use strict";
  const Q = window.QUIZ, S = window.Shared, Sound = S.Sound, esc = S.esc;
  const SAVE_KEY = "xq27-host-v1";
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  let game = null, slides = [], conn = null, connState = "offline", brokerName = "";
  let buzz = { open: false, id: 0, order: [], locked: [], winner: null };
  let timer = { total: 0, left: 0, running: false, last: 0, lastTick: -1 };
  const lastSeen = {};
  let overlay = null, panelSnap = {}, connecting = false;
  let pubTimer = null, pubDue = 0;
  // Typed rounds: what was open a moment ago (so answers in flight still count) and receipts for phones.
  let lateIds = [], lateUntil = 0, wroteIdx = null;
  const acks = {};

  const setupEl = $("#setup"), stage = $("#stage"), slideHost = $("#slideHost");
  const P = () => S.prefix(game.code);
  const cur = () => slides[game.idx];
  const teamById = (id) => game.teams.find((t) => t.id === id);
  const live = () => game.settings.showScores === "live";

  /* ---------------- Persistence ---------------- */
  function defaults() {
    return {
      code: S.newCode(), key: S.rand(12), brokerId: null,
      settings: { maxTeams: 6, buzzersOn: true, typing: true, phoneSound: true, showScores: "live", sound: true },
      answers: {}, over: {}, marks: {},
      teams: [], idx: 0, step: 0, buzzSeq: 0, opened: false, started: false, created: Date.now()
    };
  }
  function load() {
    try {
      const g = JSON.parse(localStorage.getItem(SAVE_KEY) || "null");
      if (g && g.code && Date.now() - g.created < 4 * 86400e3) {
        if (g.settings.typing == null) g.settings.typing = true;
        if (g.settings.phoneSound == null) g.settings.phoneSound = true;
        ["answers", "over", "marks"].forEach((k) => { g[k] = g[k] || {}; });
        g.teams.forEach((t) => { if (t.phone && t.snd == null) t.snd = freeSound(g.teams); });
        return g;
      }
    } catch (e) {}
    return null;
  }
  let saveT = null;
  function save() {
    clearTimeout(saveT);
    saveT = setTimeout(() => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(game)); } catch (e) {} }, 120);
  }
  function rebuild() {
    slides = S.buildSlides(Q, game.settings, game.teams.length);
    if (game.idx >= slides.length) game.idx = slides.length - 1;
    if (game.step > cur().steps) game.step = cur().steps;
  }

  /* ---------------- URLs and QR ---------------- */
  function pageUrl(page, params) {
    const u = new URL(page, location.href);
    u.search = ""; u.hash = "";
    Object.keys(params).forEach((k) => u.searchParams.set(k, params[k]));
    if (S.override) u.searchParams.set("bu", S.override);
    if (S.params.get("blist")) u.searchParams.set("blist", S.params.get("blist"));
    return u.href;
  }
  const joinUrl = () => pageUrl("play.html", game.brokerId ? { g: game.code, b: game.brokerId } : { g: game.code });
  const remoteUrl = () => pageUrl("remote.html", { g: game.code, b: game.brokerId || "s", k: game.key });
  const joinBase = () => { const u = new URL("play.html", location.href); return u.host + u.pathname; };
  function qrSvg(text) {
    const qr = qrcode(0, "M"); qr.addData(text); qr.make();
    return qr.createSvgTag({ cellSize: 8, margin: 2, scalable: true, alt: "QR code" });
  }
  window.__quiz = { joinUrl: () => joinUrl(), remoteUrl: () => remoteUrl(), state: () => ({ game, buzz, timer, conn: connState }), goTo: (i) => goTo(i) };

  /* ---------------- Connection ---------------- */
  function setConn(s) { connState = s; updateBar(); updateSetupConn(); }
  async function connectNet(startAfter) {
    if (connecting) return;
    connecting = true;
    if (conn) { conn.end(); conn = null; }
    setConn("connecting");
    if (cur() && cur().kind === "lobby") renderLobbyQR();
    let list;
    if (S.override) list = [{ id: "t", name: "Test server", url: S.override }];
    else if (startAfter) {
      // "Try another server": everything except the current one, all at once.
      list = S.BROKERS.filter((b) => b.id !== startAfter);
    } else if (game.opened && game.brokerId && S.brokerById(game.brokerId)) {
      // Phones already know this server, so give it 8 seconds before trying the rest.
      list = [Object.assign({}, S.brokerById(game.brokerId), { delay: 0 })]
        .concat(S.BROKERS.filter((b) => b.id !== game.brokerId).map((b) => Object.assign({}, b, { delay: 8000 + (b.delay || 0) })));
    } else list = S.BROKERS;
    try {
      const res = await S.race(list, 7000, { onMessage, onStatus: setConn, onConnect: () => publishNow() });
      conn = res.conn; brokerName = res.broker.name; game.brokerId = res.broker.id;
      conn.sub(P() + "p");
      conn.sub(P() + "c/" + game.key);
      connecting = false;
      setConn("online"); save(); publishNow(); renderSetupQR();
      if (overlay === "qr" || overlay === "settings") renderOverlay();
      if (cur() && cur().kind === "lobby") renderLobbyQR();
      return true;
    } catch (e) {
      connecting = false;
      setConn("failed");
      if (cur() && cur().kind === "lobby") renderLobbyQR();
      return false;
    }
  }

  function onMessage(topic, msg) {
    if (!msg || !game) return;
    if (topic === P() + "p") handlePlayer(msg);
    else if (topic === P() + "c/" + game.key) handleCmd(msg);
  }

  function cleanName(n) {
    return String(n || "").replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim().slice(0, 24);
  }
  function uniqueName(name, id) {
    let n = name, k = 2;
    while (game.teams.some((t) => t.id !== id && t.name.toLowerCase() === n.toLowerCase())) n = name + " " + k++;
    return n;
  }
  function nextColor() {
    const used = game.teams.map((t) => t.color);
    return S.PALETTE.find((c) => !used.includes(c)) || S.PALETTE[game.teams.length % S.PALETTE.length];
  }

  // A random buzzer sound that no other team has.
  function freeSound(teams) {
    const used = teams.map((t) => t.snd), free = S.BUZZERS.map((b, i) => i).filter((i) => !used.includes(i));
    return free.length ? free[Math.floor(Math.random() * free.length)] : Math.floor(Math.random() * S.BUZZERS.length);
  }

  function handlePlayer(m) {
    if (m.k === "hello") { schedulePublish(); return; }
    const id = String(m.id || "").slice(0, 40);
    if (!id) return;
    lastSeen[id] = Date.now();
    const t = teamById(id);
    if (m.k === "join") {
      const name = cleanName(m.name);
      if (!name) return;
      if (t) {
        if (t.name !== name && game.idx === 0) { t.name = uniqueName(name, id); changed(); }
        else schedulePublish();
        return;
      }
      if (game.teams.length >= game.settings.maxTeams) { schedulePublish(); return; }
      game.teams.push({ id, name: uniqueName(name, id), color: nextColor(), score: 0, phone: true, snd: freeSound(game.teams) });
      if (game.settings.buzzersOn) Sound.buzzer(teamById(id).snd); else Sound.play("join");
      rebuild(); changed();
    } else if (m.k === "buzz") {
      onBuzz(id, m.b);
    } else if (m.k === "ans") {
      onAnswers(t, m);
    } else if (m.k === "snd") {
      const i = parseInt(m.s, 10);
      if (!t || !S.BUZZERS[i] || buzz.open || game.teams.some((x) => x.id !== id && x.snd === i)) { schedulePublish(); return; }
      if (t.snd !== i) { t.snd = i; Sound.buzzer(i); }
      changed();
    } else if (m.k === "hb") {
      if (cur() && cur().kind === "lobby") renderSlots();
    }
  }

  function handleCmd(m) {
    switch (m.cmd) {
      case "next": next(); break;
      case "prev": prev(); break;
      case "goto": goTo(parseInt(m.i, 10)); break;
      case "buzz": toggleBuzz(); break;
      case "correct": correct(false); break;
      case "half": correct(true); break;
      case "wrong": wrong(); break;
      case "timer": toggleTimer(); break;
      case "sound": playClip(); break;
      case "score": { const t = teamById(m.id); const d = Math.max(-10, Math.min(10, parseInt(m.d, 10) || 0)); if (t && d) addScore(t.id, d, true); break; }
      case "mark": setMark(String(m.aid || ""), String(m.id || ""), !!m.v); break;
      case "overlay": setOverlay(["qr", "board", "wrote", null].includes(m.name) ? m.name : null); break;
      case "hello": publishNow(); break;
    }
  }

  /* ---------------- Publishing ---------------- */
  // Publish soon. Typed answers can wait a little longer, so a room full of typing doesn't flood the server.
  function schedulePublish(ms) {
    const due = Date.now() + (typeof ms === "number" ? ms : 40);
    if (pubTimer && pubDue <= due) return;
    clearTimeout(pubTimer); pubDue = due; pubTimer = setTimeout(publishNow, due - Date.now());
  }
  function publishNow() {
    clearTimeout(pubTimer); pubTimer = null;
    if (!conn || !conn.connected || !game) return;
    const s = cur();
    const revealAll = s.kind === "finale" && game.step >= s.steps;
    const showScores = live() || revealAll;
    conn.pub(P() + "s", {
      v: 1, t: Date.now(), title: Q.title, code: game.code,
      phase: game.idx === 0 ? "lobby" : (s.kind === "finale" ? "end" : "quiz"),
      label: s.round ? "Round " + s.roundNo + ": " + s.round.show : s.label,
      mode: s.round ? s.mode : "none",
      buzzersOn: game.settings.buzzersOn, typing: S.typing(game.settings), phoneSound: game.settings.sound && game.settings.phoneSound, showScores, full: game.teams.length >= game.settings.maxTeams,
      teams: game.teams.map((t) => ({ id: t.id, name: t.name, color: t.color, score: showScores ? t.score : null, snd: t.snd, ack: acks[t.id] || 0 })),
      ans: publicAnswers(),
      buzz: { open: buzz.open, id: buzz.id, order: buzz.order, locked: buzz.locked, winner: buzz.winner }
    }, { retain: true });
    conn.pub(P() + "r/" + game.key, {
      t: Date.now(), idx: game.idx, step: game.step, count: slides.length, settings: game.settings, code: game.code,
      teams: game.teams.map((t) => ({ id: t.id, name: t.name, color: t.color, score: t.score, phone: !!t.phone, online: isOnline(t) })),
      ans: remoteAnswers(),
      buzz: { open: buzz.open, id: buzz.id, order: buzz.order, locked: buzz.locked },
      timer: { running: timer.running, left: Math.ceil(timer.left), total: timer.total }, overlay
    }, { retain: true });
  }
  const isOnline = (t) => !!(t.phone && lastSeen[t.id] && Date.now() - lastSeen[t.id] < 45000);

  function changed() { save(); schedulePublish(); updateDynamic(); }

  /* ---------------- Typed answers ---------------- */
  const scope = () => S.typeScope(cur(), game.step);
  const itemById = (aid) => { for (const r of S.rounds(Q)) { const x = S.typeItems(r).find((i) => i.id === aid); if (x) return x; } return null; };
  const phoneTeams = () => game.teams.filter((t) => t.phone);
  function resultsFor(item) {
    const all = game.answers[item.id] || {}, texts = {};
    phoneTeams().forEach((t) => { texts[t.id] = all[t.id] || ""; });
    const over = game.over[item.id] || {}, o = {};
    Object.keys(over).forEach((id) => { if (id in texts) o[id] = over[id]; });
    return S.scoreItem(item, texts, o);
  }
  function onAnswers(t, m) {
    if (!t || !m.a || typeof m.a !== "object") return;
    const sc = scope(), ok = (sc ? sc.open : []).concat(Date.now() < lateUntil ? lateIds : []);
    let hit = false;
    Object.keys(m.a).slice(0, 40).forEach((aid) => {
      if (!ok.includes(aid)) return;
      const text = String(m.a[aid] || "").replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, 60);
      const box = game.answers[aid] || (game.answers[aid] = {});
      if (box[t.id] === text) return;
      box[t.id] = text; hit = true;
      if (game.marks[aid]) markItem(aid);
    });
    acks[t.id] = Math.max(acks[t.id] || 0, Number(m.n) || 0);
    if (hit) { save(); renderBuzz(); renderWho(); if (sc && !sc.open.length) updateDynamic(); }
    schedulePublish(500);
  }
  // Mark one question for every team and move the scores by whatever changed, so doing it twice is harmless.
  function markItem(aid) {
    const item = itemById(aid); if (!item) return;
    const res = resultsFor(item), old = game.marks[aid] || {}, now = {};
    game.teams.forEach((t) => {
      const pts = res[t.id] ? res[t.id].pts : 0;
      if (pts !== (old[t.id] || 0)) t.score = Math.max(-99, Math.min(999, t.score + pts - (old[t.id] || 0)));
      if (pts) now[t.id] = pts;
    });
    game.marks[aid] = now;
  }
  function markRevealed() { const sc = scope(); if (sc) sc.revealed.forEach((aid) => { if (!game.marks[aid]) markItem(aid); }); }
  function setMark(aid, tid, v) {
    const t = teamById(tid); if (!itemById(aid) || !t || !t.phone) return;
    (game.over[aid] || (game.over[aid] = {}))[tid] = v;
    if (game.marks[aid]) markItem(aid);
    renderWho(); renderBuzz(); changed();
  }
  // What the phones see. Answers and marks only go out once they've been revealed on screen.
  function publicAnswers() {
    const sc = scope(); if (!sc || !sc.shown.length) return null;
    const res = {};
    sc.revealed.forEach((aid) => {
      const item = sc.items.find((x) => x.id === aid), r = resultsFor(item), p = {};
      Object.keys(r).forEach((id) => { p[id] = r[id].pts; });
      res[aid] = { a: item.a || "", p };
    });
    return { items: sc.items.filter((x) => sc.shown.includes(x.id)).map((x) => ({ id: x.id, n: x.n, q: x.q })), of: sc.items.length, open: sc.open, cur: sc.cur, res, over: cur().kind === "roundEnd" };
  }
  function remoteAnswers() {
    const sc = scope(); if (!sc || !sc.shown.length) return null;
    return { cur: sc.cur, revealed: sc.revealed, items: sc.shown.map((aid) => {
      const r = resultsFor(sc.items.find((x) => x.id === aid)), t = {};
      Object.keys(r).forEach((id) => { t[id] = [r[id].x, r[id].ok ? 1 : 0, r[id].check ? 1 : 0, r[id].pts]; });
      return { id: aid, t };
    }) };
  }
  const dots = (teams) => teams.map((t) => `<i style="--c:${t.color}" title="${esc(t.name)}"></i>`).join("");
  // Coloured dots beside each answer for the teams that got it. Left off while scores are hidden.
  function renderWho() {
    const s = cur(), sc = scope(); if (!sc) return;
    $$("[data-who]", slideHost).forEach((el) => {
      const aid = el.dataset.who, item = sc.items.find((x) => x.id === aid);
      if (!item || !live() || !sc.revealed.includes(aid)) { el.innerHTML = ""; return; }
      const r = resultsFor(item), key = el.dataset.key;
      el.innerHTML = dots(phoneTeams().filter((t) => r[t.id] && r[t.id].ok && (key == null || r[t.id].key === key)));
    });
    if (overlay === "wrote" && s) refreshOverlay();
  }
  function typedIndicator() {
    const sc = scope(), n = phoneTeams().length, s = cur(); if (!sc || !n) return "";
    if (sc.open.length) {
      const got = phoneTeams().filter((t) => String((game.answers[sc.cur] || {})[t.id] || "").trim()).length;
      return got === n ? "All answers in" : `Answers in: ${got} of ${n}`;
    }
    if (s.kind === "answers") return game.step === 0 ? "Phones locked" : "";
    if (s.kind === "roundEnd" || s.kind === "pointless" || !sc.revealed.includes(sc.cur) || !live()) return "";
    const r = resultsFor(sc.items.find((x) => x.id === sc.cur)), right = phoneTeams().filter((t) => r[t.id].ok);
    return `Got it: ${right.length} of ${n} <span class="who">${dots(right)}</span>`;
  }

  /* ---------------- Setup screen ---------------- */
  function showSetup() {
    document.body.classList.add("in-setup");
    const saved = load();
    if (saved && saved.opened) {
      const where = (() => { try { const sl = S.buildSlides(Q, saved.settings, saved.teams.length); return sl[saved.idx] ? sl[saved.idx].label : ""; } catch (e) { return ""; } })();
      setupEl.innerHTML = `
        <div class="setup-card">
          <p class="eyebrow">Quiz screen</p>
          <h1>${esc(Q.title)}</h1>
          <p class="lead">There’s a quiz in progress on this computer: code <b>${esc(saved.code)}</b>, ${saved.teams.length} team${saved.teams.length === 1 ? "" : "s"}, at “${esc(where)}”.</p>
          <div class="btns"><button class="btn primary" id="resumeBtn">Resume it</button><button class="btn" id="newBtn">Start a new quiz</button></div>
        </div>`;
      $("#resumeBtn").onclick = () => { game = saved; Sound.unlock(); rebuild(); enterQuiz(true); connectNet(); };
      $("#newBtn").onclick = () => { if (confirm("Start a new quiz? The teams and scores from the old one will be cleared.")) newGame(); };
    } else newGame();
  }

  function newGame() {
    const old = game || load();
    if (old && conn && conn.connected) { try { conn.pub(S.prefix(old.code) + "s", null, { retain: true }); } catch (e) {} }
    game = defaults();
    try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
    rebuild();
    renderSetupForm();
    connectNet();
  }

  function renderSetupForm() {
    const st = game.settings;
    setupEl.innerHTML = `
      <div class="setup-card wide">
        <p class="eyebrow">Quiz screen setup</p>
        <h1>${esc(Q.title)}</h1>
        <div class="opts">
          <div class="opt"><p class="opt-label">Number of teams</p>
            <div class="stepper"><button type="button" data-d="-1" aria-label="Fewer teams">−</button><span id="nTeams">${st.maxTeams}</span><button type="button" data-d="1" aria-label="More teams">+</button></div>
            <p class="opt-help">Up to this many phones can join. You can also add teams without a phone.</p></div>
          <div class="opt"><p class="opt-label">Buzzers on phones</p>
            <div class="seg" data-k="buzzersOn"><button type="button" data-v="1">On</button><button type="button" data-v="0">Off</button></div>
            <p class="opt-help">Off turns the buzzer rounds into written rounds.</p></div>
          <div class="opt"><p class="opt-label">Written rounds</p>
            <div class="seg" data-k="typing"><button type="button" data-v="1">Type on phones</button><button type="button" data-v="0">Use paper</button></div>
            <p class="opt-help">Typed answers are marked for you. Typos and US spelling are fine.</p></div>
          <div class="opt"><p class="opt-label">Buzzer sounds</p>
            <div class="seg" data-k="phoneSound"><button type="button" data-v="1">Screen and phones</button><button type="button" data-v="0">Screen only</button></div>
            <p class="opt-help">Each team gets a different one, and can swap it in the lobby. <button type="button" class="link" id="hearBtn">Listen to all ${S.BUZZERS.length}</button></p></div>
          <div class="opt"><p class="opt-label">Scores</p>
            <div class="seg" data-k="showScores"><button type="button" data-v="live">Show as we go</button><button type="button" data-v="end">Hide until the end</button></div></div>
          <div class="opt"><p class="opt-label">Sound effects</p>
            <div class="seg" data-k="sound"><button type="button" data-v="1">On</button><button type="button" data-v="0">Off</button></div></div>
        </div>
        <div class="bz-grid" id="bzGrid" hidden>${S.BUZZERS.map((b, i) => `<button type="button" data-b="${i}"><span>${b.e}</span>${esc(b.name)}</button>`).join("")}</div>
        <div class="pic-box" id="picBox"></div>
        <div class="conn-box"><i class="dot" id="setupDot"></i><p id="setupConn">Connecting to the buzzer server…</p><button class="link" id="nextServer" type="button">Try another server</button></div>
        <div class="remote-box">
          <div class="remote-qr" id="remoteQR"></div>
          <div><p class="opt-label">Your quizmaster remote</p>
            <p class="opt-help">Scan this with your own phone to see the answers and your notes, and to run the quiz from anywhere in the room. Keep it to yourself: do this before the projector is on.</p>
            <p class="tiny" id="remoteLink"></p></div>
        </div>
        <div class="btns"><button class="btn primary" id="openLobby" type="button">Open the lobby</button></div>
      </div>`;
    syncSetupControls();
    setupEl.querySelector(".stepper").onclick = (e) => {
      const d = +e.target.dataset.d; if (!d) return;
      st.maxTeams = Math.max(2, Math.min(12, st.maxTeams + d)); syncSetupControls(); save();
    };
    $$(".seg", setupEl).forEach((seg) => seg.onclick = (e) => {
      const v = e.target.dataset.v; if (v == null) return;
      const k = seg.dataset.k;
      st[k] = k === "showScores" ? v : v === "1";
      syncSetupControls(); rebuild(); save();
    });
    renderPics();
    $("#hearBtn").onclick = () => { const g = $("#bzGrid"); g.hidden = !g.hidden; $("#hearBtn").textContent = g.hidden ? `Listen to all ${S.BUZZERS.length}` : "Hide the sounds"; };
    $("#bzGrid").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; Sound.unlock(); if (Sound.ctx) Sound.run(() => S.playBuzzer(Sound.ctx, +b.dataset.b)); };
    $("#nextServer").onclick = () => connectNet(game.brokerId);
    $("#openLobby").onclick = () => {
      game.opened = true; Sound.unlock(); Sound.on = st.sound; save(); enterQuiz(false);
    };
    updateSetupConn(); renderSetupQR();
  }
  // Swap any picture for your own photo. Photos stay in this browser.
  function renderPics(msg) {
    const box = $("#picBox"); if (!box) return;
    const slots = S.Pics.slots(Q); if (!slots.length) { box.hidden = true; return; }
    const need = slots.filter((p) => !S.Pics.url(p));
    box.innerHTML = `<p class="opt-label">Picture clues</p>
      <p class="opt-help">Click one to use your own photo. It stays on this computer and isn’t uploaded, so do this on the laptop you’ll use on the night.</p>
      <div class="pic-grid">${slots.map((p) => { const u = S.Pics.url(p), own = S.Pics.own(p.key);
        return `<div class="pic-slot${u ? "" : " need"}"><label><span class="thumb">${u ? `<img src="${esc(u)}" alt="">` : "+"}</span><b>${esc(p.name)}</b><small>${own ? "Your photo" : u ? "Swap" : "Add your photo"}</small><input type="file" accept="image/*" data-key="${esc(p.key)}"></label>${own ? `<button type="button" data-rm="${esc(p.key)}" aria-label="Remove your photo of ${esc(p.name)}">×</button>` : ""}</div>`; }).join("")}</div>
      <p class="pic-msg" aria-live="polite">${esc(msg || (need.length ? `${need.map((p) => p.name).join(", ")}: no photo yet, so ${need.length === 1 ? "that question" : "those questions"} will use a written clue.` : ""))}</p>`;
    $$("input[type=file]", box).forEach((i) => i.onchange = async () => {
      if (!i.files[0]) return;
      try { const kept = await S.Pics.set(i.dataset.key, i.files[0]); renderPics(kept ? "" : "Photo added, but this browser won’t keep it after a reload."); }
      catch (e) { renderPics(e.message); }
    });
    $$("[data-rm]", box).forEach((b) => b.onclick = () => { S.Pics.remove(b.dataset.rm); renderPics(); });
  }
  function syncSetupControls() {
    const st = game.settings;
    const n = $("#nTeams"); if (n) n.textContent = st.maxTeams;
    $$(".seg", setupEl).forEach((seg) => {
      const k = seg.dataset.k;
      const val = k === "showScores" ? st[k] : (st[k] ? "1" : "0");
      $$("button", seg).forEach((b) => b.classList.toggle("on", b.dataset.v === val));
    });
  }
  function updateSetupConn() {
    const el = $("#setupConn"), dot = $("#setupDot"); if (!el) return;
    dot.className = "dot " + connState;
    el.innerHTML = connState === "online" ? `Buzzer server connected (${esc(brokerName)}). Quiz code <b>${esc(game.code)}</b>.`
      : connState === "failed" ? "Couldn’t reach a buzzer server. Try another, check the Wi-Fi, or set Buzzers to Off and run it on paper."
      : "Connecting to the buzzer server…";
  }
  function renderSetupQR() {
    const box = $("#remoteQR"); if (!box) return;
    if (connState !== "online") { box.innerHTML = '<p class="tiny">Waiting for connection</p>'; return; }
    box.innerHTML = qrSvg(remoteUrl());
    const l = $("#remoteLink"); if (l) l.textContent = remoteUrl();
  }

  /* ---------------- Entering the quiz ---------------- */
  function enterQuiz(resume) {
    document.body.classList.remove("in-setup");
    setupEl.innerHTML = "";
    Sound.on = game.settings.sound;
    fit();
    onSlide({ resume: !!resume });
  }

  function fit() {
    const w = window.innerWidth, h = window.innerHeight;
    const s = Math.min(w / 1920, h / 1080);
    stage.style.transform = `translate(${(w - 1920 * s) / 2}px, ${(h - 1080 * s) / 2}px) scale(${s})`;
  }
  window.addEventListener("resize", fit);

  /* ---------------- Navigation ---------------- */
  const REVEAL_KINDS = ["smash", "emoji", "pointless", "conundrum", "tiebreak", "answers", "vowels", "finale", "picture", "phrase", "sound"];
  function next() {
    if (!game || document.body.classList.contains("in-setup")) return;
    const s = cur();
    if (game.step < s.steps) {
      game.step++;
      if (REVEAL_KINDS.includes(s.kind)) {
        const isClue = s.kind === "vowels" && game.step % 2 === 0;
        if (s.kind === "finale") Sound.play(game.step >= s.steps ? "fanfare" : "reveal");
        else if (!isClue) Sound.play("reveal");
      }
      enterStep({});
    } else if (game.idx < slides.length - 1) {
      game.idx++; game.step = 0; onSlide({});
    }
  }
  function prev() {
    if (!game || document.body.classList.contains("in-setup")) return;
    if (game.step > 0) { game.step--; enterStep({ back: true }); }
    else if (game.idx > 0) { game.idx--; game.step = cur().steps; onSlide({ back: true }); }
  }
  function goTo(i) {
    if (isNaN(i) || i < 0 || i >= slides.length) return;
    game.idx = i; game.step = 0; onSlide({});
  }

  // Note what's about to close, so answers already on their way in still count.
  let openNow = [];
  function trackOpen() {
    const sc = scope(), open = sc ? sc.open : [], shut = openNow.filter((x) => !open.includes(x));
    if (shut.length) { lateIds = shut; lateUntil = Date.now() + 3500; }
    openNow = open;
  }

  function onSlide(opts) {
    stopTimer();
    buzz.open = false; buzz.order = []; buzz.locked = []; buzz.winner = null;
    if (game.idx > 0) game.started = true;
    renderSlide();
    enterStep(opts);
  }
  function enterStep(opts) {
    opts = opts || {};
    const s = cur();
    trackOpen(); markRevealed();
    if (overlay === "wrote") setOverlay(null);
    wroteIdx = null;
    applyStep();
    if (!opts.back && !opts.resume && S.isBuzzStep(s, game.step)) openBuzz(true);
    else { buzz.open = false; buzz.order = []; }
    if (s.timer && game.step === 0 && !opts.back && !opts.resume) startTimer(s.timer);
    else if (game.step > 0 || opts.back || opts.resume) stopTimer();
    if (s.kind === "finale" && game.step >= s.steps && game.teams.length && !opts.back) confetti();
    if (s.kind === "sound") { if (game.step === 0 && !opts.back && !opts.resume) setTimeout(playClip, 450); else pauseClip(); }
    renderBuzz();
    changed();
  }

  /* ---------------- Buzzers ---------------- */
  function openBuzz(quiet) {
    game.buzzSeq = (game.buzzSeq || 0) + 1;
    buzz = { open: true, id: game.buzzSeq, order: [], locked: [], winner: null };
    if (!quiet) toast("Buzzers open");
    renderBuzz(); changed();
  }
  function closeBuzz() { buzz.open = false; buzz.order = []; renderBuzz(); changed(); }
  function toggleBuzz() { if (buzz.open) closeBuzz(); else openBuzz(false); }
  function onBuzz(id, b) {
    if (!teamById(id) || !buzz.open || b !== buzz.id) return;
    if (buzz.locked.includes(id) || buzz.order.includes(id)) return;
    buzz.order.push(id);
    if (buzz.order.length === 1) { Sound.buzzer(teamById(id).snd); pauseTimer(); pauseClip(); }
    renderBuzz(); schedulePublish();
  }
  function correct(half) {
    const s = cur();
    const tid = buzz.order[0];
    if (!tid) { toast(buzz.open ? "Nobody has buzzed yet" : "Open the buzzers first, or add points in Scores"); return; }
    const pts = half ? (s.half || 1) : (s.points || 1);
    const t = teamById(tid);
    addScore(tid, pts, false);
    Sound.play("correct");
    toast("+" + pts + " " + t.name, t.color);
    buzz.open = false; buzz.winner = tid; buzz.order = [];
    if (game.step < s.steps) { game.step++; enterStep({ keepWinner: true }); buzz.winner = tid; schedulePublish(); }
    else { renderBuzz(); changed(); }
  }
  function wrong() {
    const tid = buzz.order[0];
    if (!tid) { toast("Nobody has buzzed yet"); return; }
    Sound.play("wrong");
    buzz.locked.push(tid); buzz.order.shift();
    const left = game.teams.filter((t) => !buzz.locked.includes(t.id));
    if (!left.length) { buzz.open = false; toast("Everyone’s locked out. Press Next to reveal."); }
    else if (!buzz.order.length) resumeTimer();
    renderBuzz(); changed();
  }
  function renderBuzz() {
    const ind = $("#buzzInd"), bb = $("#buzzBanner");
    const ans = buzz.order[0] ? teamById(buzz.order[0]) : null;
    const lockedNames = buzz.locked.map(teamById).filter(Boolean).map((t) => esc(t.name));
    if (buzz.open && !ans) {
      ind.className = "buzz-ind on";
      ind.innerHTML = `<span class="pulse"></span>Buzzers open${lockedNames.length ? `<small>Locked out: ${lockedNames.join(", ")}</small>` : ""}`;
    } else {
      const ty = ans ? "" : typedIndicator();
      ind.className = "buzz-ind" + (ty ? " on typed" : ""); ind.innerHTML = ty;
    }
    if (ans) {
      const then = buzz.order.slice(1).map(teamById).filter(Boolean).map((t) => esc(t.name)).join(", ");
      bb.innerHTML = `<div class="bb-inner" style="--c:${ans.color}"><p class="bb-l">${ans.snd != null && S.BUZZERS[ans.snd] ? S.BUZZERS[ans.snd].e + " " : ""}Buzzed first</p><p class="bb-name">${esc(ans.name)}</p>${then ? `<p class="bb-then">Then: ${then}</p>` : ""}</div>`;
      bb.classList.add("on");
    } else bb.classList.remove("on");
  }

  /* ---------------- Sound clips ---------------- */
  const clip = () => $("audio", slideHost);
  function playClip() {
    const a = clip();
    if (!a) { toast("No sound on this slide"); return; }
    try {
      a.currentTime = 0;
      const p = a.play();
      if (p && p.catch) p.catch(() => toast("Click the screen once, then press A"));
    } catch (e) {}
  }
  function pauseClip() { const a = clip(); if (a && !a.paused) a.pause(); }
  function wireClip() {
    const a = clip(); if (!a) return;
    const root = slideHost.firstElementChild;
    a.addEventListener("play", () => root.classList.add("playing"));
    a.addEventListener("pause", () => root.classList.remove("playing"));
    a.addEventListener("ended", () => root.classList.remove("playing"));
    a.addEventListener("error", () => toast("Couldn’t load this sound file"));
  }

  /* ---------------- Scores ---------------- */
  function addScore(id, d, fromPanel) {
    const t = teamById(id); if (!t) return;
    t.score = Math.max(-99, Math.min(999, t.score + d));
    if (fromPanel && overlay !== "panel") toast((d > 0 ? "+" : "") + d + " " + t.name, t.color);
    changed();
  }
  function ranked() {
    const arr = game.teams.slice().sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
    return arr.map((t) => ({ t, rank: 1 + arr.filter((o) => o.score > t.score).length, tied: arr.filter((o) => o.score === t.score).length > 1 }));
  }

  /* ---------------- Timer ---------------- */
  function startTimer(sec) { timer = { total: sec, left: sec, running: true, last: performance.now(), lastTick: -1 }; drawTimer(); requestAnimationFrame(tick); schedulePublish(); }
  function pauseTimer() { if (timer.running) { timer.running = false; drawTimer(); schedulePublish(); } }
  function resumeTimer() { if (!timer.running && timer.total && timer.left > 0) { timer.running = true; timer.last = performance.now(); requestAnimationFrame(tick); schedulePublish(); } }
  function stopTimer() { timer.running = false; timer.total = 0; timer.left = 0; drawTimer(); }
  function toggleTimer() {
    const s = cur(); if (!s || !s.timer) { toast("No clock on this slide"); return; }
    if (timer.running) pauseTimer(); else if (timer.total && timer.left > 0) resumeTimer(); else startTimer(s.timer);
  }
  function tick() {
    if (!timer.running) return;
    const now = performance.now();
    timer.left = Math.max(0, timer.left - (now - timer.last) / 1000); timer.last = now;
    const sec = Math.ceil(timer.left);
    if (sec <= 5 && sec > 0 && sec !== timer.lastTick) { timer.lastTick = sec; Sound.play("tick"); }
    if (timer.left <= 0) { timer.running = false; Sound.play("end"); schedulePublish(); }
    drawTimer();
    if (timer.running) requestAnimationFrame(tick);
  }
  function drawTimer() {
    const el = $(".timer", slideHost); if (!el) return;
    const f = timer.total ? timer.left / timer.total : 1;
    el.style.setProperty("--f", f.toFixed(4));
    el.classList.toggle("is-idle", !timer.total);
    el.classList.toggle("is-done", !!timer.total && timer.left <= 0);
    el.classList.toggle("is-paused", !!timer.total && !timer.running && timer.left > 0);
    const n = $(".timer-num", el); if (n) n.textContent = timer.total ? Math.ceil(timer.left) : "";
  }

  /* ---------------- Slide templates ---------------- */
  const ECG = (() => {
    let d = "M0 60";
    for (let x = 0; x < 1920; x += 320) d += ` L${x + 120} 60 L${x + 138} 46 L${x + 156} 60 L${x + 172} 60 L${x + 186} 8 L${x + 202} 108 L${x + 218} 60 L${x + 240} 60 L${x + 264} 38 L${x + 292} 60 L${x + 320} 60`;
    return d;
  })();
  function deco(theme) {
    switch (theme) {
      case "studio": return '<div class="bulbs top" aria-hidden="true"></div><div class="bulbs bottom" aria-hidden="true"></div>';
      case "rapid": return `<svg class="ecg" viewBox="0 0 1920 120" preserveAspectRatio="none" aria-hidden="true"><path d="${ECG}"/></svg><div class="scan" aria-hidden="true"></div>`;
      case "smash": return '<div class="halftone" aria-hidden="true"></div>';
      case "stage": return '<div class="spot l" aria-hidden="true"></div><div class="spot r" aria-hidden="true"></div><div class="floor" aria-hidden="true"></div>';
      case "telegram": return '<div class="tg-band" aria-hidden="true"><span>TELEGRAM</span><span>VOWELS WITHHELD BY ORDER OF THE QUIZMASTER</span></div>';
      case "theatre": return '<div class="orn" aria-hidden="true"></div>';
      case "chalk": return '<div class="board-frame" aria-hidden="true"></div>';
      case "tiles": return '<div class="felt" aria-hidden="true"></div>';
      case "booth": return '<div class="curtain" aria-hidden="true"></div><div class="sprockets l" aria-hidden="true"></div><div class="sprockets r" aria-hidden="true"></div>';
      case "bubble": return '<div class="stripes" aria-hidden="true"></div>';
      case "scrubs": return '<div class="lamp" aria-hidden="true"></div>';
    }
    return "";
  }
  const timerBar = () => '<div class="timer timer-bar is-idle"><div class="timer-track"><div class="timer-fill"></div></div><span class="timer-num"></span></div>';
  function roman(n) {
    const m = [[10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]]; let s = "";
    m.forEach(([v, r]) => { while (n >= v) { s += r; n -= v; } }); return s;
  }

  // One side of an Answer Smash: a picture if there is one, otherwise the written clue.
  function smashCard(d, n) {
    const text = n === 1 ? d.c1 : d.c2, src = d.pic && d.pic.on === n ? S.Pics.url(d.pic) : "";
    return `<div class="card c${n}${src ? " has-pic" : ""}"><p class="tag">Clue ${n}</p>${src ? `<div class="pic"><img src="${esc(src)}" alt="Picture clue"></div>` : ""}<p class="clue">${esc(text)}</p></div>`;
  }

  function tpl(s) {
    switch (s.kind) {
      case "lobby": return `
        <div class="slide theme-studio kind-lobby">${deco("studio")}
          <div class="lobby-left">
            <p class="eyebrow">${esc(Q.eyebrow)}</p>
            <h1 class="mega">${esc(Q.title)}</h1>
            <p class="lede">${esc(Q.tagline)}</p>
            <div class="slots" id="slots"></div>
          </div>
          <div class="lobby-right">
            <div class="qr-card"><div class="qr" id="lobbyQR"></div></div>
            <p class="qr-cap">Scan to join with your team</p>
            <p class="qr-code">${esc(game.code)}</p>
            <p class="qr-url">or go to <b>${esc(joinBase())}</b></p>
          </div>
        </div>`;
      case "rules": {
        const on = game.settings.buzzersOn, ty = S.typing(game.settings);
        const rows = S.rounds(Q).map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.show)}</td><td>${esc(r.name.replace("Specialist Subject: ", ""))}</td><td>${r.kind === "buzz" && on ? "Buzzer" : ty ? "Type" : "Paper"}</td><td>${esc(r.scoring.replace(", 1 for half", ""))}</td></tr>`).join("");
        return `
        <div class="slide theme-studio light kind-rules">
          <p class="eyebrow">Before we start</p>
          <h2 class="h2">How it works</h2>
          <div class="rules-cols">
            <div class="rules-list">
              <p>Teams of 3 to 5. ${on && ty ? "One phone per team does the buzzing and the typing." : on ? "One phone per team is your buzzer." : ty ? "One phone per team for your answers." : "One answer sheet per team."}</p>
              ${on ? "<p><b>Buzzer rounds:</b> first team to buzz answers. Get it wrong and you’re locked out for that question.</p>" : ""}
              ${ty ? "<p><b>Typing rounds:</b> type your answers on the team phone. You can change them until the answers go up. Typos are fine. So is American spelling, though we will notice.</p>" : `<p><b>Paper rounds:</b> write it down, swap sheets with the team next door, and mark the way you’d want to be judged at M&amp;M.</p>`}
              <p>There’s a bonus point for the best bowel-based team name. No other phones, unless you’re on call, in which case sorry.</p>
            </div>
            <table class="rounds"><thead><tr><th>#</th><th>Show</th><th>Round</th><th>How</th><th>Scoring</th></tr></thead><tbody>${rows}</tbody></table>
          </div>
        </div>`;
      }
      case "title": {
        const r = s.round;
        const ex = r.example ? `<div class="example">${r.example.pic ? `<img src="${esc(S.Pics.url(r.example.pic))}" alt="">` : ""}<div><p class="ex-l">For example</p><p class="ex-p">${r.example.pic ? "+ “" + esc(r.example.clue) + "”" : esc(r.example.parts)}</p><p class="ex-a">${esc(r.example.a)}</p></div></div>` : "";
        return `
        <div class="slide theme-${r.theme} kind-title">${deco(r.theme)}
          <div class="title-wrap">
            <p class="eyebrow">Round ${s.roundNo} of ${S.rounds(Q).length} · ${s.mode === "buzz" ? "Buzzer round" : s.mode === "type" ? "Typing round" : "Paper round"}</p>
            <h1 class="show">${esc(r.show)}</h1>
            <p class="sub">${esc(r.name)}</p>
            <p class="blurb">${esc(r.blurb)}</p>
            <p class="scoring">${esc(r.scoring)}${s.mode === "buzz" ? ". First to buzz answers; a wrong answer locks you out." : s.mode === "type" ? ". Type your answers on the team phone." : ". Write your answers down."}</p>
            ${ex}
          </div>
        </div>`;
      }
      case "q": {
        const r = s.round, d = s.data;
        const num = r.theme === "theatre" ? roman(s.qn) : String(s.qn).padStart(2, "0");
        return `
        <div class="slide theme-${r.theme} kind-q">${deco(r.theme)}
          <p class="eyebrow">${esc(r.show)} · Question ${s.qn} of ${s.of}</p>
          <div class="q-body"><p class="qnum">${num}</p><p class="qtext">${esc(d.q)}</p></div>
          ${timerBar()}
        </div>`;
      }
      case "answers": {
        const r = s.round;
        const items = r.questions.map((q, i) => `
          <div class="ans" data-i="${i}"><span class="ans-n">${r.theme === "theatre" ? roman(i + 1) : i + 1}</span>
            <div class="ans-t"><p class="ans-a">${esc(q.a)}<span class="who" data-who="${s.mode === "type" ? r.id + "-q" + (i + 1) : ""}"></span></p>${q.x ? `<p class="ans-x">${esc(q.x)}</p>` : ""}</div></div>`).join("");
        return `
        <div class="slide theme-${r.theme} kind-answers">${deco(r.theme)}
          <p class="eyebrow">${esc(r.show)}</p>
          <h2 class="h2">Answers</h2>
          <div class="ans-grid">${items}</div>
        </div>`;
      }
      case "smash": {
        const d = s.data;
        return `
        <div class="slide theme-smash kind-smash">${deco("smash")}
          <p class="eyebrow">Answer Smash · ${s.qn} of ${s.of}</p>
          <div class="smash-row">
            ${smashCard(d, 1)}
            <div class="plus" aria-hidden="true"><span>+</span></div>
            ${smashCard(d, 2)}
          </div>
          <div class="smash-answer reveal"><div class="burst" aria-hidden="true"></div><p class="parts">${esc(d.parts)}</p><p class="big">${esc(d.a)}</p></div>
          ${timerBar()}
        </div>`;
      }
      case "emoji": {
        const d = s.data;
        return `
        <div class="slide theme-stage kind-emoji">${deco("stage")}
          <p class="eyebrow">Say what you see · ${s.qn} of ${s.of}</p>
          <div class="podium-wrap">
            <p class="emoji${d.colon ? " colon" : ""}" role="img" aria-label="Picture puzzle">${esc(d.e)}${d.suffix ? `<span class="suffix">${esc(d.suffix)}</span>` : ""}</p>
            <div class="podium" aria-hidden="true"></div>
          </div>
          <div class="marquee reveal"><p class="big">${esc(d.a)}</p><p class="x">${esc(d.x)}</p></div>
          ${timerBar()}
        </div>`;
      }
      case "vowels": {
        const d = s.data;
        const rows = d.clues.map((c, i) => `
          <div class="tg-row" data-i="${i}">
            <p class="tg-clue">${esc(c.c)}<span class="stop">STOP</span></p>
            <p class="tg-ans">${esc(c.a)}${c.x ? ` <span class="tg-x">${esc(c.x)}</span>` : ""}</p>
          </div>`).join("");
        return `
        <div class="slide theme-telegram kind-vowels">${deco("telegram")}
          <div class="tg-sheet">
            <p class="tg-meta">Message ${s.qn} of ${s.of} · Priority: festive</p>
            <p class="tg-re">RE: ${esc(d.cat)}</p>
            <div class="tg-lines">${rows}</div>
          </div>
        </div>`;
      }
      case "pointless": {
        const d = s.data;
        return `
        <div class="slide theme-chalk kind-pointless">${deco("chalk")}
          <p class="eyebrow">The room is your 100 · ${s.qn} of ${s.of}</p>
          <p class="chalk-q">${esc(d.q)}</p>
          <p class="chalk-rule">One answer per team. 3 points if nobody else has it, 1 if another team does, 0 if it’s wrong.</p>
          <div class="chalk-list reveal">${d.answers.map((a) => `<span class="chalk-item">${esc(a)}<span class="who" data-who="${s.mode === "type" ? s.round.id + "-q" + s.qn : ""}" data-key="${esc(a)}"></span></span>`).join("")}</div>
          <p class="chalk-note reveal">${esc(d.note)}</p>
          ${timerBar()}
        </div>`;
      }
      case "conundrum": {
        const d = s.data;
        const tiles = (w) => w.split("").map((ch, i) => `<span class="tile" style="--i:${i}">${esc(ch)}</span>`).join("");
        return `
        <div class="slide theme-tiles kind-conundrum">${deco("tiles")}
          <p class="eyebrow">Conundrum · ${s.qn} of ${s.of}</p>
          <div class="ring timer is-idle"><svg viewBox="0 0 160 160" aria-hidden="true"><circle class="ring-bg" cx="80" cy="80" r="70"/><circle class="ring-fg" cx="80" cy="80" r="70"/></svg><span class="timer-num"></span></div>
          <div class="cd-body">
            <p class="cd-label">Unscramble</p>
            <div class="tiles scrambled">${tiles(d.s)}</div>
            <p class="cd-hint">Hint: ${esc(d.hint)}</p>
            <div class="tiles answer reveal">${tiles(d.a)}</div>
          </div>
        </div>`;
      }
      case "picture": {
        const d = s.data, r = s.round;
        return `
        <div class="slide theme-booth kind-picture">${deco("booth")}
          <p class="eyebrow">${esc(r.prompt || r.show)} · ${s.qn} of ${s.of}</p>
          <div class="pic-wrap">
            <figure class="polaroid">${S.Pics.url(d) ? `<img src="${esc(S.Pics.url(d))}" alt="Picture puzzle ${s.qn}">` : '<div class="no-pic">Add this photo on the setup page</div>'}
              <figcaption class="pic-cap"><span class="reveal">${esc(d.a)}${d.x ? `<small>${esc(d.x)}</small>` : ""}</span></figcaption></figure>
          </div>
          ${timerBar()}
        </div>`;
      }
      case "phrase": {
        const d = s.data, r = s.round;
        return `
        <div class="slide theme-bubble kind-phrase">${deco("bubble")}
          <p class="eyebrow">${esc(r.prompt || r.show)} · ${s.qn} of ${s.of}</p>
          <div class="bubble-wrap"><div class="bubble"><p class="said">“${esc(d.p)}”</p></div></div>
          <div class="nametag reveal"><p class="nt-top">Said by</p><p class="nt-name">${esc(d.a)}</p>${d.x ? `<p class="nt-x">${esc(d.x)}</p>` : ""}</div>
          ${timerBar()}
        </div>`;
      }
      case "sound": {
        const d = s.data, r = s.round;
        const bars = Array.from({ length: 28 }, (_, i) => `<span style="--i:${i}"></span>`).join("");
        return `
        <div class="slide theme-scrubs kind-sound">${deco("scrubs")}
          <p class="eyebrow">${esc(r.prompt || r.show)} · ${s.qn} of ${s.of}</p>
          <div class="snd-body"><div class="eq" aria-hidden="true">${bars}</div><p class="snd-label">Listen…</p></div>
          <div class="snd-answer reveal">${d.img ? `<img src="${esc(d.img)}" alt="">` : ""}<div><p class="big">${esc(d.a)}</p>${d.x ? `<p class="x">${esc(d.x)}</p>` : ""}</div></div>
          <audio preload="auto" src="${esc(d.audio)}"></audio>
          ${timerBar()}
        </div>`;
      }
      case "roundEnd": return `
        <div class="slide theme-studio kind-roundEnd">${deco("studio")}
          <p class="eyebrow">End of round ${s.roundNo} of ${S.rounds(Q).length}</p>
          <h2 class="h2">That’s ${esc(s.round.show)} done</h2>
          <div class="board" id="board"></div>
        </div>`;
      case "tiebreak": return `
        <div class="slide theme-studio kind-tiebreak">${deco("studio")}
          <p class="eyebrow">Tiebreaker · closest wins</p>
          <p class="tb-q">${esc(Q.tiebreak.q)}</p>
          <div class="tb-a reveal"><p class="tb-num">${esc(Q.tiebreak.a)}</p><p class="tb-x">${esc(Q.tiebreak.x)}</p></div>
        </div>`;
      case "finale": return `
        <div class="slide theme-studio kind-finale">${deco("studio")}
          <p class="eyebrow">Scores on the doors</p>
          <h2 class="h2 fin-title"><span class="t1">Final scores</span><span class="t2">${esc(Q.finale.title)}</span></h2>
          <div class="fin-rows" id="finRows"></div>
          <div class="fin-end"><p class="fin-line">${esc(Q.finale.line)}</p><p class="fin-joke">${esc(Q.finale.joke)}</p></div>
        </div>`;
    }
    return '<div class="slide theme-studio"></div>';
  }

  function renderSlide() {
    const s = cur();
    slideHost.innerHTML = tpl(s);
    stage.dataset.theme = s.theme || "studio"; stage.dataset.kind = s.kind;
    if (s.kind === "lobby") { renderLobbyQR(); renderSlots(); }
    if (s.kind === "sound") wireClip();
    // If a picture won't load, fall back to the written clue.
    $$(".card.has-pic img", slideHost).forEach((im) => im.addEventListener("error", () => im.closest(".card").classList.remove("has-pic")));
    drawTimer();
    updateBar();
  }
  function renderLobbyQR() {
    const box = $("#lobbyQR"); if (!box) return;
    if (connState !== "online" && !S.override) {
      box.innerHTML = connState === "failed"
        ? '<p class="qr-wait">Buzzers can’t connect on this network. Open ⚙ to try again, or turn buzzers off.</p>'
        : '<p class="qr-wait">Connecting the buzzers…</p>';
      return;
    }
    box.innerHTML = qrSvg(joinUrl());
    const code = $(".qr-code", slideHost); if (code) code.textContent = game.code;
  }
  function renderSlots() {
    const box = $("#slots"); if (!box) return;
    const n = Math.max(game.settings.maxTeams, game.teams.length);
    let h = "";
    for (let i = 0; i < n; i++) {
      const t = game.teams[i];
      h += t ? `<div class="slot in" style="--c:${t.color}"><span class="chip"></span><span class="nm">${esc(t.name)}</span>${t.phone && game.settings.buzzersOn && S.BUZZERS[t.snd] ? `<span class="bz" title="${esc(S.BUZZERS[t.snd].name)}">${S.BUZZERS[t.snd].e}</span>` : ""}${t.phone ? `<i class="dot ${isOnline(t) ? "online" : "offline"}"></i>` : ""}</div>`
             : `<div class="slot"><span class="nm">Waiting for a team…</span></div>`;
    }
    box.className = "slots" + (n > 8 ? " many" : "");
    box.innerHTML = h;
  }
  function renderBoard() {
    const box = $("#board"); if (!box) return;
    const s = cur();
    if (!live()) {
      box.innerHTML = `<div class="vault"><p class="vault-big">Scores are locked away until the end.</p>${s.mode === "paper" ? '<p class="vault-small">Quizmaster: add this round’s points in Scores before moving on.</p>' : ""}</div>`;
      return;
    }
    if (!game.teams.length) { box.innerHTML = '<div class="vault"><p class="vault-big">No teams yet.</p></div>'; return; }
    const r = ranked(); const max = Math.max(1, ...game.teams.map((t) => t.score));
    box.innerHTML = `<div class="bd-rows${r.length > 8 ? " many" : ""}">` + r.map((x) => `
      <div class="bd-row" style="--c:${x.t.color}"><span class="bd-rank">${x.tied ? "=" : ""}${S.ordinal(x.rank)}</span><span class="bd-name">${esc(x.t.name)}</span>
        <span class="bd-bar"><span style="width:${Math.max(2, (x.t.score / max) * 100)}%"></span></span><span class="bd-score">${x.t.score}</span></div>`).join("") + "</div>" +
      (s.mode === "paper" ? '<p class="vault-small">Quizmaster: add this round’s points in Scores, and the board updates live.</p>'
        : s.mode === "type" && game.teams.some((t) => !t.phone) ? '<p class="vault-small">Quizmaster: teams without a phone need their points adding in Scores.</p>' : "");
  }
  function renderFinale() {
    const box = $("#finRows"); if (!box) return;
    const r = ranked();
    box.className = "fin-rows" + (r.length > 8 ? " many" : "");
    box.innerHTML = r.map((x, i) => `
      <div class="fin-row${x.rank === 1 ? " gold" : ""}" data-i="${i}" style="--c:${x.t.color}">
        <span class="fin-rank">${x.tied ? "=" : ""}${S.ordinal(x.rank)}</span><span class="chip"></span>
        <span class="fin-name">${esc(x.t.name)}</span><span class="fin-score">${x.t.score}</span></div>`).join("") ||
      '<p class="vault-big">No teams joined.</p>';
    applyFinale();
  }
  function applyFinale() {
    const root = slideHost.firstElementChild; const s = cur();
    const rows = $$(".fin-row", root); const n = rows.length; const st = game.step;
    rows.forEach((el) => el.classList.toggle("shown", +el.dataset.i >= n - st));
    root.classList.toggle("won", n > 0 && st >= s.steps);
  }
  function applyStep() {
    const s = cur(), st = game.step, root = slideHost.firstElementChild;
    if (!root) return;
    root.dataset.step = st;
    root.classList.toggle("is-revealed", st > 0 && ["smash", "emoji", "pointless", "conundrum", "tiebreak", "picture", "phrase", "sound"].includes(s.kind));
    if (s.kind === "answers") $$(".ans", root).forEach((el, i) => el.classList.toggle("shown", i < st));
    if (s.kind === "vowels") $$(".tg-row", root).forEach((el, i) => {
      el.classList.toggle("shown", Math.floor(st / 2) >= i);
      el.classList.toggle("answered", st >= 2 * i + 1);
      el.classList.toggle("current", Math.floor(st / 2) === i && st < 2 * i + 1);
    });
    if (s.kind === "finale") renderFinale();
    renderWho();
  }

  function updateDynamic() {
    const s = cur(); if (!s || document.body.classList.contains("in-setup")) return;
    if (s.kind === "lobby") renderSlots();
    if (s.kind === "roundEnd") renderBoard();
    if (s.kind === "finale") renderFinale();
    renderWho();
    refreshOverlay();
    updateBar();
  }

  /* ---------------- Overlays ---------------- */
  function setOverlay(name) {
    if (name === "wrote" && overlay !== "wrote") { const sc = scope(); if (!sc || !sc.revealed.length) { toast(sc ? "Reveal an answer first" : "No typed answers on this slide"); return; } }
    if (name === "panel") panelSnap = Object.fromEntries(game.teams.map((t) => [t.id, t.score]));
    overlay = overlay === name ? null : name;
    renderOverlay(); schedulePublish();
  }
  function renderOverlay() {
    const o = $("#ovl");
    o.className = "ovl" + (overlay ? " on ovl-" + overlay : "");
    if (!overlay) { o.innerHTML = ""; return; }
    if (overlay === "panel") o.innerHTML = panelHtml();
    else if (overlay === "qr") o.innerHTML = `
      <div class="ov-box qr-ovl">
        <div class="qr-card big">${connState === "online" || S.override ? qrSvg(joinUrl()) : "<p>Not connected</p>"}</div>
        <div class="qr-text"><p class="eyebrow">Join the quiz</p><p class="qr-code-big">${esc(game.code)}</p>
          <p class="qr-how">Scan with your phone camera, or go to<br><b>${esc(joinBase())}</b><br>and type the code.</p>
          <button class="btn" data-act="close">Close</button></div>
      </div>`;
    else if (overlay === "board") o.innerHTML = `<div class="ov-box board-ovl"><p class="eyebrow">Scoreboard</p><div class="board" id="ovBoard"></div><button class="btn" data-act="close">Close</button></div>`;
    else if (overlay === "wrote") o.innerHTML = '<div class="ov-box wrote" id="wroteBox"></div>';
    else if (overlay === "help") o.innerHTML = `
      <div class="ov-box help-ovl"><p class="eyebrow">Keyboard shortcuts</p>
        <table class="keys">
          <tr><td>→ Space PageDown</td><td>Next (reveal, then next slide)</td></tr>
          <tr><td>← PageUp</td><td>Back</td></tr>
          <tr><td>B</td><td>Open or close buzzers</td></tr>
          <tr><td>C / H / X</td><td>Correct / half marks / wrong for the team that buzzed</td></tr>
          <tr><td>T</td><td>Start, pause or restart the clock</td></tr>
          <tr><td>A</td><td>Play the sound again (noises round)</td></tr>
          <tr><td>W</td><td>Show what everyone wrote (typing rounds)</td></tr>
          <tr><td>P</td><td>Scores: add points, add or remove teams</td></tr>
          <tr><td>S</td><td>Scoreboard</td></tr>
          <tr><td>Q</td><td>Join QR code</td></tr>
          <tr><td>M</td><td>Sound on or off</td></tr>
          <tr><td>F</td><td>Full screen</td></tr>
        </table><p class="tiny">Presentation clickers work too: they send PageUp and PageDown.</p>
        <button class="btn" data-act="close">Close</button></div>`;
    else if (overlay === "settings") o.innerHTML = settingsHtml();
    refreshOverlay();
  }
  function refreshOverlay() {
    if (overlay === "panel") { const l = $(".pr-list"); if (l) l.outerHTML = panelList(); }
    if (overlay === "wrote") { const b = $("#wroteBox"); if (b) b.innerHTML = wroteHtml(); }
    if (overlay === "board") {
      const b = $("#ovBoard"); if (!b) return;
      if (!live()) { b.innerHTML = '<div class="vault"><p class="vault-big">Scores are hidden until the end.</p><p class="vault-small">The quizmaster remote shows the totals.</p></div>'; return; }
      const r = ranked(); const max = Math.max(1, ...game.teams.map((t) => t.score));
      b.innerHTML = `<div class="bd-rows${r.length > 8 ? " many" : ""}">` + r.map((x) => `<div class="bd-row" style="--c:${x.t.color}"><span class="bd-rank">${x.tied ? "=" : ""}${S.ordinal(x.rank)}</span><span class="bd-name">${esc(x.t.name)}</span><span class="bd-bar"><span style="width:${Math.max(2, (x.t.score / max) * 100)}%"></span></span><span class="bd-score">${x.t.score}</span></div>`).join("") + "</div>";
    }
  }
  function wroteHtml() {
    const sc = scope(); if (!sc || !sc.revealed.length) return "";
    const rv = sc.revealed, i = wroteIdx == null ? rv.length - 1 : Math.max(0, Math.min(rv.length - 1, wroteIdx));
    const item = sc.items.find((x) => x.id === rv[i]), r = resultsFor(item), ts = phoneTeams();
    const rows = ts.map((t) => { const x = r[t.id];
      return `<div class="wr-row ${x.ok ? "ok" : "no"}" style="--c:${t.color}"><span class="chip"></span><span class="wr-team">${esc(t.name)}</span>
        <span class="wr-text">${x.x.trim() ? esc(x.x) : '<em>left it blank</em>'}</span>${item.list && live() ? `<span class="wr-pts">${x.pts}</span>` : ""}
        <button data-act="flip" data-id="${esc(t.id)}" data-aid="${esc(item.id)}" data-v="${x.ok ? 0 : 1}" title="Click to change the mark">${x.ok ? "✓" : "✗"}</button></div>`; }).join("");
    return `<p class="eyebrow">What everyone wrote · Question ${item.n}</p>
      <p class="wr-q">${esc(item.q)}</p>${item.a ? `<p class="wr-a">${esc(item.a)}</p>` : ""}
      <div class="wr-rows${ts.length > 6 ? " two" : ""}">${rows || '<p class="empty">No teams with phones.</p>'}</div>
      <div class="wr-foot">${rv.length > 1 ? `<button class="btn" data-act="wprev"${i === 0 ? " disabled" : ""}>‹ Previous</button><button class="btn" data-act="wnext"${i === rv.length - 1 ? " disabled" : ""}>Next ›</button>` : ""}<button class="btn" data-act="close">Close</button></div>`;
  }
  function panelList() {
    const lv = live();
    const rows = game.teams.map((t) => {
      const delta = t.score - (panelSnap[t.id] == null ? 0 : panelSnap[t.id]);
      return `<div class="pr" data-id="${esc(t.id)}"><span class="chip" style="background:${t.color}"></span>
        <button class="pr-name" data-act="rename" title="Rename">${esc(t.name)}</button>
        ${t.phone && S.BUZZERS[t.snd] ? `<button class="pr-snd" data-act="swapsound" title="${esc(S.BUZZERS[t.snd].name)}. Click for a different sound">${S.BUZZERS[t.snd].e}</button>` : ""}
        <span class="pr-score">${lv ? t.score : (delta ? (delta > 0 ? "+" : "") + delta : "")}</span>
        <span class="pr-btns"><button data-d="-1">−1</button><button data-d="1">+1</button><button data-d="2">+2</button><button data-d="3">+3</button></span>
        <button class="pr-x" data-act="remove" title="Remove team" aria-label="Remove ${esc(t.name)}">×</button></div>`;
    }).join("");
    return `<div class="pr-list${game.teams.length > 6 ? " two" : ""}">${rows || '<p class="empty">No teams yet.</p>'}</div>`;
  }
  function panelHtml() {
    return `<div class="ov-box panel">
      <div class="panel-head"><div><p class="eyebrow">Scores</p><p class="tiny">${live() ? "Totals are showing." : "Hidden mode: only the points you add now are shown here."}</p></div><button class="btn" data-act="close">Done</button></div>
      ${panelList()}
      <form class="pr-add" id="addForm"><input id="addName" maxlength="24" placeholder="Add a team without a phone" autocomplete="off"><button class="btn" type="submit">Add team</button></form>
    </div>`;
  }
  function settingsHtml() {
    const st = game.settings;
    return `<div class="ov-box settings">
      <p class="eyebrow">Settings</p>
      <div class="set-row"><span>Buzzers on phones</span><div class="seg" data-k="buzzersOn"><button data-v="1" class="${st.buzzersOn ? "on" : ""}">On</button><button data-v="0" class="${!st.buzzersOn ? "on" : ""}">Off</button></div></div>
      <div class="set-row"><span>Written rounds</span><div class="seg" data-k="typing"><button data-v="1" class="${S.typing(st) ? "on" : ""}">Type on phones</button><button data-v="0" class="${!S.typing(st) ? "on" : ""}">Use paper</button></div></div>
      <div class="set-row"><span>Scores</span><div class="seg" data-k="showScores"><button data-v="live" class="${st.showScores === "live" ? "on" : ""}">Show as we go</button><button data-v="end" class="${st.showScores === "end" ? "on" : ""}">Hide until the end</button></div></div>
      <div class="set-row"><span>Buzzer sounds</span><div class="seg" data-k="phoneSound"><button data-v="1" class="${st.phoneSound ? "on" : ""}">Screen and phones</button><button data-v="0" class="${!st.phoneSound ? "on" : ""}">Screen only</button></div></div>
      <div class="set-row"><span>Sound</span><div class="seg" data-k="sound"><button data-v="1" class="${st.sound ? "on" : ""}">On</button><button data-v="0" class="${!st.sound ? "on" : ""}">Off</button></div></div>
      <div class="set-row"><span>Team spaces</span><div class="stepper"><button data-d="-1">−</button><span>${st.maxTeams}</span><button data-d="1">+</button></div></div>
      <div class="set-row"><span>Connection: ${esc(connState === "online" ? brokerName : connState)}</span><button class="btn" data-act="reconnect">Reconnect</button></div>
      <details class="remote-reveal"><summary>Show my quizmaster remote QR</summary><div class="remote-qr">${connState === "online" || S.override ? qrSvg(remoteUrl()) : ""}</div></details>
      <div class="set-row"><button class="btn danger" data-act="endquiz">End quiz and clear everything</button><button class="btn" data-act="close">Close</button></div>
    </div>`;
  }

  $("#ovl").addEventListener("click", (e) => {
    const btn = e.target.closest("button"); if (!btn) return;
    const act = btn.dataset.act;
    if (act === "close") { setOverlay(null); return; }
    if (overlay === "wrote") {
      if (act === "flip") { setMark(btn.dataset.aid, btn.dataset.id, btn.dataset.v === "1"); return; }
      const n = scope().revealed.length;
      if (act === "wprev" || act === "wnext") { wroteIdx = Math.max(0, Math.min(n - 1, (wroteIdx == null ? n - 1 : wroteIdx) + (act === "wnext" ? 1 : -1))); refreshOverlay(); return; }
    }
    if (overlay === "panel") {
      const row = btn.closest(".pr"); const id = row && row.dataset.id;
      if (btn.dataset.d && id) { addScore(id, +btn.dataset.d, true); return; }
      if (act === "remove" && id) { const t = teamById(id); if (t && confirm("Remove " + t.name + "?")) { game.teams = game.teams.filter((x) => x.id !== id); rebuild(); changed(); } return; }
      if (act === "swapsound" && id) { const t = teamById(id); t.snd = freeSound(game.teams); Sound.unlock(); Sound.buzzer(t.snd); changed(); return; }
      if (act === "rename" && id) { const t = teamById(id); const n = cleanName(prompt("Team name", t.name)); if (n) { t.name = uniqueName(n, id); changed(); } return; }
    }
    if (overlay === "settings") {
      const seg = btn.closest(".seg");
      if (seg) {
        const k = seg.dataset.k, v = btn.dataset.v;
        game.settings[k] = k === "showScores" ? v : v === "1";
        if (k === "sound") Sound.on = game.settings.sound;
        if (k === "buzzersOn" || k === "typing") { const keep = game.idx; rebuild(); game.idx = keep; renderSlide(); trackOpen(); applyStep(); renderBuzz(); }
        renderOverlay(); changed(); return;
      }
      if (btn.dataset.d) { game.settings.maxTeams = Math.max(Math.max(2, game.teams.length), Math.min(12, game.settings.maxTeams + +btn.dataset.d)); renderOverlay(); changed(); return; }
      if (act === "reconnect") { connectNet(); return; }
      if (act === "endquiz") {
        if (!confirm("End the quiz and clear all teams and scores from this computer?")) return;
        try { if (conn && conn.connected) { conn.pub(P() + "s", null, { retain: true }); conn.pub(P() + "r/" + game.key, null, { retain: true }); } } catch (e) {}
        try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
        setTimeout(() => location.reload(), 300); return;
      }
    }
  });
  $("#ovl").addEventListener("submit", (e) => {
    e.preventDefault();
    const inp = $("#addName"); const n = cleanName(inp.value); if (!n) return;
    game.teams.push({ id: "m_" + S.rand(8), name: uniqueName(n, null), color: nextColor(), score: 0, phone: false });
    if (game.teams.length > game.settings.maxTeams) game.settings.maxTeams = game.teams.length;
    inp.value = ""; rebuild(); changed();
  });

  /* ---------------- Toast and confetti ---------------- */
  let toastT = null;
  function toast(text, color) {
    const t = $("#toast"); t.textContent = text;
    t.style.setProperty("--c", color || "#E8B53A");
    t.classList.remove("on"); void t.offsetWidth; t.classList.add("on");
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), 2200);
  }
  function confetti() {
    const cv = $("#confetti"), ctx = cv.getContext("2d");
    const cols = ["#E8B53A", "#F0716B", "#FBF7EE", "#5BB8EA", "#7FD48C"];
    const ps = Array.from({ length: 220 }, () => ({ x: Math.random() * 1920, y: -50 - Math.random() * 600, vx: (Math.random() - 0.5) * 4, vy: 3 + Math.random() * 5, r: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.3, w: 10 + Math.random() * 12, h: 6 + Math.random() * 8, c: cols[(Math.random() * cols.length) | 0] }));
    const t0 = performance.now();
    (function frame(now) {
      ctx.clearRect(0, 0, 1920, 1080);
      ps.forEach((p) => { p.x += p.vx; p.y += p.vy; p.r += p.vr; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore(); });
      if (now - t0 < 5000) requestAnimationFrame(frame); else ctx.clearRect(0, 0, 1920, 1080);
    })(t0);
  }

  /* ---------------- Control bar and keys ---------------- */
  function updateBar() {
    const wb = $("#wroteBtn"); if (wb && game && slides.length) wb.hidden = !(cur().mode === "type" && cur().kind !== "title");
    const d = $("#connDot"), t = $("#connText"), p = $("#slidePos");
    if (d) d.className = "dot " + connState;
    if (t && game) {
      const phones = game.teams.filter((x) => x.phone);
      t.textContent = connState === "online" ? `${phones.filter(isOnline).length}/${phones.length} phones` : connState === "failed" ? "Buzzers offline" : "Connecting…";
    }
    if (p && game && slides.length) p.textContent = `${game.idx + 1}/${slides.length} · ${cur().label}`;
  }
  setInterval(() => { if (game && !document.body.classList.contains("in-setup")) { updateBar(); if (cur().kind === "lobby") renderSlots(); } }, 5000);
  setInterval(() => { if (game && conn && conn.connected) publishNow(); }, 20000);

  $("#bar").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    act(b.dataset.act); b.blur();
  });
  function act(a) {
    Sound.unlock();
    switch (a) {
      case "next": next(); break; case "prev": prev(); break;
      case "buzz": toggleBuzz(); break; case "correct": correct(false); break; case "half": correct(true); break; case "wrong": wrong(); break;
      case "timer": toggleTimer(); break; case "panel": setOverlay("panel"); break; case "board": setOverlay("board"); break;
      case "qr": setOverlay("qr"); break; case "settings": setOverlay("settings"); break; case "help": setOverlay("help"); break;
      case "sound": playClip(); break; case "wrote": setOverlay("wrote"); break;
      case "full": if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {}); break;
      case "mute": game.settings.sound = !game.settings.sound; Sound.on = game.settings.sound; toast(Sound.on ? "Sound on" : "Sound off"); changed(); break;
    }
  }
  document.addEventListener("keydown", (e) => {
    if (!game || document.body.classList.contains("in-setup")) return;
    if (e.target.closest("input, textarea, select")) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;
    const map = { ArrowRight: "next", " ": "next", PageDown: "next", Enter: "next", ArrowLeft: "prev", PageUp: "prev",
      b: "buzz", c: "correct", h: "half", x: "wrong", t: "timer", p: "panel", s: "board", w: "wrote", q: "qr", f: "full", m: "mute", a: "sound", "?": "help" };
    const a = map[k] || map[k.toLowerCase()];
    if (k === "Escape") { if (overlay) setOverlay(null); return; }
    if (!a) return;
    e.preventDefault(); act(a);
  });
  let idleT = null;
  document.addEventListener("mousemove", () => {
    document.body.classList.remove("idle"); clearTimeout(idleT);
    idleT = setTimeout(() => document.body.classList.add("idle"), 2500);
  });
  // Any tap, click or key keeps the sound awake. If the browser has blocked it, say so on screen.
  ["pointerdown", "pointerup", "click", "keydown"].forEach((ev) => document.addEventListener(ev, () => Sound.unlock(), true));
  function soundWarning() {
    $("#soundOff").hidden = !(game && Sound.on && !Sound.ready() && !document.body.classList.contains("in-setup"));
  }
  Sound.onchange = soundWarning;
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && Sound.ctx) Sound.unlock(); });
  setInterval(() => { if (Sound.ctx && !Sound.ready()) Sound.unlock(); soundWarning(); }, 1500);

  /* ---------------- Start ---------------- */
  showSetup();
  S.Pics.ready.then(() => { renderPics(); if (game && !document.body.classList.contains("in-setup")) { renderSlide(); applyStep(); } });
})();
