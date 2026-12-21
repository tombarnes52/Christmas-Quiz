/* Team phone: join with a name, then a big buzzer. */
(function () {
  "use strict";
  const S = window.Shared, esc = S.esc;
  const $ = (s) => document.querySelector(s);
  let code = (S.params.get("g") || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 5);
  let brokerId = S.params.get("b") || "";
  let conn = null, state = null, me = null;
  let sentFor = -1, sentAt = 0, joinTimer = null, hbTimer = null, lastFirst = -1;
  // editing: the team is on the name or sound screen, so updates mustn't pull them off it.
  let editing = null, pick = null;
  // Typed answers: what's in the boxes, and the number of the last batch sent. The quiz screen sends that number back once it has them.
  let drafts = {}, sentN = 0, sendT = null, wasOpen = [], lastItem = "";

  const KEY = (c) => "xq27-team-" + c;
  const show = (id) => ["#scrCode", "#scrName", "#scrBuzz", "#scrSound"].forEach((s) => { $(s).hidden = s !== id; });
  const P = () => S.prefix(code);

  function loadMe() { try { return JSON.parse(localStorage.getItem(KEY(code)) || "null"); } catch (e) { return null; } }
  function saveMe() { try { localStorage.setItem(KEY(code), JSON.stringify(me)); } catch (e) {} }

  const AKEY = () => "xq27-ans-" + code;
  function loadDrafts() { try { drafts = JSON.parse(localStorage.getItem(AKEY()) || "{}") || {}; } catch (e) { drafts = {}; } }
  function saveDrafts() { try { localStorage.setItem(AKEY(), JSON.stringify(drafts)); } catch (e) {} }

  function setConn(s) {
    $("#phDot").className = "dot " + s;
    $("#phConn").textContent = s === "online" ? "Connected" : s === "connecting" ? "Reconnecting…" : s === "failed" ? "Can’t connect" : "Offline, retrying…";
    if (s === "online" && me) sendJoin();
  }

  const waitFor = (fn, ms) => new Promise((res) => {
    if (fn()) return res(true);
    const t0 = Date.now();
    const iv = setInterval(() => { if (fn()) { clearInterval(iv); res(true); } else if (Date.now() - t0 > ms) { clearInterval(iv); res(false); } }, 100);
  });

  // Try the server the QR code named. If the quiz isn't there, look on every server at once.
  async function findQuiz() {
    setConn("connecting");
    const want = S.override ? { id: "t", url: S.override } : S.brokerById(brokerId);
    if (want) {
      try {
        let ref = null;
        const c = await S.probe(want, 7000, {
          onMessage: (t, m) => { if (ref && conn === ref) onMessage(t, m); },
          onStatus: (s) => { if (ref && conn === ref) setConn(s); }
        });
        ref = c; conn = c;
        c.sub(P() + "s");
        c.pub(P() + "p", { k: "hello" }, { qos: 0 });
        if (await waitFor(() => state && state.code === code, 6000)) { brokerId = want.id; setConn("online"); return true; }
        c.end(); conn = null; state = null;
      } catch (e) { /* fall through to the search */ }
    }
    const others = S.override ? [] : S.BROKERS.filter((b) => !want || b.id !== want.id);
    const ok = await searchAll(others);
    setConn(ok ? "online" : "failed");
    return ok;
  }

  function searchAll(list) {
    return new Promise((resolve) => {
      if (!list.length) { resolve(false); return; }
      let won = false;
      const conns = [];
      const timer = setTimeout(() => { if (!won) { conns.forEach((c) => c.end()); resolve(false); } }, 14000);
      list.forEach((b) => {
        const c = S.connect(b, {
          onConnect: () => {
            if (won) { if (conn === c) setConn("online"); return; }
            c.sub(P() + "s");
            c.pub(P() + "p", { k: "hello" }, { qos: 0 });
          },
          onMessage: (topic, msg) => {
            if (won) { if (conn === c) onMessage(topic, msg); return; }
            if (topic !== P() + "s" || !msg || msg.code !== code) return;
            won = true; clearTimeout(timer);
            conns.forEach((x) => { if (x !== c) x.end(); });
            conn = c; brokerId = b.id; state = msg;
            resolve(true);
          },
          onStatus: (s) => { if (won && conn === c) setConn(s); }
        });
        conns.push(c);
      });
    });
  }

  function onMessage(topic, msg) {
    if (topic !== P() + "s") return;
    if (!msg) { state = null; render(); return; }
    state = msg;
    render();
  }

  function sendJoin() {
    if (!conn || !conn.connected || !me) return;
    conn.pub(P() + "p", { k: "join", id: me.id, name: me.name });
  }
  function startLoops() {
    clearInterval(joinTimer); clearInterval(hbTimer);
    joinTimer = setInterval(() => { if (!inQuiz()) sendJoin(); }, 2500);
    clearInterval(startLoops.a); startLoops.a = setInterval(() => { if (unsaved()) sendAnswers(); }, 2500);
    hbTimer = setInterval(() => { if (conn && conn.connected && me) conn.pub(P() + "p", { k: "hb", id: me.id }, { qos: 0 }); }, 15000);
  }
  const inQuiz = () => !!(state && me && state.teams.some((t) => t.id === me.id));

  function setBtn(mode, word) {
    const b = $("#buzzer");
    b.className = "buzzer " + mode;
    b.disabled = !(mode === "open" || mode === "queue");
    $("#buzzWord").textContent = word || "BUZZ";
  }
  function status(t) { $("#phStatus").textContent = t; }

  /* ---------------- Typed answers ---------------- */
  const myTeam = () => (state && me ? state.teams.find((t) => t.id === me.id) : null);
  const unsaved = () => { const t = myTeam(); return !!(sentN && t && (t.ack || 0) < sentN); };
  function sendAnswers(ids) {
    clearTimeout(sendT); sendT = null;
    const list = ids || (state && state.ans ? state.ans.open : []);
    const a = {}; list.forEach((id) => { if (drafts[id] != null) a[id] = drafts[id]; });
    if (!me || !Object.keys(a).length) { sentN = 0; return; }
    sentN = Math.max(Date.now(), sentN + 1);
    if (conn && conn.connected) conn.pub(P() + "p", { k: "ans", id: me.id, n: sentN, a });
    marks();
  }
  function typed(id, v) {
    drafts[id] = v; saveDrafts();
    clearTimeout(sendT); sendT = setTimeout(() => sendAnswers(), 700);
    marks();
  }
  function rowFor(it) {
    const row = document.createElement("form");
    row.className = "ty-row"; row.dataset.id = it.id; row.autocomplete = "off";
    row.innerHTML = `<label for="in-${esc(it.id)}"><span class="ty-n">${it.n}</span><span class="ty-q">${esc(it.q)}</span></label>
      <input id="in-${esc(it.id)}" maxlength="60" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" placeholder="Type your answer">
      <p class="ty-state" aria-live="polite"></p>`;
    const inp = row.querySelector("input");
    inp.value = drafts[it.id] || "";
    inp.addEventListener("input", () => typed(it.id, inp.value));
    inp.addEventListener("blur", () => { if (sendT) sendAnswers(); });
    row.addEventListener("submit", (e) => { e.preventDefault(); if (sendT) sendAnswers(); inp.blur(); });
    return row;
  }
  function renderTyping() {
    const a = state.ans, list = $("#tyList"), rows = () => Array.from(list.children);
    // Something just closed: send whatever was half typed before the box locks.
    const shut = wasOpen.filter((id) => !a.open.includes(id));
    if (shut.length && sendT) sendAnswers(shut);
    // First look at this round (or after a reload): make sure the quiz screen has what's saved here.
    if (!wasOpen.length && a.open.some((id) => (drafts[id] || "").trim())) sendAnswers(a.open);
    wasOpen = a.open;
    rows().forEach((r) => { if (!a.items.some((it) => it.id === r.dataset.id)) r.remove(); });
    // Newest question first while they're typing, in order once the answers are going up.
    const order = a.open.length ? a.items.slice().reverse() : a.items;
    const busy = document.activeElement && document.activeElement.closest && document.activeElement.closest(".ty-row");
    order.forEach((it, i) => {
      let row = rows().find((r) => r.dataset.id === it.id);
      const isNew = !row;
      if (isNew) row = rowFor(it);
      if (list.children[i] !== row && !(row.contains(document.activeElement))) list.insertBefore(row, list.children[i] || null);
      if (isNew && busy && a.open.length) window.scrollBy(0, row.offsetHeight + 12);
    });
    // Keep the interesting row in view: the new question, then each answer as it's revealed, then the total.
    const at = a.over ? "over" : a.open.length ? a.cur : "r" + Object.keys(a.res).length;
    if (at !== lastItem) {
      if (lastItem && a.open.length) vibrate(30);
      lastItem = at;
      const done = Object.keys(a.res).pop(), row = done && !a.over && !a.open.length && rows().find((r) => r.dataset.id === done);
      if (row) row.scrollIntoView({ block: "center", behavior: "smooth" });
      else if (!busy || !a.open.length) window.scrollTo({ top: 0, behavior: "smooth" });
    }
    $("#tyMsg").textContent = a.open.length ? (a.open.length > 1 ? "You can still change your earlier answers." : "You can change this until the answer goes up.")
      : a.over ? roundTotal(a) : "Answers are locked.";
    marks();
  }
  function roundTotal(a) {
    const n = Object.keys(a.res).reduce((s, id) => s + ((a.res[id].p || {})[me.id] || 0), 0);
    return "You got " + n + (n === 1 ? " point" : " points") + " in that round.";
  }
  // Saved ticks while typing, then right or wrong once each answer is revealed.
  function marks() {
    const a = state && state.ans; if (!a) return;
    Array.from($("#tyList").children).forEach((row) => {
      const id = row.dataset.id, inp = row.querySelector("input"), st = row.querySelector(".ty-state"), open = a.open.includes(id), r = a.res[id];
      const has = !!(drafts[id] || "").trim();
      if (inp.disabled === open) inp.disabled = !open;
      let cls = "ty-row", txt = "";
      if (id === a.cur && open) cls += " cur";
      if (r) {
        const pts = (r.p || {})[me.id] || 0;
        cls += pts ? " ok" : " no";
        txt = pts ? "✓ " + pts + (pts === 1 ? " point" : " points") : "✗" + (r.a ? " It was " + r.a : has ? " No points" : " No answer");
      } else if (!open) txt = has ? "Locked in" : "No answer";
      else if (has) txt = sendT || unsaved() ? "Saving…" : "Saved ✓";
      if (row.className !== cls) row.className = cls;
      if (st.textContent !== txt) st.textContent = txt;
    });
  }

  /* ---------------- Choosing a buzzer sound ---------------- */
  function drawSounds() {
    const t = myTeam(), taken = state ? state.teams.filter((x) => x.id !== me.id).map((x) => x.snd) : [];
    if (pick == null && t) pick = t.snd;
    $("#sndGrid").innerHTML = S.BUZZERS.map((b, i) => `<button type="button" data-i="${i}" class="${i === pick ? "on" : ""}"${taken.includes(i) ? " disabled" : ""}><span>${b.e}</span>${esc(b.name)}</button>`).join("");
    $("#sndUse").disabled = pick == null || taken.includes(pick);
  }
  $("#sndBtn").addEventListener("click", () => { editing = "sound"; pick = null; drawSounds(); show("#scrSound"); window.scrollTo(0, 0); });
  $("#sndGrid").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b || b.disabled) return;
    pick = +b.dataset.i; drawSounds();
    S.Sound.unlock(); S.Sound.buzzer(pick);
  });
  $("#sndUse").addEventListener("click", () => {
    if (pick != null && conn && conn.connected) conn.pub(P() + "p", { k: "snd", id: me.id, s: pick });
    editing = null; render(); window.scrollTo(0, 0);
  });

  function render() {
    if (!me) return;
    if (editing && state && state.phase === "lobby") { if (editing === "sound") drawSounds(); return; }
    editing = null;
    show("#scrBuzz");
    const typing = !!(state && state.mode === "type" && state.ans && inQuiz() && state.phase === "quiz" && !(state.buzz && (state.buzz.open || state.buzz.order.length)));
    $("#typePane").hidden = !typing; $("#buzzer").hidden = typing; $("#phStatus").hidden = typing;
    if (!typing) { if (sendT && wasOpen.length) sendAnswers(wasOpen); wasOpen = []; lastItem = ""; $("#tyList").textContent = ""; }
    const mine = myTeam(), snd = mine && state.phase === "lobby" && state.buzzersOn && S.BUZZERS[mine.snd];
    $("#sndBtn").hidden = !snd;
    if (snd) $("#sndBtn").innerHTML = `<span>${snd.e}</span><b>Your buzzer: ${esc(snd.name)}</b><small>Change</small>`;
    $("#renameBtn").hidden = !(state && state.phase === "lobby");
    if (!state) { setBtn("off", "…"); status("Waiting for the quiz screen…"); $("#phLabel").textContent = ""; return; }
    $("#phLabel").textContent = state.phase === "lobby" ? "Lobby" : state.label || "";
    const t = state.teams.find((x) => x.id === me.id);
    if (!t) {
      $("#phTeam").textContent = me.name; $("#phScore").textContent = ""; $("#phChip").style.background = "#8A93A0";
      if (state.full) { setBtn("off", "FULL"); status("All the team places are taken. Ask the quizmaster to add you."); }
      else { setBtn("off", "…"); status("Joining…"); }
      return;
    }
    $("#phTeam").textContent = t.name;
    $("#phChip").style.background = t.color;
    document.documentElement.style.setProperty("--team", t.color);
    $("#phScore").textContent = state.showScores && t.score != null ? t.score + (t.score === 1 ? " pt" : " pts") : "";
    const b = state.buzz || { order: [], locked: [] };
    const first = b.order && b.order[0] ? state.teams.find((x) => x.id === b.order[0]) : null;

    if (state.phase === "end") { setBtn("off", "🎄"); status(state.showScores ? "That’s the quiz. Thanks for playing!" : "Final scores are on the big screen."); return; }
    if (state.phase === "lobby") { setBtn("idle", "READY"); status("You’re in. Wait for the quiz to start."); return; }
    if (typing) { renderTyping(); return; }
    if (state.mode === "type") { setBtn("idle", "READY"); status("Typing round. Your questions will pop up here."); return; }
    if (!state.buzzersOn && state.typing) { setBtn("idle", "WAIT"); status("Get ready for the next one…"); return; }
    if (!state.buzzersOn) { setBtn("off", "PAPER"); status("No buzzers tonight. Write your answers on the sheet."); return; }
    if (b.winner === me.id && !b.open) { setBtn("first", "✓"); status("Correct! Points added."); return; }
    if (b.order[0] === me.id) {
      setBtn("first", "GO!"); status("You buzzed first. Answer now!");
      if (lastFirst !== b.id) { lastFirst = b.id; vibrate([80, 60, 80]); }
      return;
    }
    if (b.locked.includes(me.id)) { setBtn("locked", "OUT"); status("Wrong answer, so you’re out for this one."); return; }
    if (b.order.includes(me.id)) { setBtn("queued", "#" + (b.order.indexOf(me.id) + 1)); status("You’re in the queue. " + (first ? first.name + " is answering." : "")); return; }
    if (b.open && first) { setBtn("queue", "BUZZ"); status(first.name + " buzzed first. Buzz to go next if they get it wrong."); return; }
    if (b.open) {
      if (sentFor === b.id && Date.now() - sentAt < 2500) { setBtn("sent", "SENT"); status("Buzzed!"); return; }
      setBtn("open", "BUZZ"); status("Buzzers are open!"); return;
    }
    if (state.mode === "paper") { setBtn("off", "PAPER"); status("Paper round. Write your answers on the sheet."); return; }
    setBtn("idle", "WAIT"); status("Get ready for the next one…");
  }

  function vibrate(p) { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} }
  let wake = null;
  async function keepAwake() { try { if ("wakeLock" in navigator && !wake) { wake = await navigator.wakeLock.request("screen"); wake.addEventListener("release", () => { wake = null; }); } } catch (e) {} }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { keepAwake(); if (S.Sound.ctx) S.Sound.unlock(); if (conn && !conn.connected) conn.client.reconnect(); } });

  function press(e) {
    if (e) e.preventDefault();
    keepAwake();
    if (!state || !conn || !conn.connected || !me) return;
    const b = state.buzz; if (!b || !b.open) return;
    const btn = $("#buzzer"); if (btn.disabled) return;
    conn.pub(P() + "p", { k: "buzz", id: me.id, b: b.id });
    // The team's own sound straight away, unless another team is already answering.
    const mine = myTeam();
    if (!b.order.length && mine && state.phoneSound !== false) { S.Sound.unlock(); S.Sound.buzzer(mine.snd); }
    sentFor = b.id; sentAt = Date.now();
    vibrate(60);
    setBtn("sent", "SENT"); status("Buzzed!");
    setTimeout(render, 2600);
  }
  // Phones stay silent until they've been tapped, so every tap gets the sound ready.
  ["pointerup", "touchend", "click", "keydown"].forEach((ev) => document.addEventListener(ev, () => S.Sound.unlock(), true));
  $("#buzzer").addEventListener("pointerdown", press);
  $("#buzzer").addEventListener("keydown", (e) => { if (e.key === " " || e.key === "Enter") press(e); });

  $("#codeForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const v = $("#codeIn").value.toUpperCase().replace(/[^A-Z]/g, "");
    if (v.length !== 5) { $("#codeErr").textContent = "The code is five letters."; return; }
    code = v; brokerId = "";
    $("#codeErr").textContent = "Looking for that quiz…";
    const ok = await findQuiz();
    if (!ok || !state) { $("#codeErr").textContent = "Couldn’t find a quiz with that code. Check the big screen and try again."; if (conn) conn.end(); conn = null; return; }
    afterConnect();
  });
  $("#nameForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const n = $("#nameIn").value.replace(/\s+/g, " ").trim().slice(0, 24);
    if (!n) { $("#nameIn").focus(); return; }
    me = { id: (me && me.id) || "t_" + S.rand(12), name: n };
    editing = null; saveMe(); keepAwake(); sendJoin(); startLoops(); render();
  });
  $("#renameBtn").addEventListener("click", () => { editing = "name"; $("#nameIn").value = me ? me.name : ""; show("#scrName"); });

  function afterConnect() {
    $("#nameCode").textContent = code;
    me = loadMe(); loadDrafts();
    if (me) { sendJoin(); startLoops(); render(); }
    else show("#scrName");
  }

  async function start() {
    if (!code) { show("#scrCode"); setConn("offline"); $("#phConn").textContent = "Not connected"; return; }
    $("#nameCode").textContent = code;
    me = loadMe(); loadDrafts();
    if (me) render(); else show("#scrName");
    const ok = await findQuiz();
    if (!ok) { status("Can’t reach the quiz. Check your signal and reload."); return; }
    if (me) { sendJoin(); startLoops(); }
  }
  window.__phone = { state: () => state, me: () => me };
  start();
})();
