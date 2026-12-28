---
id: sprint-28-documentos
titulo: Documentos y renovaciones: DNI, pasaporte, carnet, ITV, seguros y visados, con el recordatorio en Eventos y archivos locales cifrados en Android
area: core + web + app
estado: en cierre 2026-12-21 · T01–T14 en `sprint/28-documentos-impl` · T15 (branding, landing, docs, demo y auditoría) en su PR de cierre
spec: docs/tasks/sprint-28-documentos/spec.md
plan: docs/tasks/sprint-28-documentos/spec.md
---

# Sprint 28 — Documentos y renovaciones

> **Actualización 2026-12-24 (item 257, formularios de Fechas y Papeles en hoja inferior, 0.27.30).**
> Los formularios de alta y edición de Fechas (`DatesFormSheet`, antes
> `DatesFormPane`) y Papeles (`PapersFormSheet`, antes panel `PaperPane.FORM`) dejan de ser
> pantallas propias y se abren como hojas inferiores modales (`AppFormSheet`) sobre la lista o la
> ficha, igual que los formularios del resto de módulos (NotNow, OweNo, Finanzas): título fijo
> («Nuevo evento»/«Editar evento», «Nuevo documento»/«Editar documento»), cuerpo desplazable con
> todos los campos actuales (tipo, fechas, horas, recordatorios, participantes, categoría,
> asunto, emisor, número, alertas con días de recordatorio y adjuntos pendientes) y fila de
> acciones fija con «Cancelar» a la izquierda y la primaria rellena («Crear/Guardar evento»,
> «Crear documento/Guardar cambios») a la derecha. Descartar o el botón atrás cierra la hoja sin
> enviar la petición ni perder la pantalla subyacente; los errores de validación o del servidor
> permanecen dentro de la hoja con los valores introducidos; guardar con éxito cierra la hoja,
> aterriza en la ficha del evento o documento y recarga las listas. Los selectores de
> tipo/categoría, los diálogos de fecha/hora, los avisos y la cámara se apilan sobre la hoja.
> Las pantallas de lista y ficha se mantienen completas y con su dock. Sin cambios de backend,
> BD, API ni PWA; pruebas actualizadas de navegación a hoja y nuevas pruebas de apertura,
> cierre, error y guardado (`DatesScreenFormSheetTest`, `DatesFormTest`, `PapersScreenTest`);
> versión 0.27.30 (`versionCode` 2730) con entrada en `Changelog.kt` en los nueve idiomas. Nota
> de diseño: [`docs/design/bottom-sheet-forms.md`](../../design/bottom-sheet-forms.md).

> **Actualización 2026-12-23 (item 255, estándar de botones de acciones al pie en Android, 0.27.29).**
> Se aplica en toda la app el estándar aprobado por el propietario para acciones al pie de
> pantalla, hojas y diálogos mediante un único componente compartido
> (`ui/components/BottomActionDock.kt`): dock fijo con fondo `surface`, filete superior y área
> segura; acciones agrupadas al final con una sola primaria rellena a la derecha, hasta dos
> secundarias suaves a su izquierda y el resto en un menú «Más»; destructivo aislado al inicio con
> confirmación; filas de diálogo alineadas a la derecha con «Cancelar» como texto y confirmación
> rellena (roja si es destructiva). Se actualizan Papeles (lista, ficha, formulario, visor QR y
> hojas), Fechas (ficha, formulario, Google Calendar y selectores), OweNo (grupos, actividad,
> balances, miembros, importación y diálogos), Finanzas (grupos, cuentas, movimientos, presupuestos,
> importación/revisión, recurrentes, filtros y hojas), NotNow (tablero, grupo, detalle de tarea y
> poder), Invitaciones, Migración, Login, Ajustes/Conexiones/Soporte/Notificaciones y
> administración; la barra de navegación inferior (`AppBottomBar`) no cambia. Copia nueva «Más» en
> los nueve idiomas; pruebas compartidas (`BottomActionDockTest`, ancho 360 dp y RTL) y de humo
> (`BottomActionScreenSmokeTest`), suites existentes actualizadas; versión 0.27.29
> (`versionCode` 2729) con entrada en `Changelog.kt` en los nueve idiomas; sin cambios de backend,
> BD, API ni PWA. Nota de diseño: [`docs/design/action-dock.md`](../../design/action-dock.md).
>
> **Actualización 2026-12-23 (item 252, puente de eventos en serverless).** En producción y
> staging las alertas no creaban el evento en Dates (`503 event_link_unavailable`) aunque `dates`
> estuviera activo y público: `registerModulePorts()` se ejecutaba en el hook de
> `instrumentation.ts`, pero el bundle de la ruta de Papers es otro runtime y su mapa de fábricas
> seguía vacío. Ahora `apps/admin/src/lib/module-ports.ts` expone `resolveHostEventLinkPort`, que
> vuelve a registrar las fábricas (idempotente) y resuelve el puerto en la misma instancia;
> `documentsDeps()` y `handleDocuments()` en `apps/admin/src/lib/papers.ts` lo inyectan como
> `resolveEventLinkPort`, así que la API, el panel, la PWA y el MCP resuelven siempre el adaptador
> real de Dates. Sin cambios de esquema ni de clientes; la app Android sigue llamando a la misma
> API. Tests de regresión en `apps/admin/src/lib/papers-event-port.test.ts` y
> `apps/admin/src/app/api/v1/papers/routes.test.ts`.
>
> **Actualización 2026-12-23 (Papers 1.9.0, días de alerta configurables, item 250).** Las
> alertas dejan de ser fijas 60/30/7: cada documento guarda `alert_days` (`int[]`, por defecto
> `[60, 30, 7]`, 1..10 enteros únicos 1..365 normalizados de mayor a menor) mediante la
> migración 1.9.0 (`sql/011-alert-days.sql`, función `paper_alert_days_valid` y check
> `papers_alert_days_valid`). `POST`/`PATCH /api/v1/papers` y las tools MCP aceptan
> `alert_days` y toda proyección lo devuelve. Con las alertas activas, cambiar `alert_days`
> empuja `update` al evento enlazado y Dates aplica el nuevo `reminder_spec` (cancela con
> `spec_changed` los offsets que sobran y arma los nuevos; el job `remind` con gracia de 24 h
> sigue enviando `dates.reminder`). Panel, PWA y Android editan la lista en el formulario y en
> el detalle (presets rápidos + días personalizados, máximo 10, 9 idiomas); las cadenas
> existentes sobre «60, 30 y 7 días fijos» se sustituyen por «los días que elijas, enviados por
> Fechas/Dates». La web pública no cambia. Sin migración de Dates. Ver
> [`packages/papers/README.md`](../../../packages/papers/README.md) y
> [`packages/papers/docs/api.md`](../../../packages/papers/docs/api.md).
>
> **Actualización 2026-12-22 (migración 1.6.0, Papers solo propietario).** El propietario
> considera el «Hogar» compartido un defecto: los adjuntos viven solo en el móvil del dueño y
> compartir documentos entre usuarios no tiene sentido. Se eliminan `papers.visibility`, el ajuste
> `default_visibility`, la vista compartida, la regla `private_requires_holder_user`, los widgets
> por visibilidad y todos los textos/formularios de visibilidad. Cada documento y titular tiene
> `owner_id` (backfill desde `created_by` y, si falta, el `user_id` del titular; filas sin
> candidato quedan `null` e invisibles para todos). Todo el texto de este sprint sobre
> `household`/`private` es histórico; la fuente vigente es
> [`packages/papers/README.md`](../../../packages/papers/README.md) y
> [`packages/papers/docs/api.md`](../../../packages/papers/docs/api.md).

La familia pierde renovaciones porque la fecha de caducidad vive en la cabeza de alguien, en un
cajón o en un correo que nadie encuentra. Este sprint diseña un módulo que registra el documento
—DNI, pasaporte, carnet de conducir, ITV, seguro, visado— con su titular, su número, su emisor y
sus fechas, y que enseña **qué caduca y cuánto falta** con los umbrales de 60, 30 y 7 días como
etiquetas. **Quien recuerda es el módulo de eventos**: documentos puede tener asociado un evento
(creado desde el documento) y ese evento es el que notifica.

En la revisión del 2026-12-20 el propietario cambia el enfoque: **la caducidad es opcional**, hay un
**interruptor de alertas por documento** (solo visible y activable si hay caducidad y Eventos está
disponible; las alertas siguen siendo el evento enlazado) y **se pueden guardar archivos del
documento (fotos o ficheros), pero siempre cifrados solo en el móvil Android, nunca en el
servidor**, con desbloqueo del móvil para acceder y exportación/importación cifrada para migrar de
teléfono. Queda derogado el «solo metadatos en v1» y la dependencia de storage del servidor.

Las tres decisiones del propietario, literales:

> «mi idea es que el modulo de documentos te pregunte si quieres generar un evento en el modulo de
> eventos y los eventos podrán tener recordatorios X horas o días antes»

> «Mi idea es que el de los recordatorios sea el modulo de eventos. El de documentos puede tener
> asociado un evento (y generar un evento asociado) y este tendrá notificaciones. Estaría bien que
> los eventos sea de la persona que lo crea y luego puedas añadir personas tambien»

> «Mi idea es crear documentos que puedan tener o no fecha de caducidad y en ese caso pueda activar
> o no las alertas. Además quiero poder subir (o no) el archivo o archivos del documento pero se
> guarda en el móvil nunca en el servidor y para acceder requiere del desbloqueo del movil. Se deberá
> tener en cuenta como se migra con la acción de migrar a otro teléfono. Además a la hora de subir
> los archivos debe dar la opción de hacer una o n fotos»

**El entregable de este rediseño es documental.** La spec y este README son el contrato de diseño;
la [spec](spec.md) aprobable y el desglose de tareas viven en este directorio, y la implementación
en curso está en la rama `sprint/28-documentos-impl` (tareas 02, 03, 04, 05, 06, 07, 08 y 09 ya implementadas). El número 28
se asigna con este directorio (regla de [`docs/tasks/README.md`](../README.md)).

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
- **Android ya tiene CameraX 1.5.0** para leer QR, y un cifrado de sesión con Android Keystore AES-GCM
  **sin autenticación de usuario**; los archivos usan una clave nueva ligada al desbloqueo del móvil
  y `BiometricPrompt` (la clave de sesión no vale para archivos).
- La **migración a otro teléfono** actual mueve **solo la sesión** (QR con token de 60 s y un solo
  uso, OTP y `signOutAndMigrate`): no hay canal directo entre teléfonos, así que los archivos locales
  se exportan e importan cifrados del lado del usuario.

## Lotes y tareas

Cada tarea declara sus tres superficies ([`client-parity.md`](../../conventions/client-parity.md))
y sus cadenas en los nueve idiomas. La aceptación de cada una está en el
[desglose de la spec](spec.md#15-desglose-de-tareas) y se repite aquí como puerta del lote.

### Lote 0 — Core: el puente (base compartida con el sprint 27)

| # | Tarea | Entregable | Aceptación |
|---|---|---|---|
| 01 | Puerto `EventLinkPort` y `EventLinkError` en `packages/core` | `available()`, `create`, `update`, `get`, `remove` sobre `source`; tipos `EventLinkInput`, `EventLinkSource` y `EventLinkView`; códigos `unavailable`, `no_access`, `invalid_input`, `source_mismatch`; registro con implementación nula que **rechaza**; doble en memoria | Sin implementación registrada, `available()` es `false`, `get` es `null` y las tres escrituras rechazan con `EventLinkError("unavailable")`, nunca no-op; el puerto autoriza por acceso al módulo y **no devuelve `no_access` en v1**; `resolveEventLinkPort({ caller, db })` nunca devuelve `null`; el doble pasa la suite del contrato; ningún módulo importa otro módulo |

### Lote 1 — Módulo: documentos, números, caducidad visible y alertas

| # | Tarea | Entregable | Aceptación |
|---|---|---|---|
| 02 | Manifest, paquete y migración 1.0.0 | Titulares, **catálogo cerrado de categorías sembrado (ampliado en 1.5.0 a 10 grupos × 38 categorías)**, documentos con categoría obligatoria, sujeto opcional, estados, RLS por vista de titular, locales, sin `requires` y **sin `events`**; `expires_on` nullable | Instalar, activar y desinstalar limpio; **desde 1.6.0 documentos y titulares son solo del propietario**; 10 grupos y 38 categorías × 9 idiomas y el test que cuenta coincide; `other.other` siempre presente; una categoría desconocida se rechaza; el manifest no declara eventos; sin caducidad es un documento válido |
| 03 | Números de documento en tabla aparte | `document_numbers`, `number_last4`, ruta de revelado `no-store`, sin números en listados, logs ni en el título del evento | Un listado nunca devuelve el número; el test del logger no lo encuentra; el revelado se limita a 60/hora |
| 04 | Máquina de estados e historial (1.1.0) | `pending` / `in_progress` / `renewed`, `document_renewals`, archivar sin cambiar estado, ninguna transición automática | Tabla de transiciones en verde, válidas e inválidas; renovar conserva el ciclo; una caducidad que no avanza se rechaza |
| 05 | Caducidad visible y lista: `days_left`, bandas 60/30/7, bloque «por vencer», filtros por categoría y grupo | Proyección de lectura (caducado, por vencer, al día, sin caducidad), orden de la lista y por categoría, búsqueda por nombre de categoría, bloque en panel y detalle | Tabla de bandas en verde; la etiqueta no se persiste ni la escribe ningún job; filtros y orden por categoría en verde; sin el puerto ninguna cadena nombra eventos ni promete avisos; un documento sin caducidad no muestra interruptor |
| 06 | Enganche con eventos (1.2.0) e **interruptor de alertas** | `document_event_links`, **`documents.alerts_enabled` con check `alerts_enabled => expires_on is not null`**, `create`/`update`/`get`/`remove`, fecha sin hora → evento de todo el día (`all_day = true` + `starts_on`), empuje con `SAVEPOINT`, reconciliación al leer, sonda `available()`, evento del creador con participantes | La matriz completa: caducidad como fecha sin hora → evento de todo el día con ancla derivada, cambiar caducidad→`update` (solo la fecha sin hora), borrar→`remove`, desinstalar→no llama a nadie, desactivar→no se ofrece ni se menciona, sin acceso→nada, `get` `null`→un `create` y si sigue `null` vínculo descartado sin reintentos hasta «volver a generar», recordatorios vencidos→se omiten; el evento queda del creador. **Interruptor:** nace `false`; encender exige caducidad y `available()` y crea/actualiza el evento; apagar o quitar la caducidad llama `remove(source)`; fallo conserva vínculo e interruptor; sin Eventos no se pinta ni se menciona |
| 07 | Retención, borrado y desinstalación limpia | Purga del número de un archivado a 30 días, borrado con `remove` previo, baja pendiente drenada al volver el puente, `down` limpio de seis tablas y desinstalación que no llama a nadie | Archivado conserva `last4` y pierde el número; borrar con el puente caído deja la baja pendiente y un `remove` al volver; `down` no deja restos y no borra eventos de otro módulo |

### Lote 2 — Superficies

| # | Tarea | Entregable | Aceptación |
|---|---|---|---|
| 08 | API `/api/v1/documents` + OpenAPI | Documentos, categorías, titulares, renovación, archivado, revelado del número, enlace de evento, **campo `alerts_enabled`** e idempotencia; **sin rutas de archivos** (ninguna acepta `multipart`/bytes ni existe `GET /documents/{id}/file`) | `check:openapi` en verde; escritura repetida no duplica; envelope ADR 0007; filtros por categoría y grupo; el número solo sale por su ruta; `event_link: null` cuando no hay eventos; `alerts_enabled` en listado/detalle/alta/edición con `alerts_require_expiry` y `event_link_unavailable`; ninguna ruta de archivos |
| 09 | Panel: documentos, detalle, titulares, ajustes y widget; **sin archivos** | Lista con filtros por categoría y grupo, orden por categoría, `days_left`, bloque «por vencer», ficha con categoría y sujeto, alta con categoría obligatoria, **interruptor de alertas** cuando hay caducidad y `available()`, ajustes del módulo, widget de ventana; **solo metadatos** | Cada ruta abre con sesión; el interruptor se ve solo con caducidad y `available()` y sin nombrar eventos si no está; el bloque «por vencer» se pinta sin nombrar eventos; ninguna pantalla guarda, sube ni enseña archivos y dice que solo se guardan en la app Android |
| 10 | App Android: módulo, detalle, alta, renovación, interruptor y **adjuntos locales** | Lista con filtros por categoría y grupo, detalle, alta con categoría, renovación, bloque «por vencer», interruptor de alertas, enlace de evento y **sección de archivos locales** («Hacer foto», «Elegir archivo», ver, borrar, «Importar archivos») | APK con `versionName`/`versionCode` y `Changelog.kt`; sin acceso a eventos no aparece interruptor ni opción; sin etiqueta de notificación nueva; adjuntos cifrados con `BiometricPrompt`, bloqueo obligatorio, límites 20/20 MB, sin subir nada al servidor |
| 11 | PWA (`/app`); **sin archivos** | Lista con filtros por categoría y grupo, detalle, alta con categoría, bloque «por vencer», interruptor de alertas y enlace de evento; **solo metadatos** | Mismo flujo que la app sin widgets ni FCM; interruptor solo con caducidad y `available()`; no guarda, sube ni enseña archivos y dice que solo se guardan en la app Android |

### Lote 3 — MCP

| # | Tarea | Entregable | Aceptación |
|---|---|---|---|
| 12 | MCP de lectura y escritura (D2 cerrada), **sin archivos** | `documents_list` y `documents_get` (`read`, `documents:read`); `documents_create`, `documents_update` y `documents_delete` (`write`, `documents:read_write`, esta última `exposure: optional`); `docs/mcp.md` y catálogo | El registry cubre las cinco; las `write` se ocultan con la instancia en `read` y pasan por los mismos casos de uso, con validación, traza, idempotencia y el mismo puente; `documents_list` filtra por categoría y grupo, `create`/`update` reciben la categoría y `alerts_enabled`, y `get` las devuelve; `documents_get` no devuelve el número; ninguna tool acepta ni devuelve archivos; el snapshot del catálogo pasa |

### Lote 4 — Archivos locales y migración

| # | Tarea | Entregable | Aceptación |
|---|---|---|---|
| 13 | Adjuntos locales Android: almacén cifrado y pruebas | Archivos en `filesDir` (nunca externo ni compartido) cifrados con AES-256-GCM por archivo y clave de Android Keystore ligada a autenticación (`setUserAuthenticationRequired`, `setUserAuthenticationParameters` con timeout 0 y `AUTH_BIOMETRIC_STRONG or AUTH_DEVICE_CREDENTIAL`); `BiometricPrompt` en cada alta y apertura; índice local cifrado; CameraX multi-foto (contador y descarte, JPEG razonable); `ACTION_OPEN_DOCUMENT`; `ContentProvider` para PDF sin claro en disco; límites 20 adjuntos/20 MB; limpieza de huérfanos | Sin bloqueo de pantalla no se añaden archivos y se avisa; `BiometricPrompt` obligatorio; AES-256-GCM por archivo e índice; solo `filesDir` y sin permisos externos; tope 20/20 MB; foto en memoria; PDF por `ContentProvider` `exported=false` con permiso temporal y sin archivo en claro; borrar adjunto/documento borra lo local; huérfanos limpiados al sincronizar y por 404; sin `ACTION_SEND`; el servidor no recibe bytes ni metadatos |
| 14 | Exportar/importar archivos y migración a otro teléfono | Antes del QR de migración, aviso de que los adjuntos locales no se migran y **«Exportar archivos»** (contenedor cifrado con frase de paso, mínimo 12 con confirmación, `ACTION_CREATE_DOCUMENT`, nunca por el servidor); en el teléfono nuevo Documentos → **«Importar archivos»** (`ACTION_OPEN_DOCUMENT`, frase de paso, descifrado y restauración casando por `documentId`, informe de los que no casan); el flujo de migración actual no cambia | El aviso aparece antes del QR cuando hay adjuntos locales; la exportación cifrada no toca el servidor; la importación restaura por `documentId` tras `BiometricPrompt` e informa de restaurados y no casados; token QR de 60 s y un solo uso, OTP y `signOutAndMigrate` intactos; transferencia directa fuera de v1 |

### Lote 5 — Cierre

| # | Tarea | Entregable | Aceptación |
|---|---|---|---|
| 15 | Branding, landing, docs del paquete, demo y auditoría | Nombre público, color e icono definitivos; catálogo de `docs/ai/landing.md` en su PR; docs del paquete, demo y auditoría de seguridad | El branding sustituye el `name`, el color y el icono provisionales del manifest y de la landing en el mismo PR; la landing solo afirma lo entregado (registro solo del propietario, alertas opt-in en Eventos y archivos cifrados solo en la app Android); auditoría sin hallazgos altos abiertos; `verify-local.sh` ejecutado |

## Reglas del sprint

- **El recordatorio es del módulo de eventos, no de documentos.** Documentos guarda y muestra;
  eventos avisa. No hay motor de avisos, tabla de avisos, push propio ni job de notificaciones.
- **Sin el módulo de eventos no se ofrece ni se menciona la acción de generar un evento, ni el
  interruptor de alertas, ni el módulo.** Ni botón, ni ayuda, ni una línea informativa que invite a
  instalarlo. Sin eventos, documentos **no avisa de nada**: solo enseña la caducidad con sus bandas y
  su bloque «por vencer». Sin eventos no hay alertas posibles: no se inventa motor propio.
- **Caducidad opcional e interruptor de alertas opt-in.** `expires_on` es nullable; `alerts_enabled`
  nace en `false` con check `alerts_enabled => expires_on is not null`, y solo se ve y se activa con
  caducidad y `available()`. Encenderlo crea o actualiza el evento enlazado; apagarlo o quitar la
  caducidad llama a `remove(source)`. Las alertas son el evento enlazado con sus recordatorios
  60/30/7 filtrados a futuros.
- **Archivos solo en el móvil Android, nunca en el servidor.** La app los guarda cifrados en
  `filesDir` con AES-256-GCM por archivo y clave de Android Keystore ligada a la autenticación del
  usuario (`setUserAuthenticationRequired`, timeout 0, `BiometricPrompt` en cada alta y acceso); sin
  bloqueo de pantalla no se guardan. Índice local cifrado con el mismo esquema. **Ningún metadato de
  archivos viaja al servidor**, ninguna ruta acepta bytes, no hay bucket ni tabla `document_files`,
  y los MCP no tocan archivos. Panel y PWA solo manejan metadatos y dicen «sin archivos».
- **Alta de archivos: fotos o ficheros.** En el detalle Android, «Hacer foto» abre el escáner de
  documentos de ML Kit (`GmsDocumentScanning`): detecta bordes, recorta, rota y mejora cada página
  automáticamente, admite captura, multi-página y galería (`galleryImportAllowed`), y devuelve un
  JPEG por página; si no está disponible (sin Google Play services, fallo al arrancar o actividad
  no resoluble) cae a la pantalla CameraX existente. «Elegir archivo» sigue siendo el selector del
  sistema `ACTION_OPEN_DOCUMENT` para PDFs e imágenes, directo al almacén cifrado. Tope propuesto:
  20 adjuntos por documento y 20 MB por archivo.
- **Ver y borrar sin dejar claros.** La foto se descifra en memoria; el PDF se sirve por un
  `ContentProvider` propio con el flujo descifrado (`exported=false`, permiso temporal) sin archivo
  en claro en disco. Borrar un adjunto borra su archivo cifrado; borrar un documento borra sus
  adjuntos locales; los huérfanos se limpian en el siguiente pase de sincronización. Sin compartir
  con otras apps en v1.
- **Migración de teléfono sin canal directo.** La migración actual mueve solo la sesión y no cambia
  su flujo. Antes del QR, si hay adjuntos locales se avisa de que no se migran y se ofrece «Exportar
  archivos» (contenedor cifrado con frase de paso elegida por el usuario, mínimo 12 con confirmación,
  guardado con `ACTION_CREATE_DOCUMENT` donde decida el usuario, nunca por el servidor). En el
  teléfono nuevo «Importar archivos» pide la frase, descifra y restaura casando por `documentId`
  informando de los que no casan. Transferencia directa entre teléfonos: fuera de v1.
- **Sin `requires`, en ningún caso.** La dependencia es el puerto del Core, se degrada a «sin
  puente» y el documento se registra y se consulta igual.
- **Un solo escritor de la fecha: documentos.** El evento guarda una proyección y la referencia de
  origen; documentos empuja crear, actualizar y borrar.
- **El evento generado desde un documento pertenece a quien lo genera** y admite participantes; el
  titular del documento no se convierte en participante por estar vinculado.
- **Fuera de alcance de v1:** transferencia directa entre teléfonos, compartir adjuntos con otras
  apps, adjuntos en PWA o panel, adjuntos por MCP, OCR o edición de archivos y almacenamiento de
  archivos en el servidor (derogada la dependencia de storage y el «solo metadatos en v1»).
- **Categorías cerradas, no un tipo único.** El catálogo se siembra por migración (10 grupos × 38
  categorías, 9 idiomas), la categoría es obligatoria y `other.other` siempre existe y no se borra;
  el usuario no inventa categorías y el documento tiene titular más un sujeto opcional.
- **El número no se pinta donde se lista.** Tabla aparte, **sin política de `select` para
  `authenticated`** (solo el `service_role` de la ruta de revelado), fuera de logs, del título del
  evento y de MCP; retención a 30 días del número de un documento archivado.
- **`private` no tiene excepción de administración:** el panel usa el mismo servicio y tampoco ve lo
  que el llamante no puede ver.
- **La RLS no conoce concesiones de módulo y no debe:** desde 1.6.0 aísla por propietario (`owner_id`); el
  acceso al módulo lo controla la puerta de la API, como en OweNo y NotNow.
- **Desinstalar documentos no llama a nadie.** No hay hook tras el commit; las proyecciones del
  evento se ocultan en lectura, no se borran. Los archivos locales no se tocan desde el servidor:
  quedan huérfanos hasta que el usuario los borra, los limpia la pasada de huérfanos o desinstala la
  app.
- **Cada tarea declara panel, app Android y PWA**, y sus cadenas en los nueve idiomas. Olvidar un
  cliente es un defecto, no una decisión.
- **La `key` es `documents`; el branding es una tarea del sprint.** Nombre público, color e icono
  se deciden en la tarea 15 y sustituyen los valores provisionales del manifest en el mismo PR que
  la landing. La URL `/api/v1/documents` es técnica y no espera al branding.
- Rama por tarea desde la rama del sprint (`sprint/28-documentos-impl`). La promoción a `main` sigue
  siendo un PR con orden explícita del propietario, como el resto de sprints.
- Lo que no entre se anota en las notas privadas del propietario al cerrar.

## Antes de arrancar

1. Aprobación de la [spec](spec.md) por el propietario.

**No queda ninguna decisión de contrato abierta.** **D1** está cerrada (la `key` es `documents`),
**D2** también: el propietario respondió que el módulo expone tools de los dos tipos —dos `read` y
tres `write`—, y el manifest las declara (§10.2 de la spec). **D4** queda **cerrada por el
propietario** en la revisión del 2026-12-20: archivos solo en el móvil Android, cifrados y con
desbloqueo del móvil, nunca en el servidor, y exportación/importación cifrada para migrar de
teléfono (§2.1 de la spec). El nombre público, el color y el icono los fija el **branding** del
sprint, que es la tarea 15 junto con la landing. El reparto de responsabilidades (documentos
muestra, eventos recuerda), la ausencia de avisos propios, el interruptor de alertas opt-in, la
zona horaria, las proyecciones ocultas en lectura y el alcance local de los archivos son
**decisiones tomadas y reversibles**; las recomendaciones D3 y D7 se confirman con la aprobación del
diseño.

## Cierre (2026-12-21)

- **Branding aplicado (tarea 15).** Clave técnica `papers`, nombre público Papers (es Papeles) en
  los nueve idiomas, color `cyan` (`#0E7490` / `#22D3EE`) e icono P de carpeta; API
  `/api/v1/papers`, panel y PWA `/panel/papers` y `/app/papers`, Android Papers, MCP
  `/mcp/papers` y widgets `papers.metric` (panel, icono `file`) y `papers.summary` (app, icono
  `file`). Papers no declara notificación ni evento propios: las alertas son el evento enlazado
  de Dates. La spec histórica habla de `documents`; el código vigente
  usa `papers`.
- **Landing y docs.** `docs/ai/landing.md`, `/` y `/self-host` presentan Papers con lo entregado
  (catálogo cerrado de 10 grupos × 38 categorías, titulares, **solo propietario desde 1.6.0**,
  caducidad opcional con bandas 60/30/7 y bloque «por vencer», renovación, alertas opt-in a través
  de Dates y archivos cifrados solo en la app Android mientras panel y PWA conservan metadatos) en
  los nueve idiomas; la ficha usa el icono P en `cyan` con fallback a `assets/icon.svg` y texto,
  sin capturas falsas. `packages/papers/README.md`, `docs/api.md`, `docs/mcp.md` y
  `docs/settings.md` reflejan el manifest (1.5.0 con el catálogo ampliado) y las superficies
  reales.
- **Demo.** Migración 1.4.0 (`sql/005-demo.sql`) con `seed_demo(ids)` y `clear_demo()`,
  registrados en el manifest `demo`: tres documentos ficticios neutros en inglés (`Demo · Identity
  card`, `Demo · Vehicle inspection`, `Demo · Travel insurance`), tres titulares de demo (`Ana
  Demo`, `Luis Demo`, `Marta Demo`) y un ciclo de renovación cerrado, sin archivos ni números;
  idempotente y borra solo sus filas fijas. La misma migración sustituye `widget_metric` para
  contar solo documentos visibles (household o `private` propio), alineado con B5; el `down`
  restaura el cuerpo 1.3.0 y elimina los hooks. Pruebas en `packages/db-tests/src/demo/service.test.ts`
  y `packages/db-tests/src/modules/papers-widgets.test.ts`.
- **Catálogo ampliado (extra).** La migración 1.5.0 (`sql/006-catalogue-expand.sql`) amplía el
  catálogo cerrado a 10 grupos y 38 categorías, conserva las claves equivalentes, migra las cinco
  categorías que cambian de grupo y mantiene `other.other` como único respaldo; su `down` vuelve al
  catálogo 1.4.0 (5 × 17), reasigna a `other.other` los documentos de categorías nuevas sin
  equivalente para no romper la FK `on delete restrict`, y restaura `seed_demo`.
- **Auditoría.** Informe en [`security-audit.md`](security-audit.md): sin hallazgos críticos,
  altos ni medios abiertos. Se cerraron el relink de titular con documentos `private` (permitía
  transferir la propiedad y leer documentos ajenos con `papers:read_write`), el `widget_metric`
  que contaba documentos `private` ajenos en el panel, y la ruta Android de archivos locales
  `filesDir/papers` → `filesDir/027apps/papers`; con pruebas nuevas.
- **Verificación local.** `scripts/verify-local.sh` no puede ejecutarse en este worktree porque
  falta `apps/admin/.env.local` (y no hay servidor local arrancado); se documenta el bloqueo y se
  ejecutan las comprobaciones equivalentes que sí corren (ver auditoría).
- **QR en capturas (2026-12-22, 0.27.8).** `PaperQrDecoder` ya no reduce a 1600 px las capturas de
  móvil: un QR denso de ~200 px dentro de una captura de 810×1800 perdía los módulos al reescalar y
  la app decía que no había QR. Ahora prueba primero la resolución nativa (hasta 2048 px, con
  reintento acotado hasta 3072 px si la fuente es mayor), binarizadores híbrido y de histograma
  global, luminancia normal e invertida, las cuatro orientaciones, un 2× acotado para QR diminutos
  y un pase reducido para fotos grandes; el índice cifrado marca el QR y las acciones QR lo vuelven a
  leer en memoria, también en capturas añadidas con «Hacer foto»/galería o «Elegir archivo».
  El control «Es tipo QR» deja el `Checkbox` plano y pasa a ser una pastilla-interruptor
  accesible con icono QR, estado encendido/apagado claro y objetivo táctil de 44 dp.
- **Adjuntos visibles sin desbloquear (2026-12-22, 0.27.10).** El propietario pedía que la lista de
  archivos no pidiera el bloqueo al abrir el documento y que los adjuntos se vieran y fueran más
  bonitos. El almacén separa ahora los **metadatos no sensibles** (`index.meta.json`: documento, id,
  tipo, MIME, tamaño, fecha, nombre original y marca QR; escrito de forma atómica) del **contenido**,
  que sigue cifrado AES-256-GCM en `<id>.bin`. Listar y contar archivos lee solo el índice de
  metadatos: no llama a `withUnlockedKey` ni muestra `BiometricPrompt`, y funciona aunque el móvil no
  tenga bloqueo. Siguen pidiendo autenticación abrir, añadir, borrar, compartir/enviar, exportar,
  importar y decodificar un QR. Las instalaciones antiguas solo tienen `index.enc`: la sección
  muestra un aviso con un botón único **«Actualizar lista de archivos»** que desbloquea una vez,
  migra a metadatos y borra el índice cifrado; cualquier primera operación que desbloquee (abrir,
  añadir, borrar) migra igualmente. Mientras no se migre, `pruneOrphans` no toca los archivos
  antiguos para no confundirlos con huérfanos. La lista de documentos muestra un clip con el número
  de archivos (desde metadatos, sin desbloquear), el detalle enseña un chip con el recuento y la
  tarjeta «Archivos (n)» queda arriba, tras los datos del documento, con tarjetas por archivo
  (icono, nombre o tipo, tamaño, fecha, chip QR, abrir/enviar/borrar). El cambio llega en 0.27.10 con
  cadenas en los nueve idiomas y entrada en `Changelog.kt`.
- **QR Aztec en capturas (2026-12-22, 0.27.13).** Las tarjetas de embarque de Vueling
  (y otras aerolíneas) usan códigos **Aztec**, no QR: el decodificador solo buscaba
  `QR_CODE` en la imagen completa y la app respondía «No se encontró ningún QR» aunque se
  marcara «Es tipo QR». `PaperQrDecoder` admite ahora `QR_CODE`, `AZTEC`, `PDF_417` y
  `DATA_MATRIX` (QR primero), conserva las cuatro orientaciones, luminancia normal e
  invertida, binarizadores híbrido y de histograma global, el reintento a mayor resolución,
  el 2× acotado y el pase reducido, y añade un pase acotado de recortes solapados 2×2 (70 %
  de cada eje, más mitades derecha e inferior) a resolución nativa con zona de silencio
  blanca y un presupuesto máximo de intentos. La detección al añadir marca el adjunto como
  QR automáticamente y el diálogo de acciones lo vuelve a decodificar y trata el BCBP como
  texto copiable (sin abrir enlace ni Wallet). Pruebas sintéticas con `AztecWriter` en una
  captura JPEG de 816×1600, más QR y ruido; nunca se guarda la captura real del propietario.
  Cambio en 0.27.13 con entrada en `Changelog.kt` en los nueve idiomas.
- **Rediseño de ficha, QR desde la lista y detección automática (2026-12-22, 0.27.16).** La ficha y
  la sección **Archivos (n)** siguen el mockup aprobado (item 239): filas compactas con icono,
  nombre, tamaño/fecha, chip QR solo cuando se detectó y papelera con hoja de confirmación;
  «Hacer foto» y «Elegir archivo» en rejilla de dos columnas con iconos; «Enviar documento» como
  acción secundaria discreta. Desaparece el interruptor manual «Es tipo QR»: toda imagen añadida
  (escáner, cámara, selector de archivos o adjuntos pendientes de crear/editar) guarda `qr=true`
  solo si `PaperAttachmentStore.qrFlagFor` detecta un código. La lista muestra el clip y un botón QR
  únicamente cuando el índice de metadatos tiene algún archivo con `qr=true` (sin desbloquear); el
  botón abre el visor compartido (cabecera compacta con categoría, estado, caducidad, título,
  asunto y número enmascarado, acceso «Editar», selector de archivos si hay varios, «Este archivo
  no tiene QR» para los que no lo tienen, vista previa, clasificación BCBP/URL/Wallet y las
  acciones QR existentes), y el detalle usa el mismo visor. El formulario usa la redacción Opción A
  en los nueve idiomas («Nombre del documento» con su ayuda, «¿De quién o de qué es?», «¿Quién lo
  emite?», «Número o referencia»), y la lista, la ficha y la búsqueda usan `title` con respaldo en
  la etiqueta de categoría (el `title` es opcional como en la API 1.8.0). Se añade la categoría
  `personal.card` (Tarjeta/Card, color `cyan`, icono `id-card`) al mapa de etiquetas de widgets y a
  la prueba del catálogo (10 grupos × 39 categorías). Sin cambios de backend; 0.27.16 con entrada
  en `Changelog.kt` en los nueve idiomas y prueba unitaria/Robolectric en verde.
- **Renovaciones Android con archivos por ciclo, número e historial (2026-12-23, 0.27.17).** La
  ficha Android renueva con una hoja en dos pasos según el mockup aprobado (`renovaciones.html`):
  caducidad nueva con el selector Material; «¿Cambia el número?» (mantener o escribir uno nuevo,
  normalizado como el formulario); «Archivos de la renovación» («Usar los actuales», «Hacer foto»
  con el escáner/ CameraX y «Elegir archivo», varios archivos, tope de 20 por documento y 20 MB por
  archivo); «Archivos del ciclo anterior» (conservar en el historial por defecto o eliminarlos
  conservando fechas y número); y resumen antes de confirmar. Al finalizar se envía el `number`
  opcional a `POST /api/v1/papers/{id}/renewal`; un trámite `in_progress` termina sin volver a
  llamar a `start` y cancelar mantiene su acción. El índice local de adjuntos añade `cycleId`
  (`null` = ciclo actual; el id de la renovación cerrada para los archivos del historial) y guarda
  los ciclos devueltos por la API (`cycles`) para que el historial sobreviva al reabrir la ficha;
  la migración de metadatos antiguos y las copias cifradas anteriores (sin `cycleId`) cargan como
  ciclo actual. «Usar los actuales» + conservar duplica los blobs cifrados para el ciclo nuevo y
  etiqueta los originales con el id cerrado; + eliminar mantiene las mismas filas como actuales.
  Archivos nuevos quedan en el ciclo actual y los antiguos se etiquetan o borran según la
  respuesta. La ficha muestra solo los archivos actuales; el historial pinta tarjetas por ciclo
  (más reciente primero) con fechas, estado, `number_last4` enmascarado y sus archivos propios
  (abrir, enviar, visor QR también para ciclos antiguos y borrar). Borrar documento y
  `pruneOrphans` limpian también ciclos y archivos de todos los ciclos. Cadenas nuevas en los
  nueve idiomas, 0.27.17 con entrada en `Changelog.kt` y 1010 pruebas unitarias/Robolectric en
  verde; sin cambios de backend, BD ni PWA.
- **Botones del visor QR Android con iconos, «Abrir archivo» y acciones compactas (2026-12-23,
  0.27.19).** Las acciones «Ver QR ampliado» y «Copiar contenido» añaden iconos claros y se
  reorganizan en un `FlowRow` compacto y alineado que cabe a 360 dp sin scroll horizontal y
  mantiene objetivos táctiles de 44 dp en claro y oscuro. Se añade «Abrir archivo», que abre el
  adjunto seleccionado (foto o PDF) en el visor externo reutilizando el `ContentProvider` privado
  con sesión en memoria de un solo uso, MIME real y permiso de lectura temporal (ruta nueva `view`,
  sin fichero claro en disco), con aviso localizado si ninguna app puede abrirlo. Los mismos
  botones aparecen en el visor QR de la lista, el de la ficha/Archivos, el visor de adjuntos, el
  estado «Este archivo no tiene QR» (que también ofrece abrir el archivo) y el de documento sin
  archivos; el cierre del QR a pantalla completa lleva icono y objetivo de 44 dp. Cadenas nuevas
  en los nueve idiomas, versión 0.27.19 (`versionCode` 2719) con entrada en `Changelog.kt` y
  1059 pruebas unitarias/Robolectric en verde; sin cambios de API, backend, BD ni PWA.
- **Widget de inicio Android de Papers con los próximos 3 documentos a renovar (2026-12-23,
  0.27.20).** La tarjeta de Papers en el inicio de la app lista hasta 3 documentos no archivados
  con caducidad futura (`days_left >= 0`), ordenados por la caducidad más próxima, con el nombre
  (o la etiqueta de categoría si falta el título) y la caducidad compacta de la app («Caduca en X
  días» / «Caduca hoy»), en una fila de una línea sin recortes y con tokens de claro/oscuro. Los
  documentos caducados, sin caducidad o archivados no entran en la lista; sin filas se conserva el
  estado vacío compacto existente del resumen del servidor y no se pinta lista vacía. Tocar una
  fila abre la ficha de ese documento en Papers; tocar la tarjeta sigue abriendo el módulo. La
  lista se refresca con la carga de la sesión, al volver al inicio y al reanudar la app, usando el
  endpoint existente `GET /api/v1/papers` (sin cambios de API, backend ni BD; PWA y panel sin
  cambios). Cadena nueva `paperWidgetUpcomingRenewals` en los nueve idiomas, versión 0.27.20
  (`versionCode` 2720) con entrada en `Changelog.kt` y pruebas unitarias/Robolectric en verde.
- **Ficha del documento guardado al crear o editar en Android (2026-12-23, 0.27.21).** Al guardar
  con éxito un documento nuevo o editado en el formulario Android, la app aterriza en la ficha del
  documento guardado con los datos persistidos, el recuento de archivos y los adjuntos pendientes
  que se acaban de añadir; el formulario desaparece, la lista se recarga en segundo plano y la
  ficha limpia errores/borradores caducados de otro documento, carga el historial local de ciclos
  y refresca su sección de archivos. Un guardado fallido (crear o editar) permanece en el
  formulario con el error localizado y conserva los valores y archivos introducidos, sin abrir la
  ficha ni recargar la lista. Se añaden etiquetas de prueba de los paneles (`papers-list`,
  `papers-detail`, `papers-form`) y pruebas unitarias/Robolectric de navegación tras crear y
  editar, de los dos fallos de guardado, de limpiar un error previo de ficha y de mostrar el
  adjunto pendiente en la ficha; versión 0.27.21 (`versionCode` 2721) con entrada en
  `Changelog.kt` en los nueve idiomas y sin cambios de copy, backend, BD, API ni PWA.
- **Un único desbloqueo por sesión en Android (2026-12-23, 0.27.23).** Un solo acierto del bloqueo
  de pantalla abre una sesión de desbloqueo en memoria que reutilizan todas las operaciones
  protegidas de los archivos locales: ver/decodificar el QR, abrir o compartir un archivo desde la
  ficha, la lista o el historial, añadir o borrar, renovar archivos y exportar/importar. Así, tras
  desbloquear al abrir el QR, pulsar «Abrir archivo» ya no vuelve a pedir biometría. La clave de
  datos sigue solo en memoria, nunca se persiste, el cifrado en reposo no cambia y la sesión se
  borra al pasar la app a segundo plano (`ON_STOP`), tras dos minutos de inactividad o al morir el
  proceso; las operaciones que no descifran (listar, contar, ciclos, huérfanos) no piden desbloqueo.
  Versión 0.27.23 (`versionCode` 2723) con entrada en `Changelog.kt` en los nueve idiomas y pruebas
  unitarias/Robolectric; sin cambios de copy, backend, BD, API ni PWA.
- **QR ampliado con el código original en Android (2026-12-23, 0.27.24).** El visor QR de Android
  detecta ahora el rectángulo del código en la imagen original (QR, Aztec, PDF417 y Data Matrix)
  durante la decodificación (`PaperQrDecoder`), normalizado por ancho y alto e incluyendo un
  margen de zona de silencio del 8 %; también guarda la orientación (giros de 90° aplicados
  antes de decodificar). El índice local `index.meta.json` añade el campo opcional `qrCrop`
  (`left`, `top`, `right`, `bottom`, `rotation`) al adjunto, sin alterar el formato de exportación
  cifrado: al importar se vuelve a detectar desde los bytes y los índices antiguos sin `qrCrop`
  cargan como `null`. Al abrir un adjunto antiguo sin recorte, el visor lo detecta y lo guarda de
  forma perezosa (`refreshQrCrop`, mejor esfuerzo) para las siguientes aperturas. «Ver QR
  ampliado» recorta la imagen original a ese rectángulo y la escala con filtro bilineal
  antialias a un cuadrado de 1024 px que conserva la proporción y usa como fondo el promedio de
  las esquinas del recorte, de modo que los colores, logotipos y diseños personalizados (y los
  códigos claros u oscuros) se ven como en la imagen; si faltan la imagen o el recorte, o el
  recorte es inválido, se sigue regenerando el QR desde el contenido con `PaperQrGenerator`. Las
  acciones existentes (copiar, abrir enlace/Wallet, abrir archivo, selector de archivos y Editar)
  no cambian. Pruebas unitarias/Robolectric de modelo, serialización/JSON y compatibilidad con
  índices antiguos, detección de recorte en los cuatro formatos y con QR girado, selección de la
  ruta original frente a la regenerada, persistencia en `index.meta.json`, migración perezosa,
  exportación/importación y diálogo ampliado; versión 0.27.24 (`versionCode` 2724) con entrada en
  `Changelog.kt` en los nueve idiomas; sin cambios de copy, backend, BD, API ni PWA.
- **Abrir imágenes en la galería y no volver a pedir desbloqueo tras un visor fallido (2026-12-23, 0.27.26).**
  Al abrir una imagen en un visor externo, Android la sirve ahora desde una copia descifrada temporal en
  la caché privada de la app (permisos solo del propietario, extensión correcta y tamaño conocido), de modo
  que las apps de galería y fotos pueden leerla de forma buscable y repetir la lectura; antes recibían una
  tubería en memoria de un solo uso sin longitud conocida que algunas galerías no saben cargar. El MIME y
  el nombre se derivan de los bytes reales (`PaperMimeSniffer`), el intent `ACTION_VIEW` lleva `ClipData`
  además del permiso temporal de lectura, y si ningún visor puede abrirla se muestra el error traducido
  existente (`NO_VIEWER`) sin romper la app. Los PDF y el compartir siguen sirviéndose desde memoria. La
  copia temporal se borra al caducar o descartar la sesión, al volver a primer plano y en cada nueva
  apertura (mejor esfuerzo), y el cifrado en reposo no cambia. Además, lanzar un visor o el selector de
  compartir arma un traspaso de un solo uso (`PaperUnlockSession.armExternalHandoff`/`onAppStopped`) que
  conserva la sesión de desbloqueo al pasar a segundo plano por esa entrega, así que volver de una app
  externa fallida y reintentar con otra no pide biometría de nuevo; un segundo plano normal (inicio,
  bloqueo, apps recientes) sigue borrando la sesión y la ventana deslizante de dos minutos sigue
  caducando la clave. Pruebas unitarias/Robolectric de MIME/extensiones, proveedor con descriptor
  buscable y reapertura, limpieza de caché, flags/`ClipData` del intent, errores y sesión de desbloqueo;
  versión 0.27.26 (`versionCode` 2726) con entrada en `Changelog.kt` en los nueve idiomas; sin cambios de
  copy de UI, backend, BD, API ni PWA.
- **Alertas y recordatorios de solo lectura en la ficha y edición solo desde el formulario (2026-12-23, 0.27.27, item 253).** La ficha del documento ya no deja editar alertas ni recordatorios: en Android (`DocumentDetailFacts`/`PaperAlertsSummary`) muestra el estado («Alertas activadas»/«Alertas desactivadas»), el texto de ayuda, los días configurados como chips de solo lectura («Recordatorios» con «{days} días antes de caducar»), el estado del vínculo y, si Android bloquea las notificaciones, el aviso informativo con el acceso a ajustes; sin interruptor, sin alta/baja de días, sin guardar y sin botón de regenerar (si el evento se descartó, un texto indica que se edite el documento). El interruptor y `PaperAlertDaysField` siguen solo en el formulario de alta/edición, que guarda por `paperUpdateBody`/`paperCreateBody` y vuelve a enlazar o regenerar el evento descartado al guardar con alertas activas (el PATCH lleva `alerts_enabled: true`). El panel (`packages/papers/admin/papers/page.tsx`) y la PWA (`/app/papers/[id]`) muestran también un resumen de solo lectura en la ficha y conservan la edición solo en los formularios de alta/edición; desaparecen `PaperAlertsSwitch`, `setPaperAlertsAction` y `setDocumentAlertsAction`. Los textos de ayuda de los nueve idiomas explican la diferencia: activar las alertas hace que Fechas avise antes de la caducidad y cada día configurado es un recordatorio que envía Fechas; claves nuevas `paperReminders`/`paperReminderDaysValue`/`paperEventDismissedHint` en Android y `Reminders`/`{days} days before expiry`/`Edit the document to generate it again.` en panel, PWA y catálogo i18n, con las ayudas actualizadas en los nueve idiomas. Sin cambios de backend, BD ni API; pruebas Android unitarias/Robolectric (resumen de solo lectura, edición en formulario, guardado con `alerts_enabled` y regeneración del enlace descartado) y de panel/PWA en verde; versión 0.27.27 (`versionCode` 2727) con entrada en `Changelog.kt` en los nueve idiomas.
- **UX batch 1: confirmaciones, borradores, estados y calendarios legibles (2026-12-24, 0.27.32, item 265).** Lote de la auditoría UX v2: el panel pide confirmación nativa antes de borrar eventos o documentos y las confirmaciones PWA usan `<dialog>` modal con foco y retorno; las hojas Android de Fechas y Papeles confirman el descarte cuando hay cambios, bloquean el cierre y deshabilitan Cancelar mientras guardan, muestran errores en una banda fija sobre el pie y evitan dobles envíos; los formularios web asocian errores a campos y avisan de cambios sin guardar; Atrás en Android sube de la raíz de cada módulo a Módulos y cierra las pantallas completas a su origen; listas separan error de vacío con Reintentar y el mes muestra spinner; calendario Android y PWA ganan legibilidad, etiquetas y agenda móvil; filtros de Papeles PWA se pliegan tras «Filtros (n)» y los selectores de categoría son buscables; se corrigen objetivos táctiles, scrim de cámara con ruta a Ajustes, widget sin «0 · Sin caducidad», singulares en los 9 idiomas, aviso previo y estados ocupados en Google PWA y rol traducido en Ajustes. Pruebas web y Android añadidas y existentes en verde; versión Android 0.27.32 (`versionCode` 2732) con changelog en nueve idiomas.
