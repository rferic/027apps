# Flujo: nuevo módulo (metodología para agentes)

> **Estado: metodología v2** (2026-12-28). Fuente canónica del contrato:
> [`docs/ai/module-system.md`](../ai/module-system.md). La spec vigente del comportamiento vive en
> [`docs/specs/`](../specs/README.md) (`modules.md`, `parity.md`, `ui.md`). La skill de proyecto
> `new-module` (`.opencode/skills/new-module/SKILL.md`) ejecuta este flujo paso a paso; este
> documento es la metodología. Las dependencias del Core se listan en la tabla §5: la skill debe
> **detectarlas y detener al agente**, no inventarlas. Un módulo es una tarea de tipo **feature**
> (con DDL): sigue [`feature.md`](feature.md) completo y añade lo de abajo. Roles y puertas:
> [`agents.md`](agents.md).

## 1. Cuándo se usa

- **Sí**: el propietario pide crear, planificar o definir un módulo nuevo.
- **No**: cambios dentro de un módulo existente (usa `feature.md` o `bugfix.md`) ni cambios del
  Core (usa el flujo del Core).
- **No** si lo que se pide es una pantalla, un recurso o una tabla transversal que pertenece al
  Core: primero se decide si es módulo o Core con la spec de diseño archivada (§4) y la spec viva.
  Un módulo no reabre el Core.

### 1.1 Supuestos, defaults y preguntas que cambian el diseño

**No hay cuestionario fijo.** El agente rellena primero la sección «Supuestos y decisiones» del
fichero de tarea `docs/tasks/changes/<slug>.md` con lo que puede deducir de la petición, la spec
viva y el contrato de módulos, y **solo pregunta al propietario lo que de verdad cambia el diseño o
el alcance**, de una en una y con una recomendación.

Reglas:

1. **No preguntes lo que ya está en `docs/ai/module-system.md`** ni lo que la petición del
   propietario ya responde. Si hay un default razonable, aplícalo y anótalo como supuesto.
2. **Cada pregunta lleva recomendación**: «¿Exponemos escritura en MCP? Propongo no (solo lectura)
   porque …». Si el propietario no responde o confirma el default, se implementa el default.
3. **Decisiones que siempre quedan escritas** (por respuesta del propietario o como default
   aceptado) antes de implementar, porque el CI las exige:
   - **¿Expone MCP?** (default: no, salvo caso de lectura claro).
   - **Qué tools** expone: nombre, `kind` (`read`/`write`), scopes y la operación de dominio detrás
     de cada una. Una tool, una operación (default: `read` de las operaciones principales; `write`
     solo con petición explícita).
   - **`audience`** (`user`/`admin`) y **`exposure`** (`default`/`optional`) (default: `user`,
     `default` para las lecturas principales y `optional` para el resto).
   - **Qué preguntas responde** (`mcp.description` y `mcp.questions`), en inglés, tal como las haría
     una persona.
4. **Identidad y manifest con defaults**: `key` kebab-case, `name` en inglés, `branding` con
   descripción, icono SVG monocromo y color de los slots del DS, `version: 1.0.0`, `is_public:
   false`, locales de los 9 idiomas. El propietario solo decide si hay una elección de producto
   real (nombre, icono/color de marca) o ambigüedad de alcance.
5. **Límites de v1 y no-objetivos**: si el propietario no los concreta, el agente propone un alcance
   mínimo razonable y lo anota; solo pregunta si hay dos alcances incompatibles que cambian el
   diseño.

### 1.2 Ejemplo de preguntas que sí cambian el diseño

- «¿Las alertas de vencimiento avisan también sin el módulo Eventos/Fechas instalado? Propongo no:
  sin Fechas no se ofrece el interruptor y el módulo no avisa de nada (menos superficie y un solo
  dueño de recordatorios).»
- «¿La escritura de MCP se expone a la familia o solo lectura? Propongo solo lectura en v1.»

Todo lo demás (nombres de tablas, categorías de ajustes, endpoints, pantallas, tests, i18n,
accesibilidad, patrón de acciones al pie, `Select`, datepicker, capitalización) lo deciden la spec
viva y las convenciones: no se pregunta.

## 2. Roles y puertas

- **Orquestador:** conduce la metodología, escribe supuestos, delta de spec y plan en la tarea, arma
  el contexto de los subagentes y marca `test` y `finalizada`.
- **Implementador:** ejecuta la tarea con TDD en un solo bucle y marca `en curso` al arrancar.
- **Revisor de tarea, QA, estilo y auditor de seguridad:** nunca el autor; la auditoría de
  seguridad es incondicional (DoD de Código, punto 9) y no se fusiona con QA ni estilo.
- **Traductor:** rellena locales cuando falten.

**Puertas del propietario (solo dos, ver [`agents.md`](agents.md)):**

- **Intención de producto o ambigüedad** que cambia el diseño (identidad visual, alcance de v1,
  elección de nombre/icono, exposición MCP que cambie el producto). El agente propone default.
- **Lo irreversible**: promoción a producción, migraciones productivas, secretos, borrados,
  reescritura de historia, tags/releases.

**No son puertas**: aprobar el delta de spec o el plan, aceptar el mockup cuando sigue los defaults,
probar el preview para mergear a `staging` ni ordenar el merge a `staging`. La verificación previa
y los checks deciden; el merge a `staging` es automático cuando están en verde.

## 3. Flujo de la skill (resumen canónico)

| # | Paso | Artefacto | Puerta |
|---|---|---|---|
| 1 | **Intake**: idea, necesidad, funcionalidades y concepto general; lo que falte se propone como supuesto | `docs/tasks/changes/<slug>.md` con «Supuestos y decisiones» | Solo si hay ambigüedad de producto |
| 2 | **Ejemplos**: apps similares y patrones que encajan o no (el agente los aporta; no bloquea) | notas en la tarea | — |
| 3 | **Identidad y manifest**: nombre, icono/logo y propiedades con defaults | propuesta + manifest borrador | Solo si hay elección de producto real |
| 4 | **Análisis y enriquecimiento**: propuesta enriquecida, mejoras, encaje con Core y entidades; decisiones y dudas | análisis en la tarea | — |
| 5 | **Spec viva + mockup**: delta de requisitos (`REQ-<área>-NNN`, Given/When/Then) para `docs/specs/` y, si hay UI, mockup HTML+JS de móvil y panel | delta en la tarea + `docs/specs/<área>.md` + `docs/mockups/<key>/index.html` | Solo si hay decisión de producto/diseño |
| 6 | **Plan**: ficheros exactos, comandos, tests y criterios en el fichero de tarea | sección de plan/tareas de la tarea | — |
| 7 | **Implementación**: scaffold, TDD, revisión/auditoría y, si el Core existe, install/activate | código, tests y docs del módulo | — |
| 8 | **Converge y verificación previa**: trazabilidad, plan de validación, `verify-local.sh`, evidencia | evidencia en la tarea/PR | — |
| 9 | **Merge y cierre**: squash automático a `staging` con checks y verificación en verde; landing actualizada; tarea `finalizada` | PR y módulo cerrado | La promoción a `main` es la puerta irreversible, aparte |

## 4. Detalle por fases

### Fase 1 — Intake

**Objetivo:** entender la idea antes de escribir nada. **Salida:** brief y supuestos en la tarea.

- Lee la petición y la spec viva; escribe objetivo, necesidad y límites de v1 con lo que ya se sabe.
- Aplica el modelo §1.1: anota supuestos y defaults y haz solo las preguntas que cambian el diseño.
- **Stop condition:** si no hay ni idea ni necesidad clara, pide el mínimo imprescindible (una
  pregunta con recomendación) y detente; no avances con un supuesto vacío.

### Fase 2 — Ejemplos

**Objetivo:** aprender de soluciones existentes. **Salida:** lista de patrones reutilizables.

- Si el propietario no da referencias, el agente propone dos o tres y anota qué patrón se reutiliza
  y cuál no encaja con 027Apps. No bloquea.

### Fase 3 — Identidad y manifest

**Objetivo:** proponer la identidad y el borrador del manifest. **Salida:** manifest borrador.

- Propón valores por defecto con motivo: `key` kebab-case, `name` en inglés, `branding`
  (descripción, icono SVG monocromo y color de los 9 slots del DS), `is_public`, `version`.
- Pregunta solo si hay una decisión de producto real (nombre, icono/color de marca).
- Valida el borrador contra [`docs/ai/manifest.schema.json`](../ai/manifest.schema.json) y el
  contrato de [`docs/ai/module-system.md`](../ai/module-system.md).
- No rellenes capacidades que el módulo no use; cada capacidad declarada exige su documento.

### Fase 4 — Análisis y enriquecimiento

**Objetivo:** convertir la idea en una propuesta profesional. **Salida:** análisis con decisiones
y dudas en la tarea.

- Analiza la idea y los ejemplos; saca conclusiones.
- Propón una idea enriquecida con todas las características y sugiere mejoras para debatir.
- Revisa el encaje con el proyecto, sus entidades y el Core (participantes, grupos, permisos,
  realtime, notificaciones, API, MCP).
- Detecta puntos mal definidos, contradictorios o problemáticos, y propón alternativas con default.
- Registra las decisiones y las dudas abiertas en la tarea.

**Stop condition:** si el módulo necesita una capacidad del Core que no existe y el propietario no
acepta entregarlo en modo «spec + dominio» sin esa capacidad, se para y se replantea.

### Fase 5 — Spec viva y mockup

**Objetivo:** delta de requisitos en la spec viva y, si hay UI, mockup que siga los estándares.
**Plantillas:** `.opencode/skills/new-module/templates/module-spec.md`, `state.md` y
[`docs/specs/_template.md`](../specs/_template.md).

**Contenido mínimo del delta de spec** (requisitos `REQ-<área>-NNN` con Given/When/Then):

- Problema, límites de v1 y no-objetivos.
- Modelo de datos: tablas con `group_id`, RLS, referencias a `participants` (nunca `profiles`),
  migraciones `up`/`down` reversibles; el `down` no borra dinero.
- Superficie: API `/api/v1` (endpoints, métodos, esquemas, errores, paginación, filtros,
  idempotencia, scopes y rate limits), settings, i18n, tools MCP (`kind` + scopes), eventos y
  canales, páginas de admin y hooks.
- Seguridad: modelo de amenazas, authz, RLS, validación zod, secretos, datos familiares,
  auditoría y dependencias.
- Tests: dominio, API, RLS, integración, MCP, migraciones, E2E y seguridad, cada requisito enlazado
  en `docs/specs/traceability.json`.
- Documentación por capacidad y criterios de aceptación verificables.

**Mockup:** artefacto HTML+JS en `docs/mockups/<key>/` con vista móvil y vista del panel de
administración. Si la UI sigue los estándares de la spec viva (`docs/specs/ui.md`), el mockup es una
comprobación, no una puerta; si hay una dirección visual nueva o una elección de producto, se
consulta como puerta de producto/ambigüedad. Aplica igualmente el estándar de botones al pie,
`Select`, datepicker y capitalización.

**Verificación:** coherencia con el contrato de `docs/ai/module-system.md` y con `feature.md`.

### Fase 6 — Plan

**Objetivo:** plan en el fichero de tarea (`docs/tasks/changes/<slug>.md`) con ficheros exactos,
comandos, tests y criterios de aceptación. **Verificación:** cubre todos los requisitos del delta.
No necesita aprobación del propietario.

### Fase 7 — Implementación

**Scaffold:** `packages/<key>/` con `manifest.json`, DDL `up`/`down`, settings, locales, documentos
por capacidad y esqueleto de UI. El contrato del manifest se consulta en
[`docs/ai/module-system.md`](../ai/module-system.md); no se duplica aquí.

**TDD:** dominio puro primero (dinero con unidades menores, redondeo determinista, suma de reparto
== total, casos de uso con repositorios inyectados), después schemas zod en los bordes, después
API/UI cuando exista el Core. Un solo agente ejecuta el bucle rojo → verde → refactor.

**Web pública:** la implementación incluye la ficha del módulo en
[`docs/ai/landing.md`](../ai/landing.md) y en las dos páginas públicas (`/` y `/self-host`):
estado, descripción, tres características y, cuando pasa a `available`, una captura real con datos
de demo. Las claves nuevas se traducen en los 9 idiomas y `pnpm i18n:check` queda en verde. Sin esta
actualización la tarea no se cierra.

**Revisión y auditoría:** revisión de tarea (segundo agente) contra la spec viva y el plan; QA con
ojos nuevos; revisor de estilo; **auditoría de seguridad OWASP incondicional** y específica (RLS en
todas las tablas, accesos cruzados, scopes mínimos, tools `write` no expuestas, secretos cifrados).
Críticos/altos sin resolver bloquean `finalizada`.

**Instalación y activación (cuando exista el Core):** validar el manifest, verificar digests, aplicar
migraciones `up` en transacción y conceder los privilegios del esquema (lo hace el instalador:
`usage` + DML a `authenticated`, todo a `service_role`), sembrar settings/i18n y registrar. El DDL
corre como `module_installer` y solo puede referenciar `public` en
`public.core_current_user_id()` (RLS) y `references public.profiles(...)` con `on delete set null`
(D16). Activar/desactivar sin tocar DDL; desinstalar revierte `down`, borra el esquema y limpia
settings/translations con `source: module:<key>` y borra el registry. Confirmación explícita del
super_admin del diff del DDL antes de install/uninstall.

**Stop condition:** si falta una pieza del Core (registry, suite RLS, DS, i18n, instalador, API,
shell del admin), no inventes stubs ni endpoints provisionales. Entrega lo verificable y reporta; el
módulo queda en `test` con la lista de bloqueos.

### Fase 8 — Converge, verificación y merge

- **Converge:** `pnpm check:traceability` y revisión de los requisitos del área contra código y
  tests; lista en la tarea los que queden sin cobertura o desviados.
- **Verificación previa:** `pnpm validation:plan --run --evidence <fichero> --verify <fichero>`,
  `scripts/verify-local.sh` y la checklist de [`pre-delivery-verification.md`](pre-delivery-verification.md)
  en verde, con la evidencia en la tarea/PR.
- **Merge:** squash automático a `staging` cuando los checks y la verificación están en verde; no
  necesita orden del propietario. La promoción a `main` es un PR `staging → main` aparte con merge
  commit y **orden explícita del propietario** (puerta irreversible).
- **Cierre:** verificar el despliegue en staging y pasar la tarea a `finalizada`.

## 5. Stop conditions por dependencia del Core

| Dependencia | Cómo detectarla | Qué hace el agente |
|---|---|---|
| Esquema zod + script de registry | no existe en `packages/` ni en scripts | escribe el manifest contra el contrato; validación mecánica **bloqueante** |
| Suite de tests RLS | no existe (`packages/db-tests`) | escribe los tests de aislamiento; no los ejecuta contra una BD inexistente |
| Componentes del DS + Storybook | no existen | no implementa UI; entrega spec + dominio + API sin UI |
| Pipeline `i18n:scan`/`i18n:check` | no existe | escribe claves y locales; verificación **bloqueante** |
| Instalador en runtime | no existe | no declara install/activate/uninstall |
| API `/api/v1` del Core | no existe | no implementa endpoints dependientes; dominio puro + schemas |
| Shell del admin | no existe | no implementa `admin_pages` |

**Regla:** un módulo no se marca `finalizada` mientras una capacidad declarada en su manifest no
tenga su verificación real. Se marca `test` con la lista de bloqueos y se reporta.

## 6. Checklist de cierre

- [ ] Supuestos y decisiones registrados en `docs/tasks/changes/<slug>.md` (incluidas las cuatro
      decisiones MCP: exponer, tools, audience/exposure y preguntas) y delta de spec fusionado en
      `docs/specs/<área>.md` con sus tests en `docs/specs/traceability.json`.
- [ ] Plan en la tarea con ficheros, comandos, tests y criterios de aceptación.
- [ ] `packages/<key>/manifest.json` cumple el contrato de `docs/ai/module-system.md`, sin
      placeholders y con digests calculados.
- [ ] DDL `up`/`down` reversibles; `group_id` en todas las tablas; RLS; referencias a
      `participants`, nunca `profiles`.
- [ ] Settings con categoría `snake_case(key)`; `is_secret` cifrado; sin secretos en el manifest.
- [ ] i18n: inglés como clave; locales del set; `i18n:check` en verde.
- [ ] Tools MCP con `kind` y scopes; las `write` no se exponen por defecto.
- [ ] Eventos y canales coherentes; `members_fn` security definer.
- [ ] Páginas de admin de un segmento, componente en su ruta y rol correcto.
- [ ] Documentación por capacidad; cada nombre declarado aparece en su documento.
- [ ] Tests: dominio, contrato del manifest, aislamiento RLS, i18n.
- [ ] Landing pública actualizada: catálogo, `/`, `/self-host`, captura real si es `available` y
      traducciones en los 9 idiomas.
- [ ] Auditoría de seguridad OWASP con críticos/altos resueltos.
- [ ] Instalación/activación/desinstalación probadas (cuando exista el instalador).
- [ ] Converge en verde (`check:traceability`) y evidencia de `validation:plan` + `verify-local.sh`
      en la tarea/PR; merge a `staging` automático y despliegue sano verificado.

## 7. Errores comunes (observados en el escenario base)

1. Empezar por el código sin delta de spec ni supuestos registrados.
2. Preguntar al propietario lo que ya tiene un default razonable o está en la spec viva; hacer
   cuestionarios largos en vez de preguntas que cambian el diseño con recomendación.
3. Inventar registry, instalador o suite RLS «provisionales».
4. Poner `group_id` solo en algunas tablas.
5. Referenciar `profiles` en vez de `participants`.
6. Sembrar scopes en BD (viven en código).
7. Usar colores hex libres en `branding.color`.
8. Olvidar el `down` o los digests de las migraciones.
9. Declarar capacidades sin su documento asociado.
10. Exponer tools MCP `write` por defecto.
11. Marcar `finalizada` con capacidades bloqueadas por el Core.
12. Generar la UI sin el mockup/estándar de UI de la spec viva (dock, `Select`, datepicker,
    capitalización).
13. Implementar el módulo y dejar la web pública (o `docs/ai/landing.md`) desactualizada.
14. Omitir la trazabilidad requisito → test o dejar requisitos sin converger.

## 8. Referencias

- Contrato canónico: [`docs/ai/module-system.md`](../ai/module-system.md)
- Esquema del manifest: [`docs/ai/manifest.schema.json`](../ai/manifest.schema.json)
- Spec viva: [`docs/specs/README.md`](../specs/README.md) (`modules.md`, `parity.md`, `ui.md`, `delivery.md`)
- Especificaciones históricas (archivo): `docs/superpowers/specs/2026-10-26-modulo-system.md` §3–§4, §10 y `2026-10-24-027apps-design.md` §4, §9, §11
- Feature base: `docs/flows/feature.md` · Roles y puertas: `docs/flows/agents.md`
- i18n: `docs/flows/i18n.md` · CI/migraciones: `docs/flows/cicd.md`
- DoD: `docs/conventions/definition-of-done.md` · Seguridad: `docs/conventions/security-checklist.md`
- ADRs: `0004` (bordes), `0007` (errores), `0008` (fechas/moneda), `0009` (realtime)
- Skill y plantillas: `.opencode/skills/new-module/`
