# AGENTS.md — contrato para sesiones de agentes

Este fichero se carga en cada sesión. Es obligatorio, no orientativo. Si algo aquí choca con tu criterio, gana este fichero; si crees que está mal, díselo al usuario en vez de saltártelo.

## Misión

027Apps: plataforma familiar modular y autoalojable. Panel web (`apps/admin`, Next.js + Supabase) y app Android (`apps/android`, Kotlin). El README de raíz se escribe en inglés; documentación interna y specs en español; **código, ramas, commits y toda la superficie de GitHub en inglés**: títulos y descripciones (body) de PRs, descripciones de repositorio, releases y changelog. El producto se localiza según sus idiomas soportados.

Todo cambio sigue **spec viva → delta → plan en la tarea → implementación con TDD → revisión → auditoría de seguridad → verificación previa → merge a `staging`**. El método está en [`docs/flows/feature.md`](docs/flows/feature.md) y [`docs/flows/bugfix.md`](docs/flows/bugfix.md). La **spec viva** manda: nada se implementa sin su delta escrito en la tarea; la spec viva y el código no divergen en `staging`.

## Quién decide qué (puertas)

El propietario decide **solo dos cosas** (detalle en [`docs/flows/agents.md`](docs/flows/agents.md)):

1. **Intención de producto o ambigüedad que cambia el diseño** — el agente propone un default recomendado y pregunta solo lo que no puede resolver, de una en una.
2. **Lo irreversible** — promoción `staging → main` (PR con merge commit), migraciones productivas, secretos, borrados, reescritura de historia y tags/releases, siempre con orden explícita.

La aprobación de spec y plan, la elección de tareas y el merge del PR de trabajo a `staging` **no son puertas**: son automáticos cuando los checks pasan y la verificación pre-entrega está en verde. Si una decisión no cambia el diseño, el agente elige el default, lo anota en «Supuestos y decisiones» y sigue.

## Mapa de docs (leer en este orden)

1. [`docs/specs/README.md`](docs/specs/README.md) — **spec viva** (requisitos `REQ-<área>-NNN` con Given/When/Then, delta por cambio y trazabilidad requisito → test en `docs/specs/traceability.json`). Empieza por el área que tocas.
2. `docs/tasks/changes/<slug>.md` — **tu tarea** (registro canónico único de tareas y evidencia; ver [`docs/tasks/README.md`](docs/tasks/README.md) y [`docs/tasks/_template.md`](docs/tasks/_template.md)). Actualiza `estado` (`pendiente` → `en curso` → `test` → `finalizada`): `en curso` al empezar, `test` cuando la implementación está lista y pasa a revisión/QA/auditoría, `finalizada` solo al cumplir la definición de terminado. `docs/tasks/sprint-*/`, `odd/` y `docs/superpowers/` son archivo histórico.
3. [`docs/conventions/code-style.md`](docs/conventions/code-style.md) — estilo y qué hace cumplir cada herramienta.
4. [`docs/conventions/definition-of-done.md`](docs/conventions/definition-of-done.md) — cuándo una tarea puede ser `finalizada`.
5. [`docs/conventions/client-parity.md`](docs/conventions/client-parity.md) — qué debe declarar todo cambio de módulo en panel, app y PWA.
6. [`docs/flows/`](docs/flows/) — flujos (git: `docs/flows/git.md`; CI/CD: `docs/flows/cicd.md`; verificación antes de entregar: `docs/flows/pre-delivery-verification.md`; puertas: `docs/flows/agents.md`). Si cambias CI, deploy o releases, actualiza el flujo en el mismo PR.
7. [`docs/infrastructure.md`](docs/infrastructure.md) — inventario de servicios, límites del free tier, backups y recuperación.
8. [`apps/admin/AGENTS.md`](apps/admin/AGENTS.md) — aviso de Next.js: esta versión difiere de lo que sabes; lee `node_modules/next/dist/docs/` antes de escribir código de Next.
9. [`docs/ai/landing.md`](docs/ai/landing.md) — contenido y estado de los módulos de la landing; cuándo actualizarla.
10. [`docs/flows/agent-runtime-guardrails.md`](docs/flows/agent-runtime-guardrails.md) — guardrails de runtime del agente que no viven en el repo y el propietario debe aplicar.

Para crear o cambiar un módulo: [`docs/ai/module-system.md`](docs/ai/module-system.md) (contrato canónico), [`docs/flows/new-module.md`](docs/flows/new-module.md) y `.opencode/skills/new-module/SKILL.md` (skill), y su ficha en `docs/ai/landing.md`. No dupliques el contrato del manifest. **Implementar un módulo incluye actualizar la web pública** (`/` y `/self-host`, catálogo y captura real si pasa a `available`) en el mismo PR; sin eso la tarea no está `finalizada`.

**Paridad entre clientes:** el mismo módulo se usa desde el panel, la app Android y la PWA (`/app`). Todo cambio en un módulo declara las tres superficies —qué cambia en cada una o por qué no— en su fichero de tarea antes de implementarlo: [`docs/conventions/client-parity.md`](docs/conventions/client-parity.md). Olvidar un cliente no es una decisión, es un defecto.

## Al crear o cambiar un módulo

Antes de implementar, el fichero de tarea (sección «Supuestos y decisiones») deja escritas estas cuatro decisiones de producto, con **defaults propuestos** por el agente salvo que el propietario indique otra cosa:

1. **Si expone MCP** o se queda fuera a propósito (default: sin MCP salvo que el módulo tenga un caso de lectura claro).
2. **Qué tools** expone: nombre, `kind` (`read`/`write`), scopes y la operación de dominio detrás de cada una. Una tool, una operación (default: tools `read` de las operaciones principales; las `write` exigen petición explícita del propietario).
3. **Con qué `audience`** (`user`/`admin`) y **`exposure`** (`default` en la lista curada, `optional` descubierta con esquema) (default: `audience: user`, `exposure: default` para las lecturas principales y `optional` para el resto).
4. **Qué preguntas responde** (`mcp.description` y `mcp.questions`), en inglés, tal como las haría una persona.

El agente propone estos valores con su motivo y **pregunta al propietario solo los que cambian el diseño o el alcance** (p. ej. exponer escritura o datos sensibles), de uno en uno y con recomendación. Si no hay respuesta o el propietario confirma los defaults, quedan anotados como supuestos y se implementa. Inventar tools produce un MCP que nadie usa o que expone de más; olvidarlas no es una decisión, es un defecto. El contrato completo, la checklist y el ejemplo mínimo están en [`docs/ai/module-system.md`](docs/ai/module-system.md) §7.1; el catálogo y sus fases, en `docs/tasks/sprint-24-mcp/plan.md` (archivo). El CI lo comprueba: `mcp-contract.test.ts` falla si el manifest, el `docs/mcp.md` del paquete y `docs/mcp/catalogue.snapshot.json` no cuentan la misma historia.

## Reglas transversales

- **Determinismo antes que agentes**: lint, typecheck, tests y CI deciden lo mecánico. No gastes juicio en lo que una herramienta puede rechazar; si ves una convención mecánica sin check, propón el check.
- **Spec viva y trazabilidad**: todo requisito tocado existe en `docs/specs/<área>.md` con su `REQ-...` y su mapa a tests en `docs/specs/traceability.json`. `pnpm check:traceability` falla si un requisito no tiene test, si un test apunta a un requisito inexistente o si falta el fichero de test.
- **Converge al terminar**: antes de `finalizada`, compara código y tests contra la spec viva del área, lista en la tarea los requisitos sin cobertura o desviados y corrige o registra la desviación; ejecuta `pnpm validation:plan` (y `--run`) para saber qué checks exige tu diff y guarda la evidencia (`--evidence` / `--verify`).
- **Guardrails locales**: instala los hooks una vez por checkout con `pnpm hooks:install` (`core.hooksPath=.githooks`). `pre-commit` ejecuta solo los checks baratos aplicables a lo preparado; `pre-push` los del tier push aplicables al diff contra `origin/staging`. No bloquean por áreas que no tocaste; el CI sigue siendo el juez final.
- **Navegación de código**: con el MCP `codegraph` disponible, las preguntas estructurales («dónde está definido X», «quién llama a Y», «qué rompe si cambio Z») se responden con `codegraph_search` / `codegraph_callers` / `codegraph_impact` antes que con grep. El índice vive en `.codegraph/` (ignorado por git, caché local): se crea con `codegraph init .` en la raíz del checkout. En un worktree el índice es propio y hay que pasar `projectPath` de ese worktree. Sin el MCP el flujo es grep y lectura; nada del build ni del CI depende de él.
- **Contexto inyectado, nunca recordado** (subagentes): quien despacha pasa el contexto como texto armado desde ficheros (extracto de spec viva + convenciones + criterios de aceptación + rutas). Un subagente no asume lo que "ya se habló" ni lo que recuerda de otra sesión; si le falta contexto, reporta `NEEDS_CONTEXT`. Un subagente no despacha otros subagentes.
- **Secretos**: nunca en git, logs, ni en la salida de comandos (`.env*`, keystores, tokens). Ver `docs/flows/cicd.md`. `pnpm check:secrets` (job `guard-secrets`) lo comprueba; sus tests negativos viven en `scripts/__tests__/guardrails.test.mjs`.
- **Base de datos**: `supabase db reset` solo contra el stack **local** y avisando (borra los datos de desarrollo). `db reset --remote/--linked/--db-url` contra un proyecto enlazado, nunca: producción cambia solo por `.github/workflows/migrations.yml` con el Environment `production` y su revisor. `pnpm check:destructive-db` (job `guard-secrets`) rechaza cualquier automatización que lo intente. Ver `docs/flows/cicd.md`.
- **API-first**: móvil y terceros solo hablan con `/api/v1`; nunca con la BD. `pnpm check:openapi` mantiene el contrato al día.
- **Verificar antes de entregar**: nada se anuncia al propietario (PR listo, mensaje, APK, «ya puedes probarlo») sin haberlo ejecutado antes contra el entorno real y con la salida leída. La rutina y la checklist están en `docs/flows/pre-delivery-verification.md`; la parte automática es `scripts/verify-local.sh` (también corre en el job `supabase` del CI) y `pnpm validation:plan --verify`. Un fallo encontrado se convierte en test de regresión o check, no en una nota mental.
- Cambios mínimos y del alcance de la tarea. No toques ficheros ajenos a ella.

## Module contract changes

Cualquier cambio en el contrato del manifest, el ciclo de vida o el flujo de creación de módulos debe actualizar, en el mismo PR:

- `docs/ai/module-system.md`
- `docs/ai/manifest.schema.json` (si cambia el esquema)
- la sección de módulos de este fichero y el puntero de `CLAUDE.md`
- los envoltorios de proveedor (`.opencode/`, `.claude/`, `.agents/`)
- los ejemplos si cambia la forma
- el requisito correspondiente en `docs/specs/modules.md` y su trazabilidad

Un cambio solo de código que deje esta documentación desactualizada está incompleto.

## Obligaciones por tipo de tarea

| Tipo | Obligatorio |
|---|---|
| **feature** | Delta de spec en la tarea y fusionado en la spec viva. Test primero (TDD: rojo → verde → refactor). Validación con zod en los bordes de API. Colores solo vía tokens semánticos. Docs/flujo actualizados si cambia el comportamiento. Trazabilidad requisito → test y converge. Auditoría de seguridad antes de `finalizada`. |
| **bugfix** | Test de regresión que falla antes del fix y pasa después. Causa raíz identificada, no solo el síntoma. Delta de spec si cambia comportamiento especificado. Trazabilidad y converge. Auditoría de seguridad siempre antes de `finalizada` (incondicional). |
| **refactor** | Tests existentes en verde sin modificarlos para que pasen; test nuevo si cambia el comportamiento observable. Trazabilidad y converge. Auditoría de seguridad siempre antes de `finalizada`. |
| **docs** | Sin contradecir la spec viva, ADRs ni flujos existentes. Revisión de un segundo agente. Rutas, jobs y comandos citados verificados contra el repo (`pnpm check:docs-links`). |
| **infra** (CI, deploy, config, dependencias) | Actualizar `docs/flows/`. Permisos mínimos, acciones de terceros fijadas por SHA de commit (las `actions/*` de GitHub pueden ir en tag mayor), secretos solo por `env` en el paso que los usa. Evidencia real de que el check pasa/falla como se espera (tests negativos). Auditoría de seguridad antes de `finalizada`. |
| **module-contract** (manifest, ciclo de vida, flujo de creación) | Actualizar en el mismo PR: `docs/ai/module-system.md`, `docs/ai/manifest.schema.json` si cambia el esquema, la sección de módulos de este fichero y el puntero de `CLAUDE.md`, los envoltorios de proveedor, los ejemplos si cambia la forma y `docs/specs/modules.md`. Un cambio solo de código que deje la documentación de IA desactualizada está incompleto. |

La auditoría de seguridad es **incondicional**: toda implementación (código, infra) la requiere antes de `finalizada`, sin excepción por tamaño o ámbito.

Definición completa de "terminado" por tipo: `docs/conventions/definition-of-done.md`.

## Checklist obligatoria antes de cada commit

- [ ] Estoy en una rama de trabajo corta (`feature/*`, `fix/*`, `docs/*`, `chore/*`, `refactor/*`, `test/*`) desde `staging`, no en `main` ni en `staging`.
- [ ] `pnpm validation:plan` revisado (o hooks instalados con `pnpm hooks:install`): los checks que exige el diff están ejecutados y en verde.
- [ ] `pnpm lint && pnpm tsc && pnpm test` en verde desde la raíz (`pnpm test` corre todos los paquetes excepto `db-tests`). Si toqué BD/migraciones: `pnpm test:db` con el stack local arrancado (sin stack o sin credenciales falla con un mensaje accionable y no se da por verde). Si toqué el admin: `pnpm --filter admin build`. Si toqué Android: `cd apps/android && ./gradlew :app:testDebugUnitTest :app:assembleDebug`.
- [ ] `pnpm check:traceability`, `pnpm check:docs-links` y `pnpm test:guardrails` en verde si toqué specs, docs, scripts o tests.
- [ ] Ejecuté los comandos y leí su salida; no afirmo "pasa" sin evidencia.
- [ ] Sin colores hardcodeados, sin `any` injustificado, sin `console.log` olvidados, sin código comentado.
- [ ] Sin secretos ni ficheros `.env*`/keystores en `git status`.
- [ ] Docs, flujos y fichero de tarea actualizados si procede; delta de spec fusionado en `docs/specs`.
- [ ] Si toqué la app Android: subí `versionName`/`versionCode` y añadí su entrada en
      `apps/android/app/src/main/java/com/rferic/zero27apps/Changelog.kt` (los nueve idiomas).
      `ChangelogTest` y `pnpm check:android-changelog` fallan si la versión en curso no tiene entrada.
- [ ] Si cambié el contrato del módulo, actualicé `docs/ai/module-system.md`, el esquema y los envoltorios.
- [ ] Mensaje de commit y título de PR en Conventional Commits: `tipo(ámbito opcional): asunto en minúsculas` con tipo en `feat|fix|docs|chore|ci|refactor|test|perf|build`. El job `commitlint` rechaza el PR si no.

## Git

- **Idioma de la superficie de GitHub en inglés**: ramas (`feature/*`, `fix/*`, `docs/*`, `chore/*`), mensajes de commit (Conventional Commits), títulos y **body de PRs**, descripciones de repositorio, releases y changelog. El contenido técnico de `docs/` (specs vivas, ADRs, flujos, convenciones) se escribe en español; solo lo que GitHub muestra públicamente (y el código) va en inglés.
- Ramas desplegables: `main` = producción y `staging` = integración/pruebas, ambas de larga vida (ADR 0012, `docs/flows/git.md`). No existe `develop`.
- **Ramas cortas por cambio** (`feature/<slug>`, `fix/<slug>`, `docs/<slug>`, `chore/<slug>`) creadas desde `staging`; un PR pequeño a `staging` por cambio (no un PR por sprint acumulando semanas). El modelo de sprints queda retirado como archivo.
- **Merge a `staging` automático**: squash merge cuando los checks requeridos pasan y la verificación previa está en verde y evidenciada; no necesita orden explícita del propietario. Vercel despliega staging.
- **Regla dura: nada llega a `main` sin pasar por `staging`.** La promoción es un PR `staging → main` con **merge commit** (checks en verde), con **orden explícita del propietario**. Tras cada release, merge `main → staging` para mantener la ancestría. Única excepción: el `revert` de un hotfix con producción rota (`docs/flows/hotfix.md`), también con orden explícita.
- **Tags/releases** y cualquier acción destructiva o de producción (migraciones productivas, secretos, borrados) requieren orden explícita del propietario.
- No mergees a `main`, no fuerces push ni reescribas historia compartida sin orden explícita del usuario. Los cambios de rulesets/settings de GitHub los aplica solo el propietario (lista en `docs/flows/git.md`).
- La tarea no es `finalizada` hasta cumplir `docs/conventions/definition-of-done.md`, incluida la auditoría de seguridad.
