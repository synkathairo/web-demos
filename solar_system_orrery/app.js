// Solar System Orrery — Application State, UI & Renderer
const canvas = document.getElementById("orrery");
const ctx = canvas.getContext("2d");

// URL query parameters (works on GitHub Pages, Netlify, Vercel, or inside an <iframe>)
// Example: ?style=atlas&appearance=auto&view=inner&orbit=true&frame=geo&labels=symbols&play=1
const urlParams = new URLSearchParams(window.location.search);
function qpStr(k, allowed, fallback) {
  const v = (urlParams.get(k) || "").toLowerCase();
  return allowed.includes(v) ? v : fallback;
}
function qpBool(k, fallback) {
  const v = (urlParams.get(k) || "").toLowerCase();
  if (v === "1" || v === "true" || v === "on") return true;
  if (v === "0" || v === "false" || v === "off") return false;
  return fallback;
}
const initStyle = qpStr("style", ["brass", "flight", "atlas", "void"], "brass");
const hasApp = urlParams.has("appearance");
const initAppearance = hasApp
  ? qpStr("appearance", ["dark", "light", "auto"], "dark")
  : (initStyle === "atlas" ? "light" : "dark");
const initView = qpStr("view", ["full", "inner"], "full");
const initOrbit = qpStr("orbit", ["elliptic", "circular", "true"], "elliptic");
const initFrame = qpStr("frame", ["helio", "geo"], "helio");
let initLabelMode = "names";
const rawLbl = (urlParams.get("labels") || "").toLowerCase();
if (rawLbl === "names" || rawLbl === "symbols" || rawLbl === "off") initLabelMode = rawLbl;
else if (rawLbl === "0" || rawLbl === "false") initLabelMode = "off";
else if (urlParams.get("symbols") === "1") initLabelMode = "symbols";

let initTimeMs = Date.now();
const rawDate = urlParams.get("date");
if (rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
  const parsed = new Date(rawDate + "T12:00:00");
  if (!isNaN(parsed.getTime())) initTimeMs = parsed.getTime();
}
const initSpeed = urlParams.has("speed") && isFinite(Number(urlParams.get("speed")))
  ? Math.max(-365, Math.min(365, Number(urlParams.get("speed"))))
  : 15;

const I18N_MAP = (typeof window !== "undefined" && window.ORRERY_I18N) ? window.ORRERY_I18N : null;
const I18N_KEYS = I18N_MAP ? Object.keys(I18N_MAP) : ["en"];
let initLang = "en";
const rawLang = (urlParams.get("lang") || "").toLowerCase();
if (I18N_MAP && I18N_MAP[rawLang]) {
  initLang = rawLang;
} else {
  try {
    const savedLang = (localStorage.getItem("orrery_lang") || "").toLowerCase();
    if (I18N_MAP && I18N_MAP[savedLang]) initLang = savedLang;
  } catch (e) {}
}

function curLocale() {
  return (I18N_MAP && (I18N_MAP[state.lang] || I18N_MAP.en)) || null;
}
function t(key, fallback) {
  const loc = curLocale();
  return (loc && loc.ui && loc.ui[key] != null) ? loc.ui[key] : fallback;
}
function tBody(id, fallback) {
  const loc = curLocale();
  return (loc && loc.bodies && loc.bodies[id]) ? loc.bodies[id] : fallback;
}
function tZodiac(abbr, fallback) {
  const loc = curLocale();
  return (loc && loc.zodiac && loc.zodiac[abbr]) ? loc.zodiac[abbr] : fallback;
}
function tStar(name, bayer) {
  const loc = curLocale();
  if (loc && loc.stars && loc.stars[name]) return loc.stars[name];
  if (loc && loc.starFallback === "bayer" && bayer) return bayer;
  return name;
}
function tStarAlias(name) {
  const loc = curLocale();
  return (loc && loc.starAliases && loc.starAliases[name]) ? loc.starAliases[name] : "";
}
function tStarInfo(st) {
  const loc = curLocale();
  if (loc && loc.starInfo && st.id && st.id.startsWith("star_")) {
    const idx = Number(st.id.slice(5));
    if (!isNaN(idx) && loc.starInfo[idx]) {
      const spec = st.info.split(" · ")[0];
      return spec + " · " + loc.starInfo[idx];
    }
  }
  return st.info;
}
function isNoItalicLang() {
  return state.lang === "zh" || state.lang === "ja" || state.lang === "ko" || state.lang === "ar";
}
function tPhase(idx, fallback) {
  const loc = curLocale();
  return (loc && loc.phases && loc.phases[idx]) ? loc.phases[idx] : fallback;
}
function tFact(id, fallback) {
  const loc = curLocale();
  return (loc && loc.facts && loc.facts[id]) ? loc.facts[id] : fallback;
}
function formatDate(d) {
  const loc = curLocale();
  const months = (loc && loc.months) ? loc.months : ["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"];
  const fmt = (loc && loc.dateFmt) ? loc.dateFmt : "{M} {D}, {Y}";
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return fmt
    .replace("{Y}", String(d.getFullYear()))
    .replace("{M}", months[d.getMonth()])
    .replace("{m}", mm)
    .replace("{D}", dd);
}

const state = {
  lang: initLang,
  simTimeMs: initTimeMs,
  playing: qpBool("play", true),
  daysPerSec: initSpeed,
  view: initView,
  style: initStyle,
  appearance: initAppearance,
  theme: initStyle,
  orbitMode: initOrbit,
  frame: initFrame,
  showMinors: qpBool("minors", true),
  showMinorLabels: qpBool("minorLabels", false),
  showComets: qpBool("comets", false),
  showSwarm: qpBool("swarm", false),
  swarmFamilies: (() => {
    const raw = (urlParams.get("families") || "").trim().toLowerCase();
    if (!raw) return { mba: true, tjn: true, hld: true, nea: true, tno: true };
    const set = new Set(raw.split(",").map(s => s.trim()).filter(Boolean));
    return { mba: set.has("mba"), tjn: set.has("tjn"), hld: set.has("hld"), nea: set.has("nea"), tno: set.has("tno") };
  })(),
  showOrbits: qpBool("orbits", true),
  labelMode: initLabelMode,
  showTrails: qpBool("trails", true),
  ringMode: (() => {
    const r = (urlParams.get("ring") || "").toLowerCase();
    if (r === "0" || r === "false" || r === "off") return "off";
    if (r === "sky") return "sky";
    return "planetary";
  })(),
  showZodiac: qpBool("zodiac", true),
  constellationMode: (function() {
    const v = (urlParams.get("constellations") || "").toLowerCase();
    if (v === "all" || v === "88") return "all";
    if (v === "zodiac" || v === "12" || v === "1" || v === "true" || v === "on") return "zodiac";
    return "off";
  })(),
  starMode: (function() {
    const v = (urlParams.get("stars") || "").toLowerCase();
    if (v === "0" || v === "false" || v === "off") return "off";
    if (v === "full" || v === "5k" || v === "all") return "full";
    return "bright";
  })(),
  showMilkyWay: qpBool("mw", false),
  skyProj: (() => {
    const p = (urlParams.get("skyProj") || "").toLowerCase();
    return (p === "equid" || p === "ortho") ? p : "stereo";
  })(),
  fullGlobe: qpBool("fullGlobe", true),
  skyBright: (function() {
    const v = Number(urlParams.get("skyBright"));
    return (urlParams.has("skyBright") && !isNaN(v)) ? Math.max(0, Math.min(200, Math.round(v))) : 100;
  })(),
  starMagLimit: (function() {
    const v = Number(urlParams.get("starMag"));
    return (urlParams.has("starMag") && !isNaN(v)) ? Math.max(2.5, Math.min(6.0, Math.round(v * 10) / 10)) : 5.5;
  })(),
  showStarLabels: qpBool("starLabels", false),
  planetShading: qpStr("shading", ["auto", "shaded", "flat"], "auto"),
  showTextures: qpBool("textures", true),
  menuOpen: false,
  searchOpen: false,
  selectedKind: null, // "body" | "sun" | "moon" | "zodiac" | "star"
  selectedId: null,
  trueSizes: qpBool("trueSizes", false),
  followTarget: null,
  followGlide: 0,
  targetZoom: null,
  zoom: (() => {
    const z = Number(urlParams.get("zoom"));
    return (urlParams.has("zoom") && isFinite(z) && z > 0) ? Math.max(0.04, Math.min(10000000, z)) : 1.0;
  })(),
  panX: 0,
  panY: 0,
  tiltDeg: urlParams.has("tilt") && !isNaN(Number(urlParams.get("tilt"))) ? Math.max(0, Math.min(180, Math.round(Number(urlParams.get("tilt"))))) : 0,
  yawDeg: urlParams.has("yaw") && !isNaN(Number(urlParams.get("yaw"))) ? ((Math.round(Number(urlParams.get("yaw"))) % 360) + 360) % 360 : 0
};

function currentTheme() {
  return THEMES[state.theme] || THEMES.brass;
}

function systemPrefersDark() {
  return window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)").matches : true;
}

function applyTheme(style, appearance) {
  if (style === "brass" || style === "flight" || style === "atlas" || style === "void") state.style = style;
  if (appearance === "dark" || appearance === "light" || appearance === "auto") state.appearance = appearance;
  const useLight = state.appearance === "light" || (state.appearance === "auto" && !systemPrefersDark());
  const id = useLight ? (state.style + "_light") : state.style;
  if (!THEMES[id]) return;
  state.theme = id;
  const c = THEMES[id].css;
  const root = document.documentElement;
  root.style.setProperty("--bg", c.bg);
  root.style.setProperty("--glass", c.glass);
  root.style.setProperty("--glass-strong", c.glassStrong);
  root.style.setProperty("--hairline", c.hairline);
  root.style.setProperty("--hairline-active", c.hairlineActive);
  root.style.setProperty("--text", c.text);
  root.style.setProperty("--muted", c.muted);
  root.style.setProperty("--accent", c.accent);
  root.style.setProperty("--accent-soft", c.accentSoft);
  root.style.setProperty("--live-dot", c.liveDot);
  const isEl = state.lang === "el";
  const elSerif = '"Palatino", "Palatino Linotype", "Times New Roman", "Noto Serif", serif';
  const elSans = '"Helvetica Neue", "Lucida Grande", "Arial", -apple-system, sans-serif';
  const elMono = '"Menlo", "DejaVu Sans Mono", "Consolas", monospace';
  const cjkSerifMap = {
    zh: '"Songti TC", "Songti SC", "STSong", "Noto Serif CJK TC", "Noto Serif TC", "PMingLiU", "SimSun", serif',
    ja: '"Hiragino Mincho ProN", "YuMincho", "Noto Serif CJK JP", serif',
    ko: '"AppleMyungjo", "Batang", "Noto Serif CJK KR", serif'
  };
  const cjkSansMap = {
    zh: '"PingFang TC", "PingFang SC", "Noto Sans CJK TC", "Microsoft JhengHei", -apple-system, sans-serif',
    ja: '"Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans CJK JP", "Meiryo", -apple-system, sans-serif',
    ko: '"Apple SD Gothic Neo", "Noto Sans CJK KR", "Malgun Gothic", -apple-system, sans-serif'
  };
  const cjkSerif = cjkSerifMap[state.lang];
  const cjkSans = cjkSansMap[state.lang];
  let titleFont = c.titleFont;
  let uiFont = c.uiFont;
  if (isEl) {
    titleFont = state.style === "flight" ? elMono : state.style === "void" ? elSans : elSerif;
    uiFont = state.style === "atlas" ? elSerif : state.style === "flight" ? elMono : elSans;
  } else if (cjkSerif) {
    titleFont = state.style === "flight" ? c.titleFont : state.style === "void" ? cjkSans : cjkSerif;
    uiFont = state.style === "atlas" ? cjkSerif : cjkSans;
  }
  root.style.setProperty("--title-font", titleFont);
  root.style.setProperty("--ui-font", uiFont);
  root.style.setProperty("--mono-font", isEl ? elMono : c.monoFont);
  root.style.setProperty("--title-weight", c.titleWeight);
  root.style.setProperty("--radius-dock", c.radiusDock);
  root.style.setProperty("--radius-card", c.radiusCard);
  root.style.setProperty("--radius-pill", c.radiusPill);
  root.style.setProperty("--blur", c.blur);
  root.style.setProperty("--btn-bg", c.btnBg);
  root.style.setProperty("--track-bg", c.trackBg);
  root.style.setProperty("--thumb-bg", c.thumbBg);
  root.style.colorScheme = c.colorScheme;
  const mtc = document.getElementById("metaThemeColor");
  if (mtc) mtc.setAttribute("content", c.bg);

  document.getElementById("themeBrass").classList.toggle("active", state.style === "brass");
  document.getElementById("themeFlight").classList.toggle("active", state.style === "flight");
  document.getElementById("themeAtlas").classList.toggle("active", state.style === "atlas");
  document.getElementById("themeVoid").classList.toggle("active", state.style === "void");
  document.getElementById("appDark").classList.toggle("active", state.appearance === "dark");
  document.getElementById("appLight").classList.toggle("active", state.appearance === "light");
  document.getElementById("appAuto").classList.toggle("active", state.appearance === "auto");
  if (state.selectedId) updateInspector();
}

function minZoomForMode() {
  if (state.orbitMode !== "true") return 0.25;
  return state.view === "inner" ? 0.2 : 0.04;
}
function maxZoomForMode() {
  if (state.orbitMode !== "true") return 18.0;
  return state.view === "inner" ? 1500000.0 : 10000000.0;
}

const belt = [];
(function initCosmos() {
  let s = 13379;
  const rnd = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  for (let i = 0; i < ECLIPTIC_STARS.length; i++) {
    ECLIPTIC_STARS[i].tw = rnd() * Math.PI * 2;
  }
  for (let i = 0; i < 130; i++) {
    belt.push({
      angle: rnd() * Math.PI * 2,
      offset: (rnd() - 0.5) * 0.08,
      au: 2.25 + rnd() * 1.05,
      inc: (rnd() - 0.5) * 14 * DEG2RAD,
      size: 0.55 + rnd() * 0.75,
      alpha: 0.08 + rnd() * 0.16
    });
  }
})();

let renderedBodies = [];

const swarmScreenXY = (typeof SWARM_COUNT !== "undefined") ? new Float32Array(SWARM_COUNT * 2) : new Float32Array(0);
const SWARM_FAM_KEYS = ["famMba", "famTjn", "famHld", "famNea", "famTno"];
const SWARM_FAM_FALLBACK = ["Main Belt", "Jupiter Trojan", "Hilda Group", "Near-Earth", "Kuiper Belt (TNO)"];
function parseSwarmMeta(idx) {
  if (typeof SWARM_META === "undefined" || idx < 0 || idx >= SWARM_META.length) return null;
  const parts = SWARM_META[idx].split("|");
  const name = parts[0] || ("Asteroid #" + idx);
  const H = parts[1] || "";
  const cls = parts[2] || "";
  const b = idx << 3;
  const a = SWARM_DATA[b], e = SWARM_DATA[b + 1], incDeg = SWARM_DATA[b + 2] * RAD2DEG;
  const famIdx = SWARM_DATA[b + 7] | 0;
  const famLabel = t(SWARM_FAM_KEYS[famIdx], SWARM_FAM_FALLBACK[famIdx] || "Asteroid");
  return { idx, name, H, cls, a, e, incDeg, famIdx, famLabel };
}

let renderedStars = [];
const deepStarScreenXY = (typeof DEEP_STARS_COUNT !== "undefined") ? new Float32Array(DEEP_STARS_COUNT * 2) : new Float32Array(0);
function parseDeepStarMeta(idx) {
  if (typeof DEEP_STAR_META === "undefined" || idx < 0 || idx >= DEEP_STAR_META.length) return null;
  const parts = DEEP_STAR_META[idx].split("|");
  const hip = parts[0] || "";
  const constId = parts[1] || "";
  const desig = parts[2] || "";
  const proper = parts[3] || "";
  const base = idx << 2;
  const lonRad = DEEP_STARS[base];
  const latDeg = DEEP_STARS[base + 1];
  const mag = DEEP_STARS[base + 2];
  const cIdx = DEEP_STARS[base + 3];
  const lonDeg = ((lonRad * RAD2DEG) % 360 + 360) % 360;
  const bayerStr = desig ? (constId ? desig + " " + constId : desig) : "";
  const locProper = (typeof DEEP_STAR_I18N !== "undefined" && DEEP_STAR_I18N[hip] && DEEP_STAR_I18N[hip][state.lang])
    ? DEEP_STAR_I18N[hip][state.lang]
    : "";
  const displayProper = locProper || proper;
  const title = displayProper || bayerStr || ("HIP " + hip);
  const alias = displayProper ? (bayerStr ? bayerStr + " · HIP " + hip : "HIP " + hip) : (bayerStr ? "HIP " + hip : "");
  let constName = constId;
  if (constId && typeof ALL_CONSTELLATIONS !== "undefined") {
    const cObj = ALL_CONSTELLATIONS.find(c => c.id === constId);
    if (cObj && cObj.names) {
      const localName = cObj.names[state.lang] || cObj.iau || constId;
      if (state.lang === "en" && cObj.enAlias) {
        constName = localName + " (" + cObj.enAlias + ")";
      } else if (state.lang !== "en" && state.lang !== "la" && cObj.iau && cObj.iau !== localName) {
        constName = localName + " (" + cObj.iau + ")";
      } else {
        constName = localName;
      }
    }
  }
  const spec = (typeof DEEP_STAR_SPECTRAL !== "undefined" && DEEP_STAR_SPECTRAL[cIdx]) ? DEEP_STAR_SPECTRAL[cIdx] : "G";
  const color = (typeof DEEP_STAR_PALETTE !== "undefined" && DEEP_STAR_PALETTE[cIdx]) ? DEEP_STAR_PALETTE[cIdx] : "#F4F6FF";
  return { idx, hip, constId, constName, desig, proper, bayerStr, title, alias, lonRad, lonDeg, latDeg, mag, spec, color };
}
let renderedZodiac = [];
let renderedSun = { x: 0, y: 0, r: 22 };
let renderedMoon = null;
let renderedSubMoons = [];

function syncCanvasSize() {
  const w = canvas.clientWidth || window.innerWidth;
  const h = canvas.clientHeight || window.innerHeight;
  if (!w || !h) return null;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const targetW = Math.round(w * dpr);
  const targetH = Math.round(h * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
  return { w, h };
}
window.addEventListener("resize", syncCanvasSize);
syncCanvasSize();

const activePointers = new Map();
function zoomAt(factor) {
  const oldZoom = state.zoom;
  const newZoom = Math.max(minZoomForMode(), Math.min(maxZoomForMode(), oldZoom * factor));
  if (newZoom === oldZoom) return;
  state.targetZoom = null;
  state.zoom = newZoom;
}

let lastPinchDist = null;
let dragStart = null;
let movedEnough = false;

canvas.addEventListener("contextmenu", e => e.preventDefault());
canvas.addEventListener("pointerdown", e => {
  if (state.searchOpen && typeof toggleSearch === "function") toggleSearch(false);
  if (state.menuOpen) toggleMenu(false);
  canvas.setPointerCapture(e.pointerId);
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (activePointers.size === 1) {
    dragStart = { x: e.clientX, y: e.clientY, tilt: state.tiltDeg, yaw: state.yawDeg };
    movedEnough = false;
  } else {
    lastPinchDist = null;
  }
});

canvas.addEventListener("pointermove", e => {
  if (!activePointers.has(e.pointerId)) return;
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

  if (activePointers.size === 1 && dragStart) {
    const dx = e.clientX - dragStart.x;
    const dy = e.clientY - dragStart.y;
    if (Math.hypot(dx, dy) > 6) {
      movedEnough = true;
    }
    if (movedEnough) {
      setCamera(dragStart.tilt + dy * 0.35, dragStart.yaw + dx * 0.45);
    }
  } else if (activePointers.size === 2) {
    movedEnough = true;
    const pts = Array.from(activePointers.values());
    const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    if (lastPinchDist !== null) {
      const factor = dist / lastPinchDist;
      zoomAt(factor, (pts[0].x + pts[1].x) * 0.5, (pts[0].y + pts[1].y) * 0.5);
    }
    lastPinchDist = dist;
  }
});

let lastTapTime = 0;
let lastTapX = 0;
let lastTapY = 0;
canvas.addEventListener("pointerup", e => {
  activePointers.delete(e.pointerId);
  if (activePointers.size < 2) lastPinchDist = null;
  if (!movedEnough && activePointers.size === 0) {
    const nowT = performance.now();
    const isDbl = (nowT - lastTapTime < 340) && Math.hypot(e.clientX - lastTapX, e.clientY - lastTapY) < 26;
    lastTapTime = nowT; lastTapX = e.clientX; lastTapY = e.clientY;
    handleTap(e.clientX, e.clientY, isDbl);
  }
});
canvas.addEventListener("wheel", e => {
  e.preventDefault();
  const factor = Math.exp(-e.deltaY * 0.0018);
  zoomAt(factor, e.clientX, e.clientY);
}, { passive: false });

window.addEventListener("keydown", e => {
  if (document.activeElement && document.activeElement.tagName === "INPUT") return;
  if (e.key === "/") {
    e.preventDefault();
    toggleSearch(true);
    return;
  }
  if (e.code === "Space") {
    e.preventDefault();
    state.playing = !state.playing;
    syncPlayIcon();
  } else if (e.key === "ArrowLeft") {
    e.preventDefault();
    stepDay(-1);
  } else if (e.key === "ArrowRight") {
    e.preventDefault();
    stepDay(1);
  } else if (e.key === "+" || e.key === "=") {
    state.zoom = Math.min(maxZoomForMode(), state.zoom * 1.25);
  } else if (e.key === "-" || e.key === "_") {
    state.zoom = Math.max(minZoomForMode(), state.zoom / 1.25);
  } else if (e.key === "Escape") {
    toggleAbout(false);
    toggleMenu(false);
    toggleSearch(false);
    state.selectedKind = null;
    state.selectedId = null;
    updateInspector();
  }
});

canvas.addEventListener("pointercancel", e => {
  activePointers.delete(e.pointerId);
  lastPinchDist = null;
});

function idealFollowZoom(kind, id) {
  if (state.orbitMode !== "true") return 2.2;
  const inner = state.view === "inner";
  if (kind === "moon") return inner ? 6000 : 45000;
  if (id === "earth") return inner ? 180 : 1400;
  if (kind === "submoon") {
    const sm = PLANET_MOONS.find(m => m.id === id);
    if (sm && sm.parent === "mars") return inner ? 4500 : 35000;
    if (sm && (sm.id === "mimas" || sm.id === "enceladus")) return 180000;
    if (sm && (sm.id === "tethys" || sm.id === "dione" || sm.id === "rhea" || sm.id === "iapetus" || sm.id === "charon")) return 80000;
    return 35000;
  }
  if (id === "ceres" || id === "vesta") return inner ? 18000 : 120000;
  if (id === "jupiter") return 260;
  if (id === "saturn") return 320;
  if (id === "uranus" || id === "neptune") return 560;
  if (id === "mars") return inner ? 40 : 420;
  if (id === "pluto") return 55000;
  return inner ? 10 : 40;
}
function startFollow(kind, id) {
  state.selectedKind = kind;
  state.selectedId = id;
  state.followTarget = { kind, id };
  state.followGlide = 14;
  state.targetZoom = null;
  updateInspector();
}

function handleTap(x, y, isDbl) {
  // 1. Check planets, minor bodies, planetary moons, Earth's Moon, and the Sun (pick closest)
  let closestSub = null;
  let bestSubDist = 18;
  for (const sm of renderedSubMoons) {
    const d = Math.hypot(x - sm.x, y - sm.y);
    if (d < bestSubDist) { bestSubDist = d; closestSub = sm; }
  }
  let closestBody = null;
  let bestDist = 28;
  for (const rb of renderedBodies) {
    const d = Math.hypot(x - rb.x, y - rb.y);
    if (d < bestDist) {
      bestDist = d;
      closestBody = rb;
    }
  }
  const moonDist = renderedMoon ? Math.hypot(x - renderedMoon.x, y - renderedMoon.y) : Infinity;
  if (moonDist < 18 && (!closestBody || moonDist < bestDist) && (!closestSub || moonDist < bestSubDist)) {
    if (isDbl) startFollow("moon", "moon");
    else { state.selectedKind = "moon"; state.selectedId = "moon"; updateInspector(); }
    return;
  }
  if (closestSub && (!closestBody || bestSubDist < bestDist)) {
    if (isDbl) startFollow("submoon", closestSub.m.id);
    else { state.selectedKind = "submoon"; state.selectedId = closestSub.m.id; updateInspector(); }
    return;
  }
  const sunDist = Math.hypot(x - renderedSun.x, y - renderedSun.y);
  if (sunDist < Math.max(22, renderedSun.r) && (!closestBody || sunDist < bestDist)) {
    if (isDbl) startFollow("sun", "sun");
    else { state.selectedKind = "sun"; state.selectedId = "sun"; updateInspector(); }
    return;
  }
  if (closestBody) {
    if (isDbl) startFollow("body", closestBody.p.id);
    else { state.selectedKind = "body"; state.selectedId = closestBody.p.id; updateInspector(); }
    return;
  }

  // 2. Check Zodiac glyphs on the outer ring
  if (state.showZodiac) {
    let closestZ = null;
    let bestZDist = 24;
    for (const rz of renderedZodiac) {
      const d = Math.hypot(x - rz.x, y - rz.y);
      if (d < bestZDist) {
        bestZDist = d;
        closestZ = rz;
      }
    }
    if (closestZ) {
      state.selectedKind = "zodiac";
      state.selectedId = closestZ.abbr;
      updateInspector();
      return;
    }
  }

  // 3. Check real catalog stars
  let closestStar = null;
  let bestStarScore = 24;
  for (const rs of renderedStars) {
    const d = Math.hypot(x - rs.x, y - rs.y);
    if (d < 22) {
      const score = d + Math.max(0, rs.mag) * 1.5;
      if (score < bestStarScore) {
        bestStarScore = score;
        closestStar = rs;
      }
    }
  }
  if (closestStar) {
    state.selectedKind = "star";
    state.selectedId = closestStar.id;
    updateInspector();
    return;
  }

  // 3b. Check visible NASA JPL swarm asteroids (zero-GC Float32Array scan)
  if (state.showSwarm && typeof SWARM_COUNT !== "undefined") {
    let bestSwarmIdx = -1;
    let bestSwarmDist = 12;
    for (let i = 0; i < SWARM_COUNT; i++) {
      const sx = swarmScreenXY[i << 1];
      if (isNaN(sx)) continue;
      const sy = swarmScreenXY[(i << 1) + 1];
      const dx = x - sx, dy = y - sy;
      if (dx > 12 || dx < -12 || dy > 12 || dy < -12) continue;
      const d = Math.hypot(dx, dy);
      if (d < bestSwarmDist) {
        bestSwarmDist = d;
        bestSwarmIdx = i;
      }
    }
    if (bestSwarmIdx >= 0) {
      state.selectedKind = "swarm";
      state.selectedId = bestSwarmIdx;
      updateInspector();
      return;
    }
  }

  // 4. Check visible Hipparcos field stars (zero-GC Float32Array scan)
  if (state.starMode === "full" && typeof DEEP_STARS_COUNT !== "undefined") {
    let bestDeepIdx = -1;
    let bestDeepScore = 20;
    for (let i = 0; i < DEEP_STARS_COUNT; i++) {
      const sx = deepStarScreenXY[i << 1];
      if (isNaN(sx)) continue;
      const sy = deepStarScreenXY[(i << 1) + 1];
      const dx = x - sx, dy = y - sy;
      if (dx > 14 || dx < -14 || dy > 14 || dy < -14) continue;
      const d = Math.hypot(dx, dy);
      if (d < 14) {
        const mag = DEEP_STARS[(i << 2) + 2];
        const score = d + Math.max(0, mag) * 0.9;
        if (score < bestDeepScore) {
          bestDeepScore = score;
          bestDeepIdx = i;
        }
      }
    }
    if (bestDeepIdx >= 0) {
      state.selectedKind = "deepstar";
      state.selectedId = bestDeepIdx;
      updateInspector();
      return;
    }
  }

  state.selectedKind = null;
  state.selectedId = null;
  updateInspector();
}

// UI Bindings
const btnPlay = document.getElementById("btnPlay");
const playIcon = document.getElementById("playIcon");
const btnView = document.getElementById("btnView");
const btnMenu = document.getElementById("btnMenu");
const btnReset = document.getElementById("btnReset");
const btnToday = document.getElementById("btnToday");
const btnZoomIn = document.getElementById("btnZoomIn");
const btnZoomOut = document.getElementById("btnZoomOut");
const btnCloseInsp = document.getElementById("btnCloseInsp");
const popover = document.getElementById("popover");
const trueScaleHint = document.getElementById("trueScaleHint");
const speedSlider = document.getElementById("speedSlider");
const speedLabel = document.getElementById("speedLabel");
const datePicker = document.getElementById("datePicker");
const dateText = document.getElementById("dateText");
const timeText = document.getElementById("timeText");
const moonPctEl = document.getElementById("moonPct");
const moonPhaseEl = document.getElementById("moonPhase");
const moonLitPath = document.getElementById("moonLitPath");
document.getElementById("btnMoonHeader").addEventListener("click", () => {
  if (state.selectedKind === "moon") { state.selectedKind = null; state.selectedId = null; }
  else { state.selectedKind = "moon"; state.selectedId = "moon"; }
  updateInspector();
});

function moonPhaseSVGPath(ph) {
  const r = 6.5;
  if (ph < 0.015 || ph > 0.985) return "";
  if (Math.abs(ph - 0.5) < 0.015) return "M 8 1.5 A 6.5 6.5 0 1 1 7.99 1.5 Z";
  const rx = Math.max(0.05, Math.abs(Math.cos(ph * 2 * Math.PI)) * r).toFixed(2);
  if (ph < 0.5) {
    const sweep = ph < 0.25 ? 0 : 1;
    return "M 8 1.5 A 6.5 6.5 0 0 1 8 14.5 A " + rx + " 6.5 0 0 " + sweep + " 8 1.5 Z";
  } else {
    const sweep = ph < 0.75 ? 0 : 1;
    return "M 8 1.5 A 6.5 6.5 0 0 0 8 14.5 A " + rx + " 6.5 0 0 " + sweep + " 8 1.5 Z";
  }
}
const modeLabel = document.getElementById("modeLabel");
const inspector = document.getElementById("inspector");

function toggleMenu(force) {
  state.menuOpen = typeof force === "boolean" ? force : !state.menuOpen;
  if (state.menuOpen && typeof toggleSearch === "function") toggleSearch(false);
  popover.classList.toggle("open", state.menuOpen);
  btnMenu.classList.toggle("active", state.menuOpen);
}
btnMenu.addEventListener("click", () => toggleMenu());

document.getElementById("themeBrass").addEventListener("click", () => applyTheme("brass", state.appearance));
document.getElementById("themeFlight").addEventListener("click", () => applyTheme("flight", state.appearance));
document.getElementById("themeAtlas").addEventListener("click", () => applyTheme("atlas", state.appearance));
document.getElementById("themeVoid").addEventListener("click", () => applyTheme("void", state.appearance));
document.getElementById("appDark").addEventListener("click", () => applyTheme(state.style, "dark"));
document.getElementById("appLight").addEventListener("click", () => applyTheme(state.style, "light"));
document.getElementById("appAuto").addEventListener("click", () => applyTheme(state.style, "auto"));

if (window.matchMedia) {
  const darkMQ = window.matchMedia("(prefers-color-scheme: dark)");
  const syncAutoTheme = () => {
    if (state.appearance === "auto") applyTheme(state.style, "auto");
  };
  if (darkMQ.addEventListener) darkMQ.addEventListener("change", syncAutoTheme);
}

function syncHeaderMode() {
  btnView.textContent = state.view === "full" ? t("full", "Full") : t("inner", "Inner");
  btnView.classList.toggle("inner-on", state.view === "inner");
  const sys = state.frame === "geo"
    ? (state.view === "full" ? t("sysGeo", "GEOCENTRIC") : t("sysInnerGeo", "INNER GEO"))
    : (state.view === "full" ? t("sysFull", "SOLAR ORRERY") : t("sysInner", "INNER SYSTEM"));
  const orb = state.orbitMode === "true" ? t("orbTrue", "TRUE AU") : state.orbitMode === "circular" ? t("orbCircular", "CIRCULAR") : t("orbElliptic", "ELLIPTIC");
  modeLabel.textContent = sys + " · " + orb;
  trueScaleHint.classList.toggle("show", state.orbitMode === "true");
  document.getElementById("rowTrueSizes").classList.toggle("show", state.orbitMode === "true");
  document.getElementById("swTrueSizes").classList.toggle("on", state.trueSizes);
}

function setOrbitMode(mode) {
  state.orbitMode = mode;
  document.getElementById("modeElliptic").classList.toggle("active", mode === "elliptic");
  document.getElementById("modeCircular").classList.toggle("active", mode === "circular");
  document.getElementById("modeTrue").classList.toggle("active", mode === "true");
  state.zoom = Math.max(minZoomForMode(), Math.min(state.zoom, maxZoomForMode()));
  syncHeaderMode();
}
document.getElementById("modeElliptic").addEventListener("click", () => setOrbitMode("elliptic"));
document.getElementById("modeCircular").addEventListener("click", () => setOrbitMode("circular"));
document.getElementById("modeTrue").addEventListener("click", () => setOrbitMode("true"));
setOrbitMode(state.orbitMode);

function setFrame(f) {
  state.frame = f === "geo" ? "geo" : "helio";
  document.getElementById("frameHelio").classList.toggle("active", state.frame === "helio");
  document.getElementById("frameGeo").classList.toggle("active", state.frame === "geo");
  syncHeaderMode();
}
document.getElementById("frameHelio").addEventListener("click", () => setFrame("helio"));
document.getElementById("frameGeo").addEventListener("click", () => setFrame("geo"));
setFrame(state.frame);
function setCamera(tilt, yaw) {
  state.tiltDeg = Math.max(0, Math.min(180, Math.round(tilt)));
  state.yawDeg = ((Math.round(yaw) % 360) + 360) % 360;
  document.getElementById("tiltSlider").value = String(state.tiltDeg);
  document.getElementById("tiltVal").textContent = state.tiltDeg + "°";
  document.getElementById("yawSlider").value = String(state.yawDeg);
  document.getElementById("yawVal").textContent = state.yawDeg + "°";
  document.getElementById("camTop").classList.toggle("active", state.tiltDeg === 0);
  document.getElementById("camIso").classList.toggle("active", state.tiltDeg === 45);
  document.getElementById("camSide").classList.toggle("active", state.tiltDeg === 90);
}
document.getElementById("camTop").addEventListener("click", () => setCamera(0, 0));
document.getElementById("camIso").addEventListener("click", () => setCamera(45, state.yawDeg));
document.getElementById("camSide").addEventListener("click", () => setCamera(90, state.yawDeg));
document.getElementById("tiltSlider").addEventListener("input", e => setCamera(Number(e.target.value), state.yawDeg));
document.getElementById("yawSlider").addEventListener("input", e => setCamera(state.tiltDeg, Number(e.target.value)));
setCamera(state.tiltDeg, state.yawDeg);

function bindSwitch(rowId, swId, key) {
  document.getElementById(rowId).addEventListener("click", () => {
    state[key] = !state[key];
    document.getElementById(swId).classList.toggle("on", state[key]);
  });
}
bindSwitch("rowMinors", "swMinors", "showMinors");
bindSwitch("rowComets", "swComets", "showComets");
function syncSwarmUI() {
  document.getElementById("swSwarm").classList.toggle("on", state.showSwarm);
  const rowChips = document.getElementById("rowSwarmChips");
  if (rowChips) rowChips.style.display = state.showSwarm ? "" : "none";
}
document.getElementById("rowSwarm").addEventListener("click", () => {
  state.showSwarm = !state.showSwarm;
  syncSwarmUI();
});
[
  ["chipMba", "mba"], ["chipTjn", "tjn"], ["chipHld", "hld"], ["chipNea", "nea"], ["chipTno", "tno"]
].forEach(([cid, fk]) => {
  const el = document.getElementById(cid);
  if (!el) return;
  el.addEventListener("click", () => {
    state.swarmFamilies[fk] = !state.swarmFamilies[fk];
    el.classList.toggle("on", state.swarmFamilies[fk]);
  });
});
document.getElementById("swComets").classList.toggle("on", state.showComets);
syncSwarmUI();
bindSwitch("rowMinorLabels", "swMinorLabels", "showMinorLabels");
function setLabelMode(mode) {
  state.labelMode = mode;
  document.getElementById("lblNames").classList.toggle("active", mode === "names");
  document.getElementById("lblSymbols").classList.toggle("active", mode === "symbols");
  document.getElementById("lblOff").classList.toggle("active", mode === "off");
}
document.getElementById("lblNames").addEventListener("click", () => setLabelMode("names"));
document.getElementById("lblSymbols").addEventListener("click", () => setLabelMode("symbols"));
document.getElementById("lblOff").addEventListener("click", () => setLabelMode("off"));
setLabelMode(state.labelMode);
bindSwitch("rowOrbits", "swOrbits", "showOrbits");
bindSwitch("rowTrails", "swTrails", "showTrails");
function setRingMode(mode) {
  state.ringMode = (mode === "off" || mode === "sky") ? mode : "planetary";
  document.getElementById("ringOff").classList.toggle("active", state.ringMode === "off");
  document.getElementById("ringPlanetary").classList.toggle("active", state.ringMode === "planetary");
  document.getElementById("ringSky").classList.toggle("active", state.ringMode === "sky");
}
document.getElementById("ringOff").addEventListener("click", () => setRingMode("off"));
document.getElementById("ringPlanetary").addEventListener("click", () => setRingMode("planetary"));
document.getElementById("ringSky").addEventListener("click", () => setRingMode("sky"));
setRingMode(state.ringMode);
bindSwitch("rowZodiac", "swZodiac", "showZodiac");
function setConstellationMode(mode) {
  state.constellationMode = (mode === "zodiac" || mode === "all") ? mode : "off";
  document.getElementById("constOff").classList.toggle("active", state.constellationMode === "off");
  document.getElementById("constZodiac").classList.toggle("active", state.constellationMode === "zodiac");
  document.getElementById("constAll").classList.toggle("active", state.constellationMode === "all");
}
document.getElementById("constOff").addEventListener("click", () => setConstellationMode("off"));
document.getElementById("constZodiac").addEventListener("click", () => setConstellationMode("zodiac"));
document.getElementById("constAll").addEventListener("click", () => setConstellationMode("all"));
setConstellationMode(state.constellationMode);

const starMagSlider = document.getElementById("starMagSlider");
const starMagVal = document.getElementById("starMagVal");
let lastFullStarMag = state.starMagLimit > 2.5 ? state.starMagLimit : 5.5;
function syncStarControlsUI() {
  document.getElementById("starsOff").classList.toggle("active", state.starMode === "off");
  document.getElementById("starsBright").classList.toggle("active", state.starMode === "bright");
  document.getElementById("starsFull").classList.toggle("active", state.starMode === "full");
  const sliderVal = state.starMode === "off" ? 0.0 : state.starMagLimit;
  if (starMagSlider) starMagSlider.value = sliderVal.toFixed(1);
  if (starMagVal) starMagVal.textContent = state.starMode === "off" ? t("off", "Off") : ("≤" + sliderVal.toFixed(1));
}
if (starMagSlider) {
  starMagSlider.addEventListener("input", () => {
    const v = Math.max(0.0, Math.min(6.0, Math.round(Number(starMagSlider.value) * 10) / 10));
    if (v <= 0.05) {
      state.starMode = "off";
    } else if (v <= 2.5) {
      state.starMode = "bright";
      state.starMagLimit = v;
    } else {
      state.starMode = "full";
      state.starMagLimit = v;
      lastFullStarMag = v;
    }
    syncStarControlsUI();
  });
}
function setStarMode(mode) {
  state.starMode = (mode === "bright" || mode === "full") ? mode : "off";
  if (state.starMode === "bright") {
    state.starMagLimit = 2.5;
  } else if (state.starMode === "full") {
    if (state.starMagLimit <= 2.5) state.starMagLimit = lastFullStarMag;
  }
  syncStarControlsUI();
}
document.getElementById("starsOff").addEventListener("click", () => setStarMode("off"));
document.getElementById("starsBright").addEventListener("click", () => setStarMode("bright"));
document.getElementById("starsFull").addEventListener("click", () => setStarMode("full"));
setStarMode(state.starMode);
const skyBrightSlider = document.getElementById("skyBrightSlider");
const skyBrightVal = document.getElementById("skyBrightVal");
function syncSkyBrightUI() {
  if (skyBrightSlider) skyBrightSlider.value = String(state.skyBright);
  if (skyBrightVal) skyBrightVal.textContent = state.skyBright + "%";
}
if (skyBrightSlider) {
  skyBrightSlider.addEventListener("input", () => {
    state.skyBright = Math.max(0, Math.min(200, Math.round(Number(skyBrightSlider.value))));
    syncSkyBrightUI();
  });
}
syncSkyBrightUI();
bindSwitch("rowStarLabels", "swStarLabels", "showStarLabels");
bindSwitch("rowMilkyWay", "swMilkyWay", "showMilkyWay");
document.getElementById("swMilkyWay").classList.toggle("on", state.showMilkyWay);
function setSkyProj(proj) {
  state.skyProj = (proj === "equid" || proj === "ortho") ? proj : "stereo";
  document.getElementById("projStereo").classList.toggle("active", state.skyProj === "stereo");
  document.getElementById("projEquid").classList.toggle("active", state.skyProj === "equid");
  document.getElementById("projOrtho").classList.toggle("active", state.skyProj === "ortho");
  const fgRow = document.getElementById("rowFullGlobe");
  if (fgRow) fgRow.classList.toggle("show", state.skyProj === "ortho");
}
document.getElementById("projStereo").addEventListener("click", () => setSkyProj("stereo"));
document.getElementById("projEquid").addEventListener("click", () => setSkyProj("equid"));
document.getElementById("projOrtho").addEventListener("click", () => setSkyProj("ortho"));
bindSwitch("rowFullGlobe", "swFullGlobe", "fullGlobe");
document.getElementById("swFullGlobe").classList.toggle("on", state.fullGlobe);
setSkyProj(state.skyProj);
function setPlanetShading(mode) {
  state.planetShading = mode;
  document.getElementById("shAuto").classList.toggle("active", mode === "auto");
  document.getElementById("shShaded").classList.toggle("active", mode === "shaded");
  document.getElementById("shFlat").classList.toggle("active", mode === "flat");
  const rt = document.getElementById("rowTextures");
  if (rt) rt.style.display = mode === "flat" ? "none" : "";
}
bindSwitch("rowTextures", "swTextures", "showTextures");
document.getElementById("shAuto").addEventListener("click", () => setPlanetShading("auto"));
document.getElementById("shShaded").addEventListener("click", () => setPlanetShading("shaded"));
document.getElementById("shFlat").addEventListener("click", () => setPlanetShading("flat"));
setPlanetShading(state.planetShading);
document.getElementById("swMinors").classList.toggle("on", state.showMinors);
document.getElementById("swMinorLabels").classList.toggle("on", state.showMinorLabels);
document.getElementById("swOrbits").classList.toggle("on", state.showOrbits);
document.getElementById("swTrails").classList.toggle("on", state.showTrails);

document.getElementById("swZodiac").classList.toggle("on", state.showZodiac);

document.getElementById("swStarLabels").classList.toggle("on", state.showStarLabels);
// 19-stop symmetric logarithmic speed ladder (days per real second)
const SPEED_STOPS_POS = [
  1 / 86400, 10 / 86400,
  1 / 1440, 5 / 1440, 15 / 1440, 30 / 1440,
  1 / 24, 3 / 24, 6 / 24, 12 / 24,
  1, 3, 7, 15, 30, 60, 120, 180, 365
];
function speedFromSliderIndex(idx) {
  const n = Math.round(idx);
  if (n === 0) return 0;
  const mag = SPEED_STOPS_POS[Math.min(SPEED_STOPS_POS.length - 1, Math.abs(n) - 1)];
  return n > 0 ? mag : -mag;
}
function sliderIndexFromSpeed(dps) {
  if (!dps || Math.abs(dps) < 1e-9) return 0;
  const sgn = dps > 0 ? 1 : -1;
  const abs = Math.abs(dps);
  let best = 0, bestDiff = Infinity;
  const logA = Math.log(abs);
  for (let i = 0; i < SPEED_STOPS_POS.length; i++) {
    const diff = Math.abs(Math.log(SPEED_STOPS_POS[i]) - logA);
    if (diff < bestDiff) { bestDiff = diff; best = i; }
  }
  return sgn * (best + 1);
}
function formatSpeed(dps) {
  if (!dps || Math.abs(dps) < 1e-9) return t("paused", "Paused");
  const sign = dps > 0 ? "+" : "-";
  const abs = Math.abs(dps);
  const secPerSec = abs * 86400;
  if (secPerSec < 59.5) {
    const x = secPerSec < 2 ? Math.round(secPerSec * 10) / 10 : Math.round(secPerSec);
    return (dps > 0 ? "" : "-") + x + "×";
  }
  const minPerSec = abs * 1440;
  if (minPerSec < 59.5) {
    return sign + Math.round(minPerSec) + " " + t("mps", "m/s");
  }
  const hrPerSec = abs * 24;
  if (hrPerSec < 23.5) {
    return sign + Math.round(hrPerSec) + " " + t("hps", "h/s");
  }
  if (abs >= 364.5) {
    const yrs = Math.round((abs / 365) * 10) / 10;
    return sign + yrs + " " + t("yps", "yr/s");
  }
  return sign + Math.round(abs) + " " + t("dps", "d/s");
}
function syncSpeedLabel() {
  speedLabel.textContent = formatSpeed(state.daysPerSec);
}
speedSlider.value = String(sliderIndexFromSpeed(state.daysPerSec));
syncSpeedLabel();

function syncPlayIcon() {
  if (state.playing) {
    playIcon.innerHTML = '<rect x="6" y="5" width="4" height="14" rx="1.2"/><rect x="14" y="5" width="4" height="14" rx="1.2"/>';
  } else {
    playIcon.innerHTML = '<path d="M7.5 5.2v13.6c0 .9 1 1.45 1.75.95l10.2-6.8a1.15 1.15 0 0 0 0-1.9l-10.2-6.8c-.75-.5-1.75.05-1.75.95z"/>';
  }
}

syncPlayIcon();
btnPlay.addEventListener("click", () => {
  state.playing = !state.playing;
  syncPlayIcon();
});

speedSlider.addEventListener("input", () => {
  state.daysPerSec = speedFromSliderIndex(Number(speedSlider.value));
  syncSpeedLabel();
});

btnView.addEventListener("click", () => {
  state.view = state.view === "full" ? "inner" : "full";
  state.panX = 0; state.panY = 0; state.zoom = 1.0;
  syncHeaderMode();
});

btnReset.addEventListener("click", () => {
  state.followTarget = null; state.targetZoom = null;
  state.panX = 0; state.panY = 0; state.zoom = 1.0;
  setCamera(0, 0);
  state.selectedKind = null;
  state.selectedId = null;
  updateInspector();
});
document.getElementById("rowTrueSizes").addEventListener("click", () => {
  state.trueSizes = !state.trueSizes;
  syncHeaderMode();
});
document.getElementById("btnFollow").addEventListener("click", () => {
  if (!state.selectedKind || state.selectedId === null || state.selectedId === undefined) return;
  const isSame = state.followTarget && state.followTarget.kind === state.selectedKind && state.followTarget.id === state.selectedId;
  if (isSame) {
    state.followTarget = null;
    state.targetZoom = null;
    updateInspector();
  } else {
    startFollow(state.selectedKind, state.selectedId);
  }
});

btnCloseInsp.addEventListener("click", () => {
  state.selectedKind = null;
  state.selectedId = null;
  updateInspector();
});

btnToday.addEventListener("click", () => {
  state.simTimeMs = Date.now();
  syncDatePicker();
});

btnZoomIn.addEventListener("click", () => { state.zoom = Math.min(maxZoomForMode(), state.zoom * 1.35); });
btnZoomOut.addEventListener("click", () => { state.zoom = Math.max(minZoomForMode(), state.zoom / 1.35); });

datePicker.addEventListener("change", () => {
  if (datePicker.value) {
    const parsed = new Date(datePicker.value + "T12:00:00");
    if (!isNaN(parsed.getTime())) state.simTimeMs = parsed.getTime();
  }
});

function stepDay(delta) {
  if (state.playing) {
    state.playing = false;
    syncPlayIcon();
  }
  state.simTimeMs += delta * 86400000;
  syncDatePicker();
  if (state.selectedId) updateInspector();
}

function bindDayStepper(btnId, delta) {
  const btn = document.getElementById(btnId);
  let holdTimer = null;
  let repeatTimer = null;
  const stopHold = () => {
    if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
    if (repeatTimer) { clearInterval(repeatTimer); repeatTimer = null; }
  };
  btn.addEventListener("pointerdown", e => {
    e.preventDefault();
    stepDay(delta);
    holdTimer = setTimeout(() => {
      repeatTimer = setInterval(() => stepDay(delta), 75);
    }, 340);
  });
  btn.addEventListener("pointerup", stopHold);
  btn.addEventListener("pointercancel", stopHold);
  btn.addEventListener("pointerleave", stopHold);
}
bindDayStepper("btnPrevDay", -1);
bindDayStepper("btnNextDay", 1);

function syncDatePicker() {
  const d = new Date(state.simTimeMs);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  if (document.activeElement !== datePicker) {
    datePicker.value = y + "-" + m + "-" + day;
  }
}

function updateInspector() {
  if (state.selectedId === null || state.selectedId === undefined || state.selectedId === "") {
    inspector.classList.remove("visible");
    return;
  }
  const theme = currentTheme();
  const badge = document.getElementById("inspBadge");
  const aliasEl = document.getElementById("inspAlias");
  if (aliasEl) aliasEl.textContent = "";
  const followBtn = document.getElementById("btnFollow");
  const canFollow = ["body", "sun", "moon", "submoon", "swarm"].includes(state.selectedKind);
  followBtn.classList.toggle("hidden", !canFollow);
  const isFollowingThis = !!(state.followTarget && state.followTarget.kind === state.selectedKind && state.followTarget.id === state.selectedId);
  followBtn.classList.toggle("active", isFollowingThis);
  followBtn.textContent = isFollowingThis ? t("following", "Following") : t("follow", "Follow");

  if (state.selectedKind === "submoon") {
    const sm = PLANET_MOONS.find(m => m.id === state.selectedId);
    if (!sm) { inspector.classList.remove("visible"); return; }
    const parentBody = [...PLANETS, ...MINOR_BODIES].find(b => b.id === sm.parent);
    const parentName = parentBody ? tBody(parentBody.id, parentBody.name) : "";
    const col = theme.isLight ? sm.lightColor : sm.color;
    inspector.classList.add("visible");
    badge.textContent = "○";
    badge.style.color = col;
    badge.style.borderColor = col;
    document.getElementById("inspName").textContent = tBody(sm.id, sm.name);
    const moonKind = parentName ? t("moonOf", "{p} Moon").replace("{p}", parentName) : tBody("moon", "Moon");
    document.getElementById("inspKind").textContent = moonKind + (sm.retrograde ? " · " + t("retrograde", "Retrograde") : "");
    document.getElementById("inspFact").textContent = tFact(sm.id, sm.fact);
    document.getElementById("inspM1Lbl").textContent = t("mOrbitDist", "Orbit Dist");
    document.getElementById("inspM1Val").textContent = Math.round(sm.aAU * 149597871).toLocaleString() + " " + t("uKm", "km");
    document.getElementById("inspM2Lbl").textContent = t("mPeriod", "Period");
    document.getElementById("inspM2Val").textContent = sm.periodDays < 2 ? (sm.periodDays * 24).toFixed(1) + " " + t("uHr", "hr") : sm.periodDays.toFixed(2) + " " + t("uD", "d");
    document.getElementById("inspM3Lbl").textContent = t("mRadius", "Radius");
    document.getElementById("inspM3Val").textContent = Math.round(sm.physRadiusAU * 149597871).toLocaleString() + " " + t("uKm", "km");
    return;
  }

  if (state.selectedKind === "moon") {
    const m = moonPhase(state.simTimeMs);
    const ageDays = (m.ph * 29.530588).toFixed(1);
    const elongDeg = Math.round(m.ph * 360);
    inspector.classList.add("visible");
    badge.textContent = "☽︎";
    badge.style.color = theme.accent;
    badge.style.borderColor = theme.accent;
    document.getElementById("inspName").textContent = tBody("moon", "Moon");
    document.getElementById("inspKind").textContent = t("natSat", "Natural Satellite");
    document.getElementById("inspFact").textContent = tPhase(m.phaseIdx, m.name) + " · " + tFact("moon", "Tidally locked to Earth (29.53d synodic cycle).");
    document.getElementById("inspM1Lbl").textContent = t("mIllum", "Illum");
    document.getElementById("inspM1Val").textContent = m.illumPct.toFixed(1) + "%";
    document.getElementById("inspM2Lbl").textContent = t("mLunarAge", "Lunar Age");
    document.getElementById("inspM2Val").textContent = ageDays + " " + t("uD", "d");
    document.getElementById("inspM3Lbl").textContent = t("mElong", "Elongation");
    document.getElementById("inspM3Val").textContent = elongDeg + "°";
    return;
  }

  if (state.selectedKind === "sun") {
    const earthSt = bodyPos(PLANETS[2], state.simTimeMs);
    const geoLon = normDeg(earthSt.lonDeg + 180);
    const z = constellationForLon(geoLon);
    inspector.classList.add("visible");
    badge.textContent = "☉︎";
    badge.style.color = theme.sunMid;
    badge.style.borderColor = theme.sunMid;
    document.getElementById("inspName").textContent = tBody("sun", "Sun");
    document.getElementById("inspKind").textContent = t("g2vStar", "G2V Star");
    document.getElementById("inspFact").textContent = tFact("sun", "Center of the Solar System; 99.86% of its total mass.");
    document.getElementById("inspM1Lbl").textContent = t("mEarthDist", "Earth Dist");
    document.getElementById("inspM1Val").textContent = earthSt.r.toFixed(3) + " " + t("uAU", "AU");
    document.getElementById("inspM2Lbl").textContent = t("mGeoLon", "Geo. Lon");
    document.getElementById("inspM2Val").textContent = geoLon.toFixed(1) + "°";
    document.getElementById("inspM3Lbl").textContent = t("mIauSky", "IAU Sky");
    document.getElementById("inspM3Val").textContent = z.glyph + " " + z.abbr;
    return;
  }

  if (state.selectedKind === "zodiac") {
    const zIdx = ZODIAC_RING.findIndex(z => z.abbr === state.selectedId);
    if (zIdx < 0) { inspector.classList.remove("visible"); return; }
    const z = ZODIAC_RING[zIdx];
    const nextZ = ZODIAC_RING[(zIdx + 1) % ZODIAC_RING.length];
    const spanDeg = normDeg(nextZ.start - z.start);
    const hosted = renderedBodies
      .filter(rb => constellationForLon(rb.lonDeg).abbr === z.abbr)
      .map(rb => tBody(rb.p.id, rb.p.name));
    inspector.classList.add("visible");
    badge.textContent = z.glyph;
    badge.style.color = theme.accent;
    badge.style.borderColor = theme.accent;
    document.getElementById("inspName").textContent = tZodiac(z.abbr, z.name);
    document.getElementById("inspKind").textContent = t("iauZodiac", "IAU Zodiac");
    document.getElementById("inspFact").textContent = hosted.length
      ? t("zodiacHost", "Currently hosting: {list}.").replace("{list}", hosted.join(", "))
      : t("zodiacEmpty", "No tracked bodies currently in this ecliptic sector.");
    document.getElementById("inspM1Lbl").textContent = t("mSpan", "Span");
    document.getElementById("inspM1Val").textContent = Math.round(z.start) + "°–" + Math.round(nextZ.start) + "°";
    document.getElementById("inspM2Lbl").textContent = t("mArc", "Arc");
    document.getElementById("inspM2Val").textContent = spanDeg.toFixed(1) + "°";
    document.getElementById("inspM3Lbl").textContent = t("mIau", "IAU");
    document.getElementById("inspM3Val").textContent = z.abbr;
    return;
  }

  if (state.selectedKind === "constellation") {
    const c = (typeof ALL_CONSTELLATIONS !== "undefined") ? ALL_CONSTELLATIONS.find(x => x.id === state.selectedId) : null;
    if (!c) { inspector.classList.remove("visible"); return; }
    inspector.classList.add("visible");
    badge.textContent = "✧";
    badge.style.color = theme.accent;
    badge.style.borderColor = theme.accent;
    const localName = (c.names && (c.names[state.lang] || c.names.en)) || c.iau || c.id;
    document.getElementById("inspName").textContent = localName;
    if (aliasEl) {
      if (state.lang === "en" && c.enAlias) aliasEl.textContent = c.enAlias;
      else if (state.lang !== "en" && state.lang !== "la" && c.iau && c.iau !== localName) aliasEl.textContent = c.iau;
    }
    document.getElementById("inspKind").textContent = t("iauConst", "IAU Constellation");
    const lonDeg = c.lbl ? ((c.lbl[0] * RAD2DEG) % 360 + 360) % 360 : 0;
    const latDeg = c.lbl ? c.lbl[1] : 0;
    document.getElementById("inspFact").textContent = (c.iau || localName) + (c.enAlias ? (" · " + c.enAlias) : "");
    document.getElementById("inspM1Lbl").textContent = t("mEclLon", "Ecl. Lon");
    document.getElementById("inspM1Val").textContent = lonDeg.toFixed(1) + "°";
    document.getElementById("inspM2Lbl").textContent = "Ecl. Lat";
    document.getElementById("inspM2Val").textContent = (latDeg >= 0 ? "+" : "") + latDeg.toFixed(1) + "°";
    document.getElementById("inspM3Lbl").textContent = t("mIau", "IAU");
    document.getElementById("inspM3Val").textContent = c.id.toUpperCase();
    return;
  }

  if (state.selectedKind === "star") {
    const st = renderedStars.find(s => s.id === state.selectedId) || ECLIPTIC_STARS.find(s => s.id === state.selectedId);
    if (!st) { inspector.classList.remove("visible"); return; }
    inspector.classList.add("visible");
    badge.textContent = "★︎";
    badge.style.color = theme.isLight ? theme.accent : st.color;
    badge.style.borderColor = theme.isLight ? theme.accent : st.color;
    const starAlias = tStarAlias(st.name);
    document.getElementById("inspName").textContent = tStar(st.name, st.bayer);
    if (aliasEl) aliasEl.textContent = starAlias || "";
    document.getElementById("inspKind").textContent = (st.bayer ? st.bayer + " · " : "") + t("catStar", "Catalog Star");
    document.getElementById("inspFact").textContent = tStarInfo(st);
    document.getElementById("inspM1Lbl").textContent = t("mMagV", "Mag V");
    document.getElementById("inspM1Val").textContent = (st.mag >= 0 ? "+" : "") + st.mag.toFixed(2);
    document.getElementById("inspM2Lbl").textContent = t("mEclLon", "Ecl. Lon");
    document.getElementById("inspM2Val").textContent = st.lonDeg.toFixed(1) + "°";
    const z = constellationForLon(st.lonDeg);
    document.getElementById("inspM3Lbl").textContent = t("mEclZone", "Ecl. Zone");
    document.getElementById("inspM3Val").textContent = z.glyph + " " + z.abbr;
    return;
  }

  if (state.selectedKind === "swarm") {
    const sw = parseSwarmMeta(state.selectedId);
    if (!sw) { inspector.classList.remove("visible"); return; }
    inspector.classList.add("visible");
    const sCol = theme.isLight ? SWARM_COLORS_LIGHT[sw.famIdx] : SWARM_COLORS_DARK[sw.famIdx];
    badge.textContent = "✦︎";
    badge.style.color = sCol;
    badge.style.borderColor = sCol;
    document.getElementById("inspName").textContent = sw.name;
    if (aliasEl) aliasEl.textContent = sw.cls ? ("JPL SBDB · " + sw.cls) : "JPL SBDB";
    document.getElementById("inspKind").textContent = sw.famLabel;
    document.getElementById("inspFact").textContent =
      sw.famLabel + " · a = " + sw.a.toFixed(2) + " AU · e = " + sw.e.toFixed(3) + " · i = " + sw.incDeg.toFixed(1) + "°";
    document.getElementById("inspM1Lbl").textContent = "a (AU)";
    document.getElementById("inspM1Val").textContent = sw.a.toFixed(2) + " AU";
    document.getElementById("inspM2Lbl").textContent = "e / i";
    document.getElementById("inspM2Val").textContent = sw.e.toFixed(2) + " · " + sw.incDeg.toFixed(0) + "°";
    document.getElementById("inspM3Lbl").textContent = "Mag H";
    document.getElementById("inspM3Val").textContent = sw.H ? sw.H : "—";
    return;
  }

  if (state.selectedKind === "deepstar") {
    const ds = parseDeepStarMeta(state.selectedId);
    if (!ds) { inspector.classList.remove("visible"); return; }
    inspector.classList.add("visible");
    badge.textContent = "★︎";
    badge.style.color = theme.isLight ? theme.accent : ds.color;
    badge.style.borderColor = theme.isLight ? theme.accent : ds.color;
    document.getElementById("inspName").textContent = ds.title;
    if (aliasEl) aliasEl.textContent = ds.alias;
    document.getElementById("inspKind").textContent = t("catStar", "Catalog Star");
    const factParts = [ds.spec];
    if (ds.constName) factParts.push(ds.constName);
    if (ds.hip) factParts.push("HIP " + ds.hip);
    document.getElementById("inspFact").textContent = factParts.join(" · ");
    document.getElementById("inspM1Lbl").textContent = t("mMagV", "Mag V");
    document.getElementById("inspM1Val").textContent = (ds.mag >= 0 ? "+" : "") + ds.mag.toFixed(2);
    document.getElementById("inspM2Lbl").textContent = t("mEclLon", "Ecl. Lon");
    document.getElementById("inspM2Val").textContent = ds.lonDeg.toFixed(1) + "°";
    const z = constellationForLon(ds.lonDeg);
    document.getElementById("inspM3Lbl").textContent = ds.constId ? t("mIau", "IAU") : t("mEclZone", "Ecl. Zone");
    document.getElementById("inspM3Val").textContent = ds.constId ? ds.constId.toUpperCase() : (z.glyph + " " + z.abbr);
    return;
  }

  const found = renderedBodies.find(r => r.p.id === state.selectedId);
  if (!found) {
    inspector.classList.remove("visible");
    return;
  }
  inspector.classList.add("visible");
  const col = theme.isLight ? found.p.lightColor : found.p.color;
  badge.textContent = found.p.symbol;
  badge.style.color = theme.isLight ? col : found.p.glow;
  badge.style.borderColor = col;
  document.getElementById("inspName").textContent = tBody(found.p.id, found.p.name);
  const DWARF_IDS = { pluto: 1, ceres: 1, eris: 1, haumea: 1, makemake: 1, sedna: 1 };
  const kindLbl = found.p.kind === "comet"
    ? t("comet", "Comet")
    : found.p.kind === "minor"
      ? (DWARF_IDS[found.p.id] ? t("dwarf", "Dwarf Planet") : t("asteroid", "Asteroid"))
      : t("planet", "Planet");
  document.getElementById("inspKind").textContent = kindLbl;
  document.getElementById("inspFact").textContent = tFact(found.p.id, found.p.fact);
  document.getElementById("inspM1Lbl").textContent = t("mSunDist", "Sun Dist");
  document.getElementById("inspM1Val").textContent = found.r.toFixed(2) + " " + t("uAU", "AU");
  document.getElementById("inspM2Lbl").textContent = t("mEclLon", "Ecl. Lon");
  document.getElementById("inspM2Val").textContent = found.lonDeg.toFixed(1) + "°";
  const z = constellationForLon(found.lonDeg);
  document.getElementById("inspM3Lbl").textContent = t("mIauSky", "IAU Sky");
  document.getElementById("inspM3Val").textContent = z.glyph + " " + z.abbr;
}

function strokeAdaptiveSegment(evalPt, t0, t1, p0, p1, viewW, viewH, stateObj, maxDepth) {
  const minX = p0.x < p1.x ? p0.x : p1.x;
  const maxX = p0.x > p1.x ? p0.x : p1.x;
  const minY = p0.y < p1.y ? p0.y : p1.y;
  const maxY = p0.y > p1.y ? p0.y : p1.y;
  const segLen = Math.hypot(p1.x - p0.x, p1.y - p0.y);
  const pad = 0.14 * segLen + 36;
  if (maxX + pad < 0 || minX - pad > viewW || maxY + pad < 0 || minY - pad > viewH) {
    stateObj.drawing = false;
    return;
  }
  if (maxDepth > 0 && segLen > 1.5) {
    const tm = (t0 + t1) * 0.5;
    const pm = evalPt(tm);
    const dev = Math.hypot(pm.x - (p0.x + p1.x) * 0.5, pm.y - (p0.y + p1.y) * 0.5);
    if (dev > 0.22) {
      strokeAdaptiveSegment(evalPt, t0, tm, p0, pm, viewW, viewH, stateObj, maxDepth - 1);
      strokeAdaptiveSegment(evalPt, tm, t1, pm, p1, viewW, viewH, stateObj, maxDepth - 1);
      return;
    }
  }
  if (!stateObj.drawing) {
    ctx.moveTo(p0.x, p0.y);
    stateObj.drawing = true;
  }
  ctx.lineTo(p1.x, p1.y);
}

function strokeBodyOrbit(cx, cy, ox3, oy3, oz3, aAU, aPx, e, wBarRad, radiusFn, bodyId, viewW, viewH) {
  const baseSteps = 64;
  const k = Math.sqrt(1 - e * e);
  const isCirc = state.orbitMode === "circular";
  function evalPt(E) {
    let lon, rPx;
    if (isCirc) {
      lon = E;
      rPx = aPx;
    } else {
      const cosE = Math.cos(E), sinE = Math.sin(E);
      const rAU = aAU * (1 - e * cosE);
      lon = wBarRad + Math.atan2(k * sinE, cosE - e);
      rPx = radiusFn(rAU);
    }
    const u = bodyUnit3D(lon, bodyId);
    const prj = project3D(ox3 + u.ux * rPx, oy3 + u.uy * rPx, oz3 + u.uz * rPx);
    return { x: cx + prj.sx, y: cy + prj.sy };
  }
  ctx.beginPath();
  const st = { drawing: false };
  let prevE = 0;
  let prevPt = evalPt(0);
  for (let i = 1; i <= baseSteps; i++) {
    const E = (i / baseSteps) * Math.PI * 2;
    const pt = evalPt(E);
    strokeAdaptiveSegment(evalPt, prevE, E, prevPt, pt, viewW, viewH, st, 12);
    prevE = E;
    prevPt = pt;
  }
  ctx.stroke();
}

applyTheme(state.style, state.appearance);
syncHeaderMode();

let lastFrame = performance.now();
let lastHudSync = 0;


// ---- 3D Textured Sphere Engine (Real Spacecraft Maps + Day/Night Terminator) ----
const TEX_CACHE = {};
const BODY_SPIN_DATA = {
  sun:       { obliq: 7.25,   poleLon: 165.8, rotDays: 25.38,       spin0: 0,      emissive: true },
  mercury:   { obliq: 0.03,   poleLon: 0,     rotDays: 58.6462,     spin0: 329.5 },
  venus:     { obliq: 177.36, poleLon: 300,   rotDays: -4.0,        spin0: 160.2 },
  earth:     { obliq: 23.439, poleLon: 90.0,  rotDays: 0.99726968,  spin0: 280.4606, precDegPerYr: -0.0139686, clouds: "earth_clouds", atmo: [105, 175, 255] },
  moon:      { obliq: 1.54,   poleLon: 0,     rotDays: 27.32166,    spin0: 0,      tidal: true },
  mars:      { obliq: 25.19,  poleLon: 352.9, rotDays: 1.02595675,  spin0: 176.63, atmo: [235, 145, 100] },
  jupiter:   { obliq: 3.13,   poleLon: 247.8, rotDays: 0.41354,     spin0: 284.95 },
  saturn:    { obliq: 26.73,  poleLon: 79.5,  rotDays: 0.44401,     spin0: 38.9 },
  uranus:    { obliq: 97.77,  poleLon: 167.0, rotDays: -0.71833,    spin0: 203.81 },
  neptune:   { obliq: 28.32,  poleLon: 42.1,  rotDays: 0.67125,     spin0: 253.18 },
  pluto:     { obliq: 122.53, poleLon: 228.0, rotDays: -6.38723,    spin0: 180.0 },
  ceres:     { obliq: 4.0,    poleLon: 331.0, rotDays: 0.3781,      spin0: 170.0 },
  vesta:     { obliq: 29.0,   poleLon: 100.0, rotDays: 0.2226,      spin0: 285.0 },
  // 13 Spacecraft-mapped planetary moons (tidally locked)
  io:        { obliq: 3.13,   poleLon: 247.8, rotDays: 1.769138,    spin0: 0,      tidal: true, moon: true },
  europa:    { obliq: 3.13,   poleLon: 247.8, rotDays: 3.551181,    spin0: 0,      tidal: true, moon: true },
  ganymede:  { obliq: 3.13,   poleLon: 247.8, rotDays: 7.154553,    spin0: 0,      tidal: true, moon: true },
  callisto:  { obliq: 3.13,   poleLon: 247.8, rotDays: 16.689018,   spin0: 0,      tidal: true, moon: true },
  mimas:     { obliq: 26.73,  poleLon: 79.5,  rotDays: 0.942422,    spin0: 0,      tidal: true, moon: true },
  enceladus: { obliq: 26.73,  poleLon: 79.5,  rotDays: 1.370218,    spin0: 0,      tidal: true, moon: true },
  tethys:    { obliq: 26.73,  poleLon: 79.5,  rotDays: 1.887802,    spin0: 0,      tidal: true, moon: true },
  dione:     { obliq: 26.73,  poleLon: 79.5,  rotDays: 2.736915,    spin0: 0,      tidal: true, moon: true },
  rhea:      { obliq: 26.73,  poleLon: 79.5,  rotDays: 4.518212,    spin0: 0,      tidal: true, moon: true },
  titan:     { obliq: 26.73,  poleLon: 79.5,  rotDays: 15.945421,   spin0: 0,      tidal: true, moon: true, atmo: [232, 178, 92] },
  iapetus:   { obliq: 17.3,   poleLon: 139.0, rotDays: 79.3215,     spin0: 0,      tidal: true, moon: true },
  triton:    { obliq: 156.8,  poleLon: 42.1,  rotDays: -5.876854,   spin0: 0,      tidal: true, moon: true },
  charon:    { obliq: 122.53, poleLon: 228.0, rotDays: -6.38723,    spin0: 0,      tidal: true, moon: true }
};

(function preloadPlanetTextures() {
  if (typeof PLANET_TEXTURES === "undefined" || typeof Image === "undefined") return;
  for (const id of Object.keys(PLANET_TEXTURES)) {
    const img = new Image();
    img.onload = () => {
      try {
        const c = document.createElement("canvas");
        c.width = img.naturalWidth || img.width;
        c.height = img.naturalHeight || img.height;
        const g = c.getContext("2d");
        g.drawImage(img, 0, 0);
        const idata = g.getImageData(0, 0, c.width, c.height);
        TEX_CACHE[id] = { w: c.width, h: c.height, data: idata.data };
      } catch (e) {}
    };
    img.src = PLANET_TEXTURES[id];
  }
})();

let _sphereCvs = null, _sphereCtx = null, _sphereImg = null, _sphereSide = 0;

function drawTexturedSphere(ctx, id, sx, sy, pr, sunDirX, sunDirY, sunDirZ, isLight, tidalLonRad) {
  const tex = TEX_CACHE[id];
  const sp = BODY_SPIN_DATA[id];
  if (!tex || !sp) return false;
  const minR = sp.emissive ? 7.5 : (sp.moon ? 3.5 : 5.5);
  if (pr < minR) return false;
  if (sx + pr < -24 || sx - pr > (window.innerWidth || 2000) + 24 || sy + pr < -24 || sy - pr > (window.innerHeight || 2000) + 24) return false;
  const fade = Math.min(1, (pr - minR) / (sp.moon ? 3.5 : 4.5));
  if (fade <= 0.01) return false;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const side = Math.min(220, Math.max(24, Math.ceil(pr * 2 * dpr)));
  if (!_sphereCvs) {
    _sphereCvs = document.createElement("canvas");
    _sphereCtx = _sphereCvs.getContext("2d");
  }
  if (_sphereSide !== side) {
    _sphereCvs.width = side;
    _sphereCvs.height = side;
    _sphereImg = _sphereCtx.createImageData(side, side);
    _sphereSide = side;
  }

  // Camera orthonormal basis (world -> cam is R_cam; cam -> world is R_cam^T)
  const yaw = state.yawDeg * DEG2RAD, tilt = state.tiltDeg * DEG2RAD;
  const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
  const cosT = Math.cos(tilt), sinT = Math.sin(tilt);
  const m00 = cosY,  m01 = -sinY * cosT, m02 = sinY * sinT;
  const m10 = sinY,  m11 =  cosY * cosT, m12 = -cosY * sinT;
  const m20 = 0,     m21 =  sinT,        m22 = cosT;

  // Rotation & axial precession at current simTimeMs
  const daysJ2000 = toJD(state.simTimeMs) - 2451545.0;
  const precDeg = sp.precDegPerYr ? sp.precDegPerYr * (daysJ2000 / 365.25) : 0;

  // Body pole basis (obliquity tilted toward precessed poleLon in ecliptic plane)
  const ob = sp.obliq * DEG2RAD;
  const pl = (sp.poleLon + precDeg) * DEG2RAD;
  const cosO = Math.cos(ob), sinO = Math.sin(ob);
  const cosP = Math.cos(pl), sinP = Math.sin(pl);
  const pnx = sinO * cosP, pny = sinO * sinP, pnz = cosO;
  const bxx = cosO * cosP, bxy = cosO * sinP, bxz = -sinO;
  const byx = pny * bxz - pnz * bxy;
  const byy = pnz * bxx - pnx * bxz;
  const byz = pnx * bxy - pny * bxx;

  let spinRad;
  if (sp.tidal && tidalLonRad !== undefined) {
    spinRad = tidalLonRad + Math.PI;
  } else {
    spinRad = (sp.spin0 * DEG2RAD) + (daysJ2000 / sp.rotDays) * Math.PI * 2;
  }

  const out = _sphereImg.data;
  const tData = tex.data, tw = tex.w, th = tex.h, thM1 = th - 1;
  const cloudTex = sp.clouds ? TEX_CACHE[sp.clouds] : null;
  const cData = cloudTex ? cloudTex.data : null;
  const cw = cloudTex ? cloudTex.w : 0, ch = cloudTex ? cloudTex.h : 0, chM1 = ch - 1;
  const cloudDrift = cloudTex ? ((daysJ2000 * 0.014) % 1 + 1) % 1 : 0;

  const half = side * 0.5;
  const invHalf = 1 / half;
  const inv2Pi = 1 / (Math.PI * 2);
  const invPi = 1 / Math.PI;
  const amb = isLight ? 0.24 : 0.065;
  const atmo = sp.atmo || null;
  const isEmissive = !!sp.emissive;

  for (let py = 0; py < side; py++) {
    const ny = 1 - (py + 0.5) * invHalf;
    const ny2 = ny * ny;
    const rowOff = py * side * 4;
    for (let px = 0; px < side; px++) {
      const nx = (px + 0.5) * invHalf - 1;
      const r2 = nx * nx + ny2;
      const o = rowOff + px * 4;
      if (r2 > 1.0) {
        out[o + 3] = 0;
        continue;
      }
      const nz = Math.sqrt(1.0 - r2);
      const wx = m00 * nx + m01 * ny + m02 * nz;
      const wy = m10 * nx + m11 * ny + m12 * nz;
      const wz = m20 * nx + m21 * ny + m22 * nz;

      const bx = wx * bxx + wy * bxy + wz * bxz;
      const by = wx * byx + wy * byy + wz * byz;
      const bz = wx * pnx + wy * pny + wz * pnz;

      const lat = Math.asin(bz < -1 ? -1 : (bz > 1 ? 1 : bz));
      let lon = Math.atan2(by, bx) - spinRad;
      let u = (lon * inv2Pi + 0.5) % 1;
      if (u < 0) u += 1;
      const v = 0.5 - lat * invPi;

      // Bilinear texture lookup (horizontal wrap, vertical clamp)
      const fx = u * tw - 0.5;
      const fy = v * th - 0.5;
      let x0 = Math.floor(fx);
      let y0 = Math.floor(fy);
      const tx = fx - x0;
      const ty = fy - y0;
      x0 = ((x0 % tw) + tw) % tw;
      const x1 = (x0 + 1) % tw;
      if (y0 < 0) y0 = 0; else if (y0 > thM1) y0 = thM1;
      const y1 = y0 < thM1 ? y0 + 1 : thM1;

      const i00 = (y0 * tw + x0) * 4;
      const i10 = (y0 * tw + x1) * 4;
      const i01 = (y1 * tw + x0) * 4;
      const i11 = (y1 * tw + x1) * 4;
      const w00 = (1 - tx) * (1 - ty);
      const w10 = tx * (1 - ty);
      const w01 = (1 - tx) * ty;
      const w11 = tx * ty;

      let r = tData[i00] * w00 + tData[i10] * w10 + tData[i01] * w01 + tData[i11] * w11;
      let g = tData[i00 + 1] * w00 + tData[i10 + 1] * w10 + tData[i01 + 1] * w01 + tData[i11 + 1] * w11;
      let b = tData[i00 + 2] * w00 + tData[i10 + 2] * w10 + tData[i01 + 2] * w01 + tData[i11 + 2] * w11;

      // Composite evolving sunlit Earth clouds (latitude wind shear + two-layer cross-blend)
      if (cData) {
        // cos(2*lat) > 0 near equator (westward trades), < 0 in mid-latitudes (eastward westerlies)
        const latShear = Math.cos(lat * 2.0);
        let uc1 = (u - daysJ2000 * (0.012 - 0.015 * latShear)) % 1;
        if (uc1 < 0) uc1 += 1;
        const cfx1 = uc1 * cw - 0.5;
        const cfy = v * ch - 0.5;
        let cx0 = Math.floor(cfx1);
        let cy0 = Math.floor(cfy);
        const ctx1 = cfx1 - cx0;
        const cty = cfy - cy0;
        cx0 = ((cx0 % cw) + cw) % cw;
        const cx1 = (cx0 + 1) % cw;
        if (cy0 < 0) cy0 = 0; else if (cy0 > chM1) cy0 = chM1;
        const cy1 = cy0 < chM1 ? cy0 + 1 : chM1;
        const cv1 = (
          cData[(cy0 * cw + cx0) * 4] * (1 - ctx1) * (1 - cty) +
          cData[(cy0 * cw + cx1) * 4] * ctx1 * (1 - cty) +
          cData[(cy1 * cw + cx0) * 4] * (1 - ctx1) * cty +
          cData[(cy1 * cw + cx1) * 4] * ctx1 * cty
        ) * (1 / 255);

        // Second counter-sheared layer offset in longitude so storm systems form & dissolve over days
        let uc2 = (u + 0.37 - daysJ2000 * (0.0055 + 0.011 * latShear)) % 1;
        if (uc2 < 0) uc2 += 1;
        const cfx2 = uc2 * cw - 0.5;
        let bx0 = Math.floor(cfx2);
        const ctx2 = cfx2 - bx0;
        bx0 = ((bx0 % cw) + cw) % cw;
        const bx1 = (bx0 + 1) % cw;
        const cv2 = (
          cData[(cy0 * cw + bx0) * 4] * (1 - ctx2) * (1 - cty) +
          cData[(cy0 * cw + bx1) * 4] * ctx2 * (1 - cty) +
          cData[(cy1 * cw + bx0) * 4] * (1 - ctx2) * cty +
          cData[(cy1 * cw + bx1) * 4] * ctx2 * cty
        ) * (1 / 255);

        // Soft blend + overlap boost for natural evolving fronts
        const cv = Math.min(1, cv1 * 0.66 + cv2 * 0.34 + cv1 * cv2 * 0.25);
        const ca = cv > 0.10 ? Math.min(0.88, (cv - 0.10) * 1.08) : 0;
        if (ca > 0) {
          r = r * (1 - ca) + 250 * ca;
          g = g * (1 - ca) + 252 * ca;
          b = b * (1 - ca) + 255 * ca;
        }
      }

      if (isEmissive) {
        const limb = 0.62 + 0.38 * Math.pow(nz, 0.45);
        r *= limb; g *= limb; b *= limb;
      } else {
        const ndl = wx * sunDirX + wy * sunDirY + wz * sunDirZ;
        const diff = ndl > -0.14 ? Math.max(0, (ndl + 0.14) / 1.14) : 0;
        const lit = amb + (1 - amb) * Math.pow(diff, 0.85);
        r *= lit; g *= lit; b *= lit;
        if (atmo && ndl > -0.2) {
          const fres = Math.pow(1 - nz, 3.0) * Math.max(0, ndl + 0.2) * 0.55;
          r = Math.min(255, r + atmo[0] * fres);
          g = Math.min(255, g + atmo[1] * fres);
          b = Math.min(255, b + atmo[2] * fres);
        }
      }

      out[o] = r;
      out[o + 1] = g;
      out[o + 2] = b;
      const edgeA = r2 > 0.94 ? Math.max(0, (1.0 - r2) / 0.06) : 1.0;
      out[o + 3] = (edgeA * fade * 255) | 0;
    }
  }

  _sphereCtx.putImageData(_sphereImg, 0, 0);
  ctx.drawImage(_sphereCvs, sx - pr, sy - pr, pr * 2, pr * 2);
  return true;
}

function render(now) {
  const dt = Math.min((now - lastFrame) / 1000, 0.1);
  lastFrame = now;

  if (state.playing && state.daysPerSec !== 0) {
    state.simTimeMs += state.daysPerSec * 86400000 * dt;
  }

  const dims = syncCanvasSize();
  if (!dims) {
    requestAnimationFrame(render);
    return;
  }
  const { w, h } = dims;
  const theme = currentTheme();
  if (state.followTarget) {
    if (state.targetZoom !== null) {
      const dz = state.targetZoom - state.zoom;
      if (Math.abs(dz) < Math.max(0.05, state.targetZoom * 0.015)) {
        state.zoom = state.targetZoom;
        state.targetZoom = null;
      } else {
        state.zoom += dz * 0.16;
      }
    }
    const fMaxR = Math.min(w, h * 0.66) * 0.42 * state.zoom;
    const fPList = state.view === "inner" ? PLANETS.slice(0, 4) : PLANETS;
    const fIsGeo = state.frame === "geo";
    const fStartR = fMaxR * (state.view === "inner" ? 0.25 : 0.16);
    const fStepR = (fMaxR - fStartR) / (fPList.length - 1);
    const fMaxAU = state.view === "inner"
      ? (fIsGeo ? 2.65 : 1.68)
      : (state.showMinors ? (fIsGeo ? 42.0 : 41.0) : (fIsGeo ? 31.8 : 30.8));
    const fPxPerAU = fMaxR / fMaxAU;
    const fGeoScale = (fIsGeo && state.orbitMode !== "true" && state.view === "inner") ? 0.62 : (fIsGeo && state.orbitMode !== "true" ? 0.76 : 1.0);
    const fAnchors = fPList.map((p, i) => ({ lnA: Math.log(p.a), px: (fStartR + i * fStepR) * fGeoScale }));
    const fMapR = rAU => {
      if (state.orbitMode === "true") return rAU * fPxPerAU;
      const lnR = Math.log(Math.max(rAU, 1e-6));
      const last = fAnchors.length - 1;
      if (lnR <= fAnchors[0].lnA) {
        const s = (fAnchors[1].px - fAnchors[0].px) / (fAnchors[1].lnA - fAnchors[0].lnA);
        return Math.max(2, fAnchors[0].px + (lnR - fAnchors[0].lnA) * s);
      }
      if (lnR >= fAnchors[last].lnA) {
        const s = (fAnchors[last].px - fAnchors[last - 1].px) / (fAnchors[last].lnA - fAnchors[last - 1].lnA);
        return fAnchors[last].px + (lnR - fAnchors[last].lnA) * s * (fPList.length > 4 ? 0.45 : 1.0);
      }
      for (let i = 0; i < last; i++) {
        if (lnR <= fAnchors[i + 1].lnA) {
          const t = (lnR - fAnchors[i].lnA) / (fAnchors[i + 1].lnA - fAnchors[i].lnA);
          return fAnchors[i].px + t * (fAnchors[i + 1].px - fAnchors[i].px);
        }
      }
      return fAnchors[last].px;
    };
    const fVec = b => {
      const st = bodyPos(b, state.simTimeMs);
      const r = state.orbitMode === "circular" ? fMapR(st.a) : fMapR(st.r);
      const u = bodyUnit3D(st.lonRad, b.id);
      return { ...st, x3: u.ux * r, y3: u.uy * r, z3: u.uz * r };
    };
    const fEarth = fIsGeo ? fVec(PLANETS[2]) : null;
    const fSunOffX = fIsGeo ? -fEarth.x3 : 0;
    const fSunOffY = fIsGeo ? -fEarth.y3 : 0;
    const fSunOffZ = fIsGeo ? -fEarth.z3 : 0;
    let tx = 0, ty = 0, foundT = false;
    const ft = state.followTarget;
    if (ft.kind === "sun") {
      const prj = project3D(fSunOffX, fSunOffY, fSunOffZ);
      tx = prj.sx; ty = prj.sy; foundT = true;
    } else if (ft.kind === "body") {
      const b = [...fPList, ...(state.showMinors ? MINOR_BODIES : []), ...(state.showComets && typeof COMETS !== "undefined" ? COMETS : [])].find(x => x.id === ft.id);
      if (b) {
        const v = fVec(b);
        const prj = project3D(fSunOffX + v.x3, fSunOffY + v.y3, fSunOffZ + v.z3);
        tx = prj.sx; ty = prj.sy; foundT = true;
      }
    } else if (ft.kind === "moon") {
      const ev = fVec(PLANETS[2]);
      const m = moonPhase(state.simTimeMs);
      let mx3, my3, mz3;
      if (state.orbitMode === "true") {
        const em = earthMoonOffsetAU(ev.lonRad, m.angleRad, state.simTimeMs);
        mx3 = fSunOffX + ev.x3 + em.xAU * fPxPerAU;
        my3 = fSunOffY + ev.y3 + em.yAU * fPxPerAU;
        mz3 = fSunOffZ + ev.z3 + em.zAU * fPxPerAU;
      } else {
        const fZoomScale = Math.min(1.35, Math.max(0.85, Math.pow(state.zoom, 0.28)));
        const ePr = PLANETS[2].radiusPx[state.view] * 0.82 * fZoomScale;
        const mOrb = ePr + (state.view === "inner" ? 10 : 5.5);
        const mRad = ev.lonRad + Math.PI + m.angleRad;
        mx3 = fSunOffX + ev.x3 + Math.cos(mRad) * mOrb;
        my3 = fSunOffY + ev.y3 + Math.sin(mRad) * mOrb;
        mz3 = fSunOffZ + ev.z3;
      }
      const prj = project3D(mx3, my3, mz3);
      tx = prj.sx; ty = prj.sy; foundT = true;
    } else if (ft.kind === "submoon" && state.orbitMode === "true") {
      const sm = PLANET_MOONS.find(x => x.id === ft.id);
      const pb = sm ? [...fPList, ...(state.showMinors && state.view === "full" ? MINOR_BODIES : [])].find(x => x.id === sm.parent) : null;
      if (sm && pb) {
        const pv = fVec(pb);
        const off = subMoonOffsetAU(sm, state.simTimeMs);
        const prj = project3D(fSunOffX + pv.x3 + off.xAU * fPxPerAU, fSunOffY + pv.y3 + off.yAU * fPxPerAU, fSunOffZ + pv.z3 + off.zAU * fPxPerAU);
        tx = prj.sx; ty = prj.sy; foundT = true;
      }
    } else if (ft.kind === "swarm" && typeof SWARM_COUNT !== "undefined" && ft.id >= 0 && ft.id < SWARM_COUNT) {
      const daysSinceJ2000 = toJD(state.simTimeMs) - 2451545.0;
      const pos = solveSwarmPosAU(ft.id, daysSinceJ2000);
      const rAU = Math.hypot(pos.xAU, pos.yAU, pos.zAU);
      const rPx = fMapR(rAU);
      const scale = rAU > 1e-6 ? (rPx / rAU) : 0;
      const prj = project3D(fSunOffX + pos.xAU * scale, fSunOffY + pos.yAU * scale, fSunOffZ + pos.zAU * scale);
      tx = prj.sx; ty = prj.sy; foundT = true;
    }
    if (foundT) {
      const goalX = -tx, goalY = -ty;
      if (state.followGlide > 0) {
        state.panX += (goalX - state.panX) * 0.24;
        state.panY += (goalY - state.panY) * 0.24;
        state.followGlide--;
      } else {
        state.panX = goalX;
        state.panY = goalY;
      }
    } else {
      state.followTarget = null;
      state.targetZoom = null;
    }
  } else if (state.panX !== 0 || state.panY !== 0) {
    state.panX *= 0.76;
    state.panY *= 0.76;
    if (Math.abs(state.panX) < 0.25) state.panX = 0;
    if (Math.abs(state.panY) < 0.25) state.panY = 0;
  }

  const cx = w * 0.5 + state.panX;
  const cy = h * 0.46 + state.panY;
  const maxR = Math.min(w, h * 0.66) * 0.42 * state.zoom;
  const compR = maxR + 15;

  // Theme sky backdrop
  const skyGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, Math.max(w, h) * 0.85);
  skyGrad.addColorStop(0, theme.skyGrad[0]);
  skyGrad.addColorStop(0.45, theme.skyGrad[1]);
  skyGrad.addColorStop(1, theme.skyGrad[2]);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, h);

  // Viewport-locked infinite 3D celestial sphere (Stereographic | Azimuthal Equidistant | Orthographic)
  const skyCx = w * 0.5;
  const skyCy = h * 0.46;
  const skyYaw = state.yawDeg * DEG2RAD;
  const skyTilt = state.tiltDeg * DEG2RAD;
  const skyCosY = Math.cos(skyYaw), skySinY = Math.sin(skyYaw);
  const skyCosT = Math.cos(skyTilt), skySinT = Math.sin(skyTilt);
  const skyCornerR = Math.hypot(w * 0.5, h * 0.54);
  const skyHemiR = Math.min(w, h) * 0.46;
  const skyEquidHemiR = Math.max(skyHemiR, skyCornerR * 0.56); // guarantees 2R (antipode) stays past all 4 corners
  const skyOrthoR = skyCornerR * 1.04;
  const skyProjMode = state.skyProj;
  const skyJumpLim = Math.max(w, h) * 0.72;

  function projectSkyUnit(ux, uy, uz) {
    const rx = ux * skyCosY + uy * skySinY;
    const ry = -ux * skySinY + uy * skyCosY;
    const py = ry * skyCosT + uz * skySinT;
    const rz = -ry * skySinT + uz * skyCosT;
    if (skyProjMode === "stereo") {
      if (rz > 0.95) return { x: skyCx, y: skyCy, depth: rz, depthFade: 0, visible: false };
      const k = skyHemiR / (1 - rz);
      const fade = rz <= 0 ? 1.0 : Math.max(0.45, 1.0 - rz * 0.55);
      return { x: skyCx + rx * k, y: skyCy - py * k, depth: rz, depthFade: fade, visible: true };
    }
    if (skyProjMode === "equid") {
      const theta = Math.acos(Math.max(-1, Math.min(1, -rz)));
      if (theta > 3.04) return { x: skyCx, y: skyCy, depth: rz, depthFade: 0, visible: false };
      const horiz = Math.hypot(rx, py);
      const r = (theta / (Math.PI * 0.5)) * skyEquidHemiR;
      const sx = horiz > 1e-6 ? (rx / horiz) * r : 0;
      const sy = horiz > 1e-6 ? -(py / horiz) * r : 0;
      const fade = rz <= 0 ? 1.0 : Math.max(0.45, 1.0 - rz * 0.55);
      return { x: skyCx + sx, y: skyCy + sy, depth: rz, depthFade: fade, visible: true };
    }
    const sx = rx * skyOrthoR;
    const sy = -py * skyOrthoR;
    const depth = rz * skyOrthoR;
    if (!state.fullGlobe) {
      if (rz > 0) return { x: skyCx + sx, y: skyCy + sy, depth, depthFade: 0, visible: false };
      const limb = Math.min(1.0, -rz / 0.14);
      return { x: skyCx + sx, y: skyCy + sy, depth, depthFade: 0.25 + 0.75 * limb, visible: true };
    }
    const depthFade = rz >= 0 ? 1.0 : Math.max(0.24, 1 + rz * 0.76);
    return { x: skyCx + sx, y: skyCy + sy, depth, depthFade, visible: true };
  }

  function skyPoint(lonRad, latDeg) {
    const lat = latDeg * DEG2RAD;
    const cosL = Math.cos(lat);
    return projectSkyUnit(cosL * Math.cos(lonRad), cosL * Math.sin(lonRad), Math.sin(lat));
  }

  // Real J2000 catalog stars (tappable, softly dimmed)
  renderedStars = [];
  // Real 5-layer Milky Way galactic contour (evenodd fill preserves Great Rift dust lanes)
  if (state.showMilkyWay && typeof MILKY_WAY !== "undefined") {
    const mwBaseFill = theme.isLight
      ? (theme.style === "atlas" ? "rgba(110, 90, 62, 0.055)" : "rgba(70, 82, 102, 0.045)")
      : (theme.style === "brass" ? "rgba(218, 204, 178, 0.042)" : "rgba(175, 204, 244, 0.046)");
    const mwAlpha = Math.min(1, (state.skyBright / 100));

    // North & South Galactic Poles (J2000 ecliptic: lon=180.02°, lat=+29.81° and antipode)
    // Guaranteed 90° outside all 5 Milky Way layers; used to guarantee zero antipode parity inversion
    const ngpLon = 180.023 * DEG2RAD, ngpLat = 29.811 * DEG2RAD;
    const ngpU = [Math.cos(ngpLat) * Math.cos(ngpLon), Math.cos(ngpLat) * Math.sin(ngpLon), Math.sin(ngpLat)];
    const sgpU = [-ngpU[0], -ngpU[1], -ngpU[2]];
    function pointInPolysParity(px, py, polys) {
      let inside = false;
      for (let p = 0; p < polys.length; p++) {
        const poly = polys[p];
        const len = poly.length;
        for (let i = 0, j = len - 1; i < len; j = i++) {
          const xi = poly[i].x, yi = poly[i].y, xj = poly[j].x, yj = poly[j].y;
          if (((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / (yj - yi) + xi)) {
            inside = !inside;
          }
        }
      }
      return inside;
    }

    function drawOrthoMilkyWayHemisphere(signBack, alphaMul) {
      ctx.fillStyle = mwBaseFill;
      ctx.globalAlpha = mwAlpha * alphaMul;
      // Pick whichever Galactic Pole lies inside this hemisphere (signBack ? rz <= 0 : rz >= 0)
      const pN = projectSkyUnit(ngpU[0], ngpU[1], ngpU[2]);
      const pS = projectSkyUnit(sgpU[0], sgpU[1], sgpU[2]);
      const rzN = (-(-ngpU[0] * skySinY + ngpU[1] * skyCosY) * skySinT + ngpU[2] * skyCosT);
      const refPole = (signBack ? (rzN <= 0) : (rzN >= 0)) ? pN : pS;

      for (let li = 0; li < MILKY_WAY.length; li++) {
        const rings = MILKY_WAY[li];
        const polys = [];
        for (let ri = 0; ri < rings.length; ri++) {
          const flat = rings[ri];
          const raw = [];
          for (let pi = 0; pi < flat.length; pi += 2) {
            const lat = flat[pi + 1] * DEG2RAD, cosL = Math.cos(lat);
            const ux = cosL * Math.cos(flat[pi]), uy = cosL * Math.sin(flat[pi]), uz = Math.sin(lat);
            const rx = ux * skyCosY + uy * skySinY;
            const ry = -ux * skySinY + uy * skyCosY;
            const py = ry * skyCosT + uz * skySinT;
            const rz = -ry * skySinT + uz * skyCosT;
            raw.push({ x: skyCx + rx * skyOrthoR, y: skyCy - py * skyOrthoR, d: signBack ? rz : -rz });
          }
          const out = [];
          const n = raw.length;
          function pushLimbArc(p1, p2) {
            const a1 = Math.atan2(p1.y - skyCy, p1.x - skyCx);
            const a2 = Math.atan2(p2.y - skyCy, p2.x - skyCx);
            let da = a2 - a1;
            if (da > Math.PI) da -= Math.PI * 2;
            else if (da < -Math.PI) da += Math.PI * 2;
            const steps = Math.max(2, Math.ceil(Math.abs(da) / 0.14));
            for (let s = 1; s < steps; s++) {
              const ang = a1 + (da * s) / steps;
              out.push({ x: skyCx + Math.cos(ang) * skyOrthoR, y: skyCy + Math.sin(ang) * skyOrthoR });
            }
          }
          let pendingExit = null, firstExit = null, firstEnter = null;
          for (let i = 0; i < n; i++) {
            const a = raw[i], b = raw[(i + 1) % n];
            const inA = a.d <= 0, inB = b.d <= 0;
            if (inA && inB) {
              out.push(b);
            } else if (inA && !inB) {
              const f = a.d / (a.d - b.d);
              const pe = { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
              out.push(pe); pendingExit = pe;
              if (!firstExit && !firstEnter) firstExit = pe;
            } else if (!inA && inB) {
              const f = a.d / (a.d - b.d);
              const pen = { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
              if (pendingExit) { pushLimbArc(pendingExit, pen); pendingExit = null; }
              else if (!firstEnter) { firstEnter = pen; }
              out.push(pen); out.push(b);
            }
          }
          if (pendingExit && firstEnter) pushLimbArc(pendingExit, firstEnter);
          if (out.length >= 3) polys.push(out);
        }
        ctx.beginPath();
        for (let p = 0; p < polys.length; p++) {
          const out = polys[p];
          ctx.moveTo(out[0].x, out[0].y);
          for (let oi = 1; oi < out.length; oi++) ctx.lineTo(out[oi].x, out[oi].y);
          ctx.closePath();
        }
        if (pointInPolysParity(refPole.x, refPole.y, polys)) {
          ctx.arc(skyCx, skyCy, skyOrthoR, 0, Math.PI * 2);
        }
        ctx.fill("evenodd");
      }
    }

    if (skyProjMode === "ortho") {
      drawOrthoMilkyWayHemisphere(true, 1.0);
      if (state.fullGlobe) drawOrthoMilkyWayHemisphere(false, 0.72);
    } else {
      const maxRz = skyProjMode === "stereo" ? 0.93 : 0.985;
      const clipR = skyProjMode === "stereo"
        ? (skyHemiR * Math.sqrt(1 - maxRz * maxRz) / (1 - maxRz))
        : ((Math.acos(-maxRz) / (Math.PI * 0.5)) * skyEquidHemiR);
      const rzN = -(-ngpU[0] * skySinY + ngpU[1] * skyCosY) * skySinT + ngpU[2] * skyCosT;
      const refPole = rzN <= 0 ? projectSkyUnit(ngpU[0], ngpU[1], ngpU[2]) : projectSkyUnit(sgpU[0], sgpU[1], sgpU[2]);
      ctx.fillStyle = mwBaseFill;
      ctx.globalAlpha = mwAlpha;
      for (let li = 0; li < MILKY_WAY.length; li++) {
        const rings = MILKY_WAY[li];
        const polys = [];
        for (let ri = 0; ri < rings.length; ri++) {
          const flat = rings[ri];
          const raw = [];
          for (let pi = 0; pi < flat.length; pi += 2) {
            const lat = flat[pi + 1] * DEG2RAD, cosL = Math.cos(lat);
            const ux = cosL * Math.cos(flat[pi]), uy = cosL * Math.sin(flat[pi]), uz = Math.sin(lat);
            const rx = ux * skyCosY + uy * skySinY;
            const ry = -ux * skySinY + uy * skyCosY;
            const py = ry * skyCosT + uz * skySinT;
            const rz = -ry * skySinT + uz * skyCosT;
            const clampedRz = Math.min(maxRz, rz);
            let px, py2;
            if (skyProjMode === "stereo") {
              const k = skyHemiR / (1 - clampedRz);
              px = skyCx + rx * k; py2 = skyCy - py * k;
            } else {
              const th = Math.acos(Math.max(-1, Math.min(1, -clampedRz)));
              const h2 = Math.hypot(rx, py);
              const r = (th / (Math.PI * 0.5)) * skyEquidHemiR;
              px = skyCx + (h2 > 1e-6 ? (rx / h2) * r : 0);
              py2 = skyCy - (h2 > 1e-6 ? (py / h2) * r : 0);
            }
            raw.push({ x: px, y: py2, d: rz - maxRz });
          }
          const out = [];
          const n = raw.length;
          function pushOuterArc(p1, p2) {
            const a1 = Math.atan2(p1.y - skyCy, p1.x - skyCx);
            const a2 = Math.atan2(p2.y - skyCy, p2.x - skyCx);
            let da = a2 - a1;
            if (da > Math.PI) da -= Math.PI * 2;
            else if (da < -Math.PI) da += Math.PI * 2;
            const steps = Math.max(2, Math.ceil(Math.abs(da) / 0.14));
            for (let s = 1; s < steps; s++) {
              const ang = a1 + (da * s) / steps;
              out.push({ x: skyCx + Math.cos(ang) * clipR, y: skyCy + Math.sin(ang) * clipR });
            }
          }
          let pendingExit = null, firstExit = null, firstEnter = null;
          for (let i = 0; i < n; i++) {
            const a = raw[i], b = raw[(i + 1) % n];
            const inA = a.d <= 0, inB = b.d <= 0;
            if (inA && inB) {
              out.push(b);
            } else if (inA && !inB) {
              const f = a.d / (a.d - b.d);
              const pe = { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
              out.push(pe); pendingExit = pe;
              if (!firstExit && !firstEnter) firstExit = pe;
            } else if (!inA && inB) {
              const f = a.d / (a.d - b.d);
              const pen = { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
              if (pendingExit) { pushOuterArc(pendingExit, pen); pendingExit = null; }
              else if (!firstEnter) { firstEnter = pen; }
              out.push(pen); out.push(b);
            }
          }
          if (pendingExit && firstEnter) pushOuterArc(pendingExit, firstEnter);
          if (out.length >= 3) polys.push(out);
        }
        ctx.beginPath();
        for (let p = 0; p < polys.length; p++) {
          const out = polys[p];
          ctx.moveTo(out[0].x, out[0].y);
          for (let oi = 1; oi < out.length; oi++) ctx.lineTo(out[oi].x, out[oi].y);
          ctx.closePath();
        }
        // If antipode crossed into the Milky Way belt and flipped parity, flip back cleanly!
        if (pointInPolysParity(refPole.x, refPole.y, polys)) {
          ctx.rect(-80, -80, w + 160, h + 160);
        }
        ctx.fill("evenodd");
      }
    }
  }

  // Deep Hipparcos mag <= 6.0 field stars (fast typed-array loop; zero-GC hit cache)
  if (state.starMode === "full" && typeof DEEP_STARS !== "undefined") {
    const isLight = theme.isLight;
    const lightInk = "#2A241E";
    const magCut = state.starMagLimit;
    const selDeepIdx = state.selectedKind === "deepstar" ? state.selectedId : -1;
    let selDeepX = NaN, selDeepY = NaN;
    let lastCol = "";
    const invHalfPi = 2 / Math.PI;
    for (let i = 0, j = 0, k = 0; i < DEEP_STARS_COUNT; i++, j += 4, k += 3) {
      const mag = DEEP_STARS[j + 2];
      if (mag > magCut && i !== selDeepIdx) {
        deepStarScreenXY[i << 1] = NaN;
        continue;
      }
      const ux = DEEP_STARS_VEC[k], uy = DEEP_STARS_VEC[k + 1], uz = DEEP_STARS_VEC[k + 2];
      const rx = ux * skyCosY + uy * skySinY;
      const ry = -ux * skySinY + uy * skyCosY;
      const py = ry * skyCosT + uz * skySinT;
      const rz = -ry * skySinT + uz * skyCosT;
      let sx, sy, depthFade;
      if (skyProjMode === "stereo") {
        if (rz > 0.95) { deepStarScreenXY[i << 1] = NaN; continue; }
        const sc = skyHemiR / (1 - rz);
        sx = skyCx + rx * sc;
        sy = skyCy - py * sc;
        depthFade = rz <= 0 ? 1.0 : Math.max(0.45, 1.0 - rz * 0.55);
      } else if (skyProjMode === "equid") {
        const theta = Math.acos(Math.max(-1, Math.min(1, -rz)));
        if (theta > 3.04) { deepStarScreenXY[i << 1] = NaN; continue; }
        const horiz = Math.hypot(rx, py);
        const r = theta * invHalfPi * skyEquidHemiR;
        sx = skyCx + (horiz > 1e-6 ? (rx / horiz) * r : 0);
        sy = skyCy - (horiz > 1e-6 ? (py / horiz) * r : 0);
        depthFade = rz <= 0 ? 1.0 : Math.max(0.45, 1.0 - rz * 0.55);
      } else {
        if (!state.fullGlobe && rz > 0) { deepStarScreenXY[i << 1] = NaN; continue; }
        sx = skyCx + rx * skyOrthoR;
        sy = skyCy - py * skyOrthoR;
        if (!state.fullGlobe) {
          const limb = Math.min(1.0, -rz / 0.14);
          depthFade = 0.25 + 0.75 * limb;
        } else {
          depthFade = rz >= 0 ? 1.0 : Math.max(0.20, 1 + rz * 0.80);
        }
      }
      if (sx < -4 || sx > w + 4 || sy < -4 || sy > h + 4) {
        deepStarScreenXY[i << 1] = NaN;
        continue;
      }
      deepStarScreenXY[i << 1] = sx;
      deepStarScreenXY[(i << 1) + 1] = sy;
      if (i === selDeepIdx) { selDeepX = sx; selDeepY = sy; }
      const col = isLight ? lightInk : DEEP_STAR_PALETTE[DEEP_STARS[j + 3]];
      if (col !== lastCol) { ctx.fillStyle = col; lastCol = col; }
      const baseA = isLight
        ? Math.max(0.14, Math.min(0.56, 0.68 - mag * 0.09))
        : Math.max(0.20, Math.min(0.84, 0.96 - mag * 0.125));
      ctx.globalAlpha = (i === selDeepIdx ? 1.0 : Math.min(1.0, baseA * depthFade * (state.skyBright / 100)));
      const sz = i === selDeepIdx ? 2.6 : (mag < 3.0 ? 2.2 : mag < 4.2 ? 1.7 : mag < 5.2 ? 1.35 : 1.1);
      ctx.fillRect(sx - sz * 0.5, sy - sz * 0.5, sz, sz);
    }
    // Highlight & label ONLY the currently selected field star (never flood sky with faint labels)
    if (!isNaN(selDeepX)) {
      const ds = parseDeepStarMeta(selDeepIdx);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = theme.accent;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(selDeepX, selDeepY, 8, 0, Math.PI * 2);
      ctx.stroke();
      if (ds) {
        ctx.globalAlpha = 0.95;
        ctx.font = theme.style === "atlas"
          ? 'italic 10px "Baskerville", Georgia, serif'
          : theme.style === "flight"
            ? '500 9px "SF Mono", "Menlo", monospace'
            : "500 9.5px -apple-system, sans-serif";
        ctx.fillStyle = theme.accent;
        ctx.fillText(ds.title, selDeepX + 11, selDeepY + 3);
      }
    }
    ctx.globalAlpha = 1;
  } else if (deepStarScreenXY.length) {
    deepStarScreenXY.fill(NaN);
  }

  if (state.starMode !== "off") for (const s of ECLIPTIC_STARS) {
    if (state.starMode === "bright" && state.starMagLimit < 2.49 && s.mag > state.starMagLimit && !(state.selectedKind === "star" && state.selectedId === s.id)) continue;
    const sp = skyPoint(s.lonRad, s.latDeg);
    if (!sp.visible) continue;
    const sx = sp.x, sy = sp.y;
    if (sx < -20 || sx > w + 20 || sy < -20 || sy > h + 20) continue;

    const isSelected = state.selectedKind === "star" && state.selectedId === s.id;
    const twinkle = theme.isLight ? 1.0 : (0.86 + 0.14 * Math.sin(now * 0.0011 + s.tw));
    const sr = Math.max(0.55, 1.75 - s.mag * 0.30);
    const alpha = Math.min(1.0, (isSelected ? 1.0 : Math.max(0.14, Math.min(0.72, (0.48 - s.mag * 0.08) * (state.skyBright / 100)))) * twinkle * (isSelected ? 1.0 : sp.depthFade));
    const starCol = theme.isLight ? "#2A241E" : s.color;

    if (isSelected) {
      ctx.strokeStyle = theme.accent;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(sx, sy, sr + 7, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (!theme.isLight && s.mag < 0.8) {
      const sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, sr * 3.0);
      sg.addColorStop(0, starCol);
      sg.addColorStop(1, "rgba(0,0,0,0)");
      ctx.globalAlpha = alpha * 0.28;
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(sx, sy, sr * 3.0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = alpha;
    ctx.fillStyle = starCol;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();

    if ((state.showStarLabels && state.labelMode !== "off" && s.mag <= (state.zoom >= 1.8 ? 1.8 : 1.0)) || isSelected) {
      ctx.globalAlpha = isSelected ? 0.95 : 0.42;
      const atlasCjkFace = state.lang === "zh"
        ? '"Songti TC", "Songti SC", "STSong", "Noto Serif CJK TC", "PMingLiU", "SimSun", serif'
        : state.lang === "ja"
          ? '"Hiragino Mincho ProN", "YuMincho", "Noto Serif CJK JP", serif'
          : state.lang === "ko"
            ? '"AppleMyungjo", "Batang", "Noto Serif CJK KR", serif'
            : '"Baskerville", Georgia, serif';
      const atlasStarFont = state.lang === "el"
        ? 'italic 10px "Palatino", "Palatino Linotype", "Times New Roman", serif'
        : isNoItalicLang()
          ? ('10px ' + atlasCjkFace)
          : 'italic 10px "Baskerville", Georgia, serif';
      ctx.font = (theme.style === "atlas" ? atlasStarFont : theme.style === "flight" ? (state.lang === "el" ? '500 9px "Menlo", "DejaVu Sans Mono", monospace' : '500 9px "SF Mono", "Menlo", monospace') : (state.lang === "el" ? '500 9.5px "Helvetica Neue", "Lucida Grande", "Arial", sans-serif' : "500 9.5px -apple-system, sans-serif"));
      ctx.fillStyle = isSelected ? theme.accent : starCol;
      const starLbl = (state.labelMode === "symbols" && s.bayer) ? s.bayer : tStar(s.name, s.bayer);
      ctx.fillText(starLbl, sx + sr + 5, sy + 3);
    }

    renderedStars.push({ ...s, x: sx, y: sy });
  }
  ctx.globalAlpha = 1;

  function eclPt(rad, r) {
    const p = project3D(Math.cos(rad) * r, Math.sin(rad) * r, 0);
    return { x: cx + p.sx, y: cy + p.sy };
  }
  function strokeEclRing(r) {
    ctx.beginPath();
    const steps = 96;
    for (let k = 0; k <= steps; k++) {
      const pt = eclPt((k / steps) * Math.PI * 2, r);
      if (k === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    }
    ctx.stroke();
  }

  // Faint ecliptic axes & outer compass dial
  if (state.ringMode === "planetary") {
  ctx.strokeStyle = theme.compass;
  ctx.globalAlpha = theme.style === "flight" ? 0.09 : 0.06;
  ctx.lineWidth = 1;
  ctx.beginPath();
  const axW = eclPt(Math.PI, compR), axE = eclPt(0, compR);
  const axS = eclPt(-Math.PI / 2, compR), axN = eclPt(Math.PI / 2, compR);
  ctx.moveTo(axW.x, axW.y); ctx.lineTo(axE.x, axE.y);
  ctx.moveTo(axS.x, axS.y); ctx.lineTo(axN.x, axN.y);
  ctx.stroke();

  ctx.globalAlpha = 0.24;
  strokeEclRing(compR);

  if (theme.doubleRing) {
    ctx.globalAlpha = 0.14;
    ctx.lineWidth = 0.8;
    strokeEclRing(compR + 4);
  }

  for (let deg = 0; deg < 360; deg += 15) {
    const rad = deg * DEG2RAD;
    const isCard = deg % 90 === 0;
    const isMajor = deg % 30 === 0;
    const tickLen = isCard ? 7 : isMajor ? 4 : 2;
    ctx.globalAlpha = isCard ? 0.44 : isMajor ? 0.22 : 0.11;
    ctx.lineWidth = isCard ? 1.2 : 0.85;
    const p0 = eclPt(rad, compR - tickLen), p1 = eclPt(rad, compR);
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  }

  // Celestial Ecliptic Ring (0° ecliptic equator on the infinite sky sphere)
  if (state.ringMode === "sky") {
    ctx.strokeStyle = theme.compass;
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    const SKY_N = 96;
    let prevSky = null;
    for (let s = 0; s <= SKY_N; s++) {
      const pt = skyPoint((s / SKY_N) * Math.PI * 2, 0);
      if (pt.visible && prevSky && prevSky.visible && Math.hypot(pt.x - prevSky.x, pt.y - prevSky.y) < skyJumpLim) {
        ctx.moveTo(prevSky.x, prevSky.y);
        ctx.lineTo(pt.x, pt.y);
      }
      prevSky = pt;
    }
    ctx.stroke();
    for (let deg = 0; deg < 360; deg += 15) {
      const rad = deg * DEG2RAD;
      const isCard = deg % 90 === 0;
      const isMajor = deg % 30 === 0;
      const span = isCard ? 2.4 : isMajor ? 1.5 : 0.8;
      const p0 = skyPoint(rad, -span), p1 = skyPoint(rad, span);
      if (!p0.visible || !p1.visible || Math.hypot(p1.x - p0.x, p1.y - p0.y) > 40) continue;
      ctx.globalAlpha = isCard ? 0.45 : isMajor ? 0.25 : 0.13;
      ctx.lineWidth = isCard ? 1.2 : 0.85;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // Non-emoji Unicode astronomical zodiac glyphs along real IAU boundaries (tappable)
  renderedZodiac = [];
  const edgeDist = Math.abs(state.tiltDeg - 90);
  const zodiacFade = state.ringMode === "sky" ? 1.0 : (edgeDist >= 18 ? 1.0 : Math.max(0, edgeDist / 18));
  if (state.showZodiac && zodiacFade > 0.02) {
    ctx.font = '13px "Apple Symbols", "STIXGeneral", "Times New Roman", serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let zi = 0; zi < ZODIAC_RING.length; zi++) {
      const z = ZODIAC_RING[zi];
      const nextZ = ZODIAC_RING[(zi + 1) % ZODIAC_RING.length];
      const isSelZ = state.selectedKind === "zodiac" && state.selectedId === z.abbr;

      if (isSelZ && state.ringMode !== "sky") {
        const spanDeg = normDeg(nextZ.start - z.start);
        const arcSteps = 24;
        ctx.fillStyle = theme.accent;
        ctx.globalAlpha = (theme.isLight ? 0.08 : 0.07) * zodiacFade;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        for (let k = 0; k <= arcSteps; k++) {
          const pt = eclPt((z.start + (k / arcSteps) * spanDeg) * DEG2RAD, compR);
          ctx.lineTo(pt.x, pt.y);
        }
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = theme.accent;
        ctx.globalAlpha = 0.32 * zodiacFade;
        ctx.lineWidth = 1;
        const rA = eclPt(z.start * DEG2RAD, compR), rB = eclPt(nextZ.start * DEG2RAD, compR);
        ctx.beginPath();
        ctx.moveTo(cx, cy); ctx.lineTo(rA.x, rA.y);
        ctx.moveTo(cx, cy); ctx.lineTo(rB.x, rB.y);
        ctx.stroke();

        ctx.globalAlpha = 0.88 * zodiacFade;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        for (let k = 0; k <= arcSteps; k++) {
          const pt = eclPt((z.start + (k / arcSteps) * spanDeg) * DEG2RAD, compR);
          if (k === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        }
        ctx.stroke();
      }

      if (state.ringMode !== "sky") {
        const bRad = z.start * DEG2RAD;
        ctx.strokeStyle = isSelZ ? theme.accent : theme.compass;
        ctx.globalAlpha = (isSelZ ? 0.85 : 0.24) * zodiacFade;
        ctx.lineWidth = 1;
        const bp0 = eclPt(bRad, compR), bp1 = eclPt(bRad, compR + 7);
        ctx.beginPath();
        ctx.moveTo(bp0.x, bp0.y);
        ctx.lineTo(bp1.x, bp1.y);
        ctx.stroke();
      }

      const mRad = z.mid * DEG2RAD;
      let zx, zy, zVis = true;
      if (state.ringMode === "sky") {
        const zpSky = skyPoint(mRad, 3.6);
        zx = zpSky.x; zy = zpSky.y;
        zVis = zpSky.visible && zx > 12 && zx < w - 12 && zy > 24 && zy < h - 40;
      } else {
        const labelR = compR + (theme.doubleRing ? 18 : 16);
        const zp = eclPt(mRad, labelR);
        zx = zp.x; zy = zp.y;
      }
      if (!zVis) continue;

      if (isSelZ) {
        ctx.strokeStyle = theme.accent;
        ctx.globalAlpha = 0.78 * zodiacFade;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(zx, zy, 11, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = isSelZ ? theme.accent : theme.zodiac;
      ctx.globalAlpha = (isSelZ ? 1.0 : 0.65) * zodiacFade;
      ctx.fillText(z.glyph, zx, zy);
      renderedZodiac.push({ ...z, x: zx, y: zy });
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = "start";
    ctx.textBaseline = "alphabetic";
  }
  // IAU Constellation stick-figures: Off | Zodiac (12) | All Sky (88)
  if (state.constellationMode === "all" && typeof ALL_CONSTELLATIONS !== "undefined") {
    const atlasCjkFace = state.lang === "zh"
      ? '"Songti TC", "Songti SC", "STSong", "Noto Serif CJK TC", "PMingLiU", "SimSun", serif'
      : state.lang === "ja"
        ? '"Hiragino Mincho ProN", "YuMincho", "Noto Serif CJK JP", serif'
        : state.lang === "ko"
          ? '"AppleMyungjo", "Batang", "Noto Serif CJK KR", serif'
          : '"Baskerville", Georgia, serif';
    const constFont = theme.style === "atlas"
      ? (isNoItalicLang() ? ('9.5px ' + atlasCjkFace) : 'italic 9.5px "Baskerville", Georgia, serif')
      : theme.style === "flight"
        ? '500 8.5px "SF Mono", "Menlo", monospace'
        : '500 9px -apple-system, sans-serif';
    for (const c of ALL_CONSTELLATIONS) {
      const isSelZ = (c.z && state.selectedKind === "zodiac" && state.selectedId === c.id.toUpperCase())
        || (state.selectedKind === "constellation" && state.selectedId === c.id);
      ctx.strokeStyle = isSelZ ? theme.accent : theme.zodiac;
      ctx.lineWidth = isSelZ ? 1.15 : (c.z ? 0.8 : 0.65);
      for (const poly of c.lines) {
        const pts = poly.map(p => skyPoint(p[0], p[1]));
        let avgFade = 0;
        let onScreen = false;
        for (const pt of pts) {
          avgFade += pt.depthFade;
          if (pt.x >= -40 && pt.x <= w + 40 && pt.y >= -40 && pt.y <= h + 40) onScreen = true;
        }
        if (!onScreen) continue;
        avgFade /= pts.length;
        ctx.globalAlpha = (isSelZ ? 0.65 : (c.z ? 0.23 : 0.14)) * (isSelZ ? 1 : Math.max(0.25, avgFade));
        ctx.beginPath();
        for (let i = 0; i < pts.length - 1; i++) {
          if (!pts[i].visible || !pts[i + 1].visible) continue;
          if (Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y) > skyJumpLim) continue;
          ctx.moveTo(pts[i].x, pts[i].y);
          ctx.lineTo(pts[i + 1].x, pts[i + 1].y);
        }
        ctx.stroke();
      }
      // Subtle localized labels for non-zodiac constellations (zodiac has its own ring glyphs)
      if (!c.z && (state.labelMode !== "off" || isSelZ)) {
        const lp = skyPoint(c.lbl[0], c.lbl[1]);
        if (lp.visible && lp.x > 16 && lp.x < w - 16 && lp.y > 40 && lp.y < h - 70) {
          ctx.globalAlpha = isSelZ ? 0.95 : ((theme.isLight ? 0.36 : 0.28) * lp.depthFade);
          ctx.font = constFont;
          ctx.fillStyle = isSelZ ? theme.accent : theme.zodiac;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          const cname = (c.names && (c.names[state.lang] || c.names.en)) || c.id;
          ctx.fillText(state.labelMode === "symbols" ? c.id.toUpperCase() : cname, lp.x, lp.y);
        }
      }
    }
    ctx.textAlign = "start";
    ctx.textBaseline = "alphabetic";
  } else {
    // 12 IAU Zodiac constellation stick-figures (when Zodiac mode ON, or highlighted for tapped zodiac)
    for (const z of ZODIAC_RING) {
      const isSelZ = state.selectedKind === "zodiac" && state.selectedId === z.abbr;
      if (state.constellationMode !== "zodiac" && !isSelZ) continue;
      const pat = ZODIAC_PATTERNS[z.abbr];
      if (!pat) continue;
      const pts = pat.stars.map(st => skyPoint(st.lonRad, st.latDeg));
      ctx.strokeStyle = isSelZ ? theme.accent : theme.zodiac;
      ctx.globalAlpha = isSelZ ? 0.62 : 0.19;
      ctx.lineWidth = isSelZ ? 1.15 : 0.75;
      ctx.beginPath();
      for (const [i, j] of pat.edges) {
        if (!pts[i].visible || !pts[j].visible) continue;
        if (Math.hypot(pts[j].x - pts[i].x, pts[j].y - pts[i].y) > skyJumpLim) continue;
        ctx.moveTo(pts[i].x, pts[i].y);
        ctx.lineTo(pts[j].x, pts[j].y);
      }
      ctx.stroke();

      ctx.fillStyle = isSelZ ? theme.accent : (theme.isLight ? "#2A241E" : theme.zodiac);
      ctx.globalAlpha = isSelZ ? 0.85 : 0.35;
      for (const pt of pts) {
        if (!pt.visible) continue;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, isSelZ ? 1.8 : 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.globalAlpha = 1;


  const planetList = state.view === "inner" ? PLANETS.slice(0, 4) : PLANETS;
  const isGeo = state.frame === "geo";
  const startR = maxR * (state.view === "inner" ? 0.25 : 0.16);
  const stepR = (maxR - startR) / (planetList.length - 1);
  const maxAU = state.view === "inner"
    ? (isGeo ? 2.65 : 1.68)
    : (state.showMinors ? (isGeo ? 42.0 : 41.0) : (isGeo ? 31.8 : 30.8));
  const pxPerAU = maxR / maxAU;
  const geoScale = (isGeo && state.orbitMode !== "true" && state.view === "inner") ? 0.62 : (isGeo && state.orbitMode !== "true" ? 0.76 : 1.0);

  const radialAnchors = planetList.map((p, i) => ({
    lnA: Math.log(p.a),
    px: (startR + i * stepR) * geoScale
  }));
  function auToCompressedPx(rAU) {
    const lnR = Math.log(Math.max(rAU, 1e-6));
    const last = radialAnchors.length - 1;
    if (lnR <= radialAnchors[0].lnA) {
      const slope = (radialAnchors[1].px - radialAnchors[0].px) / (radialAnchors[1].lnA - radialAnchors[0].lnA);
      return Math.max(2, radialAnchors[0].px + (lnR - radialAnchors[0].lnA) * slope);
    }
    if (lnR >= radialAnchors[last].lnA) {
      const slope = (radialAnchors[last].px - radialAnchors[last - 1].px) / (radialAnchors[last].lnA - radialAnchors[last - 1].lnA);
      const damp = planetList.length > 4 ? 0.45 : 1.0;
      return radialAnchors[last].px + (lnR - radialAnchors[last].lnA) * slope * damp;
    }
    for (let i = 0; i < last; i++) {
      if (lnR <= radialAnchors[i + 1].lnA) {
        const t = (lnR - radialAnchors[i].lnA) / (radialAnchors[i + 1].lnA - radialAnchors[i].lnA);
        return radialAnchors[i].px + t * (radialAnchors[i + 1].px - radialAnchors[i].px);
      }
    }
    return radialAnchors[last].px;
  }
  const radiusToPx = rAU => state.orbitMode === "true" ? rAU * pxPerAU : auToCompressedPx(rAU);

  function helioVecInteractive(body, idxIfPlanet, tMs) {
    const st = bodyPos(body, tMs);
    const aPx = radiusToPx(st.a);
    const drawR = state.orbitMode === "circular" ? aPx : radiusToPx(st.r);
    const u = bodyUnit3D(st.lonRad, body.id);
    return { ...st, aPx, drawR, x3: u.ux * drawR, y3: u.uy * drawR, z3: u.uz * drawR };
  }

  const earthIdx = planetList.findIndex(p => p.id === "earth");
  const earthRef = isGeo ? helioVecInteractive(PLANETS[2], earthIdx >= 0 ? earthIdx : 2, state.simTimeMs) : null;
  const sunX3 = isGeo ? -earthRef.x3 : 0;
  const sunY3 = isGeo ? -earthRef.y3 : 0;
  const sunZ3 = isGeo ? -earthRef.z3 : 0;
  const sunProj = project3D(sunX3, sunY3, sunZ3);
  const sunX = cx + sunProj.sx;
  const sunY = cy + sunProj.sy;

  // Real NASA JPL SBDB Asteroid & TNO Swarm (replaces procedural belt when enabled)
  if (state.showSwarm && typeof SWARM_COUNT !== "undefined") {
    const daysSinceJ2000 = toJD(state.simTimeMs) - 2451545.0;
    const pal = theme.isLight ? SWARM_COLORS_LIGHT : SWARM_COLORS_DARK;
    const selSwarm = state.selectedKind === "swarm" ? state.selectedId : -1;
    let selSwX = NaN, selSwY = NaN;
    let lastCol = "";
    const yaw = state.yawDeg * DEG2RAD, tilt = state.tiltDeg * DEG2RAD;
    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    const cosT = Math.cos(tilt), sinT = Math.sin(tilt);
    for (let i = 0; i < SWARM_COUNT; i++) {
      const famIdx = SWARM_DATA[(i << 3) + 7] | 0;
      const famKey = SWARM_FAMILIES[famIdx];
      if (!state.swarmFamilies[famKey] && i !== selSwarm) {
        swarmScreenXY[i << 1] = NaN;
        continue;
      }
      if (state.view === "inner" && famIdx !== 3 && i !== selSwarm) {
        swarmScreenXY[i << 1] = NaN;
        continue;
      }
      const pos = solveSwarmPosAU(i, daysSinceJ2000);
      const rAU = Math.hypot(pos.xAU, pos.yAU, pos.zAU);
      const rPx = radiusToPx(rAU);
      const scale = rAU > 1e-6 ? (rPx / rAU) : 0;
      const wx = sunX3 + pos.xAU * scale;
      const wy = sunY3 + pos.yAU * scale;
      const wz = sunZ3 + pos.zAU * scale;
      const rx = wx * cosY + wy * sinY;
      const ry = -wx * sinY + wy * cosY;
      const sx = cx + rx;
      const sy = cy - (ry * cosT + wz * sinT);
      if (sx < -6 || sx > w + 6 || sy < -6 || sy > h + 6) {
        swarmScreenXY[i << 1] = NaN;
        continue;
      }
      swarmScreenXY[i << 1] = sx;
      swarmScreenXY[(i << 1) + 1] = sy;
      if (i === selSwarm) { selSwX = sx; selSwY = sy; }
      const col = pal[famIdx];
      if (col !== lastCol) { ctx.fillStyle = col; lastCol = col; }
      const tRing = Math.max(0, Math.min(1, (rPx - 36) / 480));
      const tEase = Math.pow(tRing, 0.85);
      const baseAlpha = theme.isLight
        ? ((famIdx === 0 ? 0.18 : 0.22) + 0.44 * tEase)
        : ((famIdx === 0 ? 0.20 : 0.24) + 0.54 * tEase);
      ctx.globalAlpha = i === selSwarm ? 1.0 : baseAlpha;
      const sz = i === selSwarm ? 2.8 : ((famIdx === 0 ? 0.68 : 0.78) + (famIdx === 0 ? 0.92 : 0.92) * tEase);
      ctx.fillRect(sx - sz * 0.5, sy - sz * 0.5, sz, sz);
    }
    // Highlight tapped swarm asteroid with its full 3D Keplerian orbit & label
    if (selSwarm >= 0) {
      const b = selSwarm << 3;
      const a = SWARM_DATA[b], e = SWARM_DATA[b + 1], inc = SWARM_DATA[b + 2], node = SWARM_DATA[b + 3], wR = SWARM_DATA[b + 4];
      ctx.strokeStyle = theme.accent;
      ctx.globalAlpha = 0.78;
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      const NSEG = 144;
      for (let s = 0; s <= NSEG; s++) {
        const E = (s / NSEG) * Math.PI * 2;
        const p3 = projectOrbitalPointAU(a, e, E, wR, inc, node);
        const rA = Math.hypot(p3.xAU, p3.yAU, p3.zAU);
        const sc = rA > 1e-6 ? (radiusToPx(rA) / rA) : 0;
        const pr = project3D(sunX3 + p3.xAU * sc, sunY3 + p3.yAU * sc, sunZ3 + p3.zAU * sc);
        if (s === 0) ctx.moveTo(cx + pr.sx, cy + pr.sy);
        else ctx.lineTo(cx + pr.sx, cy + pr.sy);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      if (!isNaN(selSwX)) {
        const swm = parseSwarmMeta(selSwarm);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = theme.accent;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(selSwX, selSwY, 7, 0, Math.PI * 2);
        ctx.stroke();
        if (swm) {
          ctx.font = theme.style === "atlas"
            ? 'italic 10px "Baskerville", Georgia, serif'
            : theme.style === "flight"
              ? '500 9px "SF Mono", "Menlo", monospace'
              : "500 9.5px -apple-system, sans-serif";
          ctx.fillStyle = theme.accent;
          ctx.fillText(swm.name, selSwX + 10, selSwY + 3);
        }
      }
    }
    ctx.globalAlpha = 1;
  } else if (swarmScreenXY.length) {
    swarmScreenXY.fill(NaN);
  }

  const activeMinors = [
    ...(state.showMinors
      ? (state.view === "inner" ? MINOR_BODIES.filter(m => m.id === "bennu" || m.id === "apophis") : MINOR_BODIES)
      : []),
    ...(state.showComets && typeof COMETS !== "undefined"
      ? (state.view === "inner" ? COMETS.filter(c => c.id === "encke") : COMETS)
      : [])
  ];

  renderedBodies = [];
  renderedMoon = null;
  renderedSubMoons = [];
  const moon = moonPhase(state.simTimeMs);

  function computeVisualOrbit(body, idxIfPlanet) {
    const v = helioVecInteractive(body, idxIfPlanet, state.simTimeMs);
    const wx3 = sunX3 + v.x3, wy3 = sunY3 + v.y3, wz3 = sunZ3 + v.z3;
    const prj = project3D(wx3, wy3, wz3);
    const isSelected = state.selectedKind === "body" && state.selectedId === body.id;
    return { ...v, idxIfPlanet, wx3, wy3, wz3, x: cx + prj.sx, y: cy + prj.sy, depth: prj.depth, isSelected };
  }

  const planetStates = planetList.map((p, idx) => computeVisualOrbit(p, idx));
  const minorStates = activeMinors.map(m => computeVisualOrbit(m, -1));
  const allBodies = [...minorStates, ...planetStates];

  // Draw orbits & wakes (Tychonic orbits + true Ptolemaic epicycle trails in Geocentric mode)
  for (const rb of allBodies) {
    const isComet = rb.p.kind === "comet";
    const isMinor = rb.p.kind === "minor" || isComet;
    const isEarth = rb.p.id === "earth";
    const pCol = theme.isLight ? rb.p.lightColor : rb.p.color;
    if (state.showOrbits || rb.isSelected) {
      const cometOrbCol = theme.isLight ? "#2D6B94" : "#9AD8FF";
      ctx.strokeStyle = rb.isSelected ? theme.accent : (isComet ? cometOrbCol : isMinor ? theme.minorOrbit : theme.orbit);
      ctx.globalAlpha = rb.isSelected ? 0.88 : isComet ? 0.22 : isMinor ? 0.14 : (isEarth ? theme.earthOrbitAlpha : theme.orbitAlpha);
      ctx.lineWidth = rb.isSelected ? (isMinor ? 1.3 : 1.5) : isMinor ? 0.65 : (isEarth ? 1.0 : 0.85);
      if (isComet) ctx.setLineDash(rb.isSelected ? [2, 4] : [1.5, 4]);
      else if (isMinor) ctx.setLineDash(rb.isSelected ? [4, 4] : [3, 4]);
      const ox3 = (isGeo && isEarth) ? 0 : sunX3;
      const oy3 = (isGeo && isEarth) ? 0 : sunY3;
      const oz3 = (isGeo && isEarth) ? 0 : sunZ3;
      const orbWBar = (isGeo && isEarth) ? (rb.wBarRad + Math.PI) : rb.wBarRad;
      strokeBodyOrbit(cx, cy, ox3, oy3, oz3, rb.a, rb.aPx, rb.e, orbWBar, radiusToPx, rb.p.id, w, h);
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }

    if (state.showTrails && !isMinor) {
      if (isGeo) {
        if (!isEarth) {
          const spanDays = rb.p.id === "mercury" ? 210 : rb.p.id === "venus" ? 580 : rb.p.id === "mars" ? 680 : 540;
          const segs = 56;
          let prevX = rb.x;
          let prevY = rb.y;
          for (let i = 1; i <= segs; i++) {
            const frac = i / segs;
            const tMs = state.simTimeMs - frac * spanDays * 86400000;
            const ev = helioVecInteractive(PLANETS[2], earthIdx >= 0 ? earthIdx : 2, tMs);
            const pv = helioVecInteractive(rb.p, rb.idxIfPlanet, tMs);
            const prj = project3D(pv.x3 - ev.x3, pv.y3 - ev.y3, pv.z3 - ev.z3);
            const nx = cx + prj.sx, ny = cy + prj.sy;
            ctx.strokeStyle = pCol;
            ctx.globalAlpha = (1 - frac) * (rb.isSelected ? 0.88 : (theme.isLight ? 0.44 : 0.54));
            ctx.lineWidth = (rb.isSelected ? 2.1 : 1.35) * (1 - frac * 0.55);
            ctx.beginPath();
            ctx.moveTo(prevX, prevY);
            ctx.lineTo(nx, ny);
            ctx.stroke();
            prevX = nx;
            prevY = ny;
          }
          ctx.globalAlpha = 1;
        }
      } else {
        const trailDeg = state.view === "inner" ? 60 : 46;
        const segs = 18;
        const isCirc = state.orbitMode === "circular";
        const pLat = rb.a * (1 - rb.e * rb.e);
        function evalTrailPt(ang) {
          const r = isCirc ? rb.aPx : radiusToPx(pLat / (1 + rb.e * Math.cos(ang - rb.wBarRad)));
          const u = bodyUnit3D(ang, rb.p.id);
          const pr = project3D(u.ux * r, u.uy * r, u.uz * r);
          return { x: cx + pr.sx, y: cy + pr.sy };
        }
        let prevAng = rb.lonRad;
        let prevPt = evalTrailPt(prevAng);
        for (let i = 0; i < segs; i++) {
          const t0 = i / segs;
          const t1 = (i + 1) / segs;
          const nextAng = (rb.lonDeg - t1 * trailDeg) * DEG2RAD;
          const nextPt = evalTrailPt(nextAng);
          ctx.strokeStyle = pCol;
          ctx.globalAlpha = (1 - t0) * (rb.isSelected ? 0.85 : (theme.isLight ? 0.42 : 0.50));
          ctx.lineWidth = (rb.isSelected ? 2.2 : 1.45) * (1 - t0 * 0.55);
          ctx.beginPath();
          const st = { drawing: false };
          strokeAdaptiveSegment(evalTrailPt, prevAng, nextAng, prevPt, nextPt, w, h, st, 10);
          if (st.drawing) ctx.stroke();
          prevAng = nextAng;
          prevPt = nextPt;
        }
        ctx.globalAlpha = 1;
      }
    }

    renderedBodies.push(rb);
  }

  const pulse = theme.isLight ? 1.0 : (1 + 0.03 * Math.sin(now * 0.0022));
  const useTrueSizes = state.orbitMode === "true" && state.trueSizes;
  const sunR = useTrueSizes
    ? Math.max(1.5, PHYS_RADIUS_AU.sun * pxPerAU)
    : (state.orbitMode === "true"
      ? Math.max(3.5, Math.min(14, pxPerAU * 0.14))
      : Math.max(6, maxR * (state.view === "inner" ? (isGeo ? 0.068 : 0.085) : (isGeo ? 0.054 : 0.066))));
  renderedSun = { x: sunX, y: sunY, r: Math.max(20, sunR * 1.8) };

  function drawSunBody() {
    const sunGrad = ctx.createRadialGradient(sunX, sunY, sunR * 0.15, sunX, sunY, sunR * 3.4 * pulse);
    sunGrad.addColorStop(0, theme.sunCore);
    sunGrad.addColorStop(0.28, theme.sunMid);
    sunGrad.addColorStop(0.55, theme.isLight ? "rgba(201, 126, 40, 0.22)" : "rgba(255, 174, 66, 0.30)");
    sunGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = sunGrad;
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunR * 3.4 * pulse, 0, Math.PI * 2);
    ctx.fill();

    const useSunTex = (state.planetShading === "shaded" || (state.planetShading === "auto" && !theme.isLight)) && state.showTextures && sunR >= 7.5;
    ctx.fillStyle = theme.sunCore;
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunR * 0.86, 0, Math.PI * 2);
    ctx.fill();
    if (useSunTex) {
      drawTexturedSphere(ctx, "sun", sunX, sunY, sunR * 0.92, 0, 0, 1, theme.isLight);
    }

    if (state.selectedKind === "sun") {
      ctx.strokeStyle = theme.accent;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(sunX, sunY, sunR + 8, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Draw minor bodies, planets & Sun depth-sorted back-to-front
  const zoomScale = Math.min(3.2, Math.max(0.85, Math.pow(state.zoom, 0.42)));
  const bodyCjkFace = state.lang === "zh"
    ? '"Songti TC", "Songti SC", "STSong", "Noto Serif CJK TC", "PMingLiU", "SimSun", serif'
    : state.lang === "ja"
      ? '"Hiragino Mincho ProN", "YuMincho", "Noto Serif CJK JP", serif'
      : state.lang === "ko"
        ? '"AppleMyungjo", "Batang", "Noto Serif CJK KR", serif'
        : '"Baskerville", Georgia, serif';
  const labelFont = theme.style === "atlas"
    ? (state.lang === "el"
      ? 'italic 11.5px "Palatino", "Palatino Linotype", "Times New Roman", serif'
      : isNoItalicLang()
        ? ('11.5px ' + bodyCjkFace)
        : 'italic 11.5px "Baskerville", Georgia, serif')
    : theme.style === "flight"
      ? (state.lang === "el" ? '500 10px "Menlo", "DejaVu Sans Mono", monospace' : '500 10px "SF Mono", Menlo, monospace')
      : (state.lang === "el" ? '500 11px "Helvetica Neue", "Lucida Grande", "Arial", sans-serif' : '500 11px "Avenir Next", -apple-system, sans-serif');

  function drawSaturnRingHalf(rb, ringR, pCol, frontHalf) {
    if (ringR < 2.2) return;
    // True J2000 Saturn ring plane in ecliptic coords: inc = 28.05°, ascending node = 169.53°
    const inc = 28.05 * DEG2RAD, node = 169.53 * DEG2RAD;
    const cosN = Math.cos(node), sinN = Math.sin(node);
    const cosI = Math.cos(inc), sinI = Math.sin(inc);
    const e1x = cosN, e1y = sinN, e1z = 0;
    const e2x = -sinN * cosI, e2y = cosN * cosI, e2z = sinI;
    const dA = project3D(e1x, e1y, e1z).depth;
    const dB = project3D(e2x, e2y, e2z).depth;
    const phi = Math.atan2(dB, dA);
    const aStart = frontHalf ? (phi - Math.PI * 0.5) : (phi + Math.PI * 0.5);
    const aEnd = aStart + Math.PI;
    const steps = Math.max(32, Math.min(112, Math.ceil(ringR * 0.55)));
    function ringPt(a, r) {
      const ca = Math.cos(a), sa = Math.sin(a);
      const p = project3D(
        rb.wx3 + (ca * e1x + sa * e2x) * r,
        rb.wy3 + (ca * e1y + sa * e2y) * r,
        rb.wz3 + (ca * e1z + sa * e2z) * r
      );
      return { x: cx + p.sx, y: cy + p.sy };
    }
    ctx.save();
    if (ringR < 9.5) {
      ctx.strokeStyle = pCol;
      ctx.globalAlpha = 0.78;
      ctx.lineWidth = Math.max(1.1, ringR * 0.24);
      ctx.beginPath();
      for (let k = 0; k <= steps; k++) {
        const pt = ringPt(aStart + (k / steps) * (aEnd - aStart), ringR * 0.84);
        if (k === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      }
      ctx.stroke();
    } else {
      // Multi-band Saturn rings (C ring, bright B ring, Cassini Division gap, outer A ring)
      const bands = [
        [0.545, 0.673, theme.isLight ? 0.22 : 0.24],
        [0.673, 0.859, theme.isLight ? 0.72 : 0.78],
        [0.893, 1.000, theme.isLight ? 0.54 : 0.58]
      ];
      ctx.fillStyle = pCol;
      for (const [rInFrac, rOutFrac, alpha] of bands) {
        const rIn = ringR * rInFrac;
        const rOut = ringR * rOutFrac;
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        for (let k = 0; k <= steps; k++) {
          const pt = ringPt(aStart + (k / steps) * (aEnd - aStart), rOut);
          if (k === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        }
        for (let k = steps; k >= 0; k--) {
          const pt = ringPt(aStart + (k / steps) * (aEnd - aStart), rIn);
          ctx.lineTo(pt.x, pt.y);
        }
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function collectParentSubMoons(rb, pr) {
    if (state.orbitMode !== "true") return [];
    const moons = PLANET_MOONS.filter(m => m.parent === rb.p.id);
    const out = [];
    for (const m of moons) {
      const mOrb = m.aAU * pxPerAU;
      if (mOrb < pr + 3) continue;
      const isSelM = state.selectedKind === "submoon" && state.selectedId === m.id;
      const wRad = (m.wDeg || 0) * DEG2RAD;
      const incRad = (m.incDeg || 0) * DEG2RAD;
      const nodeRad = (m.nodeDeg || 0) * DEG2RAD;
      const e = m.e || 0;
      if (state.showOrbits || isSelM) {
        ctx.strokeStyle = isSelM ? theme.accent : theme.orbit;
        ctx.globalAlpha = isSelM ? 0.65 : 0.24;
        ctx.lineWidth = isSelM ? 1.0 : 0.65;
        ctx.beginPath();
        const steps = Math.max(64, Math.min(256, Math.ceil(Math.PI * 2 / Math.sqrt(1.2 / Math.max(20, mOrb)))));
        for (let k = 0; k <= steps; k++) {
          const E = (k / steps) * Math.PI * 2;
          const pt = projectOrbitalPointAU(m.aAU, e, E, wRad, incRad, nodeRad);
          const prj = project3D(rb.wx3 + pt.xAU * pxPerAU, rb.wy3 + pt.yAU * pxPerAU, rb.wz3 + pt.zAU * pxPerAU);
          if (k === 0) ctx.moveTo(cx + prj.sx, cy + prj.sy);
          else ctx.lineTo(cx + prj.sx, cy + prj.sy);
        }
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      const off = subMoonOffsetAU(m, state.simTimeMs);
      const mp = project3D(rb.wx3 + off.xAU * pxPerAU, rb.wy3 + off.yAU * pxPerAU, rb.wz3 + off.zAU * pxPerAU);
      const baseMr = (state.view === "inner" ? 2.1 : 1.8) * Math.min(12, Math.max(zoomScale, Math.pow(Math.max(1, state.zoom), 0.28)));
      const mr = useTrueSizes ? Math.max(1.0, m.physRadiusAU * pxPerAU) : Math.min(mOrb * 0.34, baseMr);
      const mx = cx + mp.sx, my = cy + mp.sy;
      const pDist = Math.hypot(rb.x3, rb.y3, rb.z3) || 1;
      const tidalLonRad = Math.atan2(off.yAU, off.xAU);
      renderedSubMoons.push({ m, x: mx, y: my, r: mr });
      out.push({ m, mx, my, mr, mOrb, isSelM, depth: mp.depth, sdx: -rb.x3 / pDist, sdy: -rb.y3 / pDist, sdz: -rb.z3 / pDist, tidalLonRad });
    }
    return out;
  }

  function drawSubMoonDot(item) {
    const { m, mx, my, mr, mOrb, isSelM, sdx, sdy, sdz, tidalLonRad } = item;
    if (isSelM) {
      ctx.strokeStyle = theme.accent;
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.arc(mx, my, Math.max(mr + 4.5, 7), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = isSelM ? theme.accent : (theme.isLight ? m.lightColor : m.color);
    ctx.beginPath();
    ctx.arc(mx, my, mr, 0, Math.PI * 2);
    ctx.fill();
    if (state.showTextures && state.planetShading !== "flat") {
      drawTexturedSphere(ctx, m.id, mx, my, mr, sdx, sdy, sdz, theme.isLight, tidalLonRad);
    }
    if ((state.labelMode !== "off" && mOrb >= 20) || isSelM) {
      ctx.font = state.lang === "el" ? '500 9.5px "Helvetica Neue", "Lucida Grande", "Arial", sans-serif' : '500 9.5px "Avenir Next", -apple-system, sans-serif';
      ctx.fillStyle = isSelM ? theme.accent : theme.textMuted;
      ctx.globalAlpha = isSelM ? 0.96 : 0.76;
      ctx.fillText(tBody(m.id, m.name), mx + mr + 4, my + 3);
      ctx.globalAlpha = 1;
    }
  }

  const renderQueue = [
    { kind: "sun", depth: sunProj.depth },
    ...renderedBodies.map(rb => ({ kind: "body", rb, depth: rb.depth }))
  ];
  renderQueue.sort((a, b) => a.depth - b.depth);

  for (const item of renderQueue) {
    if (item.kind === "sun") {
      drawSunBody();
      continue;
    }
    const rb = item.rb;
    const isMinor = rb.p.kind === "minor" || rb.p.kind === "comet";
    const pCol = theme.isLight ? rb.p.lightColor : rb.p.color;
    // Delicate anti-solar ion tail for active comets inside ~5.5 AU (physically scaled in True AU)
    if (rb.p.kind === "comet" && rb.r < 5.5) {
      const dxS = rb.x - sunX, dyS = rb.y - sunY;
      const distS = Math.hypot(dxS, dyS);
      const act = Math.max(0, Math.min(1, (5.5 - rb.r) / 4.5));
      const tailLen = state.orbitMode === "true"
        ? Math.min(110, (0.03 + act * 0.28) * pxPerAU)
        : (5 + act * 13);
      if (distS > 2 && tailLen >= 1.5) {
        const tx = rb.x + (dxS / distS) * tailLen;
        const ty = rb.y + (dyS / distS) * tailLen;
        const tg = ctx.createLinearGradient(rb.x, rb.y, tx, ty);
        const a0 = (0.18 + act * 0.34).toFixed(2);
        tg.addColorStop(0, theme.isLight ? ("rgba(45,107,148," + a0 + ")") : ("rgba(165,222,255," + a0 + ")"));
        tg.addColorStop(1, "rgba(165,222,255,0)");
        ctx.strokeStyle = tg;
        ctx.lineWidth = state.orbitMode === "true" ? Math.max(1.0, Math.min(2.0, tailLen * 0.04)) : 1.4;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(rb.x, rb.y);
        ctx.lineTo(tx, ty);
        ctx.stroke();
      }
    }
    const trueFloor = rb.p.kind === "planet"
      ? 1.5
      : (rb.p.id === "pluto" || rb.p.id === "eris" || rb.p.id === "ceres" || rb.p.id === "haumea" || rb.p.id === "makemake" || rb.p.id === "sedna")
        ? 1.3
        : 1.1;
    const rawPr = useTrueSizes
      ? Math.max(trueFloor, (PHYS_RADIUS_AU[rb.p.id] || 0.000002) * pxPerAU)
      : (rb.p.radiusPx[state.view] * (isMinor ? 0.9 : 0.82) * zoomScale);
    const pr = rb.isSelected ? Math.max(rawPr, 1.8) : rawPr;

    const subMoons = collectParentSubMoons(rb, pr);
    for (const sm of subMoons) if (sm.depth < rb.depth) drawSubMoonDot(sm);

    if (rb.isSelected) {
      ctx.strokeStyle = theme.accent;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(rb.x, rb.y, Math.max(pr + 7, 9), 0, Math.PI * 2);
      ctx.stroke();
    }

    if (isMinor) {
      const useMinorShaded = state.planetShading === "shaded" || (state.planetShading === "auto" && !theme.isLight);
      const hasMinorTex = useMinorShaded && state.showTextures && TEX_CACHE[rb.p.id] && pr >= 5.5;
      ctx.save();
      ctx.fillStyle = rb.isSelected ? theme.accent : pCol;
      ctx.globalAlpha = rb.isSelected ? 1.0 : 0.86;
      if (useTrueSizes || hasMinorTex) {
        ctx.beginPath();
        ctx.arc(rb.x, rb.y, pr, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.translate(rb.x, rb.y);
        ctx.rotate(Math.PI / 4);
        ctx.fillRect(-pr, -pr, pr * 2, pr * 2);
      }
      ctx.restore();
      if (hasMinorTex) {
        const d3 = Math.hypot(rb.x3, rb.y3, rb.z3) || 1;
        drawTexturedSphere(ctx, rb.p.id, rb.x, rb.y, pr, -rb.x3 / d3, -rb.y3 / d3, -rb.z3 / d3, theme.isLight);
      }
      ctx.globalAlpha = 1;
      for (const sm of subMoons) if (sm.depth >= rb.depth) drawSubMoonDot(sm);

      if ((state.showMinorLabels && state.labelMode !== "off") || rb.isSelected) {
        const useSym = state.labelMode === "symbols";
        ctx.font = useSym ? '12px "Apple Symbols", "STIXGeneral", "Times New Roman", serif' : labelFont;
        ctx.fillStyle = rb.isSelected ? theme.accent : theme.textMuted;
        ctx.fillText(useSym ? rb.p.symbol : tBody(rb.p.id, rb.p.name), rb.x + pr + 5, rb.y + 4);
      }
      continue;
    }

    if (!theme.isLight) {
      const pGrad = ctx.createRadialGradient(rb.x, rb.y, pr * 0.3, rb.x, rb.y, pr * 2.4);
      pGrad.addColorStop(0, rb.p.glow);
      pGrad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.globalAlpha = 0.28;
      ctx.fillStyle = pGrad;
      ctx.beginPath();
      ctx.arc(rb.x, rb.y, pr * 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    const ringRx = rb.p.hasRings ? (useTrueSizes ? (0.000914 * pxPerAU) : (pr * 2.25)) : 0;
    if (rb.p.hasRings) drawSaturnRingHalf(rb, ringRx, pCol, false);

    const useShaded = state.planetShading === "shaded" || (state.planetShading === "auto" && !theme.isLight);
    if (!useShaded) {
      ctx.fillStyle = pCol;
      ctx.beginPath();
      ctx.arc(rb.x, rb.y, pr, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = theme.isLight ? "rgba(30, 26, 21, 0.35)" : "rgba(255, 255, 255, 0.22)";
      ctx.lineWidth = 0.8;
      ctx.stroke();
    } else {
      const toSun = Math.atan2(sunY - rb.y, sunX - rb.x);
      const litX = rb.x + Math.cos(toSun) * pr * 0.36;
      const litY = rb.y + Math.sin(toSun) * pr * 0.36;
      const bodyGrad = ctx.createRadialGradient(litX, litY, pr * 0.12, rb.x, rb.y, pr * 1.15);
      bodyGrad.addColorStop(0, "#ffffff");
      bodyGrad.addColorStop(0.28, pCol);
      bodyGrad.addColorStop(1, theme.isLight ? "rgba(28, 22, 16, 0.72)" : "#0d0f18");
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.arc(rb.x, rb.y, pr, 0, Math.PI * 2);
      ctx.fill();
      if (state.showTextures && pr >= 5.5) {
        const d3 = Math.hypot(rb.x3, rb.y3, rb.z3) || 1;
        drawTexturedSphere(ctx, rb.p.id, rb.x, rb.y, pr, -rb.x3 / d3, -rb.y3 / d3, -rb.z3 / d3, theme.isLight);
      }
      if (theme.isLight) {
        ctx.strokeStyle = "rgba(30, 26, 21, 0.22)";
        ctx.lineWidth = 0.65;
        ctx.beginPath();
        ctx.arc(rb.x, rb.y, pr, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    if (rb.p.hasRings) drawSaturnRingHalf(rb, ringRx, pCol, true);

    const trueMoonPx = 0.00257 * pxPerAU;
    const showMoon = rb.p.id === "earth" && (state.orbitMode === "true" ? trueMoonPx >= pr + 3 : true);
    if (showMoon) {
      const moonSelected = state.selectedKind === "moon";
      let mx, my;
      if (state.orbitMode === "true") {
        const em = earthMoonOffsetAU(rb.lonRad, moon.angleRad, state.simTimeMs);
        if (state.showOrbits || moonSelected) {
          ctx.strokeStyle = moonSelected ? theme.accent : theme.orbit;
          ctx.globalAlpha = moonSelected ? 0.65 : 0.28;
          ctx.lineWidth = moonSelected ? 1.1 : 0.75;
          ctx.beginPath();
          const steps = Math.max(64, Math.min(256, Math.ceil(Math.PI * 2 / Math.sqrt(1.2 / Math.max(20, trueMoonPx)))));
          const cosN = Math.cos(em.nodeRad), sinN = Math.sin(em.nodeRad);
          const cosI = Math.cos(em.incRad), sinI = Math.sin(em.incRad);
          for (let k = 0; k <= steps; k++) {
            const th = (k / steps) * Math.PI * 2;
            const rAU = (em.a * (1 - em.e * em.e)) / (1 + em.e * Math.cos(th - em.wRad));
            const u = th - em.nodeRad;
            const xAU = rAU * (cosN * Math.cos(u) - sinN * Math.sin(u) * cosI);
            const yAU = rAU * (sinN * Math.cos(u) + cosN * Math.sin(u) * cosI);
            const zAU = rAU * (Math.sin(u) * sinI);
            const op = project3D(rb.wx3 + xAU * pxPerAU, rb.wy3 + yAU * pxPerAU, rb.wz3 + zAU * pxPerAU);
            if (k === 0) ctx.moveTo(cx + op.sx, cy + op.sy);
            else ctx.lineTo(cx + op.sx, cy + op.sy);
          }
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
        const mp = project3D(rb.wx3 + em.xAU * pxPerAU, rb.wy3 + em.yAU * pxPerAU, rb.wz3 + em.zAU * pxPerAU);
        mx = cx + mp.sx; my = cy + mp.sy;
      } else {
        const mOrb = pr + (state.view === "inner" ? 10 : 6.5) * Math.min(2.4, zoomScale);
        if (state.showOrbits || moonSelected) {
          ctx.strokeStyle = moonSelected ? theme.accent : theme.orbit;
          ctx.globalAlpha = moonSelected ? 0.65 : 0.28;
          ctx.lineWidth = moonSelected ? 1.1 : 0.75;
          ctx.beginPath();
          const steps = Math.max(64, Math.min(256, Math.ceil(Math.PI * 2 / Math.sqrt(1.2 / Math.max(20, mOrb)))));
          for (let k = 0; k <= steps; k++) {
            const a = (k / steps) * Math.PI * 2;
            const op = project3D(rb.wx3 + Math.cos(a) * mOrb, rb.wy3 + Math.sin(a) * mOrb, rb.wz3);
            if (k === 0) ctx.moveTo(cx + op.sx, cy + op.sy);
            else ctx.lineTo(cx + op.sx, cy + op.sy);
          }
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
        const mRad = rb.lonRad + Math.PI + moon.angleRad;
        const mp = project3D(rb.wx3 + Math.cos(mRad) * mOrb, rb.wy3 + Math.sin(mRad) * mOrb, rb.wz3);
        mx = cx + mp.sx; my = cy + mp.sy;
      }
      const mr = useTrueSizes ? Math.max(1.2, PHYS_RADIUS_AU.moon * pxPerAU) : ((state.view === "inner" ? 2.6 : 2.0) * zoomScale);
      renderedMoon = { x: mx, y: my, r: mr };
      if (moonSelected) {
        ctx.strokeStyle = theme.accent;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(mx, my, mr + 4.5, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = moonSelected ? theme.accent : theme.textPrimary;
      ctx.beginPath();
      ctx.arc(mx, my, mr, 0, Math.PI * 2);
      ctx.fill();
      if (useShaded && state.showTextures && mr >= 5.0) {
        const d3m = Math.hypot(rb.x3, rb.y3, rb.z3) || 1;
        const mTidalLon = rb.lonRad + Math.PI + moon.angleRad;
        drawTexturedSphere(ctx, "moon", mx, my, mr, -rb.x3 / d3m, -rb.y3 / d3m, -rb.z3 / d3m, theme.isLight, mTidalLon);
      }
    }

    for (const sm of subMoons) if (sm.depth >= rb.depth) drawSubMoonDot(sm);

    if (state.labelMode !== "off" || rb.isSelected) {
      const hideCrowded = state.orbitMode === "true" && state.view === "full" && state.zoom < 3.2 && rb.a < 2.0 && !rb.isSelected;
      if (!hideCrowded) {
        const useSym = state.labelMode === "symbols";
        ctx.font = useSym ? '13px "Apple Symbols", "STIXGeneral", "Times New Roman", serif' : labelFont;
        ctx.fillStyle = rb.isSelected ? theme.accent : theme.textPrimary;
        ctx.globalAlpha = rb.isSelected ? 1.0 : 0.88;
        ctx.fillText(useSym ? rb.p.symbol : tBody(rb.p.id, rb.p.name), rb.x + pr + (rb.p.hasRings ? 10 : 6), rb.y + 4);
        ctx.globalAlpha = 1;
      }
    }
  }

  if (now - lastHudSync > 100) {
    lastHudSync = now;
    const d = new Date(state.simTimeMs);
    dateText.textContent = formatDate(d);
    if (timeText) {
      const absSpd = Math.abs(state.daysPerSec);
      if (absSpd > 0 && absSpd < 0.99) {
        const hh = String(d.getHours()).padStart(2, "0");
        const mm = String(d.getMinutes()).padStart(2, "0");
        if (absSpd <= 10.5 / 86400) {
          const ss = String(d.getSeconds()).padStart(2, "0");
          timeText.textContent = hh + ":" + mm + ":" + ss;
        } else {
          timeText.textContent = hh + ":" + mm;
        }
      } else {
        timeText.textContent = "";
      }
    }
    moonPctEl.textContent = moon.illumination + "%";
    moonPhaseEl.textContent = tPhase(moon.phaseIdx, moon.name);
    moonLitPath.setAttribute("d", moonPhaseSVGPath(moon.ph));
    syncDatePicker();
    if (state.selectedId) updateInspector();
  }

  requestAnimationFrame(render);
}

function applyLang(code) {
  state.lang = (I18N_MAP && I18N_MAP[code]) ? code : "en";
  const loc = curLocale();
  document.documentElement.lang = state.lang === "zh" ? "zh-Hant" : state.lang;
  document.documentElement.dir = (loc && loc.dir === "rtl") ? "rtl" : "ltr";
  try { localStorage.setItem("orrery_lang", state.lang); } catch (e) {}
  if (loc && loc.ui && loc.ui.pageTitle) document.title = loc.ui.pageTitle;
  document.querySelectorAll("[data-i18n]").forEach(el => {
    const key = el.getAttribute("data-i18n");
    if (loc && loc.ui && loc.ui[key] != null) el.textContent = loc.ui[key];
  });
  document.querySelectorAll("[data-i18n-title]").forEach(el => {
    const key = el.getAttribute("data-i18n-title");
    if (loc && loc.ui && loc.ui[key] != null) el.setAttribute("title", loc.ui[key]);
  });
  document.querySelectorAll("[data-i18n-placeholder]").forEach(el => {
    const key = el.getAttribute("data-i18n-placeholder");
    if (loc && loc.ui && loc.ui[key] != null) el.setAttribute("placeholder", loc.ui[key]);
  });
  if (typeof invalidateSearchIndex === "function") invalidateSearchIndex();
  const sel = document.getElementById("langSelect");
  if (sel && sel.value !== state.lang) sel.value = state.lang;
  applyTheme(state.style, state.appearance);
  syncHeaderMode();
  syncSpeedLabel();
  updateInspector();
  lastHudSync = 0;
}
if (I18N_MAP && I18N_KEYS.length > 1) {
  const sec = document.getElementById("langSection");
  const sel = document.getElementById("langSelect");
  I18N_KEYS.forEach(code => {
    const opt = document.createElement("option");
    opt.value = code;
    opt.textContent = I18N_MAP[code].label || code;
    sel.appendChild(opt);
  });
  sec.style.display = "";
  sel.addEventListener("change", () => applyLang(sel.value));
  applyLang(state.lang);
}

// ── Universal Offline Object Search (~7,400 objects) ─────────────────────────
var btnSearch = document.getElementById("btnSearch");
var searchPanel = document.getElementById("searchPanel");
var searchInput = document.getElementById("searchInput");
var searchClear = document.getElementById("searchClear");
var searchResults = document.getElementById("searchResults");

var searchIndex = null;
var searchIndexLang = "";
var searchMatches = [];
var searchActiveIdx = 0;

function invalidateSearchIndex() {
  searchIndex = null;
  if (state.searchOpen) renderSearchResults(searchInput ? searchInput.value : "");
}

function normSearchStr(s) {
  if (!s) return "";
  try {
    return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  } catch (e) {
    return String(s).toLowerCase();
  }
}

function buildSearchIndex() {
  if (searchIndex && searchIndexLang === state.lang) return searchIndex;
  const items = [];
  const DWARF_IDS = { pluto: 1, ceres: 1, eris: 1, haumea: 1, makemake: 1, sedna: 1 };

  // 0. Sun
  const sunLoc = tBody("sun", "Sun");
  items.push({
    kind: "sun", id: "sun", tier: 0, glyph: "☀︎", color: "#F6D365",
    title: sunLoc, sub: t("star", "G2V Star"), badge: t("star", "Star"),
    keys: [sunLoc, "Sun", "Sol"]
  });

  // 1. Planets
  for (const p of PLANETS) {
    const loc = tBody(p.id, p.name);
    items.push({
      kind: "body", id: p.id, tier: 0, glyph: p.symbol || "●", color: p.color,
      title: loc, sub: loc !== p.name ? p.name : (p.a.toFixed(2) + " AU"),
      badge: t("planet", "Planet"),
      keys: [loc, p.name, p.id]
    });
  }

  // 2. Earth's Moon + 20 Planetary Moons
  const moonLoc = tBody("moon", "Moon");
  items.push({
    kind: "moon", id: "moon", tier: 1, glyph: "☽︎", color: "#D9D6CE",
    title: moonLoc, sub: tBody("earth", "Earth"), badge: moonLoc,
    keys: [moonLoc, "Moon", "Luna"]
  });
  for (const m of PLANET_MOONS) {
    const loc = tBody(m.id, m.name);
    const parentBody = [...PLANETS, ...MINOR_BODIES].find(b => b.id === m.parent);
    const parentName = parentBody ? tBody(parentBody.id, parentBody.name) : m.parent;
    items.push({
      kind: "submoon", id: m.id, tier: 1, glyph: "○", color: m.color,
      title: loc, sub: parentName, badge: tBody("moon", "Moon"),
      keys: [loc, m.name, m.id, parentName, parentBody ? parentBody.name : ""]
    });
  }

  // 3. Curated Minor Bodies (6 Dwarf Planets + 7 Asteroids)
  for (const m of MINOR_BODIES) {
    const loc = tBody(m.id, m.name);
    const isDwarf = !!DWARF_IDS[m.id];
    items.push({
      kind: "body", id: m.id, tier: isDwarf ? 1 : 2, glyph: m.symbol || "✦︎", color: m.color,
      title: loc, sub: (loc !== m.name ? m.name + " · " : "") + m.a.toFixed(2) + " AU",
      badge: isDwarf ? t("dwarf", "Dwarf Planet") : t("asteroid", "Asteroid"),
      keys: [loc, m.name, m.id]
    });
  }

  // 4. Comets
  if (typeof COMETS !== "undefined") {
    for (const c of COMETS) {
      const loc = tBody(c.id, c.name);
      items.push({
        kind: "body", id: c.id, tier: 2, glyph: "☄︎", color: c.color || "#9AD8FF",
        title: loc, sub: (loc !== c.name ? c.name + " · " : "") + c.a.toFixed(1) + " AU",
        badge: t("comet", "Comet"),
        keys: [loc, c.name, c.id]
      });
    }
  }

  // 5. All 88 IAU Constellations (12 Zodiac + 76 non-Zodiac)
  const zodiacAbbrs = {};
  for (const z of ZODIAC_RING) {
    zodiacAbbrs[z.abbr.toLowerCase()] = z;
    const loc = tZodiac(z.abbr, z.name);
    items.push({
      kind: "zodiac", id: z.abbr, tier: 3, glyph: z.glyph, color: "",
      title: loc, sub: (loc !== z.name ? z.name + " · " : "") + z.abbr,
      badge: t("constellation", "Constellation"),
      keys: [loc, z.name, z.abbr]
    });
  }
  if (typeof ALL_CONSTELLATIONS !== "undefined") {
    for (const c of ALL_CONSTELLATIONS) {
      if (zodiacAbbrs[c.id.toLowerCase()]) continue;
      const loc = (c.names && (c.names[state.lang] || c.names.en)) || c.iau || c.id;
      const subParts = [];
      if (c.iau && c.iau !== loc) subParts.push(c.iau);
      if (c.enAlias && c.enAlias !== loc) subParts.push(c.enAlias);
      subParts.push(c.id.toUpperCase());
      items.push({
        kind: "constellation", id: c.id, tier: 3, glyph: "✧", color: "",
        title: loc, sub: subParts.join(" · "),
        badge: t("constellation", "Constellation"),
        keys: [loc, c.iau || "", c.enAlias || "", (c.names && c.names.en) || "", c.id]
      });
    }
  }

  // 6. 76 Curated Bright Stars
  for (const s of ECLIPTIC_STARS) {
    const loc = tStar(s.name, s.bayer);
    const alias = tStarAlias(s.name);
    items.push({
      kind: "star", id: s.id, tier: 3, glyph: "★︎", color: s.color,
      title: loc, sub: (s.bayer ? s.bayer + " · " : "") + "Mag " + s.mag.toFixed(2),
      badge: t("catStar", "Star"),
      keys: [loc, s.name, alias || "", s.bayer || ""]
    });
  }

  // 7. 2,267 Real NASA JPL SBDB Swarm Asteroids & TNOs
  if (typeof SWARM_META !== "undefined") {
    for (let i = 0; i < SWARM_META.length; i++) {
      const parts = SWARM_META[i].split("|");
      const name = parts[0] || "";
      if (!name) continue;
      const b = i << 3;
      const a = SWARM_DATA[b];
      const famIdx = SWARM_DATA[b + 7] | 0;
      const famLabel = t(SWARM_FAM_KEYS[famIdx], SWARM_FAM_FALLBACK[famIdx] || "Asteroid");
      // Extract bare name without leading catalog number for cleaner matching (e.g. "225088 Gonggong" -> "Gonggong")
      const bare = name.replace(/^\d+\s+/, "");
      items.push({
        kind: "swarm", id: i, tier: 4, glyph: "✦︎", color: SWARM_COLORS_DARK[famIdx],
        title: name, sub: famLabel + " · " + a.toFixed(2) + " AU",
        badge: famLabel,
        keys: bare !== name ? [name, bare] : [name]
      });
    }
  }

  // 8. 4,966 Hipparcos Field Stars
  if (typeof DEEP_STAR_META !== "undefined") {
    for (let i = 0; i < DEEP_STAR_META.length; i++) {
      const parts = DEEP_STAR_META[i].split("|");
      const hip = parts[0] || "";
      const constId = parts[1] || "";
      const desig = parts[2] || "";
      const proper = parts[3] || "";
      const bayerStr = desig ? (constId ? desig + " " + constId : desig) : "";
      const locProper = (typeof DEEP_STAR_I18N !== "undefined" && DEEP_STAR_I18N[hip] && DEEP_STAR_I18N[hip][state.lang])
        ? DEEP_STAR_I18N[hip][state.lang] : "";
      const title = locProper || proper || bayerStr || ("HIP " + hip);
      const base = i << 2;
      const mag = DEEP_STARS[base + 2];
      const cIdx = DEEP_STARS[base + 3];
      const col = (typeof DEEP_STAR_PALETTE !== "undefined" && DEEP_STAR_PALETTE[cIdx]) ? DEEP_STAR_PALETTE[cIdx] : "#F4F6FF";
      const subParts = [];
      if (bayerStr && bayerStr !== title) subParts.push(bayerStr);
      if (hip) subParts.push("HIP " + hip);
      subParts.push("Mag " + mag.toFixed(2));
      const keys = [];
      if (locProper) keys.push(locProper);
      if (proper && proper !== locProper) keys.push(proper);
      if (bayerStr) keys.push(bayerStr);
      if (hip) keys.push("HIP " + hip, hip);
      items.push({
        kind: "deepstar", id: i, tier: proper || locProper ? 4 : 5, glyph: "★︎", color: col,
        title, sub: subParts.join(" · "), badge: t("catStar", "Star"),
        keys
      });
    }
  }

  for (const it of items) {
    it.normKeys = it.keys.filter(Boolean).map(normSearchStr);
  }
  searchIndex = items;
  searchIndexLang = state.lang;
  return items;
}

function querySearchIndex(rawQuery) {
  const q = normSearchStr((rawQuery || "").trim());
  const index = buildSearchIndex();
  if (!q) {
    // Quick-jump highlights when search box is empty
    const picks = [
      ["body", "saturn"], ["submoon", "titan"], ["body", "pluto"],
      ["body", "halley"], ["star", "star_0"], ["constellation", "Ori"]
    ];
    const out = [];
    for (const [k, id] of picks) {
      const m = index.find(it => it.kind === k && it.id === id);
      if (m) out.push(m);
    }
    const gong = index.find(it => it.kind === "swarm" && it.title.indexOf("Gonggong") >= 0);
    if (gong) out.splice(4, 0, gong);
    return out;
  }
  const scored = [];
  for (let i = 0; i < index.length; i++) {
    const it = index[i];
    let best = 0;
    for (let k = 0; k < it.normKeys.length; k++) {
      const nk = it.normKeys[k];
      const ownBonus = k <= 1 ? 8 : 0;
      if (nk === q) { best = Math.max(best, 100 + ownBonus); if (ownBonus) break; }
      else if (nk.startsWith(q)) { best = Math.max(best, 75 + ownBonus); }
      else {
        const pos = nk.indexOf(q);
        if (pos > 0) {
          const prev = nk[pos - 1];
          best = Math.max(best, ((prev === " " || prev === "-" || prev === "/") ? 60 : 35) + (ownBonus ? 4 : 0));
        }
      }
    }
    if (best > 0) {
      scored.push({ item: it, score: best - it.tier * 4 });
    }
  }
  scored.sort((a, b) => (b.score - a.score) || (a.item.tier - b.item.tier) || a.item.title.localeCompare(b.item.title));
  return scored.slice(0, 12).map(s => s.item);
}

function renderSearchResults(rawQuery) {
  if (!searchResults) return;
  const q = (rawQuery || "").trim();
  if (searchClear) searchClear.classList.toggle("visible", q.length > 0);
  searchMatches = querySearchIndex(q);
  searchActiveIdx = 0;
  searchResults.innerHTML = "";
  const theme = currentTheme();
  if (!q) {
    const hint = document.createElement("div");
    hint.className = "search-hint";
    hint.textContent = t("searchHint", "Try: Saturn, Titan, Halley, Gonggong, Sirius, Orion");
    searchResults.appendChild(hint);
  }
  if (!searchMatches.length) {
    const empty = document.createElement("div");
    empty.className = "search-empty";
    empty.textContent = t("searchEmpty", "No matching objects");
    searchResults.appendChild(empty);
    return;
  }
  searchMatches.forEach((it, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "search-item" + (idx === 0 ? " active" : "");
    btn.dataset.idx = String(idx);
    const dot = document.createElement("span");
    dot.className = "search-dot";
    dot.textContent = it.glyph;
    dot.style.color = it.color && !theme.isLight ? it.color : theme.accent;
    const main = document.createElement("span");
    main.className = "search-main";
    const titleEl = document.createElement("span");
    titleEl.className = "search-title";
    titleEl.textContent = it.title;
    const subEl = document.createElement("span");
    subEl.className = "search-sub";
    subEl.textContent = it.sub || "";
    main.appendChild(titleEl);
    if (it.sub) main.appendChild(subEl);
    const badgeEl = document.createElement("span");
    badgeEl.className = "search-badge";
    badgeEl.textContent = it.badge;
    btn.appendChild(dot);
    btn.appendChild(main);
    btn.appendChild(badgeEl);
    btn.addEventListener("mouseenter", () => setSearchActive(idx));
    btn.addEventListener("click", () => selectSearchResult(it));
    searchResults.appendChild(btn);
  });
}

function setSearchActive(idx) {
  if (!searchResults || !searchMatches.length) return;
  searchActiveIdx = (idx + searchMatches.length) % searchMatches.length;
  const rows = searchResults.querySelectorAll(".search-item");
  rows.forEach((r, i) => {
    const on = i === searchActiveIdx;
    r.classList.toggle("active", on);
    if (on) r.scrollIntoView({ block: "nearest" });
  });
}

function ensureFullViewIfNeeded() {
  if (state.view === "inner") {
    state.view = "full";
    syncHeaderMode();
  }
}

function selectSearchResult(it) {
  if (!it) return;
  toggleSearch(false);
  if (state.menuOpen) toggleMenu(false);

  if (it.kind === "sun" || it.kind === "moon") {
    startFollow(it.kind, it.id);
    return;
  }

  if (it.kind === "submoon") {
    const sm = PLANET_MOONS.find(m => m.id === it.id);
    if (sm && sm.parent !== "mars") ensureFullViewIfNeeded();
    if (sm && sm.parent === "pluto" && !state.showMinors) {
      state.showMinors = true;
      document.getElementById("swMinors").classList.toggle("on", true);
    }
    if (state.orbitMode !== "true") setOrbitMode("true");
    startFollow("submoon", it.id);
    state.targetZoom = idealFollowZoom("submoon", it.id);
    return;
  }

  if (it.kind === "body") {
    const isComet = typeof COMETS !== "undefined" && COMETS.some(c => c.id === it.id);
    const isMinor = MINOR_BODIES.some(m => m.id === it.id);
    if (isComet) {
      state.showComets = true;
      document.getElementById("swComets").classList.toggle("on", true);
      if (it.id !== "encke") ensureFullViewIfNeeded();
    } else if (isMinor) {
      state.showMinors = true;
      document.getElementById("swMinors").classList.toggle("on", true);
      if (it.id !== "bennu" && it.id !== "apophis") ensureFullViewIfNeeded();
    } else {
      const pIdx = PLANETS.findIndex(p => p.id === it.id);
      if (pIdx >= 4) ensureFullViewIfNeeded();
    }
    startFollow("body", it.id);
    requestAnimationFrame(() => updateInspector());
    return;
  }

  if (it.kind === "swarm") {
    const famIdx = SWARM_DATA[(it.id << 3) + 7] | 0;
    const famKey = SWARM_FAMILIES[famIdx];
    state.showSwarm = true;
    if (famKey) {
      state.swarmFamilies[famKey] = true;
      const chipMap = { mba: "chipMba", tjn: "chipTjn", hld: "chipHld", nea: "chipNea", tno: "chipTno" };
      const chipEl = document.getElementById(chipMap[famKey]);
      if (chipEl) chipEl.classList.add("on");
    }
    syncSwarmUI();
    if (famIdx !== 3) ensureFullViewIfNeeded();
    startFollow("swarm", it.id);
    requestAnimationFrame(() => updateInspector());
    return;
  }

  if (it.kind === "star") {
    const st = ECLIPTIC_STARS.find(s => s.id === it.id);
    if (state.starMode === "off") setStarMode("bright");
    if (st && state.starMagLimit < st.mag) {
      state.starMagLimit = Math.min(6.0, Math.ceil(st.mag * 10) / 10);
      syncStarControlsUI();
    }
    state.followTarget = null; state.targetZoom = null;
    state.panX = 0; state.panY = 0;
    state.selectedKind = "star";
    state.selectedId = it.id;
    updateInspector();
    requestAnimationFrame(() => updateInspector());
    return;
  }

  if (it.kind === "deepstar") {
    const ds = parseDeepStarMeta(it.id);
    if (state.starMode !== "full") setStarMode("full");
    if (ds && state.starMagLimit < ds.mag) {
      state.starMagLimit = Math.min(6.0, Math.ceil(ds.mag * 10) / 10);
      syncStarControlsUI();
    }
    state.followTarget = null; state.targetZoom = null;
    state.panX = 0; state.panY = 0;
    state.selectedKind = "deepstar";
    state.selectedId = it.id;
    updateInspector();
    return;
  }

  if (it.kind === "zodiac") {
    if (state.constellationMode === "off") setConstellationMode("zodiac");
    state.followTarget = null; state.targetZoom = null;
    state.panX = 0; state.panY = 0;
    state.selectedKind = "zodiac";
    state.selectedId = it.id;
    updateInspector();
    return;
  }

  if (it.kind === "constellation") {
    if (state.constellationMode !== "all") setConstellationMode("all");
    state.followTarget = null; state.targetZoom = null;
    state.panX = 0; state.panY = 0;
    state.selectedKind = "constellation";
    state.selectedId = it.id;
    updateInspector();
    return;
  }
}

function toggleSearch(force) {
  state.searchOpen = typeof force === "boolean" ? force : !state.searchOpen;
  if (state.searchOpen && state.menuOpen) toggleMenu(false);
  if (searchPanel) searchPanel.classList.toggle("open", state.searchOpen);
  if (btnSearch) btnSearch.classList.toggle("active", state.searchOpen);
  if (state.searchOpen && searchInput) {
    renderSearchResults(searchInput.value);
    setTimeout(() => { searchInput.focus(); searchInput.select(); }, 20);
  }
}

if (btnSearch) btnSearch.addEventListener("click", () => toggleSearch());
if (searchClear) searchClear.addEventListener("click", () => {
  if (searchInput) { searchInput.value = ""; searchInput.focus(); }
  renderSearchResults("");
});
if (searchInput) {
  searchInput.addEventListener("input", e => renderSearchResults(e.target.value));
  searchInput.addEventListener("keydown", e => {
    if (e.key === "ArrowDown") { e.preventDefault(); setSearchActive(searchActiveIdx + 1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setSearchActive(searchActiveIdx - 1); }
    else if (e.key === "Enter") {
      e.preventDefault();
      if (searchMatches[searchActiveIdx]) selectSearchResult(searchMatches[searchActiveIdx]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      toggleSearch(false);
    }
  });
}


requestAnimationFrame(render);

if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

const aboutModal = document.getElementById("aboutModal");
const btnAbout = document.getElementById("btnAbout");
const btnCloseAbout = document.getElementById("btnCloseAbout");
function toggleAbout(open) {
  if (!aboutModal) return;
  const next = typeof open === "boolean" ? open : !aboutModal.classList.contains("open");
  aboutModal.classList.toggle("open", next);
  if (next) toggleMenu(false);
}
if (btnAbout) btnAbout.addEventListener("click", () => toggleAbout(true));
if (btnCloseAbout) btnCloseAbout.addEventListener("click", () => toggleAbout(false));
if (aboutModal) {
  aboutModal.addEventListener("click", e => {
    if (e.target === aboutModal) toggleAbout(false);
  });
}

function buildShareUrl() {
  const base = window.location.href.split("?")[0].split("#")[0];
  const p = new URLSearchParams();
  if (state.lang && state.lang !== "en") p.set("lang", state.lang);
  if (state.style !== "brass") p.set("style", state.style);
  const defApp = state.style === "atlas" ? "light" : "dark";
  if (state.appearance !== defApp) p.set("appearance", state.appearance);
  if (state.view !== "full") p.set("view", state.view);
  if (state.orbitMode !== "elliptic") p.set("orbit", state.orbitMode);
  if (state.frame !== "helio") p.set("frame", state.frame);
  if (state.planetShading !== "auto") p.set("shading", state.planetShading);
  if (!state.showTextures) p.set("textures", "0");
  if (state.trueSizes) p.set("trueSizes", "1");
  if (!state.showMinors) p.set("minors", "0");
  if (state.showMinorLabels) p.set("minorLabels", "1");
  if (state.showComets) p.set("comets", "1");
  if (state.showSwarm) {
    p.set("swarm", "1");
    const activeFams = ["mba", "tjn", "hld", "nea", "tno"].filter(k => state.swarmFamilies[k]);
    if (activeFams.length > 0 && activeFams.length < 5) p.set("families", activeFams.join(","));
  }
  if (!state.showOrbits) p.set("orbits", "0");
  if (!state.showTrails) p.set("trails", "0");
  if (state.labelMode !== "names") p.set("labels", state.labelMode);
  if (state.ringMode !== "planetary") p.set("ring", state.ringMode);
  if (!state.showZodiac) p.set("zodiac", "0");
  if (state.constellationMode !== "off") p.set("constellations", state.constellationMode);
  if (state.starMode !== "bright") p.set("stars", state.starMode);
  if (state.starMode === "full" && Math.abs(state.starMagLimit - 5.5) > 0.05) p.set("starMag", state.starMagLimit.toFixed(1));
  if (state.skyBright !== 100) p.set("skyBright", String(state.skyBright));
  if (state.showStarLabels) p.set("starLabels", "1");
  if (state.showMilkyWay) p.set("mw", "1");
  if (state.skyProj !== "stereo") p.set("skyProj", state.skyProj);
  if (state.skyProj === "ortho" && !state.fullGlobe) p.set("fullGlobe", "0");
  if (Math.round(state.tiltDeg) !== 0) p.set("tilt", String(Math.round(state.tiltDeg)));
  if (Math.round(state.yawDeg) !== 0) p.set("yaw", String(Math.round(state.yawDeg)));
  if (Math.abs(state.zoom - 1.0) > 0.02) {
    const zStr = state.zoom >= 100 ? String(Math.round(state.zoom)) : String(Math.round(state.zoom * 100) / 100);
    p.set("zoom", zStr);
  }
  if (state.followTarget) {
    const ft = state.followTarget;
    if (ft.kind === "body") p.set("follow", String(ft.id));
    else if (ft.kind === "moon") p.set("follow", "moon");
    else if (ft.kind === "sun") p.set("follow", "sun");
    else p.set("follow", ft.kind + ":" + ft.id);
  }
  if (!state.playing) p.set("play", "0");
  if (Math.abs(state.daysPerSec - 15) > 1e-6) p.set("speed", state.daysPerSec >= 1 || state.daysPerSec <= -1 ? String(Math.round(state.daysPerSec)) : state.daysPerSec.toPrecision(4));
  if (!state.playing || Math.abs(state.simTimeMs - Date.now()) > 86400000) {
    const d = new Date(state.simTimeMs);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    p.set("date", yyyy + "-" + mm + "-" + dd);
  }
  const qs = p.toString();
  return qs ? (base + "?" + qs) : base;
}

(function applyInitFollowAndZoom() {
  state.zoom = Math.max(minZoomForMode(), Math.min(maxZoomForMode(), state.zoom));
  const rawFollow = (urlParams.get("follow") || "").trim();
  if (!rawFollow) return;
  const low = rawFollow.toLowerCase();
  if (low === "sun") {
    startFollow("sun", "sun"); state.followGlide = 0;
  } else if (low === "moon") {
    startFollow("moon", "moon"); state.followGlide = 0;
  } else if (low.startsWith("submoon:")) {
    const id = low.slice(8);
    if (typeof PLANET_MOONS !== "undefined" && PLANET_MOONS.some(m => m.id === id)) {
      startFollow("submoon", id); state.followGlide = 0;
    }
  } else if (low.startsWith("swarm:")) {
    const idx = parseInt(low.slice(6), 10);
    if (typeof SWARM_COUNT !== "undefined" && !isNaN(idx) && idx >= 0 && idx < SWARM_COUNT) {
      if (!state.showSwarm) { state.showSwarm = true; syncSwarmUI(); }
      startFollow("swarm", idx); state.followGlide = 0;
    }
  } else {
    const id = low.startsWith("body:") ? low.slice(5) : low;
    const isPlanet = PLANETS.some(b => b.id === id);
    const isMinor = MINOR_BODIES.some(b => b.id === id);
    const isComet = typeof COMETS !== "undefined" && COMETS.some(b => b.id === id);
    if (isPlanet || isMinor || isComet) {
      if (isMinor && !state.showMinors) { state.showMinors = true; document.getElementById("swMinors").classList.add("on"); }
      if (isComet && !state.showComets) { state.showComets = true; document.getElementById("swComets").classList.add("on"); }
      startFollow("body", id); state.followGlide = 0;
    }
  }
})();

const btnCopyLink = document.getElementById("btnCopyLink");
let copyLinkTimer = null;
if (btnCopyLink) {
  btnCopyLink.addEventListener("click", () => {
    const url = buildShareUrl();
    const markCopied = () => {
      const lbl = document.getElementById("copyLinkLbl");
      const ico = document.getElementById("copyLinkIcon");
      btnCopyLink.classList.add("copied");
      if (lbl) lbl.textContent = t("copiedLink", "Link Copied");
      if (ico) ico.textContent = "✓";
      if (copyLinkTimer) clearTimeout(copyLinkTimer);
      copyLinkTimer = setTimeout(() => {
        btnCopyLink.classList.remove("copied");
        if (lbl) lbl.textContent = t("copyViewLink", "Copy View Link");
        if (ico) ico.textContent = "↗";
      }, 1800);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(markCopied).catch(() => {
        try {
          const ta = document.createElement("textarea");
          ta.value = url;
          ta.style.position = "fixed";
          ta.style.opacity = "0";
          document.body.appendChild(ta);
          ta.select();
          document.execCommand("copy");
          document.body.removeChild(ta);
          markCopied();
        } catch (e) {}
      });
    } else {
      try {
        const ta = document.createElement("textarea");
        ta.value = url;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
        markCopied();
      } catch (e) {}
    }
  });
}

const btnResetDefaults = document.getElementById("btnResetDefaults");
if (btnResetDefaults) {
  btnResetDefaults.addEventListener("click", () => {
    state.playing = true;
    state.daysPerSec = 15;
    state.view = "full";
    state.zoom = 1.0;
    state.panX = 0;
    state.panY = 0;
    state.followTarget = null;
    state.followGlide = 0;
    state.targetZoom = null;
    state.selectedKind = null;
    state.selectedId = null;
    state.showMinors = true;
    state.showMinorLabels = false;
    state.showComets = false;
    state.showSwarm = false;
    state.swarmFamilies = { mba: true, tjn: true, hld: true, nea: true, tno: true };
    state.showOrbits = true;
    state.showTrails = true;
    setRingMode("planetary");
    setSkyProj("stereo");
    state.showZodiac = true;
    state.showStarLabels = false;
    state.showMilkyWay = false;
    state.fullGlobe = true;
    state.trueSizes = false;
    state.skyBright = 100;
    lastFullStarMag = 5.5;
    applyTheme("brass", "dark");
    setOrbitMode("elliptic");
    setFrame("helio");
    setCamera(0, 0);
    setLabelMode("names");
    setPlanetShading("auto");
    state.showTextures = true;
    const swT = document.getElementById("swTextures"); if (swT) swT.classList.add("on");
    setConstellationMode("off");
    setStarMode("bright");
    syncSkyBrightUI();
    syncSwarmUI();
    ["chipMba", "chipTjn", "chipHld", "chipNea", "chipTno"].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.classList.add("on");
    });
    [
      ["swMinors", true], ["swMinorLabels", false], ["swComets", false],
      ["swOrbits", true], ["swTrails", true], ["swZodiac", true],
      ["swStarLabels", false], ["swMilkyWay", false], ["swFullGlobe", true],
      ["swTrueSizes", false]
    ].forEach(([id, on]) => {
      const el = document.getElementById(id);
      if (el) el.classList.toggle("on", on);
    });
    if (typeof speedSlider !== "undefined" && speedSlider) speedSlider.value = String(sliderIndexFromSpeed(15));
    syncSpeedLabel();
    syncPlayIcon();
    syncHeaderMode();
    updateInspector();
  });
}
