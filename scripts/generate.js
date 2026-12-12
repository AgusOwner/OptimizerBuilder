#!/usr/bin/env node
'use strict';
/**
 * Genera el codigo fuente de la app ya con la marca elegida (nombre, logo, color, datos del creador).
 * Uso:  node scripts/generate.js --out build/app [--name X --color #hex --logo ruta.png ...]
 * Tambien lee variables de entorno IN_NAME, IN_COLOR, IN_LOGO_B64, IN_OWNER_NAME,
 * IN_REAL_NAME, IN_DEVELOPED_BY, IN_BIO, IN_VERSION, IN_KEYAUTH y el secreto TEMPLATE_KEY.
 */
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const { makeMapper, recolor } = require('./lib/color');
const { cleanName, cleanText, slugify, splitBrand } = require('./lib/brand');
const { buildIco } = require('./lib/ico');
const { decryptTo } = require('./lib/template');
const { verify } = require('./verify');

const ELECTRON_VERSION = '45.5.0';
const MAX_LOGO_BYTES = 8 * 1024 * 1024;

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) out[argv[i].slice(2)] = argv[++i];
  }
  return out;
}

async function loadLogo(opts) {
  if (opts.logo) return fs.readFileSync(opts.logo);
  if (process.env.IN_LOGO_B64) {
    const b64 = process.env.IN_LOGO_B64.replace(/^data:[^,]*,/, '').replace(/\s+/g, '');
    const buf = Buffer.from(b64, 'base64');
    if (!buf.length) throw new Error('logo_b64 vacio o invalido');
    return buf;
  }
  const url = process.env.IN_LOGO_URL;
  if (url) {
    const u = new URL(url);
    if (u.protocol !== 'https:') throw new Error('logo_url debe ser https');
    const res = await fetch(u, { signal: AbortSignal.timeout(30000), redirect: 'follow' });
    if (!res.ok) throw new Error('No se pudo descargar el logo: HTTP ' + res.status);
    const len = Number(res.headers.get('content-length') || 0);
    if (len > MAX_LOGO_BYTES) throw new Error('El logo pesa demasiado (max 8 MB)');
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_LOGO_BYTES) throw new Error('El logo pesa demasiado (max 8 MB)');
    return buf;
  }
  return null;
}

function initialsOf(name) {
  const parts = name.split(/[\s._-]+/).filter(Boolean);
  const s = parts.length > 1 ? parts[0][0] + parts[1][0] : name.slice(0, 2);
  return s.toUpperCase().replace(/[<>&"']/g, '');
}

async function placeholderLogo(name, accent) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${accent}"/><stop offset="1" stop-color="#101014"/></linearGradient></defs>
  <rect width="512" height="512" rx="112" fill="url(#g)"/>
  <text x="256" y="330" font-family="Segoe UI, Arial, sans-serif" font-size="230" font-weight="700" fill="#ffffff" text-anchor="middle">${initialsOf(name)}</text></svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

async function normalizeLogo(buf) {
  let img;
  try {
    img = sharp(buf, { limitInputPixels: 80_000_000 });
    const meta = await img.metadata();
    if (!meta.width || !meta.height) throw new Error('sin dimensiones');
  } catch (e) {
    throw new Error('El logo no es una imagen valida (PNG, JPG, WEBP o SVG): ' + e.message);
  }
  return sharp(buf, { limitInputPixels: 80_000_000 })
    .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png().toBuffer();
}

function sub(file, pairs) {
  let text = fs.readFileSync(file, 'utf8');
  for (const [re, repl, min] of pairs) {
    let n = 0;
    text = text.replace(re, (...a) => { n++; return typeof repl === 'function' ? repl(...a) : repl; });
    if (n < min) throw new Error(`La plantilla cambio: ${path.basename(file)} patron ${re} coincidio ${n} veces (minimo ${min})`);
  }
  fs.writeFileSync(file, text);
}

async function generate(opts = {}) {
  const env = process.env;
  const outDir = path.resolve(opts.out || 'build/app');
  const templateFile = path.resolve(opts.template || path.join(__dirname, '..', 'template', 'template.enc'));

  const name = cleanName(opts.name ?? env.IN_NAME, 'MyOptimizer', 24);
  const colorIn = (opts.color ?? env.IN_COLOR) || '#e5151f';
  const mapper = makeMapper(colorIn);
  const slug = slugify(name);
  const ownerName = cleanName(opts['owner-name'] ?? env.IN_OWNER_NAME, name, 30);
  const realName = cleanName(opts['real-name'] ?? env.IN_REAL_NAME, '', 30);
  const developedBy = cleanName(opts['developed-by'] ?? env.IN_DEVELOPED_BY, name, 30);
  const version = /^\d+\.\d+\.\d+$/.test((opts.version ?? env.IN_VERSION) || '') ? (opts.version ?? env.IN_VERSION) : '1.1.0';
  const bio = cleanText(opts.bio ?? env.IN_BIO,
    `${name} is a Windows optimizer that cleans temporary files, trims memory and applies reversible tweaks.`, 280);
  const [brandA, brandB] = splitBrand(name);

  // 1) Abrir la plantilla cifrada
  const key = opts.key || env.TEMPLATE_KEY;
  const nFiles = decryptTo(templateFile, key, outDir);
  console.log(`Plantilla abierta: ${nFiles} archivos`);

  // 1b) KeyAuth propio (opcional): formato "NombreApp;OwnerID;Version". Sin esto se conserva el de la plantilla.
  const kaRaw = String(opts.keyauth ?? env.IN_KEYAUTH ?? '').trim();
  if (kaRaw) {
    const [kaName, kaOwner, kaVer, kaProv = ''] = kaRaw.split(';').map((x) => (x || '').trim());
    if (!/^(|keyctl|keyauth)$/.test(kaProv)) throw new Error('KeyAuth: servicio invalido');
    if (!/^[A-Za-z0-9 ._-]{1,40}$/.test(kaName || '')) throw new Error('KeyAuth: nombre de aplicacion invalido');
    if (!/^[A-Za-z0-9]{6,24}$/.test(kaOwner || '')) throw new Error('KeyAuth: Owner ID invalido');
    if (!/^\d+(\.\d+){1,2}$/.test(kaVer || '')) throw new Error('KeyAuth: version invalida');
    const kaFile = path.join(outDir, 'keyauth.json');
    const ka = JSON.parse(fs.readFileSync(kaFile, 'utf8'));
    ka.name = kaName; ka.ownerid = kaOwner; ka.version = kaVer;
    // "keyauth" = keyauth.win (experimental); por defecto se queda la API de keyctl.best de la plantilla
    if (kaProv === 'keyauth') ka.api = 'https://keyauth.win/api/1.1/';
    fs.writeFileSync(kaFile, JSON.stringify(ka, null, 2));
    console.log('KeyAuth propio aplicado');
  }

  // 2) Logo
  const raw = await loadLogo(opts);
  const logoPng = await normalizeLogo(raw || await placeholderLogo(name, mapper.accent));
  const assets = path.join(outDir, 'assets');
  fs.mkdirSync(assets, { recursive: true });
  for (const f of ['icon.png', 'icon-512.png', 'tiger.png', 'owner.png']) fs.writeFileSync(path.join(assets, f), logoPng);
  fs.writeFileSync(path.join(assets, 'icon.ico'), await buildIco(logoPng));
  console.log(raw ? 'Logo del usuario aplicado' : 'Sin logo: se genero uno con las iniciales');

  // 3) Textos
  sub(path.join(outDir, 'src/index.html'), [
    [/TryhardX tiger/g, () => `${name} logo`, 1],
    [/Tryhard<b>X<\/b>/g, () => `${brandA}<b>${brandB}</b>`, 1],
    [/Tryhard<span>X<\/span>/g, () => `${brandA}<span>${brandB}</span>`, 2],
    [/TryhardX/g, () => name, 3],
  ]);
  sub(path.join(outDir, 'src/app.js'), [
    [/\.\.\/assets\/report\.jpg/g, '../assets/owner.png', 1],
    [/alt="Report, creator of TryhardX"/g, () => `alt="${ownerName}"`, 1],
    [/<h3>Report<\/h3>/g, () => `<h3>${ownerName}</h3>`, 1],
    [/<div class="owner-meta"><span>Real name<\/span><b>Yasser<\/b><\/div>\s*/g,
      () => (realName ? `<div class="owner-meta"><span>Real name</span><b>${realName}</b></div>\n            ` : ''), 1],
    [/<b>Self Report<\/b>/g, () => `<b>${developedBy}</b>`, 1],
    [/(<p class="owner-bio">)[^<]*(<\/p>)/g, (m, a, b) => a + bio + b, 1],
    [/TryhardX/g, () => name, 8],
  ]);
  sub(path.join(outDir, 'main.js'), [
    [/title: 'TryhardX'/g, () => `title: '${name}'`, 1],
    [/com\.tryhardx\.optimizer/g, () => `com.${slug}.optimizer`, 1],
  ]);

  // 4) Colores
  let recolored = 0;
  for (const f of ['src/styles.css', 'src/index.html', 'src/app.js']) {
    const p = path.join(outDir, f);
    const r = recolor(fs.readFileSync(p, 'utf8'), mapper);
    fs.writeFileSync(p, r.text);
    recolored += r.count;
  }
  if (recolored < 50) throw new Error('Recoloreado sospechosamente bajo: ' + recolored);
  console.log(`Color ${mapper.accent}: ${recolored} valores recoloreados`);

  // 5) package.json con la configuracion de electron-builder
  const pkg = {
    name: `${slug}-optimizer`,
    productName: name,
    version,
    description: `${name} Optimizer - a dark, square dashboard to clean temp files, trim memory and tune Windows.`,
    author: ownerName,
    license: 'MIT',
    main: 'main.js',
    build: {
      appId: `com.${slug}.optimizer`,
      productName: name,
      electronVersion: ELECTRON_VERSION,
      npmRebuild: false,
      directories: { output: 'dist' },
      files: ['**/*', '!dist/**'],
      asar: true,
      win: {
        target: [{ target: 'nsis', arch: ['x64'] }],
        icon: 'assets/icon.ico',
        requestedExecutionLevel: 'asInvoker',
        artifactName: `${slug}-Setup.\${ext}`,
      },
      nsis: {
        oneClick: true,
        perMachine: false,
        runAfterFinish: true,
        createDesktopShortcut: true,
        shortcutName: name,
        installerIcon: 'assets/icon.ico',
        uninstallerIcon: 'assets/icon.ico',
      },
    },
  };
  fs.writeFileSync(path.join(outDir, 'package.json'), JSON.stringify(pkg, null, 2));

  // 6) Verificacion
  const info = { name, slug, accent: mapper.accent, version, ownerName, outDir };
  await verify(outDir, info);
  console.log('Generado y verificado: ' + JSON.stringify({ name, slug, accent: mapper.accent, version }));
  return info;
}

module.exports = { generate };

if (require.main === module) {
  generate(parseArgs(process.argv.slice(2))).catch((e) => {
    console.error('ERROR: ' + e.message);
    process.exit(1);
  });
}
