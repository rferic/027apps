---
id: sprint-22-task-01
titulo: Mockup iOS y aprobación
area: docs
estado: pendiente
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
