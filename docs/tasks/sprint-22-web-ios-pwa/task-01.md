---
id: sprint-22-task-01
titulo: Mockup iOS y aprobación
area: docs
estado: finalizada 2026-12-07 · mockup aprobado por el propietario
spec: docs/superpowers/specs/2026-12-06-web-ios-pwa-design.md
plan: docs/superpowers/plans/2026-12-06-web-ios-pwa.md
fuente: docs/tasks/sprint-22-web-ios-pwa/README.md
---

**Objetivo:** dejar aprobado el aspecto y la navegación del cliente web antes de escribir Compose
ni React.

**Alcance:** mockup HTML+JS navegable en `docs/mockups/sprint-22-web-ios-pwa/`, con marcos de
390 px, claro y oscuro y tokens de `apps/admin/tokens.json`, siguiendo la convención de
`sprint-21-administracion`. **El aspecto replica la app Android**, no una web propia: se parte de
`apps/android/.../ui/theme/{Tokens.kt,Theme.kt}` y de las pantallas de `ui/screens/`, y se traslada
su Material 3 (barra inferior de tres pestañas, radios, densidad, jerarquía tipográfica, tarjetas y
chips). Lo que no se pueda trasladar se anota en el `README.md`, no se sustituye por un equivalente
que desentone. Pantallas mínimas: Inicio · Módulos · OweNo (lista y detalle) · NotNow (listas y
tarea) · Ajustes · guía de instalación en Safari · sin red · vacío. Con `README.md` de inventario.

**Hecho cuando:** el propietario aprueba por escrito, revisándolo desde el móvil, y el inventario
coincide con la tabla de tareas.

**Puerta:** sin aprobación no se escribe código de producto.

**Cierre (2026-12-07):** aprobado por el propietario. Tres pasadas: `e0504367` (primera entrega),
`b398a7c5` (lenguaje visual de Compose: radios 16/14/12/10, alturas de línea 20/18/16/14/26, barra
M3 con indicador) y `f4e8b94c` (FAB de Inicio con su hoja de acciones). 15 superficies de revisión
en 390×844, claro y oscuro, revisadas desde el móvil por red local. Pendiente conocido y anotado en
el README del mockup: el acento sobre el lavado del gradiente baja a ~3,6:1 en claro, y eso viene de
la app.
