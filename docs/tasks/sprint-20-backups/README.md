---
id: sprint-20-backups
titulo: Backups configurables, visibles y verificados
area: infra + core + web
estado: cerrado 2026-12-06 · 6/7 finalizadas · 07 parcial (2ª copia pendiente) · aceptado por el propietario
spec: docs/superpowers/specs/2026-12-04-backups-config.md
plan: docs/superpowers/plans/2026-12-04-backups-config.md
---

# Sprint 20 — Backups gobernados desde el panel

El motor de backup ya existe y está en verde: `pg_dump` cifrado y deduplicado con restic sobre R2,
retención 7/4/12, verificación de integridad, runbook y simulacro. Este sprint **no lo reescribe**:
lo gobierna y lo demuestra.

Lo que se entrega: historial con la versión de esquema de cada dump, frecuencia (horaria por
defecto), hora y retención configurables, acciones desde el panel (backup ahora, simulacro, probar
credenciales, restaurar en un destino no productivo), runbook generado con el snapshot rellenado,
modo mantenimiento y una segunda copia en otro proveedor.

## Decisiones cerradas (propietario, 2026-12-04)

- **Frecuencia horaria por defecto.** El dump son 900 KB y ~430 KiB por snapshot: la ventana de
  pérdida pasa de 24 h a 1 h sin coste.
- **El panel no restaura producción.** Prepara el destino nuevo, enseña el diff de filas y rellena
  el runbook; la conmutación (cambiar `SUPABASE_DB_URL` y redesplegar) la decide el propietario.
  Restaurar la BD desde la app que vive en esa BD no es una recuperación, es un bucle.
- **Credenciales fuera del panel.** Siguen en GitHub Secrets; el panel informa y prueba en solo
  lectura. Guardarlas en la BD que se respalda impediría restaurar tras perder la BD.
- **Simulacro trimestral programado**, con la edad visible y badge cuando envejece.
- **Segunda copia** (`restic copy`) para dejar de aceptar «pierdo el bucket, pierdo todo».

## Tareas

| # | Tarea | Área | Entregable | Depende |
|---|---|---|---|---|
| 01 | [Esquema, catálogo y servicio de configuración](task-01.md) | sql + core | `0044_backups.sql`, `backup_runs`, claves `backups.*`, `isBackupDue`, `retentionArgs` | — |
| 02 | [Modo mantenimiento](task-02.md) | core + web | escrituras bloqueadas con `503 maintenance`, indicador en el panel | 01 |
| 03 | [Tick, claim y ejecución programada](task-03.md) | web + ci | endpoint de decisión, claim idempotente, workflow cada 15 min, reporte | 01 |
| 04 | [Panel: estado, historial y acciones](task-04.md) | web | `/panel/backups`, *Backup ahora*, *Probar credenciales* | 03 |
| 05 | [Simulacro programado y desde el panel](task-05.md) | ci + web | `restore-drill.yml` trimestral, resultado y badge | 04 |
| 06 | [Restaurar a un destino no productivo](task-06.md) | web + ci | URL cifrada de un solo uso, recuentos por tabla, diff | 04 |
| 07 | [Runbook, segunda copia y documentación](task-07.md) | core + docs | markdown con snapshot, `restic copy`, `docs/infrastructure.md` | 06 |

Orden: 01 → 02 → 03 → 04 → 05 → 06 → 07. La 02 es independiente de la 03 en adelante y puede
hacerse en paralelo. Auditoría de seguridad al final, obligatoria por ser infra.

## Puertas

- [x] Spec aprobada (2026-12-04; arranque pedido por el propietario el 2026-12-05).
- [x] Plan aprobado (2026-12-05).
- [ ] `GITHUB_DISPATCH_TOKEN` (PAT fine-grained: solo este repo, solo `Actions: write`, caducidad
      12 meses) en Vercel.
- [ ] Segundo bucket y sus secretos (`RESTIC_REPOSITORY_2`, `AWS_ACCESS_KEY_ID_2`,
      `AWS_SECRET_ACCESS_KEY_2`, `RESTIC_PASSWORD_2`).
- [ ] Aceptación del propietario en staging.

## Cierre (2026-12-06)

Aceptado por el propietario y promovido a producción. T01–T06 `finalizada`; la auditoría de
seguridad se hizo y sus hallazgos están corregidos (guard por ref, URL de destino de un solo uso,
sesión obligatoria, inyección cerrada, acciones solo en producción). T07 queda **parcial**: el
runbook y la documentación están, pero la segunda copia (`restic copy`) espera a que el propietario
cree el bucket y sus secretos; se registra como excepción, no como trabajo terminado.
