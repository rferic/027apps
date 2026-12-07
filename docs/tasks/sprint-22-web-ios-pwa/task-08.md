---
id: sprint-22-task-08
titulo: OweNo — import CSV
area: web
estado: test 2026-12-07 · verificado por el coordinador (55 tests); subida movida a una ruta propia por la auditoría (H5); pendiente iPhone real
spec: docs/superpowers/specs/2026-12-06-web-ios-pwa-design.md
plan: docs/superpowers/plans/2026-12-06-web-ios-pwa.md
fuente: docs/tasks/sprint-22-web-ios-pwa/README.md
---

**Objetivo:** importar gastos desde un CSV en la web, con la misma idempotencia que la app.

**Ficheros:** `apps/admin/src/app/app/(tabs)/owe-no/[id]/import/page.tsx` ·
`apps/admin/src/app/app/owe-no/actions.ts` · `apps/admin/src/components/app/owe-no/import/`.

**Alcance:** selector de fichero del navegador, previsualización con recuento y avisos, confirmación
explícita y clave de idempotencia para que reintentar no duplique gastos. Los miembros se crean
después de confirmar, nunca antes.

**Requisito de forma:** un solo formato, el de Splitwise. No se abstrae el origen.

**TDD:** confirmar dos veces no duplica; una fila inválida se señala sin romper el fichero entero;
cancelar no escribe nada; un CSV vacío se rechaza con mensaje.

**Hecho cuando:** el mismo fichero importado en la app y en la web produce el mismo resultado.

**Superficies (contrato de paridad, 2026-12-07):**

- **Panel (`/panel`):** no cambia. Su asistente de Splitwise ya existía
  (`components/owe-no/import-wizard.tsx` + `lib/owe-no-import-actions.ts`) y sigue siendo el mismo.
- **App Android:** no cambia. `OweImportScreen.kt` ya ofrece selector, previsualización, mapeo y
  commit con la misma API; el APK no se toca (sin `versionName` ni `Changelog.kt`).
- **PWA (`/app`):** nueva pantalla `/app/owe-no/[id]/import` y su entrada desde los ajustes del
  grupo (solo el creador). Es esta tarea.
- **i18n:** 34 cadenas nuevas en los 9 idiomas (`packages/i18n`).
- **Contrato/OpenAPI:** sin cambios; la web llama casos de uso en servidor, no `/api/v1`.
- **Landing:** sin cambios; el módulo no cambia de estado.

**Estado (2026-12-07):** implementado. La ruta real es
`/app/owe-no/[id]/import` dentro del grupo `(tabs)` —el `task-08` original la escribía sin el grupo;
se movió para compartir el guard de sesión, el cascarón y la barra inferior de las tareas 06 y 07—.
El acceso está en los ajustes del grupo como fila «Importar de Splitwise · CSV», visible solo para
el creador, igual que el desplegable de la app. Un miembro que escriba la URL a mano recibe el
mensaje «Solo el creador del grupo puede importar.» y no se le lee el directorio de mapeo.

Flujo: `input type="file"` del navegador (`.csv`, hasta 2 MB, el mismo tope que el módulo). Al
elegir el fichero se lee el texto y se sube a `POST /app/api/owe-no/[id]/import` (previa
auditoría H5), que ejecuta `previewImport` del paquete: la misma función que usan la API y el
panel, sin reimplementar el parser ni recalcular nada en el navegador. La previsualización muestra movimientos, pagos,
derivados, filas omitidas, ya importados, las filas con error (por línea, sin tirar el resto del
fichero) y las diez primeras filas con fecha, pagador e importe. Después, cada nombre que el grupo
no conoce se mapea a un miembro existente, a una cuenta (que entra invitada) o a una persona sin
cuenta; por defecto se crea una persona nueva. Los miembros no se crean al mapear: el commit los
crea dentro de su propia transacción, así que cancelar (volver atrás) o un fallo no deja nada.

Confirmación: un solo botón «Confirmar importación», deshabilitado mientras queden nombres sin
mapear o el fichero tenga filas ilegibles. El cliente genera una clave de idempotencia por cuerpo
(fichero + mapeo) y la reutiliza en cada reintento del mismo cuerpo; `commitImport` responde a un
reintento con el resultado guardado, así que confirmar dos veces no duplica. El mapeo viaja con la
forma que el dominio espera (`mapping` para miembros, `newMembers` para lo que se crea), la misma
conversión que hace el asistente del panel. No hay casilla de «importar duplicados»: el dominio ya
omite las filas del grupo y una casilla que no cambia nada sería mentira; el recuento de «ya
importados» queda a la vista.

Decisiones:

- **Sin abstracción de origen**, por decisión del propietario (2026-12-07): solo Splitwise.
- **Sin «empezar de cero»**: la app no lo ofrece en su pantalla de import y no entra en esta tarea.
- **Límite de las server actions**: el CSV no viaja por acción de servidor. Next corta en 1 MB y
  subirlo afectaba a todas las acciones, así que la subida tiene su propia ruta
  (`POST /app/api/owe-no/[id]/import`, tope de 2 MB, mismo origen y rate limit). El defecto de
  `serverActions.bodySizeLimit` se queda en 1 MB y hay un test que lo fija.

Datos y mutaciones: `lib/app/owe-no.ts` gana `loadOweGroup` (solo la fila del grupo, para decidir
quién es el creador) y `loadOweImportMapping` (miembros y cuentas, solo para el creador). La ruta
`app/app/api/owe-no/[id]/import/route.ts` resuelve la cookie con `loadPanelIdentity`, comprueba
mismo origen y el guard de escritura (`appWriteBlock`), valida con zod, llama a
`previewImport`/`commitImport` y devuelve los mismos resultados que la acción anterior. Ninguna
petición sale a `/api/v1`. El parser, `rowHash`, la transacción y la idempotencia son los del
paquete: no se tocó `packages/owe-no`.

Cadenas nuevas: 34 en `packages/i18n/catalog.en.json` y sus ocho traducciones (es, ca, it, fr, de,
pt, gl, eu). `pnpm i18n:check` queda en 1422 cadenas y 9 idiomas.

**Tests nuevos (TDD):**

- `lib/app/owe-no-import.test.ts` (14): el fichero vacío se rechaza; el mapeo arranca en persona
  nueva y bloquea hasta asignar cada nombre; errores y multimoneda bloquean; la elección
  miembro/cuenta/nueva se codifica y se descodifica sin inventar ids; el ranking pone primero el
  nombre exacto, luego miembros, luego parecidos; la misma huella reutiliza la clave de
  idempotencia (confirmar dos veces) y una huella distinta la renueva.
- `app/app/owe-no/import-actions.test.ts` (11): la previsualización delega en `previewImport` con
  el CSV intacto y **nunca** llama al commit (cancelar no escribe); el CSV vacío y el id inválido no
  llegan al dominio; los códigos de fallo se traducen; el commit pasa `mapping`/`newMembers` y la
  misma clave en dos llamadas; un fichero con filas ilegibles no escribe ni refresca.
- `components/app/owe-no/import/import-panel.test.tsx` (10): sin previsualización no hay botón de
  confirmar; el recuento pinta movimientos, pagos, derivados, omitidos y ya importados; la fila
  inválida aparece con su línea y el resto del fichero sigue en la muestra; el mapeo deshabilita el
  confirmar mientras falte un nombre; el resultado cuenta creados y ya estaba.
- Página (`page.test.tsx`, 4): selector de fichero, sin confirmar antes de la previsualización;
  el no creador ve el motivo y no se le leen las opciones; 404 legible e id inválido.
- Ajustes y capa de datos: la fila de import solo la ve el creador; `loadOweGroup` no devuelve un
  grupo al que solo se está invitado; el mapeo se lee con el caso de uso.

**Paridad app/web:** no es una promesa, es la misma implementación. La app Android llama
`/api/v1/.../imports` (que ejecuta `previewImport`/`commitImport` y el mismo `parseSplitwiseCsv`),
y la web llama esos casos de uso directamente; el test de las acciones fija que la web delega en
ellos con el fichero sin transformar. El fichero de import de `db-tests` ya cubre la doble
importación y la clave repetida a nivel de dominio.

**Verificación (2026-12-07):**

- `pnpm lint`: 0 errores (22 avisos previos del repositorio).
- `pnpm tsc`: correcto en todos los paquetes.
- `pnpm --filter admin test`: 247 ficheros, 1851 tests en verde.
- `pnpm --filter admin build`: correcto; la tabla de rutas incluye `/app/owe-no/[id]/import`.
- `pnpm i18n:check`: 1422 cadenas, 9 idiomas.

**Pendiente:** comprobación en un iPhone real a 390 px (claro y oscuro): selector de fichero de
Safari, selector de mapeo con teclado, tabla de muestra sin scroll horizontal y tiempos de subida
de un CSV de 1–2 MB; auditoría de seguridad del DoD (la acción valida el grupo, la sesión y el
tamaño, y el commit es transaccional, pero falta la revisión formal). La prueba de datos contra el
Postgres local (importar el mismo fichero por API y por la acción web y comparar movimientos) queda
para la auditoría de cierre: `packages/db-tests` necesita `SUPABASE_DB_URL` y el stack local no se
levantó aquí.

**Verificación del coordinador (2026-12-07):** 55 tests del import ejecutados a mano en verde. Commit
`cdeaf511`. Reutiliza `previewImport`/`commitImport` sin duplicar lógica. (Tras H5, el navegador
sube el CSV a su propia ruta de `/app/api`; nunca a `/api/v1`.)

## Corrección de la auditoría de seguridad (2026-12-07, H5)

El límite global de 3 MB se retiró: volvía a 1 MB para **todas** las server actions y el CSV se
sube por su propia ruta, `POST /app/api/owe-no/[id]/import`, con tope de 2 MB sobre el CSV,
comprobación de mismo origen, sesión, el guard de escritura de `/app` (mantenimiento y
`rate_limit.write_per_min`) y la misma validación de dominio (`previewImport`/`commitImport`). La
vista previa sigue sin escribir y el commit conserva la clave de idempotencia. El detalle completo
está en `task-14.md`; tests: `route.test.ts` y `import-panel.test.tsx`.
