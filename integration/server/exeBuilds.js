// Ruta "Crear Exe Optimizer": pide al servicio de compilacion (repo OptimizerBuilder) un instalador .exe
// con el nombre, logo y color elegidos. Sigue el mismo estilo que routes/newIpa.js.
// El navegador NUNCA recibe datos del servicio: ni enlaces, ni nombres de repo, ni mensajes tecnicos.
//
// Configuracion: archivo  .env.exe  (junto al .env) con:  EXE_GITHUB_TOKEN=github_pat_...
// Variables opcionales en .env.exe: EXE_GITHUB_OWNER (AgusOwner), EXE_GITHUB_REPO (OptimizerBuilder),
// EXE_GITHUB_REF (main), EXE_GITHUB_WORKFLOW_FILE (build.yml), EXE_MAX_PER_HOUR (10)
const express = require("express");
const multer = require("multer");
const sharp = require("sharp");
const { nanoid } = require("nanoid");
const path = require("path");
const fs = require("fs");
const { Readable } = require("stream");
require("dotenv").config({ path: path.join(__dirname, "..", "..", ".env.exe") });
const { requireLogin, requireMaster } = require("../lib/middleware");

const router = express.Router();
// Por ahora solo la cuenta Master (igual que "Crear IPA Nueva"). Para abrirlo a mas rangos,
// cambiar requireMaster por otro middleware de lib/middleware.js.
router.use(requireLogin, requireMaster);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.mimetype)) return cb(new Error("El logo debe ser PNG, JPG o WEBP."));
    cb(null, true);
  },
});

function cfg() {
  const e = process.env;
  if (!e.EXE_GITHUB_TOKEN) return null;
  return {
    token: e.EXE_GITHUB_TOKEN,
    owner: e.EXE_GITHUB_OWNER || "AgusOwner",
    repo: e.EXE_GITHUB_REPO || "OptimizerBuilder",
    ref: e.EXE_GITHUB_REF || "main",
    workflow: e.EXE_GITHUB_WORKFLOW_FILE || "build.yml",
    maxPerHour: Number(e.EXE_MAX_PER_HOUR) || 10,
  };
}

async function githubApi(urlPath, method, token, body) {
  return fetch(`https://api.github.com${urlPath}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}

// ------------------------------------------------------------ historial propio
const storeFile = path.join(__dirname, "..", "..", "data", "exe-builds.json");
function readStore() {
  try {
    const v = JSON.parse(fs.readFileSync(storeFile, "utf8"));
    return Array.isArray(v) ? v : [];
  } catch (_) {
    return [];
  }
}
function writeStore(rows) {
  fs.mkdirSync(path.dirname(storeFile), { recursive: true });
  const tmp = storeFile + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(rows, null, 2), "utf8");
  fs.renameSync(tmp, storeFile);
}
function updateRow(id, patch) {
  const rows = readStore();
  const i = rows.findIndex((r) => r.id === id);
  if (i < 0) return null;
  rows[i] = { ...rows[i], ...patch };
  writeStore(rows);
  return rows[i];
}

const NAME_RE = /^[\p{L}\p{N} ._-]{1,24}$/u;
const SHORT_RE = /^[\p{L}\p{N} ._-]{0,30}$/u;
const BIO_RE = /^[\p{L}\p{N} .,;:!?()%/_'-]{0,280}$/u;

router.get("/info", (req, res) => {
  const c = cfg();
  res.json({ configured: Boolean(c) });
});

router.get("/builds", (req, res) => {
  const safe = (b) => ({ id: b.id, name: b.name, color: b.color, status: b.status, error: b.error || "", hasLogo: b.hasLogo, createdAt: b.createdAt });
  res.json({ builds: readStore().filter((b) => !b.deletedAt).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 100).map(safe) });
});

// Logo -> WEBP 256x256 en base64 (cabe en el limite de 65 535 caracteres de las entradas del workflow).
async function logoToBase64(buffer) {
  const base = sharp(buffer, { limitInputPixels: 80_000_000 }).resize(256, 256, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } });
  for (const quality of [90, 80, 70, 55, 40]) {
    const b64 = (await base.clone().webp({ quality }).toBuffer()).toString("base64");
    if (b64.length <= 48000) return b64;
  }
  throw new Error("logo_too_complex");
}

router.post("/builds", upload.single("logo"), async (req, res) => {
  const c = cfg();
  if (!c) return res.status(503).json({ error: "not_configured", message: "El servicio de creacion no esta configurado todavia." });

  const body = req.body || {};
  const name = String(body.name || "").trim();
  const color = String(body.color || "#e5151f").trim();
  if (!NAME_RE.test(name)) {
    return res.status(400).json({ error: "invalid_name", message: "El nombre puede tener letras, numeros, espacios, punto, guion y guion bajo (maximo 24 caracteres)." });
  }
  if (!/^#?[0-9a-fA-F]{6}$/.test(color)) {
    return res.status(400).json({ error: "invalid_color", message: "El color debe ser un hex valido, ej: #3CD616." });
  }
  const optional = {};
  for (const [field, key, re, label] of [["ownerName", "owner_name", SHORT_RE, "Nombre del creador"], ["realName", "real_name", SHORT_RE, "Nombre real"], ["developedBy", "developed_by", SHORT_RE, "Developed by"], ["bio", "bio", BIO_RE, "Descripcion"]]) {
    const v = String(body[field] || "").trim();
    if (v) {
      if (!re.test(v)) return res.status(400).json({ error: "invalid_field", message: `${label}: usa solo letras, numeros y signos basicos.` });
      optional[key] = v;
    }
  }

  // KeyAuth propio (opcional): si se manda, los tres datos son obligatorios
  const ka = [String(body.kaName || "").trim(), String(body.kaOwnerId || "").trim(), String(body.kaVersion || "").trim()];
  if (ka.some(Boolean)) {
    if (!/^[A-Za-z0-9 ._-]{1,40}$/.test(ka[0])) return res.status(400).json({ error: "invalid_keyauth", message: "KeyAuth: nombre de aplicacion invalido." });
    if (!/^[A-Za-z0-9]{6,24}$/.test(ka[1])) return res.status(400).json({ error: "invalid_keyauth", message: "KeyAuth: Owner ID invalido (6 a 24 letras o numeros)." });
    if (!/^\d+(\.\d+){1,2}$/.test(ka[2])) return res.status(400).json({ error: "invalid_keyauth", message: "KeyAuth: version invalida (ej: 1.0)." });
    const prov = String(body.kaProvider || "keyctl").trim();
    if (!["keyctl", "keyauth", "fastauth", "custom"].includes(prov)) return res.status(400).json({ error: "invalid_keyauth", message: "KeyAuth: servicio invalido." });
    let kaApi = "";
    if (prov === "custom") {
      kaApi = String(body.kaApi || "").trim();
      if (!/^https:\/\/[A-Za-z0-9.-]+(:\d{2,5})?(\/[A-Za-z0-9._~\/-]*)?$/.test(kaApi)) return res.status(400).json({ error: "invalid_keyauth", message: "KeyAuth: la direccion de la API debe empezar con https:// (ej: https://tudominio.com/api/1.1/)." });
    }
    optional.keyauth = [...ka, prov, kaApi].join(";");
  }

  // Limite por hora (evita gastar builds por error o abuso)
  const hourAgo = Date.now() - 3600 * 1000;
  const recent = readStore().filter((r) => r.userId === req.user.id && new Date(r.createdAt).getTime() > hourAgo).length;
  if (recent >= c.maxPerHour) {
    return res.status(429).json({ error: "too_many_builds", message: `Maximo ${c.maxPerHour} instaladores por hora. Intenta mas tarde.` });
  }

  let logoB64 = "";
  if (req.file) {
    try {
      logoB64 = await logoToBase64(req.file.buffer);
    } catch (err) {
      const tooBig = err && err.message === "logo_too_complex";
      return res.status(400).json({
        error: tooBig ? "logo_too_complex" : "invalid_logo",
        message: tooBig ? "El logo es demasiado detallado. Prueba con una version mas simple o mas pequena." : "No se pudo leer el logo. Usa un PNG, JPG o WEBP normal.",
      });
    }
  }

  const id = nanoid(16).replace(/[^A-Za-z0-9_-]/g, "x");
  const inputs = { request_id: id, name, color: color.startsWith("#") ? color : `#${color}`, ...optional };
  if (logoB64) inputs.logo_b64 = logoB64;

  try {
    const dispatch = await githubApi(`/repos/${c.owner}/${c.repo}/actions/workflows/${encodeURIComponent(c.workflow)}/dispatches`, "POST", c.token, { ref: c.ref, inputs });
    if (!dispatch.ok) throw new Error(`pedido rechazado: ${dispatch.status} ${(await dispatch.text()).slice(0, 300)}`);
    const row = {
      id,
      userId: req.user.id,
      name,
      color: inputs.color,
      hasLogo: Boolean(logoB64),
      status: "en cola",
      createdAt: new Date().toISOString(),
    };
    writeStore([...readStore(), row]);
    res.json({ ok: true, build: { id: row.id, name: row.name, color: row.color, status: row.status } });
  } catch (err) {
    console.error("[exe-builds] error:", err);
    res.status(502).json({ error: "service_error", message: "No se pudo crear el instalador ahora. Intentalo de nuevo en un momento." });
  }
});

// ------------------------------------------------------------ estado / descarga
const FINAL = ["listo", "fallo"];

function loadRow(req, res) {
  const row = readStore().find((r) => r.id === req.params.id && !r.deletedAt);
  if (!row) {
    res.status(404).json({ error: "build_not_found", message: "Ese instalador no existe." });
    return null;
  }
  return row;
}

async function findRun(c, row) {
  if (row.runId) {
    const r = await githubApi(`/repos/${c.owner}/${c.repo}/actions/runs/${row.runId}`, "GET", c.token);
    if (r.ok) return r.json();
  }
  const r = await githubApi(`/repos/${c.owner}/${c.repo}/actions/workflows/${encodeURIComponent(c.workflow)}/runs?event=workflow_dispatch&per_page=50`, "GET", c.token);
  if (!r.ok) throw new Error(`respuesta ${r.status} al buscar la ejecucion`);
  const runs = (await r.json()).workflow_runs || [];
  return runs.find((x) => String(x.display_title || x.name || "").includes(`build ${row.id}`)) || null;
}

function statusFromRun(run) {
  if (!run) return "en cola";
  if (run.status !== "completed") return run.status === "in_progress" ? "compilando" : "en cola";
  return run.conclusion === "success" ? "listo" : "fallo";
}

// Texto del primer error del workflow (los pasos lo dejan como "annotation")
async function failureReason(c, run) {
  try {
    const jobs = await githubApi(`/repos/${c.owner}/${c.repo}/actions/runs/${run.id}/jobs`, "GET", c.token);
    const job = ((await jobs.json()).jobs || [])[0];
    if (!job) return "";
    const ann = await githubApi(`/repos/${c.owner}/${c.repo}/check-runs/${job.id}/annotations`, "GET", c.token);
    const list = ann.ok ? await ann.json() : [];
    const first = list.find((a) => a.annotation_level === "failure") || list[0];
    return first ? `${first.title ? first.title + ": " : ""}${first.message}`.slice(0, 600) : "";
  } catch (_) {
    return "";
  }
}

router.get("/builds/:id/status", async (req, res) => {
  const row = loadRow(req, res);
  if (!row) return;
  if (FINAL.includes(row.status)) return res.json({ status: row.status, error: row.error || "", ready: row.status === "listo" });
  const c = cfg();
  if (!c) return res.json({ status: row.status });
  try {
    const run = await findRun(c, row);
    const status = statusFromRun(run);
    const patch = { status };
    if (run) { patch.runId = run.id; patch.runUrl = run.html_url; }
    if (status === "listo") {
      const rel = await githubApi(`/repos/${c.owner}/${c.repo}/releases/tags/build-${encodeURIComponent(row.id)}`, "GET", c.token);
      const asset = rel.ok ? ((await rel.json()).assets || []).find((a) => /-Setup\.exe$/.test(a.name)) : null;
      if (asset) { patch.downloadUrl = asset.browser_download_url; patch.fileName = asset.name; patch.size = asset.size; }
      else { patch.status = "compilando"; } // el release aun se esta publicando
    } else if (status === "fallo") {
      patch.detail = (await failureReason(c, run)) || "sin detalle";
      patch.error = "No se pudo crear el instalador. Intentalo de nuevo.";
      console.error(`[exe-builds] fallo ${row.id}: ${patch.detail}`);
    }
    updateRow(row.id, patch);
    res.json({ status: patch.status, error: patch.error || "", ready: patch.status === "listo" });
  } catch (err) {
    console.error("[exe-builds] status:", err);
    res.status(502).json({ error: "service_error", message: "No se pudo consultar el estado ahora." });
  }
});

// La descarga sale por este servidor (el navegador nunca ve de donde viene el archivo).
router.get("/builds/:id/download", async (req, res) => {
  const row = loadRow(req, res);
  if (!row) return;
  if (row.status !== "listo" || !row.downloadUrl) return res.status(409).json({ error: "not_ready", message: "El instalador todavia no esta listo." });
  let u;
  try { u = new URL(row.downloadUrl); } catch (_) { u = null; }
  if (!u || u.protocol !== "https:" || u.hostname !== "github.com") return res.status(502).json({ error: "download_error", message: "No se pudo descargar el instalador." });
  const ac = new AbortController();
  res.on("close", () => ac.abort());
  try {
    const up = await fetch(row.downloadUrl, { redirect: "follow", signal: ac.signal });
    if (!up.ok || !up.body) throw new Error(`descarga HTTP ${up.status}`);
    const name = String(row.fileName || "installer-Setup.exe").replace(/[^A-Za-z0-9._-]+/g, "_");
    res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader("Content-Disposition", `attachment; filename="${name}"`);
    res.setHeader("Cache-Control", "private, no-store");
    const len = up.headers.get("content-length");
    if (len) res.setHeader("Content-Length", len);
    Readable.fromWeb(up.body).on("error", () => res.destroy()).pipe(res);
  } catch (err) {
    console.error("[exe-builds] descarga:", err.message);
    if (!res.headersSent) res.status(502).json({ error: "download_error", message: "No se pudo descargar el instalador. Intentalo de nuevo." });
    else res.destroy();
  }
});

// Quita el instalador SOLO de esta lista (no borra nada en GitHub).
router.delete("/builds/:id", (req, res) => {
  const row = loadRow(req, res);
  if (!row) return;
  updateRow(row.id, { deletedAt: new Date().toISOString() });
  res.json({ ok: true });
});

module.exports = router;
