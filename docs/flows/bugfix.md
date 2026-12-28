# Flujo: bugfix

Corregir un defecto no urgente. Si hay producción rota ahora mismo, usa [`hotfix.md`](hotfix.md).
Obligaciones en [`AGENTS.md`](../../AGENTS.md); cierre en
[`definition-of-done.md`](../conventions/definition-of-done.md); roles y puertas en
[`agents.md`](agents.md).

## Pasos

| # | Paso | Ejecuta | Revisa / verifica | Decide el propietario |
|---|---|---|---|---|
| 1 | **Reproducir y diagnosticar**: reproducción fiable y **causa raíz** identificada (no solo el síntoma). Se documenta en el fichero de tarea/PR. Si el arreglo cambia comportamiento especificado, escribe el delta en `docs/specs/<área>.md` | Implementador (skill `systematic-debugging`) | Orquestador: la causa explica el síntoma | **Puerta (solo si hay ambigüedad de producto):** el agente propone el default y pregunta solo si cambia el diseño |
| 2 | **Arranque**: rama `fix/<slug>` desde `staging` y fichero de tarea a `estado: en curso` | Implementador (marca `en curso`) | — | — |
| 3 | **Test de regresión** que **falla** antes del fix; se ejecuta y se lee la salida roja | Implementador | La salida demuestra que falla por la causa raíz | — |
| 4 | **Fix mínimo** hasta verde; refactor sin ampliar alcance | Implementador | `pnpm validation:plan` según lo tocado (lint, tsc, test, build si aplica) con salida leída | — |
| 5 | **Autorevisión** y PR pequeño contra `staging` con título `fix(...)`; el orquestador pasa el fichero de tarea a `estado: test` | Implementador (PR) / Orquestador (`test`) | CI: jobs `admin`, `android`, `supabase`, `guard-secrets`, `commitlint`, `ai-docs`; Vercel preview | — |
| 6 | **Revisión de la tarea y QA con ojos nuevos**: ¿el test cubre la causa raíz y no solo el caso reportado? ¿hay regresiones vecinas? Estilo contra `code-style.md` | Orquestador + agente QA (distinto del autor) | Criterios de aceptación del bug y de la spec viva | — |
| 7 | **Auditoría de seguridad OWASP, incondicional**, también en fixes pequeños (DoD de Código, punto 9) | Auditor de seguridad | Orquestador comprueba hallazgos resueltos | Ve el resumen del informe |
| 8 | **Converge + verificación previa**: `pnpm check:traceability`, `pnpm validation:plan --run --evidence <fichero> --verify <fichero>`, `scripts/verify-local.sh` si toca rutas/endpoints y la checklist de [`pre-delivery-verification.md`](pre-delivery-verification.md); requisitos desviados listados en la tarea | Implementador / Orquestador | Evidencia pegada en la tarea/PR | — |
| 9 | **Merge** squash automático a `staging` cuando los checks y la verificación previa están en verde (sin orden explícita); verificar despliegue en staging (`/api/health` `ok`) y cerrar: el orquestador marca `estado: finalizada`. La promoción a producción es el PR `staging → main` con merge commit y orden explícita ([git](git.md#4-integración-y-promoción)) | Orquestador | Checks requeridos en verde y verificación previa en verde | **Puerta (irreversible):** solo para la promoción `staging → main` |

## Criterio de cierre

`finalizada` cuando el test de regresión falla sin el fix y pasa con él, la causa raíz está
documentada, el delta de spec (si aplica) está fusionado en la spec viva, la auditoría de seguridad
está hecha y el DoD de Código se cumple, con el fix mergeado en `staging` y desplegado.
