'use strict';
// Prueba sin plantilla ni clave: node test/ka-test.js
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { parseKeyauth, applyKeyauth } = require('../scripts/lib/ka');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ka-'));
const reset = () => fs.writeFileSync(path.join(dir, 'keyauth.json'), JSON.stringify({ name: 'x', ownerid: 'y', version: '1.0', api: 'https://keyctl.best/api/1.1/', otro: 7 }));
const read = () => JSON.parse(fs.readFileSync(path.join(dir, 'keyauth.json'), 'utf8'));
const bad = (raw, why) => assert.throws(() => parseKeyauth(raw), why);

reset();
assert.strictEqual(applyKeyauth(dir, ''), false);
assert.strictEqual(read().api, 'https://keyctl.best/api/1.1/');                       // vacio: no cambia nada

assert.strictEqual(applyKeyauth(dir, 'Prueba;3aad9ff90711eae7;1.0;fast;http://127.0.0.1:8000/api/1.1'), true);
let j = read();
assert.deepStrictEqual([j.name, j.ownerid, j.version, j.api, j.otro], ['Prueba', '3aad9ff90711eae7', '1.0', 'http://127.0.0.1:8000/api/1.1/', 7]);

reset(); applyKeyauth(dir, 'App;ABC12345;1.0;keyauth');
assert.strictEqual(read().api, 'https://keyauth.win/api/1.1/');                       // keyauth.win igual que antes
reset(); applyKeyauth(dir, 'App;ABC12345;1.0;keyctl');
assert.strictEqual(read().api, 'https://keyctl.best/api/1.1/');                       // keyctl igual que antes
reset(); applyKeyauth(dir, 'App;ABC12345;1.0');
assert.strictEqual(read().api, 'https://keyctl.best/api/1.1/');                       // sin servicio igual que antes

bad('App;ABC12345;1.0;fast', /direccion/);                                            // fast exige direccion
bad('App;ABC12345;1.0;fast;ftp://x.com/', /direccion/);
bad('App;ABC12345;1.0;fast;http://a.com/x y', /direccion/);
bad('App;ABC12345;1.0;fast;http://u:p@a.com/', /direccion/);
bad('App;ABC12345;1.0;fast;http://a.com/?x=1', /direccion/);
bad('App;ABC12345;1.0;keyauth;http://a.com/', /solo se admite/);
bad('App;ABC12345;1.0;otro', /servicio/);
bad('App;12;1.0;fast;http://a.com/', /Owner ID/);
bad('App;ABC12345;uno;fast;http://a.com/', /version/);
bad(';ABC12345;1.0;fast;http://a.com/', /nombre/);
console.log('OK ka: todo correcto');
