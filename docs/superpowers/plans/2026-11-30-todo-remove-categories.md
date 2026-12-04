# Plan — Retirar las categorías de NotNow

**Fecha:** 2026-11-30
**Spec:** [`docs/superpowers/specs/2026-11-30-todo-remove-categories.md`](../specs/2026-11-30-todo-remove-categories.md)
**Flujo:** [`docs/flows/feature.md`](../../flows/feature.md)

## Pasos

1. **Migración `1.8.0`** (`packages/todo/sql/00X-remove-categories.sql`): `drop column
   todo_tasks.category_id`, `drop table todo_categories cascade`; `down` recrea ambos vacíos.
   Manifest `1.8.0` con digests; `docs/api.md`, `docs/events.md`, `README.md` actualizados.
2. **Dominio**: quitar `createCategory`/`renameCategory`/`archiveCategory`/`listCategories`, la
   validación de categoría en tareas y `category_id` de los tipos; el importador ignora la
   columna.
3. **API**: borrar las rutas de categorías; quitar `category_id` de los schemas de tarea y el
   filtro `category`; regenerar OpenAPI.
4. **App**: quitar el selector y el chip/filtro de categoría, el editor si existe y los textos
   huérfanos en los nueve idiomas.
5. **Panel**: quitar la página de categorías y su enlace; la tabla de tareas sin categoría.
6. **Demo**: sin categorías en `seed_demo`.
7. **Tests**: actualizar los existentes (categorías fuera) y añadir uno de regresión de la
   migración `1.7.0 → 1.8.0` (columnas y tabla ausentes, digests).
8. **Verificación**: `pnpm --filter @027apps/todo tsc test`, `admin tsc/lint/test`,
   `pnpm check:openapi`, `pnpm i18n:check`, `db-tests` del módulo, Android
   `:app:testDebugUnitTest :app:assembleDebug`; `grep -ri category` limpio en `packages/todo` y
   `apps/android` salvo el CSV ignorado.

## Criterios

Los siete de la spec. Si algo no se puede quitar sin tocar el contrato del módulo, se para y se
cuenta antes de seguir.
