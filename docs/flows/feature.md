# Flujo: feature

Cómo entra una funcionalidad nueva (spec viva → delta → TDD → revisión → auditoría → verificación →
merge). Las obligaciones están en [`AGENTS.md`](../../AGENTS.md) y el criterio de cierre en
[`definition-of-done.md`](../conventions/definition-of-done.md); este flujo ordena los pasos y no
los repite. Roles y puertas en [`agents.md`](agents.md).

**Puertas del propietario:** solo dos (ver [`agents.md`](agents.md)): **intención de producto o
ambigüedad** y **lo irreversible**. El propietario **nunca revisa código ni PRs**.

## Pasos

| # | Paso | Ejecuta | Revisa / verifica | Decide el propietario |
|---|---|---|---|---|
| 1 | **Delta de spec**: escribe el requisito nuevo o cambiado (`REQ-<área>-NNN`, Given/When/Then) en el fichero de tarea `docs/tasks/changes/<slug>.md` y fusiónalo en `docs/specs/<área>.md`; añade su test a `docs/specs/traceability.json` | Orquestador | Auto-revisión: coherencia con la spec viva y el contrato de módulos; un segundo agente lo revisa en el paso 7 | **Puerta (solo si hay ambigüedad de producto):** el agente propone un default recomendado y pregunta solo lo que no puede resolver |
| 2 | **Plan en la tarea**: pasos, ficheros, comandos y criterios de aceptación; sección «Supuestos y decisiones» completa | Orquestador | Cubre todos los requisitos del delta | — |
| 3 | **Arranque**: rama corta desde `staging` (`feature/<slug>` u otra `feature/*`; nunca `main` ni `staging`; ver [git](git.md)) y fichero de tarea a `estado: en curso` | Implementador (marca `en curso`) | — | — |
| 4 | **Implementación con TDD**: test primero (rojo → verde → refactor), un solo agente para todo el bucle. Recibe el contexto inyectado (spec viva + delta + convenciones + criterios + rutas) | Implementador | Verificación mecánica local: `pnpm validation:plan` según lo tocado (lint, tsc, test, build si aplica) con la salida leída | — |
| 5 | **Autorevisión** del implementador contra la spec viva, el delta y [`code-style.md`](../conventions/code-style.md); informa de dudas y desviaciones (no las oculta) | Implementador | — | — |
| 6 | **PR pequeño** contra `staging`, título en Conventional Commits; docs y flujos actualizados si cambia el comportamiento. El orquestador pasa el fichero de tarea a `estado: test` | Implementador (PR) / Orquestador (`test`) | CI: jobs `admin`, `android`, `supabase`, `guard-secrets`, `commitlint`, `ai-docs` en verde; Vercel crea el preview ([cicd.md](cicd.md)) | — |
| 7 | **Revisión de la tarea** (spec + calidad) y **QA con ojos nuevos**: bugs, casos límite, estilo contra `code-style.md`. Los hallazgos se corrigen o se rechazan con motivo escrito | Orquestador + agentes QA y de estilo (distintos del autor) | Criterios de aceptación de la spec viva/delta | — |
| 8 | **Auditoría de seguridad OWASP, incondicional** (DoD de Código, punto 9) por un agente distinto del autor; informe por escrito. Críticos/altos sin resolver bloquean | Auditor de seguridad | Orquestador comprueba que cada hallazgo está resuelto o rechazado con motivo | Ve el resumen del informe; no lo revisa línea a línea |
| 9 | **Converge + verificación previa**: compara código y tests contra la spec viva y lista en la tarea requisitos sin cobertura o desviados; ejecuta `pnpm check:traceability`, `pnpm check:docs-links`, `pnpm test:guardrails`, `pnpm validation:plan --run --evidence <fichero> --verify <fichero>` y `scripts/verify-local.sh` en verde (más la checklist de [`pre-delivery-verification.md`](pre-delivery-verification.md)) | Implementador / Orquestador | Evidencia pegada en la tarea/PR; requisitos sin cobertura corregidos o justificados | — |
| 10 | **Merge a `staging`**: squash merge automático cuando los checks requeridos y la verificación previa están en verde (sin orden explícita). Vercel despliega staging. La promoción a producción es un PR `staging → main` con merge commit y su propia orden ([git](git.md#4-integración-y-promoción)) | Orquestador | Checks requeridos en verde y evidencia de verificación | **Puerta (irreversible):** solo para la promoción `staging → main` |
| 11 | **Cierre**: tras el merge, verificar el despliegue en staging (`/api/health` responde `ok`, [cicd.md](cicd.md)) y pasar el fichero de tarea a `estado: finalizada` | Orquestador | DoD completa y despliegue sano | — |

Pasos 7 y 8 se repiten tras cada corrección hasta que no queden hallazgos abiertos. Una corrección que
cambie la spec vuelve al paso 1 (delta). Los pasos 6–10 no necesitan orden del propietario: los
gobiernan los checks y la verificación previa.

**Estados (quién los marca):** el implementador marca `en curso` al arrancar; el orquestador marca
`test` y `finalizada` en `docs/tasks/changes/<slug>.md`.

## Variantes por tipo de cambio

- **Docs:** pasos 3 y 5–11, sin TDD (paso 4), con el DoD de Docs (revisión de un segundo agente en el paso 7). Si documenta credenciales, tokens o configuración sensible, también la auditoría de seguridad (paso 8).
- **Infra (CI, deploy, dependencias):** pasos 3 y 5–11 (sin TDD en el paso 4) con las obligaciones de infra de `AGENTS.md`: actualizar [`cicd.md`](cicd.md) y `docs/flows/` en el mismo PR, evidencia real de que el check falla/pasa como debe, permisos mínimos y acciones de terceros fijadas por SHA, y **auditoría de seguridad siempre** (paso 8).
- **Diseño (identidad, tokens, mockups):** si la dirección visual es una decisión de producto, el propietario elige entre las propuestas (puerta de producto/ambigüedad); tokens en claro y oscuro con contraste verificado.
- **Módulo nuevo:** además sigue [`new-module.md`](new-module.md).
- **Textos visibles / traducciones:** el **texto en inglés es la clave**; catálogo y locales en el repo, `i18n:check` en CI. Ver [`i18n.md`](i18n.md) y el contrato archivado [`2026-10-26-i18n-operativa.md`](../superpowers/specs/2026-10-26-i18n-operativa.md) (y `docs/specs/parity.md`).

## Criterio de cierre

La tarea es `finalizada` cuando se cumplen todos los puntos de su tipo en el
[DoD](../conventions/definition-of-done.md) (incluidas la convergencia contra la spec viva y la
auditoría de seguridad) y el cambio está mergeado en `staging` y desplegado sano. La promoción a
`main` es un paso posterior con orden explícita del propietario.
