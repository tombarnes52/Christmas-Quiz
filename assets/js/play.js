/* Team phone: join with a name, then a big buzzer. */
(function () {
  "use strict";
  const S = window.Shared, esc = S.esc;
  const $ = (s) => document.querySelector(s);
  let code = (S.params.get("g") || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 5);
  let brokerId = S.params.get("b") || "";
  let conn = null, state = null, me = null;
  let sentFor = -1, sentAt = 0, joinTimer = null, hbTimer = null, lastFirst = -1;

  const KEY = (c) => "xq27-team-" + c;
  const show = (id) => ["#scrCode", "#scrName", "#scrBuzz"].forEach((s) => { $(s).hidden = s !== id; });
  const P = () => S.prefix(code);

  function loadMe() { try { return JSON.parse(localStorage.getItem(KEY(code)) || "null"); } catch (e) { return null; } }
  function saveMe() { try { localStorage.setItem(KEY(code), JSON.stringify(me)); } catch (e) {} }

  function setConn(s) {
    $("#phDot").className = "dot " + s;
    $("#phConn").textContent = s === "online" ? "Connected" : s === "connecting" ? "Reconnecting…" : s === "failed" ? "Can’t connect" : "Offline, retrying…";
    if (s === "online" && me) sendJoin();
  }

  async function findQuiz() {
    let list;
    if (S.override) list = [{ id: "t", url: S.override }];
    else if (brokerId && S.brokerById(brokerId)) list = [S.brokerById(brokerId)];
    else list = S.BROKERS;
    for (const b of list) {
      try {
        let ref = null;
        const c = await S.probe(b.url, 7000, { onMessage, onStatus: (s) => { if (ref && conn === ref) setConn(s); } });
        ref = c;
        c.sub(P() + "s");
        if (list.length === 1) { conn = c; brokerId = b.id; setConn("online"); return true; }
        const found = await new Promise((res) => {
          const t = setTimeout(() => res(false), 3500);
          const iv = setInterval(() => { if (state && state.code === code) { clearTimeout(t); clearInterval(iv); res(true); } }, 100);
          conn = c;
        });
        if (found) { brokerId = b.id; setConn("online"); return true; }
        c.end(); conn = null;
      } catch (e) { /* next */ }
    }
    setConn("failed");
    return false;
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

  function render() {
    if (!me) return;
    show("#scrBuzz");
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
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { keepAwake(); if (conn && !conn.connected) conn.client.reconnect(); } });

  function press(e) {
    if (e) e.preventDefault();
    keepAwake();
    if (!state || !conn || !conn.connected || !me) return;
    const b = state.buzz; if (!b || !b.open) return;
    const btn = $("#buzzer"); if (btn.disabled) return;
    conn.pub(P() + "p", { k: "buzz", id: me.id, b: b.id });
    sentFor = b.id; sentAt = Date.now();
    vibrate(60);
    setBtn("sent", "SENT"); status("Buzzed!");
    setTimeout(render, 2600);
  }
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
    saveMe(); keepAwake(); sendJoin(); startLoops(); render();
  });
  $("#renameBtn").addEventListener("click", () => { $("#nameIn").value = me ? me.name : ""; show("#scrName"); });

  function afterConnect() {
    $("#nameCode").textContent = code;
    me = loadMe();
    if (me) { sendJoin(); startLoops(); render(); }
    else show("#scrName");
  }

  async function start() {
    if (!code) { show("#scrCode"); setConn("offline"); $("#phConn").textContent = "Not connected"; return; }
    $("#nameCode").textContent = code;
    me = loadMe();
    if (me) render(); else show("#scrName");
    const ok = await findQuiz();
    if (!ok) { status("Can’t reach the quiz. Check your signal and reload."); return; }
    if (me) { sendJoin(); startLoops(); }
  }
  window.__phone = { state: () => state, me: () => me };
  start();
})();
