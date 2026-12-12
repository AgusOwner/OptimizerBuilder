'use strict';
// Revisa que la app generada este completa y sin restos de la marca original.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const sharp = require('sharp');

function listFiles(dir, out = []) {
  for (const n of fs.readdirSync(dir)) {
    const p = path.join(dir, n);
    if (fs.statSync(p).isDirectory()) listFiles(p, out); else out.push(p);
  }
  return out;
}

async function verify(dir, info) {
  const problems = [];
  const read = (f) => fs.readFileSync(path.join(dir, f), 'utf8');

  // archivos obligatorios
  for (const f of ['main.js', 'preload.js', 'package.json', 'keyauth.json', 'src/index.html', 'src/app.js', 'src/styles.css',
    'assets/icon.png', 'assets/icon.ico', 'assets/tiger.png', 'assets/owner.png', 'lib/keyauth.js']) {
    if (!fs.existsSync(path.join(dir, f))) problems.push('Falta ' + f);
  }
  if (fs.existsSync(path.join(dir, 'assets/report.jpg'))) problems.push('Quedo la foto original report.jpg');

  // sintaxis de todos los .js
  for (const f of listFiles(dir).filter((p) => p.endsWith('.js') && !p.includes('node_modules'))) {
    try { new vm.Script('(function(){' + fs.readFileSync(f, 'utf8') + '\n})', { filename: f }); }
    catch (e) { problems.push(`Error de sintaxis en ${path.relative(dir, f)}: ${e.message}`); }
  }

  // CSS balanceado y acento aplicado
  const css = read('src/styles.css');
  if ((css.match(/{/g) || []).length !== (css.match(/}/g) || []).length) problems.push('styles.css con llaves desbalanceadas');
  const acc = css.match(/--accent:\s*(#[0-9a-fA-F]{6})/);
  if (!acc) problems.push('No se encontro --accent en styles.css');
  else if (info.accent && acc[1].toLowerCase() !== info.accent.toLowerCase()) problems.push(`--accent es ${acc[1]} y debia ser ${info.accent}`);

  // restos de la marca/color original
  const visible = { 'src/index.html': read('src/index.html'), 'main.js': read('main.js'), 'package.json': read('package.json') };
  const appJs = read('src/app.js').replace(/window\.tryhardx|tryhardx-last-scan|tryhardx-signed-out|__tryhardxRoute/g, '');
  visible['src/app.js'] = appJs;
  for (const [f, t] of Object.entries(visible)) {
    const t2 = t.replace(/__tryhardxRoute/g, '');
    if (/tryhard/i.test(t2) && info.slug !== 'tryhardx') problems.push(`Quedo "tryhard" en ${f}`);
  }
  if (info.accent && info.accent.toLowerCase() !== '#ffd21e') {
    for (const f of ['src/styles.css', 'src/index.html']) {
      if (/#ffd21e|rgba\(255, ?210, ?30/i.test(read(f))) problems.push(`Quedo el amarillo original en ${f}`);
    }
  }
  if (/report\.jpg|Yasser|Self Report/.test(read('src/app.js'))) problems.push('Quedaron datos del autor original en app.js');

  // package.json
  try {
    const pkg = JSON.parse(read('package.json'));
    if (info.name && pkg.productName !== info.name) problems.push('productName incorrecto');
    if (!pkg.build || !pkg.build.electronVersion) problems.push('Falta build.electronVersion');
  } catch (e) { problems.push('package.json invalido: ' + e.message); }

  // iconos
  try {
    const ico = fs.readFileSync(path.join(dir, 'assets/icon.ico'));
    if (ico.readUInt16LE(0) !== 0 || ico.readUInt16LE(2) !== 1) problems.push('icon.ico con cabecera invalida');
    const count = ico.readUInt16LE(4);
    if (count < 5) problems.push('icon.ico con pocos tamanos');
    for (let i = 0; i < count; i++) {
      const size = ico.readUInt32LE(6 + i * 16 + 8), off = ico.readUInt32LE(6 + i * 16 + 12);
      const m = await sharp(ico.subarray(off, off + size)).metadata();
      if (m.format !== 'png') problems.push('entrada del ico no es PNG');
    }
    const m = await sharp(path.join(dir, 'assets/icon.png')).metadata();
    if (m.width !== 512 || m.height !== 512) problems.push('icon.png no es 512x512');
  } catch (e) { problems.push('Iconos invalidos: ' + e.message); }

  if (problems.length) throw new Error('Verificacion fallida:\n - ' + problems.join('\n - '));
  return true;
}

module.exports = { verify };

if (require.main === module) {
  verify(process.argv[2], {}).then(() => console.log('OK')).catch((e) => { console.error(e.message); process.exit(1); });
}
