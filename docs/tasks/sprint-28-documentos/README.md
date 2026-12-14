---
id: sprint-28-documentos
titulo: Documentos y renovaciones: DNI, pasaporte, carnet, ITV, seguros y visados, con el recordatorio en Eventos
area: core + web + app
estado: planificado 2026-12-14 · spec escrita, pendiente de aprobación del propietario
spec: docs/tasks/sprint-28-documentos/spec.md
plan: docs/tasks/sprint-28-documentos/spec.md
---

# Sprint 28 — Documentos y renovaciones

La familia pierde renovaciones porque la fecha de caducidad vive en la cabeza de alguien, en un
cajón o en un correo que nadie encuentra. Este sprint diseña un módulo que registra el documento
—DNI, pasaporte, carnet de conducir, ITV, seguro, visado— con su titular, su número, su emisor y
sus fechas, y que enseña **qué caduca y cuánto falta** con los umbrales de 60, 30 y 7 días como
etiquetas. **Quien recuerda es el módulo de eventos**: documentos puede tener asociado un evento
(creado desde el documento) y ese evento es el que notifica.

Las dos decisiones del propietario, literales:

> «mi idea es que el modulo de documentos te pregunte si quieres generar un evento en el modulo de
> eventos y los eventos podrán tener recordatorios X horas o días antes»

> «Mi idea es que el de los recordatorios sea el modulo de eventos. El de documentos puede tener
> asociado un evento (y generar un evento asociado) y este tendrá notificaciones. Estaría bien que
> los eventos sea de la persona que lo crea y luego puedas añadir personas tambien»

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
- El **módulo de eventos** (sprint 27) como dueño de la fecha y del recordatorio: evento, recordatorios
  en horas o días, participantes y push con interruptor por dispositivo.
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
| 01 | Puerto `EventLinkPort` y `EventLinkError` en `packages/core` | `available()`, `create`, `update`, `get`, `remove` sobre `source`; tipos `EventLinkInput`, `EventLinkSource` y `EventLinkView`; códigos `unavailable`, `no_access`, `invalid_input`, `source_mismatch`; registro con implementación nula que **rechaza**; doble en memoria | Sin implementación registrada, `available()` es `false`, `get` es `null` y las tres escrituras rechazan con `EventLinkError("unavailable")`, nunca no-op; el puerto autoriza por acceso al módulo y **no devuelve `no_access` en v1**; `resolveEventLinkPort({ caller, db })` nunca devuelve `null`; el doble pasa la suite del contrato; ningún módulo importa otro módulo |

### Lote 1 — Módulo: documentos, números y caducidad visible

| # | Tarea | Entregable | Aceptación |
|---|---|---|---|
| 02 | Manifest, paquete y migración 1.0.0 | Titulares, **catálogo cerrado de categorías sembrado (5 grupos × 17 categorías)**, documentos con categoría obligatoria, sujeto opcional, estados, visibilidad, RLS por vista de titular, locales, sin `requires` y **sin `events`** | Instalar, activar y desinstalar limpio; un `private` no se ve desde otro usuario; 5 grupos y 17 categorías × 9 idiomas y el test que cuenta coincide; `other.other` siempre presente; una categoría desconocida se rechaza; el manifest no declara eventos |
| 03 | Números de documento en tabla aparte | `document_numbers`, `number_last4`, ruta de revelado `no-store`, sin números en listados, logs ni en el título del evento | Un listado nunca devuelve el número; el test del logger no lo encuentra; el revelado se limita a 60/hora |
| 04 | Máquina de estados e historial (1.1.0) | `pending` / `in_progress` / `renewed`, `document_renewals`, archivar sin cambiar estado, ninguna transición automática | Tabla de transiciones en verde, válidas e inválidas; renovar conserva el ciclo; una caducidad que no avanza se rechaza |
| 05 | Caducidad visible y lista: `days_left`, bandas 60/30/7, bloque «por vencer», filtros por categoría y grupo | Proyección de lectura (caducado, por vencer, al día, sin caducidad), orden de la lista y por categoría, búsqueda por nombre de categoría, bloque en panel y detalle | Tabla de bandas en verde; la etiqueta no se persiste ni la escribe ningún job; filtros y orden por categoría en verde; sin el puerto ninguna cadena nombra eventos ni promete avisos |
| 06 | Enganche con eventos (1.2.0) | `document_event_links`, `create`/`update`/`get`/`remove`, fecha sin hora → evento de todo el día (`all_day = true` + `starts_on`), empuje con `SAVEPOINT`, reconciliación al leer, sonda `available()`, evento del creador con participantes | La matriz completa: caducidad como fecha sin hora → evento de todo el día con ancla derivada, cambiar caducidad→`update` (solo la fecha sin hora), borrar→`remove`, desinstalar→no llama a nadie, desactivar→no se ofrece ni se menciona, sin acceso→nada, `get` `null`→un `create` y si sigue `null` vínculo descartado sin reintentos hasta «volver a generar», recordatorios vencidos→se omiten; el evento queda del creador |
| 07 | Retención, borrado y desinstalación limpia | Purga del número de un archivado a 30 días, borrado con `remove` previo, baja pendiente drenada al volver el puente, `down` limpio de cinco tablas y desinstalación que no llama a nadie | Archivado conserva `last4` y pierde el número; borrar con el puente caído deja la baja pendiente y un `remove` al volver; `down` no deja restos y no borra eventos de otro módulo |

### Lote 2 — Superficies

| # | Tarea | Entregable | Aceptación |
|---|---|---|---|
| 08 | API `/api/v1/documents` + OpenAPI | Documentos, categorías, titulares, renovación, archivado, revelado del número, enlace de evento, dos scopes, idempotencia | `check:openapi` en verde; escritura repetida no duplica; envelope ADR 0007; filtros por categoría y grupo; el número solo sale por su ruta; `event_link: null` cuando no hay eventos |
| 09 | Panel: documentos, detalle, titulares, ajustes y widget | Lista con filtros por categoría y grupo, orden por categoría, `days_left`, bloque «por vencer», ficha con categoría y sujeto, alta con categoría obligatoria, pregunta del evento, ajustes del módulo, widget de ventana | Cada ruta abre con sesión; el alta pregunta por el evento solo con `available()`; el bloque «por vencer» se pinta sin nombrar eventos cuando no está |
| 10 | App Android | Lista con filtros por categoría y grupo, detalle, alta con categoría, renovación, bloque «por vencer» y enlace de evento | APK con `versionName`/`versionCode` y `Changelog.kt`; sin acceso a eventos no aparece la opción; sin etiqueta de notificación nueva |
| 11 | PWA (`/app`) | Lista con filtros por categoría y grupo, detalle, alta con categoría, bloque «por vencer» y enlace de evento | Mismo flujo que la app sin widgets ni FCM |

### Lote 3 — Cierre

| # | Tarea | Entregable | Aceptación |
|---|---|---|---|
| 12 | MCP de lectura y escritura (D2 cerrada) | `documents_list` y `documents_get` (`read`, `documents:read`); `documents_create`, `documents_update` y `documents_delete` (`write`, `documents:read_write`, esta última `exposure: optional`); `docs/mcp.md` y catálogo | El registry cubre las cinco; las `write` se ocultan con la instancia en `read` y pasan por los mismos casos de uso, con validación, traza, idempotencia y el mismo puente; `documents_list` filtra por categoría y grupo, `create`/`update` reciben la categoría y `get` la devuelve; `documents_get` no devuelve el número; el snapshot del catálogo pasa |
| 13 | Branding, landing, docs del paquete, demo y auditoría | Nombre público, color e icono definitivos; catálogo de `docs/ai/landing.md` en su PR; docs del paquete, demo y auditoría de seguridad | El branding sustituye el `name`, el color y el icono provisionales del manifest y de la landing en el mismo PR; la landing solo afirma lo entregado (registro y visibilidad, recordatorios en Eventos); auditoría sin hallazgos altos abiertos; `verify-local.sh` ejecutado |

## Reglas del sprint

- **El recordatorio es del módulo de eventos, no de documentos.** Documentos guarda y muestra;
  eventos avisa. No hay motor de avisos, tabla de avisos, push propio ni job de notificaciones.
- **Sin el módulo de eventos no se ofrece ni se menciona la acción de generar un evento, ni el
  módulo.** Ni botón, ni ayuda, ni una línea informativa que invite a instalarlo. Sin eventos,
  documentos **no avisa de nada**: solo enseña la caducidad con sus bandas y su bloque «por vencer».
- **Sin `requires`, en ningún caso.** La dependencia es el puerto del Core, se degrada a «sin
  puente» y el documento se registra y se consulta igual.
- **Un solo escritor de la fecha: documentos.** El evento guarda una proyección y la referencia de
  origen; documentos empuja crear, actualizar y borrar.
- **El evento generado desde un documento pertenece a quien lo genera** y admite participantes; el
  titular del documento no se convierte en participante por estar vinculado.
- **Solo metadatos.** Sin fichero adjunto: la plataforma no tiene storage hoy y el 26 solo lo estrena
  si el propietario lo enciende. La dependencia se declara, el bucket no se diseña.
- **Categorías cerradas, no un tipo único.** El catálogo se siembra por migración (5 grupos × 17
  categorías, 9 idiomas), la categoría es obligatoria y `other.other` siempre existe y no se borra;
  el usuario no inventa categorías y el documento tiene titular más un sujeto opcional.
- **El número no se pinta donde se lista.** Tabla aparte, **sin política de `select` para
  `authenticated`** (solo el `service_role` de la ruta de revelado), fuera de logs, del título del
  evento y de MCP; retención a 30 días del número de un documento archivado.
- **`private` no tiene excepción de administración:** el panel usa el mismo servicio y tampoco ve lo
  que el llamante no puede ver.
- **La RLS no conoce concesiones de módulo y no debe:** aísla por visibilidad y titularidad; el
  acceso al módulo lo controla la puerta de la API, como en OweNo y NotNow.
- **Desinstalar documentos no llama a nadie.** No hay hook tras el commit; las proyecciones del
  evento se ocultan en lectura, no se borran.
- **Cada tarea declara panel, app Android y PWA**, y sus cadenas en los nueve idiomas. Olvidar un
  cliente es un defecto, no una decisión.
- **La `key` es `documents`; el branding es una tarea del sprint.** Nombre público, color e icono
  se deciden en la tarea 13 y sustituyen los valores provisionales del manifest en el mismo PR que
  la landing. La URL `/api/v1/documents` es técnica y no espera al branding.
- Rama por tarea desde la rama del sprint. El PR del sprint va **en draft contra
  `sprint/26-finanzas`** mientras el 26 no esté mergeado, y contra `staging` en cuanto lo esté; la
  promoción a `main` sigue siendo un PR con orden explícita del propietario, como el resto de
  sprints.
- Lo que no entre se anota en [`backlog.md`](../backlog.md) al cerrar.

## Antes de arrancar

1. Aprobación de la [spec](spec.md) por el propietario.

**No queda ninguna decisión de contrato abierta.** **D1** está cerrada (la `key` es `documents`),
**D2** también: el propietario respondió que el módulo expone tools de los dos tipos —dos `read` y
tres `write`—, y el manifest las declara (§10.2 de la spec). El nombre público, el color y el icono
los fija el **branding** del sprint, que es la tarea 13 junto con la landing. El reparto de
responsabilidades (documentos muestra, eventos recuerda), la ausencia de avisos propios, la zona
horaria y las proyecciones ocultas en lectura son **decisiones tomadas y reversibles**; las
recomendaciones D3, D4 y D7 se confirman con la aprobación del diseño.
