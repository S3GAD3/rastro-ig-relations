/* RASTRO IG-RELATIONS · núcleo compartido (tabla y grafo)
 * Construye el modelo de relaciones multi-objetivo y ofrece exportadores con hash SHA-256.
 */
(() => {
  const CATEGORIES = {
    target:    { label: "Objetivo",               color: "#F404FA", order: 0 },
    common:    { label: "Común (≥2 objetivos)",   color: "#FFC233", order: 1 },
    mutual:    { label: "Recíproco",              color: "#00ECFA", order: 2 },
    follower:  { label: "Solo seguidor",          color: "#4C8DFF", order: 3 },
    following: { label: "Solo seguido",           color: "#7CF29A", order: 4 }
  };
  const TAGS = {
    "":            { label: "Sin etiqueta",        color: "" },
    sospechoso:    { label: "Sospechoso",          color: "#FF4D5E" },
    interes:       { label: "De interés",          color: "#FF9F1C" },
    identificado:  { label: "Identificado",        color: "#2EE6A8" },
    victima:       { label: "Víctima / testigo",   color: "#B388FF" },
    descartado:    { label: "Descartado",          color: "#7A869A" }
  };
  const REL_LABEL = { followers: "Seguidores", following: "Seguidos" };

  /* ---------- Carga y modelo ---------- */
  async function loadCase() {
    const all = await chrome.storage.local.get(null);
    const captures = all.captures || {}, targets = all.targets || {}, notes = all.notes || {};
    const rowsByCap = {};
    for (const key of Object.keys(all).filter(k => k.startsWith("rows_")).sort()) {
      const capKey = key.slice(5, key.lastIndexOf("_"));
      (rowsByCap[capKey] ||= []).push(...(all[key] || []));
    }
    const avatars = {};
    for (const k of Object.keys(all)) if (k.startsWith("av_")) avatars[k.slice(3)] = all[k];
    const data = { captures, targets, notes, rowsByCap, avatars, caseMeta: all.case_meta || {}, log: all.log || [], settings: all.settings || {}, session: all.session || null };
    data.model = buildModel(data);
    return data;
  }

  function buildModel({ captures, targets, notes, rowsByCap, avatars }) {
    const nodes = new Map(), edges = new Map();
    const node = (username, extra = {}) => {
      const id = username.toLowerCase();
      let n = nodes.get(id);
      if (!n) { n = { id, username, displayName: "", verified: false, avatarUrl: "", isTarget: false, targets: new Map(), firstSeen: "", lastSeen: "", sources: [] }; nodes.set(id, n); }
      for (const [k, v] of Object.entries(extra)) if (v !== undefined && v !== null && v !== "" && !(k in n && n[k] && k !== "isTarget")) n[k] = v;
      if (extra.isTarget) n.isTarget = true;
      return n;
    };
    const edge = (fromId, toId, info) => {
      const [a, b] = fromId < toId ? [fromId, toId] : [toId, fromId];
      const key = `${a}|${b}`;
      let e = edges.get(key);
      if (!e) { e = { id: key, a, b, ab: false, ba: false, evidence: [] }; edges.set(key, e); }
      if (fromId === a) e.ab = true; else e.ba = true;
      e.evidence.push(info);
      return e;
    };
    for (const t of Object.values(targets)) node(t.username, { displayName: t.displayName, avatarUrl: t.avatarUrl, verified: t.verified, isTarget: true });
    for (const cap of Object.values(captures)) node(cap.owner, { isTarget: true });
    for (const [capKey, rows] of Object.entries(rowsByCap)) {
      const cap = captures[capKey];
      if (!cap) continue;
      const owner = node(cap.owner, { isTarget: true });
      for (const r of rows) {
        const n = node(r.username, { displayName: r.displayName, avatarUrl: r.avatarUrl, verified: r.verified || undefined });
        if (!n.firstSeen || r.capturedAt < n.firstSeen) n.firstSeen = r.capturedAt;
        if (!n.lastSeen || r.capturedAt > n.lastSeen) n.lastSeen = r.capturedAt;
        n.sources.push({ owner: cap.owner, relation: cap.relation, capturedAt: r.capturedAt, position: r.position });
        const link = n.targets.get(owner.id) || { follower: false, following: false };
        if (cap.relation === "followers") { link.follower = true; edge(n.id, owner.id, { owner: cap.owner, relation: "followers", capturedAt: r.capturedAt }); }
        else { link.following = true; edge(owner.id, n.id, { owner: cap.owner, relation: "following", capturedAt: r.capturedAt }); }
        n.targets.set(owner.id, link);
        // Relación inversa vista desde el objetivo (para objetivos que aparecen en listas de otros objetivos)
        if (n.isTarget) {
          const back = owner.targets.get(n.id) || { follower: false, following: false };
          if (cap.relation === "followers") back.following = true; else back.follower = true;
          owner.targets.set(n.id, back);
        }
      }
    }
    for (const n of nodes.values()) {
      n.note = notes[n.id]?.note || "";
      n.tag = notes[n.id]?.tag || "";
      n.avatar = avatars[n.id] || "";
      n.degree = 0;
      n.targetCount = [...n.targets.keys()].filter(t => t !== n.id).length;
      n.category = categoryOf(n);
      n.relationText = relationText(n, nodes);
    }
    for (const e of edges.values()) { nodes.get(e.a).degree += 1; nodes.get(e.b).degree += 1; e.mutual = e.ab && e.ba; }
    const targetIds = [...nodes.values()].filter(n => n.isTarget).map(n => n.id);
    return { nodes, edges, targetIds };
  }

  function categoryOf(n) {
    if (n.isTarget) return "target";
    if (n.targetCount >= 2) return "common";
    const link = [...n.targets.values()][0];
    if (!link) return "follower";
    if (link.follower && link.following) return "mutual";
    return link.follower ? "follower" : "following";
  }

  function relationText(n, nodes) {
    return [...n.targets.entries()].filter(([t]) => t !== n.id).map(([t, l]) => {
      const name = nodes.get(t)?.username || t;
      const txt = l.follower && l.following ? "recíproco" : l.follower ? "seguidor" : "seguido";
      return `@${name}: ${txt}`;
    }).join("; ");
  }

  /* ---------- Utilidades ---------- */
  const fmt = n => Number(n || 0).toLocaleString("es-ES");
  const fmtDate = iso => iso ? new Date(iso).toLocaleString("es-ES") : "";
  const stamp = () => { const d = new Date(), p = v => String(v).padStart(2, "0"); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`; };
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const xmlEsc = s => String(s ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[c]));
  function csvCell(value) {
    let text = String(value ?? "");
    if (/^[\s\u0000-\u001f]*[=+\-@]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  }
  const toCsv = rows => "﻿" + rows.map(r => r.map(csvCell).join(";")).join("\r\n");
  function filePrefix(caseMeta) {
    const ref = String(caseMeta?.caseRef || "").replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
    return `RASTRO-IG${ref ? "_" + ref : ""}_${stamp()}`;
  }

  async function sha256Hex(buf) {
    const ab = buf instanceof Blob ? await buf.arrayBuffer() : buf;
    const h = await crypto.subtle.digest("SHA-256", ab);
    return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, "0")).join("");
  }

  async function exportBlob(blob, name, detail = {}) {
    const hash = await sha256Hex(blob);
    const url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    await chrome.runtime.sendMessage({ type: "LOG", action: "exportacion", detail: { fichero: name, bytes: blob.size, sha256: hash, ...detail } });
    toast(`<b>${esc(name)}</b><br>SHA-256: <code>${hash}</code>`, { copy: `${name}\nSHA-256: ${hash}`, timeout: 12000 });
    return hash;
  }

  function toast(html, opts = {}) {
    let box = document.getElementById("rir-toasts");
    if (!box) { box = document.createElement("div"); box.id = "rir-toasts"; document.body.append(box); }
    const t = document.createElement("div");
    t.className = "rir-toast";
    t.innerHTML = `<div>${html}</div>`;
    if (opts.copy) { const b = document.createElement("button"); b.textContent = "Copiar"; b.onclick = () => { navigator.clipboard.writeText(opts.copy); b.textContent = "Copiado"; }; t.append(b); }
    const x = document.createElement("button"); x.textContent = "×"; x.className = "x"; x.onclick = () => t.remove(); t.append(x);
    box.append(t);
    setTimeout(() => t.remove(), opts.timeout || 4000);
  }

  /* ---------- Exportadores ---------- */
  function nodeRow(n, model) {
    return [n.username, n.displayName, n.verified ? "Sí" : "No", CATEGORIES[n.category].label, n.targetCount, n.degree, n.relationText, n.tag ? TAGS[n.tag]?.label || "" : "", n.note, `https://www.instagram.com/${n.username}/`, n.avatarUrl, n.firstSeen, n.avatar ? "Sí" : "No"];
  }
  const NODE_HEADERS = ["Username", "Nombre visible", "Verificado", "Categoría", "Nº objetivos conectados", "Grado (conexiones)", "Relación con objetivos", "Etiqueta", "Nota del investigador", "URL perfil", "URL foto (CDN, caduca)", "Primera captura (ISO)", "Foto preservada"];
  const NODE_WIDTHS = [26, 30, 11, 22, 14, 12, 50, 18, 40, 44, 50, 26, 12];

  function buildExcel(data, nodeFilter = null) {
    const { model, captures, targets, caseMeta, log, rowsByCap } = data;
    const nodes = [...model.nodes.values()].filter(n => !nodeFilter || nodeFilter(n)).sort((a, b) => a.username.localeCompare(b.username));
    const ids = new Set(nodes.map(n => n.id));
    const sum = [
      ["RASTRO IG-RELATIONS", "Valor"],
      ["Referencia del caso / diligencias", caseMeta.caseRef || ""],
      ["Investigador (TIP / ID)", caseMeta.investigator || ""],
      ["Unidad", caseMeta.unit || ""],
      ["Observaciones", caseMeta.notes || ""],
      ["Fecha de generación", new Date().toLocaleString("es-ES") + " (" + new Date().toISOString() + ")"],
      ["Versión de la herramienta", chrome.runtime.getManifest().version],
      ["Perfiles objetivo", model.targetIds.length],
      ["Perfiles en el libro", nodes.length],
      ["Relaciones (aristas)", [...model.edges.values()].filter(e => ids.has(e.a) && ids.has(e.b)).length],
      ["Perfiles comunes a ≥2 objetivos", nodes.filter(n => n.category === "common").length],
      ["Perfiles recíprocos", nodes.filter(n => n.category === "mutual").length],
      ["Perfiles etiquetados", nodes.filter(n => n.tag).length],
      ["Filtro aplicado", nodeFilter ? "Sí (exportación de la vista filtrada)" : "No (caso completo)"],
      ["Nota metodológica", "Registros observados en la interfaz web de Instagram con la sesión del investigador. La captura no certifica que Instagram haya mostrado la totalidad de cada lista; compárese con la cobertura declarada. Las URL de foto del CDN caducan; ver «Foto preservada»."]
    ];
    const tgtRows = [["Objetivo", "Nombre visible", "Privada", "Seguidores declarados", "Seguidores capturados", "Cobertura seguidores", "Seguidos declarados", "Seguidos capturados", "Cobertura seguidos", "Estado seguidores", "Estado seguidos", "Inicio captura", "Fin captura", "URL"]];
    const pct = (c, d) => d ? Math.round(c / d * 1000) / 10 + " %" : "";
    const statusTxt = s => ({ collecting: "Abierta", paused: "Pausada", completed: "Finalizada" }[s] || "Sin captura");
    for (const id of model.targetIds) {
      const t = targets[id] || { username: model.nodes.get(id).username };
      const cf = captures[`${id}|followers`], cg = captures[`${id}|following`];
      const starts = [cf?.startedAt, cg?.startedAt].filter(Boolean).sort(), ends = [cf?.finishedAt, cg?.finishedAt].filter(Boolean).sort();
      tgtRows.push([t.username, t.displayName || "", t.isPrivate ? "Sí" : "No", t.followersDeclared ?? "", cf?.count ?? 0, pct(cf?.count, t.followersDeclared), t.followingDeclared ?? "", cg?.count ?? 0, pct(cg?.count, t.followingDeclared), statusTxt(cf?.status), statusTxt(cg?.status), starts[0] || "", ends.at(-1) || "", `https://www.instagram.com/${t.username}/`]);
    }
    const edgeRows = [["Origen (sigue a →)", "Destino", "Tipo", "Recíproca", "Lista de captura", "Objetivo de la captura", "Fecha captura (ISO)"]];
    for (const [capKey, rows] of Object.entries(rowsByCap)) {
      const cap = captures[capKey]; if (!cap) continue;
      for (const r of rows) {
        if (!ids.has(r.username.toLowerCase()) && !ids.has(cap.owner.toLowerCase())) continue;
        const [from, to] = cap.relation === "followers" ? [r.username, cap.owner] : [cap.owner, r.username];
        const e = model.edges.get([from.toLowerCase(), to.toLowerCase()].sort().join("|"));
        edgeRows.push([from, to, "sigue a", e?.mutual ? "Sí" : "No", REL_LABEL[cap.relation], cap.owner, r.capturedAt]);
      }
    }
    const nodeSheet = list => [NODE_HEADERS, ...list.map(n => nodeRow(n, model))];
    const sheets = [
      { name: "Resumen", rows: sum, widths: [36, 90] },
      { name: "Objetivos", rows: tgtRows, widths: [24, 28, 9, 14, 14, 13, 14, 14, 13, 13, 13, 26, 26, 44] },
      { name: "Perfiles", rows: nodeSheet(nodes.filter(n => !n.isTarget)), widths: NODE_WIDTHS },
      { name: "Relaciones", rows: edgeRows, widths: [26, 26, 10, 10, 14, 24, 26] },
      { name: "Comunes", rows: nodeSheet(nodes.filter(n => n.category === "common").sort((a, b) => b.targetCount - a.targetCount)), widths: NODE_WIDTHS },
      { name: "Recíprocos", rows: nodeSheet(nodes.filter(n => n.category === "mutual" || (n.category === "common" && [...n.targets.values()].some(l => l.follower && l.following)))), widths: NODE_WIDTHS },
      { name: "Etiquetados", rows: nodeSheet(nodes.filter(n => n.tag || n.note)), widths: NODE_WIDTHS }
    ];
    for (const [capKey, rows] of Object.entries(rowsByCap)) {
      const cap = captures[capKey]; if (!cap) continue;
      const list = rows.filter(r => ids.has(r.username.toLowerCase()));
      if (!list.length) continue;
      sheets.push({ name: `${cap.relation === "followers" ? "Sgd" : "Sig"} ${cap.owner}`, rows: [["Nº orden", "Username", "Nombre visible", "Verificado", "URL perfil", "URL foto", "Fecha captura (ISO)"], ...list.map(r => [r.position || "", r.username, r.displayName || "", r.verified ? "Sí" : "No", `https://www.instagram.com/${r.username}/`, r.avatarUrl || "", r.capturedAt])], widths: [9, 26, 30, 10, 44, 50, 26] });
    }
    sheets.push({ name: "Registro actividad", rows: [["Fecha (ISO)", "Acción", "Detalle"], ...log.map(l => { const { ts, action, ...rest } = l; return [ts, action, Object.entries(rest).filter(([, v]) => v !== undefined && v !== null && v !== "").map(([k, v]) => `${k}: ${v}`).join(" · ")]; })], widths: [26, 22, 120] });
    return new Blob([window.RastroXlsx.buildWorkbook(sheets)], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  }

  function buildNodesCsv(nodes) { return new Blob([toCsv([NODE_HEADERS, ...nodes.map(n => nodeRow(n))])], { type: "text/csv;charset=utf-8" }); }

  // Lista de aristas dirigidas: compatible con Gephi, Maltego (importación tabular) e i2 Analyst's Notebook.
  function buildEdgesCsv(model, ids = null) {
    const rows = [["Source", "Target", "Type", "Label", "Source_Name", "Target_Name", "Source_Category", "Target_Category", "Mutual"]];
    for (const e of model.edges.values()) {
      if (ids && !(ids.has(e.a) && ids.has(e.b))) continue;
      const A = model.nodes.get(e.a), B = model.nodes.get(e.b);
      const push = (f, t) => rows.push([f.username, t.username, "Directed", "sigue a", f.displayName, t.displayName, CATEGORIES[f.category].label, CATEGORIES[t.category].label, e.mutual ? "Sí" : "No"]);
      if (e.ab) push(A, B);
      if (e.ba) push(B, A);
    }
    return new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" });
  }

  function buildGexf(model, ids = null, positions = null, caseMeta = {}) {
    const ns = [...model.nodes.values()].filter(n => !ids || ids.has(n.id));
    const hex = c => { const v = parseInt(c.slice(1), 16); return `r="${v >> 16}" g="${(v >> 8) & 255}" b="${v & 255}"`; };
    let out = `<?xml version="1.0" encoding="UTF-8"?>\n<gexf xmlns="http://gexf.net/1.3" xmlns:viz="http://gexf.net/1.3/viz" version="1.3">\n<meta lastmodifieddate="${new Date().toISOString().slice(0, 10)}"><creator>RASTRO IG-RELATIONS</creator><description>${xmlEsc(caseMeta.caseRef || "")}</description></meta>\n<graph defaultedgetype="directed" mode="static">\n<attributes class="node"><attribute id="0" title="nombre" type="string"/><attribute id="1" title="categoria" type="string"/><attribute id="2" title="objetivos_conectados" type="integer"/><attribute id="3" title="etiqueta" type="string"/><attribute id="4" title="nota" type="string"/><attribute id="5" title="verificado" type="boolean"/><attribute id="6" title="url" type="string"/><attribute id="7" title="relacion" type="string"/></attributes>\n<nodes>\n`;
    for (const n of ns) {
      const p = positions?.get(n.id);
      const size = n.isTarget ? 20 : 4 + n.targetCount * 3;
      out += `<node id="${xmlEsc(n.id)}" label="${xmlEsc(n.username)}"><attvalues><attvalue for="0" value="${xmlEsc(n.displayName)}"/><attvalue for="1" value="${xmlEsc(CATEGORIES[n.category].label)}"/><attvalue for="2" value="${n.targetCount}"/><attvalue for="3" value="${xmlEsc(n.tag ? TAGS[n.tag]?.label || "" : "")}"/><attvalue for="4" value="${xmlEsc(n.note)}"/><attvalue for="5" value="${n.verified}"/><attvalue for="6" value="https://www.instagram.com/${xmlEsc(n.username)}/"/><attvalue for="7" value="${xmlEsc(n.relationText)}"/></attvalues><viz:color ${hex(CATEGORIES[n.category].color)}/><viz:size value="${size}"/>${p ? `<viz:position x="${p.x.toFixed(2)}" y="${(-p.y).toFixed(2)}" z="0"/>` : ""}</node>\n`;
    }
    out += `</nodes>\n<edges>\n`;
    let i = 0;
    for (const e of model.edges.values()) {
      if (ids && !(ids.has(e.a) && ids.has(e.b))) continue;
      if (e.ab) out += `<edge id="${i++}" source="${xmlEsc(e.a)}" target="${xmlEsc(e.b)}" label="sigue a"/>\n`;
      if (e.ba) out += `<edge id="${i++}" source="${xmlEsc(e.b)}" target="${xmlEsc(e.a)}" label="sigue a"/>\n`;
    }
    out += `</edges>\n</graph>\n</gexf>\n`;
    return new Blob([out], { type: "application/xml" });
  }

  function buildGraphml(model, ids = null) {
    const ns = [...model.nodes.values()].filter(n => !ids || ids.has(n.id));
    let out = `<?xml version="1.0" encoding="UTF-8"?>\n<graphml xmlns="http://graphml.graphdrawing.org/xmlns">\n<key id="label" for="node" attr.name="username" attr.type="string"/><key id="name" for="node" attr.name="nombre" attr.type="string"/><key id="cat" for="node" attr.name="categoria" attr.type="string"/><key id="tc" for="node" attr.name="objetivos_conectados" attr.type="int"/><key id="tag" for="node" attr.name="etiqueta" attr.type="string"/><key id="note" for="node" attr.name="nota" attr.type="string"/><key id="url" for="node" attr.name="url" attr.type="string"/><key id="rel" for="edge" attr.name="relacion" attr.type="string"/>\n<graph id="G" edgedefault="directed">\n`;
    for (const n of ns) out += `<node id="${xmlEsc(n.id)}"><data key="label">${xmlEsc(n.username)}</data><data key="name">${xmlEsc(n.displayName)}</data><data key="cat">${xmlEsc(CATEGORIES[n.category].label)}</data><data key="tc">${n.targetCount}</data><data key="tag">${xmlEsc(n.tag ? TAGS[n.tag]?.label || "" : "")}</data><data key="note">${xmlEsc(n.note)}</data><data key="url">https://www.instagram.com/${xmlEsc(n.username)}/</data></node>\n`;
    for (const e of model.edges.values()) {
      if (ids && !(ids.has(e.a) && ids.has(e.b))) continue;
      if (e.ab) out += `<edge source="${xmlEsc(e.a)}" target="${xmlEsc(e.b)}"><data key="rel">sigue a</data></edge>\n`;
      if (e.ba) out += `<edge source="${xmlEsc(e.b)}" target="${xmlEsc(e.a)}"><data key="rel">sigue a</data></edge>\n`;
    }
    return new Blob([out + `</graph>\n</graphml>\n`], { type: "application/xml" });
  }

  function buildCaseJson(data, includeAvatars = true) {
    const out = {
      format: "rastro-ig-relations-case", version: chrome.runtime.getManifest().version, exportedAt: new Date().toISOString(),
      caseMeta: data.caseMeta, targets: data.targets, notes: data.notes, log: data.log,
      captures: Object.entries(data.captures).map(([k, c]) => ({ ...c, rows: data.rowsByCap[k] || [] })),
      avatars: includeAvatars ? Object.entries(data.avatars) : []
    };
    return new Blob([JSON.stringify(out, null, 1)], { type: "application/json" });
  }

  window.RIR = { CATEGORIES, TAGS, REL_LABEL, loadCase, buildModel, fmt, fmtDate, esc, stamp, filePrefix, sha256Hex, exportBlob, toast, buildExcel, buildNodesCsv, buildEdgesCsv, buildGexf, buildGraphml, buildCaseJson };
})();
