# Retención de Papers tras borrar un usuario (D16 / F-04)

**Tipo:** nota de decisión para el propietario.
**Estado:** decidida e implementada — **opción B**: borrado real en la purga del
usuario.
**Base:** auditoría v2 §F-04/D16, `docs/tasks/sprint-28-documentos/spec.md` §8.3,
`packages/papers/docs/api.md` y `packages/papers/sql/002-renewals.sql`,
`007-owner-only.sql`, `011-alert-days.sql`.

## Qué se guarda y qué se borra hoy

Todo el módulo vive en el esquema `module_papers`:

- `papers`: título, sujeto/titular, categoría, emisor, `number_last4`, fechas de emisión y
  caducidad, estado, `archived_at`, `alerts_enabled`, `alert_days`, `owner_id`, `created_by`,
  `updated_by` y marcas de tiempo.
- `paper_numbers`: el **número completo** (dato más sensible; RLS sin política para
  `authenticated`, solo `service_role` lo lee para el revelado explícito).
- `paper_renewals`: historial de ciclos (fechas, `number_last4`, actor).
- `paper_event_links`: vínculo con Events (fechas sincronizadas, baja pendiente, último error).

Al ejecutar `DELETE /api/v1/users/{id}/purge` (borrado físico de un perfil desactivado), el
pre-purge del Core ejecuta dentro de la misma transacción y **antes** de borrar `auth.users`
el hook `purgeUserPapers` del módulo Papers (`packages/papers/src/purge.ts`,
exportado como `@027apps/papers/purge.js`). La purga:

1. **Borra los documentos del usuario** (`owner_id = id`, incluidos los archivados, y filas
   huérfanas sin `owner_id` cuyo `created_by` es el usuario). La FK en cascada elimina sus
   `paper_numbers` y `paper_renewals`.
2. **Resuelve los vínculos con Events** (`paper_event_links` de sus documentos y bajas
   pendientes huérfanas creadas por el usuario): llama a `remove(source)` en el puerto de
   Events por cada vínculo, la misma operación que usa `deleteDocument`, y después borra las
   filas de vínculo. El evento de origen en Dates se borra físicamente y libera su terna; no
   queda ningún evento apuntando a un documento eliminado. No se usa `dismiss` porque la baja
   de un evento de origen conserva la fila y su terna apuntando al documento borrado.
3. **No toca datos de otros usuarios**: documentos, números, ciclos, vínculos y eventos
   ajenos se conservan. Si el usuario purgado figuraba como `created_by`, `updated_by`,
   `actor_id` o `created_by` del vínculo en filas ajenas, las FK `on delete set null`
   existentes los dejan a `null` (modelo de purga del Core). Ver también «Eventos
   compartidos» abajo.
4. **Falla cerrada**: si hay vínculos y el puerto de Dates no está disponible o `remove`
   falla, el hook lanza y la purga entera se revierte. No se deja un documento borrado con un
   evento colgando ni una baja pendiente sin dueño que drenar.

### Eventos compartidos

Un evento creado desde el documento de un usuario es la proyección de ese documento y se
elimina con él, aunque el dueño hubiera añadido participantes (mismo comportamiento que
borrar el documento en Papers). Un evento **creado por otro usuario** no se toca aunque el
usuario purgado fuera participante: el evento, su contenido y el resto de participantes se
preservan, y la fila del participante purgado conserva su nombre con `user_id` a `null`.

## Retención actual

| Dato | Cuánto se conserva |
|---|---|
| Documento y metadatos | Hasta que el usuario lo borra; archivar no lo borra. Si el perfil se purga, se borra físicamente (activos y archivados). |
| Número completo (`paper_numbers`) | Mientras el documento no esté archivado; si está archivado, `job_retention` (diario) lo borra a los 30 días de `archived_at`. Al purgar el perfil se borra en cascada con el documento. `number_last4` permanece mientras exista el documento. |
| Ciclos (`paper_renewals`) | Mientras exista el documento; al purgar el perfil se borran en cascada. |
| Vínculo con Events | Mientras exista el documento o quede una baja pendiente; al purgar el perfil se ejecuta `remove(source)` y se borra el vínculo. |
| Archivos locales Android | Solo en el móvil, cifrados con Keystore; no están en el servidor. F-03 los aisló por cuenta. |
| Copias de seguridad | `pg_dump` cifrado fuera de Supabase; retención por defecto 7 días / 4 semanas / 12 meses (configurable). Conservan los mismos registros hasta caducar en la copia: la purga borra la base viva, no reescribe copias históricas. |

## Impacto de privacidad

- No hay lectura cruzada por API ni RLS: el problema era de **retención**, no un bypass de
  autorización.
- Con la opción B, «Eliminar definitivamente» borra también los metadatos personales
  (título, sujeto, `last4`, fechas, categoría), el número completo, los ciclos y los vínculos
  del usuario purgado; deja de quedar PII huérfana en la base viva.
- El límite declarado son las **copias de seguridad**: siguen la retención configurada en
  `docs/infrastructure.md` y una copia histórica puede contener los registros hasta caducar.
  El operador debe alinear esa retención con su política de privacidad.

## Opciones consideradas

| Opción | Qué cambia | Esfuerzo | Valoración |
|---|---|---|---|
| **A. Mantener D16** y hacer explícita la retención | Sin código de borrado; aviso en la UI/administración y política de backups clara: «eliminar usuario no borra sus documentos de Papers» | S | Dejaba PII huérfana indefinida y el número completo podía quedar para siempre |
| **B. Borrado real en la purga** | Hook del módulo Papers en el pre-purge del Core: borra documentos del usuario (cascada de números/ciclos; resuelve vínculos con Events) y tests de purga con dos usuarios | M | **Elegida e implementada**: hace que «eliminar definitivamente» sea literal, sin migración de datos; los backups siguen hasta expirar y se documenta |
| **C. Retención temporal o anonimización** | Constante o ajuste (p. ej. 30 días), job que borre o anonimice título/sujeto/número de huérfanos, avisos y tests | M–L | Más superficie y una decisión de producto nueva; innecesaria con B |

La opción B está cubierta por `packages/papers/src/purge.test.ts`,
`packages/db-tests/src/modules/papers-purge.test.ts`,
`apps/admin/src/lib/user-purge.test.ts` y `apps/admin/src/app/api/v1/users/[id]/purge/route.ts`.
