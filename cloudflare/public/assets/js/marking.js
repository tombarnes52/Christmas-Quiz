/* Marks typed answers. Forgives capitals, punctuation, typos, sound-alike spelling and
   US spelling. Strict about numbers, so George III never passes for George II. */
(function () {
  "use strict";
  const S = window.Shared || (window.Shared = {});

  const NUM = {};
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(" ").forEach((w, i) => { NUM[w] = i; });
  "zeroth first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth twentieth".split(" ").forEach((w, i) => { NUM[w] = i; });
  Object.assign(NUM, { fourty: 40, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100 });
  const ROMAN = {};
  "i ii iii iv v vi vii viii ix x xi xii xiii xiv xv xvi xvii xviii xix xx".split(" ").forEach((r, i) => { ROMAN[r] = i + 1; });

  // Words that never decide whether an answer is right.
  const SKIP = new Set("the a an its it is was were he she they saint st king queen sir mr mrs dr doctor prof professor um er".split(" "));

  function words(s) {
    return String(s == null ? "" : s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
      .replace(/[’'‘`´]/g, "").replace(/[&+]/g, " and ").replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
  }
  const drop = (w) => { const k = w.filter((x) => !SKIP.has(x)); return k; };
  function number(tok, roman) {
    if (/^\d+$/.test(tok)) return parseInt(tok, 10);
    const o = tok.match(/^(\d+)(st|nd|rd|th)$/); if (o) return parseInt(o[1], 10);
    if (tok in NUM) return NUM[tok];
    if (roman && tok in ROMAN) return ROMAN[tok];
    return null;
  }

  // UK and US spellings end up the same: haemorrhoid = hemorrhoid, colour = color.
  const PAIRS = { grey: "gray", tyre: "tire", tyres: "tires", aluminium: "aluminum", plough: "plow", pyjamas: "pajamas", mum: "mom", mummy: "mommy",
    cheque: "check", jewellery: "jewelry", moustache: "mustache", doughnut: "donut", doughnuts: "donuts", draught: "draft", mould: "mold", kerb: "curb", programme: "program", storey: "story", sceptic: "skeptic", whisky: "whiskey" };
  function us(w) {
    if (PAIRS[w]) return PAIRS[w];
    return w.replace(/ae|oe/g, "e").replace(/our/g, "or").replace(/sulph/g, "sulf")
      .replace(/([bcdfgkptv])re(s?)$/, "$1er$2").replace(/is(e|ed|es|er|ing|ation|ations)$/, "iz$1").replace(/ys(e|ed|es|er|ing)$/, "yz$1")
      .replace(/ogue(s?)$/, "og$1").replace(/ence$/, "ense").replace(/ll/g, "l");
  }
  // Roughly how it sounds: catches "seecum" and "fiakra".
  function sound(w) {
    return us(w).replace(/^kn/, "n").replace(/^wr/, "r").replace(/^ps/, "s").replace(/ph/g, "f").replace(/rh/g, "r").replace(/wh/g, "w")
      .replace(/ck|ch/g, "k").replace(/sh/g, "s").replace(/c(?=[eiy])/g, "s").replace(/[cq]/g, "k").replace(/x/g, "ks").replace(/z/g, "s").replace(/y/g, "i")
      .replace(/ee|ea|ie|ei/g, "e").replace(/oo|ou/g, "u").replace(/(.)\1+/g, "$1").replace(/(.{3,})e$/, "$1");
  }

  // Edits needed to turn a into b; swapping two neighbouring letters counts as one.
  function dist(a, b) {
    const m = a.length, n = b.length;
    if (!m || !n) return m + n;
    const d = Array.from({ length: m + 1 }, (_, i) => { const r = new Array(n + 1).fill(0); r[0] = i; return r; });
    for (let j = 0; j <= n; j++) d[0][j] = j;
    for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
    return d[m][n];
  }
  const slack = (len) => len <= 3 ? 0 : len <= 6 ? 1 : len <= 9 ? 2 : len <= 15 ? 3 : 4;

  // How far apart two word lists are, as a share of what's allowed. 0 = same, up to 1 = accept.
  function gap(u, t) {
    const j = (w, f) => (f ? w.map(f) : w).join("");
    const a = j(u), b = j(t);
    if (!a || !b) return 9;
    if (a === b || j(u, us) === j(t, us)) return 0;
    const lim = slack(b.length);
    const d = Math.min(dist(a, b), dist(j(u, us), j(t, us)));
    const p = dist(j(u, sound), j(t, sound)), pl = Math.max(0, lim - 1);
    let best = 9;
    if (d <= lim) best = d / Math.max(1, lim);
    else best = 1 + (d - lim) / Math.max(3, b.length);
    if (p <= pl) best = Math.min(best, 0.5 + p / (2 * Math.max(1, pl)));
    return best;
  }

  // Compare one typed answer with one accepted answer. Returns { g, extra }.
  function compare(text, accept) {
    const rawT = drop(words(accept));
    const tHasNum = rawT.some((w) => number(w, false) != null) || (rawT.length > 1 && rawT.slice(1).some((w) => w in ROMAN));
    const uAll = drop(words(text));
    if (!uAll.length || !rawT.length) return { g: 9, extra: 0 };
    let u = uAll, t = rawT;
    if (tHasNum) {
      const pick = (w, first) => { const nums = [], rest = []; w.forEach((x, i) => { const n = number(x, i > 0 || first); if (n != null) nums.push(n); else rest.push(x); }); return { nums, rest }; };
      const pt = pick(rawT, false), pu = pick(uAll, false);
      if (!pu.nums.length) {
        // Maybe the number word itself is misspelt ("thre").
        if (pt.rest.length || rawT.length !== 1) return { g: 9, extra: 0 };
        return { g: uAll.length === 1 && rawT[0].length >= 4 && dist(uAll[0], rawT[0]) <= 1 ? 0.9 : 9, extra: 0 };
      }
      if (pu.nums.join() !== pt.nums.join()) return { g: 9, extra: 0 };
      if (!pt.rest.length) return pu.rest.length <= 3 ? { g: 0, extra: pu.rest.length } : { g: 9, extra: 0 };
      u = pu.rest; t = pt.rest;
      if (!u.length) return { g: 9, extra: 0 };
    }
    let g = gap(u, t), extra = 0;
    // The answer inside a longer one ("Ebenezer Scrooge"), but not a list of guesses.
    const listy = /[,;\/]|\bor\b/i.test(text), negated = u.some((w) => /^(not|isnt|never)$/.test(w)) && !t.some((w) => /^(not|isnt|never)$/.test(w));
    if (g > 0 && !listy && !negated) {
      for (let size = Math.max(1, t.length - 1); size <= t.length + 1; size++) {
        const over = u.length - size;
        if (over < 1 || over > 3) continue;
        for (let i = 0; i + size <= u.length; i++) {
          const w = gap(u.slice(i, i + size), t);
          if (w <= 1 && w < g) { g = w; extra = over; }
        }
      }
    }
    return { g, extra };
  }

  /* item: { a, accept: [], not: [] } or { list: [{ a, accept }] }
     Returns { ok, key, check }: check means "worth a glance from the quizmaster". */
  S.markText = function (item, text) {
    const clean = String(text || "").trim();
    if (!clean) return { ok: false, key: "", check: false };
    const against = (o) => [o.a].concat(o.accept || []).map((x) => compare(clean, x)).reduce((p, c) => (c.g < p.g ? c : p), { g: 9, extra: 0 });
    let best = { g: 9, extra: 0 }, key = "";
    if (item.list) item.list.forEach((o) => { const r = against(o); if (r.g < best.g) { best = r; key = o.a; } });
    else { best = against(item); key = item.a; }
    const wrong = (item.not || []).map((x) => compare(clean, x).g).reduce((p, c) => Math.min(p, c), 9);
    if (wrong <= 1 && wrong <= best.g) return { ok: false, key: "", check: false };
    const ok = best.g <= 1;
    return { ok, key: ok ? key : "", check: ok ? best.extra > 0 || best.g > 0.6 : best.g < 1.35 };
  };

  /* Mark every team on one item. texts: { teamId: "typed" }, over: { teamId: true|false } set by the quizmaster. */
  S.scoreItem = function (item, texts, over) {
    const out = {}; over = over || {};
    Object.keys(Object.assign({}, texts, over)).forEach((id) => {
      const text = texts[id] || "";
      const m = S.markText(item, text);
      const manual = typeof over[id] === "boolean";
      const ok = manual ? over[id] : m.ok;
      const same = words(text).map(us).join("") || id;
      out[id] = { x: text, ok, manual, check: !manual && m.check, key: ok ? (m.key || "typed:" + same) : "", pts: 0 };
    });
    Object.keys(out).forEach((id) => {
      const o = out[id]; if (!o.ok) return;
      if (item.list) o.pts = Object.keys(out).filter((k) => out[k].ok && out[k].key === o.key).length > 1 ? 1 : 3;
      else o.pts = item.pts || 1;
    });
    return out;
  };

  /* ---------------- What can be typed on each slide ---------------- */
  const one = (r, n, tag, q, d) => ({ id: r.id + "-" + tag, n, q, a: d.a, accept: d.accept || [], not: d.not || [], pts: r.points || 1 });
  S.typeItems = function (r) {
    const out = [];
    (r.questions || []).forEach((d, i) => out.push(one(r, i + 1, "q" + (i + 1), d.q, d)));
    (r.lists || []).forEach((d, i) => out.push({ id: r.id + "-q" + (i + 1), n: i + 1, q: d.q, a: "", note: d.note, not: d.not || [],
      list: d.answers.concat(d.also || []).map((x) => (typeof x === "string" ? { a: x, accept: (d.accept || {})[x] || [] } : x)) }));
    (r.smashes || []).forEach((d, i) => out.push(one(r, i + 1, "q" + (i + 1), [d.c1, d.c2].map((c, k) => (d.pic && d.pic.on === k + 1 ? "The picture on the big screen" : c)).join(" + "), d)));
    (r.puzzles || []).forEach((d, i) => out.push(one(r, i + 1, "q" + (i + 1), d.e + (d.suffix || ""), d)));
    let k = 0;
    (r.categories || []).forEach((c) => c.clues.forEach((d) => { k++; out.push(one(r, k, "q" + k, c.cat + ": " + d.c, d)); }));
    (r.pictures || []).forEach((d, i) => out.push(one(r, i + 1, "q" + (i + 1), d.q || "Picture " + (i + 1), d)));
    (r.phrases || []).forEach((d, i) => out.push(one(r, i + 1, "q" + (i + 1), "“" + d.p + "”", d)));
    (r.sounds || []).forEach((d, i) => out.push(one(r, i + 1, "q" + (i + 1), "Sound " + (i + 1), d)));
    (r.conundrums || []).forEach((d, i) => out.push(one(r, i + 1, "q" + (i + 1), d.s + (d.hint ? " (" + d.hint + ")" : ""), d)));
    return out;
  };

  /* Which items are on show, still open for typing, or answered, at this point in the quiz. */
  S.typeScope = function (slide, step) {
    if (!slide || slide.mode !== "type" || slide.kind === "title") return null;
    const items = S.typeItems(slide.round), ids = items.map((x) => x.id);
    const none = { items, shown: [], open: [], revealed: [], cur: null };
    if (slide.kind === "q") { const s = ids.slice(0, slide.qn); return { items, shown: s, open: s, revealed: [], cur: s[s.length - 1] }; }
    if (slide.kind === "answers") return { items, shown: ids, open: [], revealed: ids.slice(0, step), cur: ids[Math.min(step, ids.length - 1)] };
    if (slide.kind === "roundEnd") return { items, shown: ids, open: [], revealed: ids, cur: ids[ids.length - 1] };
    if (slide.kind === "vowels") {
      let before = 0; slide.round.categories.slice(0, slide.qn - 1).forEach((c) => { before += c.clues.length; });
      const i = before + Math.floor(step / 2), done = step % 2 === 1;
      return { items, shown: ids.slice(before, i + 1), open: done ? [] : [ids[i]], revealed: ids.slice(before, done ? i + 1 : i), cur: ids[i] };
    }
    const id = ids[slide.qn - 1]; if (!id) return none;
    return { items, shown: [id], open: step === 0 ? [id] : [], revealed: step > 0 ? [id] : [], cur: id };
  };
})();
