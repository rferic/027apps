---
id: sprint-21-task-13
titulo: Landing y documentación pública
area: web + docs
estado: finalizada 2026-12-06 · landing y tabla publicadas en producción con capturas reales; APK 0.24.0 publicado (release `v0.24.0`, `/download/android` sirviendo 0.24.0)
spec: docs/superpowers/specs/2026-12-05-administracion-en-app.md
---

**Alcance**: la landing afirma hoy cosas que este sprint cambia. Hay que auditarla y corregirla:

1. `apps/admin/src/components/landing/app-landing.tsx` — la sección `#panel` («THE PANEL») y la tabla
   de capacidades describen el panel como algo solo web. Al terminar, la administración también
   vive en la app.
2. `docs/ai/landing.md` — tabla `App · Panel · Estado`: `Miembros` está `in-development` y `Módulos`
   y `Categorías` en `planned` para la app. Si el sprint los entrega, pasan a `available` con fecha.
3. **Nada más**: no se cambia la identidad visual ni se reescribe la landing. Solo lo que deja de ser
   cierto.

**Regla**: se actualiza **solo** lo que se ha entregado y verificado en la app. Una capacidad parada
en el sprint 22 sigue en `planned`; mentir en la landing ya costó una corrección en el cierre del
sprint 19.

**TDD**: no aplica test unitario de copy; sí `pnpm build` y la comprobación en preview de que no
queda ninguna mención obsoleta (`grep -ri "in development"` sobre el HTML servido = 0, como en el
cierre del 19).

**DoD**: landing y `docs/ai/landing.md` coherentes con lo entregado; captura de la sección `#panel`
en el PR; todas las cadenas nuevas en los 9 idiomas.

## Cierre (2026-12-06)

La fila `app available` de Miembros, Módulos y Categorías ya es cierta: el APK 0.24.0 está
publicado. `versionName` 0.24.0 en el release
[`v0.24.0`](https://github.com/rferic/027apps/releases/tag/v0.24.0) (tag sobre `main`, APK firmado
por el CI con el Environment `release`, sha256 `61f1aa56…`). `/download/android` sirve ese mismo
APK —descargado el 2026-12-06, 19 254 011 bytes, sha256 idéntico al asset del release— y `/` y
`/self-host` responden 200 con las capturas reales. `docs/ai/landing.md` deja de hablar en futuro
del 0.24.0.
