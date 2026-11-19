/* RASTRO IG-RELATIONS · service worker
 * Modelo de datos (chrome.storage.local):
 *   case_meta                 {caseRef, investigator, unit, notes, createdAt}
 *   settings                  {preserveAvatars, maxRecords}
 *   session                   {owner, relation, startedAt} | null   (captura abierta)
 *   captures                  {"owner|relation": estado de captura}
 *   targets                   {owner: datos del perfil objetivo}
 *   rows_<owner>|<rel>_<n>    bloques de filas capturadas
 *   seen_<owner>|<rel>        usernames ya guardados (deduplicación)
 *   notes                     {username: {tag, note, updatedAt}}
 *   log                       registro de actividad (cadena de custodia)
 *   av_<username>             foto de perfil preservada (data URL)
 */
const VERSION = chrome.runtime.getManifest().version;
const DEFAULT_SETTINGS = { preserveAvatars: true, maxRecords: 10000 };
const LOG_MAX = 20000;

/* ---------- Exclusión mutua para evitar carreras en lectura/escritura ---------- */
let chain = Promise.resolve();
function locked(fn) { const run = chain.then(fn, fn); chain = run.catch(() => {}); return run; }

const get = keys => chrome.storage.local.get(keys);
const set = obj => chrome.storage.local.set(obj);
const capKey = (owner, relation) => `${owner.toLowerCase()}|${relation}`;
const nowIso = () => new Date().toISOString();

async function addLog(action, detail = {}) {
  const { log = [] } = await get("log");
  log.push({ ts: nowIso(), action, ...detail });
  if (log.length > LOG_MAX) log.splice(0, log.length - LOG_MAX);
  await set({ log });
}

async function getSettings() { const { settings } = await get("settings"); return { ...DEFAULT_SETTINGS, ...(settings || {}) }; }

/* ---------- Migración desde v0.2 (listas sin perfil propietario) ---------- */
async function migrateLegacy() {
  const all = await get(null);
  if (!all.state_followers && !all.state_following) return;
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
    for (let i = 0; i < rows.length; i += 500) out[`rows_${key}_${String(i / 500).padStart(5, "0")}`] = rows.slice(i, i + 500).map(r => ({ ...r, owner }));
    out[`seen_${key}`] = rows.map(r => r.username.toLowerCase());
    captures[key] = { owner, relation, status: st.status === "collecting" ? "paused" : (st.status || "completed"), count: rows.length, blocks: Object.keys(out).length - 1,
      startedAt: st.startedAt, updatedAt: st.updatedAt, finishedAt: st.finishedAt, profileUrl: st.profileUrl, nextChunk: Math.ceil(rows.length / 500) };
    targets[owner.toLowerCase()] = targets[owner.toLowerCase()] || { username: owner, profileUrl: `https://www.instagram.com/${owner}/` };
    await set(out);
  }
  await set({ captures, targets });
  await chrome.storage.local.remove(removed);
  await addLog("migracion", { detail: "Datos de la versión 0.2 migrados al modelo multi-objetivo." });
}

chrome.runtime.onInstalled.addListener(async () => {
  locked(migrateLegacy);
  // Las pestañas de Instagram abiertas antes de instalar/actualizar no tienen el script: se inyecta ahora.
  const tabs = await chrome.tabs.query({ url: "https://www.instagram.com/*" });
  for (const t of tabs) chrome.scripting.executeScript({ target: { tabId: t.id }, files: ["content.js"] }).catch(() => {});
});
chrome.runtime.onStartup.addListener(() => { locked(migrateLegacy); });

/* ---------- Atajos de teclado ---------- */
chrome.commands.onCommand.addListener(async command => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !/^https:\/\/www\.instagram\.com\//.test(tab.url || "")) return;
  const type = command === "capture-visible" ? "CAPTURE_VISIBLE" : command === "toggle-panel" ? "TOGGLE_PANEL" : null;
  if (type) chrome.tabs.sendMessage(tab.id, { type }).catch(() => {});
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
    await migrateLegacy();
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
    const base = msg.replace || !existing ? { count: 0, blocks: 0, nextChunk: 0, startedAt: nowIso() } : existing;
    captures[key] = { ...base, owner, relation, status: "collecting", profileUrl: `https://www.instagram.com/${owner}/`, maxRecords: settings.maxRecords, resumedAt: existing && !msg.replace ? nowIso() : undefined, updatedAt: nowIso() };
    if (msg.target) targets[owner.toLowerCase()] = { ...(targets[owner.toLowerCase()] || {}), ...sanitizeTarget(msg.target, owner), observedAt: nowIso() };
    else targets[owner.toLowerCase()] = targets[owner.toLowerCase()] || { username: owner, profileUrl: `https://www.instagram.com/${owner}/` };
    // Cierra cualquier otra sesión abierta: solo una captura activa a la vez.
    for (const [k, c] of Object.entries(captures)) if (k !== key && c.status === "collecting") c.status = "paused";
    if ((await getSettings()).preserveAvatars && targets[owner.toLowerCase()]?.avatarUrl) queueAvatars([{ username: owner, avatarUrl: targets[owner.toLowerCase()].avatarUrl }]);
    const session = { owner, relation, startedAt: nowIso() };
    await set({ captures, targets, session });
    await addLog(msg.replace || !existing ? "inicio_captura" : "reanudar_captura", { owner, relation, url: String(msg.url || ""), declared: targets[owner.toLowerCase()]?.[relation === "followers" ? "followersDeclared" : "followingDeclared"] ?? null, acumulados: captures[key].count });
    return { session, capture: captures[key] };
  },

  async APPEND(msg) {
    const owner = validOwner(msg.owner), relation = validRelation(msg.relation);
    const { session, captures = {} } = await get(["session", "captures"]);
    if (!session || session.owner.toLowerCase() !== owner.toLowerCase() || session.relation !== relation) {
      throw new Error(`No hay una captura abierta para @${owner} · ${relLabel(relation)}. Pulsa «Iniciar captura».`);
    }
    if (!Array.isArray(msg.rows)) throw new Error("Lote no válido");
    const key = capKey(owner, relation);
    const state = captures[key];
    const seenKey = `seen_${key}`;
    const seen = new Set((await get(seenKey))[seenKey] || []);
    const fresh = [];
    for (const row of msg.rows) {
      const username = String(row?.username || "").trim();
      const lower = username.toLowerCase();
      if (!/^[A-Za-z0-9._]{1,30}$/.test(username) || seen.has(lower) || lower === owner.toLowerCase()) continue;
      if (state.count + fresh.length >= state.maxRecords) break;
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
      const dataKey = `rows_${key}_${String(state.nextChunk || 0).padStart(5, "0")}`;
      Object.assign(state, { count: state.count + fresh.length, nextChunk: (state.nextChunk || 0) + 1, blocks: (state.blocks || 0) + 1, updatedAt: nowIso() });
      if (state.count >= state.maxRecords) state.note = `Límite preventivo de ${state.maxRecords.toLocaleString("es-ES")} perfiles alcanzado.`;
      await set({ [dataKey]: fresh, [seenKey]: [...seen], captures });
      await addLog("bloque", { owner, relation, nuevos: fresh.length, duplicados: duplicates, total: state.count, modo: msg.auto ? "auto" : "manual" });
      const settings = await getSettings();
      if (settings.preserveAvatars) queueAvatars(fresh);
    }
    return { added: fresh.length, duplicates, count: state.count, limitReached: state.count >= state.maxRecords };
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
    const all = await get(null);
    const keep = new Set(["settings"]);
    if (msg.keepLog) keep.add("log");
    if (msg.keepCase) keep.add("case_meta");
    await chrome.storage.local.remove(Object.keys(all).filter(k => !keep.has(k)));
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
    if (JSON.stringify([case_meta.caseRef, case_meta.investigator]) !== JSON.stringify([meta.caseRef, meta.investigator])) await addLog("datos_caso", { caseRef: meta.caseRef, investigator: meta.investigator });
    return { caseMeta: meta };
  },

  async SET_SETTINGS(msg) {
    const settings = { ...(await getSettings()), ...(msg.settings || {}) };
    settings.maxRecords = Math.max(100, Math.min(100000, Number(settings.maxRecords) || DEFAULT_SETTINGS.maxRecords));
    await set({ settings });
    return { settings };
  },

  async SET_NOTE(msg) {
    const { notes = {} } = await get("notes");
    const users = (Array.isArray(msg.usernames) ? msg.usernames : [msg.username]).map(u => String(u || "").toLowerCase()).filter(Boolean);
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

  async LOG(msg) { await addLog(String(msg.action || "evento"), msg.detail || {}); return {}; },

  async IMPORT_CASE(msg) {
    const data = msg.data;
    if (!data || data.format !== "rastro-ig-relations-case") throw new Error("El archivo no es un caso de RASTRO IG-RELATIONS.");
    const { captures = {}, targets = {}, notes = {}, log = [] } = await get(["captures", "targets", "notes", "log"]);
    let imported = 0;
    for (const cap of data.captures || []) {
      const owner = validOwner(cap.owner), relation = validRelation(cap.relation);
      const key = capKey(owner, relation);
      const seenKey = `seen_${key}`;
      const seen = new Set((await get(seenKey))[seenKey] || []);
      const state = captures[key] || { owner, relation, count: 0, blocks: 0, nextChunk: 0, status: cap.status || "completed", startedAt: cap.startedAt, finishedAt: cap.finishedAt, profileUrl: `https://www.instagram.com/${owner}/`, maxRecords: (await getSettings()).maxRecords };
      if (state.status === "collecting") state.status = "paused";
      const rows = (cap.rows || []).filter(r => r?.username && !seen.has(String(r.username).toLowerCase()));
      for (let i = 0; i < rows.length; i += 500) {
        const block = rows.slice(i, i + 500).map(r => ({ ...r, owner, relation }));
        block.forEach(r => seen.add(r.username.toLowerCase()));
        await set({ [`rows_${key}_${String(state.nextChunk).padStart(5, "0")}`]: block });
        state.nextChunk += 1; state.blocks += 1; state.count += block.length;
      }
      imported += rows.length;
      captures[key] = state;
      await set({ [seenKey]: [...seen] });
    }
    for (const [k, t] of Object.entries(data.targets || {})) targets[k.toLowerCase()] = { ...t, ...(targets[k.toLowerCase()] || {}) };
    for (const [k, n] of Object.entries(data.notes || {})) if (!notes[k]) notes[k] = n;
    const out = { captures, targets, notes };
    if (data.caseMeta && !(await get("case_meta")).case_meta?.caseRef) out.case_meta = data.caseMeta;
    if (Array.isArray(data.avatars)) for (const [u, d] of data.avatars) if (typeof d === "string" && d.startsWith("data:image/")) out[`av_${u}`] = d;
    await set(out);
    await addLog("importar_caso", { fichero: String(msg.fileName || ""), registros: imported, sha256: String(msg.sha256 || ""), origen: data.caseMeta?.caseRef || "" });
    return { imported };
  },

  async PRESERVE_AVATARS(msg) {
    const list = Array.isArray(msg.rows) ? msg.rows : [];
    queueAvatars(list);
    return { queued: list.length };
  }
};

async function removeCapture(owner, relation, captures) {
  const key = capKey(owner, relation);
  const all = await get(null);
  await chrome.storage.local.remove(Object.keys(all).filter(k => k.startsWith(`rows_${key}_`) || k === `seen_${key}`));
  delete captures[key];
}

function sanitizeTarget(t, owner) {
  const num = v => (Number.isFinite(Number(v)) && v !== null && v !== "" ? Number(v) : null);
  return {
    username: owner,
    displayName: String(t.displayName || "").slice(0, 150),
    avatarUrl: String(t.avatarUrl || "").slice(0, 2000),
    bio: String(t.bio || "").slice(0, 1000),
    followersDeclared: num(t.followersDeclared),
    followingDeclared: num(t.followingDeclared),
    postsDeclared: num(t.postsDeclared),
    isPrivate: !!t.isPrivate,
    verified: !!t.verified,
    profileUrl: `https://www.instagram.com/${owner}/`
  };
}

/* ---------- Preservación de fotos de perfil (las URL del CDN caducan) ---------- */
const avatarQueue = [];
let avatarWorkers = 0;
function queueAvatars(rows) {
  for (const r of rows) if (r?.username && /^https:\/\/[^/]*(cdninstagram\.com|fbcdn\.net)\//.test(r.avatarUrl || "")) avatarQueue.push({ username: r.username.toLowerCase(), url: r.avatarUrl });
  while (avatarWorkers < 3 && avatarQueue.length) { avatarWorkers += 1; avatarWorker().finally(() => { avatarWorkers -= 1; }); }
}
async function avatarWorker() {
  while (avatarQueue.length) {
    const { username, url } = avatarQueue.shift();
    const key = `av_${username}`;
    if ((await get(key))[key]) continue;
    try {
      const res = await fetch(url, { credentials: "omit" });
      if (!res.ok) continue;
      const blob = await res.blob();
      if (!blob.type.startsWith("image/") || blob.size > 250000) continue;
      const buf = new Uint8Array(await blob.arrayBuffer());
      let bin = ""; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
      await set({ [key]: `data:${blob.type};base64,${btoa(bin)}` });
    } catch { /* URL caducada o sin red: se ignora */ }
    await new Promise(r => setTimeout(r, 120));
  }
}

function validRelation(v) { if (v !== "followers" && v !== "following") throw new Error("Tipo de lista no válido"); return v; }
function validOwner(v) { const s = String(v || "").trim().replace(/^@/, ""); if (!/^[A-Za-z0-9._]{1,30}$/.test(s)) throw new Error("Perfil objetivo no válido"); return s; }
function relLabel(r) { return r === "followers" ? "Seguidores" : "Seguidos"; }
