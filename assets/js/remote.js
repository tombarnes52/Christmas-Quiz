/* Quizmaster remote: answers, notes and controls on the quizmaster's own phone. */
(function () {
  "use strict";
  const Q = window.QUIZ, S = window.Shared, esc = S.esc;
  const $ = (s) => document.querySelector(s);
  const code = (S.params.get("g") || "").toUpperCase();
  const bid = S.params.get("b") || "e";
  const key = S.params.get("k") || "";
  let conn = null, rs = null, pub = null, slides = [];
  const P = () => S.prefix(code);

  function setConn(s) {
    $("#rDot").className = "dot " + s;
    $("#rConn").textContent = s === "online" ? "Connected · " + code : s === "failed" ? "Can’t connect" : "Connecting…";
    if (s === "online" && conn) send("hello");
  }
  function send(cmd, extra) {
    if (!conn || !conn.connected) return;
    conn.pub(P() + "c/" + key, Object.assign({ cmd }, extra || {}));
    if (cmd !== "hello") { try { navigator.vibrate && navigator.vibrate(15); } catch (e) {} }
  }

  async function start() {
    if (!code || !key) { $("#rHead").textContent = "This link is missing its code. Scan the remote QR on the quiz screen’s setup page."; return; }
    const b = S.override ? { url: S.override } : (S.brokerById(bid) || S.BROKERS[0]);
    let ref = null;
    try {
      const c = await S.probe(b, 8000, {
        onStatus: (s) => { if (ref) setConn(s); },
        onMessage: (topic, msg) => {
          if (topic === P() + "r/" + key) { rs = msg; render(); }
          else if (topic === P() + "s") { pub = msg; }
        }
      });
      ref = c; conn = c;
      conn.sub(P() + "r/" + key); conn.sub(P() + "s");
      setConn("online");
    } catch (e) { setConn("failed"); }
  }

  function render() {
    if (!rs) { $("#rHead").textContent = "Waiting for the quiz screen…"; return; }
    slides = S.buildSlides(Q, rs.settings, rs.teams.length);
    const s = slides[rs.idx]; if (!s) return;
    const info = S.info(Q, s, rs.step);
    $("#rPos").textContent = (rs.idx + 1) + "/" + slides.length;
    $("#rHead").textContent = info.heading;
    $("#rQ").textContent = info.question || "";
    $("#rAns").innerHTML = info.answer ? "<span>Answer</span>" + esc(info.answer) : "";
    $("#rExtra").textContent = info.extra || "";
    $("#rNotes").textContent = info.notes || "";

    let nxt;
    if (rs.step < s.steps) {
      nxt = s.kind === "vowels" ? (rs.step % 2 === 0 ? "reveal this answer" : "show clue " + (Math.floor(rs.step / 2) + 2))
        : s.kind === "answers" ? "reveal answer " + (rs.step + 1)
        : s.kind === "finale" ? "reveal the next team"
        : "reveal the answer";
    } else nxt = slides[rs.idx + 1] ? slides[rs.idx + 1].label : "end of the quiz";
    $("#rNext").textContent = "Next: " + nxt;

    const b = rs.buzz || { order: [], locked: [] };
    const team = (id) => rs.teams.find((t) => t.id === id);
    const first = b.order[0] ? team(b.order[0]) : null;
    let txt;
    if (first) txt = `<b style="color:${first.color}">${esc(first.name)}</b> buzzed first` + (b.order.length > 1 ? `. Then ${b.order.slice(1).map(team).filter(Boolean).map((t) => esc(t.name)).join(", ")}` : "");
    else if (b.open) txt = "Buzzers open" + (b.locked.length ? `. Locked out: ${b.locked.map(team).filter(Boolean).map((t) => esc(t.name)).join(", ")}` : "");
    else txt = s.mode === "buzz" ? "Buzzers closed" : (s.round ? "Paper round" : "");
    $("#rBState").innerHTML = txt;
    $("#rBuzz").classList.toggle("hot", !!first);
    $("#rHalf").hidden = !s.half;
    document.querySelector(".r-judge").classList.toggle("nohalf", !s.half);
    $("#rSound").hidden = s.kind !== "sound";
    $("#rBuzzBtn").textContent = b.open ? "Close buzzers" : "Open buzzers";
    $("#rTimerBtn").textContent = !s.timer ? "No clock here" : rs.timer.running ? "Pause clock (" + rs.timer.left + "s)" : rs.timer.total && rs.timer.left > 0 ? "Restart clock" : "Start clock";

    $("#rScoreMode").textContent = rs.settings.showScores === "live" ? "(showing on screen)" : "(hidden from the room)";
    const sorted = rs.teams.slice();
    $("#rTeams").innerHTML = sorted.map((t) => `
      <div class="r-team" data-id="${esc(t.id)}">
        <span class="chip" style="background:${t.color}"></span>
        <span class="nm">${esc(t.name)}${t.phone ? `<i class="dot ${t.online ? "online" : "offline"}"></i>` : ""}</span>
        <span class="sc">${t.score}</span>
        <span class="btns"><button data-d="-1">−1</button><button data-d="1">+1</button><button data-d="2">+2</button><button data-d="3">+3</button></span>
      </div>`).join("") || '<p class="hint">No teams yet.</p>';

    const sel = $("#rJump");
    if (sel.options.length !== slides.length) sel.innerHTML = slides.map((x, i) => `<option value="${i}">${i + 1}. ${esc(x.label)}</option>`).join("");
    sel.value = String(rs.idx);
  }

  document.addEventListener("click", (e) => {
    const btn = e.target.closest("button"); if (!btn) return;
    if (btn.dataset.cmd) { send(btn.dataset.cmd); return; }
    if (btn.dataset.ov) { send("overlay", { name: rs && rs.overlay === btn.dataset.ov ? null : btn.dataset.ov }); return; }
    if (btn.dataset.d) { const row = btn.closest(".r-team"); if (row) send("score", { id: row.dataset.id, d: +btn.dataset.d }); }
  });
  $("#rJump").addEventListener("change", (e) => { if (confirm("Jump the quiz screen to “" + e.target.selectedOptions[0].text + "”?")) send("goto", { i: +e.target.value }); else if (rs) e.target.value = String(rs.idx); });

  $("#rSpares").innerHTML = Q.spares.map((s) => `<div class="spare"><p class="k">${esc(s.kind)}</p><p>${esc(s.q)}</p><p class="a">${esc(s.a)}</p></div>`).join("");
  window.__remote = { state: () => rs };
  start();
})();
