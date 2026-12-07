// © France Student — Outils développeur du navigateur pour le mode agent (console, réseau, JavaScript).
// Utilise chrome.debugger (protocole DevTools). Chrome affiche une bannière tant que l'agent est attaché.

const VERSION = "1.3";
const MAX_LOG = 300;
const sessions = new Map(); // tabId -> { logs: [], net: [], byId: Map }
let listening = false;

const cut = (s, n) => (String(s).length > n ? `${String(s).slice(0, n)}…` : String(s));
const push = (arr, item) => { arr.push(item); if (arr.length > MAX_LOG) arr.shift(); };

function fmtArg(a) {
  if (!a) return "";
  if (a.value !== undefined) return typeof a.value === "string" ? a.value : JSON.stringify(a.value);
  return a.description || a.unserializableValue || a.type || "";
}

function onEvent(src, method, p) {
  const s = sessions.get(src.tabId);
  if (!s) return;
  const now = Date.now();
  switch (method) {
    case "Runtime.consoleAPICalled":
      push(s.logs, { t: now, level: p.type, text: cut(p.args.map(fmtArg).join(" "), 600) });
      break;
    case "Runtime.exceptionThrown":
      push(s.logs, { t: now, level: "exception", text: cut(p.exceptionDetails?.exception?.description || p.exceptionDetails?.text || "Exception", 600) });
      break;
    case "Log.entryAdded":
      push(s.logs, { t: now, level: p.entry.level, text: cut(`${p.entry.text}${p.entry.url ? ` (${p.entry.url})` : ""}`, 600) });
      break;
    case "Network.requestWillBeSent": {
      const rec = { id: ++s.n, requestId: p.requestId, method: p.request.method, url: p.request.url, type: p.type || "", status: null, mime: "", error: "", t0: p.timestamp };
      push(s.net, rec);
      s.byId.set(p.requestId, rec);
      break;
    }
    case "Network.responseReceived": {
      const r = s.byId.get(p.requestId);
      if (r) { r.status = p.response.status; r.mime = p.response.mimeType || ""; }
      break;
    }
    case "Network.loadingFinished": {
      const r = s.byId.get(p.requestId);
      if (r) r.ms = Math.round((p.timestamp - r.t0) * 1000);
      break;
    }
    case "Network.loadingFailed": {
      const r = s.byId.get(p.requestId);
      if (r) r.error = p.errorText || "échec";
      break;
    }
    default:
  }
}

export async function hasPermission() {
  try { return !!chrome.debugger && (await chrome.permissions.contains({ permissions: ["debugger"] })); } catch (_) { return false; }
}

export const send = (tabId, method, params = {}) => chrome.debugger.sendCommand({ tabId }, method, params);

/** Attache le débogueur à l'onglet (une seule fois) et commence à enregistrer console et réseau. */
export async function ensure(tabId) {
  if (sessions.has(tabId)) return;
  if (!(await hasPermission())) throw new Error("Permission « débogueur » non accordée : désactive puis réactive Agent pour l'accepter.");
  if (!listening) {
    chrome.debugger.onEvent.addListener(onEvent);
    chrome.debugger.onDetach.addListener((src) => sessions.delete(src.tabId));
    listening = true;
  }
  try {
    await chrome.debugger.attach({ tabId }, VERSION);
  } catch (e) {
    throw new Error(`Impossible d'attacher le débogueur à cet onglet (${e.message}). Ferme les outils développeur de cet onglet puis réessaie.`);
  }
  sessions.set(tabId, { logs: [], net: [], byId: new Map(), n: 0 });
  for (const m of ["Runtime.enable", "Log.enable", "Network.enable", "Page.enable"]) await send(tabId, m).catch(() => {});
}

export async function detachAll() {
  const ids = [...sessions.keys()];
  sessions.clear();
  await Promise.all(ids.map((tabId) => chrome.debugger.detach({ tabId }).catch(() => {})));
}

const hhmmss = (t) => new Date(t).toLocaleTimeString("fr-FR");

export function formatConsole(tabId, { limit = 40, level = "", pattern = "", clear = false } = {}) {
  const s = sessions.get(tabId);
  let rows = s ? s.logs : [];
  if (pattern) { let re; try { re = new RegExp(pattern, "i"); } catch (_) { re = null; } if (re) rows = rows.filter((r) => re.test(r.text)); }
  if (clear && s) setTimeout(() => { s.logs = []; }, 0);
  if (level) rows = rows.filter((r) => r.level === level || (level === "error" && r.level === "exception"));
  rows = rows.slice(-Math.min(Math.max(Number(limit) || 40, 1), 200));
  if (!rows.length) return "Console vide (aucun message depuis que l'agent est attaché à l'onglet).";
  return rows.map((r) => `${hhmmss(r.t)} [${r.level}] ${r.text}`).join("\n");
}

export function formatNetwork(tabId, { limit = 40, filter = "", urlPattern = "", failedOnly = false, clear = false } = {}) {
  const s = sessions.get(tabId);
  let rows = s ? s.net : [];
  filter = filter || urlPattern;
  if (clear && s) setTimeout(() => { s.net = []; s.byId.clear(); }, 0);
  if (filter) rows = rows.filter((r) => r.url.toLowerCase().includes(String(filter).toLowerCase()));
  if (failedOnly) rows = rows.filter((r) => r.error || (r.status && r.status >= 400));
  rows = rows.slice(-Math.min(Math.max(Number(limit) || 40, 1), 200));
  if (!rows.length) return "Aucune requête réseau enregistrée (depuis que l'agent est attaché à l'onglet).";
  return rows.map((r) => `#${r.id} ${r.method} ${r.status ?? "…"} ${r.type} ${cut(r.url, 160)}${r.ms != null ? ` ${r.ms}ms` : ""}${r.error ? ` ERREUR ${r.error}` : ""}`).join("\n");
}

export async function responseBody(tabId, id) {
  const s = sessions.get(tabId);
  const rec = s?.net.find((r) => r.id === Number(id));
  if (!rec) throw new Error(`Requête #${id} introuvable (voir fsbrowser network).`);
  const r = await send(tabId, "Network.getResponseBody", { requestId: rec.requestId });
  const body = r.base64Encoded ? "(contenu binaire non affiché)" : r.body;
  return `#${rec.id} ${rec.method} ${rec.url} → ${rec.status}\n${cut(body, 12000)}`;
}

export async function evaluate(tabId, code) {
  const r = await send(tabId, "Runtime.evaluate", { expression: String(code), returnByValue: true, awaitPromise: true, userGesture: true, timeout: 10000 });
  if (r.exceptionDetails) throw new Error(cut(r.exceptionDetails.exception?.description || r.exceptionDetails.text || "Exception JavaScript", 800));
  const v = r.result;
  if (v.type === "undefined") return "undefined";
  const out = v.value !== undefined ? (typeof v.value === "string" ? v.value : JSON.stringify(v.value)) : (v.description || v.type);
  return cut(out, 12000);
}

// ---------- Vue et entrées « comme un humain » (captures, souris, clavier) ----------

async function metrics(tabId) {
  const m = await send(tabId, "Page.getLayoutMetrics");
  const v = m.cssVisualViewport || m.visualViewport;
  return { w: Math.round(v.clientWidth), h: Math.round(v.clientHeight), px: v.pageX || 0, py: v.pageY || 0 };
}

/** Capture JPEG de l'onglet (même s'il est en arrière-plan). 1 pixel d'image = 1 pixel CSS : les coordonnées lues sur l'image servent directement aux clics. */
export async function screenshot(tabId, region = null) {
  const m = await metrics(tabId);
  let x = 0, y = 0, w = m.w, h = m.h, scale = 1;
  if (region) {
    x = Math.max(0, Number(region.x) || 0); y = Math.max(0, Number(region.y) || 0);
    w = Math.min(m.w - x, Number(region.w) || m.w); h = Math.min(m.h - y, Number(region.h) || m.h);
    scale = Math.min(4, Math.max(1, 1000 / Math.max(w, 1)));
  }
  const r = await send(tabId, "Page.captureScreenshot", { format: "jpeg", quality: 80, clip: { x: m.px + x, y: m.py + y, width: w, height: h, scale }, fromSurface: true });
  const bin = atob(r.data);
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return { blob: new Blob([u8], { type: "image/jpeg" }), width: Math.round(w), height: Math.round(h) };
}

const BTN = { left: "left", right: "right" };
const mouse = (tabId, p) => send(tabId, "Input.dispatchMouseEvent", { button: "none", clickCount: 0, ...p });

export async function click(tabId, x, y, { button = "left", count = 1 } = {}) {
  const b = BTN[button] || "left";
  await mouse(tabId, { type: "mouseMoved", x, y });
  for (let i = 1; i <= count; i++) {
    await mouse(tabId, { type: "mousePressed", x, y, button: b, buttons: b === "right" ? 2 : 1, clickCount: i });
    await mouse(tabId, { type: "mouseReleased", x, y, button: b, buttons: 0, clickCount: i });
  }
}

export const hover = (tabId, x, y) => mouse(tabId, { type: "mouseMoved", x, y });

export async function drag(tabId, x, y, toX, toY) {
  await mouse(tabId, { type: "mouseMoved", x, y });
  await mouse(tabId, { type: "mousePressed", x, y, button: "left", buttons: 1, clickCount: 1 });
  const steps = 8;
  for (let i = 1; i <= steps; i++) await mouse(tabId, { type: "mouseMoved", x: x + ((toX - x) * i) / steps, y: y + ((toY - y) * i) / steps, buttons: 1 });
  await mouse(tabId, { type: "mouseReleased", x: toX, y: toY, button: "left", buttons: 0, clickCount: 1 });
}

export async function wheel(tabId, x, y, dx, dy) {
  await send(tabId, "Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX: dx, deltaY: dy });
}

export const insertText = (tabId, text) => send(tabId, "Input.insertText", { text: String(text) });

const KEYS = {
  enter: ["Enter", "Enter", 13], return: ["Enter", "Enter", 13], tab: ["Tab", "Tab", 9], escape: ["Escape", "Escape", 27], esc: ["Escape", "Escape", 27],
  backspace: ["Backspace", "Backspace", 8], delete: ["Delete", "Delete", 46], space: [" ", "Space", 32],
  arrowup: ["ArrowUp", "ArrowUp", 38], up: ["ArrowUp", "ArrowUp", 38], arrowdown: ["ArrowDown", "ArrowDown", 40], down: ["ArrowDown", "ArrowDown", 40],
  arrowleft: ["ArrowLeft", "ArrowLeft", 37], left: ["ArrowLeft", "ArrowLeft", 37], arrowright: ["ArrowRight", "ArrowRight", 39], right: ["ArrowRight", "ArrowRight", 39],
  home: ["Home", "Home", 36], end: ["End", "End", 35], pageup: ["PageUp", "PageUp", 33], pagedown: ["PageDown", "PageDown", 34],
};
const MODS = { alt: 1, ctrl: 2, control: 2, cmd: 4, meta: 4, shift: 8 };

/** Touches séparées par des espaces ; combinaisons avec « + » (ex. « ctrl+a Backspace »). */
export async function keys(tabId, spec) {
  for (const combo of String(spec).trim().split(/\s+/)) {
    const parts = combo.split("+");
    const main = parts.pop();
    let mod = 0;
    for (const p of parts) mod |= MODS[p.toLowerCase()] || 0;
    const k = KEYS[main.toLowerCase()];
    const key = k ? k[0] : main;
    const code = k ? k[1] : /^[a-z]$/i.test(main) ? `Key${main.toUpperCase()}` : /^\d$/.test(main) ? `Digit${main}` : main;
    const vk = k ? k[2] : main.length === 1 ? main.toUpperCase().charCodeAt(0) : 0;
    const text = !(mod & 6) && (main.length === 1 || key === "Enter" || key === " ") ? (key === "Enter" ? "\r" : key) : undefined;
    await send(tabId, "Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", key, code, windowsVirtualKeyCode: vk, modifiers: mod, text });
    await send(tabId, "Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode: vk, modifiers: mod });
  }
}
