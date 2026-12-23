// Apartado "Crear Exe Optimizer" — SOLO cuenta Master. Archivo aparte: arma su propio
// boton de menu y su seccion, sin tocar panel.js ni panel.html (mismo metodo que
// "Crear IPA (Pruebas)"). Pide un instalador .exe del optimizador con el nombre,
// logo y color elegidos.
(function () {
  function isMaster() {
    return typeof currentUser !== "undefined" && currentUser && currentUser.isMaster === true;
  }
  function whenSessionReady(cb) {
    const t = setInterval(() => {
      if (typeof currentUser !== "undefined" && currentUser) {
        clearInterval(t);
        cb();
      }
    }, 150);
    setTimeout(() => clearInterval(t), 20000);
  }
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const API = "/api/exe-builds";
  const STATUS = { "en cola": "En cola", compilando: "Preparando", listo: "Listo", fallo: "Falló" };
  const FINAL = ["listo", "fallo"];

  const SECTION_HTML = `
    <div class="view-header-row">
      <div>
        <h1 class="view-title">Crear Exe Optimizer</h1>
      </div>
    </div>
    <p class="form-error" id="exeWarn" style="display:none;"></p>
    <form id="exeForm" class="form-box">
      <label>Nombre de la marca (máx. 24)
        <input type="text" id="exeName" maxlength="24" placeholder="MiMarca" required>
      </label>
      <label>Color principal
        <div class="color-row">
          <input type="color" id="exeColorPicker" value="#e5151f">
          <input type="text" id="exeColor" value="#E5151F" placeholder="#E5151F" maxlength="7">
        </div>
      </label>
      <label>Logo (PNG, JPG o WEBP)
        <input type="file" id="exeLogo" accept="image/png,image/jpeg,image/webp">
      </label>
      <details>
        <summary class="field-hint" style="cursor:pointer;">Tarjeta del creador dentro de la app (opcional)</summary>
        <label>Nombre del creador <input type="text" id="exeOwnerName" maxlength="30"></label>
        <label>Nombre real <input type="text" id="exeRealName" maxlength="30"></label>
        <label>Developed by <input type="text" id="exeDevelopedBy" maxlength="30"></label>
        <label>Descripción <textarea id="exeBio" maxlength="280" rows="3"></textarea></label>
      </details>
      <details>
        <summary class="field-hint" style="cursor:pointer;">KeyAuth propio (opcional)</summary>
        <label>Servicio de licencias
          <select id="exeKaProvider">
            <option value="keyctl">keyctl.best</option>
            <option value="keyauth">keyauth.win (experimental)</option>
            <option value="fastauth">fastauth.site</option>
            <option value="custom">Otra dirección (API compatible)</option>
          </select>
        </label>
        <label id="exeKaApiRow" style="display:none;">Dirección de la API <input type="text" id="exeKaApi" maxlength="120" placeholder="https://tudominio.com/api/1.1/"></label>
        <label>Nombre de la aplicación <input type="text" id="exeKaName" maxlength="40"></label>
        <label>Owner ID <input type="text" id="exeKaOwner" maxlength="24" autocomplete="off"></label>
        <label>Versión <input type="text" id="exeKaVersion" maxlength="10" placeholder="1.0"></label>
      </details>
      <p class="form-error" id="exeError"></p>
      <p class="form-success" id="exeSuccess"></p>
      <button type="submit" class="main-btn-wide">Crear instalador .exe</button>
    </form>
    <h2 class="view-title" style="font-size:1.1rem;margin-top:24px;">Instaladores</h2>
    <div id="exeList"></div>`;

  let timer = null;

  function build() {
    const anchor = document.getElementById("navTestPatchIpa") || document.getElementById("navNewIpa") || document.getElementById("navExperiment") || document.getElementById("navTestIpa") || document.querySelector(".nav-links .nav-link:last-child");
    const nav = document.createElement("button");
    nav.className = "nav-link";
    nav.id = "navExeOptimizer";
    nav.setAttribute("data-view", "exe-optimizer");
    nav.innerHTML = '<i class="fa-solid fa-desktop"></i><span>Crear Exe Optimizer</span>';
    nav.addEventListener("click", () => {
      if (typeof switchView === "function") switchView("exe-optimizer");
      refresh();
    });
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(nav, anchor);

    const section = document.createElement("section");
    section.className = "view";
    section.id = "view-exe-optimizer";
    section.innerHTML = SECTION_HTML;
    const main = document.querySelector("main.main");
    if (main) main.appendChild(section);
    wire();
    loadInfo().then(refresh);
  }

  async function loadInfo() {
    try {
      const info = await (await fetch(API + "/info")).json();
      if (!info.configured) {
        const w = document.getElementById("exeWarn");
        w.textContent = "Servicio no configurado todavía.";
        w.style.display = "block";
      }
    } catch (_) {}
  }

  function wire() {
    const picker = document.getElementById("exeColorPicker");
    const text = document.getElementById("exeColor");
    picker.addEventListener("input", () => { text.value = picker.value.toUpperCase(); });
    text.addEventListener("input", () => {
      const v = text.value.trim();
      if (/^#?[0-9a-fA-F]{6}$/.test(v)) picker.value = v.startsWith("#") ? v : "#" + v;
    });

    const provSel = document.getElementById("exeKaProvider");
    provSel.addEventListener("change", () => { document.getElementById("exeKaApiRow").style.display = provSel.value === "custom" ? "" : "none"; });

    document.getElementById("exeForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const errorEl = document.getElementById("exeError");
      const okEl = document.getElementById("exeSuccess");
      errorEl.textContent = "";
      okEl.textContent = "";
      const name = document.getElementById("exeName").value.trim();
      if (!/^[\p{L}\p{N} ._-]{1,24}$/u.test(name)) {
        errorEl.textContent = "El nombre solo puede tener letras, números, espacios, punto, guion y guion bajo (máx. 24).";
        return;
      }
      const color = text.value.trim();
      if (!/^#?[0-9a-fA-F]{6}$/.test(color)) { errorEl.textContent = "El color debe ser un hex válido, ej: #E5151F."; return; }

      const fd = new FormData();
      fd.append("name", name);
      fd.append("color", color);
      const logo = document.getElementById("exeLogo").files[0];
      if (logo) fd.append("logo", logo);
      [["ownerName", "exeOwnerName"], ["realName", "exeRealName"], ["developedBy", "exeDevelopedBy"], ["bio", "exeBio"]].forEach(([k, id]) => {
        const v = document.getElementById(id).value.trim();
        if (v) fd.append(k, v);
      });

      const ka = [["kaName", "exeKaName"], ["kaOwnerId", "exeKaOwner"], ["kaVersion", "exeKaVersion"]].map(([k, id]) => [k, document.getElementById(id).value.trim()]);
      if (ka.some(([, v]) => v)) {
        if (ka.some(([, v]) => !v)) { errorEl.textContent = "KeyAuth: completa nombre, Owner ID y versión (o deja los tres vacíos)."; return; }
        ka.forEach(([k, v]) => fd.append(k, v));
        const prov = document.getElementById("exeKaProvider").value;
        fd.append("kaProvider", prov);
        if (prov === "custom") {
          const apiUrl = document.getElementById("exeKaApi").value.trim();
          if (!/^https:\/\//.test(apiUrl)) { errorEl.textContent = "La dirección de la API debe empezar con https://"; return; }
          fd.append("kaApi", apiUrl);
        }
      }

      const btn = e.target.querySelector(".main-btn-wide");
      btn.disabled = true;
      okEl.textContent = "Enviando...";
      try {
        const resp = await fetch(API + "/builds", { method: "POST", body: fd });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          errorEl.textContent = data.message || `No se pudo crear el instalador (HTTP ${resp.status}).`;
          okEl.textContent = "";
          return;
        }
        okEl.textContent = "Instalador en preparación.";
        refresh();
      } catch (_) {
        errorEl.textContent = "Error de red.";
        okEl.textContent = "";
      } finally {
        btn.disabled = false;
      }
    });

    document.getElementById("exeList").addEventListener("click", async (e) => {
      const b = e.target.closest("button[data-act]");
      if (!b) return;
      const id = b.getAttribute("data-id");
      if (b.getAttribute("data-act") === "dl") {
        window.location.href = `${API}/builds/${encodeURIComponent(id)}/download`;
      } else if (b.getAttribute("data-act") === "rm") {
        await fetch(`${API}/builds/${encodeURIComponent(id)}`, { method: "DELETE" });
        refresh();
      }
    });
  }

  async function refresh() {
    clearTimeout(timer);
    const list = document.getElementById("exeList");
    if (!list) return;
    let builds = [];
    try {
      builds = (await (await fetch(API + "/builds")).json()).builds || [];
    } catch (_) { return; }
    const pending = builds.filter((b) => !FINAL.includes(b.status));
    await Promise.all(pending.map(async (b) => {
      try {
        const r = await (await fetch(`${API}/builds/${encodeURIComponent(b.id)}/status`)).json();
        if (r && r.status) { b.status = r.status; b.error = r.error || b.error; }
      } catch (_) {}
    }));
    list.innerHTML = builds.length
      ? builds.map((b) => `
        <div class="form-box" style="margin-top:8px;display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap;">
          <div>
            <strong>${esc(b.name)}</strong> · <span style="color:${esc(b.color)}">■</span> ${esc(STATUS[b.status] || b.status)}
            <br><span class="field-hint">${esc(new Date(b.createdAt).toLocaleString())}</span>
            ${b.status === "fallo" && b.error ? `<br><span class="form-error" style="display:block;">${esc(b.error)}</span>` : ""}
          </div>
          <div>
            ${b.status === "listo" ? `<button type="button" class="btn-small" data-act="dl" data-id="${esc(b.id)}">Descargar .exe</button>` : ""}
            <button type="button" class="btn-small danger" data-act="rm" data-id="${esc(b.id)}">Quitar de la lista</button>
          </div>
        </div>`).join("")
      : '<p class="field-hint">Todavía no has creado instaladores aquí.</p>';
    if (builds.some((b) => !FINAL.includes(b.status))) timer = setTimeout(refresh, 15000);
  }

  whenSessionReady(() => {
    if (!isMaster()) return;
    setTimeout(build, 300);
  });
})();
