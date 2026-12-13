'use strict';
// Licencias propias (opcional): formato "NombreApp;OwnerID;Version[;servicio[;direccion]]".
// servicio: keyctl (por defecto), keyauth (keyauth.win) o fast (tu propio servidor de licencias; exige la direccion).
const fs = require('fs');
const path = require('path');

const PROVIDERS = /^(|keyctl|keyauth|fast)$/;
// Direccion de la API de Fast: http(s)://host[:puerto][/ruta]. Sin usuario, sin parametros, sin espacios.
const API_RE = /^https?:\/\/[A-Za-z0-9.\-]{1,100}(:\d{1,5})?(\/[A-Za-z0-9._\-\/]{0,100})?$/;

function parseKeyauth(raw) {
  const [name, owner, ver, prov = '', url = ''] = String(raw || '').split(';').map((x) => (x || '').trim());
  if (!PROVIDERS.test(prov)) throw new Error('KeyAuth: servicio invalido');
  if (!/^[A-Za-z0-9 ._-]{1,40}$/.test(name || '')) throw new Error('KeyAuth: nombre de aplicacion invalido');
  if (!/^[A-Za-z0-9]{6,24}$/.test(owner || '')) throw new Error('KeyAuth: Owner ID invalido');
  if (!/^\d+(\.\d+){1,2}$/.test(ver || '')) throw new Error('KeyAuth: version invalida');
  let api = '';
  if (prov === 'fast') {
    if (!API_RE.test(url)) throw new Error('Fast: direccion de la API invalida');
    api = url.endsWith('/') ? url : url + '/';
  } else if (url) {
    throw new Error('KeyAuth: la direccion solo se admite con el servicio fast');
  }
  return { name, owner, ver, prov, api };
}

// Aplica los datos al keyauth.json de la app generada. Devuelve true si cambio algo.
function applyKeyauth(outDir, raw) {
  if (!String(raw || '').trim()) return false;
  const k = parseKeyauth(raw);
  const file = path.join(outDir, 'keyauth.json');
  const ka = JSON.parse(fs.readFileSync(file, 'utf8'));
  ka.name = k.name; ka.ownerid = k.owner; ka.version = k.ver;
  // keyauth = keyauth.win (experimental); fast = tu servidor; por defecto se queda la API de la plantilla
  if (k.prov === 'keyauth') ka.api = 'https://keyauth.win/api/1.1/';
  if (k.prov === 'fast') ka.api = k.api;
  fs.writeFileSync(file, JSON.stringify(ka, null, 2));
  return true;
}

module.exports = { parseKeyauth, applyKeyauth };
