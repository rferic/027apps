# Auditoría de seguridad — Sprint 26 Finanzas (cierre, tarea 15)

**Fecha:** 2026-12-15 · **Ámbito:** `packages/finances` (código, DDL 1.0.0–1.6.0, admin),
`apps/admin/src/app/api/v1/finances`, `apps/admin/src/lib/finances*`,
`apps/admin/src/lib/mcp/finances.ts`, `apps/admin/src/components/finances`, y las tablas Core de
IA (`0051`, `0052`) que usa el módulo. **Guía:** `docs/conventions/security-checklist.md`,
`SECURITY.md`, spec §4.8–§4.9 y §9.

## Resumen

**Sin hallazgos críticos, altos ni medios abiertos.** No se encontró ninguna ruta del módulo que
evite la puerta de autorización, ninguna escritura de extracto/fichero/respuesta cruda, ningún
retorno de clave o IBAN completo, ningún cruce entre cuentas en los casos de uso y sí RLS en las
doce tablas del esquema con pruebas de aislamiento por tabla. Se añadió una prueba de aislamiento
que faltaba para `imports`, `movements` y `movement_decisions`.

Quedan dos riesgos residuales aceptados y dos huecos funcionales documentados (no de seguridad):

| Tipo | Hallazgo | Severidad | Resolución |
|---|---|---|---|
| Residual aceptado | `concept_patterns` es un diccionario **global de la instancia** (`using (true)` de lectura; `PATCH /concepts/{id}` exige `finances:read_write`, no pertenencia a una cuenta). Un escritor del módulo en otra familia puede alterar la marca por defecto de un patrón genérico (p. ej. `bizum`) para las demás. | Baja / informativa | Aceptado por diseño (spec §4.5 y §5.4: catálogo y diccionario globales, como `categories`). Si en el futuro se aísla por cuenta, requiere decisión de producto y esquema; anotado aquí como riesgo residual. |
| Residual aceptado | La extracción pide al modelo no devolver un IBAN completo y el único campo persistido es `iban_last4` (check de 4 caracteres); si el propio banco entrega un IBAN dentro del texto de un concepto, ese texto podría guardarse en `concept`/`pattern` tras confirmar. | Baja / informativa | Solo sobre datos que el usuario revisa y confirma; no hay campo ni almacenamiento de IBAN. Sin cambio en v1; el prompt y la validación de `iban_last4` se mantienen. |
| Hueco funcional | Los sobres se leen y filtran pero no hay `POST/PATCH /envelopes`; las reglas manuales no tienen ruta de alta. | — | Anotado en `docs/tasks/backlog.md`; no afecta a la autorización de lo existente. |
| Verificación en instancia limpia | La suite completa `db-tests` asume una base recién reseteada (documentado en `packages/db-tests/README.md`); en la instancia local del propietario fallan pruebas preexistentes ajenas por sus datos. | — | Las suites de Finanzas y el script local se ejecutaron en verde contra el stack local; la suite completa corresponde a CI o a una base limpia. |

## Checklist OWASP (A01–A11)

| Control | Estado | Evidencia |
|---|---|---|
| **A01 · Autorización y RLS** | ✔ | Todas las rutas de `apps/admin/src/app/api/v1/finances` pasan por `withDoor` con `moduleKey: "finances"` y sus scopes (`finances:read` / `finances:read_write`), incluida la extracción; `openapi` publica los mismos scopes (`pnpm check:openapi`). Los casos de uso vuelven a comprobar pertenencia activa y rol (`owner`/`member` escriben, `viewer` solo lee) en miembros, cuentas, extracción, confirmación, corrección, reglas, conceptos e importaciones. RLS habilitada en las 12 tablas (`accounts`, `members`, `member_events`, `bank_accounts`, `envelopes`, `category_groups`, `categories`, `rules`, `imports`, `movements`, `movement_decisions`, `concept_patterns`) sin políticas de escritura para `authenticated`; vista `finances_my_membership` filtrada por `core_current_user_id()`. Pruebas: `packages/db-tests/src/modules/finances.test.ts` (aislamiento entre dos familias en cuentas, miembros, bancos, sobres, eventos, reglas y ahora también `imports`/`movements`/`movement_decisions`; escritura denegada), `packages/finances/src/*.test.ts` (aislamiento en casos de uso), `apps/admin/src/lib/mcp/finances.test.ts` (cuenta ajena devuelve vacío). `POST /accounts/{id}/owner` exige `super_admin`. |
| **A01-RLS · Patrón canónico** | ✔ | Políticas por pertenencia con vista compartida; sin política permisiva OR; catálogo/diccionario globales en `using (true)` de solo lectura; el `installer` es el único que siembra. `assertSafeModuleSql` impide referencias a esquemas ajenos y `pnpm --filter @027apps/finances test` comprueba cada SQL y los digests. |
| **A02 · Criptografía y exposición de datos** | ✔ | No se persiste el fichero, copia temporal, filas de extracción ni la respuesta cruda del modelo: `extractStatement` solo hace `select` (prueba `extraction.test.ts` «returns the review, applies rules and writes nothing» y `pdf.test.ts` «records only ai_usage… writes no module table»; recuentos antes/después en `finances.test.ts`). El token de revisión es HMAC-SHA256 con clave derivada por HKDF de `SETTINGS_ENCRYPTION_KEY`, caduca a las 2 h y solo lleva metadatos (prueba de payload sin concepto/importe). Solo se persiste `iban_last4` (`char(4)` y validación `^[A-Za-z0-9]{4}$`); ninguna consulta de cuentas, movimientos, informe ni MCP selecciona IBAN/import_profile/connector/extracción (pruebas `accounts-read.test.ts`, `movements-read.test.ts`, `report.test.ts`). Las claves de IA viven solo en `public.ai_connectors` cifradas, nunca se devuelven (solo `api_key_last4`) y el módulo no las selecciona. El catálogo/`ai_usage` de Core tienen RLS cerrada y `revoke all` de `anon`/`authenticated` (`0051`–`0053`, pruebas `rls/ai-connectors.test.ts`). |
| **A03 · Inyección y validación** | ✔ | `zod` estricto en bordes (rutas y casos de uso) y consultas SQL parametrizadas; no hay SQL construido con valores de usuario ni DDL dinámico desde el módulo/MCP. El review del panel/PWA/Android se pinta como React/Compose con texto plano; no hay `dangerouslySetInnerHTML`/`innerHTML` en componentes de Finanzas. `parseImportProfile` valida el perfil guardado y falla como ausente. |
| **A04 · Diseño inseguro y abuso** | ✔ | Rate limit por identidad en cada ruta (lecturas 120/min, escrituras 30/min, export 60/min) y bucket propio de extracción 10/h por usuario (`extract/route.ts`); límite de tamaño `finances.max_file_mb` 1–4 (defecto 4) y páginas `finances.max_pages`; pre-check de `content-length` y validación de bytes en `extractStatement`. Idempotencia obligatoria en todas las escrituras que cuentan (`accounts`, `archive`, `owner`, `bank-accounts`, `imports`, `movements`, `rules`); misma clave + mismo payload reproduce la respuesta, payload distinto → `conflict`. Confirmación todo-o-nada en transacción; deduplicación contra movimientos guardados sin borrar duplicados legítimos del lote (ordinal). MCP de Finanzas es solo lectura (`kind: read`, `finances:read`) y el techo de instancia `mcp_exposed` se aplica en Core. |
| **A05 · Configuración segura** | ✔ | Ajustes del módulo: los genéricos (`default_currency`, `ocr_enabled`, `max_file_mb`, `max_pages`) y `finances.ai` (selección conector/modelo/precios/límites y respaldos, sin clave: las credenciales viven cifradas en Core), sin `ai_connectors`, sin almacenamiento y con `mcp_access: none` salvo moneda `read`; los secretos están en Core (`security.*` fuera del módulo). Sin `NEXT_PUBLIC_*` con secretos de Finanzas. El test del manifest prohíbe el bloque de conectores y valida defaults/rangos, y el endpoint de modelos usa hosts fijos sin registrar la clave. |
| **A06 · Dependencias y suministro** | ✔ | Sin dependencias nuevas en T15. El paquete declara `unpdf` 3.1.0 pinneado (MIT; PDF.js serverless Apache-2.0, sin binario nativo ni red propia, documentado en el README) y el lockfile está congelado. No se tocan workflows ni acciones de terceros. |
| **A07 · Autenticación y tokens** | ✔ | Sesiones Supabase/Auth existentes; el módulo no emite credenciales propias. El token de revisión es efímero (2 h), firmado con HMAC comparado con `timingSafeEqual`, ligado a usuario/cuenta/cuenta bancaria; un token caducado o de otra sesión se rechaza con `review_expired`/`forbidden` (pruebas `extraction/token.test.ts`, `extraction.test.ts` y `surface.integration.test.ts`). El panel no usa almacenamiento web para la revisión (prueba `import-review.test.tsx`). |
| **A08 · Integridad de datos** | ✔ | Manifest validado por esquema estricto y digests `up`/`down` comprobados en `manifest.test.ts`; SQL de módulo auditado por `assertSafeModuleSql`; instalación/upgrades por el instalador transaccional. Migración 1.6.0 solo añade `seed_demo`/`clear_demo` idempotentes y `clear_demo` se ejecuta antes de borrar el esquema al desinstalar; las migraciones ya aplicadas (001–006) no se modifican. |
| **A09 · Registro y monitorización** | ✔ | Cada cambio de miembro deja `member_events` (actor, acción, detalle acotado); cada corrección real deja `movement_decisions` (`override`, antes/después, regla sobreescrita) sin reescribir reglas ni movimientos anteriores; `imports` registra conector/modelo/fecha y el resultado del checksum. Las escrituras de administración de conectores/ajustes de Core dejan `admin_actions`. Sin `console.log` en código de Finanzas; la puerta añade `request_id` y el envelope ADR 0007 no copia SQL, rutas ni valores de filas. |
| **A10 · SSRF** | ✔ | Finanzas no hace peticiones a URLs aportadas por el usuario: el gateway de Core usa hosts fijos para los cinco proveedores (`openai`, `gemini`, `opencode_console`, `anthropic`, `openrouter`), sin `base_url` (pruebas de gateway/Core); `unpdf` no accede a red. |
| **A11 · Cliente Android** | — | T15 no modifica código Android; las pantallas de Finanzas de T12 ya estaban entregadas y fuera de este diff. No se reclama una nueva auditoría del APK en esta tarea. |

## Pruebas y comandos observados

- `pnpm lint` — 0 errores; 19 avisos preexistentes (ninguno en los ficheros nuevos de Finanzas).
- `pnpm tsc` — 9 proyectos en verde (incluidos `packages/finances`, `packages/db-tests` y
  `apps/admin`).
- `pnpm --filter @027apps/finances test` — 22 ficheros, 198 tests en verde (incluye manifest,
  reglas, extracción CSV/XLSX/PDF, confirmación, movimientos, conceptos, informe y CSV).
- `pnpm --filter admin test` — 354 ficheros, 2679 tests en verde (incluye las pruebas nuevas de
  landing y las de MCP de Finanzas).
- `pnpm --filter @027apps/core test` — 69 ficheros, 1042 tests en verde.
- `pnpm --filter @027apps/i18n test` — 4 ficheros, 26 tests; `@027apps/owe-no` 2/26;
  `@027apps/todo` 6/61; todos en verde.
- `pnpm --filter admin build` — compilado correctamente.
- `pnpm check:openapi` — 202 rutas, 260 operaciones documentadas, 58 aliases deprecated, todo
  coincide.
- `pnpm mcp:catalogue:check` — snapshot al día (incluye las 3 tools de Finanzas).
- `pnpm check:ai-docs` — OK.
- `pnpm i18n:check` — 2050 cadenas, 9 locales, OK (309 avisos preexistentes de adopción de UI).
- `bash -n scripts/verify-local.sh` — sintaxis OK.
- `SUPABASE_DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres pnpm --filter db-tests
  test src/modules/finances.test.ts` — 8/8 en verde (incluye la nueva prueba RLS de
  `imports`/`movements`/`movement_decisions` y la comprobación de migración/manifest 1.6.0).
- `SUPABASE_DB_URL=... pnpm --filter db-tests test src/modules/finances-confirm.test.ts` — 9/9
  en verde.
- `SUPABASE_DB_URL=... pnpm --filter db-tests test src/demo/service.test.ts -t "shipped
  Finanzas"` — 1/1 en verde (siembra y limpia la cuenta `Familia Demo` con los hooks reales).
- `scripts/verify-local.sh http://127.0.0.1:3104` contra el stack local con el servidor de este
  worktree — **todos los checks en verde**: instaló y activó Finanzas, recorrió el camino feliz
  (cuenta, cuenta bancaria con `iban_last4`, miembro, extracción CSV de 3 filas, nada escrito
  antes de confirmar, confirmación de 3 movimientos, movimientos filtrados, informe 162,50 €
  personal / 1.500 € ingreso, CSV, catálogo 60/27 conceptos/sobres), y al terminar desinstaló el
  módulo, borró la cuenta QA y a los usuarios `qa-verify*`. El estado local quedó restaurado.
- `pnpm --filter db-tests tsc` — sin errores de tipos.
- `pnpm test` desde la raíz no se ejecuta completo en esta máquina: incluye `packages/db-tests`,
  que exige `SUPABASE_DB_URL` y una base limpia; en la instancia local del propietario sus datos
  previos rompen pruebas preexistentes que asumen base recién reseteada. No se reseteó la base
  local; las suites de Finanzas y la prueba de demo se ejecutaron selectivamente en verde (arriba)
  y las demás suites unitarias se ejecutaron paquete a paquete (arriba).

## Reauditoría de la subida de extractos — hardening (2026-12-16)

Una revisión centrada en la superficie de subida de extractos (`POST /api/v1/finances/extract`,
`packages/finances/src/extraction/**`, gateway de IA y clientes) encontró tres hallazgos altos y
dos medios que la auditoría de cierre no cubría: agotamiento de CPU/memoria en los parsers y
desbordamiento del tope mensual de IA. Se han corregido todos y se añadieron pruebas de regresión.
El informe largo de la revisión queda en `tmp/security-audit-finances-upload.md` (no versionado).

| Hallazgo | Corrección aplicada | Pruebas |
|---|---|---|
| **H1 · XLSX DoS** (índices de fila/columna sin límite, regex XML con backtracking cuadrático, celda gigante, amplificación ZIP) | `xlsx.ts`: rechazo de referencias fuera de los límites de hoja (`MAX_XLSX_ROWS` 50 000, `MAX_XLSX_COLUMNS` 1 000) con `file_corrupt`; presupuesto de filas/celdas no vacías y celdas procesadas; lector XML lineal (sin regex cuadráticas, sin DTD/entidades externas); tope de 10 000 caracteres por celda y de bytes totales en `extractXlsxText`; límites ZIP 32 MB/entrada y 64 MB total con error `DomainError`; `MAX_XLSX_SHEETS`/relaciones. | `xlsx.test.ts`: filas `r` enormes (`50001`, `20000000`, `4294967295`), columnas `ZZZZZ`, 50 000 etiquetas `<row>`/`<c>` sin cerrar bajo presupuesto de tiempo, celda gigante, presupuesto de filas/celdas, bomba ZIP (tamaño declarado y cabecera mentida), entidad numérica inválida. |
| **H2 · PDF DoS** (agrupación de líneas O(n²), sin tope de ítems/caracteres, extracción redundante) | `pdf.ts`: agrupación de líneas O(n log n) ordenando por `y`; topes por página/documento (`MAX_PDF_ITEMS_PER_PAGE` 5 000, `MAX_PDF_ITEMS_TOTAL` 50 000, `MAX_PDF_CHARS_PER_PAGE` 250 000, `MAX_PDF_CHARS_TOTAL` 1 000 000) antes de construir la matriz; lectura única por página con `getTextContent` (sin `inspectPages`/`getOperatorList` ni segunda extracción). | `pdf.test.ts`: PDF cifrado (`pdf_encrypted`), exceso de `maxPages`, tope de ítems por página, tope de caracteres por página, 3 000 líneas distintas dentro de presupuesto de tiempo, corrupto existente. |
| **H3 · Tope de IA** (sin `statement_too_large_for_connector`; reserva no atómica) | `gateway.ts`: estimación de tokens de entrada (texto y bytes de PDF, 4 bytes/token) contra `maxInputTokens` antes de llamar al proveedor; rechazo `validation_failed`/`statement_too_large_for_connector` sin escribir `ai_usage`; se salta al respaldo que sí quepa. `usage.ts`: reserva atómica en `ai_usage` (transacción + `pg_advisory_xact_lock` por conector en Postgres vía `withTransaction`; fila de reserva pendiente con coste estimado y liquidación por id al terminar; `cap_blocked` atómico) y reconciliación del coste real. `service.ts`: valida la clave de firma de la revisión antes de parsear o llamar a la IA. | `gateway.test.ts`: texto y PDF por encima de `maxInputTokens` rechazados sin transporte ni `ai_usage`; respaldo con presupuesto mayor; dos llamadas concurrentes con tope para una sola reserva → un proveedor, gasto ≤ tope. `usage.test.ts`: reserva pendiente visible, concurrencia atómica, liquidación al coste real. |
| **M1 · CSV** (amplificación de memoria, 3 parseos completos, sin topes de filas/columnas/celda) | `csv.ts`: topes `MAX_CSV_ROWS` 50 000, `MAX_CSV_COLUMNS` 1 000, `MAX_CSV_CELL_CHARS` 10 000 y `MAX_CSV_TOTAL_CELLS` 200 000 durante el split; detección de delimitador sobre muestra acotada de 64 KB y un solo parseo completo. `matrix.ts`/`types.ts`: límite de concepto 300 (constraint de BD) como error de fila `concept_too_long`; `pdf-ai.ts` alinea el schema (`concept.max(300)`, `MAX_AI_MOVEMENTS` 500). | `csv.test.ts`: 4 MB de `;\n` rechazado rápido, topes de filas/columnas/celda/total, CSV real sobre el tope de filas, concepto 300/301, muestra de delimitador con 2 000 filas. |
| **M2 · Cuerpo multipart** (se leía todo antes del tope; `content-length` solo) | `extract/route.ts`: lectura en streaming con contador y tope duro `max file bytes + 64 KB` antes de `FormData` (ignora `content-length` ausente/inválido/mentido); rechazo `payload_too_large` 413; campos de texto > 1 024 caracteres rechazados; exactamente un campo `file` y sin otros ficheros; comprobación de tamaño de fichero también en la ruta. | `surface.test.ts`: cuerpo sobredimensionado sin `content-length`, con `content-length` inválido y con `content-length` declarado grande; fichero justo en 4 MB aceptado; 4 MB + 1 rechazado; campo excesivo y dos ficheros rechazados. |
| **L1 · Caché de respuestas** | `lib/finances.ts`: helper `noStoreJson` con `Cache-Control: no-store` y `Pragma: no-cache`; aplicado a extracción, confirmación, importes, informe y movimientos (CSV de informe ya lo tenía y añade `Pragma`). | `surface.test.ts`, `report/route.test.ts`, `surface-extra.test.ts` y `movements/[id]/route.test.ts` comprueban las cabeceras. |
| **L2 · Entidad XML inválida** | `xlsx.ts`: `decodeXml` valida puntos de código Unicode y lanza `DomainError` `file_corrupt` en vez de `RangeError`. | `xlsx.test.ts`: `&#x110000;` → `DomainError` `file_corrupt`. |
| **L4 · Inyección de fórmulas en CSV de informe** | `report-csv.ts`: las celdas de texto que empiezan por `=`, `+`, `-`, `@`, tabulador o CR se prefijan con `'`; las columnas numéricas/de importe conservan su formato. | `report-csv.test.ts`: etiqueta de sobre `=HYPERLINK(...)` y `+SUM(...)` neutralizadas; importe negativo intacto. |

**Riesgo residual aceptado (L3):** la inyección de prompt en el contenido del extracto puede influir
en las filas/categorías propuestas por el modelo, pero el esquema zod, el catálogo cerrado, la
prioridad de reglas, la confianza calculada (solo los PDF escaneados sin capa de texto bajan a
`low` por `ocr`; el resto solo sube con regla y checksum verificado) y la confirmación humana acotan
el impacto;
no hay herramientas, red ni ejecución dinámica desde la salida del modelo. Se mantiene documentado
y se añadió el tope de 500 movimientos por respuesta del modelo.

## Nota de réplica: confianza de las filas extraídas con IA (2026-12-16)

La extracción con IA de CSV/XLSX y de PDF con capa de texto dejó de marcar `ocr_used: true` por
defecto: ahora solo un PDF escaneado sin capa de texto recibe el motivo `ocr` y baja a `low`
(`extractStatement` pasa `!extracted.has_text_layer` a `extractScannedPdf`; la ruta tabular pasa
`false`). Sin impacto de seguridad: la confianza sigue siendo metadata efímera de la revisión en
cliente, no se persiste, no cambia autorización ni escrituras, y las reglas y el checksum siguen
decidiendo la subida a `medium`/`high`. Pruebas de regresión en `pdf.test.ts`, `tabular-ai.test.ts`
y `confidence.test.ts`.

## Nota de réplica: extracción en fases sin estado (2026-12-18, petición 171)

CSV/XLSX se dividen en tres rutas (`POST /extractions`, `/extractions/part`,
`/extractions/complete`) que no persisten el extracto, los trozos ni filas de extracción (solo
`ai_usage` de la fase de trozo). El `plan_token` y el `part_token` son HMAC-SHA256 de 30 minutos
con claves derivadas por HKDF de `SETTINGS_ENCRYPTION_KEY` y contextos propios
(`finances.extraction.plan`, `finances.extraction.part`), distintos del de revisión; fallan
cerrados si falta la clave maestra, verifican firma en tiempo constante, atan usuario/cuenta/
cuenta bancaria/propósito/índice y el SHA-256 del texto del trozo y del JSON canónico del
resultado, y comparan hashes en tiempo constante. Las tres rutas exigen `finances:read_write`,
recargan pertenencia y rol (un `viewer` no extrae), usan buckets propios (20/60/20 por hora y
usuario), validan el cuerpo con zod estricto bajo los topes de tamaño de la puerta y no registran
contenido. Un trozo no puede pedir otro índice ni alterar el texto sin `chunk_mismatch`; una parte
perdida, duplicada, expirada o manipulada tumba `complete`. Pruebas: `extraction/phases.test.ts`,
`extractions.test.ts` y los tests de cliente.
