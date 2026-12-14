---
id: sprint-28-documentos
titulo: Documentos y renovaciones: DNI, pasaporte, carnet, ITV, seguros y visados con avisos
area: core + web + app
estado: planificado 2026-12-14 · spec escrita, pendiente de aprobación del propietario
spec: docs/tasks/sprint-28-documentos/spec.md
plan: docs/tasks/sprint-28-documentos/spec.md
---

# Sprint 28 — Documentos y renovaciones

La familia pierde renovaciones porque la fecha de caducidad vive en la cabeza de alguien, en un
cajón o en un correo que nadie encuentra. Este sprint diseña un módulo que registra el documento
—DNI, pasaporte, carnet de conducir, ITV, seguro, visado— con su titular, su número, su emisor y
sus fechas, avisa a **60, 30 y 7 días** sin abrir nada, y pregunta, al crear o editar un documento
con caducidad, si se quiere **generar un evento en el módulo de eventos**.

La decisión del propietario, literal:

> «mi idea es que el modulo de documentos te pregunte si quieres generar un evento en el modulo de
> eventos y los eventos podrán tener recordatorios X horas o días antes»

**Este sprint es de diseño.** No hay código, ni migraciones aplicadas, ni pantallas: el entregable es
la [spec](spec.md) aprobable y el desglose de tareas. El número 28 se asigna con este directorio
(regla de [`docs/tasks/README.md`](../README.md)); la rama es `sprint/28-documentos`, creada desde
`origin/sprint/26-finanzas`. **El sprint 26 no está mergeado** (PR #381, draft): esta rama lo toma
como base documental y no toca sus ficheros.

## Lo que ya existe (no se reinventa)

- El **sistema de módulos** con manifest, DDL versionado, RLS por esquema, scopes, ajustes, páginas
  de panel, widgets, jobs, eventos e i18n: [`docs/ai/module-system.md`](../../ai/module-system.md).
- El **puerto del Core** como forma canónica de una dependencia entre capas:
  `packages/core/src/api/admin-actions.ts` (operaciones mínimas, adaptador de Postgres y doble en
  memoria).
- NotNow (`packages/todo`) como módulo que **ya avisa desde un job**: SQL que devuelve `notices`,
  despachador que las encola en la misma transacción, un aviso por hecho y por fecha.
- OweNo (`packages/owe-no`) como módulo que **trunca el dato personal**: el IBAN nunca se guarda
  completo; aquí el número se guarda aparte y se revela solo por su ruta.
- La **puerta de errores** (ADR 0007), las **fechas de calendario** (ADR 0008) y el contrato de API
  con su check de OpenAPI.

## Lotes y tareas

Cada tarea declara sus tres superficies ([`client-parity.md`](../../conventions/client-parity.md))
y sus cadenas en los nueve idiomas. La aceptación de cada una está en el
[desglose de la spec](spec.md#15-desglose-de-tareas) y se repite aquí como puerta del lote.

### Lote 0 — Core: el puente (base compartida con el sprint 27)

| # | Tarea | Entregable | Aceptación |
|---|---|---|---|
| 01 | Puerto `EventLinkPort` en `packages/core` | `available()`, `create`, `update`, `remove` sobre `source`; tipos `EventLinkInput` y `EventLinkSource`; registro con implementación nula; doble en memoria | Sin implementación registrada, `available()` es `false` y las tres operaciones son no-op; el doble pasa la suite del contrato; ningún módulo importa otro módulo |

### Lote 1 — Módulo: documentos, números y avisos

| # | Tarea | Entregable | Aceptación |
|---|---|---|---|
| 02 | Manifest, paquete y migración 1.0.0 | Titulares, documentos, siete tipos cerrados, estados, visibilidad, RLS por vista de titular, locales, sin `requires` | Instalar, activar y desinstalar limpio; un `private` no se ve desde otro usuario; 7 tipos y 3 estados × 9 idiomas y el test que cuenta coincide |
| 03 | Números de documento en tabla aparte | `document_numbers`, `number_last4`, ruta de revelado `no-store`, sin números en listados, logs ni avisos | Un listado nunca devuelve el número; el test del logger no lo encuentra; el revelado se limita a 60/hora |
| 04 | Máquina de estados e historial (1.1.0) | `pending` / `in_progress` / `renewed`, `document_renewals`, archivar sin cambiar estado | Tabla de transiciones en verde, válidas e inválidas; renovar conserva el ciclo; una caducidad que no avanza se rechaza |
| 05 | Avisos propios: job diario y ventanas 60/30/7 | `document_notices` idempotente, rearme de `renewed` a 60 días, kind `<key>.renewal` en el Core y etiqueta en la app | Una ventana avisa una vez; repetir el tick no duplica; creado a 45 días avisa una vez; renovado rearma y vuelve a avisar |
| 06 | Enganche con eventos (1.2.0) | `document_event_links`, empuje de crear/actualizar/borrar, sonda `available()`, supresión de avisos, barrido y drenaje | Los seis casos: caducidad→`update`, borrar→`remove`, desinstalar→ningún documento perdido, desactivar→no se ofrece, vinculado→cero avisos propios, reintento→un solo evento |
| 07 | Retención, borrado y desinstalación limpia | Purga del número de un archivado a 30 días, poda de avisos a 24 meses, borrado con `remove` previo y `down` limpio | Archivado conserva `last4` y pierde el número; borrar deja cero filas y cero proyecciones; `down` no deja restos |

### Lote 2 — Superficies

| # | Tarea | Entregable | Aceptación |
|---|---|---|---|
| 08 | API `/<slug>` + OpenAPI | Documentos, titulares, renovación, archivado, revelado del número, enlace de evento, dos scopes, idempotencia | `check:openapi` en verde; escritura repetida no duplica; envelope ADR 0007; el número solo sale por su ruta |
| 09 | Panel: documentos, detalle, titulares, ajustes y widget | Lista con filtros y `days_left`, ficha con cronología, pregunta del evento, ajustes del módulo, widget de ventana | Cada ruta abre con sesión; el alta pregunta por el evento solo con `available()`; el widget cuenta la ventana |
| 10 | App Android | Lista, detalle, alta, renovación, enlace de evento y etiqueta del interruptor | APK con `versionName`/`versionCode` y `Changelog.kt`; sin acceso a eventos la opción no aparece |
| 11 | PWA (`/app`) | Lista, detalle, alta y enlace de evento | Mismo flujo que la app sin widgets ni FCM |

### Lote 3 — Cierre

| # | Tarea | Entregable | Aceptación |
|---|---|---|---|
| 12 | MCP de solo lectura (**solo si D2 dice sí**) | `<key>_list_documents` y `<key>_get_document`, `docs/mcp.md` y catálogo | Las dos responden con `<key>:read`; ninguna `write`; no hay ruta al número; el snapshot del catálogo pasa |
| 13 | Landing, docs del paquete, demo y auditoría | Catálogo de `docs/ai/landing.md` en su PR, docs del paquete, demo y auditoría de seguridad | La landing solo afirma lo entregado; auditoría sin hallazgos altos abiertos; `verify-local.sh` ejecutado |

## Reglas del sprint

- **Sin `requires`, en ningún caso.** El módulo de documentos no exige el de eventos: la dependencia
  es el puerto del Core, se degrada a «sin puente» y el documento sigue con sus avisos propios.
- **Un solo escritor de la fecha: documentos.** El evento guarda una proyección y la referencia de
  origen; documentos empuja crear, actualizar y borrar.
- **Nunca dos avisos por el mismo hecho.** Un documento con vínculo vivo no emite sus 60/30/7; avisa
  el evento. Es regla y es caso de prueba.
- **Solo metadatos.** Sin fichero adjunto: la plataforma no tiene storage hoy y el 26 solo lo estrena
  si el propietario lo enciende. La dependencia se declara, el bucket no se diseña.
- **El número no se pinta donde se lista.** Tabla aparte, revelado explícito, fuera de logs, avisos y
  MCP; retención a 30 días del número de un documento archivado.
- **Cada tarea declara panel, app Android y PWA**, y sus cadenas en los nueve idiomas. Olvidar un
  cliente es un defecto, no una decisión.
- Rama por tarea desde la rama del sprint. El PR del sprint va **en draft contra
  `sprint/26-finanzas`** mientras el 26 no esté mergeado, y contra `staging` en cuanto lo esté; la
  promoción a `main` sigue siendo un PR con orden explícita del propietario, como el resto de
  sprints.
- Lo que no entre se anota en [`backlog.md`](../backlog.md) al cerrar.

## Antes de arrancar

1. Aprobación de la [spec](spec.md) por el propietario.
2. **D1**: `key` técnica, nombre público y slug de API (§17). Se fija antes de la tarea 02 y no se
   renombra sin migración.
3. **D2**: ¿expone MCP? La recomendación es solo lectura, dos tools con `<key>:read`. Bloquea la
   tarea 02, porque `mcp_tools` forma parte del manifest y del catálogo congelado.

Ninguna otra decisión bloquea el arranque; el resto de recomendaciones (D3–D9) se confirman con la
aprobación del diseño.
