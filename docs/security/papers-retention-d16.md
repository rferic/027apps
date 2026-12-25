# Retención de Papers tras borrar un usuario (D16 / F-04)

**Tipo:** nota de decisión para el propietario.
**Estado:** pendiente de decisión; este cambio **no** modifica el comportamiento de retención.
**Base:** auditoría v2 §F-04/D16, `docs/tasks/sprint-28-documentos/spec.md` §8.3, `packages/papers/docs/api.md` y
`packages/papers/sql/002-renewals.sql`, `007-owner-only.sql`.

## Qué se guarda hoy

Todo el módulo vive en el esquema `module_papers`:

- `papers`: título, sujeto/titular, categoría, emisor, `number_last4`, fechas de emisión y
  caducidad, estado, `archived_at`, `alerts_enabled`, `owner_id`, `created_by`, `updated_by` y
  marcas de tiempo.
- `paper_numbers`: el **número completo** (dato más sensible; RLS sin política para
  `authenticated`, solo `service_role` lo lee para el revelado explícito).
- `paper_renewals`: historial de ciclos (fechas, `number_last4`, actor).
- `paper_event_links`: vínculo con Events (fechas sincronizadas, baja pendiente, último error).

Al ejecutar `DELETE /api/v1/users/{id}/purge` (borrado físico de un perfil desactivado), las
claves foráneas `on delete set null` dejan `owner_id`, `created_by`, `updated_by` y `actor_id`
a `null`. Los documentos, números, ciclos y vínculos **sobreviven sin dueño**; RLS y el servicio
los tratan como `owner_id is null` (invisibles para cualquier usuario). F-04 ya añadió el hook que
revoca y borra la credencial de Google en esa misma transacción.

Retención actual:

| Dato | Cuánto se conserva |
|---|---|
| Documento y metadatos | Hasta que el usuario lo borre; archivar no lo borra. Si el perfil se purga, sobrevive con `owner_id` nulo. |
| Número completo (`paper_numbers`) | Mientras el documento no esté archivado; si está archivado, `job_retention` (diario) lo borra a los 30 días de `archived_at`. Un documento huérfano no archivado conserva el número completo **indefinidamente**; uno archivado se purga a los 30 días. `number_last4` permanece siempre. |
| Ciclos (`paper_renewals`) | Mientras exista el documento; sobreviven a la purga con actor nulo. |
| Vínculo con Events | Mientras exista el documento o quede una baja pendiente; sobrevive a la purga. |
| Archivos locales Android | Solo en el móvil, cifrados con Keystore; no están en el servidor. F-03 los aisló por cuenta. |
| Copias de seguridad | `pg_dump` cifrado fuera de Supabase; retención por defecto 7 días / 4 semanas / 12 meses (configurable). Contienen los mismos registros hasta caducar. |

## Impacto de privacidad

- No hay lectura cruzada por API ni RLS: es un problema de **retención**, no un bypass de
  autorización.
- El propietario que pulsa «Eliminar definitivamente» espera un borrado real; hoy quedan
  metadatos personales (título, sujeto, `last4`, fechas, categoría) y, a menudo, el número
  completo, además de quedar fuera de cualquier vista de la app.
- El riesgo se materializa ante acceso a la base, a un backup o al panel del proveedor; también
  puede incumplir una petición familiar de supresión de datos.
- Atenuante actual: RLS + `owner_id` nulo, y el número completo solo lo lee `service_role` en el
  endpoint de revelado.

## Opciones

| Opción | Qué cambia | Esfuerzo | Valoración |
|---|---|---|---|
| **A. Mantener D16** y hacer explícita la retención | Sin código de borrado; aviso en la UI/administración y política de backups clara: «eliminar usuario no borra sus documentos de Papers» | S | Bajo coste, pero deja PII huérfana indefinida y el número completo puede quedar para siempre |
| **B. Borrado real en la purga** | Hook del módulo Papers en el pre-purge del Core: borra documentos del usuario (cascada de números/ciclos; resolver vínculos con Events) y tests de purga con dos usuarios | M | **Recomendada**: hace que «eliminar definitivamente» sea literal y es acotada (sin migración de datos); los backups siguen hasta expirar y se documenta |
| **C. Retención temporal o anonimización** | Constante o ajuste (p. ej. 30 días), job que borre o anonimice título/sujeto/número de huérfanos, avisos y tests | M–L | Más superficie y una decisión de producto nueva; innecesaria si B encaja |

## Recomendación

**B** si «Eliminar definitivamente» debe borrar también lo que Papers conserva del miembro;
**A** solo si el producto decide conscientemente conservar el historial familiar y lo advierte en
la interfaz y en la política de backups. En ambos casos, la decisión y el efecto sobre backups
deben quedar escritos antes de `finalizada`. No se implementa ningún cambio sin autorización del
propietario.
