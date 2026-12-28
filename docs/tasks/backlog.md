# Backlog — trabajo anotado y no planificado

Ideas y mejoras aceptadas por el propietario que **no** entran en el sprint en curso. Cada entrada
dice qué se quiere, por qué, qué decisiones faltan y qué toca (app, servidor o panel). Cuando una
entrada entra en un sprint se convierte en `docs/tasks/sprint-NN-<slug>/task-MM.md` y se borra de
aquí.

La tabla es el índice; debajo está la ficha breve de cada idea, en el mismo orden.

| # | Título | Área | Anotado |
|---|---|---|---|
| 1 | Rutinas («Routines») | app + panel + servidor | 2026-12-28 |
| 2 | Chatbot que consume el propio MCP | app + panel + servidor | 2026-12-28 |
| 3 | Categorías de usuarios (visibilidad entre usuarios) | servidor + app + panel | 2026-12-28 |
| 4 | Búsqueda global | app + panel | 2026-12-28 |
| 5 | Bandeja de avisos / notificaciones unificadas | app + PWA | 2026-12-28 |
| 6 | Presupuestos con aviso push (Finanzas) | servidor + app | 2026-12-28 |
| 7 | Exportar/importar datos por módulo | app + panel + servidor | 2026-12-28 |
| 8 | Recordatorios por ubicación (geofencing) | app (Android) | 2026-12-28 |
| 9 | Segunda copia de backups | infra (servidor) | 2026-12-28 |
| 10 | Papeles: pulir selects de filtros (Android) | app (Android) | 2026-12-28 |
| 11 | OweNo: saldo restante en grupos de 3+ | app (Android) | 2026-12-28 |

## 1. Rutinas («Routines»)

**Qué se quiere.** Un módulo nuevo para controlar rutinas diarias con aviso/alarma: por ejemplo, la
medicación de un bebé o cosas que hay que hacer a diario y no olvidar. Cada rutina tiene hora (cada
día por defecto, pero se pueden quitar días de la semana), un fin opcional (¿jornada o duración?),
categoría y alarma. La alarma: ver si se puede configurar el sonido/pantalla y cómo apagarla; al
sonar debe poder apagarse y marcar la rutina como realizada o no realizada. Las rutinas se pueden
compartir con personas, como en otros módulos.

**Por qué.** Para no olvidar lo que hay que hacer a diario, como la medicación de un bebé.

**Decisiones a tomar.** Si los avisos reutilizan el sistema de notificaciones de Fechas o si
Rutinas tiene uno propio. Cómo se configura el sonido/pantalla de la alarma y cómo se apaga. Qué
significa el fin de la rutina (¿jornada o duración?).

**Qué toca.** Módulo nuevo (Android, panel, PWA, API y MCP) y avisos.

## 2. Chatbot que consume el propio MCP

**Qué se quiere.** En la app (Android, PWA y panel), una conversación que interactúe con todos los
módulos usando el servidor MCP/API interno (crear tareas, consultar gastos, eventos, documentos,
rutinas…), con los permisos del usuario.

**Por qué.** Operar con todos los módulos desde una única conversación.

**Decisiones a tomar.** Proveedor de IA y conectores (ya existen conectores de IA del Core);
alcance de permisos/escrituras; historial; confirmaciones de acciones destructivas; dónde vive (app,
PWA o panel); coste.

**Qué toca.** App/PWA/panel (según dónde viva), servidor (MCP/API) y conectores de IA del Core.

## 3. Categorías de usuarios (visibilidad entre usuarios)

**Qué se quiere.** Que cada usuario pueda tener N categorías (etiquetas) y solo vea a los usuarios
de las categorías que comparte; el resto de usuarios «dejarían de existir» para él (en listados,
selectores, al compartir, notificaciones…). Cuidado con admins y superadmins: actúan como
administradores (deberían seguir viendo todo en Administración) y como usuarios normales (donde
aplicaría el filtro). Por defecto, los usuarios existentes tendrían una categoría «All» que hace que
todos se vean.

**Por qué.** Limitar qué usuarios se ven entre sí dentro de la instancia.

**Decisiones a tomar.** Quién asigna las categorías; modelos de pertenencia; si aplica a módulos
concretos o es global.

**Qué toca.** Servidor (RLS de todas las tablas, MCP/API, invitaciones —quién puede invitar a
quién—, formas de registro, búsquedas, selectores y notificaciones), app y panel. Revisar el impacto
y validar muy bien.

## 4. Búsqueda global

**Qué se quiere.** Un buscador único en la app y el panel que busque a la vez en NotNow, OweNo,
Finanzas, Fechas, Papeles y Rutinas, respetando los permisos por módulo.

**Por qué.** Encontrar cualquier dato desde un solo sitio, sin entrar módulo a módulo.

**Decisiones a tomar.** Ninguna anotada.

**Qué toca.** App y panel; candidato barato apoyado en la API/MCP existentes.

## 5. Bandeja de avisos / notificaciones unificadas

**Qué se quiere.** Un único sitio (app y PWA) con los recordatorios próximos o caídos de Fechas,
Papeles y Rutinas, con opción de marcarlos como leídos.

**Por qué.** Unificar en un solo sitio los avisos que hoy viven en cada módulo.

**Decisiones a tomar.** Ninguna anotada.

**Qué toca.** App y PWA. Complementa a Rutinas y al push web.

## 6. Presupuestos con aviso push (Finanzas)

**Qué se quiere.** Llevar también como notificación los avisos de presupuesto al 80 % y al 100 % de
Finanzas, que hoy se ven en la UI.

**Por qué.** Hoy los avisos 80 %/100 % solo se ven en la UI; se quieren llevar también como
notificación.

**Decisiones a tomar.** Ninguna anotada.

**Qué toca.** Finanzas, reutilizando el sistema de avisos.

## 7. Exportar/importar datos por módulo

**Qué se quiere.** Exportar e importar los datos del usuario (no los del propietario) por módulo, en
CSV/JSON: un grupo de OweNo, movimientos de Finanzas, eventos de Fechas, documentos, etc., para
migrar o para salir/entrar.

**Por qué.** Tener una copia de seguridad de los datos del usuario y poder migrarlos o salir y
entrar con ellos.

**Decisiones a tomar.** Ninguna anotada.

**Qué toca.** App, panel y servidor. Parte ya existe: la exportación de Papeles en Android.

## 8. Recordatorios por ubicación (geofencing)

**Qué se quiere.** Recordatorios del tipo «al llegar a X, avísame de…» para NotNow y Rutinas.

**Por qué.** Que un recordatorio salte al llegar a un sitio.

**Decisiones a tomar.** Permisos de ubicación en Android; privacidad; batería. Posible sprint
propio.

**Qué toca.** App (Android): NotNow y Rutinas.

## 9. Segunda copia de backups

**Qué se quiere.** Hacer la segunda copia que quedó como excepción del
[sprint 20](sprint-20-backups/README.md): una copia adicional fuera del proveedor actual o una
verificación periódica de la restauración.

**Por qué.** Es la excepción pendiente del cierre del sprint 20.

**Decisiones a tomar.** Elegir entre copia adicional fuera del proveedor actual o verificación
periódica de la restauración.

**Qué toca.** Infraestructura (backups).

## 10. Papeles: pulir selects de filtros (Android)

**Qué se quiere.** Resolver las observaciones menores de QA en los selects de filtros de Papeles:
la semántica de la fila «Todas las categorías» en TalkBack (rol `selected`), la etiqueta fuera del
área clicable de `AppSelectField` y el posible desalineado de los dos selects en fila.

**Por qué.** Observaciones menores de QA.

**Decisiones a tomar.** Ninguna anotada.

**Qué toca.** App (Android): filtros de Papeles.

## 11. OweNo: saldo restante en grupos de 3+

**Qué se quiere.** Revisar la segunda línea de las liquidaciones, que muestra el neto global de la
pareja: puede dar 0 tras un pago parcial o cuando hay saldo sin deuda directa entre la pareja.
Revisar la semántica en grupos de más de 2 personas.

**Por qué.** El saldo restante puede mostrar 0 aunque quede saldo, y en grupos de 3+ la semántica no
está clara.

**Decisiones a tomar.** Qué debe representar la segunda línea en grupos de más de 2 personas.

**Qué toca.** App (Android): OweNo, liquidaciones.
