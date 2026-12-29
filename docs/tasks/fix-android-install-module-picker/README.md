# Fix: selector de módulos al instalar desde Android

**Rama:** `fix/android-install-module-picker` · **Base:** `staging`

## Causa raíz

La app Android abría el diálogo de instalación con un campo de texto para teclear la `module_key`
(`adminInstallKey`) y llamaba a `POST /api/v1/modules/{key}/install`. No existía ningún endpoint
HTTP del catálogo de paquetes instalables: el panel los descubría en servidor con
`listModulePackages()` (`apps/admin/src/lib/module-packages.ts`), leyendo `MODULES_ROOT` y
validando los manifests con el schema del Core. La app solo tenía `GET /api/v1/modules`
(instalados) y el alta por clave.

## Cambio

- **Core/admin:** nuevo `GET /api/v1/modules/packages` (admin, scope `modules:manage`, rate limit de
  lectura) que devuelve `{ packages: [{ key, name, version, description, branding { color, icon },
  valid, reason, installed, state, update_available }] }`. El descubrimiento de paquetes se movió a
  Core (`packages/core/src/modules/packages.ts`, `discoverModulePackages`) y el panel delega en él;
  el caso de uso `listModulePackages` cruza los paquetes con `module_registry` por carpeta, marca
  `installed`/`state` y calcula `update_available` (versión mayor o mismo número con digest
  distinto). No expone rutas absolutas, manifest ni digest. OpenAPI regenerado y documentado.
- **Android:** el diálogo de clave se sustituyó por una hoja (`AppSheet`) con la lista de paquetes
  del catálogo (icono, nombre, versión, descripción, estado) con estados de carga, error con
  reintento y vacío. Instalar llama a `POST /install` y ofrece activar con un `AppAlertDialog`; un
  paquete instalado con actualización disponible ofrece `Update` (`POST /upgrade`); un paquete
  instalado no activo ofrece `Activar`; los inválidos quedan deshabilitados con su motivo. Doble
  toque bloqueado con guarda síncrona de `busyKey` y cierre bloqueado durante la operación.
  Cadenas en los 9 idiomas (`Strings.kt`), `versionCode` 2747 / `versionName` 0.27.47 y entrada en
  `Changelog.kt` en los 9 idiomas.
- **Tests:** Core `packages.test.ts` + `api.test.ts` (incluye cruces de paquete inválido/key_mismatch,
  versión anterior y update); admin `packages/route.test.ts` y `module-packages.test.ts`; Android
  `ModulesStateTest`, `ApiClientTest` y `ModuleInstallSheetUiTest` (lista sin campo de clave,
  instalar→activar, actualizar, inválido deshabilitado, vacío, error con reintento, doble toque y
  cierre durante operación).

## Superficies (paridad de clientes)

- **Panel (`/panel`):** sin cambio de UI. `/panel/modules/install` sigue llamando el mismo caso de
  uso en servidor, ahora compartido con el endpoint. `/panel/modules` ya ofrecía actualizar.
- **App Android:** cambia. Selector de módulos disponibles en Administración → Módulos → Instalar;
  conserva instalar, ofrecer activar y actualizar si está instalado.
- **PWA (`/app`):** no aplica. La PWA no administra módulos ni tiene tienda; los módulos los activa
  la administración (decisión existente).
- **i18n:** cadenas nuevas en los 9 idiomas de la app (panel sin cadenas nuevas).
- **Contrato/OpenAPI:** sí, cambia con `GET /api/v1/modules/packages`; `docs/api/openapi.json` y
  `docs/api/README.md` actualizados.
- **Landing:** sin cambio; ningún módulo cambia de estado.

## Verificación

- `pnpm lint` ✓ (0 errores; 21 warnings preexistentes en ficheros ajenos).
- `pnpm tsc` ✓.
- `pnpm check:openapi` ✓ (272 rutas, 330 operaciones, 58 alias; todo coincide).
- `pnpm i18n:check` ✓ (2832 strings, 9 locales).
- `pnpm --filter @027apps/core test` ✓ (78 archivos, 1256 tests).
- `pnpm --filter admin exec vitest run src/lib/module-packages.test.ts src/app/api/v1/modules/packages/route.test.ts` ✓ (14 tests).
- `pnpm --filter admin test`: 3818 verdes, **único fallo preexistente y ajeno** en
  `src/lib/app/routines.test.ts:164` (espera la fecha hardcodeada `2026-12-28`; hoy es `2026-12-29`).
  No se tocó por estar fuera de alcance.
- `pnpm --filter admin build` ✓.
- Android (con `ANDROID_HOME=~/Library/Android/sdk`):
  `ModuleInstallSheetUiTest`, `ModulesStateTest`, `ApiClientTest`, `AppStringsTest`,
  `ChangelogTest` ✓ (BUILD SUCCESSFUL; 8 tests en `ModuleInstallSheetUiTest`) y suite completa
  `:app:testDebugUnitTest` ✓.

## Auditoría

- **Ingeniero (QA + OWASP):** APTO CON RESERVAS. Sin hallazgos críticos/altos. A01 correcto
  (`modules:manage` + `isAdmin`), A02/A05 sin fugas, A03 validación de disco con schema del Core,
  A04 rate limit de lectura, A08 sin DDL desde el body, A11 sin permisos nuevos. Medios corregidos:
  guarda síncrona contra doble toque y bloqueo de cierre durante operación (con tests), más tests de
  cruces del backend. Reserva de proceso: no se capturó una ejecución en rojo previa al fix; los
  tests de regresión cubren la UI anterior y el nuevo contrato.
- **Enfermero (estilo/convenciones):** APTO CON CAMBIOS MENORES. Corregidos: deduplicación en Core
  (`untrusted`), tipos espejo del admin derivados de Core, fecha de cabecera en `docs/api/README.md`.
  Commit propuesto: `fix(modules): pick installable packages in the Android app`.
- **No ejecutado en esta máquina:** APK en dispositivo físico/emulador y matriz `qa:authz` contra
  instancia local viva; los probes de `modules.packages` quedan añadidos en
  `scripts/qa-authorization-matrix.mjs`.
