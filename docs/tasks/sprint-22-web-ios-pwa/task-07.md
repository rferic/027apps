---
id: sprint-22-task-07
titulo: OweNo — miembros y ajustes
area: web
estado: test 2026-12-07 · verificado por el coordinador (69 tests); prueba de datos del worker pendiente de repetir
spec: docs/superpowers/specs/2026-12-06-web-ios-pwa-design.md
plan: docs/superpowers/plans/2026-12-06-web-ios-pwa.md
fuente: docs/tasks/sprint-22-web-ios-pwa/README.md
---

**Objetivo:** administrar una lista de gastos desde la web: quién está, cómo se llama y cómo se
ordena.

**Ficheros:** `apps/admin/src/app/app/owe-no/[id]/members/page.tsx` ·
`apps/admin/src/app/app/owe-no/[id]/settings/page.tsx` · `apps/admin/src/app/app/owe-no/actions.ts` ·
`apps/admin/src/components/app/owe-no/members/`.

**Alcance:** miembros con email bajo el nombre, invitar y revocar, título editable, paleta de emojis
en título y en descripción de gasto, categorías y reordenación por pulsación larga y arrastre con la
tarjeta levantada.

**TDD:** reordenar persiste el orden; el emoji se guarda y se ve en el listado; un miembro sin email
no rompe la fila; revocar impide el acceso pero no borra sus gastos.

**Hecho cuando:** el orden y el título cambiados en la web se ven igual en la app.

**Estado (2026-12-07):** implementado. Rutas reales `/app/owe-no/[id]/members` y
`/app/owe-no/[id]/settings` dentro del grupo `(tabs)`, con la misma cabecera, la barra inferior y el
guard de sesión que la tarea 06. El detalle suma la pestaña «Miembros» y el acceso a ajustes desde la
cabecera; las tres pestañas (Actividad, Saldos, Miembros) siguen el patrón del mockup. No se toca el
import CSV (tarea 08) ni el vivo (tarea 14).

Miembros: una tarjeta de filas de 52 px con avatar de 32, el nombre (con «· You» para quien mira) y
el email de la cuenta debajo; un miembro sin email muestra su estado (activo, invitación pendiente,
sin cuenta) en esa misma línea, así que la fila nunca queda vacía ni rompe. El creador ve «Añadir
persona», que abre una hoja con dos caminos: invitar una cuenta existente (lista de identidades con
búsqueda por nombre o email) o añadir un nombre sin cuenta. Revocar abre una confirmación que avisa
de que los gastos se conservan; el caso de uso se llama con `mode: "ghost"`, de modo que una cuenta
con saldo pendiente queda como miembro ficticio (D29), pierde el acceso y mantiene sus movimientos.

Ajustes: el título es editable solo por el creador (el dominio también lo impone), con la misma
paleta de emojis que la app insertada en el propio nombre; la moneda y el número de miembros son de
solo lectura; debajo, la lista de categorías del grupo y un formulario para crear una.

Categorías en el gasto: búsqueda sin mayúsculas ni acentos, selector con «Sin categoría», y alta
desde la propia hoja; la categoría creada se añade a la lista y queda seleccionada en el mismo gesto.
La descripción del gasto lleva la misma paleta de emojis, insertando en el cursor. El formulario
manda la categoría en `category` y la acción la guarda como `category_id` al crear y al editar.

Reordenación: la lista de grupos se sostiene con pulsación larga (350 ms) y arrastre. La tarjeta se
levanta (`scale`, sombra y borde de acento), sigue al dedo y las filas se intercambian al cruzar su
punto medio; al soltar se guarda una sola vez con `reorderGroups` y `refresh()`. No hay flechas ni
botones de mover; un toque corto sigue abriendo el grupo. Un fallo de guardado se anuncia en la misma
lista.

Datos y mutaciones: todo pasa por los casos de uso de `owe-no` en servidor (`listGroups`,
`listMembers`, `balances`, `listCategories`, `importIdentities`, `reorderGroups`, `renameGroup`,
`addMember`, `removeMember`, `createCategory`) a través de `lib/app/owe-no.ts`; las mutaciones son
acciones de servidor con validación zod y `refresh()`. El navegador no llama a `/api/v1` ni abre
websocket. Los imports del paquete son de tipo cuando solo se necesita el tipo, para no arrastrar el
servicio al cliente.

Tests nuevos: reordenar mueve la tarjeta y persiste la lista completa por la acción (incluido el
rechazo de ids inválidos o repetidos); el título con emoji viaja al caso de uso y el listado lo
pinta; las categorías se filtran sin acentos, la creada se añade y queda seleccionada, y la acción
del gasto manda `category_id`; un miembro sin email se pinta con su estado y no rompe la fila;
revocar llama a `removeMember` con `ghost` y el wrapper conserva ese modo; un saldo pendiente se
explica en la hoja en vez de revocar. En `packages/db-tests` se amplía el caso de `ghost` para
comprobar que la cuenta deja de ver el grupo y el movimiento sigue en el historial.

Cadenas nuevas: 23 en `packages/i18n/catalog.en.json` y sus ocho traducciones (es, ca, it, fr, de,
pt, gl, eu). `pnpm i18n:check` queda en 1388 cadenas y 9 idiomas.

**Verificación (2026-12-07):**

- `pnpm lint`: 0 errores (22 avisos previos del repositorio).
- `pnpm tsc`: correcto en todos los paquetes, incluidas las rutas nuevas.
- `pnpm --filter admin test`: 243 ficheros, 1808 tests en verde.
- `pnpm --filter admin build`: correcto; la tabla de rutas incluye `/app/owe-no/[id]/members` y
  `/app/owe-no/[id]/settings`.
- `pnpm i18n:check`: 1388 cadenas, 9 idiomas.
- `packages/db-tests`: `owe-no-members.test.ts` ejecutado contra el Postgres local de Supabase
  (23 tests en verde), incluida la ampliación de `ghost`: la cuenta pierde el acceso y el gasto
  compartido sigue en el historial. El resto de la suite no se ejecutó (asume base recién reseteada).

**Pendiente:** comprobación en un iPhone real a 390 px (claro y oscuro): pulsación larga y arrastre
con el dedo, altura de la hoja de invitación con el teclado, paleta de emojis y foco; revisión de
accesibilidad del reordenado táctil (la tarea 13 cubre la auditoría completa) y auditoría de
seguridad del DoD.

**Verificación del coordinador (2026-12-07):** 69 tests de OweNo (rutas, componentes y acciones)
ejecutados a mano en verde; sin `fetch` a `/api/v1` desde el navegador. Commit `a950b2b4`.

La prueba de datos del «modo fantasma» (revocar corta el acceso y conserva los gastos) la ejecutó el
worker contra su Postgres local; no la pude reproducir aquí porque `packages/db-tests` necesita
`SUPABASE_DB_URL` y el stack local no está levantado. Queda como verificada por el worker, pendiente
de repetir en la auditoría del cierre.
