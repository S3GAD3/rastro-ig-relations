/* RASTRO IG-RELATIONS · service worker
 * Modelo de datos (chrome.storage.local):
 *   case_meta                 {caseRef, investigator, unit, notes, createdAt}
 *   settings                  {preserveAvatars, maxRecords}
 *   session                   {owner, relation, startedAt} | null   (captura abierta)
 *   captures                  {"owner|relation": estado de captura}
 *   targets                   {owner: datos del perfil objetivo}
 *   rows_<owner>|<rel>_<n>    bloques de filas capturadas
 *   notes                     {username: {tag, note, updatedAt}}
 *   log_meta / logc_<n>       registro de actividad en bloques de 500 (cadena de custodia, sin recorte)
 *   av_<username>             foto de perfil preservada (data URL)
 */
const VERSION = chrome.runtime.getManifest().version;
const DEFAULT_SETTINGS = { preserveAvatars: true, maxRecords: 10000 };
const LOG_CHUNK = 500;

/* ---------- Exclusión mutua para evitar carreras en lectura/escritura ---------- */
let chain = Promise.resolve();
function locked(fn) { const run = chain.then(fn, fn); chain = run.catch(() => {}); return run; }

const get = keys => chrome.storage.local.get(keys);
const set = obj => chrome.storage.local.set(obj);
const capKey = (owner, relation) => `${owner.toLowerCase()}|${relation}`;
const chunkKey = (key, n) => `rows_${key}_${String(n).padStart(5, "0")}`;
const logKey = n => `logc_${String(n).padStart(6, "0")}`;
const nowIso = () => new Date().toISOString();
// Lista de claves sin cargar los valores (las fotos preservadas pueden ocupar decenas de MB).
async function allKeys() { return chrome.storage.local.getKeys ? chrome.storage.local.getKeys() : Object.keys(await get(null)); }

/* ---------- Registro de actividad por bloques: añadir una entrada no reescribe todo el registro ---------- */
let logState = null;
async function loadLogState() {
  if (logState) return logState;
  const { log_meta, log } = await get(["log_meta", "log"]);
  if (log_meta) {
    const k = logKey(log_meta.n);
    logState = { n: log_meta.n, cur: (await get(k))[k] || [] };
  } else {
    // Migración del registro único de versiones anteriores
    const legacy = Array.isArray(log) ? log : [];
    const out = {}; let n = 0;
    for (let i = 0; i < legacy.length; i += LOG_CHUNK) out[logKey(n++)] = legacy.slice(i, i + LOG_CHUNK);
    n = Math.max(0, n - 1);
    logState = { n, cur: out[logKey(n)] || [] };
    await set({ ...out, log_meta: { n } });
    if (log) await chrome.storage.local.remove("log");
  }
  return logState;
}
async function addLog(action, detail = {}) {
  const s = await loadLogState();
  const entry = { ts: nowIso(), action, ...detail };
  if (s.cur.length >= LOG_CHUNK) { s.n += 1; s.cur = []; }
  s.cur.push(entry);
  await set({ [logKey(s.n)]: s.cur, log_meta: { n: s.n } });
}

async function getSettings() { const { settings } = await get("settings"); return { ...DEFAULT_SETTINGS, ...(settings || {}) }; }

/* ---------- Deduplicación en memoria (se reconstruye desde las filas si el service worker se reinicia) ---------- */
const seenCache = new Map();
async function getSeen(key, state) {
  let seen = seenCache.get(key);
  if (seen) return seen;
  const keys = state && Number.isInteger(state.nextChunk)
    ? Array.from({ length: state.nextChunk }, (_, i) => chunkKey(key, i))
    : (await allKeys()).filter(k => k.startsWith(`rows_${key}_`));
  const blocks = keys.length ? await get(keys) : {};
  seen = new Set();
  for (const rows of Object.values(blocks)) for (const r of rows || []) if (r?.username) seen.add(r.username.toLowerCase());
  seenCache.set(key, seen);
  return seen;
}

/* ---------- Migración desde v0.2 (listas sin perfil propietario) ---------- */
async function migrateLegacy() {
  const probe = await get(["state_followers", "state_following"]);
  if (!probe.state_followers && !probe.state_following) return;
  const all = await get(null);
  const captures = all.captures || {}, targets = all.targets || {};
  const removed = [];
  for (const relation of ["followers", "following"]) {
    const st = all[`state_${relation}`];
    const prefix = `data_${relation}_`;
    const chunkKeys = Object.keys(all).filter(k => k.startsWith(prefix)).sort();
    removed.push(`state_${relation}`, `seen_${relation}`, ...chunkKeys);
    if (!st) continue;
    let owner = "";
    try { owner = new URL(st.profileUrl).pathname.split("/").filter(Boolean)[0] || ""; } catch { /* sin URL */ }
    if (!/^[A-Za-z0-9._]{1,30}$/.test(owner)) owner = "perfil_v02";
    const rows = chunkKeys.flatMap(k => all[k] || []);
    const key = capKey(owner, relation);
    const out = {};
    for (let i = 0; i < rows.length; i += 500) out[chunkKey(key, i / 500)] = rows.slice(i, i + 500).map(r => ({ ...r, owner }));
    captures[key] = { owner, relation, status: st.status === "collecting" ? "paused" : (st.status || "completed"), count: rows.length, blocks: Object.keys(out).length,
      startedAt: st.startedAt, updatedAt: st.updatedAt, finishedAt: st.finishedAt, profileUrl: st.profileUrl, nextChunk: Math.ceil(rows.length / 500), maxRecords: DEFAULT_SETTINGS.maxRecords };
    targets[owner.toLowerCase()] = targets[owner.toLowerCase()] || { username: owner, profileUrl: `https://www.instagram.com/${owner}/` };
    await set(out);
  }
  await set({ captures, targets });
  await chrome.storage.local.remove(removed);
  await addLog("migracion", { detail: "Datos de la versión 0.2 migrados al modelo multi-objetivo." });
}

async function cleanupSeenKeys() {
  // Desde la 0.4 la deduplicación no usa claves seen_ (se reconstruye desde las filas).
  const old = (await allKeys()).filter(k => k.startsWith("seen_"));
  if (old.length) await chrome.storage.local.remove(old);
}

chrome.runtime.onInstalled.addListener(async () => {
  locked(async () => { await migrateLegacy(); await loadLogState(); await cleanupSeenKeys(); });
  // Las pestañas de Instagram abiertas antes de instalar/actualizar no tienen el script: se inyecta ahora.
  const tabs = await chrome.tabs.query({ url: "https://www.instagram.com/*" });
  for (const t of tabs) chrome.scripting.executeScript({ target: { tabId: t.id }, files: ["content.js"] }).catch(() => {});
});
chrome.runtime.onStartup.addListener(() => { locked(migrateLegacy); });

/* ---------- Atajos de teclado ---------- */
chrome.commands.onCommand.addListener(async command => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !/^https:\/\/www\.instagram\.com\//.test(tab.url || "")) return;
  const type = command === "capture-visible" ? "SHORTCUT_CAPTURE" : command === "toggle-panel" ? "TOGGLE_PANEL" : null;
  if (!type) return;
  try { await chrome.tabs.sendMessage(tab.id, { type }); }
  catch {
    // Pestaña sin script (abierta antes de instalar): se inyecta y se repite.
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] }).catch(() => {});
    setTimeout(() => chrome.tabs.sendMessage(tab.id, { type }).catch(() => {}), 300);
  }
});

/* ---------- Mensajería ---------- */
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message.type !== "string") return;
  const handler = HANDLERS[message.type];
  if (!handler) { sendResponse({ ok: false, error: "Solicitud desconocida" }); return; }
  locked(() => handler(message, sender))
    .then(result => sendResponse({ ok: true, ...(result || {}) }))
    .catch(error => sendResponse({ ok: false, error: error?.message || "Error interno" }));
  return true;
});

const HANDLERS = {
  async GET_STATUS() {
    const { session = null, captures = {}, case_meta = {}, targets = {} } = await get(["session", "captures", "case_meta", "targets"]);
    return { session, captures, caseMeta: case_meta, targets, settings: await getSettings(), version: VERSION };
  },

  async START_SESSION(msg) {
    const owner = validOwner(msg.owner), relation = validRelation(msg.relation);
    const key = capKey(owner, relation);
    const { captures = {}, targets = {} } = await get(["captures", "targets"]);
    const existing = captures[key];
    if (msg.replace && existing) await removeCapture(owner, relation, captures);
    const settings = await getSettings();
    const fresh = msg.replace || !existing;
    const base = fresh ? { count: 0, blocks: 0, nextChunk: 0, startedAt: nowIso() } : existing;
    captures[key] = { ...base, owner, relation, status: "collecting", profileUrl: `https://www.instagram.com/${owner}/`, maxRecords: settings.maxRecords, resumedAt: fresh ? undefined : nowIso(), updatedAt: nowIso(), note: undefined };
    const tk = owner.toLowerCase();
    if (msg.target) targets[tk] = { ...(targets[tk] || {}), ...sanitizeTarget(msg.target, owner, targets[tk]), observedAt: nowIso() };
    else targets[tk] = targets[tk] || { username: owner, profileUrl: `https://www.instagram.com/${owner}/` };
    // Solo una captura activa a la vez: las demás quedan en pausa.
    for (const [k, c] of Object.entries(captures)) if (k !== key && c.status === "collecting") c.status = "paused";
    if (settings.preserveAvatars && targets[tk]?.avatarUrl) queueAvatars([{ username: owner, avatarUrl: targets[tk].avatarUrl }], true);
    const session = { owner, relation, startedAt: nowIso() };
    await set({ captures, targets, session });
    await addLog(fresh ? "inicio_captura" : "reanudar_captura", { owner, relation, url: String(msg.url || ""), declared: targets[tk]?.[relation === "followers" ? "followersDeclared" : "followingDeclared"] ?? null, acumulados: captures[key].count });
    return { session, capture: captures[key] };
  },

  async APPEND(msg) {
    const owner = validOwner(msg.owner), relation = validRelation(msg.relation);
    const { session, captures = {} } = await get(["session", "captures"]);
    const key = capKey(owner, relation);
    const state = captures[key];
    if (!session || !state || session.owner.toLowerCase() !== owner.toLowerCase() || session.relation !== relation) {
      throw new Error(`No hay una captura abierta para @${owner} · ${relLabel(relation)}. Pulsa «Iniciar captura».`);
    }
    if (!Array.isArray(msg.rows)) throw new Error("Lote no válido");
    const seen = await getSeen(key, state);
    const fresh = [];
    let limitHit = false;
    for (const row of msg.rows) {
      const username = String(row?.username || "").trim();
      const lower = username.toLowerCase();
      if (!/^[A-Za-z0-9._]{1,30}$/.test(username) || seen.has(lower) || lower === owner.toLowerCase()) continue;
      if (state.count + fresh.length >= state.maxRecords) { limitHit = true; break; }
      seen.add(lower);
      fresh.push({
        username, owner, relation,
        displayName: String(row.displayName || "").slice(0, 150),
        verified: !!row.verified,
        avatarUrl: String(row.avatarUrl || "").slice(0, 2000),
        profileUrl: `https://www.instagram.com/${username}/`,
        capturedAt: nowIso(), position: state.count + fresh.length + 1
      });
    }
    const duplicates = msg.rows.length - fresh.length;
    if (fresh.length) {
      const dataKey = chunkKey(key, state.nextChunk || 0);
      Object.assign(state, { count: state.count + fresh.length, nextChunk: (state.nextChunk || 0) + 1, blocks: (state.blocks || 0) + 1, updatedAt: nowIso() });
      if (state.count >= state.maxRecords) state.note = `Límite preventivo de ${state.maxRecords.toLocaleString("es-ES")} perfiles alcanzado.`;
      try { await set({ [dataKey]: fresh, captures }); }
      catch (e) { for (const r of fresh) seen.delete(r.username.toLowerCase()); throw e; }
      await addLog("bloque", { owner, relation, nuevos: fresh.length, duplicados: duplicates, total: state.count, modo: msg.auto ? "auto" : "manual" });
      if ((await getSettings()).preserveAvatars) queueAvatars(fresh);
    }
    return { added: fresh.length, duplicates, count: state.count, limitReached: limitHit || state.count >= state.maxRecords };
  },

  async FINISH_SESSION() {
    const { session, captures = {} } = await get(["session", "captures"]);
    if (!session) return { finished: false };
    const key = capKey(session.owner, session.relation);
    if (captures[key]) Object.assign(captures[key], { status: "completed", finishedAt: nowIso() });
    await set({ captures, session: null });
    await addLog("fin_captura", { owner: session.owner, relation: session.relation, total: captures[key]?.count || 0 });
    return { finished: true, capture: captures[key] };
  },

  async DELETE_CAPTURE(msg) {
    const owner = validOwner(msg.owner), relation = validRelation(msg.relation);
    const { captures = {}, session, targets = {} } = await get(["captures", "session", "targets"]);
    const total = captures[capKey(owner, relation)]?.count || 0;
    await removeCapture(owner, relation, captures);
    const stillHas = Object.values(captures).some(c => c.owner.toLowerCase() === owner.toLowerCase());
    if (!stillHas) delete targets[owner.toLowerCase()];
    const out = { captures, targets };
    if (session && session.owner.toLowerCase() === owner.toLowerCase() && session.relation === relation) out.session = null;
    await set(out);
    await addLog("borrar_captura", { owner, relation, total });
    return {};
  },

  async CLEAR_ALL(msg) {
    const keep = k => k === "settings" || (msg.keepLog && (k === "log_meta" || k.startsWith("logc_") || k === "log")) || (msg.keepCase && k === "case_meta");
    await chrome.storage.local.remove((await allKeys()).filter(k => !keep(k)));
    seenCache.clear();
    avatarQueue.length = 0; avatarPending.clear();
    if (!msg.keepLog) logState = null;
    await addLog("borrado_total", { detail: "Datos locales eliminados por el usuario." });
    return {};
  },

  async SET_CASE(msg) {
    const { case_meta = {} } = await get("case_meta");
    const meta = { ...case_meta };
    for (const f of ["caseRef", "investigator", "unit", "notes"]) if (f in (msg.meta || {})) meta[f] = String(msg.meta[f] || "").slice(0, 500);
    meta.createdAt = meta.createdAt || nowIso();
    meta.updatedAt = nowIso();
    await set({ case_meta: meta });
    if (["caseRef", "investigator", "unit"].some(f => (case_meta[f] || "") !== (meta[f] || ""))) await addLog("datos_caso", { caseRef: meta.caseRef, investigator: meta.investigator, unit: meta.unit });
    return { caseMeta: meta };
  },

  async SET_SETTINGS(msg) {
    const settings = { ...(await getSettings()), ...(msg.settings || {}) };
    settings.maxRecords = Math.max(100, Math.min(100000, Number(settings.maxRecords) || DEFAULT_SETTINGS.maxRecords));
    settings.preserveAvatars = !!settings.preserveAvatars;
    await set({ settings });
    // El nuevo límite se aplica también a las capturas existentes.
    const { captures = {} } = await get("captures");
    for (const c of Object.values(captures)) { c.maxRecords = settings.maxRecords; if (c.count < c.maxRecords) delete c.note; }
    await set({ captures });
    return { settings };
  },

  async SET_NOTE(msg) {
    const { notes = {} } = await get("notes");
    const users = (Array.isArray(msg.usernames) ? msg.usernames : [msg.username]).map(u => String(u || "").toLowerCase()).filter(u => /^[a-z0-9._]{1,30}$/.test(u));
    for (const u of users) {
      const cur = { ...(notes[u] || {}) };
      if ("tag" in msg) cur.tag = String(msg.tag || "");
      if ("note" in msg) cur.note = String(msg.note || "").slice(0, 4000);
      cur.updatedAt = nowIso();
      if (!cur.tag && !cur.note) delete notes[u]; else notes[u] = cur;
    }
    await set({ notes });
    await addLog("anotacion", { perfiles: users.length > 5 ? `${users.slice(0, 5).join(", ")}… (+${users.length - 5})` : users.join(", "), tag: msg.tag, note: "note" in msg ? "(editada)" : undefined });
    return { notes };
  },

  async LOG(msg) { await addLog(String(msg.action || "evento").slice(0, 60), msg.detail && typeof msg.detail === "object" ? msg.detail : {}); return {}; },

  async IMPORT_CASE(msg) {
    const data = msg.data;
    if (!data || data.format !== "rastro-ig-relations-case") throw new Error("El archivo no es un caso de RASTRO IG-RELATIONS.");
    const { captures = {}, targets = {}, notes = {} } = await get(["captures", "targets", "notes"]);
    const settings = await getSettings();
    let imported = 0;
    for (const cap of data.captures || []) {
      const owner = validOwner(cap.owner), relation = validRelation(cap.relation);
      const key = capKey(owner, relation);
      const state = captures[key] || { owner, relation, count: 0, blocks: 0, nextChunk: 0, status: cap.status || "completed", startedAt: cap.startedAt, finishedAt: cap.finishedAt, profileUrl: `https://www.instagram.com/${owner}/`, maxRecords: settings.maxRecords };
      if (state.status === "collecting") state.status = "paused";
      const seen = await getSeen(key, captures[key] ? state : { nextChunk: 0 });
      const rows = [];
      for (const r of cap.rows || []) {
        const u = String(r?.username || "").trim(), l = u.toLowerCase();
        if (!/^[A-Za-z0-9._]{1,30}$/.test(u) || seen.has(l) || l === owner.toLowerCase()) continue;
        seen.add(l);
        rows.push({
          username: u, owner, relation,
          displayName: String(r.displayName || "").slice(0, 150), verified: !!r.verified,
          avatarUrl: String(r.avatarUrl || "").slice(0, 2000), profileUrl: `https://www.instagram.com/${u}/`,
          capturedAt: String(r.capturedAt || ""), position: Number(r.position) || state.count + rows.length + 1, imported: true
        });
      }
      for (let i = 0; i < rows.length; i += 500) {
        await set({ [chunkKey(key, state.nextChunk)]: rows.slice(i, i + 500) });
        state.nextChunk += 1; state.blocks += 1;
      }
      state.count += rows.length;
      imported += rows.length;
      captures[key] = state;
    }
    for (const [k, t] of Object.entries(data.targets || {})) { const lk = k.toLowerCase(); if (/^[a-z0-9._]{1,30}$/.test(lk)) targets[lk] = { ...t, ...(targets[lk] || {}) }; }
    for (const [k, n] of Object.entries(data.notes || {})) { const lk = k.toLowerCase(); if (/^[a-z0-9._]{1,30}$/.test(lk) && !notes[lk] && n && typeof n === "object") notes[lk] = { tag: String(n.tag || ""), note: String(n.note || "").slice(0, 4000), updatedAt: n.updatedAt }; }
    const out = { captures, targets, notes };
    if (data.caseMeta && !(await get("case_meta")).case_meta?.caseRef) out.case_meta = data.caseMeta;
    if (Array.isArray(data.avatars)) for (const [u, d] of data.avatars) if (/^[A-Za-z0-9._]{1,30}$/.test(String(u)) && typeof d === "string" && /^data:image\/(png|jpe?g|webp|gif);base64,/.test(d) && d.length < 400000) out[`av_${String(u).toLowerCase()}`] = d;
    await set(out);
    await addLog("importar_caso", { fichero: String(msg.fileName || ""), registros: imported, sha256: String(msg.sha256 || ""), origen: data.caseMeta?.caseRef || "" });
    return { imported };
  },

  async OPEN_PAGE(msg) {
    const page = ["graph.html", "results.html"].includes(msg.page) ? msg.page : "graph.html";
    await chrome.tabs.create({ url: chrome.runtime.getURL(page) + (typeof msg.hash === "string" ? "#" + msg.hash.slice(0, 200) : "") });
    return {};
  },

  async PRESERVE_AVATARS(msg) {
    const list = Array.isArray(msg.rows) ? msg.rows : [];
    queueAvatars(list);
    return { queued: list.length };
  }
};

async function removeCapture(owner, relation, captures) {
  const key = capKey(owner, relation);
  const keys = (await allKeys()).filter(k => k.startsWith(`rows_${key}_`) || k === `seen_${key}`);
  if (keys.length) await chrome.storage.local.remove(keys);
  seenCache.delete(key);
  delete captures[key];
}

function sanitizeTarget(t, owner, prev = {}) {
  const num = v => (v !== null && v !== "" && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : null);
  const keep = (v, old) => (v === null || v === "" ? (old ?? v) : v);   // no pisar datos buenos con lecturas vacías
  return {
    username: owner,
    displayName: keep(String(t.displayName || "").slice(0, 150), prev.displayName),
    avatarUrl: keep(String(t.avatarUrl || "").slice(0, 2000), prev.avatarUrl),
    bio: keep(String(t.bio || "").slice(0, 1000), prev.bio),
    followersDeclared: keep(num(t.followersDeclared), prev.followersDeclared),
    followingDeclared: keep(num(t.followingDeclared), prev.followingDeclared),
    postsDeclared: keep(num(t.postsDeclared), prev.postsDeclared),
    isPrivate: !!t.isPrivate,
    verified: !!t.verified || !!prev.verified,
    profileUrl: `https://www.instagram.com/${owner}/`
  };
}

/* ---------- Preservación de fotos de perfil (las URL del CDN caducan) ---------- */
const avatarQueue = [], avatarPending = new Set();
let avatarWorkers = 0;
function queueAvatars(rows, priority = false) {
  for (const r of rows) {
    const u = String(r?.username || "").toLowerCase();
    if (!u || avatarPending.has(u) || !/^https:\/\/[^/]*(cdninstagram\.com|fbcdn\.net)\//.test(r.avatarUrl || "")) continue;
    avatarPending.add(u);
    avatarQueue[priority ? "unshift" : "push"]({ username: u, url: r.avatarUrl });
  }
  while (avatarWorkers < 4 && avatarQueue.length) { avatarWorkers += 1; avatarWorker().finally(() => { avatarWorkers -= 1; }); }
}
async function avatarWorker() {
  while (avatarQueue.length) {
    const batch = avatarQueue.splice(0, 8);
    const have = await get(batch.map(b => `av_${b.username}`));
    const out = {};
    for (const { username, url } of batch) {
      const key = `av_${username}`;
      if (have[key]) { avatarPending.delete(username); continue; }
      try {
        const res = await fetch(url, { credentials: "omit" });
        if (!res.ok) continue;
        const blob = await res.blob();
        if (!blob.type.startsWith("image/") || blob.size > 250000) continue;
        const buf = new Uint8Array(await blob.arrayBuffer());
        let bin = ""; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
        out[key] = `data:${blob.type};base64,${btoa(bin)}`;
      } catch { /* URL caducada o sin red: se ignora */ }
      finally { avatarPending.delete(username); }
      await new Promise(r => setTimeout(r, 60));
    }
    // Escritura agrupada: menos eventos de cambio para la tabla y el grafo.
    if (Object.keys(out).length) await set(out);
  }
}

function validRelation(v) { if (v !== "followers" && v !== "following") throw new Error("Tipo de lista no válido"); return v; }
function validOwner(v) { const s = String(v || "").trim().replace(/^@/, ""); if (!/^[A-Za-z0-9._]{1,30}$/.test(s)) throw new Error("Perfil objetivo no válido"); return s; }
function relLabel(r) { return r === "followers" ? "Seguidores" : "Seguidos"; }
