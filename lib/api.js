// © France Student — Client de l'API France Student pour l'extension Chrome.
// Auth : le navigateur est déjà connecté à ia.francestudent.org ; on échange le cookie de session
// contre un jeton d'accès court (GET /api/auth/api-token), comme le client de bureau.
// Jamais de mot de passe stocké. Jeton manuel possible en secours (réglages).

export const DEFAULT_API = "https://api.francestudent.org";
export const WEB_ORIGIN = "https://ia.francestudent.org";

export class ApiError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

let tokenCache = null; // { token, exp } (secondes)

const num = (v) => {
  if (typeof v === "number" && v > 0) return Math.floor(v);
  if (typeof v === "string" && /^\d+$/.test(v.trim())) return parseInt(v, 10);
  return null;
};

/** Extrait { token, exp } d'une réponse /api/auth/api-token (même logique que le client de bureau). */
export function parseTokenJson(j, now = Date.now() / 1000) {
  const token = typeof j?.accessToken === "string" ? j.accessToken.trim() : "";
  if (!token) return null;
  let exp = num(j.expiresAt);
  if (exp && exp > 1e12) exp = Math.floor(exp / 1000);
  if (!exp || exp <= now) {
    const inN = num(j.expiresIn);
    exp = inN ? now + inN : now + 300;
  }
  return { token, exp };
}

async function opts() {
  return chrome.storage.local.get({ apiBase: DEFAULT_API, manualToken: "" });
}

export async function getToken(force = false) {
  const { manualToken } = await opts();
  if (manualToken && manualToken.trim()) return manualToken.replace(/^Bearer\s+/i, "").trim();
  const now = Date.now() / 1000;
  if (!force && tokenCache && tokenCache.exp - 30 > now) return tokenCache.token;
  let r;
  try {
    r = await fetch(`${WEB_ORIGIN}/api/auth/api-token`, {
      credentials: "include",
      headers: { Accept: "application/json" },
    });
  } catch (_) {
    throw new ApiError(0, "Réseau indisponible : impossible de joindre France Student.");
  }
  if (r.status === 401 || r.status === 403) throw new ApiError(401, "Non connecté à France Student.");
  if (!r.ok) throw new ApiError(r.status, `France Student a répondu HTTP ${r.status} (jeton d'accès).`);
  const j = await r.json().catch(() => null);
  const t = parseTokenJson(j, now);
  if (!t) throw new ApiError(401, "Non connecté à France Student.");
  tokenCache = t;
  return t.token;
}

/** Nom affiché de l'utilisateur : session web (next-auth), sinon contenu du jeton. Chaîne vide si inconnu. */
export async function getUserName() {
  try {
    const r = await fetch(`${WEB_ORIGIN}/api/auth/session`, { credentials: "include", headers: { Accept: "application/json" } });
    if (r.ok) {
      const j = await r.json();
      if (j?.user?.name) return String(j.user.name);
    }
  } catch (_) { /* on essaie le jeton */ }
  try {
    const part = (await getToken()).split(".")[1];
    if (part) {
      const j = JSON.parse(decodeURIComponent(escape(atob(part.replace(/-/g, "+").replace(/_/g, "/")))));
      if (j?.name) return String(j.name);
    }
  } catch (_) { /* jeton opaque */ }
  return "";
}

/** Prénom depuis un nom complet ; vide si c'est une adresse e-mail ou rien. */
export function firstName(full) {
  const n = String(full || "").trim();
  if (!n || n.includes("@")) return "";
  const f = n.split(/\s+/)[0];
  return f.charAt(0).toUpperCase() + f.slice(1);
}

export function forgetToken() {
  tokenCache = null;
}

async function raw(path, init = {}, retry = true) {
  const { apiBase } = await opts();
  const token = await getToken(!retry);
  const headers = { Authorization: `Bearer ${token}`, ...(init.headers || {}) };
  let res;
  try {
    res = await fetch(`${(apiBase || DEFAULT_API).replace(/\/$/, "")}${path}`, { ...init, headers });
  } catch (e) {
    if (e?.name === "AbortError") throw e;
    throw new ApiError(0, "Réseau indisponible : impossible de joindre l'API France Student.");
  }
  if (res.status === 401 && retry) {
    forgetToken();
    return raw(path, init, false);
  }
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    let code;
    try {
      const j = await res.json();
      msg = j.message || j.error || msg;
      code = j.code;
    } catch (_) {
      /* corps non JSON */
    }
    throw new ApiError(res.status, msg, code);
  }
  return res;
}

export async function getJson(path) {
  return (await raw(path, { headers: { Accept: "application/json" } })).json();
}

export async function sendJson(method, path, body) {
  const res = await raw(path, {
    method,
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
  return res.json().catch(() => ({}));
}

export const listAgents = () => getJson("/chats/agents");
export const listChats = (limit = 30) => getJson(`/chats?limit=${limit}`);
export const getChat = (id) => getJson(`/chats/${encodeURIComponent(id)}`);
export async function deleteChat(id) {
  await raw(`/chats/${encodeURIComponent(id)}`, { method: "DELETE" });
}
export const getInstructions = () => getJson("/user/instructions");

export async function cancelStream(chatId) {
  try {
    await raw(`/chats/${encodeURIComponent(chatId)}/stream/cancel`, { method: "POST" });
  } catch (_) {
    /* idempotent, on ignore */
  }
}

/** Ouvre un flux SSE (nouveau chat si chatId absent). `body` suit ChatCreateDto / ChatMessageRequestDto. */
export async function chatStream(chatId, body, signal) {
  const path = chatId ? `/chats/${encodeURIComponent(chatId)}` : "/chats/stream";
  return raw(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
    body: JSON.stringify(body),
    signal,
  });
}

/** Découpe un flux SSE en évènements { type, data }. Les lignes de commentaire (keepalive) sont ignorées. */
export function parseSseBlock(block) {
  let event = "";
  const data = [];
  for (const line of block.split("\n")) {
    if (!line || line.startsWith(":")) continue;
    if (line.startsWith("event:")) event = line.slice(6).trim();
    else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
  }
  if (!data.length) return null;
  let json;
  try {
    json = JSON.parse(data.join("\n"));
  } catch (_) {
    return null;
  }
  return { type: event || json.type || "", data: json };
}

export async function* sseEvents(res) {
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true }).replace(/\r\n/g, "\n");
    let i;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const ev = parseSseBlock(buf.slice(0, i));
      buf = buf.slice(i + 2);
      if (ev) yield ev;
    }
  }
  if (buf.trim()) {
    const ev = parseSseBlock(buf);
    if (ev) yield ev;
  }
}

// ---------- Instructions personnalisées : bloc balisé (comme le client de bureau) ----------

export const BLOCK_BEGIN = "<<<FSNAV:AUTO:v1>>>";
export const BLOCK_END = "<<<FSNAV:END:v1>>>";
const API_LIMIT = 10000;

export function stripBlock(text) {
  let out = "";
  let rest = text || "";
  for (;;) {
    const a = rest.indexOf(BLOCK_BEGIN);
    if (a < 0) return (out + rest).trimEnd();
    out += rest.slice(0, a);
    const b = rest.indexOf(BLOCK_END, a);
    if (b < 0) return out.trimEnd(); // bloc tronqué : retiré jusqu'à la fin
    rest = rest.slice(b + BLOCK_END.length);
  }
}

export function withBlock(text, block) {
  const base = stripBlock(text);
  const full = `${base ? base + "\n\n" : ""}${BLOCK_BEGIN}\n${block}\n${BLOCK_END}`;
  if (full.length > API_LIMIT) throw new ApiError(0, "Tes instructions personnalisées sont trop longues pour ajouter le bloc navigateur.");
  return full;
}

export async function syncInstructionBlock(block /* string | null */) {
  const cur = await getInstructions();
  const next = block ? withBlock(cur.customInstructions || "", block) : stripBlock(cur.customInstructions || "");
  if (next === (cur.customInstructions || "")) return;
  await sendJson("PATCH", "/user/instructions", { customInstructions: next });
}
