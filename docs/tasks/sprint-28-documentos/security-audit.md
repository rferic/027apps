# Auditoría de seguridad — Sprint 28 Papers (cierre, tarea 15)

> **Actualización 2026-12-22 (migración 1.6.0).** Papers pasa a ser estrictamente de un solo
> propietario: `owner_id` en documentos y titulares, vistas/políticas `my_papers` y
> `my_paper_holders` por `owner_id = core_current_user_id()`, widgets y demo por propietario y
> eliminación de `papers.visibility`, `default_visibility` y `private_requires_holder_user`. Las
> referencias a `household`/`private` de esta auditoría son históricas del modelo anterior; las
> pruebas vigentes están en `packages/db-tests/src/modules/papers-owner-only.test.ts` y
> `papers-widgets.test.ts`.
>
> **Actualización 1.6.1 (`sql/008-demo-operator.sql`).** `seed_demo(ids)` asigna titulares y
> documentos de demo al administrador que instala el dataset (`ids.operator_id`), manteniendo el
> enlace informativo `user_id` de los titulares a las cuentas demo y la propiedad por usuario demo
> cuando no hay operador (1.6.0). `clear_demo()` sigue borrando solo las filas fijas de demo por
> asunto y nombre de titular, sin tocar filas ajenas; el seed sigue siendo idempotente y no
> introduce archivos, números ni datos personales. Pruebas:
> `packages/db-tests/src/modules/papers-demo-operator.test.ts` (visibilidad solo para el operador
> y RLS, fallback, hueco de actualización 1.6.0 → 1.6.1 con limpieza + reinstalación sin huérfanos
> y `down`/`up`), `packages/db-tests/src/demo/service.test.ts` (payload `operator_id` y ruta
> `POST /api/v1/demo`) y `packages/papers/src/manifest.test.ts` (digests y SQL seguro).

**Fecha:** 2026-12-21 · **Ámbito:** `packages/papers` (manifest 1.4.0, servicios de dominio,
`holders`, `numbers`, `expiry`, `list`, `event-bridge`, `renewals`, `catalogue`, `views`, SQL
`001`–`005`), `apps/admin/src/app/api/v1/papers/**`, `apps/admin/src/lib/papers.ts`,
`paper-cases.ts`, `document-schemas.ts`, `document-numbers.ts`,
`apps/admin/src/lib/mcp/papers.ts`, `apps/admin/src/lib/app/papers*`, las pantallas y acciones
del panel (`apps/admin/src/app/(panel)/panel/papers/**`, `packages/papers/admin/**`,
`apps/admin/src/components/papers/**`, `apps/admin/src/components/app/papers/**`,
`apps/admin/src/app/app/(tabs)/papers/**`, `apps/admin/src/app/app/papers/actions.ts`) y el
almacén local Android (`apps/android/.../papers/local/**`, `ui/papers/**`,
`ui/screens/Papers*`, `ui/migration/**`, `data/PapersApi.kt`) con el puerto Core
`EventLinkPort`. **Guía:** [`spec.md`](spec.md) (§2.1, §4.5, §7, §8, §9, §10, §14),
[`docs/ai/module-system.md`](../../ai/module-system.md),
[`docs/conventions/client-parity.md`](../../conventions/client-parity.md).

## Resumen

**Sin hallazgos críticos, altos ni medios abiertos.** Se cerraron tres hallazgos dentro del
alcance: una escalada de privacidad en `updateHolder` (alta), un recuento del widget de panel que
incluía documentos `private` ajenos (media) y la ruta de almacenamiento Android fuera de
`filesDir/027apps/papers` (cumplimiento de contrato). Los hallazgos residuales son límites
declarados de plataforma o del modelo familiar, no defectos de este módulo.

| Tipo | Hallazgo | Severidad | Resolución |
|---|---|---|---|
| **Cerrado en T15** | Escalada de privacidad en titulares: `updateHolder` permitía cambiar el `user_id` de un titular que ya tenía documentos `private` (a otro usuario o a `null`). Cualquier llamante con `papers:read_write` podía reasignar el titular a su propio usuario y leer/editar después los documentos `private` ajenos, rompiendo la regla de visibilidad (§4.5) y la excepción de administración B5. | **Alta** (corregida) | `updateHolder` rechaza **cualquier** cambio de `user_id` mientras el titular posea un documento `private` con el código existente `private_requires_holder_user` (`packages/papers/src/holders.ts`). Las escrituras de documento bloquean el titular con `FOR SHARE` (`loadHolder`, `lockVisibleSummary`, `lockDocument`, `lockVisibleDocument` en `packages/papers/src/service.ts`) frente al `FOR UPDATE` de `updateHolder`, cerrando la ventana de carrera entre crear un `private` y reasignar el titular. Pruebas: `packages/papers/src/holders.test.ts` (rechaza desvincular y reasignar con documentos `private`; permite reasignar sin ellos) y `packages/db-tests/src/modules/papers-numbers.test.ts` (Luis no puede reasignar el titular de Ana ni leer su pasaporte `private`; Ana sigue viéndolo). |
| **Cerrado en T15** | `widget_metric(uid)` (panel, migración 1.3.0) contaba todos los documentos de la instancia sin aplicar la regla de visibilidad: los documentos `private` de otros usuarios entraban en los contadores de «ventana de 60 días», «en trámite» y «caducados» visibles en el panel, contradiciendo B5 (§4.5: el panel usa la misma regla que el servicio). | **Media** (corregida) | La migración 1.4.0 (`sql/005-demo.sql`) reemplaza `widget_metric` para contar solo documentos visibles al llamante (`household` o `private` cuyo titular está vinculado a `uid`), igual que el resumen y el servicio; `sql/005-demo.down.sql` restaura el cuerpo 1.3.0. Prueba: `packages/db-tests/src/modules/papers-widgets.test.ts` (los documentos `private` de Luis no aparecen en el contador de Ana ni con `uid` nulo; el de Luis sí cuenta los suyos). |
| **Cerrado en T15** | La raíz del almacén local Android era `filesDir/papers` en lugar de `filesDir/027apps/papers` exigida por el contrato (§2.1, tarea 13). | **Media / contrato** (corregida) | `PaperAttachmentPaths.root` anida `filesDir/027apps/papers`; clave envuelta, índice cifrado y adjuntos quedan bajo esa raíz (`PaperAttachment.kt`, `PaperAttachmentStore.kt`, `PaperCrypto.kt`, `PaperLocalAttachments.kt` y sus comentarios). Pruebas actualizadas/añadidas en `PaperAttachmentStoreTest`, `PaperExportImportTest` y `PaperImagesTest` (`filesDir/027apps/papers` y ausencia de `filesDir/papers`). Compilación `testDebugUnitTest` y `assembleDebug` en verde. |
| Residual aceptado | Las copias de seguridad históricas pueden conservar el número completo de un documento archivado aunque la purga de 30 días lo haya borrado de `paper_numbers`. | Baja / informativa | Límite declarado en la spec (§8.5): la retención de copias sigue `docs/infrastructure.md`; los archivos locales no están en el servidor ni en copias. |
| Residual aceptado | La RLS del módulo no consulta `public.user_modules`: un `authenticated` con el esquema accesible conserva las políticas de lectura por visibilidad/titularidad si se le revoca la concesión; el acceso lo controla la puerta de la API/MCP/panel. | Baja / informativa | Propiedad de toda la plataforma y decisión de la spec (§4.5); la suite de aislamiento prueba el cruce entre documentos y titulares, no concesiones. |
| Residual aceptado | `paper_holders` tiene `select using (true)` y `paper_categories` también: cualquier `authenticated` con acceso al esquema lee nombres de titulares, su `user_id` y el catálogo. | Baja / informativa | Decisión explícita de la spec (§4.5: tabla `holders` = nombres de la casa; catálogo global); no hay teléfonos, correos ni importes de familia. |
| Residual aceptado | Un titular sin documentos `private` puede vincularse a cualquier perfil por un llamante con `papers:read_write`; un documento `private` creado bajo ese titular queda visible solo para el usuario vinculado. | Baja / informativa | El vínculo no da acceso a documentos `private` existentes (ya no pueden transferirse) y los nuevos pertenecen al titular; el panel de administración gestiona titulares según §11.1. |
| Residual aceptado | Un visor externo elegido por el usuario (PDF, imagen o compartir) recibe el flujo descifrado por `ContentProvider` (permiso temporal) y puede conservarlo o capturarlo; un export cifrado con frase de paso puede sufrir fuerza bruta offline. | Baja / informativa | Ver el archivo exige texto claro en memoria/visor por definición; el proveedor es `exported=false` con permiso temporal de lectura. PDF y compartir se sirven por tubería en memoria, de un solo uso y con TTL de 60 s, sin archivo en claro en disco; las imágenes abiertas en visores externos usan una copia temporal solo del propietario en la caché privada (`cacheDir/027apps/papers-view`, extensión correcta, tamaño conocido), con TTL de 2 min y borrado al caducar/descartar la sesión, al volver a primer plano y en cada apertura (mejor esfuerzo, sin garantía tras muerte del proceso), nunca en `filesDir`. El contenedor usa PBKDF2-HMAC-SHA256 (210 000 iteraciones, sal aleatoria de 32 bytes) y AES-256-GCM con frase mínima de 12 caracteres. Fuera del control del servidor. |
| Residual aceptado | El límite de revelado del número es 60/hora por usuario y cubre a la vez API, panel y PWA; no hay límite por documento. | Baja / informativa | Contrato §8.1/§10.1; el bucket compartido está probado en `apps/admin/src/app/api/v1/papers/[id]/number/route.test.ts` y `apps/admin/src/lib/papers.test.ts`. |

## Checklist OWASP (A01–A11)

| Control | Estado | Evidencia |
|---|---|---|
| **A01 · Autorización y RLS** | ✔ | Todas las rutas de `apps/admin/src/app/api/v1/papers/**` pasan por `handleDocuments`/`withDoor` con `moduleKey: "papers"` y `papers:read`/`papers:read_write`; los esquemas zod son estrictos (`document-schemas.ts`) y `handleDocuments` rechaza `multipart/*` y `application/octet-stream`. El MCP (`apps/admin/src/lib/mcp/papers.ts`) declara las cinco tools del manifest con sus scopes y pasa por los mismos casos de uso; el Core aplica `mcp_exposed = read` y oculta las `write` (cubierto en `apps/admin/src/lib/mcp/catalogue.test.ts`, `handler.test.ts`, `papers.test.ts`). El servicio (`packages/papers/src/service.ts`) filtra listado, detalle, edición, borrado, número, renovaciones y titulares por visibilidad (`household` o `holder.user_id = actor`); un `private` ajeno responde `not_found` también para un `admin` (B5), con prueba de integración RLS en `packages/db-tests/src/modules/papers.test.ts`. **T15:** `updateHolder` ya no permite transferir un titular con documentos `private`; el bloqueo `FOR SHARE` del titular en escrituras elimina la carrera. `paper_numbers` tiene RLS y cero políticas (solo `service_role`); `paper_event_links` y `paper_renewals` leen a través de `my_papers` y no tienen política de escritura. El `down` de 1.4.0 restaura el `widget_metric` 1.3.0 y borra solo los hooks demo; el instalador revoca `EXECUTE` de todas las funciones del módulo a `authenticated` salvo `is_*` (no hay `is_*` en Papers), así que `job_retention`, widgets y demo solo son invocables por `service_role`. |
| **A01-RLS · Patrón canónico** | ✔ | `sql/001-init.sql` crea vistas `my_paper_holders` y `my_papers` que filtran por `public.core_current_user_id()` y políticas `SELECT` por visibilidad; `assertSafeModuleSql` valida cada SQL y los digests `up`/`down` están en `manifest.json`, `packages/papers/src/manifest.test.ts` y `packages/db-tests/src/modules/papers*.test.ts`. La prueba de aislamiento verifica que `authenticated` no puede escribir ni borrar documentos, categorías ni `paper_numbers`, ni siquiera con rol `admin`. |
| **A02 · Criptografía y exposición de datos** | ✔ | El servidor **no almacena archivos ni metadatos de archivos**: no hay tabla, columna, bucket, ruta ni DTO de archivos; probado estructuralmente en `apps/admin/src/app/api/v1/papers/files.test.ts` y en el manifest (`packages/papers/src/manifest.test.ts` no menciona archivos en SQL). El número completo vive solo en `paper_numbers` (sin política para `authenticated`), nunca en listados/detalle/MCP; `GET /api/v1/papers/{id}/number` es la única lectura, con `Cache-Control: no-store`, sin registro del valor en logs y límite 60/hora. Pruebas: `packages/db-tests/src/modules/papers-numbers.test.ts`, `packages/papers/src/numbers.test.ts`, `apps/admin/src/app/api/v1/papers/[id]/number/route.test.ts` y `apps/admin/src/app/api/v1/papers/routes.test.ts` (el número del fixture no aparece en respuestas ni logs). En Android: los adjuntos y el índice se cifran con AES-256-GCM (`PaperEncryptedBlob`, IV aleatorio de 12 bytes, tag 128 bits, versión en AAD) usando una clave de datos aleatoria de 256 bits envuelta por una clave AES-256 de Android Keystore (`027apps_papers_files`) con `setUserAuthenticationRequired(true)`, `setUserAuthenticationParameters(0, AUTH_BIOMETRIC_STRONG \| AUTH_DEVICE_CREDENTIAL)` en API 30+ y `setUserAuthenticationValidityDurationSeconds(-1)` antes; `BiometricPrompt` en cada alta/apertura/borrado y sin bloqueo de pantalla no se guarda nada (`PaperCrypto.kt`, `PaperAttachmentStore.kt`; pruebas `PaperCryptoSpecTest`, `PaperAttachmentStoreTest`). |
| **A03 · Inyección y validación** | ✔ | Zod estricto en bordes REST/MCP/PWA/panel (`document-schemas.ts`, `apps/admin/src/app/app/papers/actions.ts`, `apps/admin/src/app/(panel)/panel/papers/actions.ts`) con validación de UUID, fechas `YYYY-MM-DD` reales (`isCalendarDate`), longitudes (sujeto 60, emisor 80, nombre 80, número 40 normalizado), categoría contra el catálogo cerrado (`category_not_found`) y límites de paginación (1..100) con cursores validados por zod. Todas las consultas usan parámetros `$n`; el filtro `q` se escapa en la consulta de titulares y la búsqueda de documentos es en memoria sobre etiquetas localizadas (`normalize("NFD")`, sin SQL dinámico). En Android no se ejecuta SQL ni se interpretan HTML/JS: los nombres de archivo se sanean (se cortan por `/`/`\\` y se limitan a 255), los ids se validan con regex `^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$` y se rechaza `..`, y los MIME se detectan por magic bytes (`PaperMimeSniffer`) en lugar de confiar en el proveedor. Los formularios y pantallas usan React/Compose (sin `dangerouslySetInnerHTML`/`innerHTML` en Papers). |
| **A04 · Diseño inseguro y abuso** | ✔ | Límite de tasa por usuario en cada ruta (lecturas 120/min, escrituras 60/min, revelado 60/hora con bucket compartido `papers:number-reveal:<userId>` entre API, panel y PWA) y `appWriteBlock` en acciones PWA; escrituras idempotentes con `Idempotency-Key`/`idempotency_key` mediante `withIdempotency` sobre `public.api_idempotency` (misma clave y payload replican; distinto payload `conflict`), con `release` en fallo; topes del catálogo y de longitud; `paper_event_links` único por `record_id` y reconciliación acotada a `RECONCILE_PER_PAGE=10`. En Android: topes 20 adjuntos por documento y 20 MB por archivo se aplican al elegir, al añadir y al importar (`PaperAttachmentStore.addAll/restoreAttachments`), JPEG ≤ 2048 px y calidad 85, y la importación no sobrescribe adjuntos existentes ni supera los límites. |
| **A05 · Configuración segura** | ✔ | Ajuste `papers.default_visibility` con `is_public: false`, `is_secret: false`, `mcp_access: "none"`; sin `requires`, `events`, `channels`, buckets ni dependencias de storage. La zona horaria y `days_left` vienen de `localization.timezone`; los umbrales 60/30/7 son constantes de presentación; la retención de 30 días es una constante del job sin sesión. Los hooks demo corren solo desde el dataset de Core con `demo.enabled` y se rechazan en producción salvo `ALLOW_DEMO_DATA=true`, siembran datos neutros en inglés (`Ana Demo`, `Luis Demo`, `Marta Demo`, `Demo · …`) y `clear_demo` borra solo sus filas fijas. Pruebas: `packages/papers/src/manifest.test.ts`, `packages/db-tests/src/modules/papers-widgets.test.ts`, `packages/db-tests/src/demo/service.test.ts`. |
| **A06 · Dependencias y suministro** | ✔ | T15 no añade dependencias ni cambia el lockfile; el paquete usa `zod` y los workspaces Core/i18n ya existentes. Las dependencias Android nuevas de T14 (CameraX/biometric ya presentes en el proyecto) no cambian en T15; no hay binarios nativos ni scripts de instalación nuevos. |
| **A07 · Autenticación y tokens** | ✔ | El módulo no emite credenciales propias: reutiliza sesión Supabase, claves API con scopes y OAuth de Core; cada ruta exige una identidad humana (`documentsRequireUserId` rechaza claves `service` sin usuario). El puente de eventos usa el `caller` del caso de uso (sin sesión de Postgres por usuario). En Android la clave de los archivos es distinta de la clave de sesión (`027apps_papers_files` ≠ `027apps_session`), se liga a la autenticación del dispositivo y se borra de memoria tras cada operación; el export/import pide frase de paso (mínimo 12, con confirmación en exportación) y nunca contacta al servidor. |
| **A08 · Integridad de datos** | ✔ | Manifest 1.4.0 con digests `up`/`down` comprobados en `manifest.test.ts`; migraciones idempotentes (`create or replace`) y `005-demo.down.sql` restaura el `widget_metric` 1.3.0 y elimina los hooks. Restricciones SQL: categoría obligatoria con FK al catálogo, `expires_on >= issued_on`, estados cerrados, `alerts_enabled => expires_on is not null`, índices únicos de titular activo y vínculo por `record_id`, cascadas de números y ciclos al borrar el documento, y `set null` en todas las FKs a `public.profiles` (probado en `papers.test.ts`). El servicio impide que una renovación no avance la fecha (`expiry_not_advanced`), que un documento archivado se renueve o active alertas (`document_archived`), que se quite la caducidad sin apagar/desenlazar alertas, y que un vínculo se descarte sin el `SAVEPOINT` del puerto. El import Android autentica cabecera (AAD), verifica longitudes y descarta entradas que no casan sin escribir bytes; el export usa sal y nonce aleatorios por exportación. |
| **A09 · Registro y monitorización** | ✔ | `created_by`/`updated_by` en documentos y titulares, `actor_id` en cada ciclo, `created_by` en el vínculo; los errores de dominio se mapean al envelope ADR 0007 sin SQL ni valores de fila; no hay `console.log` en el módulo ni volcados de petición; los tests de la ruta de revelado y de listado comprueban que el número completo no aparece en los logs. El `last_error` del vínculo guarda solo códigos de error acotados (≤120). Las operaciones de administración del panel siguen el patrón auditado de Core. |
| **A10 · SSRF** | ✔ | Papers no hace peticiones salientes ni acepta URLs: el puente enlaza por claves dentro de la misma base de datos a través del puerto Core, los widgets son SQL local, la app Android usa únicamente `/api/v1/papers` y las notificaciones son del módulo de eventos por el camino FCM existente de Core. El export/import usa el selector del sistema (`ACTION_CREATE_DOCUMENT`/`ACTION_OPEN_DOCUMENT`) y un proveedor propio no exportado; no hay descargas remotas ni WebView. |
| **A11 · Cliente Android y PWA** | ✔ | `ContentProvider` `PaperAttachmentProvider` declarado `android:exported="false"` con `grantUriPermissions="true"`, autoridad `${applicationId}.papers.attachments`, solo lectura, tokens UUID con TTL (`PaperPdfSessions`): PDF y compartir se sirven por tubería desde memoria, de un solo uso (60 s), sin archivo en claro; las imágenes para visores externos se sirven de una copia temporal buscable y solo del propietario en `cacheDir/027apps/papers-view` (TTL 2 min, borrada al caducar/descartar y en barrido al volver a primer plano; probado en `PaperAttachmentProviderTest` y `PaperAttachmentOpenerTest`), sin tocar `filesDir` ni almacenamiento externo. Almacén solo en `filesDir/027apps/papers` (sin permisos de almacenamiento externo en el manifest), con limpieza de adjuntos al borrar documento/adjunto y de huérfanos en la sincronización (`pruneOrphans`); la sesión de desbloqueo se conserva solo a través de un traspaso externo de un solo uso y sigue caducando a los dos minutos o en segundo plano normal. La PWA y el panel solo manejan metadatos: sin `type="file"`, sin subida, con el aviso «Files are stored only on the Android app»; verificado en `apps/admin/src/app/app/(tabs)/papers/**` y componentes de panel/PWA. Las pantallas Android no añaden tipo de notificación propio y el interruptor de alertas depende de `available()` y la caducidad. |
| **A11 · Exportación cifrada y migración** | ✔ | Formato documentado en `PaperExportContainer`: cabecera de 68 bytes con magic `PAPEREXP`, versión, KDF PBKDF2-HMAC-SHA256 (210 000 iteraciones, sal aleatoria de 32 bytes), AES-256-GCM con nonce aleatorio de 12 bytes, tag de 128 bits y cabecera autenticada como AAD; payload = longitud + JSON de metadatos + bytes concatenados. Importación valida versión/KDF/iteraciones/sal/nonce/longitudes, verifica GCM en el primer pase completo y en el segundo de extracción, restaura solo entradas con `documentId` visible tras `BiometricPrompt` y no sobrescribe ids existentes. El flujo de migración actual (QR de 60 s y un solo uso, OTP y `signOutAndMigrate`) no se modifica; antes del QR se avisa si hay adjuntos locales y se ofrece «Exportar archivos». Pruebas: `PaperExportImportTest`, `PaperExportContainerTest`, `PaperPassphraseDialogTest`, `MigrationFilesNoticeTest`, `PapersScreenTest`. |

## Pruebas y comandos observados

- `bash scripts/verify-local.sh` — **bloqueado por entorno**: `exit 2`, «missing
  .../apps/admin/.env.local (the local admin env)». No hay dev server en `127.0.0.1:3003`; no se
  tocó el `.env.local` del propietario ni se reinició su base local. Se ejecutaron las
  comprobaciones equivalentes que sí corren sin ese fichero.
- `pnpm install --frozen-lockfile` — instalación limpia de dependencias completada.
- `pnpm --filter @027apps/papers test` — **9 ficheros, 67 tests en verde** (manifest/digests/SQL,
  dominio, servicio, titulares, panel).
- `pnpm --filter admin test -- src/components/landing` — se ejecutó la suite completa de admin:
  **350 ficheros, 2711 tests en verde** (incluye landing/logo nuevos y todas las suites de admin).
- `pnpm --filter @027apps/core test` — **70 ficheros, 1073 tests en verde**.
- `pnpm --filter @027apps/i18n test` — **4 ficheros, 26 tests en verde**.
- `pnpm --filter @027apps/todo test` — **6 ficheros, 61 tests en verde**.
- `pnpm --filter @027apps/owe-no test` — **2 ficheros, 26 tests en verde**.
- `pnpm --filter @027apps/finanzas test` — **16 ficheros, 151 tests en verde**.
- `pnpm tsc` — **9 proyectos en verde** (Core, i18n, test-utils, finanzas, owe-no, papers, todo,
  admin y db-tests).
- `pnpm lint` — **0 errores**; 19 avisos preexistentes (ninguno en los ficheros nuevos o tocados
  por T15; los `<img>` de `self-host-landing.tsx` preceden a este cambio).
- `pnpm --filter admin build` — build de producción correcto (Next 16.4.5, rutas generadas).
- `pnpm check:openapi` — `openapi.json` al día: 203 operaciones de ruta y 261 documentadas coinciden
  (58 alias deprecated).
- `pnpm check:ai-docs` — OK (manifest del contrato 1.2.0; 5 punteros).
- `pnpm mcp:catalogue:check` — snapshot `docs/mcp/catalogue.snapshot.json` al día (cinco tools de
  Papers).
- `pnpm i18n:scan` + `pnpm i18n:check` — 1897 cadenas en los 9 locales, OK; las claves nuevas de
  landing están traducidas en los nueve idiomas.
- Base local (`SUPABASE_DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres`):
  - `src/modules/papers.test.ts` — **3/3 en verde** (instalación 1.4.0, RLS, desinstalación limpia).
  - `src/modules/papers-numbers.test.ts` — **5/5 en verde** (número, revelado y regresión del
    relink de titular `private`).
  - `src/modules/papers-widgets.test.ts` — **3/3 en verde** (métrica filtrada por visibilidad en
    1.4.0 y resumen de app).
  - `src/modules/papers-renewals.test.ts` — **6/6 en verde** (máquina de estados, migración y RLS).
  - `src/modules/papers-retention.test.ts` — **4/4 en verde** (retención, `down` 1.4.0 → 1.0.0 sin
    restos y desinstalación sin tocar eventos ajenos).
  - `src/modules/papers-event-links.test.ts` — **17/17 en verde** (puente, interruptor, borrado,
    reconciliación y migración). En una ejecución conjunta de los seis ficheros en paralelo hubo un
    `deadlock detected` en la migración de `papers-event-links`; el fichero aislado pasa 17/17 y no
    se observó en las ejecuciones individuales del resto.
  - `src/demo/service.test.ts -t "shipped Papers"` — **1/1 en verde** (siembra idempotente y
    limpieza de tres documentos, tres titulares y una renovación demo, sin números ni archivos).
    La suite completa del fichero tiene **2 fallos preexistentes de la base local del propietario**,
    ajenos a T15: `seeds the dataset once...` espera 3 miembros y encuentra 4 (perfil `demo.%`
    extra en la base local) y `seeds and clears the shipped NotNow` encuentra además los módulos
    activos `finances` y `owe-no` en la instancia local; no se reseteó la base. El test nuevo de
    Papers pasa en aislamiento y en la suite.
- Android (`ANDROID_HOME=$HOME/Library/Android/sdk`):
  - `./gradlew :app:testDebugUnitTest --offline` — **BUILD SUCCESSFUL**, 86 ficheros XML y
    **479 tests, 0 fallos, 0 errores, 0 omitidos** (incluye `ChangelogTest` con la versión
    0.24.12 y los tests de ruta `filesDir/027apps/papers`).
  - `./gradlew :app:assembleDebug --offline` — **BUILD SUCCESSFUL** (APK debug 0.24.12).
  - `./gradlew :app:lintDebug --offline` — falla con los **10 errores preexistentes** ya
    documentados en T10 (DocumentExpiry `NewApi`, AppRoot/ApiKeysScreen `NonObservableLocale`,
    OweWidget `RestrictedApi` y manifiesto sin `<uses-feature android:name="android.hardware.camera">`);
    ninguno en Papers. El único aviso del módulo es `UseKtx` en `PaperImages.kt` (preexistente, T13).
- `git diff --check` — limpio.

## Pendiente / notas para el cierre

- Ejecutar `scripts/verify-local.sh` en un entorno con `apps/admin/.env.local` y el dev server
  arrancado; también el recorrido con la app Android real sobre un emulador/dispositivo, no solo
  los tests unitarios.
- Capturas reales de Papers (panel, app y PWA) para `/`, `/self-host` y `docs/ai/landing.md`,
  anotadas en las notas privadas del propietario; hoy la ficha usa solo logo y texto para no fingir
  una captura.
- El APK firmado con Papers/0.24.12 queda pendiente de su release; la landing enlaza la última
  release existente sin prometer una versión concreta. En esta rama no está `packages/dates`
  (sprint 27 en paralelo): el puente se ha verificado contra el puerto Core y el doble en memoria,
  no contra el adaptador real de Dates; la prueba de integración conjunta queda para al integrar
  ambas ramas.
- La prueba de importación/exportación usa `Bundle`/Robolectric y no un dispositivo con lector de
  huella real; la biometría y `BiometricPrompt` se verifican por especificación de Keystore y
  pruebas de UI/fakes, como en T13/T14.
