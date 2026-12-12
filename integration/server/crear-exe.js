(function () {
  var $ = function (id) { return document.getElementById(id); };
  var api = "/api/exe-builds";
  var timers = {};

  function show(text, ok) { var m = $("msg"); m.textContent = text; m.className = "msg" + (ok ? " ok" : ""); m.hidden = !text; }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }

  function colorFor(status) { return status === "listo" ? "#3ddc84" : status === "fallo" ? "#ff5a5f" : "#f7b955"; }
  function labelFor(status) { return { "en cola": "En cola", compilando: "Compilando (3-6 min)", listo: "Listo", fallo: "Fallo" }[status] || status; }

  function render(builds) {
    var list = $("list");
    if (!builds.length) { list.innerHTML = '<p class="sub">Todavía no creaste ninguno.</p>'; return; }
    list.innerHTML = builds.map(function (b) {
      var action = b.status === "listo" ? '<a class="dl" href="' + api + "/builds/" + encodeURIComponent(b.id) + '/download">Descargar .exe</a>' : "";
      var err = b.status === "fallo" && b.error ? '<div class="err">' + esc(b.error) + "</div>" : "";
      return '<div class="item"><div><b>' + esc(b.name) + '</b><small><span class="dot" style="background:' + colorFor(b.status) + '"></span>' + labelFor(b.status) + " · " + esc(b.color) + "</small>" + err + "</div>" + action + "</div>";
    }).join("");
  }

  function load() {
    return fetch(api + "/builds", { credentials: "same-origin" }).then(function (r) {
      if (r.status === 401 || r.status === 403) { show("Inicia sesión con la cuenta Master en el panel y vuelve a esta página.", false); return null; }
      return r.json();
    }).then(function (d) {
      if (!d) return;
      render(d.builds);
      d.builds.forEach(function (b) { if (b.status !== "listo" && b.status !== "fallo") poll(b.id); });
    }).catch(function () { show("No se pudo cargar la lista.", false); });
  }

  function poll(id) {
    if (timers[id]) return;
    timers[id] = setInterval(function () {
      fetch(api + "/builds/" + encodeURIComponent(id) + "/status", { credentials: "same-origin" }).then(function (r) { return r.json(); }).then(function (s) {
        if (s.status === "listo" || s.status === "fallo") { clearInterval(timers[id]); delete timers[id]; load(); }
        else load();
      }).catch(function () {});
    }, 15000);
  }

  $("colorPick").addEventListener("input", function () { $("color").value = this.value; });
  $("color").addEventListener("input", function () { if (/^#[0-9a-fA-F]{6}$/.test(this.value)) $("colorPick").value = this.value; });
  $("logo").addEventListener("change", function () {
    var f = this.files[0], p = $("preview");
    if (!f) { p.hidden = true; return; }
    p.src = URL.createObjectURL(f); p.hidden = false;
  });

  $("form").addEventListener("submit", function (e) {
    e.preventDefault();
    var btn = $("go"); btn.disabled = true; show("");
    fetch(api + "/builds", { method: "POST", body: new FormData(this), credentials: "same-origin" }).then(function (r) {
      return r.json().then(function (d) { return { ok: r.ok, d: d }; });
    }).then(function (x) {
      if (!x.ok) { show(x.d.message || "No se pudo crear el instalador.", false); return; }
      show("Pedido enviado. Se está compilando; aparecerá abajo cuando esté listo.", true);
      load();
    }).catch(function () { show("Error de red. Inténtalo otra vez.", false); }).then(function () { btn.disabled = false; });
  });

  load();
})();
