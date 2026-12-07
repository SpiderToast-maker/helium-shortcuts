"use strict";
/* Saved layouts: add, switch, rename, duplicate, delete. Templates create new layouts.
   The page is only written into its saved layout when you press Save (or Ctrl+S). */

let saved = [];
const PAGE_KEYS = ["bg", "wallpaper", "dim", "blur", "design", "fit", "widgets"];
const snapshotOf = (s) => JSON.parse(JSON.stringify(Object.fromEntries(PAGE_KEYS.map((k) => [k, s[k]]))));
const activeLayout = () => saved.find((l) => l.id === state?.activeLayout);

function persistSaved() { chrome.storage.local.set({ saved }); }

// Fields that change by themselves (weather cache, timers) don't count as unsaved changes.
const VOLATILE = ["cache", "run", "count", "day", "lat", "lon", "place"];
const comparable = (d) => JSON.stringify(d, (k, v) => (VOLATILE.includes(k) ? undefined : v));
function isDirty() {
  const L = activeLayout();
  return !!L && comparable(snapshotOf(state)) !== comparable(L.data);
}
function updateSaveBtn() {
  const b = $("saveBtn");
  if (!b) return;
  const dirty = isDirty();
  b.disabled = !dirty;
  b.textContent = dirty ? "Save" : "Saved";
  b.title = dirty ? "Save changes to this layout (Ctrl+S)" : "No unsaved changes";
}

// Copies the page into the saved layout that's currently in use. Only called by the Save button.
function saveLayout() {
  const L = activeLayout();
  if (!L) return;
  L.data = snapshotOf(state);
  L.updated = Date.now();
  persistSaved();
  updateSaveBtn();
  toast(`Saved to "${L.name}"`);
  if ($("gallery").open) renderGallery();
}

function initLayouts(cb) {
  chrome.storage.local.get("saved", (d) => {
    saved = d.saved || [];
    if (!activeLayout()) {
      const L = { id: uid(), name: saved.length ? `Layout ${saved.length + 1}` : "My layout", data: snapshotOf(state), updated: Date.now() };
      saved.push(L);
      state.activeLayout = L.id;
      persistSaved();
      saveQuiet();
    }
    cb();
  });
}

function switchTo(id, msg) {
  const L = saved.find((l) => l.id === id);
  if (!L) return;
  const cur = activeLayout();
  if (cur && cur.id !== id && isDirty() && !confirm(`"${cur.name}" has unsaved changes. Switch anyway and discard them?`)) return;
  state = normalize({ ...state, ...JSON.parse(JSON.stringify(L.data)), activeLayout: id });
  save(); render(); updateSaveBtn();
  toast(msg || `Switched to ${L.name}`);
  if ($("gallery").open) renderGallery();
}

function addLayout(name, data) {
  const L = { id: uid(), name: name || "New layout", data, updated: Date.now() };
  saved.push(L);
  persistSaved();
  return L;
}

const blankData = () => ({ ...snapshotOf(state), widgets: [], design: { w: window.innerWidth, h: window.innerHeight } });

function templateData(p) {
  return { ...snapshotOf(state), widgets: buildPreset(p), design: { ...state.design } };
}

function newLayoutDialog() {
  const visible = PRESETS.filter((p) => !(state.hiddenTemplates || []).includes(p.id));
  openForm("New layout", [
    [{ key: "name", label: "Name", value: "", placeholder: "e.g. Exam week, Weekend, Work", required: true }],
    { key: "from", label: "Start from", type: "select", value: "copy",
      options: [["copy", "A copy of the current page"], ["blank", "An empty page"], ...visible.map((p) => ["t:" + p.id, `Template: ${p.name}`])] },
  ], (v) => {
    let data;
    if (v.from === "blank") data = blankData();
    else if (v.from.startsWith("t:")) data = templateData(PRESETS.find((p) => "t:" + p.id === v.from));
    else data = snapshotOf(state);
    const L = addLayout(v.name.trim(), data);
    setTimeout(() => switchTo(L.id, `Created ${L.name}${v.from === "blank" ? " — click ＋ Add to fill it" : ""}`));
  });
}

function renameLayout(L) {
  openForm("Rename layout", [
    { key: "name", label: "Name", value: L.name, required: true },
  ], (v) => { L.name = v.name.trim(); persistSaved(); setTimeout(renderGallery); },
  () => setTimeout(() => deleteLayout(L)));
}

function duplicateLayout(L) {
  const c = addLayout(L.name + " copy", JSON.parse(JSON.stringify(L.data)));
  toast(`Duplicated as ${c.name}`);
  renderGallery();
}

function deleteLayout(L) {
  if (saved.length <= 1) return toast("You need at least one layout");
  if (!confirm(`Delete the layout "${L.name}"? This can't be undone.`)) return;
  const wasActive = L.id === state.activeLayout;
  saved = saved.filter((l) => l !== L);
  persistSaved();
  if (wasActive) {
    state.activeLayout = null; // don't copy the page into the deleted layout
    switchTo(saved[0].id, `Deleted "${L.name}" — now using ${saved[0].name}`);
  } else { toast(`Deleted "${L.name}"`); renderGallery(); }
}

function useTemplate(p) {
  const L = addLayout(p.name, templateData(p));
  switchTo(L.id, `Created ${p.name} — your other layouts are still under Layouts`);
}

/* ---------- gallery ---------- */
function openGallery() {
  renderGallery();
  if (!$("gallery").open) $("gallery").showModal();
}

function renderGallery() {
  const root = $("galGrid");
  root.innerHTML = "";
  const btn = (txt, cls, title, fn) => { const b = el("button", cls, txt); b.type = "button"; if (title) b.title = title; b.addEventListener("click", (e) => { e.stopPropagation(); fn(); }); return b; };

  // my layouts
  const h1 = el("div", "gal-sec");
  h1.append(el("h3", "", "My layouts"), btn("＋ New layout", "text-btn primary", "", newLayoutDialog));
  root.appendChild(h1);
  const g1 = el("div", "gal-grid");
  for (const L of saved) {
    const active = L.id === state.activeLayout;
    const card = el("div", "gal-card" + (active ? " active" : ""));
    card.appendChild(previewEl(L.data.widgets, L.data.design || state.design));
    const meta = el("div", "gal-meta");
    const h = el("h3", "", L.name);
    if (active) h.appendChild(el("span", "gal-badge", "IN USE"));
    meta.appendChild(h);
    const n = L.data.widgets.length, sc = L.data.widgets.filter((w) => w.type === "group").reduce((a, g) => a + g.items.length, 0);
    meta.appendChild(el("p", "gal-sub muted", `${n} widget${n === 1 ? "" : "s"} · ${sc} shortcut${sc === 1 ? "" : "s"}`));
    const row = el("div", "gal-row");
    if (active && isDirty()) row.appendChild(btn("Save changes", "text-btn primary", "Save the page into this layout", saveLayout));
    row.appendChild(active ? btn("✓ In use", "text-btn", "Changes are only kept in this layout when you press Save", () => $("gallery").close())
      : btn("Switch to this", "text-btn primary", "", () => { switchTo(L.id); $("gallery").close(); }));
    row.appendChild(el("span", "spacer"));
    row.append(btn("✎", "icon-btn", "Rename", () => renameLayout(L)),
      btn("⧉", "icon-btn", "Duplicate", () => duplicateLayout(L)),
      btn("✕", "icon-btn", "Delete", () => deleteLayout(L)));
    meta.appendChild(row);
    card.appendChild(meta);
    g1.appendChild(card);
  }
  root.appendChild(g1);

  // templates
  const hidden = state.hiddenTemplates || [];
  const h2 = el("div", "gal-sec");
  h2.appendChild(el("h3", "", "Templates"));
  if (hidden.length) h2.appendChild(btn(`Show ${hidden.length} hidden`, "link-btn", "", () => { state.hiddenTemplates = []; saveQuiet(); renderGallery(); }));
  root.appendChild(h2);
  const g2 = el("div", "gal-grid");
  const shown = PRESETS.filter((p) => !hidden.includes(p.id));
  if (!shown.length) g2.appendChild(el("div", "gal-empty", "All templates are hidden."));
  for (const p of shown) {
    const card = el("div", "gal-card");
    card.appendChild(previewEl(buildPreset(p)));
    card.appendChild(btn("✕", "gal-hide", "Hide this template", () => { state.hiddenTemplates = [...hidden, p.id]; saveQuiet(); renderGallery(); }));
    const meta = el("div", "gal-meta");
    meta.append(el("h3", "", p.name), el("p", "muted", p.desc));
    meta.appendChild(btn("Use as a new layout", "text-btn primary", "Your current layout is kept", () => { $("gallery").close(); useTemplate(p); }));
    card.appendChild(meta);
    g2.appendChild(card);
  }
  root.appendChild(g2);
}

// keep other open tabs' list of layouts current
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.saved && changes.saved.newValue) {
    if (JSON.stringify(changes.saved.newValue) === JSON.stringify(saved)) return; // our own write
    saved = changes.saved.newValue;
    updateSaveBtn();
    if ($("gallery").open) renderGallery();
  }
});
