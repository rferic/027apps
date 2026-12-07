---
id: sprint-22-task-15
titulo: Consumo del proveedor en el panel
area: web + core
estado: pendiente · preparada, no empezada
spec: docs/superpowers/specs/2026-12-06-web-ios-pwa-design.md
plan: docs/superpowers/plans/2026-12-06-web-ios-pwa.md
fuente: docs/tasks/sprint-22-web-ios-pwa/README.md
---

**Objetivo:** que el propietario de la instancia vea en el panel cuánto consume el servidor —y con
eso decida si deja el vivo de la tarea 14 encendido— con el proveedor y sus credenciales
configurables desde el panel, sin tocar código.

**Por qué ahora.** El vivo con SSE gasta tiempo de función: 300 s por conexión y memoria provisionada
mientras dura. Hoy esa decisión se toma a ciegas. Sin datos, el interruptor `app.live_updates` es una
apuesta.

**Alcance.**

- Sección nueva en `/panel/settings`, visible solo para `super_admin`, con tres partes: estado (qué
  proveedor está configurado, si responde y cuándo se leyó), credenciales y gráficas.
- Adaptador de proveedor con una sola implementación: **Vercel**. La interfaz existe para que la
  instancia que no vive en Vercel no quede sin salida; no se escriben adaptadores que nadie usa.
- Datos: `GET /v1/billing/charges` (FOCUS v1.3, por día, hasta un año) y la API de observabilidad
  para las métricas que el plan exponga. Se guarda una caché de la última lectura para no golpear la
  API en cada visita y se muestra su antigüedad.
- Estados obligatorios: sin credenciales, credenciales inválidas, plan sin facturación (Hobby), sin
  datos en el rango y error del proveedor. Los cuatro se ven distintos y dicen qué hacer.

**Decisiones que tomo yo (revisables en la revisión de la tarea).**

1. **El token vive cifrado en la base de datos**, no en una variable de entorno: se configura desde
   el panel, que es lo que se ha pedido, y una variable de entorno no se puede cambiar desde ahí.
   Cifrado AES-GCM con clave en `PROVIDER_TOKEN_KEY` (entorno); sin la clave, la sección no escribe
   nada y lo dice.
2. **Token de solo lectura**, y el panel comprueba el alcance al guardarlo con una llamada real: no
   se acepta un token que no responda.
3. **Nunca se devuelve el token al cliente**, ni enmascarado: solo se muestra el sufijo y la fecha
   del último cambio, con quién lo cambió.
4. En Hobby no hay cargos: si la API devuelve vacío, la pantalla lo dice y muestra métricas de uso
   en lugar de una gráfica de euros a cero, que sería mentira.

**Decisiones pendientes del propietario.**

- Si el alcance mínimo del token le vale con rol de lectura de equipo, o prefiere un token de
  proyecto.
- Si quiere la sección en `super_admin` (mi propuesta) o solo en el propietario de la instancia.

**Antes de escribir código:** una llamada real con un token válido para saber qué devuelve el plan
Hobby de verdad. Si no devuelve nada útil, la tarea se replantea antes de construir gráficas vacías.

**Tests:** sin credenciales, la sección pide configurarlas y no llama al proveedor; un token inválido
no se guarda; la respuesta se cachea con su antigüedad; Hobby muestra «sin facturación» y no una
gráfica a cero; solo `super_admin` entra; el token nunca aparece en la respuesta ni en los logs.

**Hecho cuando:** el propietario ve en el panel el consumo del día y decide con eso si el vivo sigue
encendido, sin salir de la app.
