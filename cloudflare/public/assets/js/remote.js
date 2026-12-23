/* Quizmaster remote: answers, notes and controls on the quizmaster's own phone. */
(function () {
  "use strict";
  const S = window.Shared, esc = S.esc;
  const $ = (s) => document.querySelector(s);
  // The code and secret key are after the # so they never leave the phone in a web address.
  const hash = new URLSearchParams(location.hash.slice(1));
  const code = (hash.get("g") || "").toUpperCase(), key = hash.get("k") || "";
  let Q = null, conn = null, rs = null, allowed = false, slides = [], rmIdx = null, rmAt = "";
  function setConn(s) {
    $("#rDot").className = "dot " + s;
    $("#rConn").textContent = s === "online" ? "Connected · " + code : "Connecting…";
  }
  function send(cmd, extra) {
    if (!conn || !conn.connected || !allowed) return;
    conn.send("c", Object.assign({ cmd }, extra || {}));
    if (cmd !== "hello") { try { navigator.vibrate && navigator.vibrate(15); } catch (e) {} }
  }

  function start() {
    if (!code || !key) { $("#rHead").textContent = "This link is missing its code. Scan the remote QR on the quiz screen’s setup page."; return; }
    conn = S.join({ code, role: "remote", hello: { t: "auth", key }, onStatus: setConn, onMessage(kind, d) {
      if (kind === "in") { allowed = true; setTimeout(() => send("hello"), 50); }
      else if (kind === "denied") $("#rHead").textContent = "This link is from an older quiz. Scan the remote QR on the quiz screen’s setup page again.";
      else if (kind === "none") { rs = null; $("#rHead").textContent = "That quiz isn’t running. Open the quiz screen, then scan its remote QR."; }
      else if (kind === "q") { Q = d; drawSpares(); render(); }
      else if (kind === "r") { rs = d; render(); }
    } });
  }

  function render() {
    if (!rs || !Q) { $("#rHead").textContent = "Waiting for the quiz screen…"; return; }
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
    else txt = s.mode === "buzz" ? "Buzzers closed" : (s.round ? (s.mode === "type" ? "Typing round" : "Paper round") : "");
    $("#rBState").innerHTML = txt;
    $("#rBuzz").classList.toggle("hot", !!first);
    $("#rBuzz").hidden = s.mode === "type" && !first && !b.open;
    $("#rHalf").hidden = !s.half;
    document.querySelector(".r-judge").classList.toggle("nohalf", !s.half);
    $("#rSound").hidden = s.kind !== "sound";
    renderMarks(s);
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

  // Typed rounds: what each team wrote for one question, with the marks. Follows the quiz unless you page away.
  function renderMarks(s) {
    const a = rs.ans, box = $("#rMark");
    box.hidden = !a; $("#rWrote").hidden = !(a && a.revealed.length);
    if (!a) return;
    const at = rs.idx + ":" + rs.step; if (at !== rmAt) { rmAt = at; rmIdx = null; }
    const auto = Math.max(0, a.items.findIndex((x) => x.id === a.cur));
    const i = rmIdx == null ? auto : Math.max(0, Math.min(a.items.length - 1, rmIdx));
    const it = a.items[i], full = S.typeItems(s.round).find((x) => x.id === it.id);
    const shown = a.revealed.includes(it.id);
    const got = Object.keys(it.t).filter((id) => it.t[id][0].trim()).length;
    $("#rmTitle").innerHTML = `Question ${full.n} <small>${shown ? "revealed" : got + " of " + Object.keys(it.t).length + " in"}</small>`;
    $("#rmAns").textContent = full.a || "Any on the list";
    $("#rmRows").innerHTML = rs.teams.filter((t) => it.t[t.id]).map((t) => { const x = it.t[t.id];
      return `<div class="rm-row ${x[1] ? "ok" : "no"}${x[2] ? " check" : ""}"><span class="chip" style="background:${t.color}"></span>
        <span class="rm-t"><small>${esc(t.name)}</small>${x[0].trim() ? esc(x[0]) : "<em>nothing yet</em>"}</span>
        <button data-mark="${x[1] ? 0 : 1}" data-id="${esc(t.id)}" data-aid="${esc(it.id)}" aria-label="${x[1] ? "Marked right. Change to wrong" : "Marked wrong. Change to right"}">${x[1] ? "✓" : "✗"}</button></div>`; }).join("") || '<p class="hint">No teams with phones.</p>';
    document.querySelectorAll("[data-rm]").forEach((b) => { b.style.visibility = a.items.length > 1 ? "" : "hidden"; b.disabled = +b.dataset.rm < 0 ? i === 0 : i === a.items.length - 1; b.dataset.from = i; });
  }

  document.addEventListener("click", (e) => {
    const btn = e.target.closest("button"); if (!btn) return;
    if (btn.dataset.rm) { rmIdx = +btn.dataset.from + +btn.dataset.rm; render(); return; }
    if (btn.dataset.mark != null) { send("mark", { aid: btn.dataset.aid, id: btn.dataset.id, v: btn.dataset.mark === "1" }); return; }
    if (btn.dataset.cmd) { send(btn.dataset.cmd); return; }
    if (btn.dataset.ov) { send("overlay", { name: rs && rs.overlay === btn.dataset.ov ? null : btn.dataset.ov }); return; }
    if (btn.dataset.d) { const row = btn.closest(".r-team"); if (row) send("score", { id: row.dataset.id, d: +btn.dataset.d }); }
  });
  $("#rJump").addEventListener("change", (e) => { if (confirm("Jump the quiz screen to “" + e.target.selectedOptions[0].text + "”?")) send("goto", { i: +e.target.value }); else if (rs) e.target.value = String(rs.idx); });

  function drawSpares() { $("#rSpares").innerHTML = Q.spares.map((s) => `<div class="spare"><p class="k">${esc(s.kind)}</p><p>${esc(s.q)}</p><p class="a">${esc(s.a)}</p></div>`).join("") || '<p class="hint">None written.</p>'; }
  window.addEventListener("hashchange", () => location.reload());
  window.__remote = { state: () => rs };
  start();
})();
