---
id: sprint-21-task-03
titulo: Contrato de API y huecos del panel
area: core
estado: finalizada 2026-12-06 · allowlist de scopes, manifiesto admin_screens y registro de peticiones; OpenAPI al día
spec: docs/superpowers/specs/2026-12-05-administracion-en-app.md
---

**Alcance**: (1) auditoría de los 15 `Server Actions` del panel — por cada uno, endpoint equivalente
o extracción a la capa de casos de uso y exposición; (2) endpoint paginado del registro de peticiones
con filtros; (3) `adminScreens` en el manifiesto del módulo para que la app sepa qué entrada admin
mostrar sin hardcodear (D1); (4) actualizar el registro de endpoints y `openapi.json`.

**TDD**: cada endpoint nuevo con su test de contrato; el test de cobertura del registro de endpoints
pasa; un `user` recibe `403` en los nuevos endpoints de administración.

**DoD**: DoD de Código + checklist de seguridad.
