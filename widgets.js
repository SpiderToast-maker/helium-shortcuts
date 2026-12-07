"use strict";
/* Widgets: clock, weather, search, notes, to-do, countdown, focus timer, calendar. */

const styleFields = (w) => [
  [{ key: "color", label: "Text color", type: "color", value: w.color },
   { key: "card", label: "Background box", type: "checkbox", value: w.card }],
];
const finish = (w, isNew) => (v) => { Object.assign(w, v); if (isNew) state.widgets.push(w); };
function base(w, cls) {
  const s = shell(w);
  if (w.card) s.classList.add("card");
  s.classList.add(cls);
  s.style.color = w.color || TEXT_COLOR;
  return s;
}
const allShortcuts = () => state.widgets.filter((w) => w.type === "group").flatMap((g) => g.items);

/* ---------- clock ---------- */
function renderClock(w) {
  const s = base(w, "clockw");
  const t = el("div", "clock-time font-" + (w.font || "light"));
  t.style.fontSize = w.size + "px";
  s.appendChild(t);
  if (w.showDate) { const d = el("div", "clock-date"); d.style.fontSize = Math.max(12, w.size * 0.22) + "px"; s.appendChild(d); }
  updateClock(s, w);
  return s;
}
function updateClock(s, w) {
  const now = new Date();
  const t = s.querySelector(".clock-time");
  const txt = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: w.seconds ? "2-digit" : undefined, hour12: !w.h24 });
  if (t.textContent !== txt) t.textContent = txt;
  const d = s.querySelector(".clock-date");
  if (d) d.textContent = now.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long", year: w.year ? "numeric" : undefined });
}
function editClock(w, isNew) {
  openForm(isNew ? "Add clock" : "Clock settings", [
    [{ key: "size", label: "Size", type: "number", min: 12, max: 300, value: w.size },
     { key: "font", label: "Font", type: "select", options: FONTS, value: w.font ?? "light" }],
    [{ key: "h24", label: "24-hour", type: "checkbox", value: w.h24 },
     { key: "seconds", label: "Seconds", type: "checkbox", value: w.seconds }],
    [{ key: "showDate", label: "Show date", type: "checkbox", value: w.showDate },
     { key: "year", label: "Show year", type: "checkbox", value: w.year }],
    ...styleFields(w),
  ], finish(w, isNew));
}

/* ---------- weather (Open-Meteo, free, no account) ---------- */
const WMO = {
  0: ["", "Clear"], 1: ["", "Mostly clear"], 2: ["", "Partly cloudy"], 3: ["", "Cloudy"],
  45: ["", "Fog"], 48: ["", "Fog"], 51: ["", "Light drizzle"], 53: ["", "Drizzle"], 55: ["", "Heavy drizzle"],
  56: ["", "Freezing drizzle"], 57: ["", "Freezing drizzle"], 61: ["", "Light rain"], 63: ["", "Rain"],
  65: ["", "Heavy rain"], 66: ["", "Freezing rain"], 67: ["", "Freezing rain"], 71: ["", "Light snow"],
  73: ["", "Snow"], 75: ["", "Heavy snow"], 77: ["", "Snow grains"], 80: ["", "Showers"], 81: ["", "Showers"],
  82: ["", "Heavy showers"], 85: ["", "Snow showers"], 86: ["", "Snow showers"], 95: ["", "Thunderstorm"],
  96: ["", "Thunderstorm, hail"], 99: ["", "Thunderstorm, hail"],
};
const wmo = (c, day = 1) => { const r = WMO[c] || ["", "—"]; return !day && c <= 2 ? [c === 2 ? "" : "", r[1]] : r; };

async function weatherData(w) {
  if (!w.lat) {
    const g = await (await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=1&name=${encodeURIComponent(w.city)}`)).json();
    if (!g.results || !g.results.length) throw new Error(`Couldn't find "${w.city}"`);
    const r = g.results[0];
    Object.assign(w, { lat: r.latitude, lon: r.longitude, place: r.name, cache: null });
    saveQuiet();
  }
  if (w.cache && Date.now() - w.cache.t < 20 * 60 * 1000 && w.cache.units === w.units) return w.cache.data;
  const unit = w.units === "f" ? "&temperature_unit=fahrenheit&wind_speed_unit=mph" : "";
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${w.lat}&longitude=${w.lon}` +
    `&current=temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m,relative_humidity_2m` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset&timezone=auto&forecast_days=7${unit}`;
  const data = await (await fetch(url)).json();
  if (data.error) throw new Error(data.reason);
  w.cache = { t: Date.now(), units: w.units, data };
  saveQuiet();
  return data;
}
function renderWeather(w) {
  const s = base(w, "weatherw");
  s.style.fontSize = w.size + "px";
  if (!w.city) {
    const f = el("form", "wx-setup");
    const inp = el("input"); inp.placeholder = "Your city, e.g. Amsterdam"; inp.required = true;
    const b = el("button", "text-btn primary", "Show weather");
    f.append(el("div", "wx-setup-t", "Where are you?"), inp, b);
    f.addEventListener("submit", (e) => { e.preventDefault(); w.city = inp.value.trim(); w.lat = null; save(); render(); });
    s.appendChild(f);
    return s;
  }
  const body = el("div", "wx-body", "Loading weather…");
  s.appendChild(body);
  weatherData(w).then((d) => {
    const c = d.current, deg = "°";
    const [, desc] = wmo(c.weather_code, c.is_day);
    body.innerHTML = "";
    const top = el("div", "wx-top");
    const info = el("div", "wx-info");
    const fmt = (iso) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    info.append(el("div", "wx-place", w.place || w.city), el("div", "wx-desc", desc),
      el("div", "wx-small", `Feels ${Math.round(c.apparent_temperature)}${deg} · Humidity ${c.relative_humidity_2m}% · Wind ${Math.round(c.wind_speed_10m)} ${w.units === "f" ? "mph" : "km/h"}`),
      el("div", "wx-small", `Sunrise ${fmt(d.daily.sunrise[0])} · Sunset ${fmt(d.daily.sunset[0])}`));
    top.append(el("span", "wx-temp", Math.round(c.temperature_2m) + deg), info);
    body.appendChild(top);
    if (w.days > 0) {
      const row = el("div", "wx-days");
      for (let i = 0; i < Math.min(w.days, 7); i++) {
        const day = el("div", "wx-day");
        const date = new Date(d.daily.time[i] + "T12:00");
        day.append(el("div", "wx-dname", i === 0 ? "Today" : date.toLocaleDateString([], { weekday: "short" })),
          el("div", "wx-drange", `${Math.round(d.daily.temperature_2m_max[i])}${deg}`),
          el("div", "wx-small", `${Math.round(d.daily.temperature_2m_min[i])}${deg}`),
          el("div", "wx-rain", `${d.daily.precipitation_probability_max[i] ?? 0}%`));
        row.appendChild(day);
      }
      body.appendChild(row);
    }
  }).catch((e) => { body.textContent = e.message + " — check the city in ⚙ settings"; });
  return s;
}
function editWeather(w, isNew) {
  openForm(isNew ? "Add weather" : "Weather settings", [
    { key: "city", label: "City", value: w.city, placeholder: "e.g. Amsterdam", hint: "Only the city name is sent to Open-Meteo (free weather service)." },
    [{ key: "units", label: "Units", type: "select", options: [["c", "°C, km/h"], ["f", "°F, mph"]], value: w.units },
     { key: "days", label: "Forecast days", type: "number", min: 0, max: 7, value: w.days },
     { key: "size", label: "Text size", type: "number", min: 8, max: 40, value: w.size }],
    ...styleFields(w),
  ], (v) => {
    v.city = v.city.trim();
    if (v.city !== w.city) Object.assign(w, { lat: null, lon: null, place: "", cache: null });
    finish(w, isNew)(v);
  });
}

/* ---------- search (web + your shortcuts) ---------- */
const ENGINES = {
  google: ["Google", "https://www.google.com/search?q=%s"],
  ddg: ["DuckDuckGo", "https://duckduckgo.com/?q=%s"],
  bing: ["Bing", "https://www.bing.com/search?q=%s"],
  brave: ["Brave", "https://search.brave.com/search?q=%s"],
  startpage: ["Startpage", "https://www.startpage.com/do/search?q=%s"],
  perplexity: ["Perplexity", "https://www.perplexity.ai/search?q=%s"],
  chatgpt: ["ChatGPT", "https://chatgpt.com/?q=%s"],
  youtube: ["YouTube", "https://www.youtube.com/results?search_query=%s"],
  wikipedia: ["Wikipedia", "https://en.wikipedia.org/w/index.php?search=%s"],
  github: ["GitHub", "https://github.com/search?q=%s"],
  custom: ["Custom…", ""],
};
function renderSearch(w) {
  const s = base(w, "searchw");
  const f = el("form", "search-form");
  f.style.width = w.width + "px";
  const inp = el("input", "search-input");
  inp.type = "text";
  inp.autocomplete = "off";
  inp.spellcheck = false;
  inp.placeholder = w.placeholder || `Search ${ENGINES[w.engine]?.[0] || "the web"} or your shortcuts  ( / )`;
  const list = el("div", "suggest");
  list.hidden = true;
  f.append(inp, list);
  let matches = [], sel = -1;
  const engineUrl = (q) => (w.engine === "custom" && w.custom ? w.custom : (ENGINES[w.engine] || ENGINES.google)[1]).replace("%s", encodeURIComponent(q));
  const draw = () => {
    list.innerHTML = "";
    list.hidden = !matches.length;
    matches.forEach((m, i) => {
      const row = el("a", "sug" + (i === sel ? " sel" : ""));
      row.href = m.url;
      row.append(iconEl(m), el("span", "sug-name", m.name), el("span", "sug-host", hostOf(m.url)));
      list.appendChild(row);
    });
  };
  inp.addEventListener("input", () => {
    const q = inp.value.trim().toLowerCase();
    matches = !q || !w.suggest ? [] : allShortcuts().filter((m) => m.name.toLowerCase().includes(q) || hostOf(m.url).includes(q))
      .sort((a, b) => a.name.toLowerCase().indexOf(q) - b.name.toLowerCase().indexOf(q)).slice(0, 6);
    sel = -1; draw();
  });
  inp.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!matches.length) return;
      e.preventDefault();
      const n = matches.length + 1; // positions: -1 (none) .. matches.length-1
      sel = ((sel + 1 + (e.key === "ArrowDown" ? 1 : -1) + n) % n) - 1;
      draw();
    } else if (e.key === "Escape") { inp.value = ""; matches = []; draw(); inp.blur(); }
    else if (e.key === "Tab" && matches.length && !e.shiftKey) { e.preventDefault(); sel = (sel + 1) % matches.length; draw(); }
  });
  inp.addEventListener("blur", () => setTimeout(() => (list.hidden = true), 150));
  inp.addEventListener("focus", () => { if (matches.length) list.hidden = false; });
  f.addEventListener("submit", (e) => {
    e.preventDefault();
    if (sel >= 0) { location.href = matches[sel].url; return; }
    const q = inp.value.trim();
    if (!q) return;
    if (/^(https?:\/\/)?[\w-]+(\.[\w-]+)+(:\d+)?(\/\S*)?$/i.test(q) && !q.includes(" ")) {
      location.href = /^https?:\/\//i.test(q) ? q : "https://" + q;
      return;
    }
    location.href = engineUrl(q);
  });
  s.appendChild(f);
  if (w.focus && !editing) setTimeout(() => inp.focus(), 60);
  return s;
}
function editSearch(w, isNew) {
  openForm(isNew ? "Add search bar" : "Search settings", [
    { key: "engine", label: "Search engine", type: "select", options: Object.entries(ENGINES).map(([k, v]) => [k, v[0]]), value: w.engine },
    { key: "custom", label: "Custom search URL (for Custom…)", value: w.custom, placeholder: "https://example.com/search?q=%s", hint: "%s is replaced by what you type" },
    [{ key: "width", label: "Width (px)", type: "number", min: 150, max: 1400, value: w.width },
     { key: "placeholder", label: "Placeholder", value: w.placeholder }],
    { key: "suggest", label: "Suggest my shortcuts while typing", type: "checkbox", value: w.suggest },
    { key: "focus", label: "Put the cursor in the search box on open", type: "checkbox", value: w.focus },
    ...styleFields(w),
  ], finish(w, isNew));
}

/* ---------- notes ---------- */
function renderNotes(w) {
  const s = base(w, "notesw");
  if (w.title) s.appendChild(el("div", "wtitle", w.title));
  const ta = el("textarea", "notes-area");
  ta.value = w.text || "";
  ta.placeholder = "Write something…";
  Object.assign(ta.style, { width: w.width + "px", height: w.height + "px", fontSize: w.size + "px" });
  let tmr;
  const later = () => { clearTimeout(tmr); tmr = setTimeout(save, 600); };
  ta.addEventListener("input", () => { w.text = ta.value; later(); });
  new ResizeObserver(() => {
    if (!ta.offsetWidth) return;
    if (ta.offsetWidth !== w.width || ta.offsetHeight !== w.height) { w.width = ta.offsetWidth; w.height = ta.offsetHeight; later(); }
  }).observe(ta);
  s.appendChild(ta);
  return s;
}
function editNotes(w, isNew) {
  openForm(isNew ? "Add notes" : "Notes settings", [
    { key: "title", label: "Title (optional)", value: w.title },
    [{ key: "size", label: "Text size", type: "number", min: 8, max: 40, value: w.size },
     { key: "width", label: "Width", type: "number", min: 120, max: 1400, value: w.width },
     { key: "height", label: "Height", type: "number", min: 60, max: 1200, value: w.height }],
    ...styleFields(w),
  ], finish(w, isNew));
}

/* ---------- to-do ---------- */
function renderTodo(w) {
  const s = base(w, "todow");
  s.style.width = w.width + "px";
  const left = w.items.filter((i) => !i.done).length;
  const head = el("div", "wtitle todo-head");
  head.append(el("span", "", w.title || "To do"), el("span", "badge", left ? `${left} left` : w.items.length ? "All done" : ""));
  s.appendChild(head);
  const ul = el("ul", "todo-list");
  w.items.forEach((it, i) => {
    const li = el("li", it.done ? "done" : "");
    const cb = el("input"); cb.type = "checkbox"; cb.checked = it.done;
    cb.addEventListener("change", () => { it.done = cb.checked; save(); render(); });
    const txt = el("span", "todo-text", it.text);
    txt.title = "Double-click to edit";
    txt.addEventListener("dblclick", () => {
      const nv = prompt("Edit task", it.text);
      if (nv != null && nv.trim()) { it.text = nv.trim(); save(); render(); }
    });
    const x = el("button", "todo-del", "✕"); x.title = "Remove"; x.type = "button";
    x.addEventListener("click", () => { w.items.splice(i, 1); save(); render(); });
    li.append(cb, txt, x);
    ul.appendChild(li);
  });
  s.appendChild(ul);
  const f = el("form", "todo-add");
  const inp = el("input"); inp.placeholder = "＋ Add a task, press Enter";
  f.appendChild(inp);
  f.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!inp.value.trim()) return;
    w.items.push({ text: inp.value.trim(), done: false });
    save(); render();
    document.querySelector(`[data-id="${w.id}"] .todo-add input`)?.focus();
  });
  s.appendChild(f);
  if (w.items.some((i) => i.done)) {
    const c = el("button", "link-btn", "Clear completed"); c.type = "button";
    c.addEventListener("click", () => { w.items = w.items.filter((i) => !i.done); save(); render(); });
    s.appendChild(c);
  }
  return s;
}
function editTodo(w, isNew) {
  openForm(isNew ? "Add to-do list" : "To-do settings", [
    { key: "title", label: "Title", value: w.title },
    { key: "width", label: "Width", type: "number", min: 150, max: 1000, value: w.width },
    ...styleFields(w),
  ], finish(w, isNew));
}

/* ---------- countdown ---------- */
function countdownParts(w) {
  const ms = new Date(w.target) - Date.now();
  if (isNaN(ms)) return null;
  if (ms <= 0) return { done: true };
  return { d: Math.floor(ms / 864e5), h: Math.floor(ms / 36e5) % 24, m: Math.floor(ms / 6e4) % 60, s: Math.floor(ms / 1e3) % 60 };
}
function fillCountdown(box, w) {
  const p = countdownParts(w);
  box.innerHTML = "";
  if (!p) { box.textContent = "Set a date in ⚙"; return; }
  if (p.done) { box.textContent = w.doneText || "It's here!"; return; }
  const unit = (n, l) => { const u = el("div", "cd-unit"); u.append(el("div", "cd-num", String(n).padStart(2, "0")), el("div", "cd-lab", l)); box.appendChild(u); };
  if (p.d) unit(p.d, p.d === 1 ? "day" : "days");
  unit(p.h, "hrs"); unit(p.m, "min");
  if (w.seconds) unit(p.s, "sec");
}
function renderCountdown(w) {
  const s = base(w, "countw");
  if (w.title) s.appendChild(el("div", "wtitle center", w.title));
  const t = el("div", "count-time");
  t.style.fontSize = w.size + "px";
  t.dataset.count = w.id;
  fillCountdown(t, w);
  s.appendChild(t);
  if (w.target && !isNaN(new Date(w.target))) s.appendChild(el("div", "wx-small center", new Date(w.target).toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })));
  return s;
}
function editCountdown(w, isNew) {
  openForm(isNew ? "Add countdown" : "Countdown settings", [
    { key: "title", label: "Title", value: w.title, placeholder: "e.g. Exam week, Holiday" },
    { key: "target", label: "Date & time", type: "datetime-local", value: w.target, required: true },
    { key: "doneText", label: "Text when it's over", value: w.doneText, placeholder: "It's here!" },
    [{ key: "size", label: "Size", type: "number", min: 10, max: 200, value: w.size },
     { key: "seconds", label: "Show seconds", type: "checkbox", value: w.seconds }],
    ...styleFields(w),
  ], finish(w, isNew));
}

/* ---------- focus timer (pomodoro) ---------- */
function pomoLeft(w) {
  const r = w.run;
  if (!r) return w.focus * 60000;
  return r.endAt ? r.endAt - Date.now() : r.left;
}
function beep() {
  try {
    const ctx = new AudioContext();
    [0, 0.25, 0.5].forEach((t) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = 880; o.connect(g); g.connect(ctx.destination);
      g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.2);
      o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.22);
    });
  } catch {}
}
function pomoTick(w) {
  if (!w.run || !w.run.endAt || document.hidden) return false;
  if (w.run.endAt > Date.now()) return false;
  const wasFocus = w.run.mode === "focus";
  const today = new Date().toDateString();
  if (wasFocus) { if (w.day !== today) { w.day = today; w.count = 0; } w.count = (w.count || 0) + 1; }
  const next = wasFocus ? "break" : "focus";
  w.run = { mode: next, endAt: null, left: (next === "focus" ? w.focus : w.brk) * 60000 };
  if (w.sound) beep();
  saveQuiet();
  toast(wasFocus ? "Focus session done — take a break!" : "Break over — back to focus");
  return true;
}
function renderPomodoro(w) {
  const s = base(w, "pomow");
  const mode = w.run?.mode || "focus";
  s.classList.toggle("is-break", mode === "break");
  const top = el("div", "pomo-mode");
  top.append(el("span", "pomo-pill " + mode, mode === "focus" ? "Focus" : "Break"));
  const today = new Date().toDateString();
  const n = w.day === today ? w.count || 0 : 0;
  top.append(el("span", "wx-small", n ? `${n} today` : ""));
  s.appendChild(top);
  const t = el("div", "pomo-time");
  t.style.fontSize = w.size + "px";
  t.dataset.pomo = w.id;
  s.appendChild(t);
  const bar = el("div", "pomo-bar"); const fill = el("div", "pomo-fill"); bar.appendChild(fill); s.appendChild(bar);
  const ctr = el("div", "pomo-ctrls");
  const b = (txt, title, fn, cls = "") => { const x = el("button", "pomo-btn " + cls, txt); x.type = "button"; x.title = title; x.addEventListener("click", () => { fn(); saveQuiet(); render(); }); ctr.appendChild(x); };
  const running = !!w.run?.endAt;
  b("↺", "Reset", () => (w.run = null));
  b(running ? "❚❚" : "▶", running ? "Pause" : "Start", () => {
    if (running) w.run = { ...w.run, left: w.run.endAt - Date.now(), endAt: null };
    else { const left = pomoLeft(w); w.run = { mode, endAt: Date.now() + left, left: null }; }
  }, "main");
  b("▶❚", "Skip to next", () => { const nx = mode === "focus" ? "break" : "focus"; w.run = { mode: nx, endAt: null, left: (nx === "focus" ? w.focus : w.brk) * 60000 }; });
  s.appendChild(ctr);
  updatePomo(s, w);
  return s;
}
function updatePomo(s, w) {
  const left = Math.max(0, pomoLeft(w));
  const total = ((w.run?.mode === "break" ? w.brk : w.focus) || 1) * 60000;
  const m = Math.floor(left / 60000), sec = Math.floor(left / 1000) % 60;
  const t = s.querySelector(".pomo-time");
  if (t) t.textContent = `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  const f = s.querySelector(".pomo-fill");
  if (f) f.style.width = (100 - (left / total) * 100).toFixed(1) + "%";
}
function editPomodoro(w, isNew) {
  openForm(isNew ? "Add focus timer" : "Focus timer settings", [
    [{ key: "focus", label: "Focus minutes", type: "number", min: 1, max: 180, value: w.focus },
     { key: "brk", label: "Break minutes", type: "number", min: 1, max: 60, value: w.brk }],
    [{ key: "size", label: "Size", type: "number", min: 16, max: 200, value: w.size },
     { key: "sound", label: "Beep when done", type: "checkbox", value: w.sound }],
    ...styleFields(w),
  ], (v) => { if (v.focus !== w.focus || v.brk !== w.brk) w.run = null; finish(w, isNew)(v); });
}

/* ---------- calendar ---------- */
const calOffset = new Map();
function renderCalendar(w) {
  const s = base(w, "calw");
  s.style.fontSize = w.size + "px";
  const off = calOffset.get(w.id) || 0;
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth() + off, 1);
  const head = el("div", "cal-head");
  const nav = (txt, d) => { const b = el("button", "cal-nav", txt); b.type = "button"; b.addEventListener("click", () => { calOffset.set(w.id, off + d); render(); }); return b; };
  const title = el("button", "cal-title", first.toLocaleDateString([], { month: "long", year: "numeric" }));
  title.type = "button"; title.title = "Back to today";
  title.addEventListener("click", () => { calOffset.set(w.id, 0); render(); });
  head.append(nav("‹", -1), title, nav("›", 1));
  s.appendChild(head);
  const grid = el("div", "cal-grid");
  const ws = Number(w.weekStart);
  for (let i = 0; i < 7; i++) {
    const d = new Date(2024, 0, 7 + ((i + ws) % 7)); // Jan 7 2024 is a Sunday
    grid.appendChild(el("div", "cal-wd", d.toLocaleDateString([], { weekday: "narrow" })));
  }
  const lead = (first.getDay() - ws + 7) % 7;
  const start = new Date(first); start.setDate(1 - lead);
  for (let i = 0; i < 42; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i);
    if (i >= 35 && d.getMonth() !== first.getMonth()) break;
    const c = el("div", "cal-day", d.getDate());
    if (d.getMonth() !== first.getMonth()) c.classList.add("other");
    if (d.toDateString() === now.toDateString()) c.classList.add("today");
    if (d.getDay() === 0 || d.getDay() === 6) c.classList.add("weekend");
    grid.appendChild(c);
  }
  s.appendChild(grid);
  return s;
}
function editCalendar(w, isNew) {
  openForm(isNew ? "Add calendar" : "Calendar settings", [
    [{ key: "weekStart", label: "Week starts on", type: "select", options: [["1", "Monday"], ["0", "Sunday"]], value: String(w.weekStart) },
     { key: "size", label: "Text size", type: "number", min: 9, max: 30, value: w.size }],
    ...styleFields(w),
  ], (v) => { v.weekStart = Number(v.weekStart); finish(w, isNew)(v); });
}

/* ---------- registry ---------- */
const RENDERERS = {
  group: renderGroup, text: renderText, clock: renderClock, weather: renderWeather, search: renderSearch,
  notes: renderNotes, todo: renderTodo, countdown: renderCountdown, pomodoro: renderPomodoro, calendar: renderCalendar,
};
const EDITORS = {
  group: editGroup, text: editText, clock: editClock, weather: editWeather, search: editSearch,
  notes: editNotes, todo: editTodo, countdown: editCountdown, pomodoro: editPomodoro, calendar: editCalendar,
};
// Default settings for each widget type (also used by the layout presets).
const DEFAULTS = {
  group: { title: "New category", cols: 4, tile: 96, card: true, titleSize: 15, titleColor: TEXT_COLOR, align: "left", items: [] },
  text: { text: "{greeting}", size: 28, color: TEXT_COLOR, bold: false, italic: false, shadow: false, card: false, align: "center", width: 0, font: "" },
  clock: { size: 72, h24: true, seconds: false, showDate: true, year: false, font: "light", color: TEXT_COLOR, card: false },
  weather: { city: "", units: "c", days: 5, size: 13, color: TEXT_COLOR, card: true },
  search: { engine: "google", custom: "", width: 600, placeholder: "", focus: false, suggest: true, color: TEXT_COLOR, card: false },
  notes: { title: "Notes", text: "", size: 14, width: 280, height: 160, color: TEXT_COLOR, card: true },
  todo: { title: "To do", items: [], width: 280, color: TEXT_COLOR, card: true },
  countdown: { title: "", target: "", doneText: "", size: 30, seconds: false, color: TEXT_COLOR, card: true },
  pomodoro: { focus: 25, brk: 5, size: 52, sound: true, run: null, color: TEXT_COLOR, card: true },
  calendar: { weekStart: 1, size: 13, color: TEXT_COLOR, card: true },
};
const make = (type, props = {}) => ({ id: uid(), type, x: 50, y: 35, ...JSON.parse(JSON.stringify(DEFAULTS[type])), ...props });
