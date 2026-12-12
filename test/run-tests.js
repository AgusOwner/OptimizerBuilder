'use strict';
// Pruebas locales del generador. Uso: TEMPLATE_KEY=... node test/run-tests.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const sharp = require('sharp');
const assert = require('assert');
const { generate } = require('../scripts/generate');

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ob-'));
  const logo = path.join(tmp, 'logo.png');
  await sharp({ create: { width: 300, height: 180, channels: 4, background: { r: 20, g: 120, b: 220, alpha: 1 } } }).png().toFile(logo);
  let passed = 0;
  const ok = (m) => { passed++; console.log('  ok - ' + m); };

  const cases = [
    { name: 'Argent Pro', color: '#22e55c', logo },
    { name: 'NovaX', color: '#6d28d9' },
    { name: 'Blaze', color: 'ff8800', logo },
    { name: 'GalaxyX', color: '#00aaff', 'owner-name': 'Mi Equipo', 'real-name': 'Juan', bio: 'Optimizador oficial.' },
  ];
  for (const c of cases) {
    const out = path.join(tmp, c.name.replace(/\W/g, ''));
    const info = await generate({ ...c, out });
    const css = fs.readFileSync(path.join(out, 'src/styles.css'), 'utf8');
    assert(css.includes(info.accent), 'acento en css');
    const html = fs.readFileSync(path.join(out, 'src/index.html'), 'utf8');
    assert(html.includes(`<title>${info.name}</title>`), 'titulo');
    ok(`${c.name} ${info.accent}`);
  }

  // entradas hostiles: no deben romper ni inyectar codigo
  const hostile = path.join(tmp, 'hostile');
  await generate({ name: "A'b`${process.exit(1)}`<script>alert(1)</script>", color: '#123456', bio: '</p><script>x</script> `${1}`', 'owner-name': '"><img src=x onerror=1>', out: hostile });
  const app = fs.readFileSync(path.join(hostile, 'src/app.js'), 'utf8') + fs.readFileSync(path.join(hostile, 'src/index.html'), 'utf8');
  assert(!/<script>(alert|x)|<img src=x|\$\{process|`\$\{1\}`/.test(app), 'sin inyeccion');
  ok('entradas hostiles saneadas');

  // errores esperados
  const fails = [
    [{ name: 'X', color: 'zzz', out: path.join(tmp, 'e1') }, /Color invalido/],
    [{ name: 'X', logo: path.join(tmp, 'noexiste.png'), out: path.join(tmp, 'e2') }, /ENOENT/],
    [{ name: 'X', key: 'incorrecta', out: path.join(tmp, 'e3') }, /TEMPLATE_KEY incorrecta/],
  ];
  for (const [opts, re] of fails) {
    await assert.rejects(() => generate(opts), re);
    ok('error esperado: ' + re);
  }
  fs.writeFileSync(path.join(tmp, 'mala.png'), 'no soy una imagen');
  await assert.rejects(() => generate({ name: 'X', logo: path.join(tmp, 'mala.png'), out: path.join(tmp, 'e4') }), /no es una imagen valida/);
  ok('logo invalido rechazado');

  console.log(`\n${passed} pruebas correctas`);
  fs.rmSync(tmp, { recursive: true, force: true });
})().catch((e) => { console.error('FALLO: ' + (e.stack || e.message)); process.exit(1); });
