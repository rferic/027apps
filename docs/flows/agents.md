# Responsabilidades de agentes

Quién hace qué, quién valida su salida y qué decide el propietario. Modelo de orquestación **plano**
(orquestador + subagentes especializados, sin jerarquías profundas). Las obligaciones por tipo de
tarea viven en [`AGENTS.md`](../../AGENTS.md); el cierre, en
[`definition-of-done.md`](../conventions/definition-of-done.md); los pasos, en los flujos de este
directorio.

## Mapa de roles

| Rol | Responsabilidad | Valida / revisa | Artefacto que produce | Quién valida su salida |
|---|---|---|---|---|
| **Orquestador** (sesión principal) | Hablar con el propietario (solo producto/ambigüedad e irreversible), redactar el delta de spec, planificar en el fichero de tarea, armar el contexto de cada subagente desde ficheros, despachar, revisar contra la spec viva y el plan, marcar `test` y `finalizada`, mergear a `staging` cuando checks y verificación están en verde, abrir la promoción `staging → main` | Informes de los demás roles y su resultado contra la spec viva y el plan | Delta de spec, ficheros de tarea al día, packs de contexto, informes de cierre | Checks mecánicos (CI), revisión + QA + estilo + seguridad; el propietario solo en las dos puertas de abajo |
| **Implementador** | Ejecutar **una** tarea con TDD (rojo → verde → refactor) en un solo bucle, marcar `en curso` al arrancar, autorevisarse y avisar de dudas | Su propio código (autorevisión) | Código, tests, docs y flujos actualizados, commits y PR | Checks mecánicos (lint, tsc, test, `validation:plan`, CI) y después revisor de tarea + QA + estilo + seguridad |
| **Revisor de tarea (segundo agente)** | Revisar la tarea contra la spec viva y el plan y la calidad del cambio con ojos nuevos; **nunca el autor** (fuente: [DoD](../conventions/definition-of-done.md)). En docs es el «segundo agente» del DoD de Docs | El diff del implementador | Informe de revisión: desviaciones de spec y hallazgos de calidad, con severidad | Orquestador: cada hallazgo se corrige o se rechaza con motivo escrito |
| **QA (ojos nuevos)** | Revisar bugs, casos límite y criterios de aceptación de un cambio que **no** escribió. Con un diff pequeño, QA y revisión de estilo pueden fusionarse en un solo agente; la **auditoría de seguridad va siempre aparte** (fuente: DoD de Código, puntos 6 y 9) | El diff del implementador | Lista de hallazgos con severidad y propuesta | Orquestador: cada hallazgo se corrige o se rechaza con motivo escrito |
| **Revisor de estilo** | Comprobar lo semántico de [`code-style.md`](../conventions/code-style.md) que ninguna herramienta rechaza (naming, estructura, claridad, código muerto, colores fuera de lo que detecta el lint) | El diff del implementador | Hallazgos de estilo; propuestas de regla de lint si un fallo se repite | Orquestador; el lint/CI sigue siendo el juez de lo mecánico |
| **Auditor de seguridad** | Auditoría OWASP incondicional sobre toda implementación, antes de `finalizada` (DoD de Código, punto 9); nunca fusionado con QA ni estilo | El diff real | Informe por escrito: hallazgos, severidad, resolución | Orquestador comprueba que no quedan críticos/altos sin resolver; el propietario ve el resumen |
| **Traductor** | Rellenar los locales que falten (inglés como clave); puede paralelizarse por locale (único trabajo realmente independiente). **Solo abre PRs**, nunca escribe en BD ni cambia el inglés | Catálogo y locales del repo | `locales/*.json` del PR | El **`i18n:check`** del CI (claves y placeholders idénticos) y el orquestador para sentido y tono. Ver [`i18n.md`](i18n.md) |

Un mismo agente puede asumir varios roles solo si no viola las reglas de abajo (p. ej. QA y estilo en
una misma pasada de un agente que no escribió el código); el auditor de seguridad no se fusiona con
ellos.

## Puertas del usuario

Lo único que el propietario decide. Todo lo demás lo resuelven los agentes, los checks y la
verificación previa. **Nunca revisa código ni PRs.** Cada «**Puerta:**» de un flujo aparece aquí,
referenciada como `fichero` + número de paso.

| Puerta | Qué decide | Dónde se aplica |
|---|---|---|
| **Intención de producto o ambigüedad** | Cuando no hay un default razonable o el cambio altera el producto, el diseño o el alcance (identidad visual, UX visible, alcance de una v1, ambigüedad de requisitos): el agente propone un default recomendado y pregunta solo lo que no puede resolver, de una en una, con la recomendación. | [`feature.md`](feature.md) 1, [`bugfix.md`](bugfix.md) 1, [`new-module.md`](new-module.md) 1, [`release.md`](release.md) 1 (si hay duda de versión/alcance) |
| **Irreversible** | Lo que no se puede deshacer o toca producción/datos/secretos: promoción `staging → main` (PR con merge commit), migraciones productivas, secretos, borrados, reescritura de historia, tags/releases, acciones de setup solo-propietario y emergencia que toca `main`. Requiere orden explícita del propietario. | [`git.md`](git.md) 4, [`release.md`](release.md) 3 y 4, [`hotfix.md`](hotfix.md) 1 y 2, [`cicd.md`](cicd.md#puerta-de-usuario-ejecutada) |

**Ya no son puertas del propietario** (son automáticos o los resuelven los agentes):

- Aprobar specs y planes: la spec viva se actualiza con el delta de la tarea y el plan vive en el
  fichero de tarea; los revisa un segundo agente y los checks.
- Elegir tareas o arrancar sprints: el trabajo entra como cambio pequeño con su fichero en
  `docs/tasks/changes/`.
- Probar el preview para permitir el merge a `staging`: la verificación previa
  (`scripts/verify-local.sh` + `pnpm validation:plan --verify`) es la que bloquea; el propietario
  recibe el resultado y su feedback se trata como una petición nueva.
- Orden explícita de merge a `staging`: se hace squash automático cuando los checks requeridos y la
  verificación previa están en verde. La orden explícita se conserva para `staging → main` y tags.

## Reglas

1. **Contexto inyectado desde ficheros, nunca recordado.** Quien despacha arma el pack como texto desde ficheros: extracto de la spec viva + delta + convenciones + criterios de aceptación + rutas. Un subagente no asume lo que «ya se habló»; si le falta contexto, responde `NEEDS_CONTEXT` con lo que echa en falta (fuente: [`AGENTS.md`](../../AGENTS.md), «Contexto inyectado»).
2. **Determinismo antes que agentes.** Lint, typecheck, tests, CI, `check:traceability`, `check:docs-links`, `test:guardrails` y los hooks rechazan lo mecánico; los agentes solo deciden lo semántico. Si una regla de revisión falla de forma repetida, se propone convertirla en check ([`code-style.md`](../conventions/code-style.md#qué-se-hace-cumplir-y-cómo)).
3. **El implementador nunca despacha subagentes.** Todo el trabajo de su tarea lo hace él; la revisión llega después, del orquestador. Un subagente nunca despacha otros (fuente: [`AGENTS.md`](../../AGENTS.md)).
4. **El revisor nunca es el autor.** Quien escribió código o docs no aprueba su propia revisión ni su auditoría (fuente: [DoD](../conventions/definition-of-done.md)): revisión de tarea, QA, estilo y seguridad los hace otro agente con ojos nuevos. Si el orquestador escribe un cambio directamente, la revisión la hace otro agente.
5. **El bucle TDD no se parte.** Un solo agente lo ejecuta entero; partirlo pierde la intención.
6. **Paralelizar solo lo independiente** (p. ej. los locales de una traducción); sin estado compartido ni dependencias de orden.
7. **Los estados viven en los ficheros** (`pendiente` → `en curso` → `test` → `finalizada`) en `docs/tasks/changes/<slug>.md`, nunca en la memoria de nadie. El implementador marca `en curso`; el orquestador marca `test` (paso a revisión/QA/auditoría) y `finalizada` (solo al cumplir el [DoD](../conventions/definition-of-done.md)).
8. **Sin evidencia no hay «pasa».** Todo informe de un agente cita los comandos ejecutados y su salida; los secretos nunca aparecen en ella (fuente: [`AGENTS.md`](../../AGENTS.md), «Secretos»). La evidencia del plan de validación se guarda con `pnpm validation:plan --run --evidence <fichero>` y se comprueba con `--verify <fichero>`.
9. **Estados de respuesta de un subagente:** `DONE`, `DONE_WITH_CONCERNS`, `NEEDS_CONTEXT`, `BLOCKED`. Son el contrato del proceso SDD (subagent-driven development) que usa el orquestador, no una segunda fuente de verdad: solo `NEEDS_CONTEXT` está además en `AGENTS.md`. Una contradicción entre documentos se reporta como preocupación, no se tapa.

## Criterio de cierre de este documento

Está al día cuando cada rol de un flujo aparece en el mapa, cada puerta de usuario de un flujo aparece
en la tabla de puertas (solo las dos: producto/ambigüedad e irreversible), y ninguna regla contradice
`AGENTS.md` ni el DoD. Quien cambie un flujo revisa este fichero en el mismo PR.
