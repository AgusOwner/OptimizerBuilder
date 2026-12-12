#!/usr/bin/env node
'use strict';
// Ejecuta un comando mostrando su salida y, si falla, deja un error visible
// en las "annotations" de GitHub (se leen por API sin necesidad de token).
const { spawn } = require('child_process');

const [cmd, label = 'paso'] = process.argv.slice(2);
let tail = '';
const p = spawn(cmd, { shell: true, stdio: ['ignore', 'pipe', 'pipe'], env: process.env });
const feed = (d) => { process.stdout.write(d); tail = (tail + d.toString()).slice(-6000); };
p.stdout.on('data', feed);
p.stderr.on('data', feed);
p.on('close', (code) => {
  if (code !== 0) {
    const esc = (s) => s.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
    const clean = tail.replace(/\u001b\[[0-9;]*m/g, '').split(/\r?\n/).filter(Boolean).slice(-25).join('\n').slice(-3000);
    console.log(`::error title=${label} fallo (codigo ${code})::${esc(clean)}`);
  }
  process.exit(code === null ? 1 : code);
});
