# Spec viva — Paridad de clientes

**Estado:** vigente
**Última revisión:** 2026-12-28
**Fuentes:** `docs/conventions/client-parity.md`, `docs/superpowers/specs/2026-10-24-027apps-design.md`,
`docs/ai/module-system.md`.

## Requisitos

### REQ-parity-001 — Todo cambio de módulo declara las tres superficies

**Estado:** vigente

- **Given** un cambio en un módulo,
- **When** se abre su fichero de tarea,
- **Then** antes de implementar declara qué cambia (o por qué no cambia) en el panel (`/panel`), la
  app Android y la PWA (`/app`); la plantilla de tarea incluye esa sección con las tres superficies y
  `docs/conventions/client-parity.md` las enumera. Olvidar un cliente es un defecto, no una decisión.

### REQ-parity-002 — Un texto nuevo va a los nueve idiomas venga del cliente que venga

**Estado:** vigente

- **Given** una cadena nueva en cualquier cliente o módulo,
- **When** se añade,
- **Then** está en el catálogo inglés y en los ocho locales no ingleses con placeholders idénticos;
  `i18n:check` falla si falta o sobra una clave.

### REQ-parity-003 — El contrato de API se declara una vez y se comprueba

**Estado:** vigente

- **Given** una ruta o cambio en `/api/v1`,
- **When** se actualiza el contrato,
- **Then** `docs/api/openapi.json` coincide con el generador y con las rutas `route.ts` reales;
  `pnpm check:openapi` falla si una ruta no tiene operación o una operación no tiene handler, y los
  clientes solo consumen `/api/v1`.

### REQ-parity-004 — Un cambio que llega al APK sube versión y añade changelog

**Estado:** vigente

- **Given** un cambio en la app Android que llega al APK,
- **When** se empaqueta una versión,
- **Then** sube `versionName`/`versionCode` en `apps/android/app/build.gradle.kts` y
  `Changelog.kt` tiene la entrada de la versión en curso en los nueve idiomas; `ChangelogTest` y
  `pnpm check:android-changelog` fallan si falta.
