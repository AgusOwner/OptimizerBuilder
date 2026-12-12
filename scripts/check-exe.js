#!/usr/bin/env node
'use strict';
// Comprueba el resultado de electron-builder: instalador valido, .exe de la app renombrado
// y app.asar con el contenido esperado.   Uso: node scripts/check-exe.js build/app/dist
const fs = require('fs');
const path = require('path');

function fail(msg) { console.error(msg); process.exit(1); }
function isPE(p) {
  const head = Buffer.alloc(2);
  const fd = fs.openSync(p, 'r'); fs.readSync(fd, head, 0, 2, 0); fs.closeSync(fd);
  return head.toString() === 'MZ';
}

function readAsar(file) {
  const fd = fs.openSync(file, 'r');
  const h = Buffer.alloc(16); fs.readSync(fd, h, 0, 16, 0);
  const headerSize = h.readUInt32LE(4), jsonLen = h.readUInt32LE(12), base = 8 + headerSize;
  const jb = Buffer.alloc(jsonLen); fs.readSync(fd, jb, 0, jsonLen, 16);
  const tree = JSON.parse(jb.toString());
  const find = (rel) => rel.split('/').reduce((n, k) => (n && n.files ? n.files[k] : undefined), tree);
  const read = (rel) => {
    const e = find(rel);
    if (!e || e.files) return null;
    const b = Buffer.alloc(e.size); fs.readSync(fd, b, 0, e.size, base + Number(e.offset));
    return b;
  };
  return { find, read, close: () => fs.closeSync(fd) };
}

const dir = process.argv[2];
const exes = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('-Setup.exe')) : [];
if (exes.length !== 1) fail('Se esperaba 1 instalador *-Setup.exe y hay ' + exes.length);
const setup = path.join(dir, exes[0]);
const size = fs.statSync(setup).size;
if (!isPE(setup)) fail('El instalador no es un ejecutable de Windows');
if (size < 50 * 1024 * 1024) fail('Instalador demasiado pequeno: ' + size + ' bytes');

const pkg = JSON.parse(fs.readFileSync(path.join(dir, '..', 'package.json'), 'utf8'));
const unpacked = path.join(dir, 'win-unpacked');
const appExe = path.join(unpacked, pkg.productName + '.exe');
if (!fs.existsSync(appExe)) fail(`No existe ${pkg.productName}.exe dentro de win-unpacked`);
if (!isPE(appExe) || fs.statSync(appExe).size < 100 * 1024 * 1024) fail('El .exe de la app es invalido o muy pequeno');
if (fs.existsSync(path.join(unpacked, 'TryhardX.exe')) && pkg.productName !== 'TryhardX') fail('Quedo TryhardX.exe en la app');

const asar = readAsar(path.join(unpacked, 'resources', 'app.asar'));
for (const f of ['main.js', 'preload.js', 'keyauth.json', 'src/index.html', 'src/app.js', 'src/styles.css', 'assets/icon.png', 'assets/icon.ico', 'assets/owner.png']) {
  if (!asar.find(f)) fail('Falta en app.asar: ' + f);
}
const inner = JSON.parse(asar.read('package.json').toString());
if (inner.productName !== pkg.productName) fail('productName distinto dentro de app.asar');
if (/TryhardX/.test(asar.read('src/index.html').toString())) fail('app.asar conserva el nombre original en index.html');
asar.close();

console.log(`OK ${exes[0]} (${(size / 1048576).toFixed(1)} MB) | app: ${pkg.productName}.exe | asar verificado`);
