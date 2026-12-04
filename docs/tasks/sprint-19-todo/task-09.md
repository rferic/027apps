---
id: sprint-19-task-09
titulo: Piezas compartidas: estado vacío/carga, paleta y inserción de emoji
area: app
estado: finalizada
plan: docs/superpowers/plans/2026-11-27-todo.md
spec: docs/superpowers/specs/2026-11-27-todo.md
fuente: docs/tasks/sprint-19-todo/README.md
---

**Objetivo:** Que el patrón de «vacío vs cargando» y la paleta de emojis vivan una sola vez en `ui/components`, para que el siguiente módulo los reutilice en vez de copiarlos. No cambia nada de lo que se ve o se escribe en NotNow.

**Ficheros:** `ui/components/LoadingState.kt` (nuevo) · `ui/components/EmojiPicker.kt` (grupos por parámetro + `insertAtSelection`) · `TodoModuleScreen.kt`, `TodoGroupScreen.kt`, `TodoTaskSheet.kt`, `TodoShared.kt`

**Hecho cuando:** Las dos listas comparten el mismo estado vacío/carga; `EmojiPicker` acepta `groups` con la paleta por defecto; `insertAtSelection` tiene una sola copia y los tres campos de título la usan; 214 tests y `assembleDebug` en verde.

**Notas:** El arreglo del grupo anterior (6470d7ae) ya entró en staging como #223, así que esta tarea no lo reimplementa; solo extrae su spinner al componente compartido.

**Cierre (2026-12-04):** aceptada por el propietario en staging y publicada en v0.23.0–v0.23.1.
