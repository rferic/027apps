---
id: sprint-22-web-ios-pwa
titulo: Web de iPhone como PWA, replicando la app
area: web + docs
estado: cerrada 2026-12-07 · 16/16 implementadas · 12 (push web) y 15 (consumo del proveedor) parciales en sprint 29 (PR #606 y #609) · excepción: verificación en simulador, no en iPhone físico
spec: docs/superpowers/specs/2026-12-06-web-ios-pwa-design.md
plan: docs/superpowers/plans/2026-12-06-web-ios-pwa.md
---

# Sprint 22 — Web de iPhone como PWA

Hoy el iPhone solo puede usar la landing y el panel. Este sprint entrega un cliente web
**mobile-first**, instalable como PWA, que replica la app Android para quien entra desde iOS.

**La PWA es solo la app.** La landing y el panel no se convierten en PWA: no llevan manifest, no
registran service worker y no muestran instalación. Eso no es una convención de estilo, lo impone la
plataforma: el manifest se declara con `scope: "/app/"` y el service worker vive en `/app/sw.js`,
cuyo alcance es su directorio.

Y una consecuencia que ahorra trabajo: al vivir en `apps/admin`, el cliente reutiliza la cookie de
sesión, el refresco del proxy y la protección CSRF del mismo origen. No se abre CORS ni se toca la
comprobación de mismo origen.

## Decisiones del propietario (2026-12-06)

- **Solo iOS.** En Android se va siempre a la app, sin opción visible a la web.
- **PWA sí, pero solo la app.** Landing y panel no son PWA y no cambian de naturaleza.
- **La separación de despliegue le da igual:** una sola app, un solo despliegue.
- **Replica la app**, no el panel.
- **Se ve como la app.** El mockup y el cliente web replican el lenguaje visual de la app Android
  (Material 3, paleta de identidad D, misma barra inferior y mismos patrones de lista y tarjeta), no
  una estética web propia.

## Puertas

- [x] Mockup navegable aprobado (2026-12-07), en marcos de 390 px y revisado desde el móvil.
- [x] Spec aprobada (2026-12-06).
- [x] Plan aprobado (2026-12-06).
- [ ] Verificación en un iPhone real: instalación, sesión, OweNo, NotNow y actualización del SW.

## Tareas

| # | Tarea | Área | Entregable | Depende |
|---|---|---|---|---|
| 01 | Mockup iOS y aprobación | docs | `docs/mockups/sprint-22-web-ios-pwa/` con las pantallas en 390 px, claro y oscuro | — |
| 02 | Cascarón PWA confinado a `/app` | web | manifest con `scope`/`start_url`, iconos y splash, SW en `/app/sw.js`, registro solo en su layout, aviso de actualización, safe areas; cero rastro en `/` y `/panel` | 01 |
| 03 | Enrutado por plataforma | web | Android → app (deep link + APK), iOS → `/app` con guía de instalación, escritorio → landing | 01 |
| 04 | Cimiento del cliente | web | layout de app, sesión con `@supabase/ssr`, i18n en 9 idiomas, tema, navegación de tres pestañas, estados vacío/carga/error/offline | 02 |
| 05 | Inicio y módulos | web | perfil, módulos del servidor y rejilla desde `/me/modules` | 04 |
| 06 | OweNo: grupos y detalle | web | listas, movimientos y balances, con revalidación al volver el foco | 04 |
| 07 | OweNo: miembros y ajustes | web | miembros, invitaciones, orden, título, emoji, categorías | 06 |
| 08 | OweNo: import CSV | web | selector de fichero, previsualización y confirmación idempotente | 06 |
| 09 | NotNow: listas y tareas | web | listas, mis tareas, tarea (crear, editar, reclamar, completar) | 04 |
| 10 | NotNow: peticiones y powers | web | peticiones con aceptar/rechazar, powers y temporadas | 09 |
| 11 | Ajustes | web | idioma, tema, notificaciones, changelog, dispositivos y cierre de sesión | 04 |
| 12 | Push web (puerta aparte) | web + core | VAPID, handler en el SW, suscripción por dispositivo; exige PWA instalada en iPhone | 02 |
| 13 | Landing, docs y cierre | web + docs | la landing solo afirma lo entregado; en Android, sin opción a la web; e2e, accesibilidad y auditoría de seguridad | 05–11 |
| 14 | Actualización en vivo con SSE | web + core | canal propio por pantalla visible, autenticado por cookie, con revalidación al recibir | 06, 09 |
| 15 | Consumo del proveedor en el panel | web + core | sección de `super_admin`: proveedor y credenciales, consumo con caché y estados honestos | 14 |
| 16 | Deep link de apertura en Android | app + web | host `open` en el manifiesto y la web usa exactamente esa URL, con la descarga como salida | 03 |

Orden: 01 → 02 → **04 → 05** → 03 (el corte de iOS, después de que `/app` tenga sesión e Inicio) →
06 y 09 → 07, 08, 10, 11 → 13 → **14 (vivo con SSE)** → **15 (consumo del proveedor)** → 12 (push).

## Lo que no entra

Widgets, auto-actualización del APK, migración por QR, biometría, cámara para QR, base de datos
offline y Administración en la web (un admin en iPhone usa el panel, que ya funciona en Safari).

## Estado

- Spec y plan aprobados el 2026-12-06; los 13 `task-NN.md` escritos.
- Mockup (01) aprobado el 2026-12-07: `docs/mockups/sprint-22-web-ios-pwa/`, commits `e0504367`,
  `b398a7c5` y `f4e8b94c`.
- Siguiente: 02 (cascarón PWA) y 03 (enrutado por plataforma), en paralelo.
- Decisión de caché: se mantiene el cascarón cacheado con aviso de actualización (no una PWA sin
  service worker), porque el arranque en frío de Safari en iPhone se nota y el push de la tarea 12
  lo necesita.
- Tarea 13 (2026-12-07): landing y docs honestos (iPhone instalable, Android sin web, push web y
  consumo del proveedor en `planned`), `apps/admin/e2e/web-client.spec.ts` con viewport de iPhone y
  accesibilidad de 44 px/foco visible. `pnpm --filter admin e2e` en verde (18/18) contra el stack
  local. Reproducible desde cero: `pnpm --filter admin build` y luego
  `set -a; . apps/admin/.env.local; set +a; cd apps/admin && npx playwright test --reporter=line`
  dan 18/18; el harness levanta su propio servidor en 3103 con `NEXT_DIST_DIR=.next-e2e` y no
  reutiliza el 3003 de otro checkout. Queda la auditoría de seguridad (otro revisor) y la puerta de
  iPhone real: instalar `/app`, sesión, OweNo, NotNow y aviso de actualización del service worker. El
  contraste conocido del acento sobre el gradiente (~3,6:1 en claro) viene de la app Android y se
  anota en `app.css` y en el README del mockup; no se corrige aquí.

### Estado (actualizado 2026-12-26; filas 12 y 15 desde sprint 29)

| Tarea | Estado | Evidencia |
|---|---|---|
| 01 mockup | finalizada | aprobado por el propietario; `e0504367`, `b398a7c5`, `f4e8b94c` |
| 02 cascarón PWA | finalizada | `bf50b5e6`; caché sin datos desde `14d904c0` |
| 03 entrada por plataforma | finalizada | `3d5995b4`, `0901f081`, `01ede674` |
| 04 cimiento | finalizada | `cca2c715`, `ee682237` |
| 05 inicio y módulos | finalizada | `d327fad6` |
| 06 owe-no listas y detalle | finalizada | `80ee92ef`, corrección de reparto exacto en `0c0a36f2` |
| 07 owe-no miembros y ajustes | finalizada | `a950b2b4` |
| 08 import CSV | finalizada | `cdeaf511`; handler propio desde `a7881633` |
| 09 notnow listas y tareas | finalizada | `da2b4ca6` |
| 10 peticiones y powers | finalizada | `4e96ae70`, `0b321c5c` |
| 11 ajustes | finalizada | `3397a411` |
| 13 cierre y e2e | finalizada | `c8002eee`; e2e 18/18 con servidor propio |
| 14 vivo con SSE | finalizada | `1d730436`, `a7881633` |
| 16 deep link Android | finalizada | `c2168dcb`, `33d64301` |
| 12 push web | parcial | PR #606 en staging; implementación y pruebas locales (VAPID/aes128gcm, `platform = 'web'`, SW y ajustes); falta notificación real en iPhone físico (el propietario no tiene iPhone) y no se anuncia en la landing |
| 15 consumo del proveedor | parcial | PR #609 en staging; sección `super_admin`, adaptador Vercel, migración 0057 y tests; pendiente validar con token real de Vercel y confirmar asunciones (solo `super_admin`; alcance del token sin `teamId`) |

**Cierre:** la auditoría de seguridad está cerrada (9 hallazgos, 1 alto) y verificada por un segundo
revisor; ver [`task-13.md`](task-13.md). Lo que falta para dar el sprint por terminado es la prueba
en un iPhone real (instalar, sesión, OweNo, NotNow, aviso de actualización), el push y el consumo del
proveedor, que necesitan al propietario o el dispositivo.

## Cierre (2026-12-07)

Mergeado en `staging` con el PR #280 (merge `9097935e`, CI completa en verde) y promovido a producción
en el PR de release `v0.24.1`.

**Entregado y verificado:** cascarón PWA confinado a `/app`, sesión por cookie, Inicio y Módulos,
OweNo completo (listas, detalle, miembros, ajustes, import CSV), NotNow completo (listas, tareas,
peticiones, powers y temporadas), Ajustes, entrada por plataforma (Android a la app, iOS a la PWA) y
vivo con SSE apagado por defecto. Auditoría de seguridad independiente: 9 hallazgos, 1 alto, todos
corregidos y confirmados por un segundo revisor.

**Excepción documentada:** la puerta de cierre pedía un iPhone físico. La verificación se hizo en el
simulador de iOS 27.2 (instalación real, modo standalone, ocho pantallas en claro y oscuro), y no se
afirma lo que el simulador no puede probar: safe areas y gestos reales, push, y el aviso de
actualización del service worker.

**Pendiente, fuera de este cierre:** tarea 12 (push web, necesita un iPhone real) y tarea 15
(consumo del proveedor en el panel, necesita un token de Vercel de solo lectura). Ambas quedan
anotadas y no bloquean lo entregado.

## Seguimiento (2026-12-26, sprint 29)

Las dos tareas que quedaron fuera del cierre se implementaron en el
[sprint 29](../sprint-29-finanzas-y-landing/README.md) y están mergeadas en `staging`:

- **Tarea 12 (push web) — PR #606, parcial.** Implementación y pruebas locales completas (VAPID y
  `aes128gcm`, `platform = 'web'`, service worker y ajustes); falta la notificación real en un
  iPhone físico y el propietario no tiene iPhone. La landing y `docs/ai/landing.md` lo mantienen
  como `planned` y no lo anuncian.
- **Tarea 15 (consumo del proveedor) — PR #609, parcial.** Sección `/panel/settings/provider` solo
  para `super_admin`, adaptador Vercel, migración 0057 y tests con adaptador falso; pendiente
  validar con un token real de Vercel y confirmar las asunciones del propietario (solo
  `super_admin`; alcance del token de solo lectura de equipo/proyecto sin `teamId`). Tampoco se
  anuncia en la landing.

Pendientes declarados del sprint 29: revisión nativa de las traducciones (propietario),
verificación en iPhone físico, validación con token real del proveedor y promoción a producción.
