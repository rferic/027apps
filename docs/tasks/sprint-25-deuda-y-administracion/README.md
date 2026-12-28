---
id: sprint-25-deuda-y-administracion
titulo: Cerrar la deuda corta y abrir el catálogo MCP de administración
area: core + web + app
estado: cerrada 2026-12-14 · 9 de 9 tareas · lotes A y B en producción
spec: docs/tasks/backlog.md
plan: docs/tasks/sprint-24-mcp/plan.md (fase 2)
---

# Sprint 25 — Deuda corta y administración por MCP

El propietario quiere los dos frentes que quedaron abiertos al cerrar el 24, y en este orden: primero
la deuda corta, que quita promesas falsas y un agujero real; después la fase 2 del catálogo MCP, que
expone la administración de la instancia a un asistente. No compiten: uno es una semana corta de
arreglos verificables, el otro el trabajo grande del sprint.

## Lote A — Deuda corta

| # | Tarea | Entregable |
|---|---|---|
| 01 | Importador del panel: 2 MB reales | La subida de Splitwise va por un route handler con el límite que anuncia, o el texto dice la verdad |
| 02 | Widget de NotNow: «Nothing pending» con pendientes | La clave elige «sin fechas» cuando hay pendientes sin fecha, no «nada pendiente» |
| 03 | Guía de iOS: la promesa de las barras | Texto cierto en los nueve idiomas |
| 04 | Deuda OAuth de la auditoría | Riesgos aceptados escritos y e2e de la Server Action del consentimiento |
| 05 | Backups: secretos en `backup-production` | Entorno con los seis valores, workflows con `environment:` y secretos de repo borrados |

La 05 está bloqueada por el propietario: los valores solo los puede pegar él (Settings →
Environments → `backup-production`). El resto puede ir en paralelo.

## Lote B — Catálogo MCP de administración (fase 2)

| # | Tarea | Entregable |
|---|---|---|
| 06 | Diseño de `admin_actions` e `idempotency_keys` | Tablas, claves, retención y contrato de las tools de administración |
| 07 | Migraciones y registro de acciones | Escrituras auditables: quién, qué, cuándo y con qué resultado |
| 08 | `/mcp/admin` con las curadas | Gate por rol, sin exponer nada a quien no administra |
| 09 | Panel y documentación | Qué se puede administrar por MCP y cómo |

La fase 2 del sprint 24 exige las dos tablas que hoy no existen; por eso el diseño va primero.

## Reglas

- Cada tarea declara sus tres superficies (`docs/conventions/client-parity.md`) y sus cadenas en los
  nueve idiomas.
- Rama por tarea desde `origin/staging`; PR a `staging`; promoción a `main` por cherry-pick.
- Lo que no entre se anota en las notas privadas del propietario al cerrar.

## Cierre (2026-12-14)

- **Lote A**: el importador del panel cumple sus 2 MB reales, el widget de NotNow nombra las tareas
  pendientes sin fecha, la guía de iOS ya no promete lo que no pasa, la deuda OAuth quedó documentada
  y con e2e real del consentimiento, y los backups endurecidos (secretos en `backup-production`, la
  rama vieja ya no los lee).
- **Lote B**: `admin_actions` (migración 0050) con su RLS cerrada, `/mcp/admin` sirviendo 20 tools
  auditadas e idempotentes, y `docs/mcp.md` §12 con el readout en el panel.
- **Hallazgo fuera del plan**: un token OAuth valía como sesión completa en `/api/v1`. Cerrado con
  403: la superficie REST es para sesiones de primera parte y claves; `/mcp` para clientes OAuth.
- **Fuera, con motivo**: subir o desinstalar módulos por MCP (el store de auditoría aún no expone la
  lectura de una acción previsualizada) y reenviar o renovar invitaciones (su orquestación vive en la
  capa de API, no en una función de dominio). Ambos anotados en `docs/mcp.md` §12.
