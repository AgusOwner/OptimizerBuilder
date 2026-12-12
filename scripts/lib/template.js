'use strict';
// La plantilla (codigo de la app + keyauth.json) NO esta en claro en el repo publico:
// se guarda cifrada con AES-256-GCM y solo se abre con el secreto TEMPLATE_KEY.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const MAGIC = Buffer.from('OPTB1');

function walk(dir, base = dir, out = {}) {
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    if (fs.statSync(p).isDirectory()) walk(p, base, out);
    else out[path.relative(base, p).split(path.sep).join('/')] = fs.readFileSync(p).toString('base64');
  }
  return out;
}

function encryptDir(dir, key) {
  const plain = zlib.gzipSync(Buffer.from(JSON.stringify({ files: walk(dir) })), { level: 9 });
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12);
  const k = crypto.scryptSync(key, salt, 32);
  const c = crypto.createCipheriv('aes-256-gcm', k, iv);
  const enc = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.concat([MAGIC, salt, iv, c.getAuthTag(), enc]);
}

function decryptTo(file, key, outDir) {
  if (!key) throw new Error('Falta el secreto TEMPLATE_KEY');
  const buf = fs.readFileSync(file);
  if (!buf.subarray(0, 5).equals(MAGIC)) throw new Error('template.enc no es valido');
  const salt = buf.subarray(5, 21), iv = buf.subarray(21, 33), tag = buf.subarray(33, 49), enc = buf.subarray(49);
  const d = crypto.createDecipheriv('aes-256-gcm', crypto.scryptSync(key, salt, 32), iv);
  d.setAuthTag(tag);
  let plain;
  try { plain = Buffer.concat([d.update(enc), d.final()]); }
  catch { throw new Error('TEMPLATE_KEY incorrecta: no se pudo abrir la plantilla'); }
  const { files } = JSON.parse(zlib.gunzipSync(plain).toString());
  fs.rmSync(outDir, { recursive: true, force: true });
  for (const [rel, b64] of Object.entries(files)) {
    if (rel.includes('..')) throw new Error('ruta invalida en plantilla');
    const dest = path.join(outDir, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, Buffer.from(b64, 'base64'));
  }
  return Object.keys(files).length;
}

module.exports = { encryptDir, decryptTo };
