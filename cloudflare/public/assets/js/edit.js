/* The quiz editor: change any wording, question, picture or sound, and see it on the slide as you type. */
(function () {
  "use strict";
  const S = window.Shared, esc = S.esc;
  const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const clone = (o) => JSON.parse(JSON.stringify(o));

  let list = [], cur = null, doc = null;      // all quizzes, the one being edited, and its contents
  let sel = "title", open = -1, step = 0;     // section on show, question that's open, question or answer in the preview
  let undoLive = false;       // Undo is only offered until the next change, so it can never lose later work
  let dirty = false, saving = false, saveT = null, stopped = false;

  /* ---------------- The kinds of round ---------------- */
  const FORMATS = [
    { id: "rapid", name: "The Chase", about: "Quick questions. All the answers come at the end.", colour: "#B8F35A", list: "questions",
      make: { show: "The Chase", name: "Cash Builder", kind: "paper", scoring: "1 point each", timer: 10, blurb: "Quick questions, about ten seconds each.", notes: "Read them out quickly. The answers come together at the end of the round." } },
    { id: "smash", name: "House of Games", about: "Answer Smash: a picture and a written clue that overlap.", colour: "#E3345E", list: "smashes",
      make: { show: "House of Games", name: "Answer Smash", kind: "buzz", scoring: "2 points a smash, 1 for half", points: 2, half: 1, timer: 20, blurb: "One picture, one written clue. Work out both answers, then smash them together where they overlap.", example: { pic: { img: "/pics/christmas-tree.svg" }, clue: "A wooden den up in the branches", a: "CHRISTMAS TREEHOUSE" }, notes: "Be generous with spelling, strict with the smash." } },
    { id: "stage", name: "Catchphrase", about: "Emoji puzzles: say what you see.", colour: "#6B3FA0", list: "puzzles",
      make: { show: "Catchphrase", name: "Say What You See", prompt: "Say what you see", kind: "buzz", scoring: "1 point each", points: 1, timer: 15, blurb: "Say what you see.", notes: "Near misses get: “It’s good, but it’s not right.”" } },
    { id: "telegram", name: "Only Connect", about: "Missing Vowels: phrases with the vowels taken out.", colour: "#B3261E", list: "categories",
      make: { show: "Only Connect", name: "Missing Vowels", kind: "buzz", scoring: "1 point a clue", points: 1, blurb: "We’ve taken out the vowels and moved the spaces.", notes: "" } },
    { id: "theatre", name: "Mastermind", about: "Specialist subject questions. All the answers come at the end.", colour: "#C9A86A", list: "questions",
      make: { show: "Mastermind", name: "Specialist Subject: ", kind: "paper", scoring: "1 point each", timer: 15, blurb: "", notes: "Read each once, slowly and menacingly." } },
    { id: "chalk", name: "Pointless", about: "Name one thing on a list. Rarer answers score more.", colour: "#2F5D50", list: "lists",
      make: { show: "Pointless", name: "The Room Is the 100", prompt: "The room is your 100", kind: "paper", scoring: "3 if no other team has it, 1 if shared, 0 if wrong", timer: 30, blurb: "Each team gives one correct answer. The fewer teams that match you, the better.", notes: "Go round the room, then reveal the list and enter the scores.", typeNotes: "The phones do the sums. Press W after the reveal to show what everyone wrote." } },
    { id: "tiles", name: "Countdown", about: "Conundrums: unscramble the letters.", colour: "#3FA2DF", list: "conundrums",
      make: { show: "Countdown", name: "Conundrum", kind: "buzz", scoring: "2 points each", points: 2, timer: 30, blurb: "Unscramble the letters. You’ve got 30 seconds.", notes: "The clock starts by itself. First buzz stops it; a wrong answer starts it again." } },
    { id: "booth", name: "Picture round", about: "Face merges, X-rays, close-ups: anything where you name the picture.", colour: "#7A1826", list: "pictures",
      make: { show: "Face Merge", name: "Who’s in the mix?", prompt: "Who’s in the mix?", kind: "buzz", scoring: "2 points for both names, 1 for one", points: 2, half: 1, timer: 20, blurb: "Two faces have been blended into one. Name both people.", notes: "Give half marks (H) for one name." } },
    { id: "bubble", name: "Who says that?", about: "A phrase on screen. Who says it?", colour: "#F5C542", list: "phrases",
      make: { show: "Who Says That?", name: "Phrases you hear every day", prompt: "Who says that?", kind: "buzz", scoring: "1 point each", points: 1, timer: 15, blurb: "You’ll have heard every one of these this week. Who says it?", notes: "" } },
    { id: "scrubs", name: "Sound round", about: "Play a clip. Name the noise.", colour: "#2EC4B6", list: "sounds",
      make: { show: "Name That Noise", name: "Sounds of the operating theatre", prompt: "What’s that noise?", kind: "buzz", scoring: "1 point each", points: 1, timer: 20, blurb: "Name the noise.", notes: "Each sound plays by itself. Press A, or Play sound on the remote, to hear it again." } }
  ];
  const formatOf = (r) => FORMATS.find((f) => f.id === r.theme) || FORMATS.find((f) => f.list === S.listOf(r)) || FORMATS[0];
  const NOUN = { questions: "question", smashes: "smash", puzzles: "puzzle", categories: "category", lists: "question", pictures: "picture", phrases: "phrase", sounds: "sound", conundrums: "conundrum" };
  const plural = (n, w) => n + " " + (n === 1 ? w : w.endsWith("y") ? w.slice(0, -1) + "ies" : /(s|sh)$/.test(w) ? w + "es" : w + "s");
  const BLANK = {
    questions: () => ({ q: "", a: "", x: "" }), smashes: () => ({ c1: "", c2: "", pic: { on: 1, key: "p" + S.rand(8), name: "", img: "" }, parts: "", a: "", line: "" }),
    puzzles: () => ({ e: "", suffix: "", a: "", x: "", how: "" }), categories: () => ({ cat: "", clues: [{ c: "", a: "", x: "" }, { c: "", a: "", x: "" }, { c: "", a: "", x: "" }, { c: "", a: "", x: "" }] }),
    lists: () => ({ q: "", answers: [], note: "" }), pictures: () => ({ key: "p" + S.rand(8), img: "", q: "", a: "", x: "" }), phrases: () => ({ p: "", a: "", x: "" }),
    sounds: () => ({ audio: "", a: "", x: "", img: "" }), conundrums: () => ({ s: "", a: "", hint: "", line: "" })
  };

  /* ---------------- Talking to the site ---------------- */
  async function api(path, method, body, raw) {
    let r;
    try {
      r = await fetch(path, { method: method || "GET", headers: raw ? { "Content-Type": raw } : body ? { "Content-Type": "application/json" } : {}, body: raw ? body : body ? JSON.stringify(body) : undefined });
    } catch (e) { throw Object.assign(new Error("Can’t reach the site. Check your connection."), { offline: true }); }
    const d = await r.json().catch(() => ({}));
    if (r.status === 401) { bar("You’ve been signed out. Sign in again in a new tab, then come back here: nothing you’ve typed is lost.", [["Sign in", () => window.open("/login?next=/edit", "_blank")]]); throw Object.assign(new Error("Signed out"), { status: 401 }); }
    if (!r.ok) throw Object.assign(new Error(d.error || "Something went wrong. Try again."), { status: r.status, data: d });
    return d;
  }
  const setSave = (t, bad) => { const e = $("#save"); e.textContent = t; e.className = "save" + (bad ? " bad" : ""); };

  // Every change saves itself about a second after you stop typing.
  function touch() { if (undoLive) { undoLive = false; $("#toast").classList.remove("on"); } dirty = true; if (!stopped) setSave("Saving…"); clearTimeout(saveT); saveT = setTimeout(save, 900); preview(); badges(); }
  async function save(force) {
    clearTimeout(saveT);
    if (!dirty || !cur || (stopped && !force)) return;
    if (saving) { saveT = setTimeout(save, 400); return; }
    saving = true; dirty = false;
    try {
      const r = await api("/api/quizzes/" + cur.id, "PUT", { data: doc, rev: cur.rev, force: force === true });
      cur.rev = r.rev; stopped = false; if ($("#barMsg").dataset.k !== "status") statusBar();
      const l = list.find((x) => x.id === cur.id); if (l && l.title !== doc.title) { l.title = doc.title; drawPick(); }
      if (!dirty) setSave("Saved");
    } catch (e) {
      dirty = true;
      if (e.status === 409) {
        stopped = true; setSave("Not saved", true);
        bar("Someone changed this quiz in another window, so your last change hasn’t been saved.", [["Get their version", () => { dirty = false; stopped = false; load(cur.id); }], ["Keep mine", () => save(true)]]);
      } else if (e.status === 401) { setSave("Not saved", true); saveT = setTimeout(save, 5000); }
      else { setSave(e.offline ? "Offline. Will save when you’re back." : "Not saved: " + e.message, true); saveT = setTimeout(save, 4000); }
    }
    saving = false;
  }
  window.addEventListener("beforeunload", (e) => { if (dirty) { save(); e.preventDefault(); e.returnValue = ""; } });

  function bar(text, buttons, kind) {
    const b = $("#barMsg"); b.hidden = false; b.dataset.k = kind || "alert"; b.className = "bar-msg" + (kind === "status" ? " calm" : "");
    b.innerHTML = `<p>${esc(text)}</p>` + (buttons || []).map((x, i) => `<button class="b" type="button" data-i="${i}">${esc(x[0])}</button>`).join("");
    b.onclick = (e) => { const x = e.target.closest("button"); if (x) buttons[+x.dataset.i][1](); };
  }
  function statusBar() {
    if (cur && !cur.active) bar("This quiz isn’t the one on the quiz screen.", [["Put it on the quiz screen", activate]], "status");
    else { $("#barMsg").hidden = true; $("#barMsg").dataset.k = ""; }
  }
  async function activate() {
    try { await save(); await api(`/api/quizzes/${cur.id}/activate`, "POST", {}); list.forEach((x) => { x.active = x.id === cur.id; }); cur.active = true; drawPick(); statusBar(); toast("This is now the quiz on the quiz screen."); }
    catch (e) { toast(e.message); }
  }

  /* ---------------- Reading and changing the quiz by path, such as rounds.2.questions.0.q ---------------- */
  const at = (path) => path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), doc);
  function put(path, v) {
    const ks = path.split("."), last = ks.pop();
    let o = doc; ks.forEach((k) => { if (o[k] == null || typeof o[k] !== "object") o[k] = {}; o = o[k]; });
    if (v === undefined) delete o[last]; else o[last] = v;
  }
  const lines = (t) => t.split("\n").map((x) => x.trim()).filter(Boolean);

  /* ---------------- Form pieces ---------------- */
  let uid = 0;
  function text(path, label, o) {
    o = o || {}; const id = "f" + ++uid, v = at(path) == null ? "" : at(path);
    const attrs = `id="${id}" data-path="${path}" ${o.max ? `maxlength="${o.max}"` : ""} placeholder="${esc(o.eg ? "e.g. " + o.eg : "")}"${o.upper ? ' data-upper="1"' : ""}`;
    return `<div class="f${o.half ? " half" : ""}${o.big ? " big" : ""}"><label for="${id}">${esc(label)}</label>${o.area ? `<textarea ${attrs} rows="${o.area}">${esc(v)}</textarea>` : `<input ${attrs} type="text" value="${esc(v)}">`}${o.help ? `<p class="help">${esc(o.help)}</p>` : ""}</div>`;
  }
  function num(path, label, o) {
    o = o || {}; const id = "f" + ++uid;
    return `<div class="f num"><label for="${id}">${esc(label)}</label><input id="${id}" type="number" inputmode="decimal" min="0" max="${o.max || 600}" step="${o.step || 1}" data-path="${path}" data-type="num" value="${esc(at(path) || (o.blank ? "" : 0))}">${o.help ? `<p class="help">${esc(o.help)}</p>` : ""}</div>`;
  }
  function many(path, label, o) {
    o = o || {}; const id = "f" + ++uid, v = at(path) || [];
    return `<div class="f${o.half ? " half" : ""}"><label for="${id}">${esc(label)}</label><textarea id="${id}" data-path="${path}" data-type="lines" rows="${o.rows || 1}" placeholder="${esc(o.eg || "One on each line")}">${esc(v.join("\n"))}</textarea>${o.help ? `<p class="help">${esc(o.help)}</p>` : ""}</div>`;
  }
  function choice(path, label, opts, o) {
    const v = String(at(path) == null ? "" : at(path));
    return `<div class="f${o && o.half ? " half" : ""}"><p class="lab">${esc(label)}</p><div class="seg" data-choice="${path}">${opts.map(([k, t]) => `<button type="button" data-v="${esc(k)}" class="${k === v ? "on" : ""}" aria-pressed="${k === v}">${esc(t)}</button>`).join("")}</div>${o && o.help ? `<p class="help">${esc(o.help)}</p>` : ""}</div>`;
  }
  function image(path, label, o) {
    const v = at(path) || "";
    return `<div class="f media" data-media="image" data-target="${path}"><p class="lab">${esc(label)}</p>
      <div class="drop${v ? " has" : ""}">${v ? `<img src="${esc(v)}" alt="">` : ""}
        <div class="drop-do"><label class="b">${v ? "Change picture" : "Add a picture"}<input type="file" accept="image/*" class="vh"></label>${v ? '<button type="button" class="b" data-act="clear-media">Remove</button>' : '<span class="muted">or drop one here</span>'}</div></div>
      <p class="help">${esc(o && o.help || "")}</p></div>`;
  }
  function audio(path, label) {
    const v = at(path) || "";
    return `<div class="f media" data-media="audio" data-target="${path}"><p class="lab">${esc(label)}</p>
      <div class="drop${v ? " has" : ""}">${v ? `<audio controls preload="metadata" src="${esc(v)}"></audio>` : ""}
        <div class="drop-do"><label class="b">${v ? "Change sound" : "Add a sound"}<input type="file" accept="audio/*,.mp3,.m4a,.wav" class="vh"></label>${v ? '<button type="button" class="b" data-act="clear-media">Remove</button>' : '<span class="muted">MP3, M4A or WAV, up to 12 MB</span>'}</div></div><p class="help"></p></div>`;
  }

  /* ---------------- Checking for unfinished questions ---------------- */
  const letters = (t) => String(t || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const consonants = (t) => letters(String(t || "").normalize("NFD")).replace(/[AEIOU]/g, "");
  const sorted = (t) => letters(t).split("").sort().join("");
  function problems(key, d) {
    const p = [];
    const need = (v, t) => { if (!String(v || "").trim()) p.push(t); };
    if (key === "questions") { need(d.q, "Add the question"); need(d.a, "Add the answer"); }
    if (key === "smashes") {
      const pic = d.pic && d.pic.on;
      if (pic && !d.pic.img) p.push((d.pic.on === 1 ? d.c1 : d.c2) ? "No picture yet, so the written version will show" : "Add the picture");
      if (pic !== 1) need(d.c1, "Write the first clue"); if (pic !== 2) need(d.c2, "Write the second clue"); need(d.a, "Add the smashed answer");
    }
    if (key === "puzzles") { need(d.e, "Add the emoji"); need(d.a, "Add the answer"); }
    if (key === "categories") {
      need(d.cat, "Name the category"); const done = (d.clues || []).filter((c) => c.c && c.a); if (!done.length) p.push("Add at least one clue");
      (d.clues || []).forEach((c, i) => { if (c.c && c.a && letters(c.c) !== consonants(c.a)) p.push(`Clue ${i + 1}: the letters don’t match the answer`); });
    }
    if (key === "lists") { need(d.q, "Add the question"); if (!(d.answers || []).length) p.push("List the right answers"); }
    if (key === "pictures") { if (!d.img) p.push("Add the picture"); need(d.a, "Add the answer"); }
    if (key === "phrases") { need(d.p, "Add the phrase"); need(d.a, "Add who says it"); }
    if (key === "sounds") { if (!d.audio) p.push("Add the sound"); need(d.a, "Add the answer"); if (+d.to && +d.to <= +(d.from || 0)) p.push("The stop time is before the start time"); }
    if (key === "conundrums") { need(d.s, "Add the scrambled letters"); need(d.a, "Add the answer"); if (d.s && d.a && sorted(d.s) !== sorted(d.a)) p.push("The scrambled letters don’t match the answer"); }
    return p;
  }
  const usable = (key, d) => !!S.KINDS[key](d);
  function roundState(r) {
    const k = S.listOf(r), items = r[k] || [];
    return { n: items.length, bad: items.filter((d) => problems(k, d).length).length };
  }

  /* ---------------- Left-hand list ---------------- */
  function drawNav() {
    const item = (id, t, extra, cls) => `<button type="button" class="nv ${cls || ""}${sel === id ? " on" : ""}" data-sel="${id}"${sel === id ? ' aria-current="true"' : ""}>${extra || ""}<span class="nv-t">${esc(t)}</span></button>`;
    let live = 0;
    $("#nav").innerHTML = `<p class="nv-h">Opening</p>${item("title", "Title and welcome")}${item("rules", "How it works")}
      <p class="nv-h">Rounds</p><div id="rounds">${doc.rounds.map((r, i) => { const s = roundState(r), f = formatOf(r), on = !r.draft && s.n; if (on) live++;
        return `<div class="nv-r" draggable="true" data-ri="${i}">${item("r:" + r.id, r.show || "Untitled round", `<span class="nv-n${on ? "" : " off"}" style="--c:${f.colour}">${on ? live : "–"}</span>`, r.draft ? "off" : "")}<span class="nv-c">${r.draft ? "Off" : s.bad ? `<i class="warn" title="${plural(s.bad, "question")} to finish"></i>${s.n}` : s.n}</span></div>`; }).join("")}</div>
      <button type="button" class="b add" data-sel="add">+ Add a round</button>
      <p class="nv-h">Ending</p>${item("tiebreak", "Tiebreaker")}${item("finale", "Final slide")}${item("spares", "Spare questions")}`;
  }
  let badgeT = null;
  function badges() { clearTimeout(badgeT); badgeT = setTimeout(() => { const f = document.activeElement; if (!f || !f.closest("#nav")) drawNav(); cardNotes(); }, 350); }

  /* ---------------- Sections ---------------- */
  const roundIx = () => (sel.startsWith("r:") ? doc.rounds.findIndex((r) => r.id === sel.slice(2)) : -1);
  function draw(keep) {
    uid = 0;
    const m = $("#main"), y = m.scrollTop;
    if (sel.startsWith("r:") && roundIx() < 0) sel = "title";
    m.innerHTML = sel === "title" ? titleHtml() : sel === "rules" ? rulesHtml() : sel === "tiebreak" ? tieHtml() : sel === "finale" ? finaleHtml() : sel === "spares" ? sparesHtml() : sel === "add" ? addHtml() : roundHtml(roundIx());
    $$("textarea", m).forEach(grow); if (document.fonts) document.fonts.ready.then(() => $$("textarea", m).forEach(grow)); drawNav(); cardNotes(); preview();
    m.scrollTop = keep ? y : 0; if (!keep && window.innerWidth <= 900 && drawn) m.scrollIntoView({ block: "start" }); drawn = true;
  }
  let drawn = false;
  const head = (t, sub) => `<h1>${esc(t)}</h1>${sub ? `<p class="sub">${esc(sub)}</p>` : ""}`;
  const titleHtml = () => head("Title and welcome", "The first thing on the big screen, and what teams see on their phones when they join.") + `<div class="panel">
    ${text("title", "Quiz title", { big: 1, max: 60 })}${text("eyebrow", "Small line above the title", { max: 80 })}${text("tagline", "Line under the title", { area: 2, max: 200 })}
    ${text("join.label", "Asking for a team name (on phones)", { max: 80, half: 1 })}${text("join.example", "Example team name (on phones)", { max: 60, half: 1 })}</div>`;
  const rulesHtml = () => head("How it works", "The rules slide, shown before round one. The list of rounds beside it fills itself in.") + `<div class="panel">
    ${text("rules.teams", "Team size", { max: 120, eg: "Teams of 3 to 5." })}${text("rules.buzz", "Buzzer rounds", { area: 2, max: 260 })}${text("rules.type", "Typing rounds", { area: 2, max: 300 })}
    ${text("rules.paper", "Paper rounds", { area: 2, max: 260, help: "Only shown if you set written rounds to paper." })}${text("rules.extra", "Anything else", { area: 2, max: 260 })}${text("rules.notes", "Reminder for the quizmaster (on the remote only)", { area: 2 })}</div>`;
  const tieHtml = () => head("Tiebreaker", "Closest answer wins. Clear the question to leave the slide out.") + `<div class="panel">${text("tiebreak.q", "Question", { area: 3, max: 300 })}${text("tiebreak.a", "Answer", { max: 40 })}${text("tiebreak.x", "Line under the answer", { area: 2, max: 200 })}${text("tiebreak.notes", "Notes for the quizmaster", { area: 2 })}</div>`;
  const finaleHtml = () => head("Final slide", "Shown once the winners have been revealed.") + `<div class="panel">${text("finale.title", "Heading", { max: 40 })}${text("finale.line", "Main line", { max: 80 })}${text("finale.joke", "Last word", { area: 2, max: 240 })}</div>`;
  const sparesHtml = () => head("Spare questions", "Only on the quizmaster’s remote, in case you need extras.") +
    `<div class="cards" data-list="spares">${(doc.spares || []).map((d, i) => `<div class="card open"><div class="card-body"><div class="row-3">${text(`spares.${i}.kind`, "Type", { max: 40 })}${text(`spares.${i}.q`, "Question", { area: 1 })}${text(`spares.${i}.a`, "Answer", {})}</div><div class="tools">${tools("spares", i, doc.spares.length)}</div></div></div>`).join("")}</div>
    <button type="button" class="b add" data-act="add-item">+ Add a spare</button>`;
  const addHtml = () => head("Add a round", "Pick a kind. You can have more than one of each, and rename it to anything you like.") +
    `<div class="formats">${FORMATS.map((f) => `<button type="button" class="fmt" data-fmt="${f.id}" style="--c:${f.colour}"><b>${esc(f.name)}</b><span>${esc(f.about)}</span></button>`).join("")}</div>`;

  const tools = (what, i, n) => `<button type="button" class="t" data-act="up" data-i="${i}"${i === 0 ? " disabled" : ""} aria-label="Move up">↑</button><button type="button" class="t" data-act="down" data-i="${i}"${i === n - 1 ? " disabled" : ""} aria-label="Move down">↓</button><button type="button" class="t" data-act="copy" data-i="${i}">Copy</button><button type="button" class="t red" data-act="del" data-i="${i}">Delete</button>`;

  function roundHtml(ri) {
    const r = doc.rounds[ri], b = "rounds." + ri, f = formatOf(r), k = S.listOf(r), items = r[k] || (r[k] = []), single = !["questions", "lists"].includes(k);
    return `<div class="rh" style="--c:${f.colour}"><div class="rh-t"><p class="sub">${esc(f.name)}</p><h1>${esc(r.show || "Untitled round")}</h1></div>
        <div class="rh-do"><label class="switch"><input type="checkbox" data-act="toggle" ${r.draft ? "" : "checked"}><span></span>${r.draft ? "Off: not in the quiz" : "In the quiz"}</label>
        <button type="button" class="t" data-act="r-up"${ri === 0 ? " disabled" : ""}>↑ Earlier</button><button type="button" class="t" data-act="r-down"${ri === doc.rounds.length - 1 ? " disabled" : ""}>↓ Later</button><button type="button" class="t" data-act="r-copy">Copy round</button><button type="button" class="t red" data-act="r-del">Delete round</button></div></div>
      <details class="panel fold" ${open === -1 && !items.length ? "open" : ""}><summary>Round name, intro, points and clock</summary><div class="fold-in">
        ${text(b + ".show", "Name of the show", { half: 1, max: 40 })}${text(b + ".name", "Name of the round", { half: 1, max: 60 })}
        ${text(b + ".blurb", "Introduction", { area: 2, max: 260 })}${text(b + ".scoring", "How it’s scored (shown to teams)", { max: 100 })}
        ${single ? num(b + ".points", "Points for a right answer", { max: 20 }) : ""}${single && !["categories", "puzzles", "conundrums"].includes(k) ? num(b + ".half", "Points for half right", { max: 20, help: "0 for no half marks" }) : ""}${k !== "categories" ? num(b + ".timer", "Clock, in seconds", { max: 600, help: "0 for no clock" }) : ""}
        ${single ? choice(b + ".kind", "How teams answer", [["buzz", "Buzzers"], ["paper", "Everyone writes an answer"]], {}) : ""}
        ${k !== "questions" ? text(b + ".prompt", "Small heading on each " + NOUN[k], { max: 80 }) : ""}
        ${k === "smashes" ? `<fieldset><legend>Worked example on the intro slide</legend>${image(b + ".example.pic.img", "Picture")}${text(b + ".example.clue", "Written clue", { half: 1 })}${text(b + ".example.a", "Answer", { half: 1, upper: 1 })}</fieldset>` : ""}
        ${text(b + ".notes", "Notes for the quizmaster (on the remote only)", { area: 2 })}</div></details>
      <div class="qs-head"><h2>${k === "categories" ? "Categories" : NOUN[k][0].toUpperCase() + plural(2, NOUN[k]).slice(3)}</h2><span class="muted">${items.length ? plural(items.length, NOUN[k]) : ""}</span></div>
      <div class="cards" data-list="${b}.${k}">${items.map((d, i) => cardHtml(k, d, i, items.length, `${b}.${k}.${i}`)).join("") || `<p class="empty">Nothing here yet. Add the first ${NOUN[k]} below.</p>`}</div>
      <button type="button" class="b add" data-act="add-item">+ Add ${NOUN[k] === "sound" || !/^[aeiou]/.test(NOUN[k]) ? "a" : "an"} ${NOUN[k]}</button>
      ${["smashes", "pictures"].includes(k) ? '<p class="help pad">Pictures you add here are stored on this password-protected site. For a patient photo, leave the picture empty and add it on the quiz screen’s setup page instead: it then stays on that computer.</p>' : ""}`;
  }

  const LABEL = {
    questions: (d) => [d.q, d.a], smashes: (d) => [d.parts || [d.c1, d.c2].filter(Boolean).join(" + "), d.a], puzzles: (d) => [(d.e || "") + (d.suffix || ""), d.a], categories: (d) => [d.cat, plural((d.clues || []).filter((c) => c.a).length, "clue")],
    lists: (d) => [d.q, plural((d.answers || []).length, "answer")], pictures: (d) => [d.q || d.a, d.q ? d.a : ""], phrases: (d) => [d.p, d.a], sounds: (d) => [d.a, d.x], conundrums: (d) => [d.s, d.a]
  };
  const THUMB = { questions: (d) => d.img, smashes: (d) => d.pic && d.pic.img, pictures: (d) => d.img, sounds: (d) => d.img };
  function cardHtml(k, d, i, n, b) {
    const isOpen = i === open, [t, a] = LABEL[k](d), th = THUMB[k] && THUMB[k](d);
    return `<article class="card${isOpen ? " open" : ""}" data-i="${i}"><div class="card-top"${isOpen ? "" : ' draggable="true"'}>
        <button type="button" class="card-h" data-act="open" data-i="${i}" aria-expanded="${isOpen}"><span class="n">${i + 1}</span>${th ? `<img src="${esc(th)}" alt="">` : ""}<span class="ct"><b>${esc(t) || '<em>New, nothing written yet</em>'}</b><span>${esc(a)}</span></span></button>
        <div class="tools">${tools(k, i, n)}</div></div>
      <p class="card-warn" data-warn="${i}"></p>
      ${isOpen ? `<div class="card-body">${BODY[k](b, d)}</div>` : ""}</article>`;
  }
  const extras = (b, o) => `<details class="more"${(at(b + ".accept") || at(b + ".not") || []).length ? " open" : ""}><summary>Other answers to accept or refuse</summary><div class="fold-in">
      ${many(b + ".accept", "Also accept", { half: 1, help: "Typos, capitals and US spelling are already fine." })}${many(b + ".not", "Never accept", { half: 1, help: "Wrong answers that look too much like the right one." })}
      <div class="f"><label for="try${b}">Try an answer</label><div class="try"><input id="try${b}" type="text" data-try="${b}" placeholder="Type what a team might write"><span class="try-r" data-tried="${b}"></span></div></div></div></details>`;
  const BODY = {
    questions: (b) => text(b + ".q", "Question", { area: 2, max: 320 }) + text(b + ".a", "Answer", { half: 1, max: 90 }) + text(b + ".x", "Line under the answer", { half: 1, max: 160 }) + image(b + ".img", "Picture beside the question (optional)") + extras(b),
    smashes: (b, d) => {
      const on = d.pic ? d.pic.on : 0;
      const side = (n) => `<fieldset><legend>Clue ${n}</legend><div class="seg" data-side="${n}"><button type="button" data-v="pic" class="${on === n ? "on" : ""}">Picture</button><button type="button" data-v="text" class="${on === n ? "" : "on"}">Written</button></div>
        ${on === n ? image(b + ".pic.img", "Picture") + text(b + ".pic.name", "What it shows (for your notes)", { max: 60 }) + text(`${b}.c${n}`, "Written version, in case the picture won’t load", { area: 2, max: 160 }) : text(`${b}.c${n}`, "Clue", { area: 2, max: 160 })}</fieldset>`;
      return `<div class="two">${side(1)}${side(2)}</div>` + text(b + ".a", "Smashed answer", { half: 1, max: 60, upper: 1 }) + text(b + ".parts", "The two halves, shown above the answer", { half: 1, max: 90, eg: "Santa + Anastomosis" }) + text(b + ".line", "Joke for the quizmaster to read out", { max: 160 }) + extras(b);
    },
    puzzles: (b) => text(b + ".e", "Emoji", { half: 1, max: 40, help: "Windows key + . or Ctrl + Cmd + Space opens the emoji list." }) + text(b + ".suffix", "Letters after the emoji (optional)", { half: 1, max: 12 }) + text(b + ".a", "Answer", { half: 1, max: 60 }) + text(b + ".x", "Line under the answer", { half: 1, max: 160 }) + text(b + ".how", "How it works (for the quizmaster)", { max: 200 }) + extras(b),
    categories: (b, d) => text(b + ".cat", "Category", { max: 70 }) + `<div class="clues"><div class="clue-h"><span>Answer</span><span>Letters on screen</span><span>Extra (optional)</span><span></span></div>${(d.clues || []).map((c, j) => `<div class="clue-r">
        <input type="text" aria-label="Answer ${j + 1}" data-path="${b}.clues.${j}.a" data-vowels="${b}.clues.${j}" value="${esc(c.a || "")}"><input type="text" class="mono" aria-label="Letters ${j + 1}" data-path="${b}.clues.${j}.c" data-upper="1" value="${esc(c.c || "")}"><input type="text" aria-label="Extra ${j + 1}" data-path="${b}.clues.${j}.x" value="${esc(c.x || "")}">
        <span class="clue-do"><button type="button" class="t" data-act="mix" data-j="${j}" title="Move the spaces">Mix</button><button type="button" class="t red" data-act="clue-del" data-j="${j}" aria-label="Delete clue ${j + 1}">×</button></span></div>`).join("")}</div>
        <p class="help">Type the answer and the letters fill themselves in. Mix moves the spaces somewhere else.</p><button type="button" class="b" data-act="clue-add">+ Add a clue</button>`,
    lists: (b, d) => text(b + ".q", "Question", { area: 2, max: 200, eg: "Name any of Santa’s reindeer" }) + many(b + ".answers", "Right answers", { rows: 6, half: 1, help: "One on each line, in the order you want them shown." }) + many(b + ".also", "Right, but not shown on the slide", { rows: 2, half: 1 }) +
      `<div class="f"><label for="map${b}">Other names for an answer</label><textarea id="map${b}" data-map="${b}.accept" rows="2" placeholder="Donner = Donder, Dunder">${esc(Object.entries(d.accept || {}).map(([k, v]) => `${k} = ${v.join(", ")}`).join("\n"))}</textarea><p class="help">One answer on each line, then = and its other names.</p></div>` +
      many(b + ".not", "Never accept", { half: 1 }) + text(b + ".note", "Line under the list", { half: 1, max: 200 }) + `<div class="f"><label for="try${b}">Try an answer</label><div class="try"><input id="try${b}" type="text" data-try="${b}" data-list="1" placeholder="Type what a team might write"><span class="try-r" data-tried="${b}"></span></div></div>`,
    pictures: (b) => image(b + ".img", "Picture") + text(b + ".q", "Question for this picture (optional)", { max: 90, help: "Leave empty to use the round’s heading." }) + text(b + ".a", "Answer", { half: 1, max: 70 }) + text(b + ".x", "Line under the answer", { half: 1, max: 90 }) + extras(b),
    phrases: (b) => text(b + ".p", "Phrase", { area: 2, max: 220 }) + text(b + ".a", "Who says it", { half: 1, max: 50 }) + text(b + ".x", "Line under the name", { half: 1, max: 90 }) + extras(b),
    sounds: (b) => audio(b + ".audio", "Sound") + num(b + ".from", "Start at (seconds)", { max: 7200, step: 0.1, blank: 1 }) + num(b + ".to", "Stop at (seconds)", { max: 7200, step: 0.1, blank: 1, help: "Empty plays to the end" }) + '<p class="help pad">Got one long recording? Add it to each sound and give each its own start and stop.</p>' + text(b + ".a", "Answer", { half: 1, max: 60 }) + text(b + ".x", "Line under the answer", { half: 1, max: 120 }) + image(b + ".img", "Picture with the answer (optional)") + extras(b),
    conundrums: (b) => text(b + ".a", "Answer", { half: 1, max: 16, upper: 1 }) + `<div class="f half"><label for="scr${b}">Scrambled letters</label><div class="try"><input id="scr${b}" type="text" class="mono" data-path="${b}.s" data-upper="1" maxlength="16" value="${esc(at(b + ".s") || "")}"><button type="button" class="b" data-act="shuffle">Shuffle</button></div><p class="help">Nine letters looks best. Up to 16 fit.</p></div>` + text(b + ".hint", "Hint", { half: 1, max: 60 }) + text(b + ".line", "Joke for the quizmaster to read out", { half: 1, max: 160 })
  };

  // Notes on each card about what's missing.
  function cardNotes() {
    const ri = roundIx(); if (ri < 0) return;
    const r = doc.rounds[ri], k = S.listOf(r);
    (r[k] || []).forEach((d, i) => { const el = $(`[data-warn="${i}"]`); if (!el) return; const p = problems(k, d); el.textContent = p.length ? p.join(". ") + "." + (usable(k, d) ? "" : " It won’t be in the quiz until then.") : ""; });
  }
  function grow(t) { t.style.height = "auto"; t.style.height = Math.min(420, t.scrollHeight + 2) + "px"; }

  /* ---------------- Typing ---------------- */
  // Take out the vowels and move the spaces around.
  function squash(answer) {
    const c = consonants(answer); let out = "", i = 0;
    while (i < c.length) { const left = c.length - i, n = left <= 4 ? left : Math.min(left - 2, 2 + Math.floor(Math.random() * 4)); out += (out ? " " : "") + c.slice(i, i + n); i += n; }
    return out;
  }
  function shuffled(w) {
    const L = letters(w).split(""); if (new Set(L).size < 2) return L.join("");
    for (let t = 0; t < 40; t++) { for (let i = L.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [L[i], L[j]] = [L[j], L[i]]; } if (L.join("") !== letters(w)) break; }
    return L.join("");
  }
  $("#main").addEventListener("input", (e) => {
    const t = e.target;
    if (t.tagName === "TEXTAREA") grow(t);
    if (t.dataset.try) { tryAnswer(t); return; }
    if (t.dataset.map) {
      const o = {}; lines(t.value).forEach((l) => { const i = l.indexOf("="); if (i < 1) return; const v = l.slice(i + 1).split(",").map((x) => x.trim()).filter(Boolean); if (v.length) o[l.slice(0, i).trim()] = v; });
      put(t.dataset.map, Object.keys(o).length ? o : undefined); touch(); return;
    }
    if (!t.dataset.path) return;
    if (t.dataset.upper) { const p = t.selectionStart, u = t.value.toUpperCase(); if (u !== t.value) { t.value = u; t.setSelectionRange(p, p); } }
    const v = t.dataset.type === "lines" ? lines(t.value) : t.dataset.type === "num" ? (t.value === "" ? undefined : Math.max(0, +t.value || 0)) : t.value;
    // Missing Vowels: keep the letters in step with the answer unless they've been changed by hand to something else.
    if (t.dataset.vowels) {
      const b = t.dataset.vowels, was = at(b) || {}, auto = !was.c || letters(was.c) === consonants(was.a);
      put(t.dataset.path, v);
      if (auto) { const c = squash(v); put(b + ".c", c); const f = $(`[data-path="${b}.c"]`); if (f) f.value = c; }
      touch(); return;
    }
    put(t.dataset.path, v && Array.isArray(v) && !v.length ? undefined : v);
    if (/\.show$/.test(t.dataset.path)) { const h = $(".rh h1"); if (h) h.textContent = v || "Untitled round"; }
    const card = t.closest(".card"); if (card && card.dataset.i) { const ri = roundIx(), k = ri >= 0 && S.listOf(doc.rounds[ri]); if (k) { const [a, b] = LABEL[k](doc.rounds[ri][k][+card.dataset.i]); $(".ct b", card).textContent = a || "New, nothing written yet"; $(".ct span", card).textContent = b || ""; } }
    touch();
  });
  function tryAnswer(t) {
    const d = at(t.dataset.try), out = $(`[data-tried="${t.dataset.try}"]`);
    if (!t.value.trim()) { out.textContent = ""; out.className = "try-r"; return; }
    const item = t.dataset.list ? { list: (d.answers || []).concat(d.also || []).map((x) => ({ a: x, accept: (d.accept || {})[x] || [] })), not: d.not } : d;
    const r = S.markText(item, t.value);
    out.className = "try-r " + (r.ok ? "ok" : "no"); out.textContent = r.ok ? "✓ Right" + (r.key && t.dataset.list ? ": " + r.key : "") : r.check ? "✗ Wrong, but flagged to you as close" : "✗ Wrong";
  }

  /* ---------------- Buttons ---------------- */
  function listAt() { const l = $(".cards[data-list]"); if (!l) return null; const p = l.dataset.list; if (!at(p)) put(p, []); return { path: p, arr: at(p) }; }
  // Do something that can be undone from the message that pops up.
  function undoable(msg, fn) { const before = JSON.stringify(doc), was = { sel, open }; fn(); draw(true); touch(); toast(msg, () => { undoLive = false; doc = JSON.parse(before); sel = was.sel; open = was.open; draw(true); touch(); }); undoLive = true; }
  function move(arr, a, b) { if (b < 0 || b >= arr.length) return false; arr.splice(b, 0, arr.splice(a, 1)[0]); return true; }

  $("#nav").addEventListener("click", (e) => { const b = e.target.closest("[data-sel]"); if (!b) return; sel = b.dataset.sel; open = -1; setStep(0); draw(); $("#main").focus({ preventScroll: true }); });
  $("#main").addEventListener("change", (e) => {
    const t = e.target;
    if (t.type === "file" && t.files[0]) { upload(t.closest("[data-media]"), t.files[0]); return; }
    if (t.dataset.act === "toggle") { const r = doc.rounds[roundIx()]; if (t.checked) delete r.draft; else r.draft = true; draw(true); touch(); }
  });
  $("#main").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    const act = b.dataset.act, i = +b.dataset.i, ri = roundIx();
    if (b.dataset.fmt) { addRound(b.dataset.fmt); return; }
    const ch = b.closest("[data-choice]"); if (ch) { put(ch.dataset.choice, b.dataset.v); draw(true); touch(); return; }
    const side = b.closest("[data-side]");
    if (side) { const p = listAt().path + "." + open, d = at(p), n = +side.dataset.side; if (b.dataset.v === "pic") d.pic = Object.assign({ key: "p" + S.rand(8), name: "", img: "" }, d.pic, { on: n }); else if (d.pic && d.pic.on === n) d.pic.on = n === 1 ? 2 : 1; draw(true); touch(); return; }
    if (act === "clear-media") { const m = b.closest("[data-media]"); undoable("Removed.", () => put(m.dataset.target, "")); return; }
    if (act === "open") { open = open === i ? -1 : i; setStep(0); draw(true); if (open >= 0) focusCard(open, false); return; }
    if (act === "add-item") {
      const l = listAt(); if (sel === "spares") { l.arr.push({ kind: "", q: "", a: "" }); draw(true); touch(); const f = $$(".card input").slice(-2)[0]; if (f) f.focus(); return; }
      const k = l.path.split(".").pop(); l.arr.push(BLANK[k]()); open = l.arr.length - 1; setStep(0); draw(true); touch(); focusCard(open, true); return;
    }
    if (["up", "down", "copy", "del"].includes(act)) {
      const l = listAt(), d = l.arr[i];
      if (act === "del") { undoable("Deleted.", () => { l.arr.splice(i, 1); if (open === i) open = -1; else if (open > i) open--; }); return; }
      if (act === "copy") { const c = clone(d); if (c.key) c.key = "p" + S.rand(8); if (c.pic && c.pic.key) c.pic.key = "p" + S.rand(8); l.arr.splice(i + 1, 0, c); if (sel !== "spares") open = i + 1; draw(true); touch(); return; }
      const to = act === "up" ? i - 1 : i + 1; if (move(l.arr, i, to)) { if (open === i) open = to; else if (open === to) open = i; draw(true); touch(); } return;
    }
    if (act === "mix" || act === "clue-del" || act === "clue-add") {
      const d = at(listAt().path + "." + open), j = +b.dataset.j; d.clues = d.clues || [];
      if (act === "mix") d.clues[j].c = squash(d.clues[j].a); else if (act === "clue-add") d.clues.push({ c: "", a: "", x: "" }); else { undoable("Clue deleted.", () => d.clues.splice(j, 1)); return; }
      draw(true); touch(); return;
    }
    if (act === "shuffle") { const d = at(listAt().path + "." + open); d.s = shuffled(d.a); draw(true); touch(); return; }
    if (ri < 0) return;
    if (act === "r-up" && move(doc.rounds, ri, ri - 1) || act === "r-down" && move(doc.rounds, ri, ri + 1)) { draw(true); touch(); return; }
    if (act === "r-copy") { const c = clone(doc.rounds[ri]); c.id = "r" + S.rand(8); c.show = (c.show || "") + " (copy)"; doc.rounds.splice(ri + 1, 0, c); sel = "r:" + c.id; open = -1; draw(); touch(); toast("Round copied."); return; }
    if (act === "r-del") { const name = doc.rounds[ri].show || "Round"; undoable(name + " deleted.", () => { doc.rounds.splice(ri, 1); sel = doc.rounds[Math.min(ri, doc.rounds.length - 1)] ? "r:" + doc.rounds[Math.min(ri, doc.rounds.length - 1)].id : "add"; open = -1; }); }
  });
  function focusCard(i, first) { const c = $(`.card[data-i="${i}"]`); if (!c) return; c.scrollIntoView({ block: "nearest", behavior: "smooth" }); if (first) { const f = $(".card-body input:not([type=file]), .card-body textarea", c); if (f) f.focus({ preventScroll: true }); } }
  function addRound(id) {
    const f = FORMATS.find((x) => x.id === id), r = Object.assign({ id: "r" + S.rand(8), theme: f.id }, clone(f.make)); r[f.list] = [];
    doc.rounds.push(r); sel = "r:" + r.id; open = -1; draw(); touch(); toast(f.name + " added at the end. Use ↑ Earlier to move it.");
  }

  /* Dragging questions, and rounds in the list on the left */
  let drag = null;
  document.addEventListener("dragstart", (e) => {
    const c = e.target.closest && (e.target.closest(".card-top") || e.target.closest(".nv-r")); if (!c) return;
    drag = c.matches(".nv-r") ? { round: true, i: +c.dataset.ri, el: c } : { i: +c.closest(".card").dataset.i, el: c.closest(".card") };
    e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", "x"); setTimeout(() => drag && drag.el.classList.add("dragging"), 0);
  });
  const overWhat = (e) => { const t = e.target.closest && e.target.closest(drag && drag.round ? ".nv-r" : ".card"); return t && t !== (drag && drag.el) ? t : null; };
  document.addEventListener("dragover", (e) => {
    const m = e.target.closest && e.target.closest(".drop");
    if (!drag) { if (m) { e.preventDefault(); m.classList.add("over"); } return; }
    e.preventDefault(); $$(".drop-at").forEach((x) => x.classList.remove("drop-at")); const t = overWhat(e); if (t) t.classList.add("drop-at");
  });
  document.addEventListener("dragleave", (e) => { const m = e.target.closest && e.target.closest(".drop"); if (m && !m.contains(e.relatedTarget)) m.classList.remove("over"); });
  document.addEventListener("drop", (e) => {
    const m = e.target.closest && e.target.closest(".drop");
    if (!drag) { if (m) { e.preventDefault(); m.classList.remove("over"); if (e.dataTransfer.files[0]) upload(m.closest("[data-media]"), e.dataTransfer.files[0]); } return; }
    e.preventDefault(); const t = overWhat(e), d = drag; drag = null; d.el.classList.remove("dragging"); if (!t) return;
    if (d.round) move(doc.rounds, d.i, +t.dataset.ri); else { move(listAt().arr, d.i, +t.dataset.i); open = -1; }
    draw(true); touch();
  });
  document.addEventListener("dragend", () => { if (drag) drag.el.classList.remove("dragging"); drag = null; $$(".drop-at").forEach((x) => x.classList.remove("drop-at")); });

  /* ---------------- Pictures and sounds ---------------- */
  // Shrink photos to a sensible size. This also strips anything hidden in the file, such as where it was taken.
  async function shrink(file) {
    const url = URL.createObjectURL(file);
    try {
      const im = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error("That file won’t open as a picture here. iPhone HEIC photos often don’t: save it as a JPG or PNG first.")); i.src = url; });
      const w = im.naturalWidth || 1200, h = im.naturalHeight || 900, k = Math.min(1, 1800 / Math.max(w, h)), c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k)); const g = c.getContext("2d"); g.drawImage(im, 0, 0, c.width, c.height);
      const blob = (type, q) => new Promise((ok) => c.toBlob(ok, type, q));
      let b = await blob("image/webp", 0.88);
      if (!b || b.type !== "image/webp") { g.globalCompositeOperation = "destination-over"; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); b = await blob("image/jpeg", 0.88); }
      if (!b) throw new Error("That picture couldn’t be read. Try another file.");
      return b;
    } finally { URL.revokeObjectURL(url); }
  }
  async function upload(box, file) {
    const path = box.dataset.target, note = $(".help", box), was = doc;
    note.className = "help"; note.textContent = "Uploading…"; box.classList.add("busy");
    try {
      let body = file, type = file.type;
      if (box.dataset.media === "image") { body = await shrink(file); type = body.type; }
      else {
        const ext = (file.name.split(".").pop() || "").toLowerCase(); type = type || { mp3: "audio/mpeg", m4a: "audio/mp4", wav: "audio/wav", ogg: "audio/ogg", aac: "audio/aac" }[ext] || "";
        if (!/^audio\//.test(type)) throw new Error("That isn’t a sound file. Use MP3, M4A or WAV."); if (file.size > 12 * 1024 * 1024) throw new Error("That file is over 12 MB. Try a shorter clip, or save it as MP3.");
      }
      const r = await api("/api/media", "POST", body, type);
      if (doc !== was) return;
      put(path, r.url); draw(true); touch();
    } catch (e) { box.classList.remove("busy"); note.className = "help bad"; note.textContent = e.message; }
  }

  /* ---------------- Preview ---------------- */
  let pvT = null, pvReady = false;
  window.addEventListener("message", (e) => { if (e.origin === location.origin && e.data && e.data.type === "preview-ready") { pvReady = true; preview(); } });
  function setStep(s) { step = s; $$("#pvStep button").forEach((b) => b.classList.toggle("on", +b.dataset.s === s)); }
  function preview() { clearTimeout(pvT); pvT = setTimeout(sendPreview, 160); }
  function sendPreview() {
    if (!pvReady || !doc) return;
    const ri = roundIx(); let place, note = "";
    if (ri >= 0) {
      const r = doc.rounds[ri], k = S.listOf(r);
      place = open < 0 ? { round: r.id, kind: "title" } : k === "questions" && step ? { round: r.id, kind: "answers" } : { round: r.id, n: open + 1 };
      note = open < 0 ? "Open a " + NOUN[k] + " to see its slide." : k === "questions" ? "All the answers in this round are shown together." : "";
    } else place = { kind: sel === "rules" ? "rules" : sel === "tiebreak" && doc.tiebreak && doc.tiebreak.q ? "tiebreak" : sel === "finale" ? "finale" : "lobby" };
    $("#pvStep").style.visibility = (ri >= 0 && open >= 0) || place.kind === "tiebreak" ? "" : "hidden"; $("#pvNote").textContent = note;
    $("#frame").contentWindow.postMessage({ type: "preview", quiz: doc, at: place, step: place.kind === "finale" ? 1 : step }, location.origin);
  }
  $("#pvStep").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { setStep(+b.dataset.s); preview(); } });
  $("#pvToggle").addEventListener("click", () => document.body.classList.add("show-pv")); $("#pvClose").addEventListener("click", () => document.body.classList.remove("show-pv"));

  /* ---------------- Messages and dialogs ---------------- */
  let toastT = null;
  function toast(t, undo) {
    const el = $("#toast"); el.innerHTML = `<span>${esc(t)}</span>${undo ? '<button type="button">Undo</button>' : ""}`; el.classList.add("on");
    if (undo) $("button", el).onclick = () => { el.classList.remove("on"); undo(); };
    clearTimeout(toastT); toastT = setTimeout(() => { el.classList.remove("on"); undoLive = false; }, undo ? 9000 : 4000);
  }
  // A small form in a box. go() returns a problem to show, or nothing when it worked.
  function ask(html, go) {
    const d = $("#dlg"); d.innerHTML = `<form method="dialog">${html}<p class="err" role="alert"></p></form>`; d.showModal();
    const f = $("form", d);
    f.onsubmit = async (e) => { e.preventDefault(); const b = $("[type=submit]", f); if (b) b.disabled = true; let bad; try { bad = await go(f); } catch (x) { bad = x.message; } if (b) b.disabled = false; if (bad) $(".err", f).textContent = bad; else d.close(); };
    d.onclick = (e) => { if (e.target.closest("[data-close]")) d.close(); };
  }
  const foot = (t, red) => `<div class="dlg-f"><button type="button" class="b" data-close>Cancel</button><button type="submit" class="b ${red ? "redb" : "dark"}">${esc(t)}</button></div>`;

  function newQuiz() {
    const next = /\d{4}\s*$/.test(doc.title || "") ? doc.title.replace(/(\d{4})\s*$/, (y) => String(+y + 1)) : (doc.title || "Quiz") + " (copy)";
    ask(`<h2>New quiz</h2><div class="f"><label for="nqT">Title</label><input id="nqT" type="text" maxlength="60" value="${esc(next)}"></div>
      <label class="radio"><input type="radio" name="how" value="copy" checked><span><b>Start from a copy of “${esc(doc.title)}”</b>Keeps the rounds, wording and pictures, ready to change.</span></label>
      <label class="radio"><input type="radio" name="how" value="shell"><span><b>Same rounds, no questions</b>Keeps the round names, intros and scoring.</span></label>
      <label class="radio"><input type="radio" name="how" value="blank"><span><b>Start from nothing</b>Add your own rounds.</span></label>${foot("Make it")}`, async (f) => {
      const how = f.how.value, title = $("#nqT", f).value.trim(); if (!title) return "Give it a title.";
      await save(); let data = null;
      if (how === "shell") { data = clone(doc); data.rounds.forEach((r) => { r[S.listOf(r)] = []; }); data.spares = []; }
      if (how === "blank") data = { rounds: [], spares: [], rules: clone(doc.rules || {}), join: clone(doc.join || {}), finale: { title: "Merry Christmas", line: "", joke: "" }, tiebreak: {}, eyebrow: doc.eyebrow, tagline: "" };
      const q = await api("/api/quizzes", "POST", how === "copy" ? { from: cur.id, title } : { data, title });
      await refresh(q.id); toast("Made “" + title + "”. The old one is still there in the list.");
    });
  }
  const when = (t) => new Date(t).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const MENU = {
    async history() {
      await save(); const h = await api(`/api/quizzes/${cur.id}/history`);
      ask(`<h2>Earlier versions</h2>${h.length ? `<p class="muted">Going back is safe: how it looks now is kept here too.</p><div class="hist">${h.map((v, i) => `<label class="radio"><input type="radio" name="v" value="${v.version}"${i ? "" : " checked"}><span><b>${esc(when(v.at))}</b>${esc(v.title)}, ${plural(v.rounds, "round")}</span></label>`).join("")}</div>${foot("Go back to this one")}` : `<p>Nothing yet. A copy is kept every few minutes while you make changes.</p><div class="dlg-f"><button type="button" class="b" data-close>Close</button></div>`}`,
        async (f) => { await api(`/api/quizzes/${cur.id}/restore`, "POST", { version: +f.v.value }); await load(cur.id); toast("Done. That version is back."); });
    },
    password() {
      ask(`<h2>Change the password</h2><p class="muted">Everyone else who’s signed in will need the new one.</p><input type="text" autocomplete="username" value="quizmaster" hidden>
        <div class="f"><label for="po">Current password</label><input id="po" type="password" autocomplete="current-password" required></div><div class="f"><label for="p1">New password (at least 10 characters)</label><input id="p1" type="password" autocomplete="new-password" minlength="10" required></div><div class="f"><label for="p2">New password again</label><input id="p2" type="password" autocomplete="new-password" required></div>${foot("Change it")}`,
        async (f) => { if ($("#p1", f).value !== $("#p2", f).value) return "Those two don’t match."; await api("/api/password", "POST", { old: $("#po", f).value, password: $("#p1", f).value }); toast("Password changed."); });
    },
    delete() {
      if (cur.active) { toast("This quiz is on the quiz screen. Put another one there first, then you can delete this."); return; }
      ask(`<h2>Delete “${esc(cur.title)}”?</h2><p>This deletes the quiz, its earlier versions and any pictures only it uses. It can’t be undone.</p>${foot("Delete it", true)}`, async () => { dirty = false; clearTimeout(saveT); await api("/api/quizzes/" + cur.id, "DELETE"); await refresh(); toast("Deleted."); });
    },
    async logout() { await save(); await api("/api/logout", "POST", {}); dirty = false; location.href = "/"; }
  };
  $("#menu").addEventListener("click", (e) => { const b = e.target.closest("[data-m]"); if (!b) return; $("#menu").open = false; Promise.resolve(MENU[b.dataset.m]()).catch((x) => toast(x.message)); });
  document.addEventListener("click", (e) => { if (!e.target.closest("#menu")) $("#menu").open = false; });
  $("#newQuiz").addEventListener("click", newQuiz);

  /* ---------------- Loading ---------------- */
  function drawPick() { $("#quizPick").innerHTML = list.map((q) => `<option value="${q.id}"${cur && q.id === cur.id ? " selected" : ""}>${esc(q.title)}${q.active ? " · on the quiz screen" : ""}</option>`).join(""); }
  $("#quizPick").addEventListener("change", async (e) => { const id = e.target.value; await save(); if (dirty) { drawPick(); toast("Your last change hasn’t saved yet. Try again in a moment."); return; } load(id); });
  async function load(id) {
    const q = await api("/api/quizzes/" + id); cur = q; doc = q.data; delete q.data;
    ["rules", "join", "finale", "tiebreak"].forEach((k) => { doc[k] = doc[k] || {}; }); doc.rounds = doc.rounds || []; doc.spares = doc.spares || [];
    doc.rounds.forEach((r) => { r.id = r.id || "r" + S.rand(8); });
    dirty = false; stopped = false; if (sel.startsWith("r:") && roundIx() < 0) sel = "title"; open = -1; setStep(0);
    history.replaceState(null, "", "/edit?quiz=" + id); document.title = (doc.title || "Quiz") + " · Editor"; drawPick(); statusBar(); setSave("Saved"); draw();
  }
  async function refresh(id) { list = await api("/api/quizzes"); const want = id || S.params.get("quiz"); await load((list.find((q) => q.id === want) || list.find((q) => q.active) || list[0]).id); }
  window.__edit = { doc: () => doc, cur: () => cur };
  refresh().catch((e) => { $("#main").innerHTML = `<p class="err">${esc(e.message)}</p>`; });
})();
