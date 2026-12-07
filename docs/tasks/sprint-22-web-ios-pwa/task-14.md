---
id: sprint-22-task-14
titulo: Actualización en vivo con SSE
area: web + core
estado: pendiente
spec: docs/superpowers/specs/2026-12-06-web-ios-pwa-design.md
plan: docs/superpowers/plans/2026-12-06-web-ios-pwa.md
fuente: docs/tasks/sprint-22-web-ios-pwa/README.md
---

**Objetivo:** que OweNo y NotNow se actualicen solos en la web, como en la app, sin meter el token de
sesión en JavaScript.

**Decisión del propietario (2026-12-07):** sí, con SSE, y se queda en el sprint.

**Alcance:** un canal propio `GET /app/api/stream` por pantalla abierta, autenticado por la misma
cookie y resuelto en servidor; el servidor vigila los cambios del recurso que esa pantalla mira y
empuja un evento cuando hay algo nuevo; el cliente revalida con lo que ya existe (`router.refresh()`
o revalidación de la ruta). Nada de websocket ni de cliente Supabase en el navegador.

**Restricciones medidas (Vercel Hobby):** una función puede vivir como máximo **300 s**, así que el
`EventSource` se reconecta cada cinco minutos — comportamiento nativo, sin código. La memoria
provisionada (2 GB por ejecución) cuenta mientras la conexión está abierta, aunque esperar E/S no
cuente como CPU. Por eso el canal **solo se abre con la pantalla visible** y se cierra al pasar a
segundo plano, al navegar fuera o al perder la sesión.

**Interruptor por instancia (decisión del propietario, 2026-12-07):** el vivo se activa o desactiva
desde los ajustes de la instancia, no desde el código. Clave nueva `app.live_updates` (booleana,
apagada por defecto: cada instalación decide si paga ese consumo). Con la clave apagada, `/app` no
abre el canal y se queda con la revalidación al volver el foco; el endpoint responde `404` en vez de
quedarse escuchando. La decisión se toma en servidor: el cliente no puede encenderlo.

**Tests:** el canal exige sesión y responde 401 sin ella; sin la pantalla visible no se abre; un
cambio ajeno llega como evento y refresca; cerrar la pantalla cierra la conexión; una reconexión no
duplica eventos ni pierde el último cambio.

**Hecho cuando:** dos sesiones reales, una en la web y otra en la app, ven el mismo movimiento sin
tocar nada, y el consumo de funciones del día sigue dentro de la cuota gratuita.
