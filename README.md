# OptimizerBuilder

Genera **instaladores .exe** del optimizador con **nombre, logo y color** personalizados, en los servidores de GitHub (Windows). Se usa desde la web: el usuario elige los datos y recibe su `.exe`.

## Como funciona

1. La web llama a GitHub (`workflow_dispatch`) con nombre, color y logo.
2. El workflow `.github/workflows/build.yml` (Windows):
   - abre la plantilla cifrada (`template/template.enc`) con el secreto `TEMPLATE_KEY`,
   - cambia nombre, logo, iconos y color (`scripts/generate.js`),
   - construye el instalador con electron-builder (icono y datos del .exe incluidos),
   - lo publica como **Release** `build-<request_id>`.
3. La web consulta el estado y entrega el enlace de descarga.

Solo se cambian **logo, color y nombre**. Opcionalmente tambien la tarjeta "Creador" de la app (nombre, nombre real, developed by, descripcion); si no se envian, usa el nombre de la marca y el logo.

## Prueba manual

GitHub -> Actions -> **Build branded exe** -> *Run workflow*. Rellena `request_id` (letras/numeros, 6-64), `name` y `color`.
Cada push que toque `scripts/`, `template/` o el workflow lanza una build de prueba (queda como artefacto 3 dias).

## Pruebas locales

```bash
npm install
TEMPLATE_KEY=<clave> npm test
```

## Conectar la web (iosproject)

Ya instalado en el servidor (copias en `integration/server/`):

| Archivo | Ubicacion en el servidor |
|---|---|
| `exeBuilds.js` | `src/routes/exeBuilds.js` |
| `crear-exe-optimizer.js` | `public/crear-exe-optimizer.js` (apartado "Crear Exe Optimizer" del panel, solo Master) |
| (3 lineas nuevas) | `src/server.js` (copia previa: `src/server.backup5-20261212.js`) |

Falta solo el token: crear un token de GitHub **fine-grained** para este repo (*Actions: read/write*, *Contents: read*, *Metadata: read*), pegarlo en `.env.exe` despues de `EXE_GITHUB_TOKEN=` y reiniciar.
Para deshacer: restaurar `src/server.backup5-20261212.js` como `src/server.js`.

## Mantenimiento

- Cambiar la app base: descifrar, editar y volver a cifrar con `scripts/encrypt-template.js`.
- Si cambias `TEMPLATE_KEY`, actualiza tambien el secreto en GitHub.
- Los Releases se acumulan: borra los viejos de vez en cuando.

## Notas de seguridad

- La plantilla (codigo + `keyauth.json`) **no esta en claro** en el repo.
- Los datos de la web nunca se pegan en comandos: viajan como variables de entorno y se sanean (solo letras, numeros y signos basicos).
- Mientras el repo sea publico, los Releases (los .exe generados) tambien lo son.
- El sistema de licencias (KeyAuth) no se modifica: todas las marcas validan contra la misma aplicacion KeyAuth.
