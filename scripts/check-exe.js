#!/usr/bin/env node
'use strict';
// Comprueba que el instalador exista, tenga tamano razonable y cabecera de ejecutable de Windows.
const fs = require('fs');
const path = require('path');
const dir = process.argv[2];
const exes = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('-Setup.exe')) : [];
if (exes.length !== 1) { console.error('Se esperaba 1 instalador *-Setup.exe y hay ' + exes.length); process.exit(1); }
const p = path.join(dir, exes[0]);
const size = fs.statSync(p).size;
const head = Buffer.alloc(2);
const fd = fs.openSync(p, 'r'); fs.readSync(fd, head, 0, 2, 0); fs.closeSync(fd);
if (head.toString() !== 'MZ') { console.error('El archivo no es un ejecutable de Windows'); process.exit(1); }
if (size < 50 * 1024 * 1024) { console.error('Instalador demasiado pequeno: ' + size + ' bytes'); process.exit(1); }
console.log(`OK ${exes[0]} (${(size / 1048576).toFixed(1)} MB)`);
