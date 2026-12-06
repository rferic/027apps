# Plan — Administración en la app Android (sprint 21)

**Fecha:** 2026-12-05
**Spec:** [`2026-12-05-administracion-en-app.md`](../specs/2026-12-05-administracion-en-app.md)
**Sprint:** [`sprint-21-administracion`](../../tasks/sprint-21-administracion/README.md)
**Rama:** `sprint/21-administracion`

## Forma del sprint

Dos mitades, con una puerta en medio:

```
01 mockup ──► [PUERTA: aprobación del propietario]
                    │
        ┌───────────┴───────────┐
        ▼                       ▼
  02 cimiento app        03 contrato API
        │                       │
        └───────────┬───────────┘
                    ▼
   04 personas · 05 invitaciones · 06 módulos · 07 accesos
                    ▼
   08 claves · 09 copias · 10 ajustes · 11 peticiones
                    ▼
              12 seguridad y cierre
```

## Fase 0 — Diseño (tarea 01)

Mockup HTML+JS navegable en `docs/mockups/sprint-21-administracion/`, siguiendo la convención de
`docs/mockups/app-shell/` (marcos de 390 px, tokens desde `apps/admin/tokens.json`, claro y oscuro)
y reutilizando el vocabulario visual de `docs/mockups/admin-shell.html`.

Pantallas mínimas del mockup: entrada en Ajustes · inicio de Administración · personas (lista y
ficha) · invitaciones · módulos (catálogo y detalle) · accesos · claves · copias · ajustes ·
peticiones · estado «sin permiso». Incluye el inventario en un `README.md`.

**Regla de la puerta:** si el propietario pide cambios, se iteran sobre el HTML y se vuelve a
aprobar. No hay código hasta que haya aprobación escrita.

## Fase 1 — Cimientos (tareas 02 y 03, en paralelo)

**02 (app).** `AdminSection` como entrada de Ajustes; el rol llega de `/v1/me` y se guarda con la
sesión. Navegación interna, `ViewModel` por sección, estados de carga/vacío/error/sin permiso, y el
componente de confirmación destructiva. Sin pantallas de negocio todavía.

**03 (core).** Auditoría de los 15 `Server Actions` del panel: por cada uno, ¿existe endpoint que
haga lo mismo? Los que sean la única puerta se extraen a la capa de casos de uso y se exponen.
Además: endpoint paginado del registro de peticiones y `adminScreens` en el manifiesto del módulo
(D1 de la spec). Cierra con el registro de endpoints y el OpenAPI actualizados.

**Por qué en paralelo:** la 03 no depende del mockup y desbloquea todas las pantallas siguientes.

## Fase 2 — Bloques de administración (04 a 07)

Una tarea por bloque funcional, cada una con su código, sus tests y su documentación. Se pueden
paralelizar porque cada una escribe ficheros distintos de `apps/android/.../admin/`.

Regla común: la pantalla no conoce permisos; pide, y el `403` se traduce a un estado «sin
permiso» con explicación. Nunca se asume el rol en el cliente.

## Fase 3 — Lo delicado (08 a 11)

- **08 Claves API**: crear con scopes, caducidad y revocación. La clave completa se muestra **una
  vez**, en una hoja que obliga a copiarla; nunca se vuelve a poder leer.
- **09 Copias**: depende del sprint 20. Sin restauración de producción (D2 de la spec).
- **10 Ajustes**: `security` solo `super_admin`; el resto por rol. Edición por pasos.
- **11 Peticiones**: lectura paginada con filtros; sin acciones.

## Fase 4 — Landing y cierre (tareas 13 y 12)

**13 (web + docs).** La landing afirma que la administración es solo web: sección `#panel` en
`apps/admin/src/components/landing/app-landing.tsx` y tabla `App · Panel · Estado` en
`docs/ai/landing.md` (`Miembros` en `in-development`, `Módulos` y `Categorías` en `planned`). Se
actualiza **solo lo entregado y verificado**; lo que quede para el sprint 22 sigue como está. Es la
lección del cierre del 19: la landing se quedó diciendo «In development» después de publicar.

**12 (app + core).** Cierre:

1. Tests de autorización: matriz rol × endpoint, esperando `403 insufficient_scope` para `user`
   en todos los de administración.
2. Auditoría de secretos: ningún `027_svc_`, ninguna clave de Supabase de servicio en la app.
3. Revisión de superficie: cada función del panel tiene su entrada en la app o su motivo escrito.
4. `pnpm lint && pnpm tsc && pnpm test && pnpm build`.
5. Documentación: `docs/ai/module-system.md` si cambia el manifiesto, y el índice de sprints.

## Riesgos de ejecución

| Riesgo | Respuesta |
|---|---|
| El mockup se alarga y bloquea el sprint | Es una puerta, no un entregable abierto: dos iteraciones máximo y decisión |
| Backups del sprint 20 no están en `main` | La 09 queda parcial y el resto del sprint continúa; ninguna otra tarea depende |
| 24 pantallas en un sprint | El orden ya prioriza: personas, invitaciones, módulos y accesos son el 70 % del uso diario |
| Divergencia panel ↔ app | La tarea 03 fija la regla API-first y el registro de endpoints la vigila |
