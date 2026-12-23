/* Your own photos. They're kept in this browser on this computer and never uploaded, so use this for
   anything that shouldn't be on a public website: patients, colleagues, face merges. */
(function () {
  "use strict";
  const S = window.Shared, mem = {};
  let db = null;
  const open = new Promise((res) => {
    try {
      const r = indexedDB.open("xq27-pics", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("pics");
      r.onsuccess = () => { db = r.result; res(); };
      r.onerror = () => res();
    } catch (e) { res(); }
  });
  const store = (mode) => db && db.transaction("pics", mode).objectStore("pics");
  const put = (key, blob) => { if (mem[key]) URL.revokeObjectURL(mem[key]); if (blob) mem[key] = URL.createObjectURL(blob); else delete mem[key]; };

  const P = {};
  P.ready = open.then(() => new Promise((res) => {
    const s = store("readonly"); if (!s) { res(); return; }
    const c = s.openCursor();
    c.onsuccess = () => { const x = c.result; if (!x) { res(); return; } put(x.key, x.value); x.continue(); };
    c.onerror = () => res();
  }));
  // Your own photo if there is one, otherwise the picture that comes with the quiz.
  P.url = (p) => (p ? (p.key && mem[p.key]) || p.img || "" : "");
  P.own = (key) => !!mem[key];
  P.set = async function (key, file) {
    // Check that it really opens as a picture here (iPhone HEIC photos often don't).
    const u = URL.createObjectURL(file);
    try { await new Promise((ok, no) => { const i = new Image(); i.onload = ok; i.onerror = no; i.src = u; }); }
    catch (e) { throw new Error("That file won’t open as a picture here. Try a JPG or PNG."); }
    finally { URL.revokeObjectURL(u); }
    put(key, file);
    const s = store("readwrite"); if (!s) return false;
    return new Promise((res) => { const r = s.put(file, key); r.onsuccess = () => res(true); r.onerror = () => res(false); });
  };
  P.remove = (key) => { put(key, null); const s = store("readwrite"); if (s) s.delete(key); };
  // Every picture in the quiz that can be swapped.
  P.slots = (Q) => S.rounds(Q).flatMap((r) => (r.smashes || []).map((d) => d.pic).concat(r.pictures || []).filter((p) => p && p.key)
    .map((p) => Object.assign({ name: p.a || p.key, round: r.name }, p)));
  S.Pics = P;
})();
