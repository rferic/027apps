# Spec viva — Interfaz (panel, PWA y Android)

**Estado:** vigente
**Última revisión:** 2026-12-28
**Fuentes:** decisiones del propietario (2026-12-23 y 2026-12-28), `docs/conventions/action-buttons.md`,
`docs/design/action-dock.md`, `docs/conventions/code-style.md`.

## Requisitos

### REQ-ui-001 — Glosario: «vencimiento», nunca «caducidad», en textos de usuario

**Fuente:** decisión del propietario (2026-12-28); antecedente `86a060c7`. · **Estado:** vigente

- **Given** una cadena en español visible para el usuario sobre una fecha de validez,
- **When** se muestra en el panel, la PWA o la app Android,
- **Then** el término es «vencimiento» (con «vence»/«vencido» en sus formas verbales), nunca el
  sustantivo «caducidad»; las claves técnicas de i18n y el campo `expires_on` no se renombran.

**Desviaciones conocidas:** las formas verbales «caducado/caduca» de sesiones, invitaciones y códigos
fuera de Papeles y claves API conservan su redacción actual; esta decisión cubre el sustantivo.

### REQ-ui-002 — Estándar de botones de acciones al pie (dock inferior)

**Fuente:** `docs/conventions/action-buttons.md`, `docs/design/action-dock.md` (aprobado 2026-12-23). · **Estado:** vigente

- **Given** una pantalla, formulario, hoja o diálogo con acciones a nivel de pantalla en panel, PWA o
  Android,
- **When** se renderiza,
- **Then** las acciones viven en un dock inferior fijo: una sola primaria rellena al final (derecha
  en LTR), hasta dos secundarias agrupadas a su izquierda, el resto plegadas en un menú «Más», y la
  acción destructiva aislada al inicio en rojo suave con confirmación; los formularios usan «Cancelar»
  como texto a la izquierda y la primaria a la derecha; los diálogos alinean a la derecha con
  «Cancelar» como texto antes de confirmar (rojo relleno si es destructivo); objetivo táctil mínimo
  44 px y orden lógico en RTL.

### REQ-ui-003 — Selects con el componente compartido `Select`

**Fuente:** decisión del propietario (2026-12-28). · **Estado:** vigente

- **Given** una pantalla del panel o de la PWA que necesita un desplegable de un solo valor,
- **When** lo renderiza,
- **Then** usa el componente compartido `Select` (`apps/admin/src/components/ui/select.tsx`): un
  `<select>` nativo con las clases compartidas y un chevron decorativo centrado; nunca estiliza a
  mano un `<select>` nativo. Los desplegables múltiples mantienen `MultiSelect` y los filtros
  `FilterSelect`.

**Desviaciones conocidas:** quedan `<select>` nativos con clase propia en pantallas de la PWA
(`appearance-form`, `google-forms`, `google-event-section`, `event-form`, `document-list-filters`,
`todo/group-settings`, `todo/task-form`, `todo/list-create`) y en `module-public-name`; pendientes de
migrar al componente compartido (detectadas por converge el 2026-12-28).

### REQ-ui-004 — Fechas y horas con datepicker

**Fuente:** decisión del propietario (2026-12-28). · **Estado:** vigente

- **Given** un campo de fecha u hora en un formulario de Android, panel o PWA,
- **When** el usuario lo edita,
- **Then** se abre un selector de fecha/hora (Material `DatePicker`/`TimePicker` en Android; campo
  `type="date"`, `datetime-local` o date range picker con calendario en web), nunca texto libre de
  fecha.

### REQ-ui-005 — Inputs de texto con capitalise por defecto

**Fuente:** decisión del propietario (2026-12-28). · **Estado:** vigente

- **Given** un campo de texto libre (nombre o frase) en panel, PWA o Android,
- **When** recibe foco y se escribe,
- **Then** la capitalización está activa por defecto (`Words` para nombres, `Sentences` para texto
  libre); los campos de email, contraseña, código, búsqueda, URL, número y fecha conservan sus
  opciones propias y no la fuerzan.

### REQ-ui-006 — Colores solo con tokens semánticos

**Fuente:** `docs/conventions/code-style.md`, `docs/superpowers/specs/2026-10-25-design-system.md`. · **Estado:** vigente

- **Given** cualquier componente del panel o la PWA,
- **When** aplica color,
- **Then** usa tokens semánticos definidos en `apps/admin/src/design-tokens.css` (claro y oscuro),
  nunca utilidades de paleta cruda ni colores literales; el lint rechaza las utilidades crudas y el
  espejo `tokens.json` se mantiene en paridad.
