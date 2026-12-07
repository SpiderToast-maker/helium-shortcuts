"use strict";
/* Core: state, storage, undo, rendering, moving, dialogs, shortcut categories and text. */

const DEFAULT_BG = "#383939";
const TEXT_COLOR = "#e3e3e3";
const $ = (id) => document.getElementById(id);
const board = $("board");
let state = null;
let editing = false;
let seq = 0;
const uid = () => "w" + Date.now().toString(36) + (seq++).toString(36);
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; } };
// Removes emoji pictographs (and the space they leave behind) from text.
const stripEmoji = (t) => t.replace(/\p{Extended_Pictographic}️?/gu, "").replace(/\s{2,}/g, " ").trim();
const isTyping = () => { const a = document.activeElement; return a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT" || a.isContentEditable); };

/* ---------- storage & undo ---------- */
let lastSnap = null;
const undoStack = [], redoStack = [];

function persist() {
  chrome.storage.local.set({ layout: state });
  if (typeof updateSaveBtn === "function") updateSaveBtn(); // layouts are only written when you press Save
}

// Saves and records an undo step.
function save() {
  const snap = JSON.stringify(state);
  if (lastSnap && snap !== lastSnap) {
    undoStack.push(lastSnap);
    if (undoStack.length > 80) undoStack.shift();
    redoStack.length = 0;
  }
  lastSnap = snap;
  persist();
  updateUndoButtons();
}
// Saves without an undo step (caches, timers).
function saveQuiet() { lastSnap = JSON.stringify(state); persist(); }

function undo() {
  if (!undoStack.length) return toast("Nothing to undo");
  redoStack.push(lastSnap);
  lastSnap = undoStack.pop();
  state = JSON.parse(lastSnap);
  persist(); render(); toast("Undone");
}
function redo() {
  if (!redoStack.length) return toast("Nothing to redo");
  undoStack.push(lastSnap);
  lastSnap = redoStack.pop();
  state = JSON.parse(lastSnap);
  persist(); render(); toast("Redone");
}
function updateUndoButtons() {
  $("undoBtn").disabled = !undoStack.length;
  $("redoBtn").disabled = !redoStack.length;
}

function normalize(s) {
  s.bg = s.bg || DEFAULT_BG;
  s.wallpaper = s.wallpaper || "";
  s.dim = s.dim ?? 35;
  s.blur = s.blur ?? 0;
  s.widgets = s.widgets || [];
  // The size the layout is designed for; it's scaled to fit the actual window.
  if (!s.design) s.design = { w: window.innerWidth, h: window.innerHeight };
  s.fit = s.fit ?? true;
  for (const w of s.widgets) {
    if (!w.id) w.id = uid();
    for (const k of ["title", "text", "doneText"]) if (typeof w[k] === "string") w[k] = stripEmoji(w[k]);
    if (w.type === "todo" && Array.isArray(w.items)) for (const it of w.items) if (typeof it.text === "string") it.text = stripEmoji(it.text);
  }
  return s;
}

/* ---------- toast ---------- */
let toastTimer;
function toast(text, actionLabel, action) {
  $("toastText").textContent = text;
  const b = $("toastAction");
  b.hidden = !actionLabel;
  if (actionLabel) { b.textContent = actionLabel; b.onclick = () => { $("toast").hidden = true; action(); }; }
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("toast").hidden = true), actionLabel ? 6000 : 2200);
}

/* ---------- rendering ---------- */
function applyPage() {
  document.documentElement.style.setProperty("--bg", state.bg);
  const wall = $("wall");
  if (state.wallpaper) {
    wall.style.backgroundImage = `linear-gradient(rgba(0,0,0,${state.dim / 100}), rgba(0,0,0,${state.dim / 100})), url("${state.wallpaper.replace(/"/g, "%22")}")`;
    wall.style.filter = state.blur ? `blur(${state.blur}px)` : "";
    wall.style.inset = state.blur ? `-${state.blur * 2}px` : "0";
    document.body.classList.add("has-wall");
  } else {
    wall.style.backgroundImage = "";
    document.body.classList.remove("has-wall");
  }
}

function render() {
  if (!state) return;
  applyPage();
  document.body.classList.toggle("editing", editing);
  $("toolbar").hidden = !editing;
  $("editBtn").hidden = editing;
  board.innerHTML = "";
  for (const w of state.widgets) {
    const r = RENDERERS[w.type];
    if (!r) continue;
    try { board.appendChild(r(w)); } catch (e) { console.error("widget failed", w, e); }
  }
  growBoard();
  updateUndoButtons();
}

function growBoard() {
  if (!state) return;
  let maxB = 0;
  for (const n of board.children) maxB = Math.max(maxB, n.offsetTop + n.offsetHeight * (Number(n.dataset.scale) || 1));
  board.style.height = Math.max(state.design.h, maxB + 40) + "px";
  layoutStage();
}

/* ---------- scale the whole layout to the window ---------- */
let scaleF = 1;
function layoutStage() {
  if (!state) return;
  const DW = state.design.w, DH = state.design.h;
  const contentH = parseFloat(board.style.height) || DH;
  scaleF = state.fit ? Math.min(window.innerWidth / DW, window.innerHeight / DH) : 1;
  board.style.width = DW + "px";
  board.style.transform = `scale(${scaleF})`;
  const left = Math.max(0, (window.innerWidth - DW * scaleF) / 2);
  const top = Math.max(0, (window.innerHeight - DH * scaleF) / 2);
  board.style.left = left + "px";
  board.style.top = top + "px";
  const sizer = $("sizer");
  sizer.style.height = top + contentH * scaleF + "px";
  sizer.style.width = left + DW * scaleF + "px";
  document.body.style.overflowX = DW * scaleF > window.innerWidth + 1 ? "auto" : "hidden";
}

function shell(w) {
  const s = el("section", "widget");
  s.dataset.id = w.id;
  s.dataset.type = w.type;
  s.style.left = w.x + "%";
  s.style.top = (w.y / 100) * state.design.h + "px";
  const sc = w.scale || 1;
  s.dataset.scale = sc;
  s.style.transform = `translateX(-50%) scale(${sc})`;
  s.style.setProperty("--inv", 1 / sc);
  if (editing) {
    const bar = el("div", "wbar");
    const btn = (cls, title, txt, fn) => { const b = el("button", cls, txt); b.type = "button"; b.title = title; b.addEventListener("click", fn); bar.appendChild(b); return b; };
    const mv = btn("move", "Drag to move (hold Alt to turn off snapping)", "⠿", () => {});
    mv.addEventListener("pointerdown", (e) => startMove(e, w, s));
    btn("cfg", "Settings", "⚙", () => EDITORS[w.type](w));
    btn("dup", "Duplicate", "⧉", () => {
      const c = JSON.parse(JSON.stringify(w));
      c.id = uid(); c.y = +(w.y + 4).toFixed(2); delete c.run;
      state.widgets.push(c); save(); render();
    });
    btn("del", "Delete", "✕", () => {
      state.widgets = state.widgets.filter((x) => x !== w);
      save(); render();
      toast("Deleted", "Undo", undo);
    });
    s.appendChild(bar);
    addResizeHandles(s, w);
    // drag from empty space inside a widget too
    s.addEventListener("pointerdown", (e) => {
      if (e.target.closest("a,button,input,textarea,select,label,.tile,.wbar,.cal-day,.rz")) return;
      startMove(e, w, s);
    });
  }
  return s;
}

/* ---------- moving with snapping ---------- */
function startMove(e, w, node) {
  if (e.button !== 0) return;
  e.preventDefault();
  const bw = state.design.w, vh = state.design.h;
  const sx = e.clientX, sy = e.clientY;
  const ox = (w.x / 100) * bw, oy = (w.y / 100) * vh;
  const others = state.widgets.filter((o) => o !== w);
  const xs = [bw / 2, bw / 4, (bw * 3) / 4, ...others.map((o) => (o.x / 100) * bw)];
  const ys = others.map((o) => (o.y / 100) * vh);
  const gx = $("guideX"), gy = $("guideY");
  let moved = false;
  node.classList.add("moving");
  const onMove = (ev) => {
    let nx = ox + (ev.clientX - sx) / scaleF, ny = oy + (ev.clientY - sy) / scaleF;
    if (Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) > 2) moved = true;
    let snapX = null, snapY = null;
    if (!ev.altKey) {
      for (const x of xs) if (Math.abs(nx - x) < 10) { nx = x; snapX = x; break; }
      for (const y of ys) if (Math.abs(ny - y) < 8) { ny = y; snapY = y; break; }
      if (snapY == null) ny = Math.round(ny / 8) * 8;
    }
    ny = Math.max(0, ny);
    w.x = +((nx / bw) * 100).toFixed(2);
    w.y = +((ny / vh) * 100).toFixed(2);
    node.style.left = w.x + "%";
    node.style.top = (w.y / 100) * vh + "px";
    const r = board.getBoundingClientRect();
    gx.hidden = snapX == null; if (snapX != null) gx.style.left = r.left + snapX * scaleF + "px";
    gy.hidden = snapY == null; if (snapY != null) gy.style.top = r.top + snapY * scaleF + "px";
  };
  const onUp = () => {
    node.classList.remove("moving");
    gx.hidden = gy.hidden = true;
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    if (moved) save();
    growBoard();
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
}

/* ---------- generic form dialog ---------- */
function openForm(title, fields, onSave, onDelete) {
  $("dlgTitle").textContent = title;
  const box = $("fields");
  box.innerHTML = "";
  const inputs = {};
  const make = (f) => {
    if (f.type === "heading") return el("div", "form-h", f.label);
    const wrap = el("label", "field" + (f.type === "checkbox" ? " inline" : ""));
    const lab = el("span", "", f.label);
    wrap.appendChild(lab);
    let inp;
    if (f.type === "textarea") inp = el("textarea");
    else if (f.type === "select") {
      inp = el("select");
      for (const [v, l] of f.options) inp.add(new Option(l, v));
    } else { inp = el("input"); inp.type = f.type || "text"; }
    if (f.type === "checkbox") inp.checked = !!f.value; else inp.value = f.value ?? "";
    for (const k of ["min", "max", "step", "placeholder", "required"]) if (f[k] !== undefined) inp[k] = f[k];
    if (f.type === "range") {
      const out = el("span", "range-val", inp.value + (f.unit || ""));
      inp.addEventListener("input", () => (out.textContent = inp.value + (f.unit || "")));
      lab.appendChild(out);
    }
    inputs[f.key] = inp;
    wrap.appendChild(inp);
    if (f.hint) wrap.appendChild(el("span", "hint", f.hint));
    return wrap;
  };
  for (const f of fields) {
    if (Array.isArray(f)) {
      const row = el("div", "row");
      f.forEach((g) => row.appendChild(make(g)));
      box.appendChild(row);
    } else box.appendChild(make(f));
  }
  const dlg = $("dlg");
  $("fDelete").hidden = !onDelete;
  $("fDelete").onclick = () => { dlg.close("cancel"); onDelete(); save(); render(); };
  dlg.onclose = () => {
    if (dlg.returnValue !== "ok") return;
    const vals = {};
    for (const [k, inp] of Object.entries(inputs))
      vals[k] = inp.type === "checkbox" ? inp.checked : (inp.type === "number" || inp.type === "range") ? Number(inp.value) : inp.value;
    onSave(vals);
    save(); render();
  };
  dlg.returnValue = "";
  dlg.showModal();
  const first = box.querySelector("input:not([type=checkbox]):not([type=color]),textarea");
  if (first) first.focus();
}

const ALIGN = [["left", "Left"], ["center", "Center"], ["right", "Right"]];
const TILE_SIZES = [["64", "Tiny"], ["80", "Small"], ["88", "Compact"], ["96", "Medium"], ["112", "Large (Chrome default)"], ["128", "Huge"]];
const FONTS = [["", "Default"], ["serif", "Serif"], ["mono", "Monospace"], ["light", "Thin"], ["round", "Rounded"]];

/* ---------- shortcut categories ---------- */
// Real icons for sites whose icon is hidden behind a login (used when no custom icon is set).
const KNOWN_ICONS = [
  ["canvas.", "https://canvas.tue.nl/favicon.ico"],
  ["instructure.com", "https://canvas.tue.nl/favicon.ico"],
  ["ans.app", "https://assets.ans.app/assets/favicon/ans/favicon-263e7b56.ico"],
  ["osiris", "https://tue.osiris-student.nl/assets/icon/favicon.ico"],
  ["-my.sharepoint.com", "https://res.cdn.office.net/files/fabric-cdn-prod_20230815.002/assets/brand-icons/product/svg/onedrive_48x1.svg"],
  ["onedrive.", "https://res.cdn.office.net/files/fabric-cdn-prod_20230815.002/assets/brand-icons/product/svg/onedrive_48x1.svg"],
  ["mail.google.com", "https://ssl.gstatic.com/ui/v1/icons/mail/rfr/gmail.ico"],
  ["drive.google.com", "https://ssl.gstatic.com/images/branding/product/2x/drive_2020q4_48dp.png"],
  ["google.com/maps", "https://www.google.com/images/branding/product/ico/maps15_bnuw3a_32dp.ico"],
];
function knownIcon(url) {
  const u = (url || "").toLowerCase();
  const hit = KNOWN_ICONS.find(([k]) => u.includes(k));
  return hit ? hit[1] : "";
}

function iconEl(s) {
  const box = el("div", "icon");
  const sources = [];
  if (s.icon) sources.push(s.icon);
  const known = knownIcon(s.url);
  if (known && known !== s.icon) sources.push(known);
  const host = hostOf(s.url);
  if (host) sources.push(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`);
  sources.push(chrome.runtime.getURL(`/_favicon/?pageUrl=${encodeURIComponent(s.url)}&size=64`));
  const img = el("img");
  img.alt = "";
  img.loading = "lazy";
  let i = 0;
  img.onerror = () => {
    if (++i < sources.length) { img.src = sources[i]; return; }
    box.innerHTML = "";
    box.appendChild(el("span", "letter", ((s.name || "?").trim()[0] || "?").toUpperCase()));
  };
  img.src = sources[0];
  box.appendChild(img);
  return box;
}

let drag = null; // shortcut being dragged: { from: group, index }

function renderGroup(w) {
  const s = shell(w);
  if (w.card) s.classList.add("card");
  if (w.title) {
    const h = el("div", "wtitle", w.title);
    Object.assign(h.style, { fontSize: w.titleSize + "px", color: w.titleColor, textAlign: w.align });
    if (editing) h.addEventListener("dblclick", () => editGroup(w));
    s.appendChild(h);
  }
  const tiles = el("div", "tiles");
  tiles.style.setProperty("--cols", w.cols);
  tiles.style.setProperty("--t", w.tile + "px");

  w.items.forEach((it, idx) => {
    const a = el("a", "tile");
    a.href = it.url;
    a.title = `${it.name}\n${it.url}`;
    a.appendChild(iconEl(it));
    a.appendChild(el("div", "name", it.name));
    a.addEventListener("contextmenu", (e) => { e.preventDefault(); editShortcut(w, idx); });
    if (editing) {
      a.draggable = true;
      a.addEventListener("click", (e) => { e.preventDefault(); editShortcut(w, idx); });
      a.addEventListener("dragstart", (e) => { drag = { from: w, index: idx }; a.classList.add("dragging"); e.dataTransfer.effectAllowed = "move"; });
      a.addEventListener("dragend", () => { a.classList.remove("dragging"); drag = null; });
      a.addEventListener("dragover", (e) => { if (drag) { e.preventDefault(); e.stopPropagation(); a.classList.add("drop-target"); } });
      a.addEventListener("dragleave", () => a.classList.remove("drop-target"));
      a.addEventListener("drop", (e) => { e.preventDefault(); e.stopPropagation(); moveShortcut(w, idx); });
    } else a.draggable = false;
    tiles.appendChild(a);
  });

  if (editing) {
    const add = el("div", "tile add");
    add.tabIndex = 0;
    add.append(el("div", "icon", "+"), el("div", "name", "Add"));
    add.addEventListener("click", () => editShortcut(w, -1));
    tiles.appendChild(add);
    tiles.addEventListener("dragover", (e) => { if (drag) { e.preventDefault(); tiles.classList.add("drop-zone"); } });
    tiles.addEventListener("dragleave", () => tiles.classList.remove("drop-zone"));
    tiles.addEventListener("drop", (e) => { e.preventDefault(); moveShortcut(w, w.items.length); });
  } else if (!w.items.length) {
    tiles.appendChild(el("div", "empty-hint", "Empty — click ✎ to add shortcuts"));
  }
  s.appendChild(tiles);
  return s;
}

function moveShortcut(toGroup, toIndex) {
  if (!drag) return;
  const [item] = drag.from.items.splice(drag.index, 1);
  if (drag.from === toGroup && drag.index < toIndex) toIndex--;
  toGroup.items.splice(toIndex, 0, item);
  drag = null;
  save(); render();
}

const groupOptions = () => state.widgets.filter((w) => w.type === "group").map((w) => [w.id, w.title || "No category"]);

function editShortcut(group, idx) {
  const it = idx >= 0 ? group.items[idx] : { name: "", url: "", icon: "" };
  openForm(idx >= 0 ? "Edit shortcut" : "Add shortcut", [
    { key: "name", label: "Name", value: it.name, placeholder: "e.g. GitHub" },
    { key: "url", label: "URL", value: it.url, required: true, placeholder: "github.com" },
    { key: "icon", label: "Icon image URL (optional)", value: it.icon, placeholder: "leave empty for automatic" },
    { key: "group", label: "Category", type: "select", options: groupOptions(), value: group.id },
  ], (v) => {
    let url = v.url.trim();
    if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = "https://" + url;
    const item = { name: v.name.trim() || hostOf(url), url, icon: v.icon.trim() };
    const target = state.widgets.find((w) => w.id === v.group) || group;
    if (idx >= 0) group.items.splice(idx, 1);
    if (target === group && idx >= 0) group.items.splice(idx, 0, item);
    else target.items.push(item);
  }, idx >= 0 ? () => group.items.splice(idx, 1) : null);
}

function editGroup(w, isNew) {
  openForm(isNew ? "New category" : "Category settings", [
    { key: "title", label: "Title", value: w.title, hint: "Leave empty for shortcuts without a category" },
    [{ key: "titleSize", label: "Title size", type: "number", min: 8, max: 120, value: w.titleSize },
     { key: "titleColor", label: "Title color", type: "color", value: w.titleColor },
     { key: "align", label: "Title align", type: "select", options: ALIGN, value: w.align }],
    [{ key: "cols", label: "Columns", type: "number", min: 1, max: 20, value: w.cols },
     { key: "tile", label: "Tile size", type: "select", options: TILE_SIZES, value: String(w.tile) }],
    { key: "card", label: "Show background box", type: "checkbox", value: w.card },
  ], (v) => {
    Object.assign(w, v, { tile: Number(v.tile), cols: Math.max(1, v.cols || 1) });
    if (isNew) state.widgets.push(w);
  });
}

/* ---------- text with live {tokens} ---------- */
function greeting() {
  const h = new Date().getHours();
  return h < 5 ? "Good night" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}
function fillTokens(str) {
  const d = new Date();
  const map = {
    greeting: greeting(),
    time: d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    date: d.toLocaleDateString([], { day: "numeric", month: "long" }),
    day: d.toLocaleDateString([], { weekday: "long" }),
    year: String(d.getFullYear()),
  };
  return str.replace(/\{(greeting|time|date|day|year)\}/g, (_, k) => map[k]);
}
function renderText(w) {
  const s = shell(w);
  if (w.card) s.classList.add("card");
  const t = el("div", "textw font-" + (w.font || "default"));
  t.dataset.tpl = w.text;
  t.textContent = fillTokens(w.text);
  Object.assign(t.style, {
    fontSize: w.size + "px", color: w.color, textAlign: w.align,
    fontWeight: w.bold ? "700" : "", fontStyle: w.italic ? "italic" : "normal",
    width: w.width ? w.width + "px" : "max-content",
    textShadow: w.shadow ? "0 2px 12px rgba(0,0,0,.55)" : "",
  });
  if (editing) t.addEventListener("dblclick", () => editText(w));
  s.appendChild(t);
  return s;
}
function editText(w, isNew) {
  openForm(isNew ? "New text" : "Text settings", [
    { key: "text", label: "Text", type: "textarea", value: w.text,
      hint: "Live placeholders: {greeting} → Good evening, {time}, {date}, {day}, {year}" },
    [{ key: "size", label: "Size", type: "number", min: 8, max: 240, value: w.size },
     { key: "color", label: "Color", type: "color", value: w.color },
     { key: "align", label: "Align", type: "select", options: ALIGN, value: w.align }],
    [{ key: "font", label: "Font", type: "select", options: FONTS, value: w.font || "" },
     { key: "width", label: "Width px (0 = auto)", type: "number", min: 0, value: w.width }],
    [{ key: "bold", label: "Bold", type: "checkbox", value: w.bold },
     { key: "italic", label: "Italic", type: "checkbox", value: w.italic },
     { key: "shadow", label: "Shadow", type: "checkbox", value: w.shadow },
     { key: "card", label: "Box", type: "checkbox", value: w.card }],
  ], (v) => { Object.assign(w, v); if (isNew) state.widgets.push(w); });
}

/* ---------- resizing ---------- */
// Which property the side handle changes, per widget type.
const WIDTH_PROP = { group: "cols", notes: "width", todo: "width", search: "width", text: "width" };

function addResizeHandles(s, w) {
  const corner = el("div", "rz rz-corner");
  corner.title = "Drag to make bigger or smaller · double-click to reset";
  corner.addEventListener("pointerdown", (e) => startScale(e, w, s));
  corner.addEventListener("dblclick", () => { w.scale = 1; save(); render(); });
  s.appendChild(corner);
  if (WIDTH_PROP[w.type]) {
    const side = el("div", "rz rz-side");
    side.title = w.type === "group" ? "Drag to change the number of columns" : "Drag to make wider or narrower";
    side.addEventListener("pointerdown", (e) => startWiden(e, w, s));
    s.appendChild(side);
  }
}

function sizeBadge(node, text) {
  let b = node.querySelector(".rz-badge");
  if (!b) { b = el("div", "rz-badge"); node.appendChild(b); }
  b.textContent = text;
}

function dragLoop(e, onMove) {
  e.preventDefault(); e.stopPropagation();
  document.body.classList.add("resizing");
  const move = (ev) => onMove((ev.clientX - e.clientX) / scaleF, (ev.clientY - e.clientY) / scaleF);
  const up = () => {
    document.body.classList.remove("resizing");
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    save(); render();
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
}

function startScale(e, w, node) {
  if (e.button !== 0) return;
  const start = w.scale || 1;
  const W = node.offsetWidth * start, H = node.offsetHeight * start;
  dragLoop(e, (dx, dy) => {
    // widgets grow from their top-center, so the right edge moves half as fast as the width
    const f = ((W + 2 * dx) / W + (H + dy) / H) / 2;
    let sc = Math.min(3, Math.max(0.35, start * f));
    if (Math.abs(sc - 1) < 0.04) sc = 1; // snap to 100%
    w.scale = +sc.toFixed(2);
    node.dataset.scale = w.scale;
    node.style.transform = `translateX(-50%) scale(${w.scale})`;
    node.style.setProperty("--inv", 1 / w.scale);
    sizeBadge(node, Math.round(w.scale * 100) + "%");
  });
}

function startWiden(e, w, node) {
  if (e.button !== 0) return;
  const sc = w.scale || 1;
  const prop = WIDTH_PROP[w.type];
  const startW = node.offsetWidth;
  const startVal = prop === "cols" ? w.cols : (w.width || startW);
  let cur = node;
  dragLoop(e, (dx) => {
    const target = startW + (2 * dx) / sc; // unscaled width we want
    let val;
    if (prop === "cols") val = Math.min(20, Math.max(1, startVal + Math.round((target - startW) / w.tile)));
    else val = Math.max(w.type === "text" ? 40 : 140, Math.round(startVal + (target - startW)));
    if (val === w[prop]) return;
    w[prop] = val;
    const fresh = RENDERERS[w.type](w);
    cur.replaceWith(fresh);
    cur = fresh;
    sizeBadge(cur, prop === "cols" ? `${val} columns` : `${val}px`);
  });
}
