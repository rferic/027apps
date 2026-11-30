# Spec — Retirar las categorías de NotNow

**Fecha:** 2026-11-30
**Estado:** Borrador para aprobación del propietario
**Paquete:** `packages/todo/`
**Spec base:** [`2026-11-27-todo.md`](2026-11-27-todo.md)
**Flujo:** [`docs/flows/feature.md`](../../flows/feature.md)

## 1. Decisión

El propietario considera que las categorías de NotNow **sobran**: son un eje más que el grupo no
usa y añaden ruido al crear una tarea. Se retiran de **todo el módulo**, incluidos sus datos.

## 2. Qué desaparece

- **Base de datos** (migración `1.8.0`): se elimina `todo_tasks.category_id` y la tabla
  `todo_categories` (con sus políticas RLS e índices). El `down` recrea el esquema vacío; **los
  datos de categorías y las asignaciones no se recuperan**: es una retirada irreversible y así se
  ha decidido.
- **Dominio**: crear/renombrar/archivar/listar categorías, la validación de que la categoría
  existe y el `category_id` de crear/editar tarea.
- **API**: rutas de categorías (`/groups/{id}/categories…`), el campo `category_id` de las
  peticiones y respuestas y el filtro `category` del listado. OpenAPI regenerado.
- **App**: el selector de categoría del formulario (crear y editar), el chip de categoría en cada
  tarea y el filtro por categoría del grupo. Los textos que solo servían para categorías salen de
  los nueve idiomas.
- **Panel**: la página de categorías del módulo y su enlace; la tabla de tareas no muestra
  categoría.
- **Importador**: la columna «Categoría» del CSV de Splitwise se ignora (no se crean categorías ni
  se mapean). El resto del import sigue igual.
- **Demo**: deja de sembrar categorías.
- **Sin cambios**: grupos, tareas, peticiones, power, temporadas, recordatorios y avisos.

## 3. Compatibilidad

- Migración del módulo `1.8.0` sobre instalaciones `1.7.0`: `alter table … drop column`, `drop
  table`, con `up`/`down` y digests recomputados.
- El `down` recrea las tablas vacías (no los datos) para que un downgrade no rompa el esquema.
- El import de un CSV con categorías sigue funcionando: la columna se ignora.

## 4. Criterios de aceptación

1. Crear y editar una tarea no ofrece categoría; la API rechaza `category_id` como campo
   desconocido.
2. La lista del grupo no muestra chips de categoría ni el filtro por categoría.
3. El panel no tiene página de categorías ni enlaces a ella.
4. Importar el CSV de Splitwise sigue creando los mismos gastos, sin categorías.
5. No queda ninguna referencia a categorías en el módulo (`grep` limpio) ni en el OpenAPI.
6. La migración `1.7.0 → 1.8.0` se aplica en local y en staging; los digests del manifest cuadran.
7. Suites verdes: `todo`, `admin`, `db-tests` del módulo, Android y `check:openapi`.

## 5. Fuera de alcance

- Recuperar categorías o migrarlas a otro eje (etiquetas, por ejemplo).
- Cambiar el importador más allá de ignorar la columna de categoría.
