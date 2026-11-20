/* RASTRO IG-RELATIONS · script de contenido (instagram.com)
 * Captura únicamente lo que la página ya tiene cargado. No desplaza ni navega por sí mismo:
 * el investigador desplaza la lista y la extensión registra lo que aparece.
 */
(() => {
  // Permite reinyectar tras actualizar la extensión: la instancia nueva sustituye a la antigua.
  const TOKEN = Math.random().toString(36).slice(2);
  window.__rastroIgToken = TOKEN;
  const alive = () => { try { return window.__rastroIgToken === TOKEN && !!chrome.runtime?.id; } catch { return false; } };
  document.getElementById("rastro-ig-relations-panel")?.remove();

  const RESERVED = new Set(["accounts", "about", "developer", "direct", "explore", "legal", "p", "reel", "reels", "stories", "web", "challenge", "emails", "session", "privacy", "help", "tv", "directory", "nametag", "your_activity", "notifications", "lite", "ar", "topics", "locations", "tags", "graphql", "api", "static", "terms", "press", "jobs", "blog", "oauth", "embed"]);
  const SUGGESTION_MARKERS = /^(sugerencias para ti|suggested for you|suggestions for you|sugerencias|personas sugeridas|suggested|suggerimenti per te|suggestions pour vous|sugestões para você|vorschläge für dich)$/i;
  const UI_WORDS = new Set(["follow", "following", "requested", "remove", "message", "seguir", "siguiendo", "solicitado", "eliminar", "mensaje", "verified", "verificado", "follow back", "seguir también", "·"]);
  const REL_TXT = { followers: "Seguidores", following: "Seguidos" };

  const ui = { root: null, host: null, hidden: false, auto: true, busy: false, lastMsg: "", lastAt: 0, status: null, endReached: false, marker: null };
  // Usernames ya guardados en la sesión actual: no se reenvían en cada desplazamiento.
  const sent = { key: "", set: new Set() };

  chrome.storage.local.get(["ui_auto", "ui_hidden"]).then(v => { ui.auto = v.ui_auto !== false; ui.hidden = !!v.ui_hidden; refreshStatus(); });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!alive()) return;
    const run = (p) => { p.then(sendResponse).catch(error => sendResponse({ ok: false, error: error.message })); return true; };
    switch (message?.type) {
      case "GET_CONTEXT": { const list = findScrollableList(); sendResponse({ ok: true, ...context(message), listOpen: !!list }); return; }
      case "DIAGNOSE": sendResponse({ ok: true, report: diagnose() }); return;
      case "START_CAPTURE": return run(startCapture(message));
      case "CAPTURE_VISIBLE": return run(captureVisible(false, message));
      case "SHORTCUT_CAPTURE": return run((sessionMatches() ? captureVisible(false) : startCapture({})).catch(err => { flash(err.message); throw err; }));
      case "FINISH_CAPTURE": return run(finishCapture());
      case "TOGGLE_PANEL": ui.hidden = !ui.hidden; chrome.storage.local.set({ ui_hidden: ui.hidden }); render(); sendResponse({ ok: true }); return;
    }
  });

  // El popup o la tabla pueden cambiar la sesión: el panel se actualiza sin recargar.
  let changeTimer = null;
  chrome.storage.onChanged.addListener((changes, area) => {
    if (!alive() || area !== "local") return;
    if (!("session" in changes || "captures" in changes || "targets" in changes || "case_meta" in changes)) return;
    clearTimeout(changeTimer);
    changeTimer = setTimeout(refreshStatus, 250);
  });

  // Mensaje al service worker con tiempo máximo: nunca deja el panel bloqueado.
  async function send(msg, ms = 15000) {
    let timer;
    try {
      return await Promise.race([
        chrome.runtime.sendMessage(msg),
        new Promise((_, rej) => { timer = setTimeout(() => rej(new Error("La extensión no respondió. Recarga la pestaña (F5).")), ms); })
      ]);
    } catch (err) {
      if (/context invalidated|Extension context|undefined/i.test(err?.message || "")) throw new Error("La extensión se ha actualizado. Recarga la pestaña (F5).");
      throw err;
    } finally { clearTimeout(timer); }
  }

  /* ---------- Contexto de la página ---------- */
  function context(override = {}) {
    const parts = location.pathname.split("/").filter(Boolean);
    let owner = parts[0] && /^[A-Za-z0-9._]{1,30}$/.test(parts[0]) && !RESERVED.has(parts[0].toLowerCase()) ? parts[0] : "";
    let relation = parts[1] === "followers" || parts[1] === "following" ? parts[1] : "";
    if (override.owner) owner = override.owner;
    if (!relation) relation = relationFromDialog();
    if (override.relation && !relation) relation = override.relation;
    return { owner, relation };
  }

  // Si la URL no indica la lista, se deduce del título del diálogo abierto.
  function relationFromDialog() {
    for (const d of visibleDialogs()) {
      const head = (d.innerText || "").split("\n").map(t => t.trim()).filter(Boolean).slice(0, 4).join(" ").toLowerCase();
      if (/\b(seguidores|followers)\b/.test(head)) return "followers";
      if (/\b(seguidos|following)\b/.test(head)) return "following";
    }
    return "";
  }

  async function startCapture(msg = {}) {
    const ctx = context(msg);
    if (!ctx.owner) throw new Error("No identifico el perfil. Entra en instagram.com/<usuario>/ y abre su lista.");
    if (!ctx.relation) throw new Error("Abre la lista de Seguidores o Seguidos del perfil.");
    const container = findScrollableList();
    if (!container) throw new Error("No encuentro la lista abierta. Abre Seguidores o Seguidos en Instagram.");
    const reply = await send({ type: "START_SESSION", owner: ctx.owner, relation: ctx.relation, replace: !!msg.replace, url: location.href, target: readTargetInfo(ctx.owner) });
    if (!reply?.ok) throw new Error(reply?.error || "No se pudo iniciar la captura.");
    ui.endReached = false; ui.marker = null;
    sent.key = `${ctx.owner.toLowerCase()}|${ctx.relation}`; sent.set = new Set();
    flash(msg.replace ? "Captura reiniciada" : (reply.capture?.count ? `Captura reanudada (${reply.capture.count.toLocaleString("es-ES")} previos)` : "Captura iniciada"));
    await refreshStatus();
    const result = await captureVisible(false, msg);
    return { ...result, session: reply.session };
  }

  let capturing = null;
  async function captureVisible(auto = false, msg = {}) {
    if (capturing) { if (auto) return capturing; await capturing.catch(() => {}); }
    capturing = doCapture(auto, msg).finally(() => { capturing = null; });
    return capturing;
  }

  async function doCapture(auto, msg) {
    const ctx = context(msg);
    const container = findScrollableList();
    if (!container) throw new Error("No encuentro una lista desplazable abierta.");
    if (!ctx.owner || !ctx.relation) throw new Error("Abre la lista de Seguidores o Seguidos del perfil.");
    const key = `${ctx.owner.toLowerCase()}|${ctx.relation}`;
    if (sent.key !== key) { sent.key = key; sent.set = new Set(); }
    const { rows, endReached } = collectVisible(container, ctx, sent.set);
    if (endReached && !ui.endReached) { ui.endReached = true; flash("Fin de lista: Instagram muestra «Sugerencias». No se capturan."); }
    if (!rows.length) {
      if (!auto) flash(ui.endReached ? "Sin perfiles nuevos: has llegado al final de la lista." : "Sin perfiles nuevos en pantalla. Desplaza la lista hacia abajo.");
      return { ok: true, added: 0, duplicates: 0, count: ui.status?.capture?.count || 0, endReached };
    }
    const reply = await send({ type: "APPEND", owner: ctx.owner, relation: ctx.relation, rows, auto });
    if (!reply?.ok) throw new Error(reply?.error || "No se pudo guardar el bloque.");
    if (!reply.limitReached) for (const r of rows) sent.set.add(r.username.toLowerCase());
    if (!auto || reply.added) flash(`+${reply.added} nuevos · total ${reply.count.toLocaleString("es-ES")}`);
    if (reply.limitReached) flash("Límite de registros alcanzado. Ajusta el límite en Ajustes del popup si lo necesitas.");
    if (ui.status?.capture) ui.status.capture.count = reply.count;
    render();
    return { ok: true, ...reply, endReached };
  }

  async function finishCapture() {
    const reply = await send({ type: "FINISH_SESSION" });
    flash("Captura finalizada");
    await refreshStatus();
    return reply;
  }

  /* ---------- Lectura de filas ---------- */
  function findSuggestionMarker(container) {
    if (ui.marker?.isConnected && container.contains(ui.marker)) return ui.marker;
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, { acceptNode: t => { const v = t.nodeValue; return v.length < 40 && v.trim().length > 7 ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP; } });
    for (let t = walker.nextNode(); t; t = walker.nextNode()) if (SUGGESTION_MARKERS.test(t.nodeValue.trim())) { ui.marker = t.parentElement; return ui.marker; }
    return null;
  }

  function collectVisible(container, ctx, skip = null) {
    const marker = findSuggestionMarker(container);
    const rows = [], seenHere = new Set(), owner = ctx.owner.toLowerCase();
    for (const anchor of container.querySelectorAll("a[href]")) {
      const username = usernameFromHref(anchor.getAttribute("href"));
      if (!username) continue;
      const lower = username.toLowerCase();
      if (seenHere.has(lower) || lower === owner || skip?.has(lower)) continue;
      if (marker && (marker.compareDocumentPosition(anchor) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
      seenHere.add(lower);
      const row = findUserRow(anchor);
      // Textos de los elementos hoja de la fila (más fiable que innerText, que puede unir textos en línea)
      let texts = [...row.querySelectorAll("span, div, h1, h2, h3")].filter(e => !e.childElementCount).map(e => (e.textContent || "").trim()).filter(Boolean);
      if (!texts.length) texts = (row.innerText || anchor.innerText || "").split(/\n+/).map(s => s.trim()).filter(Boolean);
      const displayName = texts.find(v => v.toLowerCase() !== lower && !UI_WORDS.has(v.toLowerCase()) && v.length < 100) || "";
      const img = row.querySelector("img") || anchor.querySelector("img");
      const verified = !!row.querySelector('svg[aria-label="Verificado"], svg[aria-label="Verified"], [title="Verificado"], [title="Verified"]');
      rows.push({ username, displayName, verified, avatarUrl: img?.currentSrc || img?.src || "" });
    }
    return { rows, endReached: !!marker };
  }

  // Sube desde el enlace hasta el mayor contenedor que solo incluya a ese usuario (la fila).
  function findUserRow(anchor) {
    const own = usernameFromHref(anchor.getAttribute("href")).toLowerCase();
    let node = anchor, best = anchor.parentElement || anchor;
    for (let depth = 0; node && depth < 8 && node !== document.body; depth += 1, node = node.parentElement) {
      let other = false;
      for (const a of node.querySelectorAll("a[href]")) { const u = usernameFromHref(a.getAttribute("href")); if (u && u.toLowerCase() !== own) { other = true; break; } }
      if (other) break;
      best = node;
    }
    return best;
  }

  function usernameFromHref(href) {
    if (!href) return "";
    let path = href;
    if (/^https?:/i.test(href)) {
      let url;
      try { url = new URL(href); } catch { return ""; }
      if (url.hostname !== "www.instagram.com" && url.hostname !== "instagram.com") return "";
      path = url.pathname;
    } else if (href[0] !== "/") return "";
    const match = path.match(/^\/([A-Za-z0-9._]{1,30})\/?(?:[?#].*)?$/);
    if (!match || RESERVED.has(match[1].toLowerCase())) return "";
    return match[1];
  }

  function visibleDialogs() {
    return [...document.querySelectorAll('[role="dialog"]')].filter(d => d.getClientRects().length && !(ui.host && ui.host.contains(d)));
  }
  function userLinks(scope) { return [...scope.querySelectorAll("a[href]")].filter(a => usernameFromHref(a.getAttribute("href"))); }
  function isScrollable(el) {
    const oy = getComputedStyle(el).overflowY;
    return (oy === "auto" || oy === "scroll" || oy === "overlay") && el.clientHeight > 60;
  }
  // Contenedor de la lista: dentro del diálogo abierto, el elemento desplazable con más perfiles;
  // si la lista es corta y nada se desplaza, el ancestro común de los perfiles.
  let listCache = null;
  function findScrollableList() {
    if (listCache?.el.isConnected && Date.now() - listCache.at < 1500 && listCache.path === location.pathname) return listCache.el;
    const dialogs = visibleDialogs().filter(d => userLinks(d).length);
    const scopes = dialogs.length ? dialogs : [document.querySelector("main") || document.body];
    let best = null, bestScore = 0;
    for (const scope of scopes) {
      const links = userLinks(scope);
      if (!links.length) continue;
      const seen = new Set();
      for (const a of links) {
        for (let el = a.parentElement; el && el !== scope.parentElement; el = el.parentElement) {
          if (seen.has(el)) break;
          seen.add(el);
          if (!isScrollable(el)) continue;
          const n = userLinks(el).length;
          const score = n * 10 + (dialogs.length ? 1000 : 0);
          if (score > bestScore) { best = el; bestScore = score; }
          break;
        }
      }
      if (!best && dialogs.length) best = commonAncestor(links) || scope;
    }
    if (!best && !dialogs.length && /\/(followers|following)\/?/.test(location.pathname)) {
      const links = userLinks(document.body);
      if (links.length) best = commonAncestor(links);
    }
    listCache = best ? { el: best, at: Date.now(), path: location.pathname } : null;
    return best;
  }
  function commonAncestor(nodes) {
    if (!nodes.length) return null;
    let anc = nodes[0].parentElement;
    while (anc && !nodes.every(n => anc.contains(n))) anc = anc.parentElement;
    return anc;
  }

  function diagnose() {
    const dialogs = visibleDialogs();
    listCache = null;
    const list = findScrollableList();
    const sample = list ? collectVisible(list, context()) : null;
    return {
      version: chrome.runtime.getManifest().version,
      url: location.href,
      contexto: context(),
      dialogos: dialogs.map(d => ({ enlacesPerfil: userLinks(d).length, desplazables: [...d.querySelectorAll("*")].filter(isScrollable).map(e => `${e.tagName.toLowerCase()} ${getComputedStyle(e).overflowY} ${e.clientHeight}/${e.scrollHeight} enlaces=${userLinks(e).length}`).slice(0, 8), cabecera: (d.innerText || "").slice(0, 80) })),
      listaDetectada: list ? `${list.tagName.toLowerCase()} enlaces=${userLinks(list).length} ${list.clientHeight}/${list.scrollHeight}` : null,
      muestra: sample ? sample.rows.slice(0, 3).map(r => r.username) : [],
      sugerencias: sample ? sample.endReached : null,
      enviadosEnSesion: sent.set.size,
      sesion: ui.status?.session || null
    };
  }

  /* ---------- Datos del perfil objetivo (cabecera / metadatos) ---------- */
  function readTargetInfo(owner) {
    const info = { displayName: "", avatarUrl: "", bio: "", followersDeclared: null, followingDeclared: null, postsDeclared: null, isPrivate: false, verified: false };
    const lowerOwner = owner.toLowerCase();
    const linkCount = rel => {
      const a = [...document.querySelectorAll(`a[href*="/${rel}"]`)].find(x => (x.getAttribute("href") || "").toLowerCase().replace(/\/$/, "").endsWith(`/${lowerOwner}/${rel}`));
      if (!a) return null;
      const titled = a.querySelector("[title]");
      return parseCount(titled?.getAttribute("title")) ?? parseCount(a.innerText);
    };
    info.followersDeclared = linkCount("followers");
    info.followingDeclared = linkCount("following");
    const desc = document.querySelector('meta[name="description"]')?.content || document.querySelector('meta[property="og:description"]')?.content || "";
    if (desc && desc.toLowerCase().includes(lowerOwner)) {
      const grab = re => { const m = desc.match(re); return m ? parseCount(m[1]) : null; };
      info.followersDeclared ??= grab(/([\d.,\s]+\s*(?:k|m|mil|mill\.?|millones)?)\s*(?:followers|seguidores)/i);
      info.followingDeclared ??= grab(/([\d.,\s]+\s*(?:k|m|mil|mill\.?|millones)?)\s*(?:following|seguidos)/i);
      info.postsDeclared = grab(/([\d.,\s]+\s*(?:k|m|mil|mill\.?|millones)?)\s*(?:posts|publicaciones)/i);
      const nm = desc.match(/de Instagram de\s+(.+?)\s+\(@/i) || desc.match(/(?:videos|photos) from\s+(.+?)\s+\(@/i) || desc.match(/[-–:]\s*(?:.*?\s)?(?:de|from)\s+(.+?)\s+\(@/i);
      if (nm) info.displayName = nm[1].trim();
    }
    const header = document.querySelector("main header") || document.querySelector("header");
    if (header) {
      const img = header.querySelector("img");
      info.avatarUrl = img?.currentSrc || img?.src || "";
      info.verified = !!header.querySelector('svg[aria-label="Verificado"], svg[aria-label="Verified"]');
      if (!info.displayName) {
        const spans = [...header.querySelectorAll("span, h1, h2")].map(s => s.childElementCount === 0 ? s.textContent.trim() : "").filter(t => t && t.toLowerCase() !== lowerOwner && !/\d/.test(t) && t.length < 80);
        info.displayName = spans[0] || "";
      }
    }
    if (!info.displayName) {
      const og = document.querySelector('meta[property="og:title"]')?.content || "";
      const m = og.match(/^(.+?)\s*\(@/); if (m) info.displayName = m[1].trim();
    }
    info.isPrivate = /esta cuenta es privada|this account is private/i.test((document.querySelector("main") || document.body).innerText.slice(0, 20000));
    return info;
  }

  function parseCount(raw) {
    if (raw == null) return null;
    const s = String(raw).toLowerCase().replace(/[  ]/g, " ").trim();
    const m = s.match(/(\d[\d.,\s]*)\s*(k|m|mil|mill\.?|millones|mln)?(?![a-z])/);
    if (!m) return null;
    let num = m[1].trim(), suf = m[2] || "";
    if (suf) {
      num = num.replace(/\s/g, "").replace(",", ".");
      const parts = num.split("."); if (parts.length > 2) num = parts.slice(0, -1).join("") + "." + parts.at(-1);
      const mult = suf === "k" || suf === "mil" ? 1e3 : 1e6;
      const v = Math.round(parseFloat(num) * mult);
      return Number.isFinite(v) ? v : null;
    }
    const v = parseInt(num.replace(/[.,\s]/g, ""), 10);
    return Number.isFinite(v) ? v : null;
  }

  /* ---------- Captura continua (el usuario desplaza; la extensión registra) ---------- */
  // Captura mientras se desplaza (como mucho cada 1,2 s) y una última vez al detenerse.
  let autoTimer = null, lastAuto = 0;
  document.addEventListener("scroll", () => {
    if (!alive() || !ui.auto || !sessionMatches()) return;
    const run = () => { lastAuto = Date.now(); captureVisible(true).catch(err => flash(err.message)); };
    clearTimeout(autoTimer);
    if (Date.now() - lastAuto > 1200) run();
    autoTimer = setTimeout(run, 600);
  }, true);

  function sessionMatches() {
    const ctx = context(), s = ui.status?.session;
    return !!(s && ctx.owner && s.owner.toLowerCase() === ctx.owner.toLowerCase() && s.relation === ctx.relation);
  }

  /* ---------- Panel flotante ---------- */
  async function refreshStatus() {
    if (!alive()) return;
    try {
      const st = await send({ type: "GET_STATUS" });
      if (!st?.ok) return;
      const ctx = context();
      const key = ctx.owner && ctx.relation ? `${ctx.owner.toLowerCase()}|${ctx.relation}` : "";
      ui.status = { session: st.session, captures: st.captures, capture: key ? st.captures[key] : null, target: ctx.owner ? st.targets[ctx.owner.toLowerCase()] : null, caseMeta: st.caseMeta };
    } catch { /* extensión recargada */ }
    render();
  }

  let lastSig = "";
  function tick() {
    if (!alive()) { clearInterval(tickTimer); document.getElementById("rastro-ig-relations-panel")?.remove(); return; }
    const sig = location.pathname + "|" + document.querySelectorAll('[role="dialog"]').length;
    if (sig !== lastSig) { lastSig = sig; ui.endReached = false; ui.marker = null; listCache = null; refreshStatus(); }
  }
  const tickTimer = setInterval(tick, 800);

  function ensurePanel() {
    if (ui.root) return;
    ui.host = document.createElement("div");
    ui.host.id = "rastro-ig-relations-panel";
    ui.host.style.cssText = "position:fixed;z-index:2147483646;right:16px;bottom:16px;";
    ui.root = ui.host.attachShadow({ mode: "open" });
    ui.root.innerHTML = `<style>
      :host{all:initial}
      .p{width:310px;background:#01104a;color:#eef6ff;border:1px solid #1d3a8a;border-radius:14px;box-shadow:0 14px 40px #000a;font:12px/1.4 Segoe UI,Arial,sans-serif;overflow:hidden}
      .h{display:flex;align-items:center;gap:8px;padding:9px 10px;background:#00093a;border-bottom:1px solid #1d3a8a;cursor:default}
      .h img{width:26px;height:26px;border-radius:6px}.h b{letter-spacing:.12em;font-size:11px}.h b i{font-style:normal;color:#f404fa}
      .h button{margin-left:auto;background:none;border:0;color:#8fb4ff;font-size:16px;cursor:pointer;padding:0 4px}
      .b{padding:10px 12px;display:grid;gap:8px}
      .ctx{font-size:12px}.ctx strong{color:#00ecfa}
      .live{display:inline-flex;align-items:center;gap:5px;color:#ffd0fe;font-weight:700;font-size:11px}
      .bar{height:7px;background:#0b1f66;border-radius:4px;overflow:hidden}.bar i{display:block;height:100%;background:linear-gradient(90deg,#00ecfa,#f404fa);transition:width .3s}
      .num{display:flex;justify-content:space-between;color:#b8c8f0;font-size:11px}.num b{color:#fff;font-size:13px}
      .btns{display:grid;grid-template-columns:1fr 1fr;gap:6px}
      button.a{border-radius:8px;padding:8px;font-weight:700;cursor:pointer;border:1px solid #2a4fb0;background:#0b1f66;color:#e8f0ff;font-size:12px}
      button.a:hover{border-color:#00ecfa}
      button.a.pri{background:#00ecfa;color:#01104a;border-color:#00ecfa;grid-column:1/-1}
      button.a.mag{background:#f404fa;border-color:#f404fa;color:#fff}
      button.a.full{grid-column:1/-1}
      button.a:disabled{opacity:.45;cursor:not-allowed}
      label{display:flex;align-items:center;gap:6px;color:#cfe0ff;cursor:pointer}
      .msg{min-height:16px;color:#9fe9ff;font-size:11px}
      .muted{color:#8ea3d6;font-size:11px}
      .step{background:#020d3d;border:1px solid #13307a;border-radius:8px;padding:7px 9px;color:#cfe0ff;font-size:11.5px}
      .step b{color:#00ecfa}
      .warn{background:#3a2a05;border:1px solid #8a6a15;border-radius:8px;padding:7px 9px;color:#ffe3a3;font-size:11.5px}
      .ok{background:#04301f;border:1px solid #1d7a55;border-radius:8px;padding:7px 9px;color:#b6ffdf;font-size:11.5px}
      .lists{display:flex;gap:6px;font-size:11px;color:#9db3e6}.lists span{border:1px solid #1d3a8a;border-radius:10px;padding:1px 7px}.lists span.done{border-color:#2ee6a8;color:#b6ffdf}
      kbd{background:#0b1f66;border:1px solid #2a4fb0;border-radius:4px;padding:0 4px;font-size:10px;color:#e8f0ff;font-family:inherit}
      button.pri kbd{background:#01104a;color:#00ecfa;border-color:#01104a;margin-left:4px}
      .mini{display:flex;align-items:center;gap:8px;background:#01104a;border:1px solid #1d3a8a;border-radius:24px;padding:5px 12px 5px 5px;color:#eef6ff;font:12px Segoe UI,Arial,sans-serif;cursor:pointer;box-shadow:0 8px 24px #0008}
      .mini img{width:26px;height:26px;border-radius:50%}
      .dot{width:8px;height:8px;border-radius:50%;background:#f404fa;animation:pl 1.2s infinite;display:inline-block}@keyframes pl{50%{opacity:.3}}
    </style><div id="w"></div>`;
    document.documentElement.appendChild(ui.host);
    ui.root.addEventListener("click", onPanelClick);
    ui.root.addEventListener("change", e => { if (e.target.id === "auto") { ui.auto = e.target.checked; chrome.storage.local.set({ ui_auto: ui.auto }); flash(ui.auto ? "Captura continua activada: desplaza la lista" : "Captura continua desactivada: usa «Capturar visibles» o Alt+Shift+C"); } });
  }

  async function onPanelClick(e) {
    const btn = e.target.closest("[data-act]");
    const id = btn?.dataset.act;
    if (!id || ui.busy) return;
    if (id === "min") { ui.hidden = true; chrome.storage.local.set({ ui_hidden: true }); render(); return; }
    if (id === "open") { ui.hidden = false; chrome.storage.local.set({ ui_hidden: false }); render(); return; }
    ui.busy = true; render();
    try {
      if (id === "start") await startCapture({ replace: false });
      else if (id === "restart") { if (confirm("Se borrará la captura previa de esta lista y comenzará de cero. ¿Continuar?")) await startCapture({ replace: true }); }
      else if (id === "cap") await captureVisible(false);
      else if (id === "fin") await finishCapture();
      else if (id === "graph") await send({ type: "OPEN_PAGE", page: "graph.html", hash: `ego=${encodeURIComponent(context().owner.toLowerCase())}` });
      else if (id === "table") await send({ type: "OPEN_PAGE", page: "results.html" });
    } catch (err) { flash(err.message); }
    finally { ui.busy = false; render(); }
  }

  function flash(text) { ui.lastMsg = text; ui.lastAt = Date.now(); render(); }

  function render() {
    if (!alive()) return;
    const ctx = context();
    const show = ctx.owner && (ctx.relation || ui.status?.session || ui.status?.target);
    if (!show) { if (ui.host) ui.host.style.display = "none"; return; }
    ensurePanel();
    ui.host.style.display = "block";
    const w = ui.root.getElementById("w");
    const logo = chrome.runtime.getURL("img/mark.png");
    const sessionOn = sessionMatches();
    if (ui.hidden) {
      w.innerHTML = `<div class="mini" data-act="open" title="Mostrar panel (Alt+Shift+R)"><img src="${logo}" alt=""><span>RASTRO${sessionOn && ui.status?.capture ? ` · ${ui.status.capture.count.toLocaleString("es-ES")}` : ""}</span>${sessionOn ? '<span class="dot"></span>' : ""}</div>`;
      return;
    }
    const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    const cap = ui.status?.capture, tgt = ui.status?.target, other = ui.status?.session && !sessionOn ? ui.status.session : null;
    const declared = ctx.relation === "followers" ? tgt?.followersDeclared : ctx.relation === "following" ? tgt?.followingDeclared : null;
    const count = cap?.count || 0;
    const pct = declared ? Math.min(100, Math.round(count / declared * 100)) : null;
    const relTxt = REL_TXT[ctx.relation] || "—";
    const caps = ui.status?.captures || {};
    const ownerKey = ctx.owner.toLowerCase();
    const listChip = rel => { const c = caps[`${ownerKey}|${rel}`]; return `<span class="${c?.status === "completed" ? "done" : ""}">${REL_TXT[rel]}: ${c ? c.count.toLocaleString("es-ES") + (c.status === "completed" ? " ✓" : "") : "—"}</span>`; };
    let body = `<div class="ctx">Objetivo <strong>@${esc(ctx.owner)}</strong>${ctx.relation ? ` · ${relTxt}` : ""} ${sessionOn ? '<span class="live"><span class="dot"></span>capturando</span>' : ""}${ui.status?.caseMeta?.caseRef ? `<br><span class="muted">Caso ${esc(ui.status.caseMeta.caseRef)}</span>` : `<br><span class="muted">Sin referencia de caso (defínela en el popup)</span>`}</div>`;
    body += `<div class="lists">${listChip("followers")}${listChip("following")}</div>`;
    if (!ctx.relation) {
      body += `<div class="step"><b>Paso 1.</b> Pulsa en <b>seguidores</b> o <b>seguidos</b> del perfil para abrir la lista.</div>`;
      if (caps[`${ownerKey}|followers`] || caps[`${ownerKey}|following`]) body += `<div class="btns"><button class="a mag full" data-act="graph">Ver @${esc(ctx.owner)} en el grafo</button></div>`;
    } else {
      body += `<div class="num"><span>Capturados <b>${count.toLocaleString("es-ES")}</b>${declared ? ` / ${declared.toLocaleString("es-ES")} declarados` : ""}</span><span>${pct != null ? pct + " %" : ""}</span></div>`;
      body += `<div class="bar"><i style="width:${pct ?? (count ? 100 : 0)}%"></i></div>`;
      if (other) body += `<div class="muted">Hay otra captura abierta (@${esc(other.owner)} · ${REL_TXT[other.relation]}). Al iniciar aquí se pausará.</div>`;
      if (sessionOn) {
        if (ui.endReached) body += pct != null && pct < 98
          ? `<div class="warn">Instagram ha llegado al final de la lista con ${pct} % de cobertura. Puede que no muestre todos los perfiles; deja constancia de la diferencia y pulsa <b>Finalizar</b>.</div>`
          : `<div class="ok">Final de la lista alcanzado. Pulsa <b>Finalizar</b> y abre la otra lista o el grafo.</div>`;
        else body += `<div class="step"><b>Paso 2.</b> ${ui.auto ? "Desplaza la lista hacia abajo hasta el final: se registra sola." : "Desplaza la lista y pulsa «Capturar visibles» (o <kbd>Alt+Shift+C</kbd>)."}</div>`;
        body += `<div class="btns"><button class="a ${ui.auto ? "" : "pri"}" data-act="cap" ${ui.busy ? "disabled" : ""} ${ui.auto ? 'style="grid-column:1/-1"' : ""}>Capturar visibles <kbd>Alt+Shift+C</kbd></button><button class="a ${ui.endReached ? "mag" : ""}" data-act="fin">Finalizar</button><button class="a" data-act="restart">Reiniciar</button></div>`;
        body += `<label><input type="checkbox" id="auto" ${ui.auto ? "checked" : ""}> Captura continua al desplazar</label>`;
      } else {
        const done = cap?.status === "completed";
        if (done) body += `<div class="ok">Lista finalizada. ${ctx.relation === "followers" ? "Abre ahora <b>Seguidos</b>" : "Abre ahora <b>Seguidores</b>"} o consulta el grafo.</div>`;
        body += `<div class="btns"><button class="a pri" data-act="start" ${ui.busy ? "disabled" : ""}>${count ? `Continuar captura (${count.toLocaleString("es-ES")})` : "Iniciar captura"} <kbd>Alt+Shift+C</kbd></button>${count ? '<button class="a" data-act="restart">Reiniciar</button><button class="a mag" data-act="graph">Ver en grafo</button>' : ""}</div>`;
      }
    }
    const msg = Date.now() - ui.lastAt < 15000 ? ui.lastMsg : "";
    body += `<div class="msg">${esc(msg)}</div>`;
    w.innerHTML = `<div class="p"><div class="h"><img src="${logo}" alt=""><b>RASTRO <i>IG-RELATIONS</i></b><button data-act="min" title="Minimizar (Alt+Shift+R)">–</button></div><div class="b">${body}</div></div>`;
  }
})();
