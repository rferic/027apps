# Plan — Web de iPhone como PWA (sprint 22)

**Fecha:** 2026-12-06
**Spec:** [`2026-12-06-web-ios-pwa-design.md`](../specs/2026-12-06-web-ios-pwa-design.md)
**Sprint:** [`sprint-22-web-ios-pwa`](../../tasks/sprint-22-web-ios-pwa/README.md)
**Rama:** `sprint/22-web-ios-pwa`

## Forma del sprint

```
01 mockup ──► [PUERTA: aprobación del propietario]
                    │
        ┌───────────┴───────────┐
        ▼                       ▼
  02 cascarón PWA         03 enrutado por plataforma
        └───────────┬───────────┘
                    ▼
              04 cimiento del cliente
                    │
        ┌───────────┼───────────┐
        ▼           ▼           ▼
   05 inicio   06 owe-no   09 notnow
        │           │           │
        │     07 miembros   10 peticiones
        │     08 import      y powers
        └───────────┼───────────┘
                    ▼
              11 ajustes
                    ▼
         13 landing, docs y cierre
                    ▼
       12 push web (puerta aparte)
```

## Reglas transversales

**La PWA está confinada a `/app`.** Manifest con `scope: "/app/"`, `start_url: "/app"`, `id:
"/app/"`, declarado solo en el layout de `/app`. Service worker servido en `/app/sw.js` (su alcance
es su directorio) y registrado solo desde ese layout. Ni `/`, ni `/panel`, ni `/invite` llevan
manifest ni registran nada. Esta regla se prueba, no se supone: un test comprueba que `/` y
`/panel` no emiten `<link rel="manifest">`.

**Los datos van por servidor, no por `/api/v1` desde el navegador.** Componentes de servidor y
acciones de servidor llaman a la capa de casos de uso, igual que el panel. `/api/v1` sigue siendo el
contrato de la app Android y de terceros; el cliente web no necesita CORS ni un token en
JavaScript. Esto también evita duplicar la lógica de permisos: el door y el guard ya resuelven rol y
scopes en servidor.

**Una pantalla, un módulo.** Cada pantalla de módulo se escribe en su carpeta, sin importar
componentes del panel ni de la landing. Si algo se comparte, se comparte desde `packages/`.

**i18n obligatorio.** Toda cadena nueva entra en `packages/i18n` en los nueve idiomas; `pnpm
i18n:check` es puerta de cada tarea, no del cierre.

**Móvil de verdad.** Objetivos táctiles de 44 px como mínimo, `100dvh`, `env(safe-area-inset-*)`,
sin scroll horizontal a 390 px, foco visible y contraste AA. Las capturas se revisan en marcos de
390 px porque el propietario revisa desde el móvil.

**TDD.** Las tareas de UI llevan test de componente o de servidor según lo que se pueda afirmar sin
navegador; el flujo completo se cubre con Playwright en la tarea 13.

## Fase 0 — Diseño (tarea 01)

Mockup HTML+JS navegable en `docs/mockups/sprint-22-web-ios-pwa/`, con la convención de
`sprint-21-administracion`: marcos de 390 px, tokens de `apps/admin/tokens.json`, claro y oscuro, e
inventario en un `README.md`.

Pantallas mínimas: Inicio · Módulos · OweNo (lista y detalle) · NotNow (listas y tarea) · Ajustes ·
guía de instalación en Safari · estado sin red · estado vacío.

**Regla de la puerta:** cambios sobre el HTML y nueva aprobación. No se escribe código de producto
hasta que haya aprobación escrita.

## Fase 1 — Cascarón y entrada (tareas 02 y 03)

**02.** Manifest dinámico con `scope` y `start_url`, iconos y splash, `apple-mobile-web-app-*`,
service worker en `/app/sw.js` con caché versionada del cascarón, aviso de actualización y
`offline.html` propio. Nada de caché para `/api`, `/panel` ni `/`.

**03.** Detección de plataforma en `/`: Android ofrece la app (deep link `zero27apps` + descarga),
iOS lleva a `/app` con guía de instalación, escritorio se queda en la landing. Se reutiliza
`invite-variant.ts`; no se añade librería.

**Orden corregido (2026-12-07):** la 02 y la 03 no van en paralelo. La 03 es un corte visible para
todo iOS: si `/` manda a `/app` antes de que el cliente tenga sesión e Inicio, la landing queda
inservible para quien entra desde iPhone. La 03 se hace **después de la 04 y la 05**, cuando `/app`
ya es un destino que no avergüenza. La 02 sí es independiente y va primero.

## Fase 2 — Cimiento (tarea 04)

Layout de app con tres pestañas, sesión por cookie con `@supabase/ssr`, resolución de idioma y tema,
estados de carga, vacío, error y sin red, y navegación con historial del navegador (botón atrás
incluido). Sin pantallas de negocio.

## Fase 3 — Paridad (tareas 05 a 11)

Una tarea por bloque, con su código, sus tests y su documentación. Se pueden paralelizar por
pantallas porque cada una escribe ficheros distintos bajo `src/app/app/`.

| Bloque | Endpoints/casos que consume |
|---|---|
| Inicio y módulos | `/me`, `/me/dashboard`, `/me/modules` |
| OweNo | `owe-no/groups`, `groups/[id]`, `expenses`, `balances` (sin websocket: se revalida al volver el foco y tras cada mutación) |
| OweNo miembros y ajustes | `members`, `invitations`, `settings`, orden y título |
| OweNo import | `import` con previsualización y confirmación idempotente |
| NotNow | `todo/groups`, `todo/tasks`, `todo/my-tasks` |
| NotNow peticiones y powers | `todo/requests`, `power`, `seasons`, `season/close` |
| Ajustes | perfil, preferencias, notificaciones, dispositivos, changelog |

## Fase 4 — Cierre (tarea 13)

Landing y documentación solo afirman lo entregado: en Android no hay opción visible a la web, y la
web de iPhone se presenta como app instalable. E2E de Playwright con viewport de iPhone, revisión de
accesibilidad y auditoría de seguridad (cookie, CSRF, CSP con el SW y el manifest).

## Fase 5 — Push (tarea 12, puerta aparte)

VAPID, handler `push` en el SW y suscripción por dispositivo. No bloquea la paridad: en iOS solo
funciona con la PWA instalada y el permiso concedido después. Se entrega con verificación en iPhone
real o no se afirma.

## Fase 6 — Vivo con SSE (tarea 14)

El propietario pidió actualización en vivo (2026-12-07). Se hace con un canal SSE propio,
autenticado por la misma cookie y resuelto en servidor, nunca con el cliente de Supabase en el
navegador. Dos límites medidos en Vercel Hobby mandan en el diseño: la función vive como máximo
**300 s** por invocación, así que el `EventSource` reconecta por su cuenta cada cinco minutos, y la
memoria provisionada (2 GB) cuenta mientras la conexión está abierta aunque esperar E/S no cuente
como CPU. Por eso el canal solo se abre con la pantalla visible y se cierra al pasar a segundo plano
o al salir. La 14 va después de 06 y 09, que son las pantallas que lo consumen.

## Fase 7 — Consumo del proveedor (tarea 15)

Después del vivo, y solo después: el propietario quiere ver el gasto real del servidor y decidir con
datos si mantiene `app.live_updates` encendido. Va en `/panel/settings`, solo para `super_admin`, con
proveedor y credenciales configurables desde el panel. Antes de escribir gráficas hay una llamada de
verificación con un token real: si el plan no devuelve uso útil, la tarea se replantea. Detalle y
decisiones en [`task-15.md`](../../tasks/sprint-22-web-ios-pwa/task-15.md).

## Verificación

```bash
pnpm lint
pnpm tsc
pnpm test
pnpm i18n:check
pnpm --filter admin build
pnpm --filter admin e2e
```

Y a mano, en un iPhone real: instalar desde `/app`, cerrar y abrir en modo standalone, iniciar
sesión, entrar en OweNo y NotNow, publicar un cambio para ver el aviso de actualización, y
comprobar que `/` y `/panel` en Safari siguen siendo páginas normales sin instalación.
