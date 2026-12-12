#!/usr/bin/env node
'use strict';
// Solo para mantenimiento local: cifra una carpeta con la plantilla -> template/template.enc
// Uso: TEMPLATE_KEY=... node scripts/encrypt-template.js <carpeta> [salida]
const fs = require('fs');
const path = require('path');
const { encryptDir } = require('./lib/template');
const dir = process.argv[2];
const out = process.argv[3] || path.join(__dirname, '..', 'template', 'template.enc');
const key = process.env.TEMPLATE_KEY;
if (!dir || !key) { console.error('Uso: TEMPLATE_KEY=... node scripts/encrypt-template.js <carpeta> [salida]'); process.exit(1); }
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, encryptDir(dir, key));
console.log('Plantilla cifrada en ' + out + ' (' + fs.statSync(out).size + ' bytes)');
