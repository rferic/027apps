# Spec viva — Entrega y guardrails del SDD

**Estado:** vigente
**Última revisión:** 2026-12-28
**Fuentes:** rediseño del SDD aprobado por el propietario (2026-12-28), `AGENTS.md`,
`docs/flows/*`, `docs/conventions/definition-of-done.md`.

## Requisitos

### REQ-delivery-001 — Trazabilidad requisito → test vigilada por un check

**Estado:** vigente

- **Given** la spec viva y `docs/specs/traceability.json`,
- **When** falta un test para un requisito, una referencia a un requisito inexistente o un fichero de
  test que no existe,
- **Then** `pnpm check:traceability` falla con el detalle y el CI (job `admin`) se pone rojo.

### REQ-delivery-002 — Los guards fallan cuando deben

**Estado:** vigente

- **Given** un árbol con un secreto rastreado, una base remota potencialmente destructiva, una
  divergencia de docs de IA o un enlace/ruta/job inexistente en la documentación activa,
- **When** se ejecutan los guards,
- **Then** fallan con un mensaje que identifica el fichero y ningún valor secreto se imprime; hay
  tests negativos con casos sintéticos que lo demuestran.

### REQ-delivery-003 — El planner de validación mapea el diff y verifica evidencia

**Estado:** vigente

- **Given** los ficheros tocados por un cambio contra la base,
- **When** se ejecuta `pnpm validation:plan`,
- **Then** lista los checks obligatorios con su comando según las áreas tocadas (admin, paquetes,
  Android, API, textos, landing, docs de IA, migraciones, db-tests); `--verify` falla si la evidencia
  no prueba que todos los checks requeridos pasaron, y `--run` los ejecuta.

### REQ-delivery-004 — Hooks locales baratos y según lo tocado

**Estado:** vigente

- **Given** un checkout con los hooks instalados (`scripts/install-git-hooks.sh`),
- **When** se hace commit o push,
- **Then** `pre-commit` ejecuta solo los checks baratos aplicables a lo preparado y `pre-push` los
  checks de tier push aplicables al diff contra la base; ninguno bloquea por checks de áreas que no
  se tocaron; los checks pesados (build, Android, db-tests) quedan para CI.

### REQ-delivery-005 — `db-tests` resuelve el entorno o falla con mensaje accionable

**Estado:** vigente

- **Given** un worktree sin `.env.local`,
- **When** el stack local de Supabase está arrancado,
- **Then** `db-tests` obtiene las credenciales de `supabase status --output env` y funciona; si no hay
  stack ni credenciales, falla al arrancar con el comando exacto para arreglarlo, nunca con errores
  de conexión crípticos ni en verde parcial.

### REQ-delivery-006 — El CI ejecuta todos los tests y la verificación pre-entrega

**Estado:** vigente

- **Given** un PR,
- **When** corre el CI,
- **Then** el job `admin` ejecuta lint, tipos y los tests de todos los paquetes del workspace
  (excepto `db-tests`, que corre en el job `supabase` contra un stack limpio), más
  `check:traceability`, `check:docs-links` y `test:guardrails`; cualquier test rojo hace fallar el CI;
  el job `supabase` ejecuta `scripts/verify-local.sh` contra el panel y el stack locales.

### REQ-delivery-007 — Puertas del propietario solo para producto/ambigüedad y lo irreversible

**Estado:** vigente

- **Given** un cambio con checks en verde y verificación pre-entrega en verde,
- **When** el agente va a integrarlo en `staging`,
- **Then** no necesita orden explícita del propietario; el propietario solo decide intención de
  producto/ambigüedad que cambia el diseño (con default recomendado) y las acciones irreversibles
  (promoción `staging → main`, migraciones productivas, secretos, borrados, reescritura de historia,
  tags/releases); los flujos, `AGENTS.md` y la tabla de puertas de `docs/flows/agents.md` reflejan
  solo esas dos puertas.
