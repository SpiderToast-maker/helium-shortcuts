"use strict";
/* Startup, toolbar, keyboard shortcuts, live updates. */

function load(cb) {
  chrome.storage.local.get("layout", (d) => {
    if (d.layout) { state = normalize(d.layout); return cb(); }
    chrome.storage.sync.get(null, (old) => {
      state = normalize({ widgets: [] });
      if (old && old.chunks) { // shortcuts from the very first version
        const list = [];
        for (let i = 0; i < old.chunks; i++) list.push(...(old["s" + i] || []));
        state.widgets = [make("group", { title: "", card: false, cols: 10, tile: 112, items: list, x: 50, y: 26 })];
        if (old.bg) state.bg = old.bg;
      }
      state.widgets = buildPreset(PRESETS[0]);
      state.seenV4 = true;
      persist();
      cb();
    });
  });
}

/* ---------- toolbar ---------- */
function setEditing(on) {
  editing = on;
  render();
  if (on && !state.seenEditTip) {
    state.seenEditTip = true; saveQuiet();
    toast("Drag widgets to move them · ⚙ settings · right-click a shortcut to edit · Ctrl+Z undo");
  }
}
$("editBtn").addEventListener("click", () => setEditing(true));
$("done").addEventListener("click", () => setEditing(false));

const menus = [["addBtn", "addMenu"], ["moreBtn", "moreMenu"]];
for (const [b, m] of menus) {
  $(b).addEventListener("click", (e) => {
    e.stopPropagation();
    for (const [, o] of menus) if (o !== m) $(o).hidden = true;
    $(m).hidden = !$(m).hidden;
  });
}
document.addEventListener("click", () => menus.forEach(([, m]) => ($(m).hidden = true)));

$("addMenu").addEventListener("click", (e) => {
  const type = e.target.closest("[data-add]")?.dataset.add;
  if (!type) return;
  // place new things in the middle of what's currently visible
  const y = +((((window.scrollY + window.innerHeight * 0.3) / scaleF) / state.design.h) * 100).toFixed(2);
  EDITORS[type](make(type, { y }), true);
});

$("layoutsBtn").addEventListener("click", openGallery);
$("saveBtn").addEventListener("click", saveLayout);
$("galClose").addEventListener("click", () => $("gallery").close());
$("gallery").addEventListener("click", (e) => { if (e.target === $("gallery")) $("gallery").close(); });

$("pageBtn").addEventListener("click", () => {
  openForm("Page settings", [
    { key: "bg", label: "Background color", type: "color", value: state.bg, hint: "Default #383939 matches the browser tab color" },
    { key: "wallpaper", label: "Wallpaper image URL (optional)", value: state.wallpaper, placeholder: "https://… .jpg" },
    [{ key: "dim", label: "Darken wallpaper", type: "range", min: 0, max: 90, value: state.dim, unit: "%" },
     { key: "blur", label: "Blur wallpaper", type: "range", min: 0, max: 30, value: state.blur, unit: "px" }],
    { key: "fit", label: "Scale everything with the window size", type: "checkbox", value: state.fit },
    { key: "rebase", label: "Use this window as the full-size (100%) view", type: "checkbox", value: false,
      hint: `Now ${state.design.w}×${state.design.h}. Tick this after switching to a different screen: nothing moves, but the empty space at the edges becomes usable.` },
  ], (v) => {
    const rebase = v.rebase; delete v.rebase;
    Object.assign(state, v);
    if (rebase) {
      // keep everything exactly where it looks now, but relative to this window
      const f = scaleF, L = parseFloat(board.style.left) || 0, T = parseFloat(board.style.top) || 0;
      const { w: DW, h: DH } = state.design, NW = window.innerWidth, NH = window.innerHeight;
      for (const w of state.widgets) {
        w.x = +(((L + (w.x / 100) * DW * f) / NW) * 100).toFixed(2);
        w.y = +(((T + (w.y / 100) * DH * f) / NH) * 100).toFixed(2);
        w.scale = +((w.scale || 1) * f).toFixed(3);
      }
      state.design = { w: NW, h: NH };
    }
  });
});

$("undoBtn").addEventListener("click", undo);
$("redoBtn").addEventListener("click", redo);

$("exportBtn").addEventListener("click", () => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ version: 5, layout: state, saved }, null, 2)], { type: "application/json" }));
  a.download = `newtab-layout-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
});
$("importBtn").addEventListener("click", () => $("importFile").click());
$("importFile").addEventListener("change", async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    if (data.layout && Array.isArray(data.saved)) { // full backup with all layouts
      saved = data.saved; persistSaved();
      state = normalize(data.layout);
      if (!activeLayout()) state.activeLayout = saved[0]?.id;
    } else if (Array.isArray(data.widgets)) { // a single layout: add it as a new one
      const L = addLayout("Imported", snapshotOf(normalize(data)));
      state = normalize({ ...state, ...JSON.parse(JSON.stringify(L.data)), activeLayout: L.id });
    } else throw new Error("this is not a layout file");
    save(); render();
    toast("Layout imported", "Undo", undo);
  } catch (err) { alert("Could not import: " + err.message); }
  e.target.value = "";
});

/* ---------- keyboard ---------- */
document.addEventListener("keydown", (e) => {
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === "s") { e.preventDefault(); saveLayout(); return; }
  if (document.querySelector("dialog[open]")) return;
  if (mod && !isTyping() && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && !isTyping() && e.key.toLowerCase() === "y") { e.preventDefault(); redo(); return; }
  if (isTyping() || mod || e.altKey) return;
  if (e.key === "/") { const s = document.querySelector(".search-input"); if (s) { e.preventDefault(); s.focus(); } }
  else if (e.key === "Escape" && editing) setEditing(false);
  else if (e.key.toLowerCase() === "e") setEditing(!editing);
  else if (e.key.toLowerCase() === "l") openGallery();
});

/* ---------- live updates ---------- */
setInterval(() => {
  if (!state) return;
  let rerender = false;
  for (const w of state.widgets) {
    const node = board.querySelector(`[data-id="${w.id}"]`);
    if (!node) continue;
    if (w.type === "clock") updateClock(node, w);
    else if (w.type === "countdown") { const t = node.querySelector(".count-time"); if (t) fillCountdown(t, w); }
    else if (w.type === "pomodoro") { if (pomoTick(w)) rerender = true; else updatePomo(node, w); }
  }
  for (const t of board.querySelectorAll("[data-tpl]")) {
    const v = fillTokens(t.dataset.tpl);
    if (t.textContent !== v) t.textContent = v;
  }
  if (rerender) render();
}, 1000);

// weather refresh while a tab stays open
setInterval(() => { if (!editing && !isTyping() && state?.widgets.some((w) => w.type === "weather")) render(); }, 20 * 60 * 1000);

// keep several open new tabs in sync
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local" || !changes.layout) return;
  const nv = changes.layout.newValue;
  if (!nv || JSON.stringify(nv) === lastSnap) return;
  if (editing || isTyping() || document.querySelector("dialog[open]")) return;
  state = normalize(nv);
  lastSnap = JSON.stringify(state);
  render();
});

window.addEventListener("resize", layoutStage);
document.addEventListener("visibilitychange", () => { if (!document.hidden && state) render(); });

load(() => initLayouts(() => {
  lastSnap = JSON.stringify(state);
  updateSaveBtn();
  document.body.classList.add("intro");
  render();
  setTimeout(() => document.body.classList.remove("intro"), 900);
  if (!state.seenV4) {
    state.seenV4 = true; saveQuiet();
    setTimeout(() => toast("New: ready-made layouts, focus timer, calendar & more", "Show layouts", () => { setEditing(true); openGallery(); }), 600);
  }
}));
