/* Christmas quiz on Cloudflare.
   - Everything needs the quizmaster password except joining as a team (and the remote, which has its own secret link).
   - Vault: one Durable Object holding the password, the quizzes, their history, and uploaded pictures and sounds.
   - Room: one Durable Object per quiz code, passing messages between the quiz screen, the phones and the remote. */
import { DurableObject } from "cloudflare:workers";

const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const unhex = (s) => new Uint8Array((s.match(/../g) || []).map((x) => parseInt(x, 16)));
const randomHex = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));
const sha = async (s) => crypto.subtle.digest("SHA-256", enc.encode(s));
// Compare without giving away, through timing, how much of a guess was right.
async function same(a, b) {
  const [x, y] = await Promise.all([sha(String(a)), sha(String(b))]);
  return crypto.subtle.timingSafeEqual(x, y);
}

const COOKIE = "__Host-quiz", DAYS = 30, MAX_MEDIA = 12 * 1024 * 1024, MAX_QUIZ = 1024 * 1024, CHUNK = 1024 * 1024;
const MEDIA_TYPES = /^(image\/(png|jpeg|webp|gif)|audio\/(mpeg|mp3|mp4|x-m4a|m4a|aac|wav|x-wav|wave|ogg|webm|flac))$/;

/* What anyone may load without the password. Everything else is locked. */
const OPEN_PAGES = { "/": "/index.html", "/play": "/play.html", "/remote": "/remote.html", "/login": "/login.html", "/setup": "/setup.html" };
const LOCKED_PAGES = { "/host": "/host.html", "/edit": "/edit.html" };
const OPEN_FILES = new Set(["/robots.txt", "/assets/css/fonts.css", "/assets/css/phone.css",
  "/assets/js/shared.js", "/assets/js/marking.js", "/assets/js/buzzers.js", "/assets/js/play.js", "/assets/js/remote.js", "/assets/js/login.js"]);

const HEADERS = {
  "Content-Security-Policy": "default-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' ws: wss:; frame-ancestors 'self'; base-uri 'none'; form-action 'self'; object-src 'none'",
  "X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin", "X-Robots-Tag": "noindex, nofollow",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()"
};
function wrap(res, extra) {
  const r = new Response(res.body, res);
  for (const [k, v] of Object.entries(HEADERS)) r.headers.set(k, v);
  for (const [k, v] of Object.entries(extra || {})) r.headers.set(k, v);
  return r;
}
const json = (obj, status, extra) => wrap(Response.json(obj, { status: status || 200 }), Object.assign({ "Cache-Control": "no-store" }, extra));

/* ---------------- Signing in ---------------- */
const hmacKey = (env) => crypto.subtle.importKey("raw", enc.encode(env.SESSION_KEY), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
async function makeCookie(env, ver) {
  const body = `${ver}.${Date.now() + DAYS * 86400e3}`;
  const sig = hex(await crypto.subtle.sign("HMAC", await hmacKey(env), enc.encode(body)));
  return `${COOKIE}=${body}.${sig}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${DAYS * 86400}`;
}
// Returns the password version the cookie was made for, or null. Pages and data also check it's the current one.
async function readCookie(request, env) {
  const m = (request.headers.get("Cookie") || "").match(new RegExp("(?:^|;\\s*)" + COOKIE + "=(\\d+)\\.(\\d+)\\.([0-9a-f]{64})"));
  if (!m || +m[2] < Date.now()) return null;
  const ok = await crypto.subtle.verify("HMAC", await hmacKey(env), unhex(m[3]), enc.encode(m[1] + "." + m[2]));
  return ok ? +m[1] : null;
}
async function signedIn(request, env, vault) {
  const ver = await readCookie(request, env);
  return ver != null && ver === (await vault.version());
}

export default {
  async fetch(request, env) {
    try { return await handle(request, env); }
    catch (e) {
      console.error(JSON.stringify({ message: "request failed", path: new URL(request.url).pathname, error: String(e && e.message || e) }));
      return json({ error: "Something went wrong. Try again." }, 500);
    }
  }
};

async function handle(request, env) {
  const url = new URL(request.url), path = url.pathname, method = request.method;
  const vault = env.VAULT.getByName("main");
  const asset = (p, plain) => env.ASSETS.fetch(new Request(new URL(p, url.origin), plain ? {} : { headers: request.headers }));

  // Live connection for the quiz screen, phones and remote.
  const ws = path.match(/^\/ws\/([A-Z]{5})$/);
  if (ws) {
    if (request.headers.get("Upgrade") !== "websocket") return json({ error: "Expected a WebSocket" }, 426);
    if (request.headers.get("Origin") !== url.origin) return json({ error: "Wrong origin" }, 403);
    const role = url.searchParams.get("role");
    if (!["host", "play", "remote"].includes(role)) return json({ error: "Unknown role" }, 400);
    if (role === "host" && !(await signedIn(request, env, vault))) return json({ error: "Sign in first" }, 401);
    return env.ROOM.getByName(ws[1]).fetch(request);
  }

  if (path.startsWith("/api/")) return api(request, env, vault, url, path, method);
  if (method !== "GET" && method !== "HEAD") return json({ error: "Not allowed" }, 405);

  if (path.startsWith("/media/")) {
    if (!(await signedIn(request, env, vault))) return json({ error: "Sign in first" }, 401);
    return media(request, vault, path.slice(7));
  }
  // The questions for the quiz screen: the quiz that's switched on, or a named one.
  if (path === "/content.js") {
    if (!(await signedIn(request, env, vault))) return json({ error: "Sign in first" }, 401);
    const q = await vault.get(url.searchParams.get("id") || (await ensureSeed(env, vault, url)));
    if (!q) return json({ error: "No such quiz" }, 404);
    return wrap(new Response(`window.QUIZ=${JSON.stringify(q.data)};window.QUIZ_META=${JSON.stringify({ id: q.id, rev: q.rev })};`, { headers: { "Content-Type": "text/javascript; charset=utf-8" } }), { "Cache-Control": "no-store" });
  }

  const clean = path.replace(/\.html$/, "").replace(/^\/index$/, "/");
  if (OPEN_PAGES[clean]) {
    if (clean === "/setup" && !(await vault.canSetUp())) return Response.redirect(url.origin + "/login", 302);
    return page(await asset(OPEN_PAGES[clean], true), await vault.words());
  }
  if (LOCKED_PAGES[clean]) {
    if (!(await signedIn(request, env, vault))) return Response.redirect(url.origin + "/login?next=" + encodeURIComponent(clean), 302);
    await ensureSeed(env, vault, url);
    return page(await asset(LOCKED_PAGES[clean], true), await vault.words());
  }
  const open = OPEN_FILES.has(path) || path.startsWith("/assets/fonts/");
  if (!open && (await readCookie(request, env)) == null) return json({ error: "Sign in first" }, 401);
  if (path === "/seed.json") return json({ error: "Not found" }, 404);
  const res = await asset(path);
  return wrap(res, { "Cache-Control": open ? "public, max-age=300" : "private, max-age=300" });
}

/* Put the quiz's own title and wording into the pages. */
function page(res, w) {
  const set = (k) => ({ element(el) { if (w[k]) el.setInnerContent(w[k]); } });
  const out = new HTMLRewriter()
    .on("title", { element(el) { const s = el.getAttribute("data-suffix") || ""; el.setInnerContent(w.title + s); } })
    .on('[data-q="title"]', set("title")).on('[data-q="eyebrow"]', set("eyebrow")).on('[data-q="nameLabel"]', set("nameLabel"))
    .on('[data-qp="nameExample"]', { element(el) { if (w.nameExample) el.setAttribute("placeholder", w.nameExample); } })
    .transform(res);
  return wrap(out, { "Cache-Control": "no-store" });
}

// First visit: put this year's quiz in.
async function ensureSeed(env, vault, url) {
  const id = await vault.activeId();
  if (id) return id;
  const seed = await (await env.ASSETS.fetch(new Request(new URL("/seed.json", url.origin)))).json();
  return vault.seed(seed);
}

async function api(request, env, vault, url, path, method) {
  if (method !== "GET") {
    if (request.headers.get("Origin") !== url.origin) return json({ error: "Wrong origin" }, 403);
    if (+(request.headers.get("Content-Length") || 0) > MAX_MEDIA + 1000) return json({ error: "That file is too big. The limit is 12 MB." }, 413);
  }
  const body = async () => { try { const b = await request.json(); return b && typeof b === "object" ? b : {}; } catch (e) { return {}; } };
  const ip = request.headers.get("CF-Connecting-IP") || "local";

  if (path === "/api/login" && method === "POST") {
    const r = await vault.login(String((await body()).password || ""), ip);
    return r.ok ? json({ ok: true }, 200, { "Set-Cookie": await makeCookie(env, r.ver) }) : json({ error: r.error }, r.status);
  }
  if (path === "/api/setup" && method === "POST") {
    const b = await body(), r = await vault.setUp(String(b.key || ""), String(b.password || ""), ip);
    return r.ok ? json({ ok: true }, 200, { "Set-Cookie": await makeCookie(env, r.ver) }) : json({ error: r.error }, r.status);
  }
  if (path === "/api/logout" && method === "POST") return json({ ok: true }, 200, { "Set-Cookie": `${COOKIE}=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0` });

  if (!(await signedIn(request, env, vault))) return json({ error: "Sign in first" }, 401);

  if (path === "/api/password" && method === "POST") {
    const b = await body(), r = await vault.changePassword(String(b.old || ""), String(b.password || ""), ip);
    return r.ok ? json({ ok: true }, 200, { "Set-Cookie": await makeCookie(env, r.ver) }) : json({ error: r.error }, r.status);
  }
  if (path === "/api/live" && method === "GET") return json(await vault.get(await ensureSeed(env, vault, url)));
  if (path === "/api/quizzes" && method === "GET") { await ensureSeed(env, vault, url); return json(await vault.list()); }
  if (path === "/api/quizzes" && method === "POST") { const b = await body(); return json(await vault.create(b.data || null, b.from || null, String(b.title || "").slice(0, 120))); }
  if (path === "/api/media" && method === "POST") {
    const type = (request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
    if (!MEDIA_TYPES.test(type)) return json({ error: "That kind of file won’t work here. Use a JPG, PNG, MP3, M4A or WAV." }, 415);
    const buf = await request.arrayBuffer();
    if (!buf.byteLength) return json({ error: "That file is empty." }, 400);
    if (buf.byteLength > MAX_MEDIA) return json({ error: "That file is too big. The limit is 12 MB." }, 413);
    const id = await vault.addMedia(type, buf);
    return json({ url: "/media/" + id });
  }
  const m = path.match(/^\/api\/quizzes\/([a-z0-9]{8,32})(?:\/(activate|history|restore))?$/);
  if (m) {
    const [, id, act] = m;
    if (!act && method === "GET") { const q = await vault.get(id); return q ? json(q) : json({ error: "That quiz has gone." }, 404); }
    if (!act && method === "PUT") { const b = await body(), r = await vault.save(id, b.data, b.rev, !!b.force); return json(r.error ? { error: r.error, rev: r.rev } : r, r.status || 200); }
    if (!act && method === "DELETE") { const r = await vault.remove(id); return json(r, r.status || 200); }
    if (act === "activate" && method === "POST") { const r = await vault.activate(id); return json(r, r.status || 200); }
    if (act === "history" && method === "GET") return json(await vault.history(id));
    if (act === "restore" && method === "POST") { const r = await vault.restore(id, +(await body()).version); return json(r, r.status || 200); }
  }
  return json({ error: "Not found" }, 404);
}

/* Pictures and sounds. Byte ranges matter: browsers need them to jump around inside a sound. */
async function media(request, vault, id) {
  if (!/^[a-f0-9]{24}$/.test(id)) return json({ error: "Not found" }, 404);
  const m = await vault.getMedia(id);
  if (!m) return json({ error: "Not found" }, 404);
  const size = m.data.byteLength;
  const h = { "Content-Type": m.type, "Cache-Control": "private, max-age=31536000, immutable", "Accept-Ranges": "bytes" };
  const r = (request.headers.get("Range") || "").match(/^bytes=(\d*)-(\d*)$/);
  if (r && (r[1] || r[2])) {
    let a = r[1] ? +r[1] : size - +r[2], b = r[1] && r[2] ? +r[2] : size - 1;
    a = Math.max(0, a); b = Math.min(size - 1, b);
    if (a > b) return wrap(new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + size } }));
    return wrap(new Response(m.data.slice(a, b + 1), { status: 206, headers: Object.assign(h, { "Content-Range": `bytes ${a}-${b}/${size}` }) }));
  }
  return wrap(new Response(m.data, { headers: h }));
}

/* ================================================================== */
export class Vault extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS setting (k TEXT PRIMARY KEY, v TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS quiz (id TEXT PRIMARY KEY, title TEXT NOT NULL, rev INTEGER NOT NULL, made INTEGER NOT NULL, changed INTEGER NOT NULL, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS version (n INTEGER PRIMARY KEY AUTOINCREMENT, quiz TEXT NOT NULL, at INTEGER NOT NULL, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS media (id TEXT PRIMARY KEY, type TEXT NOT NULL, size INTEGER NOT NULL, made INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS chunk (media TEXT NOT NULL, i INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY (media, i));
      CREATE TABLE IF NOT EXISTS miss (ip TEXT NOT NULL, at INTEGER NOT NULL);`);
  }
  #get(k) { const r = this.sql.exec("SELECT v FROM setting WHERE k = ?", k).toArray()[0]; return r ? r.v : null; }
  #set(k, v) { this.sql.exec("INSERT INTO setting (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v", k, String(v)); }

  /* ---------- Password ---------- */
  version() { return +(this.#get("ver") || 0); }
  async canSetUp() {
    if (!this.env.SETUP_KEY) return false;
    // A setup key works once. Changing the secret in Cloudflare lets the password be reset.
    return this.#get("setupUsed") !== hex(await sha(this.env.SETUP_KEY));
  }
  async #hash(password, salt) {
    const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
    return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: unhex(salt), iterations: 100000 }, key, 256));
  }
  async #setPassword(password) {
    const salt = randomHex(16), hash = await this.#hash(password, salt), ver = this.version() + 1;
    this.#set("salt", salt); this.#set("hash", hash); this.#set("ver", ver);
    return ver;
  }
  #weak(p) { return p.length < 10 ? "Use at least 10 characters. Three random words works well." : p.length > 200 ? "That’s too long." : ""; }
  // Too many wrong guesses: 8 from one place, or 60 from anywhere, in 15 minutes.
  #blocked(ip) {
    this.sql.exec("DELETE FROM miss WHERE at < ?", Date.now() - 15 * 60e3);
    const mine = this.sql.exec("SELECT count(*) AS n FROM miss WHERE ip = ?", ip).one().n, all = this.sql.exec("SELECT count(*) AS n FROM miss").one().n;
    return mine >= 8 || all >= 60;
  }
  #miss(ip) { this.sql.exec("INSERT INTO miss (ip, at) VALUES (?, ?)", ip, Date.now()); }
  async setUp(key, password, ip) {
    if (this.#blocked(ip)) return { status: 429, error: "Too many tries. Wait 15 minutes." };
    if (!(await this.canSetUp())) return { status: 403, error: "The password has already been set. Sign in instead." };
    if (!(await same(key, this.env.SETUP_KEY))) { this.#miss(ip); return { status: 403, error: "This setup link isn’t right. Open the full link you were given." }; }
    const bad = this.#weak(password); if (bad) return { status: 400, error: bad };
    const ver = await this.#setPassword(password);
    this.#set("setupUsed", hex(await sha(this.env.SETUP_KEY)));
    return { ok: true, ver };
  }
  async login(password, ip) {
    if (this.#blocked(ip)) return { status: 429, error: "Too many wrong passwords. Wait 15 minutes and try again." };
    const hash = this.#get("hash");
    if (!hash) return { status: 403, error: "No password has been set yet. Open the setup link first." };
    if (!(await same(await this.#hash(password, this.#get("salt")), hash))) { this.#miss(ip); return { status: 401, error: "That’s not the password." }; }
    return { ok: true, ver: this.version() };
  }
  async changePassword(old, password, ip) {
    const r = await this.login(old, ip);
    if (!r.ok) return r.status === 401 ? { status: 400, error: "The current password isn’t right." } : r;
    const bad = this.#weak(password); if (bad) return { status: 400, error: bad };
    return { ok: true, ver: await this.#setPassword(password) };
  }

  /* ---------- Quizzes ---------- */
  activeId() { const id = this.#get("active"); return id && this.sql.exec("SELECT 1 FROM quiz WHERE id = ?", id).toArray().length ? id : null; }
  // Wording for the pages teams see before they've joined.
  words() {
    const id = this.activeId(), q = id ? JSON.parse(this.sql.exec("SELECT data FROM quiz WHERE id = ?", id).one().data) : {};
    const j = q.join || {};
    return { title: q.title || "Christmas Quiz", eyebrow: q.eyebrow || "", nameLabel: j.label || "", nameExample: j.example || "" };
  }
  seed(data) { const id = this.activeId(); if (id) return id; const q = this.#insert(data); this.#set("active", q.id); return q.id; }
  #insert(data) {
    const id = randomHex(8), now = Date.now(), title = String(data.title || "Untitled quiz").slice(0, 120);
    this.sql.exec("INSERT INTO quiz (id, title, rev, made, changed, data) VALUES (?, ?, 1, ?, ?, ?)", id, title, now, now, JSON.stringify(data));
    return { id, title, rev: 1 };
  }
  list() {
    const active = this.activeId();
    return this.sql.exec("SELECT id, title, rev, made, changed FROM quiz ORDER BY made DESC").toArray().map((q) => Object.assign(q, { active: q.id === active }));
  }
  get(id) {
    const q = this.sql.exec("SELECT id, title, rev, changed, data FROM quiz WHERE id = ?", id).toArray()[0];
    return q ? Object.assign(q, { data: JSON.parse(q.data), active: q.id === this.activeId() }) : null;
  }
  create(data, from, title) {
    let d = data;
    if (from) { const q = this.get(from); if (!q) return { error: "That quiz has gone." }; d = q.data; }
    d = Object.assign({}, d, { title: title || (d && d.title) || "Untitled quiz" });
    if (!Array.isArray(d.rounds)) d.rounds = [];
    return this.#insert(d);
  }
  save(id, data, rev, force) {
    const q = this.sql.exec("SELECT rev, data FROM quiz WHERE id = ?", id).toArray()[0];
    if (!q) return { status: 404, error: "That quiz has been deleted." };
    if (!data || typeof data !== "object" || !Array.isArray(data.rounds)) return { status: 400, error: "That doesn’t look like a quiz, so it wasn’t saved." };
    const text = JSON.stringify(data);
    if (text.length > MAX_QUIZ) return { status: 413, error: "This quiz has got too big to save." };
    if (q.rev !== rev && !force) return { status: 409, error: "changed", rev: q.rev };
    this.#keep(id, q.data);
    this.sql.exec("UPDATE quiz SET data = ?, title = ?, rev = rev + 1, changed = ? WHERE id = ?", text, String(data.title || "Untitled quiz").slice(0, 120), Date.now(), id);
    return { rev: q.rev + 1 };
  }
  // Keep how the quiz looked before a burst of changes: at most one copy every 5 minutes, the last 40.
  #keep(id, data, always) {
    const last = this.sql.exec("SELECT at FROM version WHERE quiz = ? ORDER BY n DESC LIMIT 1", id).toArray()[0];
    if (!always && last && Date.now() - last.at < 5 * 60e3) return;
    this.sql.exec("INSERT INTO version (quiz, at, data) VALUES (?, ?, ?)", id, Date.now(), data);
    this.sql.exec("DELETE FROM version WHERE quiz = ? AND n NOT IN (SELECT n FROM version WHERE quiz = ? ORDER BY n DESC LIMIT 40)", id, id);
  }
  history(id) {
    return this.sql.exec("SELECT n, at, data FROM version WHERE quiz = ? ORDER BY n DESC", id).toArray().map((v) => {
      const d = JSON.parse(v.data), on = (d.rounds || []).filter((r) => !r.draft);
      return { version: v.n, at: v.at, title: d.title || "", rounds: on.length };
    });
  }
  restore(id, n) {
    const v = this.sql.exec("SELECT data FROM version WHERE quiz = ? AND n = ?", id, n).toArray()[0], q = this.sql.exec("SELECT data FROM quiz WHERE id = ?", id).toArray()[0];
    if (!v || !q) return { status: 404, error: "That version has gone." };
    this.#keep(id, q.data, true);
    this.sql.exec("UPDATE quiz SET data = ?, title = ?, rev = rev + 1, changed = ? WHERE id = ?", v.data, String(JSON.parse(v.data).title || "Untitled quiz").slice(0, 120), Date.now(), id);
    return { ok: true };
  }
  activate(id) {
    if (!this.sql.exec("SELECT 1 FROM quiz WHERE id = ?", id).toArray().length) return { status: 404, error: "That quiz has gone." };
    this.#set("active", id); return { ok: true };
  }
  remove(id) {
    if (id === this.activeId()) return { status: 400, error: "This quiz is on the quiz screen. Put another one on first." };
    this.sql.exec("DELETE FROM quiz WHERE id = ?", id); this.sql.exec("DELETE FROM version WHERE quiz = ?", id);
    this.#sweep(); return { ok: true };
  }

  /* ---------- Pictures and sounds ---------- */
  addMedia(type, buf) {
    const id = randomHex(12);
    this.sql.exec("INSERT INTO media (id, type, size, made) VALUES (?, ?, ?, ?)", id, type, buf.byteLength, Date.now());
    for (let i = 0; i * CHUNK < buf.byteLength; i++) this.sql.exec("INSERT INTO chunk (media, i, data) VALUES (?, ?, ?)", id, i, buf.slice(i * CHUNK, (i + 1) * CHUNK));
    return id;
  }
  getMedia(id) {
    const m = this.sql.exec("SELECT type, size FROM media WHERE id = ?", id).toArray()[0]; if (!m) return null;
    const out = new Uint8Array(m.size); let at = 0;
    for (const c of this.sql.exec("SELECT data FROM chunk WHERE media = ? ORDER BY i", id)) { out.set(new Uint8Array(c.data), at); at += c.data.byteLength; }
    return { type: m.type, data: out.buffer };
  }
  // Throw away files no quiz (or older version of one) uses any more. Leaves anything from the last day alone.
  #sweep() {
    for (const m of this.sql.exec("SELECT id FROM media WHERE made < ?", Date.now() - 86400e3).toArray()) {
      const used = this.sql.exec("SELECT 1 FROM quiz WHERE instr(data, ?) UNION ALL SELECT 1 FROM version WHERE instr(data, ?) LIMIT 1", m.id, m.id).toArray().length;
      if (!used) { this.sql.exec("DELETE FROM chunk WHERE media = ?", m.id); this.sql.exec("DELETE FROM media WHERE id = ?", m.id); }
    }
  }
}

/* ================================================================== */
const KEEP = 18 * 3600e3; // forget a room this long after the quiz screen was last connected
export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.rate = new WeakMap();
    // Answer keep-alive pings without waking the room up.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    ctx.blockConcurrencyWhile(async () => {
      const m = await ctx.storage.get(["key", "s", "r", "q"]);
      this.key = m.get("key") || null; this.s = m.get("s") || null; this.r = m.get("r") || null; this.q = m.get("q") || null;
    });
  }
  // Latest state, so a phone that joins late or reconnects sees it at once. Never hold up a buzz to write it.
  #put(k, v) { this[k] = v; this.ctx.storage.put(k, v, { allowUnconfirmed: true }); }
  #send(ws, obj) { try { ws.send(typeof obj === "string" ? obj : JSON.stringify(obj)); } catch (e) {} }

  async fetch(request) {
    const role = new URL(request.url).searchParams.get("role");
    if (this.ctx.getWebSockets().length >= 120) return new Response("Full", { status: 503 });
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server, [role]);
    server.serializeAttachment({ role, ok: role !== "remote" });
    if (role === "host") {
      // One quiz screen at a time: the newest wins.
      for (const w of this.ctx.getWebSockets("host")) if (w !== server) { try { w.close(4001, "opened elsewhere"); } catch (e) {} }
      await this.ctx.storage.setAlarm(Date.now() + KEEP);
    } else if (role === "play") this.#send(server, this.s ? { t: "s", d: this.s } : { t: "none" });
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== "string") return;
    const a = ws.deserializeAttachment() || {};
    if (a.role === "host") return this.#fromHost(ws, raw);
    // Phones and remotes: small messages only, and not too many of them.
    if (raw.length > 8000) return;
    const now = Date.now(), k = this.rate.get(ws) || { at: now, n: 0 };
    if (now - k.at > 1000) { k.at = now; k.n = 0; }
    k.n++; this.rate.set(ws, k);
    if (k.n > 25) return;
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    if (!m || typeof m !== "object") return;
    if (a.role === "remote" && m.t === "auth") {
      if (this.key && typeof m.key === "string" && (await same(m.key, this.key))) {
        ws.serializeAttachment({ role: "remote", ok: true });
        this.#send(ws, { t: "in" });
        if (this.q) this.#send(ws, { t: "q", d: this.q });
        if (this.r) this.#send(ws, { t: "r", d: this.r });
      } else this.#send(ws, { t: this.key ? "denied" : "none" });
      return;
    }
    const kind = a.role === "play" && m.t === "p" ? "p" : a.role === "remote" && a.ok && m.t === "c" ? "c" : null;
    if (!kind || !m.d || typeof m.d !== "object") return;
    const out = JSON.stringify({ t: kind, d: m.d });
    for (const h of this.ctx.getWebSockets("host")) this.#send(h, out);
  }

  #fromHost(ws, raw) {
    if (raw.length > 1500000) return;
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    if (m.t === "open" && typeof m.key === "string") { if (m.key !== this.key) this.#put("key", m.key); }
    else if (m.t === "s") { this.#put("s", m.d); const out = JSON.stringify({ t: "s", d: m.d }); for (const p of this.ctx.getWebSockets("play")) this.#send(p, out); }
    else if (m.t === "r" || m.t === "q") {
      this.#put(m.t, m.d); const out = JSON.stringify({ t: m.t, d: m.d });
      for (const r of this.ctx.getWebSockets("remote")) if ((r.deserializeAttachment() || {}).ok) this.#send(r, out);
    } else if (m.t === "bye") {
      this.key = this.s = this.r = this.q = null;
      this.ctx.storage.delete(["key", "s", "r", "q"]);
      for (const p of this.ctx.getWebSockets()) if (p !== ws) this.#send(p, { t: "none" });
    }
  }
  async webSocketClose(ws, code) { try { ws.close(code === 1005 || code === 1006 ? 1000 : code); } catch (e) {} }
  async webSocketError() {}
  async alarm() {
    if (this.ctx.getWebSockets("host").length) { await this.ctx.storage.setAlarm(Date.now() + KEEP); return; }
    for (const w of this.ctx.getWebSockets()) { try { w.close(1000, "quiz over"); } catch (e) {} }
    this.key = this.s = this.r = this.q = null;
    await this.ctx.storage.deleteAll();
  }
}
