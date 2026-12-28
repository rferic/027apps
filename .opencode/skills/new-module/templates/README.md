# Plantillas de `new-module`

Copia la plantilla al directorio de trabajo de la tarea y **reemplaza todos los
placeholders**. La skill `new-module` considera un fallo dejar `<...>` en el manifest.

- `manifest.json` — forma del contrato. Fuente canónica: `docs/ai/module-system.md`;
  esquema: `docs/ai/manifest.schema.json`.
  - `key` en kebab-case y único; no puede ser `admin`, `mcp`, `api` ni `core`.
  - `name`/`label`/`help` en inglés (textos visibles; i18n los traduce, no son claves i18n).
  - `is_public` e `i18n` son obligatorios; `i18n` incluye siempre `en`.
  - `branding.color` ∈ los 8 slots del DS (`teal`, `indigo`, `violet`, `amber`, `rose`,
    `emerald`, `sky`, `slate`); nunca un hex libre.
  - Cada migración declara `up` **y** `down`; `version` única en el manifest; calcula
    `digest`/`down_digest` con SHA-256 sobre el contenido de cada SQL.
  - `settings[].category` = `snake_case(key)`; `settings[].icon` es opcional; cada setting
    declara la forma completa.
  - Un setting con `is_secret: true` no declara `default` ni puede ser público.
  - `scopes` con convención `recurso:acción`; viven en código, el manifest solo los declara.
  - `docs`: `readme` obligatorio; `api` si hay `scopes`; `mcp` si hay `mcp_tools`;
    `settings` si hay `settings`; `events` si hay `events`/`channels`.
  - Borra las capacidades que el módulo no use y sus docs asociados.

- `module-spec.md` — esqueleto del delta de spec del módulo (se fusiona en `docs/specs/<área>.md`),
  con «Supuestos y decisiones» y criterios Given/When/Then. Referencia el contrato en
  `docs/ai/module-system.md`.

- `state.md` — memoria del proceso: brief, supuestos y decisiones, análisis, requisitos,
  dependencias del Core, artefactos, cierre y bitácora. El registro canónico de la tarea es
  `docs/tasks/changes/<slug>.md`; `state.md` se actualiza en cada fase.
