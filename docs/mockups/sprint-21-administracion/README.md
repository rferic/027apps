# Mockup — Administración en la app Android

> **Nota (2026-12-24):** el propietario eligió la dirección **A · Centro de mando** del rediseño
> de Administración y sustituyó la pantalla «Inicio de Administración» (cuatro cifras y atajos) y
> la lista plana de bloques. Lo implementado en la app 0.27.36 está descrito en
> [`docs/design/admin-centro-de-mando.md`](../../design/admin-centro-de-mando.md). Este mockup se
> conserva como referencia histórica del sprint 21.

**Sprint:** 21 · **Spec:** [`2026-12-05-administracion-en-app.md`](../../superpowers/specs/2026-12-05-administracion-en-app.md)
**Estado:** pendiente de aprobación del propietario (puerta del sprint).

## Cómo verlo

Abrir `index.html` en el navegador. Arriba hay un selector de pantallas y un botón para alternar
claro/oscuro. Cada marco mide 390 × 844 (iPhone 14 / Pixel 7 de referencia).

Las **capturas reales** de la app viven en
[`captures-real/`](captures-real/index.html): arriba, una diapositiva por módulo (la portada y sus
ajustes reales); debajo, la sección Administración. Tomadas del emulador con la app debug
ejecutándose contra un servidor local y una sesión `super_admin` real, en claro y oscuro. Su
inventario y el comando de regeneración están en
[`captures-real/README.md`](captures-real/README.md).
[`captures/`](captures/index.html) queda como el juego anterior, renderizado desde Compose por el
test de JVM. Este HTML sigue siendo la fuente de la decisión de diseño; las capturas son la prueba
de lo que la app pinta hoy.

## Inventario

| # | Pantalla | Qué muestra | Por qué así |
|---|---|---|---|
| 1 | Ajustes › entrada | Fila «Administración» con subtítulo | Única entrada; no se añade pestaña a la barra inferior, la navegación de la app no cambia |
| 2 | Inicio de Administración | Salud, cuatro cifras, tres accesos rápidos y las secciones | Responde «¿pasa algo?» en un vistazo; el resto es navegación |
| 3 | Personas | Búsqueda, chips de filtro, tarjetas con estado | Tabla del panel traducida a lista: dato decisivo a la izquierda, estado a la derecha |
| 4 | Ficha de persona | Perfil, rol, módulos, zona de peligro | Cambiar rol es una acción con confirmación, no un desplegable suelto |
| 5 | Invitaciones | Pendientes con acciones en la propia tarjeta | Reenviar/renovar/copiar sin entrar al detalle: es lo que se hace el 90 % de las veces |
| 6 | Módulos | Catálogo con estado, versión y orden | Instalar pide fuente y versión; sin subida de ficheros desde el móvil |
| 7 | Detalle de módulo | Ajustes, tareas ejecutables, entrada admin del módulo | El formulario se pinta desde el descriptor del módulo, igual que en el panel |
| 8 | Claves API | Lista con prefijo, scopes y caducidad | La clave completa se ve una sola vez, en una hoja con copiar |
| 9 | Copias | Estado, historial, backup ahora, simulacro, preparar restauración | Sin restaurar producción: se prepara el destino y el propietario conmuta |
| 10 | Ajustes de la instancia | Seis secciones, «Seguridad» marcada como superadmin | Mismo catálogo y mismos roles mínimos que el panel |
| 11 | Peticiones | Peticiones de invitación con estado y acciones | Es la pantalla del panel: aprobar o rechazar, no un log técnico |
| 12 | Sin permiso | Explicación y salida | Estado real del `403 insufficient_scope` cuando el rol cambia con la sesión abierta |

## Decisiones que este mockup fija

1. **Una sola entrada, en Ajustes.** Sin pestaña nueva: la navegación `Inicio · Módulos · Ajustes`
   no se toca.
2. **Listas, no tablas.** Cada fila del panel se convierte en tarjeta con el dato decisivo.
3. **Formularios por pasos.** Ningún formulario de más de cinco campos en una sola pantalla.
4. **Destructivas en dos pasos** con el nombre escrito a mano; la purga vive dentro de esa hoja.
5. **La clave se muestra una vez** y no se puede releer.
6. **Copias heredan la decisión del sprint 20**: no se restaura producción desde la app.
7. **Ajustes con rol mínimo**: `security` solo `super_admin`.
8. **Estado «sin permiso» explícito**, no una pantalla en blanco ni un crash.

## Qué no cubre, a propósito

- Pantallas admin propias de cada módulo (dependen de `adminScreens`; la 7 solo muestra la entrada).
- Importadores de módulo con subida de ficheros.
- Web para iOS (sprint siguiente).
- Capturas PNG: el HTML navegable es el artefacto de revisión.

## Tokens

Identidad D, los mismos que `docs/mockups/admin-shell.html` y `apps/android/.../ui/theme`:
`background`, `surface`, `muted`, `foreground`, `accent`, `border`, `destructive`, `success`,
`warning`. Contraste AA comprobado en claro y oscuro; ningún hex fuera de la tabla de tokens.
