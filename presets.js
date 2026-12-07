"use strict";
/* Ready-made layouts. Each one is built from the user's own shortcuts, sorted into categories. */

const sc = (name, url, icon = "") => ({ name, url, icon });
const DEFAULT_SHORTCUTS = [
  sc("Canvas", "https://canvas.tue.nl/"), sc("Ans", "https://ans.app/"),
  sc("TimeEdit", "https://cloud.timeedit.net/nl_tue/web/stud01/ri1Y765Q606Z39Q04.html"),
  sc("Osiris", "https://osiris.tue.nl/"), sc("One Drive", "https://tuenl-my.sharepoint.com/"),
  sc("Teams", "https://teams.microsoft.com/"), sc("Outlook", "https://outlook.office.com/mail/"),
  sc("ChatGPT", "https://chatgpt.com/"), sc("Gemini", "https://gemini.google.com/"), sc("Claude", "https://claude.ai/"),
  sc("Gmail Personal", "https://mail.google.com/mail/u/0/#inbox", "https://ssl.gstatic.com/ui/v1/icons/mail/rfr/gmail.ico"),
  sc("Google Drive", "https://drive.google.com/drive/home", "https://ssl.gstatic.com/images/branding/product/2x/drive_2020q4_48dp.png"),
  sc("Google Maps", "https://www.google.com/maps", "https://www.google.com/images/branding/product/ico/maps15_bnuw3a_32dp.ico"),
  sc("Notion", "https://www.notion.so/"), sc("Wikipedia", "https://www.wikipedia.org/"),
  sc("GitHub", "https://github.com/"), sc("Stack Overflow", "https://stackoverflow.com/"),
  sc("MDN", "https://developer.mozilla.org/"), sc("Python Docs", "https://docs.python.org/3/"),
  sc("YouTube", "https://www.youtube.com/"), sc("Netflix", "https://www.netflix.com/"), sc("Spotify", "https://open.spotify.com/"),
  sc("Reddit", "https://www.reddit.com/"), sc("Discord", "https://discord.com/app"), sc("Steam", "https://store.steampowered.com/"),
];

const CATEGORY_RULES = {
  school: ["tue.nl", "ans.app", "timeedit", "osiris", "canvas", "instructure", "brightspace", "blackboard", "moodle",
    "sharepoint", "teams.microsoft", "outlook.office", "office.com", "overleaf", "surfconext", "studiegids", "quizlet", "chegg"],
  ai: ["chatgpt", "openai", "gemini.google", "claude.ai", "perplexity", "copilot", "deepseek", "mistral", "huggingface"],
  dev: ["github", "gitlab", "bitbucket", "stackoverflow", "stackexchange", "developer.mozilla", "docs.python", "w3schools",
    "devdocs", "leetcode", "kaggle", "geeksforgeeks", "npmjs", "pypi", "vercel", "netlify", "docker", "replit", "codepen", "readthedocs"],
  fun: ["youtube", "netflix", "spotify", "twitch", "steam", "chess.com", "lichess", "reddit", "discord", "instagram", "tiktok",
    "x.com", "twitter", "facebook", "primevideo", "disneyplus", "9gag", "epicgames", "crunchyroll", "soundcloud", "pinterest"],
};
function classify(url) {
  const u = url.toLowerCase();
  for (const [cat, keys] of Object.entries(CATEGORY_RULES)) if (keys.some((k) => u.includes(k))) return cat;
  return "everyday";
}
function sortShortcuts(items) {
  const c = { school: [], ai: [], dev: [], fun: [], everyday: [], all: items };
  for (const it of items) c[classify(it.url)].push(it);
  return c;
}
const rows = (n, cols) => Math.max(1, Math.ceil(n / cols));
const VH = 8.6; // px per vh on a typical laptop window, used to stack widgets
function inDays(days, hour = 9) {
  const d = new Date(); d.setDate(d.getDate() + days); d.setHours(hour, 0, 0, 0);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:00`;
}

const PRESETS = [
  {
    id: "student", name: "Student dashboard",
    desc: "Greeting, clock and search in the middle. School links, exam countdown and focus timer on the left. Weather and to-dos on the right.",
    build(c) {
      const W = [];
      W.push(make("text", { x: 50, y: 5, text: "{greeting}", size: 22, color: "#c9ccce" }));
      W.push(make("clock", { x: 50, y: 9.5, size: 84 }));
      W.push(make("search", { x: 50, y: 31, width: 620 }));
      let ly = 4;
      if (c.school.length) {
        W.push(make("group", { x: 12, y: ly, title: "School", cols: 3, tile: 80, items: c.school }));
        ly += (rows(c.school.length, 3) * 80 + 52) / VH + 3;
      }
      W.push(make("countdown", { x: 12, y: ly, title: "Next exam", target: inDays(30), size: 26 }));
      ly += 130 / VH + 3;
      W.push(make("pomodoro", { x: 12, y: ly, size: 44 }));
      W.push(make("weather", { x: 88, y: 4, days: 4 }));
      W.push(make("todo", { x: 88, y: 34, width: 270, items: [{ text: "Plan this week", done: false }, { text: "Try the focus timer", done: false }] }));
      const every = [...c.ai, ...c.everyday];
      const devFun = [...c.dev];
      if (every.length) W.push(make("group", { x: devFun.length ? 37 : 50, y: 41, title: "Everyday", cols: devFun.length ? 4 : 6, tile: 88, items: every }));
      let ry = 41;
      if (devFun.length) {
        W.push(make("group", { x: every.length ? 64 : 50, y: ry, title: "Code & docs", cols: 3, tile: 88, items: devFun }));
        ry += (rows(devFun.length, 3) * 88 + 52) / VH + 3;
      }
      if (c.fun.length) W.push(make("group", { x: devFun.length ? 64 : 50, y: devFun.length ? ry : 41 + (rows(every.length, 6) * 88 + 52) / VH + 3, title: "Fun", cols: 3, tile: 88, items: c.fun }));
      return W;
    },
  },
  {
    id: "minimal", name: "Minimal",
    desc: "Big clock, a greeting, a search box ready to type in, and one clean row of shortcuts. Calm and simple.",
    build(c) {
      return [
        make("text", { x: 50, y: 15, text: "{greeting}", size: 26, font: "light", color: "#c9ccce" }),
        make("clock", { x: 50, y: 20, size: 120 }),
        make("search", { x: 50, y: 48, width: 640, focus: true }),
        make("group", { x: 50, y: 58, title: "", card: false, cols: Math.min(8, c.all.length || 1), tile: 96, items: c.all }),
      ];
    },
  },
  {
    id: "focus", name: "Focus mode",
    desc: "Built around a big focus timer, with your to-dos, notes, calendar and a deadline. Shortcuts are small and kept below.",
    build(c) {
      return [
        make("clock", { x: 50, y: 3, size: 40, showDate: true }),
        make("pomodoro", { x: 50, y: 15, size: 84 }),
        make("todo", { x: 18, y: 5, width: 300, items: [{ text: "One thing at a time", done: false }] }),
        make("calendar", { x: 18, y: 50 }),
        make("notes", { x: 82, y: 5, width: 300, height: 220, title: "Scratchpad" }),
        make("countdown", { x: 82, y: 50, title: "Deadline", target: inDays(7, 23), size: 26 }),
        make("group", { x: 50, y: 52, title: "", card: false, cols: 7, tile: 72, items: c.all }),
      ];
    },
  },
  {
    id: "command", name: "Command center",
    desc: "Everything at a glance: each category in its own column, with the clock, search and weather across the top.",
    build(c) {
      const W = [
        make("clock", { x: 12, y: 4, size: 54, card: false }),
        make("search", { x: 50, y: 8, width: 560 }),
        make("weather", { x: 88, y: 3, days: 3 }),
      ];
      const cats = [["School", c.school], ["AI", c.ai], ["Code & docs", c.dev], ["Everyday", c.everyday], ["Fun", c.fun]].filter((x) => x[1].length);
      cats.forEach(([title, items], i) => {
        const x = +(((i + 1) * 100) / (cats.length + 1)).toFixed(2);
        W.push(make("group", { x, y: 30, title, cols: 2, tile: 80, items }));
      });
      return W;
    },
  },
  {
    id: "classic", name: "Classic",
    desc: "Just a big grid of all your shortcuts, like Chrome's own new tab but with no limit on how many.",
    build(c) {
      return [make("group", { x: 50, y: 26, title: "", card: false, cols: 10, tile: 112, items: c.all })];
    },
  },
];

function carryOver(oldW, newW) {
  const keep = { todo: ["items"], notes: ["text"], weather: ["city", "lat", "lon", "place", "units", "cache"],
    countdown: ["target", "title", "doneText"], pomodoro: ["focus", "brk", "count", "day"] };
  for (const [type, keys] of Object.entries(keep)) {
    const o = oldW.find((w) => w.type === type);
    const n = newW.find((w) => w.type === type);
    if (!o || !n) continue;
    if (type === "todo" && !o.items.length) continue;
    if (type === "countdown" && !o.target) continue;
    if (type === "weather" && !o.city) continue;
    for (const k of keys) if (o[k] !== undefined) n[k] = JSON.parse(JSON.stringify(o[k]));
  }
}

function currentShortcuts() {
  const items = state ? state.widgets.filter((w) => w.type === "group").flatMap((g) => g.items) : [];
  return JSON.parse(JSON.stringify(items.length ? items : DEFAULT_SHORTCUTS));
}

function buildPreset(p) {
  const widgets = p.build(sortShortcuts(currentShortcuts()));
  if (state) carryOver(state.widgets, widgets);
  return widgets;
}

function applyPreset(p) {
  state = normalize({ ...state, widgets: buildPreset(p) });
  save(); render();
  toast(`“${p.name}” applied`, "Undo", undo);
}

/* ---------- gallery with mini previews ---------- */
function approxSize(w) {
  switch (w.type) {
    case "group": return [w.cols * w.tile + 20, rows(w.items.length, w.cols) * w.tile + (w.title ? 40 : 10)];
    case "clock": return [w.size * 2.6, w.size * (w.showDate ? 1.55 : 1.2)];
    case "text": return [Math.max(120, w.text.length * w.size * 0.5), w.size * 1.4];
    case "search": return [w.width, 44];
    case "weather": return [Math.max(230, (w.days || 0) * 62 + 30), w.days ? 190 : 100];
    case "todo": return [w.width, 90 + w.items.length * 28];
    case "notes": return [w.width + 24, w.height + 50];
    case "countdown": return [Math.max(180, w.size * 6), w.size + 80];
    case "pomodoro": return [Math.max(220, w.size * 3.4), w.size + 120];
    case "calendar": return [w.size * 17, w.size * 16];
    default: return [120, 60];
  }
}
const TYPE_ICON = { group: "", text: "Aa", clock: "12:00", weather: "Weather", search: "Search", notes: "Notes", todo: "To-do", countdown: "Countdown", pomodoro: "Timer", calendar: "Calendar" };

function previewEl(widgets, design = state.design) {
  const box = el("div", "gal-prev");
  const PW = design.w, PH = design.h, scale = 300 / PW;
  box.style.height = PH * scale + "px";
  for (const w of widgets) {
    const [wd, ht] = approxSize(w).map((v) => v * (w.scale || 1));
    const b = el("div", "gp-w gp-" + w.type);
    Object.assign(b.style, {
      left: ((w.x / 100) * PW - wd / 2) * scale + "px", top: (w.y / 100) * PH * scale + "px",
      width: wd * scale + "px", height: ht * scale + "px",
    });
    if (w.type === "group") {
      const n = Math.min(w.items.length, 40);
      b.style.gridTemplateColumns = `repeat(${w.cols}, 1fr)`;
      for (let i = 0; i < n; i++) b.appendChild(el("i"));
    } else b.textContent = TYPE_ICON[w.type];
    box.appendChild(b);
  }
  return box;
}

