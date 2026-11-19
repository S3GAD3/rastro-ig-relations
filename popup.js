const $ = id => document.getElementById(id);
let tab = null, ctx = null, status = null;
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = n => Number(n || 0).toLocaleString("es-ES");
const REL = { followers: "Seguidores", following: "Seguidos" };

document.addEventListener("DOMContentLoaded", init);
$("graph").onclick = () => openPage("graph.html");
$("table").onclick = () => openPage("results.html");
$("start").onclick = () => toTab({ type: "START_CAPTURE", replace: false });
$("restart").onclick = () => { if (confirm("Se borrará la captura previa de esta lista y comenzará de cero. ¿Continuar?")) toTab({ type: "START_CAPTURE", replace: true }); };
$("capture").onclick = () => toTab({ type: "CAPTURE_VISIBLE" });
$("finish").onclick = async () => { await chrome.runtime.sendMessage({ type: "FINISH_SESSION" }); say("Captura finalizada."); refresh(); };
$("clear").onclick = clearAll;
for (const id of ["caseRef", "investigator", "unit"]) $(id).addEventListener("change", saveCase);
$("preserve").onchange = e => chrome.runtime.sendMessage({ type: "SET_SETTINGS", settings: { preserveAvatars: e.target.checked } });
$("maxRecords").onchange = e => chrome.runtime.sendMessage({ type: "SET_SETTINGS", settings: { maxRecords: Number(e.target.value) } });

async function init() {
  const forced = Number(new URLSearchParams(location.search).get("tab"));
  [tab] = forced ? [await chrome.tabs.get(forced)] : await chrome.tabs.query({ active: true, currentWindow: true });
  $("ver").textContent = "v" + chrome.runtime.getManifest().version;
  await refresh(true);
  setInterval(refresh, 1500);
}

function openPage(p) { chrome.tabs.create({ url: chrome.runtime.getURL(p) }); window.close(); }

async function refresh(first = false) {
  status = await chrome.runtime.sendMessage({ type: "GET_STATUS" });
  if (!status?.ok) return;
  if (first) {
    $("caseRef").value = status.caseMeta.caseRef || "";
    $("investigator").value = status.caseMeta.investigator || "";
    $("unit").value = status.caseMeta.unit || "";
    $("preserve").checked = !!status.settings.preserveAvatars;
    $("maxRecords").value = status.settings.maxRecords;
    if (!status.caseMeta.caseRef) $("caseBox").open = true;
  }
  $("caseSummary").textContent = status.caseMeta.caseRef || "Sin referencia";
  ctx = null;
  const isIg = /^https:\/\/www\.instagram\.com\//.test(tab?.url || "");
  if (isIg) ctx = await askTab({ type: "GET_CONTEXT" }).catch(() => ({ error: true }));
  renderCtx(isIg);
  await renderTargets();
}

// Envía un mensaje a la pestaña; si el script no está cargado (pestaña abierta antes de instalar), lo inyecta y reintenta.
async function askTab(message) {
  try {
    const r = await chrome.tabs.sendMessage(tab.id, message);
    if (r) return r;
  } catch { /* sin script en la pestaña */ }
  await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] });
  await new Promise(r => setTimeout(r, 150));
  return chrome.tabs.sendMessage(tab.id, message);
}

function renderCtx(isIg) {
  const el = $("ctx");
  const s = status.session;
  const btn = (id, on) => { $(id).disabled = !on; };
  el.className = "ctx";
  $("cover").hidden = true;
  if (!isIg) { el.innerHTML = "Abre <strong>instagram.com</strong>, entra en el perfil objetivo y abre su lista de Seguidores o Seguidos."; ["start", "capture", "finish", "restart"].forEach(i => btn(i, false)); btn("finish", !!s); return; }
  if (ctx?.error) { el.className = "ctx err"; el.textContent = "La pestaña de Instagram no responde. Recárgala con F5 y vuelve a abrir este panel."; ["start", "capture", "restart"].forEach(i => btn(i, false)); btn("finish", !!s); return; }
  if (!ctx?.owner) { el.textContent = "Entra en el perfil objetivo de Instagram."; ["start", "capture", "restart"].forEach(i => btn(i, false)); btn("finish", !!s); return; }
  const key = ctx.relation ? `${ctx.owner.toLowerCase()}|${ctx.relation}` : "";
  const cap = key ? status.captures[key] : null;
  const tgt = status.targets[ctx.owner.toLowerCase()];
  const active = s && s.owner.toLowerCase() === ctx.owner.toLowerCase() && s.relation === ctx.relation;
  el.innerHTML = `Objetivo <strong>@${esc(ctx.owner)}</strong> · ${ctx.relation ? REL[ctx.relation] : "<em>abre Seguidores o Seguidos</em>"}${active ? " · <strong style='color:#f404fa'>captura abierta</strong>" : ""}${s && !active ? `<br><small style="color:#9db3e6">Captura abierta en @${esc(s.owner)} · ${REL[s.relation]}</small>` : ""}`;
  if (cap) {
    const declared = ctx.relation === "followers" ? tgt?.followersDeclared : tgt?.followingDeclared;
    const pct = declared ? Math.min(100, Math.round(cap.count / declared * 100)) : null;
    $("cover").hidden = false;
    $("coverBar").style.width = `${pct ?? 100}%`;
    $("coverTxt").textContent = `${fmt(cap.count)} capturados${declared ? ` de ${fmt(declared)} declarados (${pct}%)` : ""} · ${cap.blocks || 0} bloques`;
  }
  $("start").textContent = active ? "Captura abierta ✓" : cap?.count ? "Continuar captura" : "Iniciar captura";
  btn("start", !active);
  btn("capture", !!active);
  btn("finish", !!s);
  btn("restart", !!cap);
  if (!ctx.relation) hint("Abre la lista de Seguidores o Seguidos del perfil.");
  else if (!ctx.listOpen) hint("No detecto la lista abierta. Si lo está, pulsa igualmente; si falla, usa «Diagnóstico».");
  else hint("");
}

async function renderTargets() {
  const box = $("targets");
  const byOwner = {};
  for (const c of Object.values(status.captures)) (byOwner[c.owner.toLowerCase()] ||= { owner: c.owner, caps: {} }).caps[c.relation] = c;
  const owners = Object.values(byOwner);
  $("tcount").textContent = owners.length ? `(${owners.length})` : "";
  if (!owners.length) { box.innerHTML = `<div class="empty">Aún no hay capturas. Abre la lista de un perfil y pulsa «Iniciar captura».</div>`; return; }
  const avKeys = owners.map(o => `av_${o.owner.toLowerCase()}`);
  const avs = await chrome.storage.local.get(avKeys);
  box.innerHTML = owners.map(o => {
    const t = status.targets[o.owner.toLowerCase()] || {};
    const av = avs[`av_${o.owner.toLowerCase()}`];
    const chip = rel => {
      const c = o.caps[rel]; if (!c) return `<span class="chip">${REL[rel]}: —</span>`;
      const d = rel === "followers" ? t.followersDeclared : t.followingDeclared;
      return `<span class="chip ${c.status === "collecting" ? "on" : ""}" title="${c.status === "completed" ? "Finalizada" : c.status === "collecting" ? "Abierta" : "Pausada"}">${REL[rel]}: ${fmt(c.count)}${d ? `/${fmt(d)}` : ""}<button data-del="${esc(o.owner)}|${rel}" title="Borrar esta lista">×</button></span>`;
    };
    return `<div class="t">${av ? `<img src="${av}" alt="">` : `<span class="ph">${esc(o.owner[0].toUpperCase())}</span>`}<div class="u"><a href="https://www.instagram.com/${esc(o.owner)}/" target="_blank">@${esc(o.owner)}</a><small style="color:#9db3e6;font-weight:400">${esc(t.displayName || "")}</small></div><div class="l">${chip("followers")}${chip("following")}</div></div>`;
  }).join("");
  box.querySelectorAll("[data-del]").forEach(b => b.onclick = async () => {
    const [owner, relation] = b.dataset.del.split("|");
    if (!confirm(`¿Borrar la lista de ${REL[relation]} de @${owner}?`)) return;
    await chrome.runtime.sendMessage({ type: "DELETE_CAPTURE", owner, relation });
    refresh();
  });
}

async function toTab(message) {
  if (!tab?.id) return;
  try {
    if (!/^https:\/\/www\.instagram\.com\//.test(tab.url || "")) throw new Error("La pestaña activa no es Instagram.");
    const r = await askTab(message);
    if (!r?.ok) throw new Error(r?.error || "No se pudo completar la acción.");
    if ("added" in r) say(`+${r.added} nuevos · ${r.duplicates} repetidos · total ${fmt(r.count)}${r.endReached ? " · fin de lista detectado" : ""}`);
  } catch (e) { say(/Receiving end|Cannot access|context/i.test(e.message) ? "No puedo comunicarme con la pestaña. Recárgala (F5) y repite." : e.message); }
  refresh();
}

async function saveCase() {
  await chrome.runtime.sendMessage({ type: "SET_CASE", meta: { caseRef: $("caseRef").value.trim(), investigator: $("investigator").value.trim(), unit: $("unit").value.trim() } });
  refresh();
}

async function clearAll() {
  if (!confirm("Se borrarán TODAS las capturas, anotaciones y fotos preservadas de este navegador. El registro de actividad y los datos del caso se conservan. ¿Continuar?")) return;
  await chrome.runtime.sendMessage({ type: "CLEAR_ALL", keepLog: true, keepCase: true });
  say("Datos locales borrados.");
  refresh();
}

function say(t) { $("msg").textContent = t; $("msg").dataset.until = Date.now() + 6000; }
function hint(t) { if (Number($("msg").dataset.until || 0) < Date.now()) $("msg").textContent = t; }

$("diag").onclick = async () => {
  try {
    const r = await askTab({ type: "DIAGNOSE" });
    const txt = JSON.stringify(r.report, null, 1);
    await navigator.clipboard.writeText(txt).catch(() => {});
    $("diagOut").hidden = false; $("diagOut").textContent = txt;
    say("Diagnóstico copiado al portapapeles.");
  } catch (e) { $("diagOut").hidden = false; $("diagOut").textContent = "Sin respuesta de la pestaña: " + e.message; }
};
