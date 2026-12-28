# Spec — Sprint 28: módulo de documentos y renovaciones

> **Actualización 2026-12-22 (Papers 1.6.0, solo propietario).** El propietario deroga el modelo
> de visibilidad `household`/`private` y el ajuste `default_visibility`: Papers ya no comparte
> documentos entre usuarios. Cada documento y titular tiene un `owner_id` y solo su propietario
> puede verlo o gestionarlo; los adjuntos siguen viviendo solo en el móvil Android. Las menciones
> a visibilidad, `household`, `private` o `private_requires_holder_user` en esta spec son
> históricas; la implementación vigente está descrita en [`packages/papers/README.md`](../../../packages/papers/README.md)
> y [`packages/papers/docs/api.md`](../../../packages/papers/docs/api.md).

**Fecha:** 2026-12-14 · **Revisión:** 2026-12-20 (archivos locales en el móvil, alertas opt-in por documento)
**Estado:** Borrador para aprobación del propietario.
**Sprint:** [`sprint-28-documentos`](README.md) · **Rama de implementación:** `sprint/28-documentos-impl` (base `staging`)
**Base documental:** [sistema de módulos](../../ai/module-system.md) · [spec de diseño](../../superpowers/specs/2026-10-24-027apps-design.md) ·
[paridad de clientes](../../conventions/client-parity.md) · [DoD](../../conventions/definition-of-done.md) ·
ADR [0004](../../adr/0004-bordes-y-capa-de-aplicacion.md), [0007](../../adr/0007-manejo-de-errores.md),
[0008](../../adr/0008-fechas-y-moneda.md)
**Precedentes:** OweNo (`packages/owe-no`) para el módulo de dinero y el dato personal truncado ·
NotNow (`packages/todo`) para jobs y avisos · `packages/core/src/api/admin-actions.ts` para la forma
de un puerto del Core.

> **Nota de lectura.** La **`key` técnica está cerrada por el coordinador: `documents`** (§17). Nombra
> el esquema (`module_documents`), el paquete (`packages/documents`), los ajustes (`documents.*`), los
> scopes (`documents:read`/`documents:read_write`) y las rutas `/api/v1/documents`, `/panel/documents` y
> `/app/documents`; se fija en la primera migración y renombrarla es una migración. El `name`
> `Documents` es **provisional**: el **branding** del sprint decide nombre público, color e icono en
> la tarea 15. La **URL es técnica** y no espera al branding: si algún día se quiere servir el módulo
> con otra ruta pública, se añade un alias `deprecated` como en los demás módulos, no se renombra la
> `key`. Todo lo demás está fijado aquí y ninguna tarea puede contradecirlo sin una decisión nueva
> escrita.
>
> **El recordatorio no es de este módulo.** Documentos registra y muestra; **quien avisa es el
> módulo de eventos** (§2.2, §3.2). Este documento no diseña ningún motor de avisos propio y esa
> decisión, aunque es reversible, está tomada por el propietario.
>
> **Revisión independiente aplicada.** Los hallazgos de la revisión contra contrato y código están
> incorporados y marcados en el texto con su identificador: contradicciones `K1`–`K7`, bloqueantes
> `B1`–`B5` y correcciones `C1`–`C7`.
>
> **Revisión 2026-12-20: archivos locales y alertas opt-in.** El enfoque anterior «solo metadatos
> en v1, sin adjunto hasta que exista storage del servidor» queda **derogado**. El documento puede
> tener o no caducidad, un **interruptor de alertas por documento** —solo visible y activable si hay
> caducidad y Eventos está disponible— y **archivos guardados solo en la app Android**, cifrados y
> custodiados por el desbloqueo del móvil; **nunca en el servidor** (§2.1, §2.3, §7.10). La
> migración a otro teléfono no cambia su flujo: los archivos locales se exportan e importan
> cifrados (§2.1.4).
>
> **Revisión 2026-12-22: listar archivos sin desbloquear.** El propietario pide no pedir el bloqueo
> solo para mostrar la lista de archivos y hacer los adjuntos más visibles. El índice local pasa a
> ser un **índice de metadatos sin cifrar** (`index.meta.json`, escrito de forma atómica) con
> `documentId`, `attachmentId`, `kind`, `mime`, `size`, `createdAt`, `originalName` y la marca `qr`;
> el contenido de cada adjunto sigue cifrado AES-256-GCM. Listar y contar no piden `BiometricPrompt`
> ni desbloqueo; abrir, añadir, borrar, compartir/enviar, exportar/importar y decodificar un QR sí.
> Las instalaciones con el antiguo `index.enc` muestran un aviso con «Actualizar lista de archivos»
> para migrar con un solo desbloqueo (o migran en la primera operación que desbloquee); el pase de
> huérfanos no toca archivos antiguos sin migrar. La lista de documentos marca los que tienen
> archivos con un clip y su número, y el detalle coloca la tarjeta «Archivos (n)» arriba, tras los
> datos del documento. Sustituye al índice cifrado descrito en §2.1.1.

---

## 1. Problema

En una casa hay documentos que caducan y nadie lleva la cuenta: el DNI, el pasaporte, el carnet de
conducir, la ITV del coche, el seguro, un visado. La fecha no está en ningún sitio; está en la
cabeza de quien la tramitó, en un cajón y en un correo que nadie encuentra. El fallo no es olvidar
la fecha una vez: es descubrir el día que hacía falta que caducó hace dos semanas.

El producto ya tiene lo que este módulo necesita para guardar y mostrar: instalador de módulos con
DDL y RLS, ajustes, páginas de panel, widgets, e i18n en nueve idiomas. Y tiene —o tendrá, sprint
27— **el módulo de eventos**, que es quien sabe recordar: un evento con su fecha y sus
recordatorios, con push y con un interruptor por dispositivo. Repetir ese motor dentro de documentos
sería construir dos calendarios que se contradicen.

Por eso este sprint divide el trabajo en dos y no en uno: **documentos guarda el dato y enseña la
caducidad; eventos recuerda.** El enganche entre los dos es la pieza que el propietario pidió, y es
opcional: sin eventos, documentos sigue sirviendo para saber qué caduca y cuándo.

Además, el propietario quiere guardar la foto o el archivo del documento cuando le haga falta, sin
que salga del móvil: **los archivos viven cifrados solo en la app Android**, se abren tras el
desbloqueo del móvil y nunca se suben al servidor (§2.1). La caducidad es opcional y, cuando la
hay, el documento tiene un **interruptor de alertas** que enciende o apaga el evento enlazado en
Eventos (§2.3).

## 2. Objetivo y alcance

**Objetivo.** Que la familia registre **una vez** cada documento con su titular, su número, su
emisor y sus fechas, vea de un vistazo qué caduca y cuánto falta —con los umbrales de **60, 30 y 7
días** como etiquetas de estado, no como avisos—, y pueda convertir esa renovación en un **evento
del módulo de eventos**, que es quien manda el recordatorio.

**Dentro de v1**

- Titulares propios del módulo (nombre y `user_id` opcional), **sin tocar el perfil del Core** y
  **sin fecha de nacimiento**.
- Documentos con **categoría obligatoria** de un catálogo cerrado sembrado por el módulo —**10 grupos
  y 39 categorías** (§4.8): personal e identidad, familia e hijos, salud, trabajo, vivienda, vehículo,
  estudios, viajes, mascotas y otros—, titular (la
  persona), **sujeto opcional** de texto libre para saber de qué es («Coche de Ana», «Vivienda de la
  playa»), número, emisor, fecha de emisión y **caducidad opcional** (`expires_on` nullable). El
  usuario no inventa categorías: añadir una es una migración.
- **Interruptor de alertas por documento** (`alerts_enabled`, por defecto apagado): solo se ve y se
  puede activar si el documento tiene caducidad y el módulo de eventos está disponible
  (`available()`). Encenderlo crea o actualiza el evento enlazado en Eventos; apagarlo llama a
  `remove(source)`. Las alertas siguen siendo el evento enlazado, con sus recordatorios 60/30/7
  filtrados a futuros (§2.3, §7.10).
- Lista y app con **filtro por categoría y por grupo**; el detalle muestra la categoría; entra en la
  búsqueda y en el orden.
- Número de documento guardado en **tabla aparte**, mostrado enmascarado en listados, revelado
  solo por una ruta explícita.
- Estado de renovación con tres valores (`pending`, `in_progress`, `renewed`) e historial de ciclos.
- **Estado de caducidad visible** (`caducado`, `por vencer`, `al día`, `sin caducidad`) con los
  umbrales 60/30/7 como etiquetas, un bloque «por vencer» en el panel y en el detalle, y un widget.
  **Sin ninguna notificación propia**: el módulo no declara eventos, no manda push y no tiene job de
  avisos (§6); el interruptor de alertas solo controla el evento enlazado.
- **Archivos del documento solo en el móvil Android** (fotos o archivos), opcionales, guardados
  cifrados en el almacenamiento privado de la app, con clave de Android Keystore ligada a la
  autenticación del usuario y acceso mediante `BiometricPrompt`. **Nunca se suben al servidor**; ni
  el servidor ni el panel ni la PWA guardan archivos o metadatos de archivos, y los MCP no tocan
  archivos (§2.1).
- **Exportación e importación cifradas** entre teléfonos para acompañar la migración de sesión
  actual, que no transfiere archivos por sí sola (§2.1.4).
- Panel, app Android y PWA; cadenas en los nueve idiomas.
- Sin `requires` a ningún módulo, en ningún caso (§7.2).

**Fuera de v1**

- **Motor de recordatorios propio.** No hay avisos de documentos, ni tabla de avisos, ni push
  propio, ni cron de notificaciones: el recordatorio es del evento (§2.2). Es la decisión del
  propietario, tomada y reversible.
- **Almacenamiento de archivos en el servidor.** Cero buckets, cero uso de `supabase.storage`, ninguna
  tabla de archivos, ninguna ruta que acepte bytes de archivo y ningún metadato de archivo en la
  base de datos. Los archivos viven solo en el móvil (§2.1).
- **Transferencia directa de archivos entre teléfonos** (canal local, Wi-Fi Direct, Bluetooth, NFC).
  La migración actual mueve solo la sesión; los archivos se exportan e importan cifrados (§2.1.4).
- **Compartir adjuntos con otras apps** (share sheet, `ACTION_SEND`), exportar un adjunto a claro o
  enviarlo a otra app; en v1 el adjunto solo se ve desde la app (foto en memoria; PDF servido por el
  `ContentProvider` propio con permiso temporal a un visor, sin archivo en claro en disco) y se
  borra desde la app.
- **Adjuntos en PWA o panel**, y **adjuntos por MCP**.
- **OCR, escaneo o edición de archivos**: no se lee el número desde una foto ni se recorta o anota
  la imagen.
- Avisos por correo; solo el push que ya manda el módulo de eventos.
- Renovación automática, cita previa, tasas, formularios o enlaces a la administración.
- Validación por país del formato del número (máscara del DNI español, MRZ del pasaporte).
- Compartir un documento fuera de la instancia, enlace público o exportación de metadatos.

### 2.1 Archivos locales en el móvil Android (nunca en el servidor)

Decisión del propietario (§3.6), literal:

> «Además quiero poder subir (o no) el archivo o archivos del documento pero se guarda en el móvil
> nunca en el servidor y para acceder requiere del desbloqueo del movil. Se deberá tener en cuenta
> como se migra con la acción de migrar a otro teléfono. Además a la hora de subir los archivos
> debe dar la opción de hacer una o n fotos»

El documento puede no tener archivos, tener uno o varios. Los archivos **se quedan siempre en el
teléfono**, cifrados, y **el servidor no sabe que existen**: no hay tablas, columnas, rutas ni
metadatos de archivos en `module_documents` ni en el Core.

#### 2.1.1 Almacenamiento y cifrado

- **Solo la app Android guarda y lee archivos.** Ni el panel (`apps/admin`) ni la PWA (`/app`)
  almacenan, suben ni enseñan archivos; sus pantallas muestran solo metadatos del documento y lo
  dicen en la ficha («Los archivos solo se guardan en la app Android»).
- **Almacenamiento privado de la app**: los archivos cifrados viven en `filesDir` (p. ej.
  `filesDir/documents/<documentId>/<attachmentId>.bin`), nunca en almacenamiento externo ni
  compartido, nunca en la galería pública. No se pide `READ_EXTERNAL_STORAGE` ni
  `WRITE_EXTERNAL_STORAGE`; el selector del sistema (`ACTION_OPEN_DOCUMENT`) concede lectura puntual
  del archivo que el usuario elige.
- **Cifrado en reposo por archivo con AES-256-GCM** y una clave en **Android Keystore ligada a
  autenticación del usuario**: `setUserAuthenticationRequired(true)` y
  `setUserAuthenticationParameters(0, AUTH_BIOMETRIC_STRONG or AUTH_DEVICE_CREDENTIAL)`. Cada alta y
  cada apertura piden el desbloqueo del móvil con `BiometricPrompt` (con la credencial del
  dispositivo de respaldo); no hay margen de gracia: timeout 0. La clave actual del móvil
  (`KeystoreSecretCipher`: AES-GCM **sin** autenticación de usuario) **no vale** para archivos; los
  archivos usan una clave nueva con autenticación obligatoria.
- **Sin bloqueo del móvil no hay archivos**: si el dispositivo no tiene pantalla de bloqueo o
  biometría configurada, la app lo dice («Configura un bloqueo de pantalla para guardar archivos») y
  no permite añadirlos. No se guarda nada en claro como alternativa.
- **Índice local de metadatos sin cifrar para listar sin desbloquear** (`index.meta.json`, escrito de
  forma atómica): por cada adjunto guarda `documentId` (id del servidor), `attachmentId` (uuid
  local), `kind` (`photo` | `file`), `mime`, `size`, `createdAt`, el nombre original si se conoce y
  la marca `qr`. Listar y contar leen solo este índice, sin `BiometricPrompt`. El contenido de cada
  archivo sigue cifrado AES-256-GCM y se descifra solo tras el `BiometricPrompt` al abrir, añadir,
  borrar, compartir, exportar/importar o decodificar un QR. Las instalaciones antiguas con
  `index.enc` migran con un desbloqueo explícito («Actualizar lista de archivos») o en la primera
  operación que desbloquee. **Ningún metadato de archivo viaja al servidor**: ni nombre, ni tamaño,
  ni MIME, ni recuento, ni hash, ni id de adjunto.
- **Servidor y superficies remotas**: ninguna ruta de `/api/v1/documents` acepta `multipart`, bytes
  ni una ruta de archivo; ningún campo del DTO de documento menciona adjuntos; los MCP no tocan
  archivos; el panel y la PWA no guardan ni suben archivos. La base de datos no tiene tabla ni
  columna de archivos (§4.1).

#### 2.1.2 Alta, vista y borrado

- **Alta en el detalle del documento Android**: dos acciones explícitas, **«Hacer foto»** y
  **«Elegir archivo»**.
  - **«Hacer foto»** abre el escáner de documentos de ML Kit
    (`com.google.android.gms:play-services-mlkit-document-scanner` / `GmsDocumentScanning`) con
    detección de bordes, captura automática, corrección de perspectiva, recorte, giro,
    multi-página, filtros/mejora y **galería** (`galleryImportAllowed=true`), en modo
    `SCANNER_MODE_FULL` y JPEG por página. Cada página devuelta se guarda como una foto cifrada
    independiente, con detección de QR y los mismos límites de 20 MB y 20 adjuntos; si el escáner
    no está disponible (sin Google Play services, fallo en `getStartScanIntent` o actividad no
    resoluble) se usa la pantalla CameraX existente (una o varias fotos seguidas, contador y
    descarte, JPEG razonable), y cancelar no deja error.
  - **«Elegir archivo»** abre el selector del sistema (`ACTION_OPEN_DOCUMENT`), sin permisos de
    almacenamiento; admite PDF e imágenes y se copia al almacenamiento privado cifrado sin
    escanear (un PDF nunca se escanea).
  - Si el móvil no tiene bloqueo configurado, ambas acciones están deshabilitadas con el aviso de
    §2.1.1. Cada guardado pide `BiometricPrompt`.
- **Límites**: tope por documento de **20 adjuntos** y de **20 MB por archivo**; al superarlo se
  avisa y no se guarda. Son constantes de la app, no ajustes del servidor.
- **Ver**: una foto se descifra **en memoria** y se muestra en la pantalla (no se escribe ningún
  archivo temporal en claro); un PDF se abre con un **`ContentProvider` propio que sirve el flujo
  descifrado**, de modo que un visor externo recibe bytes pero **no queda un archivo en claro en
  disco**; el proveedor es privado (`exported=false`), exige permiso temporal concedido por la app
  y cierra el flujo al terminar. Nada de compartir con otras apps en v1 (fuera de alcance, §16).
- **Borrar un adjunto** borra su archivo cifrado y su entrada del índice, de forma atómica (si falla
  una de las dos, no queda una entrada colgando).
- **Borrar un documento** (desde la app o desde otra superficie) borra sus adjuntos locales de
  **ese** teléfono en cuanto la app procesa el borrado; si el documento desaparece del servidor por
  otra vía (borrado en el panel, PWA o migración), el siguiente pase de sincronización local limpia
  los adjuntos huérfanos cuyo `documentId` ya no esté en la lista de documentos visibles. Si el
  documento existe pero pertenece a otro usuario (`private`), no se limpia por la lista: se limpia
  al detectar un 404 en la lectura del documento.
- **Desinstalar la app** borra `filesDir` y con ello todos los archivos locales; los documentos del
  servidor no se tocan y el aviso de exportación (§2.1.4) es la única forma de conservarlos.
- **Desinstalar el módulo en el servidor** no borra archivos locales: quedan huérfanos en el móvil
  hasta que se borran a mano desde la app o se desinstala la app; se declara como límite conocido
  porque el servidor no sabe que existen.

#### 2.1.3 Qué no viaja al servidor

| Dato | Dónde vive | ¿Viaja al servidor? |
|---|---|---|
| Archivo cifrado (foto o PDF) | `filesDir` del móvil | **Nunca** |
| Índice local de adjuntos (id servidor, id local, tipo, MIME, tamaño, fecha) | `filesDir` cifrado | **Nunca** |
| Nombre original, hash, recuento de adjuntos | Índice local | **Nunca** |
| Documento, titular, categoría, fechas, número, estado | `module_documents` | Sí, como hoy |

No hay tabla `document_files`, ni bucket `documents-documents`, ni ruta `GET /documents/{id}/file`.
Ese diseño queda derogado junto con la dependencia de storage (§16, §17).

#### 2.1.4 Migración a otro teléfono

Hoy la migración (`AppViewModel`, `ui/migration/`, `auth/MigrationLink.kt`,
`packages/core/src/devices/transfers.ts`) mueve **solo la sesión**: el teléfono viejo pide un QR
con un token de 60 s y de un solo uso, el nuevo lo canjea y verifica OTP, y al terminar el viejo
cierra sesión (`signOutAndMigrate`). **No hay canal directo entre teléfonos y los archivos locales no
se transfieren solos.** La migración en sí **no cambia su flujo actual**; v1 añade dos acciones
manuales alrededor:

1. **Antes de enseñar el QR de migración**, si el teléfono viejo tiene adjuntos locales, se avisa de
   que **no se migran** y se ofrece **«Exportar archivos»**.
2. **«Exportar archivos»** pide al usuario una **frase de paso** (longitud mínima propuesta: 12
   caracteres, con confirmación) y produce **un único archivo de exportación cifrado** (AES-256-GCM
   con clave derivada de la frase de paso mediante PBKDF2/Argon2 con sal aleatoria; cabecera
   versionada) con el índice y los archivos. Se guarda donde el usuario decida con el selector del
   sistema (`ACTION_CREATE_DOCUMENT`); **nunca pasa por el servidor**. La app puede recordar (no
   exportar) la fecha de la última exportación.
3. **En el teléfono nuevo**: Documentos → **«Importar archivos»** (`ACTION_OPEN_DOCUMENT`) pide la
   frase de paso, descifra el contenedor y restaura los adjuntos en el almacén local cifrado
   **casando por `documentId`** (id del documento del servidor). Informa de los archivos restaurados
   y de los que **no casan** con ningún documento visible (documento borrado o de otra cuenta) sin
   importarlos. La importación exige el desbloqueo del móvil como cualquier alta.
4. **Transferencia directa teléfono a teléfono** queda **fuera de v1** (§16): la exportación y
   importación manual con el selector del sistema es el único camino soportado.

### 2.2 Dónde acaba documentos y dónde empieza eventos

| Capacidad | Documentos | Eventos |
|---|---|---|
| Guardar el documento, su titular, su número y sus fechas | **Sí** | No |
| Decir qué caduca y cuánto falta (etiquetas 60/30/7) | **Sí** | — |
| Recordar (push, hora del día, interruptor por dispositivo) | **No**, nunca | **Sí** |
| Guardar la fecha como proyección de un origen | La manda | La guarda y la pinta como proyección |
| Tener un interruptor de alertas por documento | **Sí**: enciende y apaga el evento enlazado | — |
| Guardar archivos del documento | **No en el servidor**: solo la app Android, cifrados en el móvil (§2.1) | No |
| Ser la fuente de verdad de la caducidad | **Sí** | No |
| Funcionar sin el otro módulo | **Sí**: muestra, no avisa | **Sí**: su propio calendario |

La consecuencia se dice sin rodeos: **sin el módulo de eventos instalado, documentos no avisa de
nada; solo enseña la caducidad, y no lo menciona.** El propietario lo ha confirmado y este spec lo
trata como decisión tomada y reversible (§17), no como pregunta abierta. No hay botón, ni campo, ni
texto de ayuda, ni **ninguna** línea que nombre el módulo de eventos cuando el puerto no está
disponible (§6.4): la etiqueta de caducidad y el bloque «por vencer» se sostienen solos. El
interruptor de alertas sigue la misma regla: sin eventos disponibles no se ve ni se menciona.

### 2.3 Alertas por documento (interruptor opt-in)

- **Columna `alerts_enabled boolean not null default false` en `documents`**, con la regla
  `check (alerts_enabled => expires_on is not null)`: sin caducidad no hay alertas posibles.
- **Solo se ve y se puede activar si el documento tiene `expires_on` y `available()` es verdadero**
  (§7.5). Si el módulo de eventos no está instalado, activo o el usuario no tiene acceso, el
  interruptor **no aparece y no se nombra**, como el resto del puente (§6.4). Sin eventos no hay
  alertas: no se inventa un motor propio.
- **Encenderlo** llama a `create(source, input)` (idempotente por `source`) con la fecha sin hora y
  los recordatorios 60/30/7 que queden en el futuro (§7.9); **cambiarlo de fecha** con las alertas
  encendidas llama a `update`; **apagarlo** llama a `remove(source)` y borra el vínculo. El
  mecanismo es exactamente el puente de §7.10, sin tabla ni job nuevos.
- **Quitar la caducidad** apaga el interruptor y desenlaza el evento: un documento sin caducidad no
  puede tener alertas.
- **El valor persistido sobrevive a que Events deje de estar disponible**: si el módulo se
  desactiva o desinstala con alertas encendidas, el vínculo queda «sin sincronizar» (§7.5, §7.8) y
  el interruptor no se muestra; al volver Events se reconcilia. Un documento no avisa por sí mismo
  en ningún caso (§7.6).

## 3. Decisiones del propietario (cerradas, no se reabren)

1. **El enganche, literal:**
   > «mi idea es que el modulo de documentos te pregunte si quieres generar un evento en el modulo
   > de eventos y los eventos podrán tener recordatorios X horas o días antes»
2. **El recordatorio es del módulo de eventos, no de documentos. Literal:**
   > «Mi idea es que el de los recordatorios sea el modulo de eventos. El de documentos puede tener
   > asociado un evento (y generar un evento asociado) y este tendrá notificaciones. Estaría bien que
   > los eventos sea de la persona que lo crea y luego puedas añadir personas tambien»
   Documentos **no** tiene motor de recordatorios ni notificaciones propias. En su lugar pinta el
   estado de caducidad y los avisos llegan por el evento vinculado.
3. **Sin el módulo de eventos no sale nada de «generar evento», y tampoco se le nombra. Literal:**
   > «Si el modulo de eventos no esta instalado no debe de salir nada de generar evento asociado en
   > el modulo de documentos no?»
   Sin eventos instalado, la interfaz de documentos **no ofrece ni menciona la capacidad ni el
   módulo**: ni botón, ni campo, ni texto de ayuda en el formulario, y **ni una línea informativa**
   que diga «instala Eventos»: el propietario lo ha cerrado así (§17). Ni siquiera cuando hay
   documentos por vencer se nombra el módulo ausente (§6.4).
4. **Sin motor propio y sin aviso de reserva: decisión tomada y reversible.** No hay «avisos
   propios» que se apaguen al vincular ni un motor de reserva cuando falta eventos, y tampoco una
   invitación a instalarlo. La única salida es la visibilidad (§6). Revertirla sería añadir un motor
   de recordatorios al módulo, con su propia decisión escrita.
5. **El evento generado desde un documento pertenece a quien lo genera** (`created_by`) y **puede
   añadir participantes**. Es una obligación del lado de eventos (§7.4); el puerto no cambia.
6. **Archivos solo en el móvil, nunca en el servidor. Literal:**
   > «Mi idea es crear documentos que puedan tener o no fecha de caducidad y en ese caso pueda
   > activar o no las alertas. Además quiero poder subir (o no) el archivo o archivos del documento
   > pero se guarda en el móvil nunca en el servidor y para acceder requiere del desbloqueo del
   > movil. Se deberá tener en cuenta como se migra con la acción de migrar a otro teléfono. Además
   > a la hora de subir los archivos debe dar la opción de hacer una o n fotos»
   Los archivos se guardan cifrados solo en la app Android (almacenamiento privado, Keystore ligado
   a autenticación y `BiometricPrompt`), opcionalmente y sin caducidad obligatoria; el servidor no
   guarda bytes ni metadatos de archivos (§2.1). La migración entre teléfonos no cambia su flujo;
   los archivos se exportan e importan cifrados con frase de paso (§2.1.4). Queda derogado el
   «solo metadatos en v1» anterior.
7. **Alertas opt-in por documento.** La caducidad es opcional; `alerts_enabled` nace apagado y solo
   se ve y se activa con caducidad y Eventos disponible; encenderlo crea o actualiza el evento
   enlazado y apagarlo lo borra (§2.3, §7.10). Sin Eventos no hay alertas posibles: no se inventa
   un motor propio.
8. **Sin `requires`.** El módulo de documentos no exige el de eventos ni al revés. La dependencia
   es **opcional y se degrada**: sin eventos, el documento se registra y se consulta igual.
9. **El puente es un puerto del Core**, implementado por el módulo de eventos y encendido en el
   sprint 27. Su forma es común a los dos sprints y está fijada en §7.1. Este módulo **no importa**
   `packages/events`: consume el puerto.
10. **Un solo escritor de la fecha: documentos.** El evento guarda una **proyección** de la
    caducidad y la referencia de origen; documentos empuja crear, actualizar y borrar (§7.3).
11. **Un solo notificador: eventos.** Documentos no escribe jamás en el outbox ni en un canal; el
    recordatorio nace y muere en el evento vinculado (§7.6).
12. **Datos personales con el patrón de OweNo.** El número se muestra truncado donde se lista, no
    sale en logs ni en el título del evento, y tiene retención (§8).
13. **Categorías, no un tipo único.** El propietario concreta el módulo con un **catálogo cerrado de
    categorías** por grupos, sembrado por el módulo y no editable por el usuario: «categorías, no un
    tipo único». La categoría es obligatoria, «Otros» (`other.other`) siempre existe y no se puede
    borrar, y añadir una categoría es una migración (§4.8). El documento tiene un **titular** (la
    persona) y un **sujeto opcional** de texto libre; «seguro del coche» es la categoría *Seguro de
    vehículo* más su sujeto, sin inventar una entidad Vehículo en esta versión.

## 4. Modelo de datos

### 4.1 Esquema, nombres y migraciones

- **Esquema `module_documents`**, paquete `packages/documents`, ajustes `documents.*`, páginas
  `/panel/documents/...`. La `key` es **`documents`**, cerrada por el coordinador (§17): se escribe en
  la primera migración y no se renombra sin migración nueva. El nombre público, el color y el icono
  son del **branding** del sprint; la URL `/api/v1/documents` es técnica y sigue a la `key`.
- **DDL versionado en semver** dentro del manifest y del paquete:
  - `1.0.0` — titulares, catálogo inicial de categorías sembrado (5 grupos × 17 categorías, ampliado
    por `1.5.0` a **10 grupos × 38 categorías** y ampliado en `1.8.0` a **10 grupos × 39 categorías**), documentos, estados, visibilidad, RLS y números de
    documento.
  - `1.1.0` — historial de ciclos (`document_renewals`) y la función del job de retención.
  - `1.2.0` — vínculo con eventos (`document_event_links`) y el **interruptor de alertas**
    `documents.alerts_enabled` con su check de caducidad (§2.3, §4.2). El vínculo no tiene job ni
    barrido (§7.7).
  Los ficheros son `packages/documents/sql/001-init.sql` … con su `001-init.down.sql`, `digest` y
  `down_digest` calculados al implementar. **No hay migración para los archivos**: viven solo en el
  móvil Android y el servidor no tiene tabla, columna ni ruta de archivos (§2.1).
- **Seis tablas, ninguna de avisos ni de archivos.** `document_categories`, `holders`, `documents`,
  `document_numbers`, `document_renewals` y `document_event_links`. No hay `document_files` ni
  `document_notices`: los archivos son locales al móvil (§2.1) y no hay motor de recordatorios
  (§2.2). El módulo no declara `events` ni `channels` en el manifest.
- **Las tablas no llevan prefijo de módulo**: viven en su esquema y se resuelven sin cualificar en
  sus migraciones, como OweNo. Lo que está prohibido es tocar `public` desde el DDL del módulo; el
  instalador lo rechaza (`assertSafeModuleSql`).
- **Ninguna FK cruza de esquema.** El vínculo con eventos guarda la referencia como datos
  (`module_key`, `record_id`, `source_field`) **sin FK**: el esquema del módulo de eventos no es
  alcanzable desde el nuestro, ni el instalador lo permite.
- **Las categorías son un catálogo cerrado y sembrado**, como el de finanzas del 26: tabla propia
  `document_categories` con clave estable, grupo y etiqueta en inglés (clave del i18n del módulo);
  las traducciones de las nueve lenguas viven en `locales/<locale>.json` (§4.8). No hay política de
  escritura para `authenticated`: solo la semilla de la migración la toca, y añadir una categoría es
  una migración con su test. El usuario no inventa categorías.

### 4.2 Tablas del módulo

**`document_categories`** — el catálogo cerrado de categorías, sembrado por la migración.

| Columna | Tipo | Reglas |
|---|---|---|
| `key` | text | pk, `~ '^[a-z_]+\.[a-z_]+$'` (`personal.dni`, `vehicle.insurance`) |
| `group_key` | text | not null, `~ '^[a-z_]+$'`, primera mitad de `key` |
| `label` | text | not null; **texto inglés**, clave del i18n del módulo (el nombre de la categoría) |
| `sort_order` | int | not null; orden dentro de su grupo |
| `is_fallback` | bool | not null default false; solo `other.other` |

Sin `holder_id`: el catálogo es global y cerrado. No hay política de escritura para `authenticated`;
solo el instalador lo siembra y ninguna ruta lo modifica. `other.other` (`is_fallback = true`) es la
categoría de respaldo: **siempre existe y no se puede borrar**; el caso de uso la trata como
obligatoria en todo alta o edición (una categoría que no existe en el catálogo se rechaza; no se
crea al vuelo).

**`holders`** — el titular del documento, con sus propios datos.

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk, `gen_random_uuid()` |
| `display_name` | text | not null, `length(btrim(display_name)) between 1 and 80` |
| `user_id` | uuid | null, `references public.profiles(id) on delete set null` (D16 del Core) |
| `created_by` | uuid | `references public.profiles(id) on delete set null` |
| `archived_at` | timestamptz | null; archivar no borra |
| `created_at`, `updated_at` | timestamptz | not null, `now()` |

Índice único `holders (lower(btrim(display_name))) where archived_at is null`: dos «Ana» activas
son un error de tecleo, no una familia.

> **Sin `birthdate` y sin tocar el perfil.** El titular es del módulo: nombre y, si esa persona
> tiene cuenta, su `user_id`. No se añaden columnas a `public.profiles` ni se lee su fecha de
> nacimiento. Si algún día hace falta la edad, la pedirá otro diseño con su decisión.

**`documents`** — el documento y el estado de su renovación.

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk |
| `holder_id` | uuid | not null, `references holders on delete restrict` |
| `category_key` | text | not null, `references document_categories(key)`; **obligatoria** |
| `subject` | text | null, `length(btrim(subject)) between 1 and 60`; sujeto opcional: de qué es el documento («Coche de Ana», «Vivienda de la playa») |
| `issuer` | text | null, 1..80 (DGT, comisaría, aseguradora) |
| `number_last4` | text | null, `length(number_last4) between 1 and 4`; **lo único que se pinta en un listado** |
| `issued_on` | date | null |
| `expires_on` | date | **null**; caducidad opcional; `check (issued_on is null or expires_on is null or expires_on >= issued_on)` |
| `alerts_enabled` | bool | not null default false; **interruptor de alertas** (§2.3); `check (not alerts_enabled or expires_on is not null)` |
| `state` | text | not null default `'pending'`, `check in ('pending','in_progress','renewed')` |
| `visibility` | text | not null default `'household'`, `check in ('household','private')` |
| `archived_at` | timestamptz | null |
| `renewed_at` | timestamptz | null |
| `created_by`, `updated_by` | uuid | `references public.profiles(id) on delete set null` |
| `created_at`, `updated_at` | timestamptz | not null |

`check (state <> 'renewed' or (expires_on is not null and renewed_at is not null))`.
`check (state <> 'in_progress' or expires_on is not null)`.
`check (not alerts_enabled or expires_on is not null)` (la columna de §2.3: sin caducidad no hay
alertas).

**No hay columna de avisos** (sí una de preferencia: `alerts_enabled`). Ni `notice_suppressed`, ni
marcas de «avisado a 60/30/7», ni una tabla de notificaciones: `alerts_enabled` solo expresa si el
usuario quiere el evento enlazado, el estado de caducidad se deriva de `expires_on` al leer (§6) y
el recordatorio es del evento. **No hay tabla ni columnas de archivos**: ningún metadato de adjunto
en el servidor (§2.1).

**`document_numbers`** — el número completo, aislado a propósito.

| Columna | Tipo | Reglas |
|---|---|---|
| `document_id` | uuid | pk, `references documents on delete cascade` |
| `number` | text | not null, `length(btrim(number)) between 1 and 40`; se guarda en mayúsculas y sin espacios de sobra |
| `created_at`, `updated_at` | timestamptz | not null |

Una fila por documento, en **tabla aparte**: un `select * from documents` no puede filtrar el
número aunque alguien lo intente, y una proyección de listado no tiene de dónde sacarlo. Es el
mismo principio que el `iban_last4` de OweNo, con una diferencia: OweNo no guarda nunca el IBAN
completo porque no lo necesita; aquí el número **sí** se necesita para rellenar un formulario, así
que se guarda aparte, se lee solo por su ruta (§10) y se purga antes (§8.2).

**`document_renewals`** — el historial de ciclos; append-only.

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk |
| `document_id` | uuid | not null, `references documents on delete cascade` |
| `expires_before` | date | null; la caducidad que se estaba renovando |
| `expires_after` | date | null; la nueva, cuando el ciclo se cierra con renovación |
| `started_on` | date | not null; el día en que pasó a `in_progress` |
| `finished_on` | date | null; null mientras el ciclo está abierto |
| `actor_id` | uuid | `references public.profiles(id) on delete set null` |
| `created_at` | timestamptz | not null default `now()` |

`check (finished_on is null or finished_on >= started_on)`.

**`document_event_links`** — el vínculo con el módulo de eventos.

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk |
| `record_id` | uuid | not null, `unique`; el id del documento, **copiado**, para poder desenlazar cuando el documento ya no exista |
| `document_id` | uuid | null, `unique`, `references documents on delete set null`; null = el documento se borró y queda una baja pendiente |
| `source_field` | text | not null default `'expires_on'`, `check in ('expires_on')` |
| `synced_expires_on` | date | null; la caducidad que se empujó con éxito. **La señal de reconciliación es esta**, no `updated_at` (C6) |
| `removal_requested_at` | timestamptz | null; **baja pendiente**: el documento se borró con el puente caído y hay que llamar a `remove` cuando vuelva |
| `dismissed_at` | timestamptz | null; **evento descartado**: el usuario borró el evento en eventos y el 27 recuerda ese descarte por `source`, así que este vínculo ya no se recrea solo (§7.7) |
| `last_error` | text | null, 1..120, código del último fallo, **sin datos personales** |
| `created_by` | uuid | `references public.profiles(id) on delete set null` |
| `created_at`, `updated_at` | timestamptz | not null |

`unique (record_id)` = **un solo vínculo vivo o pendiente de baja por origen**; `unique (document_id)`
mientras el documento exista. Un documento no puede tener dos eventos de renovación: dos fechas que
dicen cosas distintas sobre el mismo documento se convierten en dos recordatorios que se
contradicen. La fila **sobrevive al documento** (la FK pone `document_id` a null) porque el dueño de
la baja es este módulo, no el de eventos (§7.7).

**El vínculo no tiene máquina de estados.** Existe o no existe; «sin sincronizar» se deriva de
`synced_expires_on is distinct from expires_on` y no se guarda en ninguna columna. No hay
`pending_*`, ni `attempts`, ni `unavailable`: la disponibilidad se pregunta al puerto al leer (§7.5)
y el fallo de un empuje se queda en `last_error` hasta el siguiente intento. **`updated_at` no
sirve de señal**: cambia con cualquier edición del documento (visibilidad, archivado, nota) y
dispararía reconciliaciones inútiles (C6).

### 4.3 Invariantes

1. Todo documento tiene titular; un titular con documentos **no se borra** (`holder_has_documents`),
   se archiva.
2. `state = 'renewed'` implica caducidad nueva y `renewed_at`; un ciclo cerrado con renovación
   implica `expires_after` no nulo y mayor que `expires_before`.
3. Todo documento tiene una `category_key` **existente en el catálogo sembrado**; una clave
   desconocida se rechaza con `category_not_found` (no se crea al vuelo). `other.other` siempre
   existe y no se borra: el catálogo es cerrado y crece solo por migración.
3bis. El número completo solo existe en `document_numbers`; **ninguna** consulta de listado la toca y
   `number_last4` se calcula al escribir, nunca al leer.
4. Como mucho un vínculo por documento y un solo evento vivo por vínculo (`create` es idempotente
   por `source`, §7.1). El vínculo **no tiene job propio**: se empuja en la ruta de guardado y se
   reconcilia perezosamente al leer (§7.7).
5. Un vínculo con `removal_requested_at` es una **baja pendiente**: el documento ya no existe, nadie
   puede ofrecerlo y la reconciliación llama a `remove` en cuanto `available()` vuelve; la fila
   desaparece cuando el puerto responde. No hay proyecciones huérfanas sin dueño.
5bis. Un vínculo con `dismissed_at` está **descartado**: el evento lo borró el usuario y el 27
   recuerda el descarte por `source`. Las lecturas **no llaman a `create`** mientras siga descartado;
   solo la acción explícita «volver a generar» lo recrea.
6. **El módulo no notifica.** No declara `events`, no devuelve `notices` desde ningún job, no
   escribe en `public.event_outbox` (no puede) y no tiene una tabla de avisos. Una prueba
   estructural lo comprueba: el manifest no tiene `events` y el paquete no menciona `notify` (§14.1).
7. Un documento archivado no aparece por defecto y no se ofrece para evento ni se le activa el
   interruptor de alertas.
8. Un documento caducado (`expires_on < hoy`, derivado) sigue visible y marcado; no se oculta ni se
   borra solo.
9. Un documento `private` solo se puede marcar así si su titular tiene `user_id`
   (`private_requires_holder_user`): sin usuario vinculado, «privado» lo dejaría invisible para toda
   la casa y nadie podría abrirlo ni desarchivarlo desde un cliente.
10. La etiqueta de caducidad (`caducado`, `por vencer`, `al día`, `sin caducidad`) es una
    **proyección de lectura**: no se guarda, no se escribe con un job y no dispara nada.
11. `alerts_enabled` solo puede ser verdadero con `expires_on` no nulo. Activarlo exige `available()`
    (sin eventos no se ve ni se activa); apagarlo o quitar la caducidad llama a `remove(source)` y
    desenlaza el evento (§2.3, §7.10).
12. **Ningún archivo ni metadato de archivo en el servidor.** No hay tabla, columna, bucket, ruta ni
    campo del DTO que mencione adjuntos; los archivos viven cifrados solo en `filesDir` de Android y
    cada alta y acceso pide el desbloqueo del móvil (§2.1).

### 4.4 Índices

| Índice | Para |
|---|---|
| `documents (expires_on) where archived_at is null and expires_on is not null` | bloque «por vencer» y orden de la lista |
| `documents (holder_id, category_key) where archived_at is null` | detalle del titular y filtrado por categoría |
| `document_categories (group_key, sort_order)` | agrupar y ordenar por grupo |
| `documents (category_key, expires_on) where archived_at is null` | lista filtrada por categoría y orden por caducidad |
| `documents (state) where state = 'in_progress'` | «en trámite», el panel y el widget |
| `document_renewals (document_id, started_on desc)` | historial de ciclos |

### 4.5 RLS y audiencia

La instancia es **una familia**: no hay cuentas compartidas como en el 26, hay una casa. La
audiencia se resuelve con dos vistas del esquema que ya filtran por el llamante —una política no
puede consultar la tabla que protege sin recursión— y una columna de visibilidad por documento.

```sql
create view my_holders as
  select h.id
    from holders h
   where h.user_id = public.core_current_user_id();

create view my_documents as
  select d.id, d.holder_id, d.visibility
    from documents d
   where d.visibility = 'household'
      or d.holder_id in (select id from my_holders);
```

| Tabla | `select` para `authenticated` | Escritura |
|---|---|---|
| `holders` | `using (true)`: un titular es el nombre de alguien de la casa | Solo `service_role` (caso de uso) |
| `documents` | `visibility = 'household' or holder_id in (select id from my_holders)` | Solo `service_role` |
| `document_numbers` | **Sin política**: nadie de `authenticated` la lee | Solo `service_role` |
| `document_renewals` | `document_id in (select id from my_documents)` | Solo `service_role` |
| `document_event_links` | `document_id in (select id from my_documents)` | Solo `service_role` |
| `document_categories` | `using (true)`: el catálogo no revela nada de nadie | Nadie: solo la semilla de la migración |

- **El camino de los clientes es la API** (ADR 0004): panel y PWA llaman casos de uso en servidor y
  la app llama `/api/v1/documents`. El pool de servicio escribe tras comprobar módulo activo, concesión,
  scope y visibilidad. RLS es la segunda cerradura y la suite de aislamiento la prueba.
- **`household`** (defecto): lo ve cualquier miembro con acceso al módulo y lo edita cualquiera con
  scope de escritura. **`private`**: lo ve y lo edita **solo el usuario vinculado al titular**, y el
  panel de administración **no es una excepción**: usa el mismo servicio y la misma regla, así que
  tampoco lee lo que el llamante no puede ver. La traza del panel se escribe aparte (§8.4).
- **El número completo no tiene política de `select` para `authenticated`.** La segunda cerradura no
  puede saltarse el revelado, su `no-store` ni su límite de 60/hora: solo lo lee el `service_role`
  por la ruta `GET /documents/{id}/number`. Por eso `document_numbers` no aparece en la tabla con
  política, y hay una prueba RLS que lo demuestra (§14.1).
- **El panel no reimplementa la regla**: la visibilidad la resuelve el servicio del módulo
  (`packages/documents/src/service.ts`), que es el mismo que usa la API.
- Sin `security definer`; el instalador no lo permite. Las vistas son del rol instalador y solo
  devuelven filas del llamante, así que no hay escalada.
- Un `viewer` no existe en este módulo: el acceso lo concede el Core (módulo privado con concesión,
  o público) y dentro del módulo quien tiene acceso lee; escribir exige `documents:read_write`.

> **La RLS no comprueba concesiones del módulo, y no debe.** Las políticas no consultan
> `user_modules` ni saben qué módulos tiene concedidos el llamante: es una propiedad de toda la
> plataforma —las políticas de OweNo y de NotNow tampoco lo hacen— y el SQL de un módulo no puede
> leer `public`, porque el instalador lo prohíbe. Quien controla el acceso al módulo es la **puerta
> de la API** (módulo activo + concesión + scope); RLS solo aísla por visibilidad y titularidad. Es
> un límite conocido de la segunda cerradura, no un defecto de este módulo, y no se arregla desde la
> política. Por eso la suite de aislamiento prueba el cruce entre documentos y titulares, **no**
> concesiones.

> **Límite conocido y aceptado.** «Cualquier autenticado» es «cualquier miembro de la instancia»,
> porque una instancia es una familia. Una instancia multi-familia necesitaría una pertenencia
> explícita por documento; no se diseña aquí y queda en el backlog (§17, D3).

### 4.6 Fechas y horas (ADR 0008)

- **`issued_on` y `expires_on` son fechas de calendario** (`date`), no instantes: un documento
  caduca «el 3 de marzo», no «a las 00:00 UTC del 3 de marzo». No se desplazan con la zona de quien
  mira.
- **`created_at`, `renewed_at` son instantes UTC** (`timestamptz`).
- **El día de hoy lo decide la zona de la instancia**, `localization.timezone`
  (`packages/core/src/settings/catalog.ts`), por defecto UTC: `days_left` se calcula con esa zona y
  un documento que caduca «hoy» no está caducado hasta que el día termina en la casa. Es el mismo
  valor con el que el módulo de eventos guarda la zona de sus eventos y con el que se deriva el ancla
  de las 09:00 de un evento de todo el día (§7.9). Documentos no envía ninguna hora: envía
  `expires_on` como fecha sin hora (`YYYY-MM-DD`) y el adaptador de eventos la guarda como evento de
  todo el día (`all_day = true` + `starts_on`), con su `starts_at` ancla derivado a las 09:00 de esa
  `tz`.
- Los clientes formatean; el servidor expone `expires_on` (`YYYY-MM-DD`) y `days_left` (entero,
  calculado en el borde), nunca una cadena ya formateada (ADR 0008 §11).

### 4.7 Ajustes del módulo

| Ajuste | Tipo | Defecto | Qué hace |
|---|---|---|---|
| `documents.default_visibility` | string | `household` | Visibilidad de un documento nuevo; el usuario la cambia por documento |

No hay ajuste de avisos, porque no hay avisos que apagar: el interruptor por dispositivo existe en
el módulo de eventos y este módulo no duplica esa decisión. Los umbrales 60/30/7 **tampoco son un
ajuste**: son constantes de presentación (`EXPIRY_BANDS_DAYS = (60, 30, 7)`); cambiarlas es una
migración con su constante y su test.

### 4.8 Catálogo de categorías (10 grupos, 39 categorías)

La migración `1.0.0` sembró el catálogo inicial con `key`, `group_key`, `sort_order` y `label` **en
inglés** (la clave del i18n del módulo). La migración `1.5.0` lo amplía al catálogo vigente de
10 grupos y 38 categorías y la `1.8.0` añade `personal.card` (Tarjeta) hasta 39: conserva las claves existentes que siguen siendo equivalentes y mueve
coherentemente las cinco categorías que cambian de grupo (`personal.health_card` →
`health.health_card`, `personal.vaccination_certificate` → `health.vaccination_certificate`,
`health_travel.medical_insurance` → `health.medical_insurance`, `health_travel.visa` →
`travel.visa`, `health_travel.travel_insurance` → `travel.travel_insurance`). Las etiquetas de las
nueve lenguas viven en `packages/documents/locales/<locale>.json` (§13.1), con el texto inglés como
clave. El usuario no inventa categorías; añadir una es una migración con su test.

**Grupos (10).** El prefijo de la `key` es el grupo; su etiqueta también se traduce en los nueve
locales.

| Grupo (`group_key`) | en | es | ca | it | fr | de | pt | gl | eu |
|---|---|---|---|---|---|---|---|---|---|
| `personal` | Personal and identity | Personal e identidad | Personal i identitat | Personale e identità | Personnel et identité | Persönliches und Identität | Pessoal e identidade | Persoal e identidade | Pertsonala eta nortasuna |
| `family` | Family and children | Familia e hijos | Família i fills | Famiglia e figli | Famille et enfants | Familie und Kinder | Família e filhos | Familia e fillos | Familia eta seme-alabak |
| `health` | Health | Salud | Salut | Salute | Santé | Gesundheit | Saúde | Saúde | Osasuna |
| `work` | Work | Trabajo | Treball | Lavoro | Travail | Arbeit | Trabalho | Traballo | Lana |
| `home` | Home | Vivienda | Habitatge | Casa | Logement | Wohnen | Habitação | Vivenda | Etxebizitza |
| `vehicle` | Vehicle | Vehículo | Vehicle | Veicolo | Véhicule | Fahrzeug | Veículo | Vehículo | Ibilgailua |
| `education` | Education | Estudios | Estudis | Studi | Études | Ausbildung | Estudos | Estudos | Ikasketak |
| `travel` | Travel | Viajes | Viatges | Viaggi | Voyages | Reisen | Viagens | Viaxes | Bidaiak |
| `pets` | Pets | Mascotas | Mascotes | Animali domestici | Animaux | Haustiere | Animais de estimação | Mascotas | Maskotak |
| `other` | Other | Otros | Altres | Altro | Autres | Sonstiges | Outros | Outros | Besteak |

**Categorías (39).**

| Clave | Grupo | en | es | ca | it | fr | de | pt | gl | eu |
|---|---|---|---|---|---|---|---|---|---|---|
| `personal.dni` | `personal` | Identity card | DNI | DNI | Carta d'identità | Carte d'identité | Personalausweis | Documento de identificação | DNI | NAN |
| `personal.passport` | `personal` | Passport | Pasaporte | Passaport | Passaporto | Passeport | Reisepass | Passaporte | Pasaporte | Pasaporte |
| `personal.driving_licence` | `personal` | Driving licence | Carnet de conducir | Carnet de conduir | Patente di guida | Permis de conduire | Führerschein | Carta de condução | Carnet de conducir | Gidabaimena |
| `personal.birth_certificate` | `personal` | Birth certificate | Certificado de nacimiento | Certificat de naixement | Certificato di nascita | Acte de naissance | Geburtsurkunde | Certidão de nascimento | Certificado de nacemento | Jaiotza-ziurtagiria |
| `personal.marriage_certificate` | `personal` | Marriage certificate | Certificado de matrimonio | Certificat de matrimoni | Certificato di matrimonio | Acte de mariage | Heiratsurkunde | Certidão de casamento | Certificado de matrimonio | Ezkontza-ziurtagiria |
| `personal.criminal_record` | `personal` | Criminal record certificate | Antecedentes penales | Antecedents penals | Certificato del casellario giudiziale | Casier judiciaire | Führungszeugnis | Registo criminal | Antecedentes penais | Zigor-aurrekarien ziurtagiria |
| `personal.card` | `personal` | Card | Tarjeta | Targeta | Carta | Carte | Karte | Cartão | Tarxeta | Txartela |
| `family.family_book` | `family` | Family book | Libro de familia | Llibre de família | Libretto di famiglia | Livret de famille | Familienstammbuch | Livro de família | Libro de familia | Familia-liburua |
| `family.custody` | `family` | Custody or guardianship | Custodia o tutela | Custòdia o tutela | Affidamento o tutela | Garde ou tutelle | Sorgerecht oder Vormundschaft | Custódia ou tutela | Custodia ou tutela | Zaintza edo tutoretza |
| `family.minor_travel_permit` | `family` | Minor travel permit | Permiso de viaje de menores | Permís de viatge de menors | Permesso di viaggio per minori | Autorisation de voyage pour mineurs | Reisegenehmigung für Minderjährige | Autorização de viagem para menores | Permiso de viaxe de menores | Adingabeen bidaia-baimena |
| `family.school_scholarship` | `family` | School scholarship or aid | Beca o ayuda escolar | Beca o ajut escolar | Borsa di studio o aiuto scolastico | Bourse ou aide scolaire | Stipendium oder Schulbeihilfe | Bolsa ou apoio escolar | Bolsa ou axuda escolar | Beka edo laguntza eskolarra |
| `health.health_card` | `health` | Health card | Tarjeta sanitaria | Targeta sanitària | Tessera sanitaria | Carte vitale | Gesundheitskarte | Cartão de saúde | Tarxeta sanitaria | Osasun-txartela |
| `health.vaccination_certificate` | `health` | Vaccination certificate | Certificado de vacunación | Certificat de vacunació | Certificato di vaccinazione | Certificat de vaccination | Impfnachweis | Certificado de vacinação | Certificado de vacinación | Txertaketa-agiria |
| `health.medical_insurance` | `health` | Medical insurance | Seguro médico | Assegurança mèdica | Assicurazione sanitaria | Assurance santé | Krankenversicherung | Seguro de saúde | Seguro médico | Aseguru medikoa |
| `health.medical_report` | `health` | Medical report | Informe médico | Informe mèdic | Referto medico | Rapport médical | Arztbericht | Relatório médico | Informe médico | Txosten medikoa |
| `work.employment_contract` | `work` | Employment contract | Contrato de trabajo | Contracte de treball | Contratto di lavoro | Contrat de travail | Arbeitsvertrag | Contrato de trabalho | Contrato de traballo | Lan-kontratua |
| `work.payslip` | `work` | Payslip | Nómina | Nòmina | Busta paga | Bulletin de paie | Gehaltsabrechnung | Recibo de vencimento | Nómina | Nominazkia |
| `work.work_history` | `work` | Work history report | Vida laboral | Vida laboral | Estratto conto contributivo | Relevé de carrière | Versicherungsverlauf | Carreira contributiva | Vida laboral | Lan-bizitzaren txostena |
| `work.employer_certificate` | `work` | Employer certificate | Certificado de empresa | Certificat d'empresa | Certificato aziendale | Attestation employeur | Arbeitgeberbescheinigung | Certificado da entidade empregadora | Certificado de empresa | Enpresaren ziurtagiria |
| `work.severance` | `work` | Severance settlement | Finiquito | Liquidació | Liquidazione finale | Solde de tout compte | Abschlussabrechnung | Acerto final | Liquidación | Likidazioa |
| `work.tax_return` | `work` | Income tax return | Declaración de la renta | Declaració de la renda | Dichiarazione dei redditi | Déclaration de revenus | Steuererklärung | Declaração de IRS | Declaración da renda | Errenta-aitorpena |
| `home.deed` | `home` | Title deed | Escritura | Escriptura | Atto di proprietà | Acte de propriété | Eigentumsurkunde | Escritura | Escritura | Jabetza-agiria |
| `home.lease` | `home` | Lease agreement | Contrato de alquiler | Contracte de lloguer | Contratto di locazione | Contrat de location | Mietvertrag | Contrato de arrendamento | Contrato de aluguer | Alokairu-kontratua |
| `home.insurance` | `home` | Home insurance | Seguro de hogar | Assegurança de la llar | Assicurazione casa | Assurance habitation | Hausratversicherung | Seguro de habitação | Seguro do fogar | Etxeko asegurua |
| `home.energy_certificate` | `home` | Energy certificate | Certificado energético | Certificat energètic | Certificato energetico | Diagnostic de performance énergétique | Energieausweis | Certificado energético | Certificado enerxético | Ziurtagiri energetikoa |
| `home.mortgage` | `home` | Mortgage | Hipoteca | Hipoteca | Mutuo ipotecario | Prêt immobilier | Hypothek | Crédito habitação | Hipoteca | Hipoteca |
| `vehicle.registration` | `vehicle` | Vehicle registration | Permiso de circulación | Permís de circulació | Libretto di circolazione | Certificat d'immatriculation | Zulassungsbescheinigung | Certificado de matrícula | Permiso de circulación | Zirkulazio-baimena |
| `vehicle.inspection` | `vehicle` | Vehicle inspection | ITV | ITV | Revisione auto | Contrôle technique | Hauptuntersuchung | Inspeção periódica | ITV | ITV |
| `vehicle.insurance` | `vehicle` | Vehicle insurance | Seguro de vehículo | Assegurança de vehicle | Assicurazione auto | Assurance auto | Kfz-Versicherung | Seguro do veículo | Seguro do veículo | Ibilgailuaren asegurua |
| `vehicle.bill_of_sale` | `vehicle` | Bill of sale | Contrato de compraventa | Contracte de compravenda | Contratto di compravendita | Contrat de vente | Kaufvertrag | Contrato de compra e venda | Contrato de compravenda | Salerosketa-kontratua |
| `education.degree` | `education` | Academic degree | Título académico | Títol acadèmic | Titolo di studio | Diplôme universitaire | Hochschulabschluss | Diploma académico | Título académico | Titulu akademikoa |
| `education.academic_certificate` | `education` | Academic certificate | Certificado de estudios | Certificat d'estudis | Certificato di studi | Certificat de scolarité | Studienbescheinigung | Certificado de estudos | Certificado de estudos | Ikasketa-ziurtagiria |
| `education.enrollment` | `education` | Enrolment | Matrícula | Matrícula | Immatricolazione | Inscription | Immatrikulation | Matrícula | Matrícula | Matrikula |
| `travel.visa` | `travel` | Visa | Visado | Visat | Visto | Visa | Visum | Visto | Visado | Bisa |
| `travel.travel_insurance` | `travel` | Travel insurance | Seguro de viaje | Assegurança de viatge | Assicurazione di viaggio | Assurance voyage | Reiseversicherung | Seguro de viagem | Seguro de viaxe | Bidaia-asegurua |
| `travel.booking` | `travel` | Travel booking | Reserva de viaje | Reserva de viatge | Prenotazione di viaggio | Réservation de voyage | Reisebuchung | Reserva de viagem | Reserva de viaxe | Bidaia-erreserba |
| `pets.vet_record` | `pets` | Veterinary record | Cartilla veterinaria | Cartilla veterinària | Libretto sanitario veterinario | Carnet de santé vétérinaire | Heimtierausweis | Boletim veterinário | Cartilla veterinaria | Albaitaritza-txartela |
| `pets.insurance` | `pets` | Pet insurance | Seguro de mascota | Assegurança de mascota | Assicurazione per animali | Assurance animaux | Haustierversicherung | Seguro para animais | Seguro de mascota | Maskoten asegurua |
| `other.other` | `other` | Other | Otros | Altres | Altro | Autres | Sonstiges | Outros | Outros | Besteak |

`other.other` es la categoría de respaldo: **siempre existe y no se puede borrar**. El seguro del
coche es `vehicle.insurance` + sujeto «Coche de Ana»; no hay una entidad Vehículo en v1.

## 5. Estados y transiciones

### 5.1 Los tres estados

| Estado | Qué significa | Qué permite |
|---|---|---|
| `pending` | Nadie ha empezado la renovación (o es un documento nuevo) | Empezar el trámite; editar; enlazar evento; archivar |
| `in_progress` | La familia está con el papeleo (ciclo abierto en `document_renewals`) | Cerrar con la fecha nueva; cancelar y volver a `pending`; editar |
| `renewed` | El ciclo se cerró con fecha nueva (`renewed_at`) | Leer el historial; empezar el ciclo siguiente |

**`caducado`, `por vencer` y `al día` no son estados.** Son marcas derivadas de `expires_on` y del
día de hoy (§6.1): un documento puede estar `pending` y caducado a la vez, y la lista lo dice
(«caducado hace 12 días»). Escribirlos con un job obligaría a decidir qué pasa si el usuario renueva
«hacia atrás» y a mantener dos verdades sobre la misma fecha.

### 5.2 Transiciones válidas

| Desde | Hasta | Quién | Efecto |
|---|---|---|---|
| — | `pending` | alta | Nace con o sin caducidad (§5.3) |
| `pending` | `in_progress` | `start` | Abre ciclo en `document_renewals` (`started_on = hoy`) |
| `in_progress` | `pending` | `cancel` | Cierra el ciclo sin renovación (`finished_on = hoy`, `expires_after = null`) |
| `in_progress` | `renewed` | `finish` con `expires_on` nueva | Cierra el ciclo (`expires_before`, `expires_after`), `renewed_at`, y **empuja `update`** si `alerts_enabled` y hay vínculo |
| `renewed` | `in_progress` | `start` | Ciclo nuevo, con antelación o cuando toque |
| cualquiera | cualquiera | archivar / desarchivar | No es un estado: es `archived_at`. Archivar no cambia `state` |

Ninguna otra transición. **No hay transición automática**: sin motor de avisos no hay barrido que
devuelva nada a ningún sitio; el documento renovado se queda `renewed` con su fecha nueva y su
etiqueta de caducidad cambia sola cuando el día se acerca. El caso de uso implementa las
transiciones con `UPDATE … WHERE state = <esperado>` para que dos pestañas no se pisen, y con un
test de tabla con todas las parejas, válidas e inválidas.

### 5.3 Documentos sin caducidad

Un documento puede no tener `expires_on` (un título que no caduca, o una fecha que nadie recuerda):
es un caso de primera clase, no un error ni un hueco. Entonces: **no se ofrece el interruptor de
alertas** y no se puede activar (`alerts_enabled` queda en falso por check), no se ofrece para
evento, la lista lo marca «sin caducidad» y se queda en `pending`. Es un registro, no una
renovación; no se le inventa una fecha para que el panel tenga algo que pintar. Quitar la caducidad
de un documento con alertas encendidas apaga el interruptor y desenlaza el evento (§2.3, §7.10).
Los archivos locales no dependen de la caducidad: un documento sin fecha puede tener fotos o
archivos en el móvil (§2.1).

### 5.4 Renovar y el historial

Renovar **no** borra nada: escribe una fila de `document_renewals` y mueve `expires_on`. La lista
enseña el historial («caducaba el 03/03/2026 · renovado el 18/02/2026 · caduca el 03/03/2036»). Si
la caducidad nueva es anterior o igual a la vigente, el caso de uso rechaza con
`expiry_not_advanced`: una renovación que no avanza es un error de tecleo, y con un evento vinculado
sería un recordatorio con la fecha equivocada. Con vínculo vivo, la renovación empuja `update`
(§7.3).

## 6. Caducidad visible (sin notificaciones)

### 6.1 El estado de caducidad se deriva al leer

`days_left = expires_on - hoy`, con «hoy» en `localization.timezone` (por defecto UTC). El estado es
una proyección, no una columna:

| Estado derivado | Condición | Etiqueta |
|---|---|---|
| `none` | `expires_on is null` | «Sin caducidad» |
| `expired` | `days_left < 0` | «Caducado hace {n} días» |
| `due_7` | `0 <= days_left <= 7` | «Caduca en {n} días» + banda «≤ 7 días» |
| `due_30` | `7 < days_left <= 30` | «Caduca en {n} días» + banda «≤ 30 días» |
| `due_60` | `30 < days_left <= 60` | «Caduca en {n} días» + banda «≤ 60 días» |
| `ok` | `days_left > 60` | «Al día» |

`days_left = 0` se pinta «Caduca hoy». **Los umbrales 60/30/7 son etiquetas visuales y orden de la
lista**: no disparan nada, no se registran y no se notifican. Es la respuesta a «no quiero un motor
de avisos dentro de documentos» sin perder la información que el usuario necesita para decidir.

### 6.2 Dónde se ve

- **Lista de documentos**: cada fila lleva su etiqueta y su `days_left`, su categoría y su sujeto si
  lo tiene; el orden por defecto es caducidad ascendente, con los caducados arriba y los sin
  caducidad al final. Se puede **filtrar por categoría y por grupo** y **ordenar por categoría**
  (primero el grupo por su orden, después la categoría por su `sort_order`, después la caducidad).
  La búsqueda (`q`) mira titular, sujeto y **el nombre traducido de la categoría**; el filtro de
  grupo admite un `group_key` o la lista de sus categorías.
- **Detalle**: enseña la categoría (con su grupo) y el sujeto, junto al titular.
- **Bloque «Por vencer»**: en el panel (`/panel/documents`, primeros 60 días) y en el detalle del
  documento (su ciclo y su fecha). En la app y en la PWA, una sección con el mismo criterio.
- **Widget de panel** `documents.metric`: documentos en ventana de 60 días, en trámite y caducados.
  **Widget de app** `documents.summary`: la próxima renovación y los días que quedan.
- **`days_left` viaja en la API** (§10.1), calculado en el borde con `localization.timezone`.

### 6.3 No hay job de caducidad

No hay barrido nocturno, ni tabla de avisos, ni rearme automático, ni tipo de notificación nuevo en
el Core. Este módulo **no necesita** un job para saber que un documento está por vencer: lo sabe
cualquier lectura del día. El único job del manifest (§12) es el de retención, no de avisos.

### 6.4 Cuando falta el módulo de eventos: silencio, no invitación

Regla de producto, tomada por el propietario y reversible (§3.3, §17):

1. **La acción no aparece y no se menciona.** Sin el módulo instalado y activo (o sin acceso), no
   hay botón «generar evento», ni **interruptor de alertas**, ni campo oculto, ni texto de ayuda, ni
   chip, ni una línea que diga «instala Eventos». La interfaz de documentos se comporta como si la
   capacidad no existiera; el interruptor de alertas tampoco se pinta ni se menciona.
2. **Ni siquiera el bloque «por vencer» nombra el módulo.** Los documentos con etiqueta de caducidad
   se listan igual; lo único que se dice es lo que el dato dice («caduca en 12 días», «caducado hace
   3 días»). Una línea que ofreciera instalar otro módulo sería una mención que el propietario ha
   descartado y una promesa de aviso que este módulo no puede cumplir.
3. **El módulo no promete avisos en ningún texto.** No hay «te avisaremos» en el formulario, ni en la
   ficha, ni en el widget: sin motor de avisos detrás, prometerlo sería el defecto que este sprint
   evita. La landing dice «registra y consulta»; los recordatorios, si existen, son de Eventos.

El silencio es deliberado y tiene su prueba: sin el puerto disponible, ninguna cadena de la interfaz
de documentos nombra `Eventos` ni `avisos` (§14.1).

## 7. El enganche con el módulo de eventos

### 7.1 El puerto (forma fijada, común a los dos sprints)

Vive en `packages/core/src/api/event-links.ts`, junto al puerto precedente
(`packages/core/src/api/admin-actions.ts`), y **lo implementa el módulo de eventos**; se enciende en
el sprint 27. Este módulo lo recibe inyectado y **nunca importa** `packages/events`: el precedente
fija la forma, un puerto con operaciones mínimas y dos implementaciones, la del módulo y un doble en
memoria para tests.

```ts
// packages/core/src/api/event-links.ts
export type EventReminderUnit = "hours" | "days";

export interface EventReminderSpec { value: number; unit: EventReminderUnit }

export interface EventLinkSource { moduleKey: string; recordId: string; field: string }

export interface EventLinkInput {
  moduleKey: string;
  recordId: string;
  title: string;
  startsAt: string;
  reminders: EventReminderSpec[];
}

export interface EventLinkView {
  eventId: string;
  startsAt: string;
  title: string;
  reminders: EventReminderSpec[];
}

export type EventLinkErrorCode = "unavailable" | "no_access" | "invalid_input" | "source_mismatch";

export class EventLinkError extends Error {
  readonly code: EventLinkErrorCode;
  constructor(code: EventLinkErrorCode) {
    super(code);
    this.name = "EventLinkError";
    this.code = code;
  }
}

export interface EventLinkPort {
  available(): Promise<boolean>;
  create(source: EventLinkSource, input: EventLinkInput): Promise<void>;
  update(source: EventLinkSource, input: EventLinkInput): Promise<void>;
  get(source: EventLinkSource): Promise<EventLinkView | null>;
  remove(source: EventLinkSource): Promise<void>;
}

export function resolveEventLinkPort(options: { caller: Caller; db: QueryClient }): Promise<EventLinkPort>;
```

`Caller` es el de `packages/core/src/api/types.ts` y `QueryClient` el de
`packages/core/src/api/rate-limit-storage.ts`, como en el resto de puertos del Core. Los
recordatorios usan `EventReminderSpec` y `EventReminderUnit` con nombre propio, nunca un literal
repetido. El puerto trabaja **con el `caller`** —que es su `created_by` y el destinatario del
recordatorio— aplicado en sus comprobaciones, y con **la conexión del caso de uso** (el pool de
servicio): no hay una sesión de Postgres por usuario.

**Atomicidad (K4).** El adaptador abre un `SAVEPOINT` dentro de la transacción del llamante. Si la
operación falla, vuelve a ese `SAVEPOINT` y lanza `EventLinkError`; no deja la transacción rota ni
aborta el trabajo del consumidor. Por eso el consumidor guarda el documento igual, anota
`last_error` y reconcilia al leer (§7.7).

Reglas del contrato, que **ambos** sprints cumplen (bloque idéntico al del 27):

- **`source` es la identidad del vínculo**: `{ moduleKey, recordId, field }`. `moduleKey` y
  `recordId` se repiten dentro de `EventLinkInput` porque la forma está fijada; si no coinciden con
  los de `source`, la operación rechaza con `EventLinkError("source_mismatch")`.
- **`create` es idempotente por `source`** y aplica `input.reminders` como **lista inicial** de
  recordatorios. Dos `create` con el mismo `source` dejan **un** evento.
- **`update` reescribe solo `startsAt`. Nada más.** Ignora `input.title` y `input.reminders` por
  completo (no los aplica ni los valida): el título se fija en el `create` y desde entonces es del
  evento, y los recordatorios también. Si el usuario renombra el evento en eventos y luego documentos
  cambia la fecha, el nombre que puso el usuario no se toca. La única cosa que la fuente posee de
  verdad es la fecha. `startsAt` admite el instante ISO o la **fecha sin hora** (`YYYY-MM-DD`), que el
  adaptador guarda como evento de todo el día (`all_day = true` + `starts_on`); documentos envía
  siempre la fecha sin hora de `expires_on`.
- **`create` fija `title`, `startsAt` y `reminders`; `get` devuelve la vista; `remove` borra.** Cada
  operación toca exactamente lo suyo, y ninguna reescribe un campo que no le pertenece.
- **`get` devuelve la proyección viva o `null` solo con el módulo disponible.** `null` significa
  «el evento ya no existe», nunca «no puedo mirar»: con la implementación nula, `get` **rechaza**
  con `EventLinkError("unavailable")`. El consumidor pregunta `available()` antes de interpretar un
  `null` y **nunca borra un vínculo por un `null`** (§7.7). No crea, no corrige y no avisa.
- **`remove` es idempotente**: borrar un vínculo que no existe es un éxito silencioso. Sin esa
  tolerancia, un reintento tras un timeout se convierte en un error que nadie puede resolver.
- **La autorización es por acceso al módulo, no por audiencia del evento.** Cualquier llamante con
  acceso al módulo de eventos puede `create`, `update`, `get` y `remove` la proyección de un
  vínculo, aunque no sea su creador ni participante: si no, otro familiar con acceso a documentos no
  podría borrar un documento compartido cuyo evento creó otra persona y el borrado se quedaría
  atrapado. La audiencia del evento manda en **quién recibe los recordatorios**, no en quién
  sincroniza el espejo.
- **Los códigos de error son exactamente cuatro**:
  - `unavailable`: la implementación nula; el módulo no está instalado, no está activo, o el
    llamante no tiene acceso al módulo.
  - `no_access`: **reservado en el tipo y no lo devuelve el puerto en v1.** El puerto autoriza por
    **acceso al módulo**, no por audiencia del evento: `create`, `update`, `get` y `remove` se
    permiten a cualquier llamante con acceso al módulo de eventos, porque el puerto sincroniza un
    espejo y el dueño del dato es quien manda. El código queda para una restricción futura; hoy no
    aparece en ninguna respuesta.
  - `invalid_input`: la entrada no cumple la forma (`title` vacío, `startsAt` que no es un instante
    ISO 8601 ni una fecha `YYYY-MM-DD` sin hora, o `reminders` con unidad o valor inválidos).
  - `source_mismatch`: `moduleKey`/`recordId` del `input` no coinciden con los de `source`.
  Un error que **no** sea `EventLinkError` es un fallo del proveedor y el consumidor lo trata como
  `unavailable`, sin romper el guardado (§7.7).
- **La implementación nula no hace no-op: rechaza todas las operaciones.** Con el módulo no
  registrado, `resolveEventLinkPort({ caller, db })` resuelve la nula, `available()` responde
  `false` y `create`, `update`, `get` y `remove` **lanzan `EventLinkError("unavailable")`**. No hay
  ningún camino que devuelva un éxito falso ni un `null` que se pueda confundir con «el evento ya no
  existe». Un no-op silencioso es un fallo que nadie ve: el consumidor debe enterarse.
- **`resolveEventLinkPort({ caller, db })` devuelve siempre un puerto, nunca `null`**, y su firma es
  la del bloque: recibe el llamante y su conexión, y devuelve `Promise<EventLinkPort>`. Ningún caso
  de uso pregunta «¿existe el módulo de eventos?»: resuelve el puerto, pregunta `available()` y trata
  el error.
- **Obligación del consumidor**: comprobar `available()` antes de ofrecer la acción y antes de
  interpretar un `null`; cuando llame igualmente (guardado, borrado, reconciliación), **capturar
  `EventLinkError`** y anotar su `code` en `last_error` sin romper la escritura del documento
  (§7.7). Un error que no sea `EventLinkError` se captura igual y se trata como `unavailable`
  (C3). Nadie propaga el error de un módulo ajeno al guardado del propio, y **nadie borra un
  vínculo por un error ni por un `null`**.
- **Sin `security definer`, sin SQL cruzado, sin FK**: el puerto es una llamada de aplicación.
- **Nada de datos personales en el puerto**: viaja un título, una fecha y recordatorios; nunca el
  número ni el emisor.

### 7.2 Sin `requires`, y por qué

`requires` haría que documentos **no se pudiera instalar** sin eventos, y que desinstalar eventos se
**negara** mientras documentos estuviera instalado
([`module-system.md` §2](../../ai/module-system.md)). Las dos cosas son falsas para este producto:
un documento se consulta aunque nadie tenga calendario, y la familia que no quiera el módulo de
eventos debe poder prescindir de él. La dependencia aquí es **opcional y se degrada**: el puerto
nulo es el estado normal, no el excepcional, y el módulo entero funciona sin él —mostrando, sin
avisar—.

### 7.3 Un solo escritor de la fecha

**Documentos manda, y manda solo la fecha.** El evento guarda una proyección de la caducidad —el
`startsAt` de la caducidad, nada más— y la referencia de origen; no es una segunda fuente de verdad,
y el título y los recordatorios son del evento desde que nace (§7.4). Como una caducidad es una fecha
sin hora, documentos empuja un evento **de todo el día**: `startsAt` es `expires_on` en ISO sin hora
(`YYYY-MM-DD`) y el adaptador lo guarda como `all_day = true` + `starts_on` con su ancla derivada;
documentos no escribe la hora ni las 09:00.

- Alta de documento con evento pedido: `create(source, input)`.
- Cambio de caducidad (edición, renovación, adelanto): `update(source, input)` con el nuevo
  `startsAt` (la nueva fecha `YYYY-MM-DD`). **Solo ese campo**: `update` no toca el título ni los
  recordatorios (§7.1) y el adaptador mueve `starts_on` y recalcula el ancla derivada.
- Borrado del documento: `remove(source)` **antes** de borrar la fila.
- Renombrar el documento o cambiar su titular **no escribe en el evento**: el título se fijó al
  crearlo y desde entonces es suyo; el dueño lo cambia en la interfaz de eventos (§7.4).
- El módulo de eventos **no reinterpreta** ni recalcula la fecha: pinta lo que la proyección dice y
  la identifica como «proyección de Documentos» (§7.4).
- **Ninguna escritura del evento cambia `documents.expires_on`.** La fecha proyectada es de solo
  lectura en la interfaz de eventos; el puerto no tiene dirección de vuelta para la fecha.

### 7.4 Propiedad y participantes del evento

Decisión del propietario (§3.5), que se cumple en el lado de eventos **sin cambiar el puerto**:

- El evento **pertenece a quien lo genera**: el módulo de eventos atribuye `created_by` al llamante
  de `create`, que llega en el `caller` de `resolveEventLinkPort({ caller, db })` (§7.1). Por eso
  `EventLinkInput` no lleva un campo de propietario: la sesión ya dice quién es. Un documento
  `household` enlazado por una persona pertenece a esa persona, no a toda la casa.
- **El creador puede añadir participantes** y son ellos quienes reciben o silencian los
  recordatorios, con el interruptor por dispositivo del Core. El evento nace **sin participantes**:
  añadir a alguien es un acto explícito de su dueño, no una herencia del titular del documento.
- El titular del documento **no** se convierte en participante del evento por el hecho de estar
  vinculado: son dos cosas distintas y confundirlas daría avisos a quien no los pidió.
- **La propiedad no condiciona el puerto** (§7.1): el espejo lo sincroniza cualquiera con acceso al
  módulo, y el dueño del evento decide su audiencia y sus recordatorios. Lo que el dueño posee no es
  el derecho a bloquear un borrado, es el nombre y los avisos del evento.
- Si el creador borra su cuenta (D16), el evento sigue siendo del módulo de eventos y su diseño
  decide qué pasa; documentos no guarda el propietario del evento, solo el vínculo.
- **El selector de participantes necesita una ruta que este módulo no expone** (C7). El módulo de
  eventos publica `GET /api/v1/events/participant-candidates`: las personas con acceso **a ese**
  módulo, leídas en TypeScript desde las concesiones (`user_modules` y concesiones por categoría,
  más el módulo público), con `{ candidates: [{ user_id, name }] }` y paginación por cursor. No es
  una ruta de documentos y no se sirve desde aquí; sin ella, el 27 no puede ofrecer el selector y
  la obligación queda declarada en este contrato.

**Obligación del lado de eventos (sprint 27, no una duda):** en un evento con proyección, la
**fecha es de solo lectura** en su interfaz, con una nota «gestionado por Documentos» junto al
campo, y **el título y los recordatorios se editan allí**. Sin eso, el usuario cambiaría una fecha
que documentos volvería a pisar en el siguiente guardado, y creería que el cambio vale.

**El título es del evento desde que nace.** `create` lo fija; a partir de ahí el dueño lo renombra
en eventos sin asterisco ni nota, y ninguna escritura posterior de documentos lo reescribe: cambiar
la fecha no revierte el nombre. Lo único que la fuente posee de verdad es la fecha.

**El título no lleva el nombre del titular** (C5): el push del evento viaja con el título y no debe
revelar datos de una persona en la pantalla de bloqueo. La plantilla es `Renew: {document}` (§13.1),
donde `{document}` es **la etiqueta traducida de la categoría** (p. ej. «Seguro de vehículo») y nada
más; el titular y el sujeto (que puede llevar un nombre, «Coche de Ana») viven en el documento y en
el detalle, no en el aviso.

### 7.5 Disponibilidad: cuándo se ofrece y cuándo no

La opción «generar un evento» y el **interruptor de alertas** se ofrecen **solo si las cuatro
condiciones se cumplen**:

1. El módulo de eventos está **instalado**.
2. Está **activo**.
3. El usuario **tiene acceso** a él (concesión, o público y activo).
4. El documento tiene `expires_on` y no está archivado.

`available()` responde las tres primeras para el llamante de la sesión; la cuarta la comprueba el
caso de uso de documentos. El interruptor de alertas solo se ve y se puede activar cuando las
cuatro se cumplen (§2.3, §7.10). Si algo falla:

- **No se enseña la opción y no se menciona la capacidad**: ni botón, ni campo, ni ayuda, ni chip.
  La interfaz de documentos no insinúa un módulo que el usuario no tiene (decisión §3.3).
- La API responde `event_link: null` y `alerts_enabled` se conserva como valor persistido sin
  ofrecer el interruptor; el DTO de los clientes no pinta nada de eventos.
- Si el usuario ya tenía un vínculo y el módulo deja de estar disponible, el detalle lo dice:
  **«enlace sin sincronizar»** (B3), una cadena que describe el estado y **no nombra el módulo**. El
  vínculo se conserva y se ofrece reintentar; **nunca se borra** por esto (§7.7). Ese aviso es de
  estado de datos, no una invitación a generar un evento.
- La lectura del **detalle** reconcilia en perezoso lo que haga falta y solo **si `available()` es
  verdadero**; la **lista** solo lo hace con las filas cuya caducidad cambió, con un tope por
  página. No hay ningún proceso en segundo plano que lo haga por ti (§7.7).
- La sonda y la escritura pueden caer en lados distintos de una desactivación: la llamada rechaza
  con `EventLinkError("unavailable")` (hoy el único que el puerto devuelve; `no_access` está
  reservado, §7.1) y el consumidor lo trata igual
  que una sonda en falso —no rompe el guardado—, porque el adaptador deja la transacción intacta
  con un `SAVEPOINT` (§7.1).

### 7.6 Un solo notificador

Este módulo **no emite notificaciones**: no declara `events` en el manifest, no devuelve `notices`
desde sus jobs, no escribe en canales y no tiene un tipo de notificación en el catálogo del Core. El
único que avisa es el evento vinculado, con **sus** recordatorios y **su** interruptor por
dispositivo.

Consecuencias que se aceptan y se prueban:

- Un documento sin vínculo **no avisa** por ninguna vía. No hay aviso de reserva (§3.4).
- Un documento con vínculo **no duplica** el aviso: el evento es el único emisor, así que el doble
  aviso es imposible por construcción, no por una regla de supresión.
- Si el evento tiene otros recordatorios (horas, o ninguno), esos mandan: enlazar es aceptar que
  avise el evento con lo que tenga.
- Un documento `private` puede vincularse a un evento igual que uno `household`: la visibilidad del
  documento no restringe la del evento, que tiene su propia audiencia (participantes).

### 7.7 Sincronización: empuje al guardar y reconciliación perezosa al leer

No hay máquina de intenciones, ni barrido SQL, ni drenaje por estados: **un solo escritor y dos
momentos**.

1. **Empuje en la ruta de guardado, con `SAVEPOINT`.** Toda escritura que cambie la caducidad con
   las alertas ya encendidas —edición, renovación— llama a `create` o `update` **antes de responder**
   (la activación explícita del interruptor sigue §7.10 y no guarda en falso si el puente falla). El
   adaptador abre un `SAVEPOINT` en la transacción del llamante: si falla, vuelve a él y lanza
   `EventLinkError`, así que la transacción del documento sigue viva (§7.1). El caso de uso captura
   el error —`EventLinkError` o cualquier otro, que se trata como `unavailable` (C3)—, anota el
   código en `last_error` y **guarda el documento igual**: el dato no depende del calendario. La
   respuesta marca el vínculo «sin sincronizar» y el fallo no se traga en silencio.
2. **Reconciliación perezosa en la lectura, solo con el módulo disponible.** Al abrir el detalle, y
   al listar solo las filas cuya caducidad cambió (`synced_expires_on is distinct from expires_on`,
   o `synced_expires_on` es null), se hace una pasada **acotada por página** (`RECONCILE_PER_PAGE`,
   10 vínculos) y solo **si `available()` es verdadero** (B4, C6). Con el módulo apagado,
   desinstalado o sin acceso se conserva el vínculo y se pinta «sin sincronizar»; no se toca nada.
   Para cada vínculo, en este orden:
   - `get(source)`: si el adaptador rechaza, se trata como no disponible y el vínculo se conserva.
   - `get` devuelve **`null`** y el vínculo **no está descartado** (`dismissed_at is null`) → el
     módulo está disponible y el evento ya no existe (se borró en eventos). **No se borra el
     vínculo**: se intenta `create` **una vez** (idempotente) y, acto seguido, se pregunta `get`
     otra vez. Si `get` ya devuelve la proyección, se sella `synced_expires_on`. Si `get` **sigue
     siendo `null`**, el usuario **descartó** el evento: el 27 recuerda ese descarte por `source`, y
     un `create` posterior es un éxito idempotente que no crea nada. Entonces se marca
     `dismissed_at = now()` y se deja de reintentar.
   - `get` devuelve **`null`** y el vínculo ya está descartado (`dismissed_at` no nulo) → no se
     llama a `create`: el detalle lo enseña como **«evento descartado»** y ofrece **«volver a
     generar»**, que es el único camino que lo recrea (abajo).
   - `get` devuelve una proyección → se compara su `startsAt` con el nuestro: en un evento de todo
     el día el adaptador devuelve `startsAt` como la fecha calendario `YYYY-MM-DD` de `starts_on`, así
     que se compara directamente con `expires_on`; si difiere, se llama a `update` (que mueve
     `starts_on` y recalcula el ancla derivada); después se sella `synced_expires_on` con la
     caducidad vigente.
   - **«Volver a generar»** es una acción explícita del usuario sobre un vínculo descartado: borra
     `dismissed_at`, llama a `remove(source)` para que el 27 olvide el descarte de ese origen y
     luego a `create(source, input)` con la fecha y los recordatorios vigentes (§7.9); si responde,
     sella `synced_expires_on`. Las lecturas nunca hacen esto solas.
   Un fallo deja `last_error` y no rompe la lectura: el documento se pinta con «sin sincronizar» y
   un botón que repite esa misma reconciliación, sin ruta nueva.
3. **Desenlazar y borrar documento.** `DELETE /documents/{id}/event` (C3) llama a `remove(source)` y,
   solo si responde, borra la fila del vínculo; si falla, conserva el vínculo y responde
   `409 event_link_sync_failed`. Borrar el **documento** con vínculo y puente disponible llama a
   `remove` y borra el vínculo. Con el puente **caído**, el borrado procede: el caso de uso copia el
   id en `record_id`, marca `removal_requested_at = now()` y borra el documento; la FK deja
   `document_id` a null y la fila **sobrevive como baja pendiente**. El drenaje de bajas corre en la
   misma pasada de lectura, solo con `available()` verdadero: por cada fila con
   `removal_requested_at`, llama `remove(source)` **una vez** (idempotente) y borra la fila cuando
   responde. Así la limpieza la hace el dueño del dato y el 27 no necesita detectar orígenes muertos.

**Consecuencias, aceptadas y probadas:**

- **Documentos no gana ningún job por el vínculo.** El manifest declara un solo job, el de retención
  (§12); no hay `bridge_sweep`.
- Si el módulo de eventos está caído y nadie abre documentos, la fecha del evento se queda atrás
  hasta la siguiente lectura; el dato de documentos nunca se pierde y la deriva **se ve** en cuanto
  alguien mira.
- Un empuje de más es inofensivo: `update` es idempotente y solo reescribe la fecha, así que
  reconciliar dos veces no duplica nada, no pisa los recordatorios y no pisa el título que el dueño
  haya puesto.
- `updated_at` **no** es la señal: cambia con cualquier edición (visibilidad, nota, archivado). La
  señal es la caducidad, y por eso vive en `synced_expires_on` (C6).
- **Desactivar, desinstalar y reinstalar** (B4, K6): desactivar conserva eventos y vínculos; la
  lectura deja de reconciliar y el vínculo queda «sin sincronizar». Desinstalar eventos conserva
  documentos y vínculos, pero no se puede reconciliar. Al reinstalar, la primera lectura con
  `available()` verdadero encuentra `get` con `null`, intenta `create` una vez y comprueba con
  `get`: si el módulo no recuerda descarte (esquema nuevo) lo recrea; si el 27 conserva el descarte
  de ese origen, el vínculo queda «evento descartado» y se ofrece «volver a generar».
- **El usuario borra el evento en eventos**: el 27 lo recuerda por `source`. Al abrir el documento,
  la lectura ve `get` `null`, intenta `create` una vez, vuelve a preguntar `get` y, al seguir
  `null`, marca el vínculo `dismissed_at` y para. Las siguientes lecturas no llaman a `create`; el
  detalle dice «evento descartado» con «volver a generar», que es lo único que lo recrea.
- **Borrar un documento con el puente no disponible** no bloquea el borrado y **no deja una
  proyección huérfana**: la baja queda apuntada en el propio vínculo (`removal_requested_at`) y se
  drena en la primera lectura con `available()` verdadero, con un solo `remove` idempotente. El
  documento desaparece de la lista, la fila del vínculo deja de ser visible (su `document_id` es
  null) y la proyección se borra cuando el puente vuelve.

### 7.8 Desinstalar y desactivar

| Hecho | Qué pasa en documentos | Qué se prueba |
|---|---|---|
| **Desactivar** eventos (K6) | La opción deja de ofrecerse y de mencionarse; documentos, vínculos y **eventos** se conservan; el detalle pinta el vínculo «sin sincronizar». **Ningún aviso se pierde: no había aviso propio que perder** | Desactivar: mismos documentos, sin botón y sin una sola mención al módulo; al reactivar, la primera lectura reconcilia y vuelve a sellar |
| **Desinstalar** eventos | **Ningún documento se pierde**: el borrado de su esquema no toca el nuestro. Los vínculos quedan ilegibles y el detalle los señala; los recordatorios cesan. Reinstalar y abrir: la lectura re-crea la proyección (B4) | Desinstalar, listar y abrir: mismos documentos, mismos titulares, ninguna mención al módulo; reinstalar y abrir: el vínculo vuelve a estar sincronizado |
| **Borrar un documento** con el puente caído (§7.7) | El documento se borra y el vínculo queda en **baja pendiente** (`removal_requested_at`, `document_id` null); al volver el puente, la primera lectura drena y llama `remove` una vez | Borrar con el puente caído: el documento desaparece y el vínculo no; volver a habilitar: un `remove` y la fila desaparece; abrir otra vez: ningún `remove` |
| **Desinstalar** documentos (K5) | **No llama a nadie**: no hay pasada TypeScript ni hook tras el commit. Su `down` borra las seis tablas; las proyecciones quedan en el esquema de eventos y **sus lecturas TypeScript las ocultan** porque el módulo de origen ya no está activo. El widget SQL puede enseñar una residual: es un límite declarado del 27. Los archivos locales del móvil no se tocan desde el servidor y quedan huérfanos hasta que el usuario los borra o desinstala la app (§2.1.2) | En el 27: desinstalar documentos y comprobar que ninguna lectura ni listado muestra ya esos eventos; el widget SQL residual, aceptado. En Android: desinstalar el módulo no borra `filesDir` y la limpieza local de huérfanos lo resuelve |

#### 7.8.1 Quién limpia las proyecciones (K5, K7)

**Nadie borra.** El desinstalador del Core es un `withTx` sin callback posterior ni campo de
manifest (`packages/core/src/modules/service.ts`), así que no existe un punto donde documentos pueda
llamar a `remove`. La limpieza de proyecciones huérfanas **no es un borrado: es una ocultación en
lectura**. El módulo de eventos no encuentra `moduleKey` instalado y deja de pintar esas
proyecciones en sus lecturas TypeScript; su widget SQL es la única superficie que puede enseñar una
residual y está declarado como límite suyo. Desinstalar documentos, por tanto, no pierde datos de
documentos, no rompe eventos y no deja basura visible.

### 7.9 Cómo se rellena el input

| Campo | Valor en este módulo |
|---|---|
| `moduleKey` | `documents`, la `key` del módulo |
| `recordId` | `documents.id` |
| `title` | `Renew: {document}`, compuesto en el idioma de quien crea el vínculo (§13.1). **Solo en `create`**: `update` no lo envía ni lo pisa; y **nunca lleva el nombre del titular** (C5) |
| `startsAt` | **`expires_on` como fecha ISO sin hora** (`YYYY-MM-DD`), sin hora ni zona. El adaptador de eventos reconoce una fecha sin hora y guarda el evento como **de todo el día**: `all_day = true`, `starts_on = expires_on`, `tz = localization.timezone` en ese momento y `starts_at` = ancla derivada a las 09:00 de esa `tz` |
| `reminders` | Solo los offsets cuyo `remind_at` **queda en el futuro** (B1), en orden 60, 30, 7. `remind_at` se calcula contra el ancla derivada del evento de todo el día (09:00 de `localization.timezone`) |
| `source.field` | `expires_on` |

**La zona no es una constante** (K1): es `localization.timezone`, el mismo ajuste con el que el
módulo de eventos guarda la zona de sus eventos (`packages/core/src/settings/catalog.ts`, por defecto
UTC). El día de hoy de `days_left` (§6.1) sale de ahí; para el evento proyectado, el adaptador guarda
esa `tz` y deriva su `starts_at` a las 09:00 de ese día. **Documentos no envía las 09:00 ni una hora
de inicio**: una caducidad es un día completo y viaja como fecha sin hora; las 09:00 son el ancla
interna del evento de todo el día para ordenar y para que un recordatorio de «7 días antes» no caiga
la noche anterior en una casa con miembros en husos distintos. Un cambio de `localization.timezone`
mueve `days_left` y la zona del evento nuevo; los eventos ya creados conservan su `tz`.

**Los recordatorios son solo los que quedan por delante** (B1). Cada `remind_at` se calcula antes de
llamar contra el ancla derivada de las 09:00 de `localization.timezone` del día `expires_on`, y un
offset cuyo `remind_at` ya pasó **no se envía**: el módulo de eventos rechaza en `create` un
recordatorio vencido, y un documento que caduca en 40 días —justo el caso que este módulo ofrece
enlazar— rompería el alta. Se envían los que quedan (`60` y `30` en ese ejemplo), en orden
descendente; si no queda ninguno (un documento que caduca mañana), el evento se crea con
`reminders: []` y **no falla**. El dueño añade los que quiera en eventos.

**El título se compone una sola vez y sin datos personales** (C5): `Renew: {document}`, con **la
etiqueta de la categoría** del documento. El titular no viaja porque el push enseñaría su nombre en
la pantalla de bloqueo; el sujeto tampoco, por la misma razón (§7.4). Los
recordatorios se mandan **solo en el `create`**: son una propuesta inicial que el dueño cambia en
eventos, y `update` no los vuelve a tocar nunca (§7.1).

### 7.10 El interruptor de alertas y el puente

El interruptor de alertas es la cara visible de §2.3 y no añade mecanismo: usa el mismo puerto, la
misma tabla `document_event_links` y la misma reconciliación de §7.7.

| Acción sobre el documento | Campo / ruta | Qué hace con el puente |
|---|---|---|
| Alta o edición con `alerts_enabled: true` | `POST /documents`, `PATCH /documents/{id}` (y sus tools MCP) | Exige `expires_on` (si no, `422 alerts_require_expiry`) y `available()` (si no, `503 event_link_unavailable`). Llama a `create(source, input)` —o `update` si ya hay vínculo vivo— **antes de responder** y solo guarda `alerts_enabled = true` si el puerto responde. Si falla, la escritura se rechaza con `409 event_link_sync_failed` (o el error tipado que corresponda) y el interruptor no cambia. Sobre un vínculo descartado equivale a «volver a generar» (§7.7). |
| Edición con `alerts_enabled: false` | `PATCH /documents/{id}` o `DELETE /documents/{id}/event` | Llama a `remove(source)`. Si responde, borra la fila del vínculo y persiste `alerts_enabled = false`; si falla, conserva el vínculo y el interruptor y responde `409 event_link_sync_failed` (§7.5, §7.7). |
| Cambiar `expires_on` con `alerts_enabled: true` | `PATCH`, renovación | Mismo empuje de §7.7: `update` antes de responder con `SAVEPOINT`; si falla, el documento se guarda, el interruptor sigue encendido y el detalle lo pinta «sin sincronizar» con `last_error`. |
| Quitar `expires_on` | `PATCH` | Apaga el interruptor y desenlaza: `remove(source)` y `alerts_enabled = false`; si el puente está caído, deja la baja pendiente (`removal_requested_at`) como en el borrado (§7.7). |
| `POST /documents/{id}/event` | Ruta explícita | Equivale a encender: crea el vínculo (idempotente por `source`), sella `alerts_enabled = true` y, sobre un vínculo descartado, limpia `dismissed_at`, llama `remove(source)` y recrea con `create` (§7.7). |
| `DELETE /documents/{id}/event` | Ruta explícita | Equivale a apagar: `remove(source)` y, si responde, borra el vínculo y pone `alerts_enabled = false`; si falla, `409 event_link_sync_failed`. |

- **Sin interruptor visible no hay activación.** Si `available()` es falso, la interfaz no pinta el
  interruptor ni lo nombra (§6.4), y la API rechaza un intento explícito de encenderlo con
  `503 event_link_unavailable`. Un `alerts_enabled` ya persistido no se borra al desaparecer el
  módulo: el vínculo queda «sin sincronizar» y se reconcilia al volver (§7.7, §7.8).
- **El interruptor no es un motor de avisos.** No hay job, tabla ni notificación nueva: encender
  crea un evento normal en Eventos con sus recordatorios 60/30/7 futuros (§7.9); apagar lo borra.
  Documentos sigue sin declarar `events` ni `channels` (§7.6).
- **El `alerts_enabled` también viaja por MCP** en `documents_create`/`documents_update` con las
  mismas reglas y errores; los MCP no tocan archivos (§10.2).

## 8. Datos personales, retención y borrado

El número de un documento identifica a una persona y abre puertas. Se trata como el dato más
sensible del módulo, junto con el nombre del titular.

### 8.1 Enmascarado por construcción

1. **Listados:** devuelven `number_last4` (`•••• 1234` en la interfaz) y nunca el número. La
   proyección del listado no selecciona `document_numbers`.
2. **Detalle:** tampoco. El número solo sale por `GET /documents/{id}/number` (§10), que es la única
   consulta que toca `document_numbers`.
3. **Revelado explícito:** la respuesta lleva `Cache-Control: no-store`, no se escribe en el log de
   la petición y se limita a 60 por hora y usuario.
4. **Logs:** el caso de uso nunca registra el cuerpo de la petición ni el número; los errores usan
   `code` + mensaje inglés (ADR 0007) y `last_error` de un vínculo guarda códigos, no mensajes.
   Un test busca el número de un fixture en la salida del logger y falla si aparece.
5. **Notificaciones:** el módulo no manda ninguna (§7.6). El **título del evento** viaja con la
   etiqueta de la categoría, nunca con el número, el emisor, el titular ni el sujeto; los
   recordatorios son del evento, con su texto y su audiencia.
6. **Sin exportación de metadatos en v1.** No hay CSV ni compartición de documentos. La única
   exportación es la **local de archivos** de §2.1.4, cifrada con frase de paso y sin metadatos del
   documento ni número; cuando exista exportación de metadatos, saldrá enmascarada por la misma
   proyección.
7. **Textos de ayuda:** el campo `subject` y el formulario avisan de no escribir ahí una matrícula ni
   un número de póliza; para eso está el número, que sí está protegido.
8. **Archivos locales:** no salen del móvil, se cifran con AES-256-GCM y clave de Keystore ligada a
   la autenticación; cada apertura y alta pide `BiometricPrompt`; el servidor no recibe bytes ni
   metadatos (§2.1).

### 8.2 Retención

| Dato | Se conserva | Quién lo purga |
|---|---|---|
| Documento y metadatos | Mientras exista; archivar no borra | El usuario (borrado) |
| Número completo de un documento **archivado** | **30 días** desde `archived_at`, y entonces se borra la fila de `document_numbers`; `number_last4` se queda | `retention`, job diario |
| Número completo de un documento vivo | Mientras el documento no se archive | — |
| `document_renewals` | Mientras el documento exista | Cascada del borrado |
| Vínculo con eventos | Mientras el documento exista; si se borra con el puente caído, la fila sobrevive como baja pendiente | Se borra al desenlazar, al borrar el documento con el puente disponible, o al drenar la baja pendiente cuando el puente vuelve |
| Archivos locales (fotos y PDF) | **Solo en el móvil** del usuario, cifrados en `filesDir`, hasta que los borre | El usuario al borrar el adjunto o el documento; la limpieza de huérfanos al sincronizar; desinstalar la app |
| Índice local de adjuntos | En el móvil, cifrado con el mismo esquema | Mismo borrado que el archivo |
| Archivo de exportación cifrado | Donde el usuario lo guarde con el selector del sistema | El usuario; el servidor no lo conoce ni lo gestiona |
| Metadatos de archivos en el servidor | **No existen** | — |
| Copias de seguridad | Según [`docs/infrastructure.md`](../../infrastructure.md); no se toca aquí. Las copias del servidor no contienen archivos ni metadatos de archivos | El ciclo de copias |

Los 30 días son una **constante**, no un ajuste: un job corre sin sesión y no puede leer
`public.settings` (misma razón que la extracción cruda del 26). Cambiarlos es una migración con su
constante y su test. No hay retención de avisos porque no hay avisos que retener: el historial de
recordatorios que el usuario ve es del evento y lo guarda el módulo de eventos.

### 8.3 Borrado

- **Archivar** (`POST /documents/{id}/archive`): sale de la lista por defecto, no se ofrece para
  evento y su número completo caduca a los 30 días. Es la salida normal para un documento que ya no
  se usa.
- **Borrar** (`DELETE /documents/{id}`): borrado real, con cascada de números y ciclos. Si hay
  vínculo y el puente está disponible, el caso de uso llama `remove(source)` y borra también la fila
  del vínculo; si el puerto falla, **no se borra** y responde `event_link_sync_failed` para que se
  reintente o se quite el vínculo primero. Si el puente **no está disponible**, el borrado procede:
  el vínculo sobrevive con `removal_requested_at` (baja pendiente) y se drena cuando el puente
  vuelve (§7.7). El documento desaparece y el evento se borra después; no queda nada huérfano.
- **Borrar un titular** con documentos: rechazado con `holder_has_documents`. Se archiva el titular,
  no se borra la familia.
- **Borrar un usuario del Core** (D16): `holders.user_id`, `created_by`, `updated_by` y `actor_id`
  pasan a `null`; los documentos sobreviven sin dueño de cuenta. Un evento vinculado no cambia de
  dueño por esto: es del módulo de eventos y su diseño lo decide.
- **Borrar un documento o un adjunto** en Android borra también los archivos locales de ese teléfono
  (§2.1.2). Si el documento se borra en otra superficie, el siguiente pase de sincronización local
  limpia los adjuntos huérfanos; si el documento pertenece a otro usuario (`private`), se limpia al
  recibir 404 en su lectura. Archivar no borra los archivos locales: los conserva hasta que el
  usuario los borre o borre el documento.
- **Migración de teléfono**: los archivos locales no viajan con la sesión; el usuario debe
  exportarlos cifrados antes de migrar si quiere conservarlos (§2.1.4). Un archivo de exportación
  huérfano en el almacenamiento del usuario es responsabilidad suya.

### 8.4 Traza y auditoría

- `created_by` / `updated_by` en el documento; `actor_id` en cada ciclo; `created_by` en el vínculo.
  Es la traza del módulo, como `movement_decisions` en el 26: **no** se escribe en
  `public.admin_actions`, porque editar el DNI de tu hijo no es una acción de administración.
- Un cambio de estado, una renovación, un archivado y un enlace o desenlace de evento dejan rastro
  con actor y fecha.

### 8.5 Modelo de amenazas (resumen)

| Amenaza | Control |
|---|---|
| Un miembro lee un documento `private` de otro | RLS por vista de titular + caso de uso; suite de aislamiento |
| Un id adivinado abre otro documento | UUID + comprobación de visibilidad en el servicio; 404 uniforme, nunca 403 que confirme existencia |
| El número se filtra en un listado, un log o el evento | Tabla aparte, proyección sin número, test del logger y título del evento acotado |
| Un cliente MCP lee números | El MCP no tiene ruta al revelado (§10.2) |
| Una URL revelada queda en caché o en el historial | `no-store`, revelado bajo demanda con un botón (no se pide al abrir la ficha), rate limit |
| La familia cree que hay avisos y no los hay | Ningún texto promete avisos y ninguna cadena nombra el módulo ausente (§6.4); la landing afirma «registra y consulta» |
| Dos fechas distintas del mismo documento | Un vínculo vivo por documento y documentos como único escritor (§4.3, §7.3) |
| Copia de seguridad con números | Cifrado en reposo del proveedor y retención de copias ([`docs/infrastructure.md`](../../infrastructure.md)); el número de un archivado se purga también en la copia cuando la política de copias lo permita — límite declarado, no resuelto en v1 |
| Un archivo del documento se sube al servidor o se filtra en una copia | No existe ruta, tabla ni campo de archivos; el archivo nunca sale del móvil cifrado (§2.1.3) |
| Otro miembro lee un archivo local desde el servidor | No está en el servidor; solo existe en `filesDir` del móvil y exige desbloqueo del dispositivo |
| Acceso a un archivo sin desbloquear el móvil | Clave AES-256-GCM en Android Keystore con `setUserAuthenticationRequired` y timeout 0; `BiometricPrompt` en cada alta y cada apertura; sin bloqueo configurado no se guardan archivos |
| Texto en claro de un PDF en disco al verlo | `ContentProvider` propio sirve el flujo descifrado; no se escribe archivo temporal en claro; la foto se descifra en memoria |
| El archivo de exportación se filtra | Contenedor cifrado con clave derivada de una frase de paso elegida por el usuario (mínimo 12, con confirmación); nunca pasa por el servidor |
| Adjuntos huérfanos en el móvil | Limpieza local por `documentId` al sincronizar; desinstalar la app borra `filesDir`; el servidor nunca supo que existían |

## 9. Desinstalación limpia

1. **`down` en orden inverso** (`1.2.0 → 1.1.0 → 1.0.0`): borra el vínculo, los ciclos, los números,
   los documentos, los titulares y las vistas; el instalador limpia ajustes, traducciones y registro.
2. **Nada de `public`:** el módulo no escribe en el Core, así que desinstalar no deja restos fuera
   de su esquema salvo los que el instalador ya limpia. Tampoco deja outbox: no encola nada.
3. **Proyecciones: no se llaman a nadie** (K5, K7). El desinstalador del Core no tiene hook tras el
   commit, así que documentos no puede borrar sus proyecciones. Quedan en el esquema de eventos y
   **sus lecturas TypeScript las ocultan** porque el módulo de origen ya no está instalado; el
   widget SQL puede enseñar una residual y es un límite declarado del 27. Desinstalar documentos no
   borra un solo evento por sí mismo.
4. **Reinstalar:** el esquema se crea de cero y los datos no vuelven (el `down` los borró). El
   instalador es idempotente en ajustes y traducciones.
5. **Desactivar no desinstala** (K6): el esquema y los datos se conservan; el módulo no se sirve y
   sus jobs no corren. Los eventos que apuntaban a documentos siguen existiendo en el esquema de
   eventos: son suyos, y el 27 los conserva igual.
6. **Archivos locales:** el servidor no tiene nada que borrar al desinstalar ni al desactivar: los
   archivos del móvil quedan en `filesDir` hasta que el usuario los borra, los limpia la pasada de
   huérfanos o desinstala la app con el aviso correspondiente (§2.1.2, §2.1.4).

## 10. API v1 y MCP

### 10.1 API

Ruta canónica **`/api/v1/documents`**, `moduleKey: "documents"`. Es una ruta técnica, como
`/panel/documents`: no espera al branding, y una marca pública distinta se serviría con un alias
`deprecated` si algún día se pide (C4). **Dos scopes**: `documents:read` y
`documents:read_write`. Envelope de error del ADR 0007; ids en la URL; paginación por cursor en los listados;
escrituras idempotentes con `withIdempotency` (migración 0047).

| Método | Ruta | Scope | Qué hace |
|---|---|---|---|
| GET | `/documents` | `documents:read` | Listado filtrable por `holder_id`, `category_key`, `group_key`, `state`, banda de caducidad y `q` (titular, sujeto, nombre de la categoría); ordenable por caducidad o categoría; incluye `category_key`, `category_label`, `group_key`, `days_left`, `expiry_status`, `alerts_enabled` y `number_last4`. **Sin archivos ni metadatos de archivos** |
| POST | `/documents` | `documents:read_write` | Alta con `holder_id`, `category_key` (obligatoria), `subject?`, fechas, `number?` y `alerts_enabled?` (por defecto `false`; si es `true`, exige `expires_on` y `available()`, §7.10); devuelve el documento y `event_link: "linked" \| "offered" \| null`. **No acepta `multipart` ni bytes de archivo** |
| GET | `/documents/{id}` | `documents:read` | Detalle sin número; estado del vínculo cuando existe y `alerts_enabled` |
| PATCH | `/documents/{id}` | `documents:read_write` | Edición (incluida `category_key`, que se valida contra el catálogo, y `alerts_enabled`; si cambia `expires_on`, `update` al evento; con `alerts_enabled: true/false` sigue §7.10; quitar `expires_on` apaga las alertas). **No acepta archivos** |
| DELETE | `/documents/{id}` | `documents:read_write` | Borrado; `remove` al evento antes (§8.3) |
| GET | `/documents/{id}/number` | `documents:read` | **Único camino al número completo**; `no-store`; 60/hora |
| POST | `/documents/{id}/renewal` | `documents:read_write` | `{ action: "start"\|"finish"\|"cancel", expires_on? }` |
| POST | `/documents/{id}/archive` | `documents:read_write` | Archiva (`{ archived: true\|false }`) |
| POST | `/documents/{id}/event` | `documents:read_write` | Enciende las alertas: exige `expires_on` y `available()`; crea el vínculo (idempotente por `source`) y sella `alerts_enabled = true`. Sobre un vínculo **descartado** es la acción «volver a generar»: limpia `dismissed_at`, llama a `remove(source)` y recrea con `create` (§7.7, §7.10) |
| DELETE | `/documents/{id}/event` | `documents:read_write` | **Apaga las alertas y desenlaza** (C3): llama a `remove(source)` y, si responde, borra el vínculo y pone `alerts_enabled = false`; si falla, el vínculo y el interruptor se conservan y responde `409 event_link_sync_failed` |
| GET | `/categories` | `documents:read` | Catálogo cerrado con `key`, `group_key`, `sort_order` y `label` traducida al idioma de la petición |
| GET | `/holders` | `documents:read` | Titulares con recuento de documentos |
| POST | `/holders` | `documents:read_write` | Alta de titular |
| PATCH | `/holders/{id}` | `documents:read_write` | Nombre, `user_id`; archivar |

- `event_link: null` significa «eventos no disponible» y los clientes **no pintan nada**: ni chip, ni
  aviso, ni texto. La información suficiente para decidir sin mencionar el módulo ausente.
- `pnpm check:openapi` es la puerta: toda ruta publicada en `docs/api/openapi.json` y en el DTO de la
  app.
- Rate limits: revelado de número 60/hora por usuario; lectura 120/minuto; escritura 60/minuto
  (heredan el límite de la instancia).
- Códigos nuevos del dominio: `holder_has_documents`, `expiry_not_advanced`,
  `category_not_found`, `invalid_renewal_transition`, `event_link_unavailable`, `event_link_no_access`,
  `event_link_invalid_input`, `event_link_source_mismatch`, `event_link_sync_failed`,
  `alerts_require_expiry`, `document_archived`, `private_requires_holder_user`.
- **Sin rutas de archivos.** Ninguna ruta de `/api/v1/documents` acepta `multipart/form-data`, un
  cuerpo binario o una ruta de archivo, ni existe `GET /documents/{id}/file`: los archivos viven
  solo en el móvil Android (§2.1.3). Un intento de enviar bytes se rechaza en el borde (zod).
- **`alerts_enabled` viaja en el DTO** de listado y detalle; encenderlo exige `expires_on` (si no,
  `422 alerts_require_expiry`) y `available()` (si no, `503 event_link_unavailable`); apagarlo o
  quitar la caducidad llama a `remove(source)` (§7.10).
- Los códigos de `EventLinkError` se traducen cuando el fallo **es la respuesta** de
  `POST /documents/{id}/event` o de un `POST`/`PATCH` que encienda `alerts_enabled`:
  `unavailable` → **`503`** `event_link_unavailable`,
  `invalid_input` → `422 event_link_invalid_input`, `source_mismatch` →
  `422 event_link_source_mismatch`. **`no_access` no se emite en v1** —está reservado en el tipo
  (§7.1)—, así que `403 event_link_no_access` queda declarado para el día en que exista una
  restricción por audiencia y hoy no se devuelve (K3). Hará falta, además, que la ruta
  pregunte `available()` antes de interpretar nada. En las rutas de guardado y borrado el error se
  captura (§7.7): guardar sigue con `last_error` y borrar se rechaza con
  `409 event_link_sync_failed`.

### 10.2 MCP — decidido por el propietario (D2 cerrada)

**El propietario ha respondido a D2: el módulo expone tools de los dos tipos, de solo lectura y de
lectura y escritura.** Todas con `audience: user`; las `read` con `documents:read` y las `write` con
`documents:read_write`.

| Tool | `kind` | Scope | `exposure` | Qué hace |
|---|---|---|---|---|
| `documents_list` | `read` | `documents:read` | `default` | Lista visible con categoría, titular, sujeto, caducidad, días que quedan, `alerts_enabled` y si tiene evento; acepta `category_key` y `group_key` como filtros. **Sin número y sin archivos.** |
| `documents_get` | `read` | `documents:read` | `default` | Un documento con su categoría, sujeto, estado, historial de ciclos, interruptor de alertas y estado del vínculo. **Nunca devuelve el número completo ni archivos**: el revelado sigue siendo la ruta explícita con su límite; si el asistente necesita el número, no lo tiene |
| `documents_create` | `write` | `documents:read_write` | `default` | Alta con titular, `category_key` (obligatoria), `subject?`, caducidad opcional, estado y `alerts_enabled?` (por defecto `false`); acepta el mismo `link_event` opcional que la API y aplica la regla del interruptor (§7.10) |
| `documents_update` | `write` | `documents:read_write` | `default` | Edita caducidad, estado de renovación, `category_key`, sujeto, datos del documento y `alerts_enabled` con las mismas reglas que la API |
| `documents_delete` | `write` | `documents:read_write` | **`optional`** | Borra el documento (y su proyección si el puente está disponible); fuera del contexto curado del modelo |

Reglas:

- **Las `write` exigen `documents:read_write`**, y el Core las oculta cuando la instancia está
  expuesta como `read` (`mcp_exposed`): `tools/list` no las lista y `tools/call` las rechaza. Una
  tool `read` nunca exige un scope de escritura; el schema lo rechaza.
- **Pasan por los mismos casos de uso que la API**, con su validación zod, su traza (actor y fecha,
  §8.4) y su idempotencia (`withIdempotency`). Lo que el asistente puede hacer por MCP es exactamente
  lo que puede hacer por `POST`/`PATCH`/`DELETE`: ni una ruta más.
- **El alta o el cambio de caducidad desde MCP arrastra la misma sincronización del puente** —con su
  `SAVEPOINT`, su `last_error` y su reconciliación— **y el mismo filtrado de offsets vencidos** que
  el resto de la API (§7.7, §7.9): nada especial para el asistente.
- **La categoría se valida contra el catálogo** en `documents_create` y `documents_update` como en la
  API: una clave desconocida se rechaza con `category_not_found`; no se inventa ninguna.
- **El número no se expone por MCP.** Ni `documents_get`, ni `documents_list`, ni las `write`
  tienen ruta al revelado; `GET /documents/{id}/number`, con su `no-store` y su límite de 60/hora,
  sigue siendo la única.
- **Los MCP no tocan archivos.** No hay tool ni parámetro para adjuntos/fotos/archivos; los archivos
  solo existen en el móvil Android y los MCP operan únicamente sobre metadatos. El interruptor de
  alertas sí viaja por `documents_create`/`documents_update` con la misma validación y los mismos
  errores que la API.

El nombre de cada tool es **`<prefijo>_<verbo>`** (`^[a-z][a-z0-9_]{0,62}$`, el patrón que exige el
manifest): el prefijo es el **slug público** del módulo y el verbo dice qué hace. En el repo real
`OweNo` usa `oweno_list_groups` y `NotNow` usa `notnow_list_groups`
(`packages/owe-no/manifest.json`, `packages/todo/manifest.json`). Aquí las cinco tools usan
`documents`, que es a la vez la `key` y el prefijo de la ruta; si el branding mueve el nombre
público, el prefijo lo sigue **antes de publicarlas**.

- `mcp.description`: «Family documents, their holders and when each one expires.»
- `mcp.questions`: «Which documents expire in the next three months?», «When does my passport
  expire?», «What is still pending renewal?», «Add my new passport, it expires in 2036.»
- `docs/mcp.md` del paquete con una sección por tool (`### <nombre>`, como exige el contrato del
  catálogo) con kind, scope, argumentos, retorno y errores, y el snapshot del catálogo regenerado en
  el mismo PR.

## 11. Superficies

Regla de [`client-parity.md`](../../conventions/client-parity.md): cada tarea declara las tres.

### 11.1 Panel (`apps/admin`, `/panel`)

| Pantalla | Qué ofrece |
|---|---|
| **Resumen** (`/panel/documents`) | Bloque «Por vencer» (60 días), qué está en trámite, qué está caducado; titular y categoría. Sin ninguna mención al módulo de eventos cuando no está (§6.4) |
| **Documentos** (`/panel/documents/documents`) | Listado con filtros (titular, categoría, grupo, estado, banda), orden por caducidad o categoría, número enmascarado, `days_left`, chip de evento solo si hay vínculo |
| **Detalle** (`/panel/documents/documents?document=<id>`) | Ficha con categoría, grupo y sujeto, botón de revelado del número, cronología de ciclos, **interruptor de alertas** (solo con caducidad y `available()`; sin caducidad o sin eventos no aparece §2.3, §6.4), enlace o desenlace de evento (y «evento descartado» con «volver a generar» si el usuario lo borró en eventos), renovar, archivar, borrar. **Sin archivos:** solo metadatos |
| **Alta y edición** | Formulario con **categoría obligatoria** (selector agrupado por los diez grupos del catálogo), titular, sujeto opcional, caducidad opcional e **interruptor de alertas** cuando hay caducidad y `available()`; sin mención a eventos si no está (§7.5). **Sin subida de archivos** |
| **Titulares** (`/panel/documents/holders`) | Alta, renombrado, vinculación a un usuario, archivo |
| **Ajustes** (`/panel/modules/documents`) | Visibilidad por defecto. **Sin línea de estado del puente cuando no hay puente** (C2): si el módulo de eventos no está, la página no lo nombra ni informa de una disponibilidad que no existe |
| **Dashboard** | Widget `documents.metric`: documentos en ventana, en trámite y caducados |

El panel de administración **no ve más que el servicio**: un documento `private` tampoco aparece
aquí si el llamante no es su titular (B5), y la escritura deja la traza del módulo (§8.4). La página
es presentacional y recibe las acciones por props, como manda el contrato de páginas de módulo.

**Panel sin archivos.** El panel solo maneja metadatos: no guarda, no sube y no enseña archivos, y
no existe ruta de subida. Donde el móvil tendría adjuntos, la ficha dice que los archivos solo se
guardan en la app Android (§2.1).

### 11.2 App Android (`apps/android`)

| Pantalla | Qué ofrece |
|---|---|
| Módulo (`DocumentsScreen`) | Lista por caducidad con etiqueta y banda, **filtros por categoría, grupo, titular y estado**, orden por caducidad o categoría, chip de evento si hay vínculo; acción **«Importar archivos»** si hay archivos exportados (§2.1.4) |
| Detalle | Ficha con categoría, grupo y sujeto, bloque «por vencer» del documento, revelado del número bajo demanda, **interruptor de alertas** (solo con caducidad y `available()`, sin nombrar eventos si no está), renovar, archivar, desenlace de evento (y «evento descartado» con «volver a generar»), y **sección de archivos locales**: lista de fotos/archivos con su tipo y tamaño, **«Hacer foto»** (CameraX, una o varias seguidas con contador y descarte) y **«Elegir archivo»** (selector del sistema), ver y borrar |
| Alta y edición | Formulario con **categoría obligatoria** (selector agrupado), sujeto opcional, fecha de caducidad opcional e **interruptor de alertas** solo con caducidad y `available()` |
| Titulares | Selección al crear; alta rápida |
| Migración | Antes de enseñar el QR de migración, si hay adjuntos locales avisa de que **no se migran** y ofrece **«Exportar archivos»** (contenedor cifrado con frase de paso, `ACTION_CREATE_DOCUMENT`) (§2.1.4) |
| Widget de portada | `documents.summary`: la próxima renovación y los días que quedan |

- **Archivos solo locales y cifrados.** Viven en `filesDir` de la app (nunca almacenamiento externo
  ni compartido), cifrados con AES-256-GCM y clave de Android Keystore ligada a autenticación
  (`setUserAuthenticationRequired`, `setUserAuthenticationParameters(0, AUTH_BIOMETRIC_STRONG or
  AUTH_DEVICE_CREDENTIAL)`); cada alta y cada apertura piden `BiometricPrompt`; sin bloqueo de
  pantalla no se pueden añadir y se dice. Índice local cifrado con el mismo esquema. Límites: **20
  adjuntos por documento** y **20 MB por archivo**; fotos como JPEG razonable (lado mayor ≤ 2048 px,
  calidad 85). Ver una foto descifra en memoria; un PDF se sirve por `ContentProvider` propio con el
  flujo descifrado (sin archivo en claro en disco, `exported=false`, permiso temporal). Nada de
  compartir con otras apps en v1.
- **Sin subida al servidor.** La app no tiene ruta para enviar archivos ni metadatos de archivos; el
  servidor no los recibe. Borrar un adjunto borra su archivo cifrado; borrar un documento borra sus
  adjuntos locales de ese teléfono; los huérfanos se limpian en el siguiente pase de sincronización
  (§2.1.2).
- **Sin aviso propio y sin etiqueta de notificación**: el módulo no añade un tipo al catálogo del
  Core ni una entrada en `notificationTypeLabel`. Los recordatorios de un documento llegan por el
  evento, que ya tiene su interruptor.
- El cambio llega al APK: sube `versionName`/`versionCode` y su entrada en `Changelog.kt` (español e
  inglés).
- No lleva en v1: ajustes del módulo, administración de titulares más allá del alta rápida ni
  compartición de adjuntos; eso vive en el panel, como dejó la administración el sprint 22.

### 11.3 PWA (`/app`)

| Pantalla | Qué ofrece |
|---|---|
| `/app/documents` | Lista por caducidad y estado, **filtros por categoría y grupo**, con la banda y el bloque «por vencer» |
| `/app/documents/document` | Detalle con categoría y sujeto, revelado, renovar, **interruptor de alertas** solo con caducidad y `available()`, estado del vínculo |
| `/app/documents/new` | Alta y edición con categoría obligatoria, sujeto opcional, caducidad opcional e interruptor de alertas cuando corresponde |

**PWA sin archivos.** La PWA solo maneja metadatos: no guarda, no sube y no enseña archivos; la
ficha indica que los archivos solo se guardan en la app Android (§2.1). Sin widgets ni FCM
(limitación de la PWA, sprint 22). Tampoco hay push de documentos: el recordatorio es del evento y
el push del navegador sigue fuera del producto.

## 12. Manifest (borrador)

La `key` es **`documents`** y la URL `/api/v1/documents`; el `name` provisional (`Documents`), el
color y el icono los fija el trabajo de branding del sprint (§15, tarea 15). Nada del manifest usa
un slug pendiente: `api_route` empieza en `/api/v1/documents` desde el primer commit (C4). `requires` **no aparece**: no hay
dependencia declarada de ningún módulo (§7.2). **`events` no aparece**: este módulo no notifica
(§7.6). No hay ningún campo de storage, archivos ni adjuntos: los archivos son locales al móvil
(§2.1) y la versión `1.2.0` solo añade la tabla del vínculo y la columna `alerts_enabled`. `mcp` y
`mcp_tools` están porque D2 está cerrada con cinco tools, dos `read` y tres `write` (§10.2):

```jsonc
{
  "key": "documents",
  "name": "Documents",
  "branding": {
    "description": "Family documents, their holders and when each one expires.",
    "icon": "assets/icon.svg",
    "color": "amber"
  },
  "version": "1.2.0",
  "contract": 1,
  "is_public": false,
  "migrations": [
    { "version": "1.0.0", "up": "./sql/001-init.sql", "down": "./sql/001-init.down.sql", "digest": "sha256:0000000000000000000000000000000000000000000000000000000000000000", "down_digest": "sha256:0000000000000000000000000000000000000000000000000000000000000000" },
    { "version": "1.1.0", "up": "./sql/002-renewals.sql", "down": "./sql/002-renewals.down.sql", "digest": "sha256:0000000000000000000000000000000000000000000000000000000000000000", "down_digest": "sha256:0000000000000000000000000000000000000000000000000000000000000000" },
    { "version": "1.2.0", "up": "./sql/003-event-links.sql", "down": "./sql/003-event-links.down.sql", "digest": "sha256:0000000000000000000000000000000000000000000000000000000000000000", "down_digest": "sha256:0000000000000000000000000000000000000000000000000000000000000000" }
  ],
  "settings": [
    {
      "category": "documents",
      "label": "Documents",
      "icon": "file",
      "sort_order": 95,
      "settings": [
        { "key": "default_visibility", "type": "string", "default": "household", "label": "Default visibility", "help": "household or private.", "is_public": false, "is_secret": false, "mcp_access": "none", "sort_order": 10 }
      ]
    }
  ],
  "i18n": ["en", "es", "ca", "it", "fr", "de", "pt", "gl", "eu"],
  "scopes": ["documents:read", "documents:read_write"],
  "mcp": {
    "description": "Family documents, their holders and when each one expires.",
    "questions": [
      "Which documents expire in the next three months?",
      "When does my passport expire?",
      "What is still pending renewal?",
      "Add my new passport, it expires in 2036."
    ]
  },
  "mcp_tools": [
    { "name": "documents_list", "kind": "read", "audience": "user", "exposure": "default", "description": "List the family documents the caller can see, with category, holder, subject, expiry status, days left and alert switch state; filterable by category and group. Never returns document files or attachment metadata.", "scopes": ["documents:read"], "examples": ["Which documents expire in the next three months?"] },
    { "name": "documents_get", "kind": "read", "audience": "user", "exposure": "default", "description": "Get one document with its category, subject, renewal state, cycle history, alert switch state and event link state. Never returns the document number or files.", "scopes": ["documents:read"], "examples": ["When does my passport expire?"] },
    { "name": "documents_create", "kind": "write", "audience": "user", "exposure": "default", "description": "Create a document with its holder, category, optional subject, optional expiry date, renewal state and optional alert switch (default off; requires expiry and the events module).", "scopes": ["documents:read_write"], "examples": ["Add Ana's passport, it expires on 2036-05-01."] },
    { "name": "documents_update", "kind": "write", "audience": "user", "exposure": "default", "description": "Edit a document's expiry date, renewal state, category, subject, data and alert switch.", "scopes": ["documents:read_write"], "examples": ["Renew the car insurance, it now expires in March 2028."] },
    { "name": "documents_delete", "kind": "write", "audience": "user", "exposure": "optional", "description": "Delete a document and its linked event projection when the events module is available.", "scopes": ["documents:read_write"], "examples": ["Delete the old passport that expired in 2019."] }
  ],
  "jobs": [
    { "key": "retention", "schedule": "30 3 * * *", "fn": "job_retention", "timeout_seconds": 60 }
  ],
  "admin_pages": [
    { "route": "overview", "label": "Documents overview", "icon": "file", "group": "module", "role": "admin" },
    { "route": "documents", "label": "Documents", "icon": "file", "group": "module", "role": "admin" },
    { "route": "holders", "label": "Holders", "icon": "user", "group": "module", "role": "admin" }
  ],
  "admin_screens": [
    { "key": "documents", "title": "Documents", "api_route": "/api/v1/documents/documents" }
  ],
  "dashboard_widgets": [
    { "key": "documents.summary", "type": "summary", "surface": "app", "title": "Next renewal", "icon": "file", "order": 40, "data_fn": "widget_summary" },
    { "key": "documents.metric", "type": "metric", "surface": "panel", "title": "Renewals in window", "icon": "file", "order": 95, "data_fn": "widget_metric" }
  ],
  "app_actions": [
    { "key": "new_document", "label": "New document", "icon": "add", "screen": "new_document" }
  ],
  "docs": {
    "readme": "README.md",
    "api": "docs/api.md",
    "mcp": "docs/mcp.md",
    "settings": "docs/settings.md"
  }
}
```

- `contract: 1` y los `digest`/`down_digest` se rellenan al implementar.
- `name: "Documents"`, `branding.color: "amber"` y `branding.icon` quedan **provisionales**: el
  trabajo de branding del sprint decide nombre público, color e icono y actualiza la landing en el
  mismo PR. La instancia puede renombrar sin tocar el paquete con `module_registry.public_names`.
- `docs.mcp` es obligatorio porque hay `mcp_tools` (D2 cerrada, §10.2). `docs.events` **no existe**:
  el módulo no declara eventos ni canales.
- `demo` (`seed_fn`/`clear_fn`) se añade en la tarea de cierre con tres documentos ficticios, como el
  resto de módulos de la instancia.
- `app: { "visible": true }` es el defecto y no se escribe; el módulo tiene pantallas móviles.
- **Un solo job**, el de retención. No hay `notice_sweep` porque no hay avisos (§6.3) y no hay
  `bridge_sweep` porque el vínculo se sincroniza al guardar y al leer, sin proceso en segundo plano
  (§7.7).
- **Sin storage ni archivos en el manifest:** no hay bucket, permiso de servidor ni campo de
  archivos; la versión `1.2.0` de la migración añade `document_event_links` y
  `documents.alerts_enabled`. Los archivos locales son responsabilidad exclusiva de la app Android
  (§2.1).

## 13. i18n

- **Nueve locales** (`en, es, ca, it, fr, de, pt, gl, eu`); `en` siempre.
- Etiquetas de categoría, grupo, estado, banda de caducidad y título del evento: `packages/documents/locales/<locale>.json`,
  con el texto inglés como clave; el instalador las copia a `public.translations` con
  `source = 'module:documents'`.
- Textos de interfaz (formulario, lista, estados del vínculo, interruptor de alertas, errores):
  catálogo general `packages/i18n/catalog.en.json` y sus ocho traducciones; `pnpm i18n:scan` y
  `pnpm i18n:check` son la puerta. Ningún literal inglés en JSX.
- Los textos de archivos locales de Android (Hacer foto, Elegir archivo, Exportar/Importar archivos,
  avisos de bloqueo y límites) viven en los recursos de `apps/android` en los nueve locales; el
  panel y la PWA solo tienen la línea «los archivos solo se guardan en la app Android» en el
  catálogo general. Las acciones nuevas están en §13.1.
- **No hay cadena de notificación nueva**: el módulo no registra un tipo en el catálogo de
  notificaciones del Core ni añade una etiqueta en la app (§7.6).
- Los errores nuevos usan `code` + mensaje inglés (ADR 0007) y traducción en los nueve.
- Las fechas se formatean con los helpers de ADR 0008 en el idioma de la petición; nunca se sirve una
  fecha ya formateada.

### 13.1 Etiquetas y textos (los nueve idiomas)

| `state` | en | es | ca | it | fr | de | pt | gl | eu |
|---|---|---|---|---|---|---|---|---|---|
| `pending` | Pending | Pendiente | Pendent | In attesa | En attente | Ausstehend | Pendente | Pendente | Zain |
| `in_progress` | In progress | En trámite | En tràmit | In corso | En cours | In Bearbeitung | Em processo | En trámite | Izapidetzen |
| `renewed` | Renewed | Renovado | Renovat | Rinnovato | Renouvelé | Erneuert | Renovado | Renovado | Berrituta |

| Vencimiento (en) | en | es | ca | it | fr | de | pt | gl | eu |
|---|---|---|---|---|---|---|---|---|---|
| `{document} expires in {days} days` | `{document} expires in {days} days` | `{document} vence en {days} días` | `{document} caduca en {days} dies` | `{document} scade tra {days} giorni` | `{document} expire dans {days} jours` | `{document} läuft in {days} Tagen ab` | `{document} expira em {days} dias` | `{document} caduca en {days} días` | `{document} {days} egun barru iraungiko da` |
| `Expires today` | Expires today | Vence hoy | Caduca avui | Scade oggi | Expire aujourd'hui | Läuft heute ab | Expira hoje | Caduca hoxe | Gaur iraungitzen da |
| `Expired {days} days ago` | Expired {days} days ago | Vencido hace {days} días | Caducat fa {days} dies | Scaduto da {days} giorni | Expiré depuis {days} jours | Seit {days} Tagen abgelaufen | Expirado há {days} dias | Caducado hai {days} días | Duela {days} egun iraungita |
| `Up to date` | Up to date | Al día | Al dia | In regola | À jour | Aktuell | Em dia | Ao día | Eguneratuta |
| `No expiry date` | No expiry date | Sin vencimiento | Sense caducitat | Senza scadenza | Sans expiration | Ohne Ablaufdatum | Sem validade | Sen caducidade | Iraungitze-datarik gabe |
| `Expiring soon` | Expiring soon | Por vencer | Per vèncer | In scadenza | Bientôt expiré | Bald ablaufend | A vencer | Por vencer | Laster iraungitzen |
| `Renew: {document}` | `Renew: {document}` | `Renovar: {document}` | `Renovar: {document}` | `Rinnovare: {document}` | `Renouveler : {document}` | `Erneuern: {document}` | `Renovar: {document}` | `Renovar: {document}` | `Berritu: {document}` |

| Texto nuevo | en | es | ca | it | fr | de | pt | gl | eu |
|---|---|---|---|---|---|---|---|---|---|
| Alerts | Alerts | Alertas | Alertes | Avvisi | Alertes | Warnungen | Alertas | Alertas | Alerta |
| Take photo | Take photo | Hacer foto | Fer foto | Scatta foto | Prendre une photo | Foto aufnehmen | Tirar foto | Facer foto | Argazkia atera |
| Choose file | Choose file | Elegir archivo | Triar fitxer | Scegli file | Choisir un fichier | Datei auswählen | Escolher ficheiro | Escoller ficheiro | Fitxategia aukeratu |
| Export files | Export files | Exportar archivos | Exportar fitxers | Esporta file | Exporter les fichiers | Dateien exportieren | Exportar ficheiros | Exportar ficheiros | Fitxategiak esportatu |
| Import files | Import files | Importar archivos | Importar fitxers | Importa file | Importer les fichiers | Dateien importieren | Importar ficheiros | Importar ficheiros | Fitxategiak inportatu |
| Files are stored only on the Android app | Files are stored only on the Android app | Los archivos solo se guardan en la app Android | Els fitxers només es guarden a l'app Android | I file sono salvati solo nell'app Android | Les fichiers sont enregistrés uniquement dans l'application Android | Dateien werden nur in der Android-App gespeichert | Os ficheiros só são guardados na app Android | Os ficheiros só se gardan na app Android | Fitxategiak Android aplikazioan soilik gordetzen dira |

La fila `Renew: {document}` es el **título del evento** cuando se enlaza (§7.9): **solo la etiqueta
de la categoría, nunca el titular ni el sujeto** (C5), porque el push viaja con ese texto y no debe
enseñar datos de una persona en la pantalla de bloqueo. Las categorías y los grupos están en §4.8.
Las filas nuevas cubren el interruptor de alertas y las acciones de archivos locales de Android
(§2.1, §2.3). El nombre público del módulo de eventos en cada idioma lo pone su propio catálogo, no
este.

## 14. Pruebas y criterios de aceptación

### 14.1 Pruebas

| Nivel | Qué |
|---|---|
| Dominio (90/80) | Máquina de estados (tabla completa, válidas e inválidas), cálculo de `days_left` y de la banda con `localization.timezone`, `startsAt` de una caducidad como fecha ISO sin hora (`YYYY-MM-DD`), nunca a las 09:00, cálculo de `remind_at` contra el ancla derivada de las 09:00 de esa zona y filtrado de recordatorios vencidos (B1), composición del título con la etiqueta de la categoría y sin titular ni sujeto (C5), filtro por categoría/grupo, búsqueda por nombre de categoría y orden por categoría, caducidad opcional sin inventar fecha, regla `alerts_enabled => expires_on is not null` |
| Catálogo | **10 grupos × 39 categorías × 9 locales**: la semilla, los `locales/*.json` y el test que cuenta coincide; `other.other` existe y es `is_fallback`; una categoría desconocida se rechaza con `category_not_found`; el catálogo no tiene política de escritura para `authenticated` |
| Puertas (85/75) | zod del alta y del `PATCH`, autorización por scope, `DELETE` con vínculo, envelope sin fugas, `alerts_enabled` en el schema, rechazo de `multipart`/bytes de archivo en todas las rutas, `alerts_require_expiry` y `event_link_unavailable` al encender sin caducidad o sin puente |
| RLS | Suite por tabla: un documento `private` no se ve desde otro usuario **ni desde un `admin`** (B5); las tres tablas hijas heredan la visibilidad; **`document_numbers` no devuelve ni una fila a `authenticated`** y solo la lee el `service_role` (B2). La suite **no** prueba concesiones del módulo: la RLS no las conoce y el acceso lo controla la API (§4.5). **No existe tabla de archivos** que probar: el esquema no la tiene |
| Números | El listado no selecciona `document_numbers`; el logger no contiene el número del fixture; el título del evento no lo lleva; `no-store` en el revelado |
| Caducidad | Tabla de bandas (59, 60, 61, 29, 30, 31, 6, 7, 8 días, hoy, ayer, sin fecha); la etiqueta no se guarda ni se escribe con un job; sin `expires_on`: estado `none`, sin interruptor de alertas y con check que impide `alerts_enabled` |
| Sin notificaciones | El manifest no declara `events` ni canales; el paquete no llama a ninguna API de notificación; ningún job devuelve `notices`; **la interfaz renderizada sin puente** no nombra el módulo de eventos ni los avisos **ni pinta el interruptor de alertas** (B3: el test estructural mira la interfaz y la respuesta, no todos los locales del catálogo) |
| Puente | Doble en memoria del puerto: matriz de aceptación completa; `create` aplica título, fecha y recordatorios futuros; `startsAt` con fecha sin hora (`YYYY-MM-DD`) guarda un evento de todo el día (`all_day = true` + `starts_on`) con ancla derivada 09:00 de la `tz` guardada, y `get` devuelve `startsAt` como la misma fecha sin hora; `update` con un título y unos recordatorios distintos cambia **solo** la fecha, y con fecha sin hora mueve `starts_on` y recalcula `starts_at`; `source_mismatch`; `startsAt` inválido es `invalid_input`; la implementación nula rechaza **todas** las operaciones con `unavailable`, incluido `get`; con `available()` en falso no se ofrece nada, no se menciona nada y el alta se guarda con su `last_error`; **un miembro con acceso al módulo que no es creador ni participante actualiza y borra la proyección**; el puerto no devuelve `no_access` en v1; el `SAVEPOINT` deja la transacción viva tras un fallo |
| Alertas | Matriz del interruptor: nace `false`; encender con `expires_on` y `available()` crea el evento (o `update` si ya hay vínculo) y persiste `alerts_enabled = true`; encender sin caducidad → `alerts_require_expiry`; encender sin puente → `event_link_unavailable` y el interruptor no cambia; apagar llama `remove(source)`, borra el vínculo y persiste `false`; fallo de `remove` → `event_link_sync_failed` y conserva interruptor y vínculo; quitar la caducidad apaga y desenlaza; cambiar la caducidad con alertas encendidas empuja `update` y si falla guarda con `last_error`; con `available()` falso el interruptor no se pinta, no se nombra y el valor persistido se conserva; el alta/edición vía API y MCP respeta las mismas reglas; no hay job ni tabla nuevos |
| Sincronización | Editar la caducidad empuja `update` antes de responder; la lectura compara `get.startsAt` (`YYYY-MM-DD` del evento de todo el día) con `expires_on` y solo llama a `update` si el día difiere; cambiar la visibilidad **no** empuja (C6); un fallo guarda el documento con «sin sincronizar»; la siguiente lectura con `synced_expires_on is distinct from expires_on` empuja y sella; la segunda lectura no empuja; con `available()` falso no se toca el vínculo; con `available()` verdadero y `get` `null` se **re-crea** la proyección (B4); desenlazar con el puerto caído conserva el vínculo (C3); borrar un documento con el puente caído deja la baja pendiente y la vuelta del puente llama `remove` **una sola vez**; borrar el evento en eventos y abrir el documento dos veces llama `create` una vez, deja el vínculo descartado y la segunda apertura no llama a `create`; «volver a generar» lo recrea |
| MCP | Las cinco tools responden con su scope; `documents_delete` es `optional`; una `write` sin `documents:read_write` se rechaza y con la instancia en `read` no se lista; con la instancia en `read` las `read` funcionan; `documents_get` no devuelve el número; `alerts_enabled` se lee, se crea y se edita con las reglas de §7.10; **ninguna tool acepta ni devuelve archivos**; el registry cubre las cinco y el snapshot del catálogo coincide |
| Archivos locales Android | Tests instrumentados/unitarios de `apps/android`: sin bloqueo de pantalla no se añaden archivos y se muestra el aviso; clave de Android Keystore con `setUserAuthenticationRequired(true)` y `setUserAuthenticationParameters(0, AUTH_BIOMETRIC_STRONG or AUTH_DEVICE_CREDENTIAL)`; `BiometricPrompt` en cada alta y cada apertura; cifrado AES-256-GCM por archivo; índice local cifrado con el mismo esquema; archivos solo en `filesDir` y sin permisos de almacenamiento externo; `Hacer foto` con CameraX hace una o varias fotos seguidas con contador y descarte antes de guardar y las comprime a JPEG (≤ 2048 px, 85); `Elegir archivo` con `ACTION_OPEN_DOCUMENT`; tope de 20 adjuntos y 20 MB por archivo; foto descifrada en memoria; PDF servido por `ContentProvider` `exported=false` con permiso temporal y sin archivo en claro en disco; borrar adjunto borra archivo e índice; borrar documento borra sus adjuntos locales; huérfanos limpiados al sincronizar y por 404; sin `ACTION_SEND`/compartir; contrato de API/esquema: ninguna tabla/columna/ruta/campo de archivos y ningún parámetro de archivo en MCP; panel y PWA sin input de archivo ni subida |
| Exportar/importar y migración | Antes del QR de migración, con adjuntos locales se avisa de que no se migran y se ofrece «Exportar archivos»; la exportación exige frase de paso de longitud mínima (12) con confirmación, produce un único contenedor cifrado con cabecera versionada y sal aleatoria y se guarda con `ACTION_CREATE_DOCUMENT` sin tocar el servidor; la importación (`ACTION_OPEN_DOCUMENT`) pide la frase, descifra, restaura por `documentId` tras `BiometricPrompt` e informa de restaurados y de los que no casan sin importarlos; el flujo de migración (token QR de 60 s y un solo uso, OTP, `signOutAndMigrate`) no cambia |
| Migraciones | `up` y `down` de `1.0.0`–`1.2.0`, instalación y desinstalación, digests; `alerts_enabled` y su check en `1.2.0`; no hay migración de archivos |
| E2E | Alta con caducidad → bloque «por vencer» → renovar → nuevo ciclo; alta con evento → el evento es de todo el día (`all_day = true`, `starts_on = expires_on`), tiene la fecha sin hora y tres recordatorios y el documento no emite nada; cambiar la caducidad mueve `starts_on` y recalcula el ancla; alta sin caducidad no muestra interruptor; con eventos disponibles, encender alertas crea el evento y apagarlas lo borra; en Android, documento con fotos y PDF: añadir foto y archivo, ver tras desbloqueo, borrar, exportar cifrado y restaurar en otro teléfono casando por id |

### 14.2 Criterios de aceptación del sprint

1. Documentos **no emite ninguna notificación**: el manifest no declara `events`, no hay tipo nuevo
   en el catálogo del Core y ningún documento genera push por sí mismo.
2. Un documento con evento vinculado tiene su fecha proyectada en el evento como evento **de todo el
   día** (`all_day = true`, `starts_on = expires_on`, `startsAt` de la caducidad sin hora); **cambiar
   la caducidad actualiza solo esa fecha** —ni el título ni los recordatorios— y el adaptador mueve
   `starts_on` y recalcula el ancla derivada; borrar el documento borra el evento, desinstalar
   eventos no pierde ningún documento, **reinstalarlo vuelve a crear la proyección** y desactivar
   eventos deja de ofrecer la opción conservando el vínculo.
2bis. Los recordatorios que se envían al crear un vínculo son **solo los que aún quedan por
   delante**, calculados contra el ancla derivada de las 09:00 de `localization.timezone`; un
   documento que caduca en 40 días manda dos (60 y 30) y uno que caduca mañana crea el evento sin
   recordatorios, sin fallar (B1).
2ter. **Caducidad opcional e interruptor de alertas.** Un documento sin `expires_on` es válido, se
   lista como «sin caducidad» y no ofrece alertas; `alerts_enabled` nace apagado y tiene el check
   `alerts_enabled => expires_on is not null`. El interruptor solo se ve y se puede activar con
   caducidad y `available()`; encenderlo crea o actualiza el evento enlazado, apagarlo o quitar la
   caducidad llama a `remove(source)`, y sin eventos disponibles no se muestra ni se menciona.
3. Sin el módulo de eventos instalado o activo, la interfaz de documentos **no ofrece ni menciona**
   la acción de generar un evento, **ni el interruptor de alertas**, **ni nombra el módulo**: ninguna
   cadena de la interfaz dice `Eventos` ni `avisos`, y el módulo no promete avisos en ningún texto.
4. El número completo no aparece en ningún listado, log, título de evento ni respuesta de MCP; el
   revelado es la única ruta y no se cachea.
5. Una renovación mueve la caducidad y deja historial; una caducidad que no avanza se rechaza.
6. Panel, app Android y PWA ofrecen alta, detalle, renovación, bloque «por vencer», interruptor de
   alertas (cuando corresponde) y enlace de evento; las cadenas existen en los nueve idiomas. Panel
   y PWA dicen «sin archivos» y solo manejan metadatos; los archivos locales son exclusivos de la
   app Android (§2.1, §11).
7. `pnpm lint`, `pnpm tsc`, `pnpm test`, build del admin, `:app:testDebugUnitTest`, `i18n:check`,
   `check:openapi` y `check:ai-docs` en verde, y `scripts/verify-local.sh` ejecutado.
8. Auditoría de seguridad (OWASP) sin hallazgos altos abiertos.
9. El manifest no declara `requires`; el módulo instala, activa y desinstala solo, sin el de eventos.
10. La `key` está cerrada (`documents`) y D2 cerrada: cinco tools con `audience: user` (dos `read`
    con `documents:read`, tres `write` con `documents:read_write`, `documents_delete` con
    `exposure: optional`); `documents_get` nunca devuelve el número; las `write` se ocultan con la
    instancia en `read` y pasan por los mismos casos de uso, con validación, traza e idempotencia;
    ninguna tool toca archivos y `alerts_enabled` sigue las mismas reglas que la API.
11. Un documento archivado pierde su número completo a los 30 días y conserva el truncado; `down`
    deja el esquema sin restos.
12. La categoría es obligatoria y sale del catálogo cerrado sembrado (10 grupos × 39 categorías, 9
    idiomas, `other.other` como respaldo que siempre existe); el usuario no crea categorías; la
    lista filtra por categoría y grupo, la categoría entra en la búsqueda y en el orden, y el título
    del evento usa su etiqueta sin el titular (MCP incluido: `documents_list` filtra,
    `documents_create`/`update` la reciben y `documents_get` la devuelve).
13. **Archivos solo en el móvil Android.** La app los guarda cifrados en `filesDir` (AES-256-GCM por
    archivo con clave de Android Keystore ligada a autenticación, timeout 0, `BiometricPrompt` en
    cada alta y acceso, índice local cifrado); sin bloqueo de pantalla no se pueden añadir y se dice;
    «Hacer foto» (CameraX, una o varias seguidas con contador y descarte) y «Elegir archivo»
    (`ACTION_OPEN_DOCUMENT`); límites 20 adjuntos/20 MB; foto descifrada en memoria, PDF por
    `ContentProvider` sin claro en disco; borrar adjunto/documento borra lo local y los huérfanos se
    limpian al sincronizar; sin compartir con otras apps. **El servidor no guarda archivos ni
    metadatos de archivos**: no hay tabla, columna, bucket, ruta que acepte bytes ni campo del DTO;
    panel y PWA no guardan, suben ni enseñan archivos; los MCP no tocan archivos.
14. **Exportar e importar para migrar de teléfono.** El flujo de migración actual (QR con token de
    60 s y un solo uso, OTP, `signOutAndMigrate`) **no cambia**; antes del QR, si hay adjuntos
    locales, se avisa de que no se migran y se ofrece «Exportar archivos» (contenedor cifrado con
    frase de paso de mínimo 12 con confirmación, guardado con `ACTION_CREATE_DOCUMENT` donde decida
    el usuario, nunca por el servidor); en el teléfono nuevo «Importar archivos»
    (`ACTION_OPEN_DOCUMENT`) pide la frase, descifra, restaura por `documentId` e informa de los que
    no casan. La transferencia directa entre teléfonos queda fuera de v1.
15. Queda derogada la dependencia de storage del servidor y el «solo metadatos en v1»: ningún
    bucket, ninguna tabla `document_files`, ninguna ruta `GET /documents/{id}/file`; la landing y
    los docs del paquete solo afirman lo entregado (archivos locales cifrados en Android y
    alertas opt-in en Eventos); quedan fuera de alcance transferencia directa entre teléfonos,
    compartir adjuntos con otras apps, adjuntos en PWA/panel, adjuntos por MCP, OCR y edición de
    archivos.

## 15. Desglose de tareas

Cada tarea es pequeña, ordenada y con su aceptación. La columna «Superficies» dice qué toca de
panel / app / PWA; `—` es «no cambia», nunca silencio.

| # | Tarea | Depende de | Superficies (panel / app / PWA) | Aceptación |
|---|---|---|---|---|
| 01 | Core: puerto `EventLinkPort`, `EventLinkError` y registro nulo | — | — | El doble en memoria pasa la suite del contrato (incluido `source_mismatch`); sin implementación registrada `available()` es `false`, `get` es `null` y `create`/`update`/`remove` rechazan con `EventLinkError("unavailable")`, nunca no-op; `resolveEventLinkPort({ caller, db })` nunca devuelve `null`; ningún módulo importa otro módulo |
| 02 | Manifest, paquete y migración 1.0.0 (titulares, catálogo inicial sembrado y ampliado en 1.5.0 a **10 grupos × 39 categorías**, documentos, estados, visibilidad, RLS, locales) | 01 | Panel: resumen y alta · App: pantalla del módulo · PWA: `/app/documents` | Instalar/activar/desinstalar limpio; aislamiento `private`; 10 grupos y 39 categorías × 9 idiomas y el test que cuenta coincide; `other.other` siempre presente; el manifest **no** declara `events` |
| 03 | Números de documento: tabla aparte, `number_last4`, revelado | 02 | Panel, app y PWA: campo y botón de revelado | Un listado nunca devuelve el número; el test del logger no lo encuentra; el revelado es `no-store` y 60/hora |
| 04 | Máquina de estados e historial de ciclos (1.1.0) | 02 | Las tres: renovar, cancelar, archivar | Tabla de transiciones en verde; renovar conserva el ciclo; `expiry_not_advanced` rechaza; ninguna transición automática |
| 05 | Caducidad visible y lista: `days_left`, bandas 60/30/7, bloque «por vencer», filtros por categoría y grupo, orden y búsqueda | 04 | Las tres: etiqueta, bloque, filtros y orden | Tabla de bandas en verde; la etiqueta no se persiste; filtro por categoría y grupo y búsqueda por nombre de categoría en verde; sin el puerto disponible ninguna cadena nombra eventos ni promete avisos |
| 06 | Enganche con eventos (1.2.0): vínculo, **interruptor de alertas `alerts_enabled` con su check**, sonda, propiedad y participantes, empuje con `SAVEPOINT` y reconciliación al leer | 01, 05 | Las tres: interruptor de alertas al alta y en el detalle; estado del vínculo | La matriz completa: caducidad como fecha sin hora → evento de todo el día (`all_day = true` + `starts_on` con ancla derivada 09:00 de `tz`), cambiar caducidad→`update` solo de fecha sin hora y `get.startsAt` como `YYYY-MM-DD`, borrar→`remove`, desinstalar→no llama a nadie y nada se pierde, desactivar→no se ofrece ni se menciona, sin acceso→nada, reintento→un evento, `get` `null`→un `create` y, si sigue `null`, vínculo descartado sin reintentos hasta «volver a generar», recordatorios vencidos→se omiten (B1), borrar con el puente caído→baja pendiente y un `remove` al volver; el evento queda del creador y admite participantes. **Interruptor:** `alerts_enabled` nace `false`; check `alerts_enabled => expires_on is not null`; encender exige caducidad y `available()` y crea/actualiza el evento antes de responder; apagar o quitar la caducidad llama `remove(source)`; si el puente falla conserva vínculo e interruptor; con `available()` falso no se pinta ni se menciona |
| 07 | Retención, borrado y desinstalación limpia | 03, 06 | Panel: aviso de retención · App/PWA: — | Archivado pierde el número a 30 días y conserva `last4`; borrar con el puente disponible llama `remove`, y con el puente caído deja la baja pendiente en el vínculo y la drena al volver; `down` limpio de seis tablas y **sin llamar a nadie** (K5) |
| 08 | API `/api/v1/documents`, scopes, idempotencia, **campo `alerts_enabled`** y OpenAPI; **sin rutas de archivos** | 04, 05, 06, 07 | App y PWA lo consumen | `check:openapi` verde; escritura repetida no duplica; envelope ADR 0007; el número solo sale por su ruta; `event_link: null` cuando no hay eventos; `alerts_enabled` en listado/detalle/alta/edición con `alerts_require_expiry` y `event_link_unavailable`; ninguna ruta acepta `multipart`/bytes/archivos ni existe `GET /documents/{id}/file` |
| 09 | Panel: documentos, detalle, titulares, ajustes y widget; **sin archivos** | 08 | Panel | Cada ruta abre con sesión; el alta/edición muestra el interruptor de alertas solo con caducidad y `available()` y sin nombrar eventos si no está; el bloque «por vencer» se pinta sin nombrar eventos cuando no está; ninguna pantalla guarda, sube ni enseña archivos y la ficha dice que solo se guardan en la app Android |
| 10 | App Android: módulo, detalle, alta, renovación, interruptor de alertas, **adjuntos locales** y enlace | 08, 13 | App | APK con `versionName` y `Changelog.kt`; interruptor de alertas solo con caducidad y `available()`, sin acceso no aparece ni una etiqueta de notificación nueva; el detalle ofrece **«Hacer foto»** (CameraX, una o varias seguidas con contador y descarte) y **«Elegir archivo»** (selector del sistema), lista de adjuntos, ver y borrar, con bloqueo obligatorio, `BiometricPrompt`, límites 20/20 MB y sin subir nada al servidor; acción «Importar archivos» en el módulo |
| 11 | PWA: lista, detalle, alta e **interruptor de alertas**; **sin archivos** | 08 | PWA | Mismo flujo que la app sin widgets ni FCM; el interruptor solo con caducidad y `available()`; no guarda, sube ni enseña archivos y la ficha dice que solo se guardan en la app Android |
| 12 | MCP: `documents_list` y `documents_get` (`read`), `documents_create`, `documents_update` y `documents_delete` (`write`), `docs/mcp.md` y catálogo; **sin archivos** | 08 | — (MCP) | El registry cubre las cinco; las `read` con `documents:read`, las `write` con `documents:read_write` y ocultas con `mcp_exposed = read`; `documents_delete` es `optional`; `documents_list` filtra por `category_key`/`group_key` y `documents_get` devuelve la categoría; `documents_create`/`update` la reciben y la validan contra el catálogo y aceptan `alerts_enabled` con las reglas de §7.10; `documents_get` no devuelve el número; las `write` pasan por los mismos casos de uso, con validación, traza, idempotencia y el mismo puente; ninguna tool acepta ni devuelve archivos; el snapshot del catálogo pasa |
| 13 | Adjuntos locales Android: almacén cifrado en `filesDir` (AES-256-GCM por archivo, clave de Keystore ligada a autenticación con timeout 0), índice local cifrado, `BiometricPrompt`, CameraX multi-foto, `ACTION_OPEN_DOCUMENT`, `ContentProvider` para PDF, límites y limpieza de huérfanos | 08 | App: motor local y pruebas; panel/PWA: — | Sin bloqueo de pantalla no se añaden archivos y se avisa; clave de Keystore con `setUserAuthenticationRequired(true)` y `setUserAuthenticationParameters(0, AUTH_BIOMETRIC_STRONG or AUTH_DEVICE_CREDENTIAL)`; `BiometricPrompt` en cada alta y apertura; AES-256-GCM por archivo e índice; archivos solo en `filesDir` sin permisos externos; «Hacer foto» hace una o varias seguidas con contador y descarte y guarda JPEG razonable (≤ 2048 px, 85); «Elegir archivo» con `ACTION_OPEN_DOCUMENT`; tope 20 adjuntos y 20 MB; foto en memoria, PDF por `ContentProvider` `exported=false` sin claro en disco; borrar adjunto/documento borra lo local; huérfanos limpiados al sincronizar y por 404; sin compartir (`ACTION_SEND`); el servidor no recibe bytes ni metadatos |
| 14 | Exportar e importar archivos cifrados y aviso en la migración a otro teléfono | 10, 13 | App: «Exportar archivos» antes del QR, «Importar archivos» en Documentos; panel/PWA: — | Antes del QR de migración, con adjuntos locales se avisa de que no se migran y se ofrece «Exportar archivos»; la exportación pide frase de paso (mínimo 12, con confirmación) y guarda un contenedor cifrado con `ACTION_CREATE_DOCUMENT` donde decida el usuario, nunca por el servidor; la importación (`ACTION_OPEN_DOCUMENT`) pide la frase, descifra, restaura los adjuntos casando por `documentId` tras `BiometricPrompt` e informa de restaurados y de los que no casan sin importarlos; el flujo actual de migración (QR de 60 s y un solo uso, OTP, `signOutAndMigrate`) no cambia; transferencia directa fuera de v1 |
| 15 | Branding (nombre público, color, icono, slug), landing, docs del paquete, demo y auditoría de seguridad | todas | Panel: docs del módulo · App/PWA: — · landing pública | El branding sustituye el `name`, el color y el icono provisionales del manifest y la landing en el mismo PR; la landing solo afirma lo entregado (registro y visibilidad, alertas opt-in en Eventos y archivos cifrados solo en la app Android); auditoría sin altos abiertos; `verify-local.sh` |

**Orden y dependencias.** 02 solo depende de la tarea 01 (D1 y D2 cerradas); 12 necesita la 08. 06 es la tarea
grande del sprint y la única que toca el puerto por los dos lados: si el sprint 27 aterriza el puerto
primero, 01 se reduce a reutilizarlo y solo se añade el lado de documentos (se comprueba al empezar,
no se asume). **13 es el motor local cifrado de adjuntos y se implementa antes de cerrar la 10**, que
lo consume en la pantalla Android; **14** se apoya en 10 y 13; **15** es el cierre y el branding,
última de la tabla. Las tareas 09 (panel), 11 (PWA) y 12 (MCP) no tocan archivos: solo metadatos e
interruptor de alertas.

## 16. Fuera de alcance y backlog

**Fuera de alcance de v1 (revisión 2026-12-20, derogado el enfoque anterior):**

- **Almacenamiento de archivos en el servidor**: cero buckets, cero `supabase.storage`, ninguna
  tabla `document_files`, ninguna ruta `GET /documents/{id}/file` ni de subida. La dependencia de
  storage queda derogada: los archivos locales no esperan a ningún bucket (§2.1).
- **Transferencia directa de archivos entre teléfonos** (Wi-Fi Direct, Bluetooth, NFC, canal local):
  la migración actual mueve solo la sesión y los archivos se exportan e importan cifrados con el
  selector del sistema (§2.1.4).
- **Compartir adjuntos con otras apps** (share sheet, `ACTION_SEND`) o exportarlos a claro.
- **Adjuntos en PWA o panel**: ambas superficies son solo de metadatos.
- **Adjuntos por MCP**: ninguna tool acepta ni devuelve archivos.
- **OCR, escaneo o edición de archivos**: no se lee el número desde una foto ni se recorta o anota.

Al cerrar el sprint, lo que no entre se anota en las notas privadas del propietario (por el
propietario, no por este documento): transferencia directa entre teléfonos, compartir adjuntos, adjuntos en
PWA/panel o MCP, OCR/edición de archivos, motor de recordatorios propio dentro de documentos (la
alternativa que el propietario descartó, reversible solo con su decisión), validación por país del
número, exportación de metadatos enmascarada, pertenencia multi-familia y reconciliación del puente
sin sesión (§7.7). La ventana de aviso del día de la caducidad es una decisión del módulo de
eventos, no de este.

## 17. Decisiones abiertas y recomendaciones

**No queda ninguna decisión de contrato abierta.** D1, D2, D5 y D6 están **cerradas** (abajo, en
decisiones tomadas) y **D4 está cerrada por el propietario** en la revisión 2026-12-20 (§2.1).
Ninguna bloquea el arranque ni la aprobación del diseño.

| # | Decisión | Estado | Recomendación |
|---|---|---|---|
| **D3** | Visibilidad por defecto y audiencia | Recomendación | `household` por defecto, `private` por documento; «cualquier autenticado» = la familia de la instancia. `private` **también** oculta al `admin` (B5). Multi-familia es otro diseño |
| **D4** | Archivos del documento | **Cerrada por el propietario (2026-12-20)** | Solo en la app Android, cifrados en `filesDir` con AES-256-GCM y clave de Keystore ligada a la autenticación del usuario (`BiometricPrompt` en cada alta y acceso); **nunca en el servidor**. Exportar/importar cifrados con frase de paso para migrar de teléfono; transferencia directa fuera de v1 (§2.1, §2.1.4) |
| **D7** | Alcance del demo | Recomendación | Tres documentos ficticios (DNI, ITV y un seguro) con titulares y una renovación, en la demo de la instancia, en la tarea de cierre |

**Decisiones tomadas y reversibles** (no son preguntas abiertas):

- **Sin motor de recordatorios en documentos** (§2.2, §3.2). Revertirla sería añadir un motor con su
  propia decisión escrita.
- **Sin aviso de reserva cuando falta eventos** (§3.4): solo visibilidad.
- **Ninguna mención al módulo de eventos cuando no está** (§3.3, §6.4, §7.5). El dueño lo dijo así:
  «Si el modulo de eventos no esta instalado no debe de salir nada de generar evento asociado en el
  modulo de documentos no?». Se retiró incluso la línea informativa «Sin avisos: instala Eventos»:
  nombraba el módulo y era una invitación a instalarlo.
- **El evento pertenece a quien lo genera y admite participantes** (§3.5, §7.4).
- **D4 cerrada por el propietario (2026-12-20): archivos locales cifrados en Android, nunca en el
  servidor.** El documento puede tener o no caducidad; con caducidad y Eventos disponible hay un
  interruptor de alertas opt-in; los archivos son fotos o ficheros guardados cifrados solo en
  `filesDir` de la app Android con clave de Keystore ligada a la autenticación y `BiometricPrompt`;
  panel y PWA solo metadatos; MCP sin archivos; la migración de sesión no cambia y los archivos se
  exportan e importan cifrados con frase de paso (§2.1, §2.3). Queda derogado el «solo metadatos en
  v1» y la dependencia de storage del servidor.
- **D1 cerrada por el coordinador: `key: "documents"`.** Nombra el esquema `module_documents`, el
  paquete `packages/documents`, los ajustes `documents.*`, los scopes `documents:read` y
  `documents:read_write`, y las rutas `/api/v1/documents`, `/panel/documents` y `/app/documents`; se fija
  en la primera migración y renombrarla es una migración. El `name` `Documents` es provisional: el
  **branding del sprint** decide el nombre público, el color y el icono en la tarea 15, y la
  instancia puede renombrar sin tocar el paquete con `module_registry.public_names`. La URL es
  técnica y no espera al branding (C4).
- **D6 cerrada (K1): la zona horaria es `localization.timezone`.** El ajuste de la instancia
  (`packages/core/src/settings/catalog.ts`, por defecto UTC) decide el día de `days_left`; documentos
  envía `startsAt` como fecha sin hora (`YYYY-MM-DD`) y el adaptador de eventos guarda esa zona en el
  evento de todo el día y deriva su ancla a las 09:00 (§4.6, §7.9). Las 09:00 son el ancla derivada
  del evento, no una hora que documentos envíe. No hay zona propia.
- **D5 reescrita (K7): las proyecciones huérfanas se ocultan en lectura, no se borran.** Desinstalar
  documentos no llama a nadie (K5); el módulo de eventos deja de pintar las proyecciones cuyo
  `moduleKey` ya no está instalado y su widget SQL es el único que puede enseñar una residual, que
  es límite declarado del 27 (§7.8.1).
- **`private` no admite excepción de administración (B5):** el panel usa el mismo servicio y la
  misma regla y tampoco ve un documento `private` ajeno (§4.5, §11.1).
- **Categorías, no un tipo único (dueño):** catálogo cerrado de 10 grupos × 39 categorías (la 1.8.0 añade `personal.card`) sembrado por
  el módulo, categoría obligatoria, `other.other` siempre presente y no borrable; titular y sujeto
  opcional separados; añadir una categoría es una migración (§4.8, §13.1).
- **D2 cerrada por el propietario: MCP de los dos tipos.** Cinco tools con `audience: user`:
  `documents_list` y `documents_get` (`read`, `documents:read`), `documents_create`,
  `documents_update` y `documents_delete` (`write`, `documents:read_write`, con `documents_delete`
  en `exposure: optional`). `documents_get` nunca devuelve el número; las `write` se ocultan con la
  instancia en `read` y pasan por los mismos casos de uso que la API (§10.2).

### 17.1 Notas de contrato (no bloquean el diseño)

1. **`get` está en el puerto y la implementación nula lo rechaza** (K2). `null` solo significa «el
   evento ya no existe» y solo se puede leer con `available()` verdadero; el consumidor nunca borra
   un vínculo por un `null`. Sin `get` no hay reconciliación de lectura, y el sprint 27 implementa la
   lectura y marca la fecha proyectada como de solo lectura en su interfaz (§7.4).
2. **El desinstalador del Core no tiene hook tras el commit** (K5): es un `withTx` sin callback
   posterior ni campo de manifest (`packages/core/src/modules/service.ts`). Desinstalar documentos no
   puede borrar sus proyecciones; se ocultan en lectura y el widget SQL residual queda declarado
   (§7.8.1).
3. **Un job de módulo sí puede notificar.** El SQL de un módulo no puede llamar al puerto, pero sí
   devolver `{ "notices": [...] }` y que el despachador las encole en la misma transacción
   ([`module-system.md` §jobs](../../ai/module-system.md)). Este módulo no lleva job de avisos porque
   **no tiene avisos**, no porque un job no pudiera darlos.

### 17.2 Decisiones del coordinador aplicadas a este diseño

Vinculantes para el 28 y compartidas con el 27:

1. **Lectura en el puerto:** `get(source)` devuelve la vista o `null` **solo con el módulo
   disponible**; la implementación nula rechaza `get` como todo lo demás (K2).
2. **`update` reescribe solo la fecha.** El título se fija en el `create` y desde entonces es del
   evento, igual que los recordatorios.
3. **Empuje al guardar y reconciliación perezosa al leer**: señal `synced_expires_on` distinta de
   `expires_on` (C6), solo con `available()` verdadero, acotada por página y sin job (K2, B4, C6).
4. **La fecha proyectada es de solo lectura en la interfaz de eventos**, con la nota «gestionado por
   Documentos»; el título y los recordatorios se editan allí. Obligación del 27.
5. **Desinstalar documentos no llama a nadie**; las proyecciones se ocultan en lectura (K5, K7).
6. **La implementación nula rechaza todas las operaciones** con `EventLinkError("unavailable")`,
   incluido `get`; el consumidor pregunta `available()` y captura el error para anotar `last_error`
   sin romper el guardado.
7. **`create` fija `title`, `startsAt` y `reminders`; `update` solo `startsAt`.** `source_mismatch`
   cuando `moduleKey`/`recordId` no coinciden; códigos exactamente
   `unavailable | no_access | invalid_input | source_mismatch`, con `unavailable` para la nula.
   **`no_access` está reservado y no lo devuelve el puerto en v1** (K3): la autorización es por
   acceso al módulo, no por audiencia del evento, y cualquier llamante con acceso sincroniza el
   espejo.
8. **`resolveEventLinkPort({ caller, db }): Promise<EventLinkPort>`**, nunca `null`; el `caller` se
   aplica en las comprobaciones y la conexión es la del caso de uso, sin sesión de Postgres por
   usuario (K4). El bloque es **idéntico** en las specs del 27 y del 28.
9. **Atomicidad con `SAVEPOINT`** en la transacción del llamante: un fallo vuelve al savepoint,
   lanza `EventLinkError` y el documento se guarda igual con `last_error`; un error que no sea
   `EventLinkError` se trata como `unavailable` (K4, C3).
10. **Recordatorios solo si su `remind_at` está en el futuro** (B1); sin ninguno, el evento se crea
    sin recordatorios. `startsAt` es `expires_on` como fecha sin hora (`YYYY-MM-DD`); el adaptador la
    guarda como evento de todo el día (`all_day = true` + `starts_on`), con `tz` y ancla derivada a
    las 09:00 de `localization.timezone` (K1); la zona de `days_left` es la misma y el título no lleva
    el nombre del titular (C5).

**Aplicadas en la revisión 2026-12-20 (archivos locales y alertas):**

11. **Caducidad opcional**: `expires_on` sigue siendo nullable; se refuerza en texto y estados: un
    documento sin fecha es válido, no inventa fecha, no ofrece alertas y se lista como «sin
    caducidad» (§5.3, §6.1).
12. **Interruptor de alertas por documento**: `alerts_enabled boolean not null default false`, check
    `alerts_enabled => expires_on is not null`. Solo visible y activable con caducidad y
    `available()`. Encender crea/actualiza el evento enlazado en Eventos (puente `EventLinkPort` y
    recordatorios 60/30/7 filtrados a futuros); apagar o quitar la caducidad llama a `remove(source)`.
    Sin Eventos no se menciona el módulo ni se inventa motor propio (§2.3, §7.10).
13. **Archivos solo en el móvil, nunca en el servidor**: solo la app Android guarda y lee archivos;
    `filesDir` privado, nunca externo ni compartido; AES-256-GCM por archivo con clave de Android
    Keystore ligada a autenticación (`setUserAuthenticationRequired`, `setUserAuthenticationParameters`
    con timeout 0 y `AUTH_BIOMETRIC_STRONG or AUTH_DEVICE_CREDENTIAL`), `BiometricPrompt` en cada
    alta y acceso; sin bloqueo de pantalla no se guardan. Índice local cifrado con el mismo esquema;
    ningún metadato de archivos en el servidor; ninguna ruta acepta bytes; panel y PWA solo
    metadatos; MCP sin archivos (§2.1).
14. **Alta de archivos en Android**: «Hacer foto» con el escáner de documentos de ML Kit (recorte,
    mejora, multi-página y galería; JPEG por página) con caída a CameraX si no está disponible, y
    «Elegir archivo» (`ACTION_OPEN_DOCUMENT`); tope 20 adjuntos por documento y 20 MB por archivo
    (§2.1.2).
15. **Ver y borrar**: foto descifrada en memoria; PDF por `ContentProvider` propio que sirve el flujo
    descifrado sin claro en disco (`exported=false`, permiso temporal); borrar adjunto borra su
    archivo; borrar documento borra sus adjuntos locales; el siguiente pase limpia huérfanos; sin
    compartir con otras apps en v1 (§2.1.2).
16. **Migración a otro teléfono**: la migración actual mueve solo la sesión y no cambia su flujo.
    Antes del QR, si hay adjuntos locales se avisa de que no se migran y se ofrece «Exportar
    archivos» (contenedor cifrado con frase de paso elegida por el usuario, mínimo 12 y confirmación,
    guardado con `ACTION_CREATE_DOCUMENT` donde decida el usuario, nunca por el servidor). En el
    teléfono nuevo, Documentos → «Importar archivos» (`ACTION_OPEN_DOCUMENT`) pide la frase,
    descifra, restaura casando por `documentId` e informa de los que no casan. Transferencia directa
    entre teléfonos fuera de v1 (§2.1.4).
17. **Tareas**: se mantiene la numeración 01–12; se añaden 13 (adjuntos locales Android) y 14
    (exportar/importar y migración) antes de branding, que pasa a 15; dependencias, superficies y
    aceptaciones actualizadas (06 interruptor, 08 campo, 09/11/12 sin archivos, 10 adjuntos) (§15).
18. **Fuera de alcance y derogaciones**: se elimina la dependencia de storage del servidor y el «solo
    metadatos en v1»; quedan fuera de alcance transferencia directa entre teléfonos, compartir
    adjuntos con otras apps, adjuntos en PWA/panel, adjuntos por MCP, OCR y edición de archivos
    (§16).
