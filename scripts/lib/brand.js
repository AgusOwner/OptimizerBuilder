'use strict';
// Validacion y preparacion de textos. TODO texto que entra aqui termina dentro de
// HTML y de JavaScript (cadenas y plantillas), asi que solo se permiten caracteres seguros.

const SAFE_NAME = /[^\p{L}\p{N} ._-]/gu;
const SAFE_TEXT = /[^\p{L}\p{N} .,;:!?()%/_'-]/gu;

function cleanName(v, fallback, max) {
  let s = String(v == null ? '' : v).normalize('NFC').replace(SAFE_NAME, '').replace(/\s+/g, ' ').trim();
  if (s.length > max) s = s.slice(0, max).trim();
  return s || fallback;
}

function cleanText(v, fallback, max) {
  let s = String(v == null ? '' : v).normalize('NFC').replace(/'/g, '’').replace(SAFE_TEXT, '').replace(/\s+/g, ' ').trim();
  if (s.length > max) s = s.slice(0, max).trim();
  return s || fallback;
}

function slugify(name) {
  const s = name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  return s || 'optimizer';
}

// "ArgentBosst" -> ["Argent","Bosst"]; "Mi Marca" -> ["Mi","Marca"]; "TryhardX" -> ["Tryhard","X"]
function splitBrand(name) {
  if (/\s/.test(name)) {
    const i = name.indexOf(' ');
    return [name.slice(0, i + 1), name.slice(i + 1)];
  }
  const m = name.match(/^(.{2,}?)([A-ZÀ-Ý][^A-ZÀ-Ý]*)$/u);
  if (m) return [m[1], m[2]];
  return [name, ''];
}

function escapeHtml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

module.exports = { cleanName, cleanText, slugify, splitBrand, escapeHtml };
