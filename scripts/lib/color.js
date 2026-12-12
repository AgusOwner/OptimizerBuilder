'use strict';
// Utilidades de color: convierte la paleta amarilla de la plantilla a cualquier color elegido.

function parseHex(input) {
  let h = String(input || '').trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(h)) h = h.split('').map((c) => c + c).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(h)) throw new Error('Color invalido: usa formato #RRGGBB');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return [h, s, l];
}

function hslToRgb(h, s, l) {
  h = ((h % 360) + 360) % 360 / 360;
  if (s === 0) { const v = Math.round(l * 255); return [v, v, v]; }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const f = (t) => {
    if (t < 0) t += 1; if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [f(h + 1 / 3), f(h), f(h - 1 / 3)].map((v) => Math.round(v * 255));
}

const toHex = (r, g, b) => '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('');

function luminance(r, g, b) {
  const c = [r, g, b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

// Acento de la plantilla original (#ffd21e): matiz 48, saturacion 1, luminosidad .56
const BASE = { h: 48, s: 1, l: 0.56 };
const FAMILY = { hMin: 38, hMax: 53 }; // matices amarillos que forman la "familia acento"

function makeMapper(accentHex) {
  const [R, G, B] = parseHex(accentHex);
  let [H1, S1, L1] = rgbToHsl(R, G, B);
  // Evita acentos casi negros o casi blancos (la interfaz es oscura y se vuelve ilegible)
  const clamped = Math.max(0.18, Math.min(0.85, L1));
  const exact = clamped === L1;
  L1 = clamped;
  const accentRgb = exact ? [R, G, B] : hslToRgb(H1, S1, L1);
  const lum = luminance(...accentRgb);
  const textOnAccent = lum > 0.4 ? null : [255, 255, 255]; // null = usar tinte oscuro del mismo matiz

  function mapAccent(r, g, b) {
    const [h, s, l] = rgbToHsl(r, g, b);
    const nh = H1 + (h - BASE.h) * 0.5;
    const ns = Math.min(1, s * (S1 / BASE.s));
    let nl;
    if (l >= BASE.l) nl = L1 + ((l - BASE.l) / (1 - BASE.l)) * (1 - L1) * 0.96;
    else nl = L1 * (l / BASE.l);
    return hslToRgb(nh, ns, nl);
  }

  function mapOnAccent(r, g, b) {
    if (textOnAccent) return textOnAccent;
    const [, , l] = rgbToHsl(r, g, b);
    return hslToRgb(H1, 0.55, Math.min(0.1, l));
  }

  // Devuelve null si el color no pertenece a la familia acento (se deja igual)
  function mapColor(r, g, b) {
    if (r === 255 && g === 210 && b === 30) return accentRgb; // el acento base se cambia por el color exacto elegido
    const [h, s, l] = rgbToHsl(r, g, b);
    if (h < FAMILY.hMin || h > FAMILY.hMax || s < 0.5) return null;
    if (l < 0.1) return mapOnAccent(r, g, b);
    if (l < 0.3) return null;
    return mapAccent(r, g, b);
  }

  return { mapColor, accent: toHex(...accentRgb), accentRgb, hue: H1 };
}

// Aplica el mapeo a todo el texto: #rrggbb y rgb()/rgba()
function recolor(text, mapper) {
  let count = 0;
  text = text.replace(/#([0-9a-fA-F]{6})\b/g, (m, hx) => {
    const rgb = [0, 2, 4].map((i) => parseInt(hx.slice(i, i + 2), 16));
    const out = mapper.mapColor(...rgb);
    if (!out) return m;
    count++;
    return toHex(...out);
  });
  text = text.replace(/rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(,\s*[\d.]+\s*)?\)/g, (m, r, g, b, a) => {
    const out = mapper.mapColor(+r, +g, +b);
    if (!out) return m;
    count++;
    return (a ? 'rgba(' : 'rgb(') + out.join(', ') + (a ? a.replace(/\s+/g, '').replace(',', ', ') : '') + ')';
  });
  return { text, count };
}

module.exports = { parseHex, rgbToHsl, hslToRgb, toHex, luminance, makeMapper, recolor };
