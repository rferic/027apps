# Paridad entre clientes

Un producto, tres superficies. El mismo módulo se usa desde el **panel web** (`apps/admin`, `/panel`),
la **app Android** (`apps/android`) y la **PWA** (`apps/admin`, `/app`). Cada sprint ha empujado una
dirección distinta —el 21 llevó el panel a la app, el 22 lleva la app a la PWA— y ahí está el riesgo:
implementar un módulo en dos sitios y olvidar el tercero.

## La regla

**Todo cambio en un módulo declara las tres superficies, cambien o no.**

1. Antes de tocar un módulo, escribe las tres: panel, app Android y PWA.
2. En la tarea (`docs/tasks/changes/<slug>.md`, sección «Superficies»), una línea por superficie: qué
   cambia, o «no cambia» con el motivo. «No aplica» es una respuesta válida; el silencio no.
3. Si algo cambia en un cliente y no en otro, se decide y se escribe en la spec o en la tarea
   **antes** de implementarlo, no se descubre después.
4. Una cadena nueva va a los nueve idiomas, venga del cliente que venga. No hay cadenas «solo de la
   app» ni «solo de la web».
5. Si cambia el contrato (`/api/v1`, `docs/api/openapi.json`), los tres lo reflejan: la app consume
   la API, y el panel y la PWA llaman casos de uso en servidor. `pnpm check:openapi` es la puerta.
6. La landing (`/` y `/self-host`) solo afirma lo entregado y verificado; un módulo que cambia de
   estado se anota en `docs/ai/landing.md` en el mismo PR.

## Checklist para pegar en la tarea

```
Superficies:
- [ ] Panel (`/panel`)
- [ ] App Android (APK: versionName + Changelog.kt si llega al APK)
- [ ] PWA (`/app`)
- [ ] i18n en los 9 idiomas
- [ ] Contrato/OpenAPI si cambia
- [ ] Landing si el módulo cambia de estado
```

## Lo que no significa

No obliga a duplicar cada pantalla en cada sitio. El panel tiene funciones de administración que no
van en la PWA (sprint 22, Administración queda en el panel), y la PWA no tiene widgets ni FCM. Lo
que obliga es **decidirlo y escribirlo**, para que la diferencia sea una decisión y no un olvido.
