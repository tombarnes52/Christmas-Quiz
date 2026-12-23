/* Signing in, and choosing the password the first time. */
(function () {
  "use strict";
  const $ = (s) => document.querySelector(s), err = (t) => { $("#err").textContent = t; };
  async function post(url, body, btn) {
    btn.disabled = true; err("");
    try {
      const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (r.ok) return true;
      err(d.error || "That didn’t work. Try again.");
    } catch (e) { err("Can’t reach the site. Check your connection."); }
    btn.disabled = false; return false;
  }
  const login = $("#loginForm"), setup = $("#setupForm");
  if (login) {
    $("#pw").focus();
    login.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (await post("/api/login", { password: $("#pw").value }, login.querySelector("button"))) {
        const next = new URLSearchParams(location.search).get("next");
        location.replace(next === "/edit" || next === "/host" ? next : "/host");
      } else $("#pw").select();
    });
  }
  if (setup) {
    window.addEventListener("hashchange", () => location.reload());
    const key = location.hash.slice(1);
    if (!key) { err("Open the full setup link you were given. Part of it is missing."); setup.querySelector("button").disabled = true; }
    setup.addEventListener("submit", async (e) => {
      e.preventDefault();
      if ($("#pw1").value !== $("#pw2").value) { err("Those two don’t match."); return; }
      if (await post("/api/setup", { key, password: $("#pw1").value }, setup.querySelector("button"))) location.replace("/edit");
    });
  }
})();
