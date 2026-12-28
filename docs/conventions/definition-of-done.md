# Definition of Done

El `estado` de una tarea (en `docs/tasks/changes/<slug>.md`) avanza `pendiente` → `en curso` →
`test` → `finalizada`: `test` es la fase de revisión, QA y auditoría tras implementar. Una tarea pasa
a `estado: finalizada` solo cuando cumple **todos** los puntos de su tipo. Quien la implementó no
puede aprobar su propia revisión ni su propia auditoría: lo hace un agente distinto con ojos nuevos.
El propietario solo interviene en las dos puertas de [`docs/flows/agents.md`](../flows/agents.md)
(producto/ambigüedad e irreversible); el resto lo deciden los checks y la verificación previa.

Una tarea puede combinar tipos (p. ej. código + docs): cumple la unión.

## Código (feature, bugfix, refactor)

1. Tests escritos primero (TDD); los de bugfix incluyen un test de regresión que falla sin el fix.
2. `pnpm lint`, `pnpm tsc`, `pnpm test` (y `pnpm test:db` con el stack local si toca `db-tests`) y los builds afectados
   en verde en local, con la salida leída. `pnpm validation:plan` marca los checks del diff y
   `pnpm validation:plan --verify <evidencia>` los da por buenos.
3. CI en verde en el PR (jobs `admin`, `android`, `supabase`, `guard-secrets`, `commitlint`,
   `ai-docs` y el check de Vercel) con el título del PR en Conventional Commits.
4. Docs y flujos (`docs/flows/`) actualizados si cambia el comportamiento; `pnpm check:docs-links` en
   verde.
5. **Cumplimiento de ADRs aplicables**: la tarea declara en su frontmatter `adrs: [NNNN, …]` (los ADRs que tocan el cambio, p. ej. `0004` bordes, `0007` errores, `0008` fechas/moneda, `0006` realtime) y su implementación los respeta. Lo mecánico se apoya en los checks deterministas de cada ADR (schemas zod compartidos, reglas ESLint propias, check de i18n); lo no automatizable lo verifica la revisión de ojos nuevos (punto 6). Un cambio no puede contradecir un ADR aprobado sin un ADR nuevo que lo sustituya.
6. **QA con ojos nuevos**: un agente que no escribió el código revisa bugs, casos límite, estilo contra `docs/conventions/code-style.md`, cumplimiento de los ADRs declarados en el frontmatter y los criterios de aceptación de la spec viva/delta. Los hallazgos se corrigen o se rechazan con motivo.
7. **Paridad de clientes declarada**: la tarea dice qué cambia en el panel, en la app Android y en la
   PWA, o por qué no cambia en alguno, siguiendo [`client-parity.md`](client-parity.md). Un módulo
   tocado en dos clientes y olvidado en el tercero no está terminado.
8. **Changelog de la app**: si el cambio llega a un APK, sube `versionName`/`versionCode` y añade
   su entrada en `apps/android/app/src/main/java/com/rferic/zero27apps/Changelog.kt`, en los nueve
   idiomas, con las notas de lo que el propietario va a notar. `ChangelogTest` y
   `pnpm check:android-changelog` fallan si la versión en curso no tiene entrada; una versión sin
   changelog no está terminada.
9. **Auditoría de seguridad obligatoria e incondicional (OWASP)** en toda implementación — se ejecuta con la [checklist de seguridad](security-checklist.md) (controles concretos por punto A01–A11, incluido el cliente Android) —feature, bugfix y refactor, sin importar el ámbito del cambio—, por un agente distinto del autor, **antes de marcar `finalizada`** (requisito explícito del usuario). Mínimo:
    - Control de acceso y autorización: ¿cada ruta/acción comprueba quién es y qué puede hacer? (A01)
    - Inyección y validación de entrada: zod en los bordes, consultas parametrizadas, sin HTML/URL sin sanear (A03)
    - Autenticación y gestión de sesión/tokens: caducidad, rotación, revocación; nunca tokens inmortales (A07)
    - Exposición de datos: respuestas sin campos de más, errores sin detalles internos, sin secretos en cliente (`NEXT_PUBLIC_*`), logs o git (A02, A05)
    - Configuración segura y cadena de suministro: dependencias nuevas justificadas, acciones de CI de terceros fijadas por SHA de commit (las `actions/*` de GitHub pueden ir en tag mayor), permisos mínimos (A05, A06, A08)
    - Registro y diseño inseguro: fallos explícitos, límites de uso (rate limiting) en superficies públicas (A04, A09)

    El resultado queda por escrito (hallazgos, severidad, resolución) en el informe de la tarea/PR. Hallazgos críticos o altos sin resolver bloquean `finalizada`.

10. **Spec viva y trazabilidad**: el delta de spec del cambio está fusionado en `docs/specs/<área>.md`,
    cada requisito tocado tiene al menos un test existente en `docs/specs/traceability.json`, y
    `pnpm check:traceability` pasa. El **converge** está hecho: la tarea lista requisitos sin
    cobertura o desviados y los corrige o los documenta como desviación conocida.

## Entrega al propietario

1. **Verificación previa ejecutada**, no prometida: `scripts/verify-local.sh` en verde (también corre
   en el job `supabase` del CI), `pnpm validation:plan --run --evidence <fichero>
   --verify <fichero>` en verde y la checklist de
   `docs/flows/pre-delivery-verification.md` completada (suites, build, rutas del panel con sesión,
   endpoints, APK instalado si toca). La salida se pega en la tarea/PR.
2. Un error encontrado ahí se corrige y se cubre con un test de regresión o una comprobación del
   script antes de volver a anunciar nada.
3. El merge a `staging` es automático con los checks y la verificación previa en verde; la promoción
   `staging → main` sigue necesitando la orden explícita del propietario (puerta irreversible).

## Docs

1. Revisada por un segundo agente: coherencia con la spec viva, los flujos y el código real.
2. Rutas, comandos, jobs y nombres citados verificados contra el repo (`pnpm check:docs-links`).
3. Sin contradicciones con `AGENTS.md`, `docs/specs/` ni `docs/conventions/*`.
4. Si documenta algo que toca credenciales, tokens o configuración sensible: auditoría de seguridad como en Código (punto 9).

## Infra (CI, deploy, config, dependencias)

1. Cumple los puntos 2–4 de Código, y `docs/flows/` refleja el cambio.
2. Evidencia real de comportamiento: el check falla cuando debe fallar y pasa cuando debe pasar
   (salida de `gh pr checks`, logs de run, tests negativos de `pnpm test:guardrails`), no solo
   "verde".
3. **Auditoría de seguridad (OWASP)** como en Código (punto 9), con énfasis en secretos, permisos
   del workflow, `pull_request_target`, acciones de terceros y exposición de credenciales.

## Diseño (identidad, tokens, mockups)

1. Mockup/propuesta aceptado explícitamente por el propietario cuando hay una decisión de producto o
   diseño (puerta de producto/ambigüedad), no asumido; si sigue la spec viva (`docs/specs/ui.md`) no
   necesita puerta.
2. Tokens con valores claro y oscuro; contraste verificado en ambos modos.
3. Si el diseño se implementa como código, aplica además Código.
