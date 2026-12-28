---
id: <slug-del-cambio>
titulo: <título corto>
rama: <feature|fix|docs|chore>/<slug>
estado: pendiente # pendiente | en curso | test | finalizada
base: origin/staging
---

# <Título corto>

**Objetivo:** una o dos frases del resultado observable.

**Fuente:** <petición del propietario, incidente, auditoría, spec histórica…>

## Supuestos y decisiones

- **Supuesto:** <lo que se asume sin preguntar; si el propietario no lo corrige, se aplica>
- **Default propuesto:** <cuando hay una opción razonable, cuál y por qué>
- **Preguntas al propietario (solo si cambian el diseño):** <ninguna | una por línea, con recomendación>

## Specs (delta de la spec viva)

- `REQ-<área>-NNN` — <nuevo | cambia: antes/después | retira: motivo>. El delta se fusiona en
  `docs/specs/<área>.md` y su test en `docs/specs/traceability.json` en este mismo PR.
- Si el cambio no altera comportamiento especificado, dilo: «sin delta de spec» y el motivo.

## Superficies (paridad de clientes)

- **Panel (`/panel`):** <qué cambia o «no cambia» + motivo>
- **App Android (APK: `versionName` + `Changelog.kt` si llega al APK):** <qué cambia o «no cambia» + motivo>
- **PWA (`/app`):** <qué cambia o «no cambia» + motivo>
- **i18n (9 idiomas) / contrato API-OpenAPI / landing:** <qué cambia o «no aplica» + motivo>

## Tareas

- **T1:** <acción>. Route: <directo | blocker>. Status: <pendiente | done>

## Log / evidencia

- **L1:** <investigación, hallazgos, comandos ejecutados y su resultado; sin secretos>
- **Evidencia de validación:** `pnpm validation:plan` y, si aplica,
  `pnpm validation:plan --run --evidence <fichero> --verify <fichero>`; `pnpm lint`, `pnpm tsc`,
  `pnpm test`, build afectado y checks nuevos en verde, con el recuento o extracto leído.

## Pendientes

- <nada | qué queda, por qué y quién puede desbloquearlo>
