# Flujo: release

Cómo se versiona y publica una versión de la app Android. **La mecánica (jobs, secrets, firma, verificación extremo a extremo, rollback) vive en [`cicd.md`](cicd.md#distribución-android-y-actualizaciones)**; aquí solo se define el orden de decisiones y quién hace qué. El admin web no tiene releases versionadas: cada merge a `staging` despliega staging y cada PR `staging → main` mergeado despliega producción (ver [`cicd.md`](cicd.md#despliegues)).

## Versionado (semver)

- Versiones `MAJOR.MINOR.PATCH` ([semver](https://semver.org/lang/es/)): `fix` → PATCH, `feat` → MINOR, cambio incompatible (`!` / `BREAKING CHANGE`) → MAJOR. El tipo sale de los commits convencionales mergeados desde la versión anterior.
- `versionName` = `X.Y.Z`; `versionCode` es un entero que **siempre sube** (Android no permite bajar). Ambos en `apps/android/app/build.gradle.kts`.
- Tag `vX.Y.Z`. Un tag con `-` (p. ej. `v0.1.0-sprint1`) se publica como pre-release.
- **TODO:** automatizar el versionado (calcular el semver desde los commits y subir `versionName`/`versionCode`). Hoy es manual: lo propone el orquestador (paso 1) y lo aplica el implementador (paso 3).

## Pasos

| # | Paso | Ejecuta | Revisa / verifica | Decide el usuario |
|---|---|---|---|---|
| 1 | **Proponer versión**: resumen de cambios desde el último tag y número semver resultante | Orquestador | Commits convencionales desde el último tag | **Puerta (irreversible):** aprueba publicar y el número de versión |
| 2 | **Analizar el impacto en la base de datos** de lo que se sube (diff del PR: `supabase/migrations`, manifest y migraciones de módulo, SQL a mano, cambios de datos) y **decidir si hace falta backup**. Si lo hace —o hay duda—, se dispara `Backup` a mano si el último correcto tiene más de 24 h, se espera y se anota el run y la hora en el PR. La clasificación queda escrita en el PR: `Impacto BD: <ninguno\|aditivo\|destructivo> · Backup: <run X \| no necesario (solo código)>` | Orquestador | Workflow `Backup` en verde cuando tocaba; `restic snapshots` y la retención de `.github/workflows/backup.yml` | El usuario puede **exigir** el backup aunque el análisis diga que no; nunca puede saltárselo si tocaba |
| 3 | **Subir `versionCode` y `versionName`** en una rama corta `chore/release-vX.Y.Z`, PR pequeño a `staging` con título `chore(release): vX.Y.Z`, flujo de [`feature.md`](feature.md) (tipo infra/config); **la puerta del paso 1 sustituye a la de producto** en los bumps de versión. Después, **PR `staging → main`** con merge commit ([`git.md`](git.md#4-integración-y-promoción)) | Implementador | CI (`admin`, `android`, `supabase`, `guard-secrets`, `commitlint`, `ai-docs`); QA y auditoría según DoD | Para `staging`: merge automático si checks y verificación previa están en verde. **Puerta (irreversible):** orden explícita para la promoción `staging → main` |
| 4 | **Crear y empujar el tag** sobre el commit de `main` mergeado: `git tag vX.Y.Z && git push origin vX.Y.Z`. Después, merge `main → staging` | Orquestador | — | **Puerta (irreversible):** orden explícita (el tag publica un binario instalable) |
| 5 | **Job `release`**: espera los gates, comprueba secrets, compila `assembleRelease` firmado, `apksigner verify`, crea el GitHub Release con la APK y notas autogeneradas | GitHub Actions | Falla si falta un secret, si la firma no verifica o si no hay APK ([cicd.md](cicd.md#flujo-nueva-versión)) | — |
| 6 | **Verificación extremo a extremo**: descargar la APK del Release, comprobar el certificado propio, instalar y abrir la app ([cicd.md](cicd.md#verificación-de-extremo-a-extremo-tag--instalación)) | Orquestador (o el usuario en dispositivo) | `apksigner verify --print-certs` | Verificación; si el propietario la prueba, su feedback se trata como una tarea nueva |
| 7 | **Comunicar**: enlace `https://github.com/rferic/027apps/releases/latest` a los usuarios | Usuario | — | El usuario avisa a su familia |

Release malo: se corrige con un tag nuevo de `versionCode` mayor, no se reescribe el anterior ([Rollback](cicd.md#rollback)). Hotfix de una release: [`hotfix.md`](hotfix.md).

## Backup antes de producción: cuándo

No todo merge a `main` toca la base de datos. Antes de promover, el orquestador **clasifica** lo
que sube por el diff del PR de release y lo deja escrito en el PR:

| Lo que cambia | Impacto | Backup |
|---|---|---|
| `supabase/migrations/**` nuevo o modificado | aditivo o destructivo | **Sí** |
| Migración de módulo, bump del manifest con DDL, instalar o actualizar un módulo | aditivo o destructivo | **Sí** |
| Backfill, corrección o SQL a mano sobre producción | aditivo o destructivo | **Sí** |
| Cambio de formato persistido, borrado o renombrado de datos | destructivo | **Sí** |
| Solo código, API sin migración ni escritura de datos, UI, textos, panel, app, tests, CI o docs | ninguno | No (basta la copia nocturna) |
| Duda | — | **Sí** |

La clasificación no es una impresión: se apoya en `git diff --name-only` sobre el rango del PR y
se escribe en el PR como `Impacto BD: <ninguno|aditivo|destructivo> · Backup: <run X | no necesario
(solo código)>`. Un dump de más cuesta minutos; uno de menos cuesta datos. El propietario puede
exigir el backup aunque el análisis diga que no.

Si el backup tocaba y **falla** o se salta por falta de secrets, producción no se toca. Se dispara
con `gh workflow run backup.yml --ref main` cuando el último correcto tiene más de 24 h, se espera
y se anota el run. Un dump que nunca se ha restaurado no es un backup: el simulacro de restauración
trimestral (`.github/workflows/restore-drill.yml`) es lo que lo convierte en uno.

## Changelog

- Hoy: las **notas del GitHub Release se autogeneran** desde los commits/PRs mergeados (`gh release create`, ver [cicd.md](cicd.md#flujo-nueva-versión)). Como el squash merge usa el título del PR como commit, los títulos convencionales son la fuente del changelog.
- **Local y staging**: para probar el aviso de actualización sin publicar un release, el admin
  acepta `ANDROID_RELEASE_JSON` con `{version_code, version_name, apk_url}` (un APK servido en la
  LAN). Producción no lo define: allí la fuente es siempre el último release de GitHub con APK.
- **App móvil**: el changelog que ve el propietario vive en la propia app
  (`apps/android/.../Changelog.kt`) y se actualiza en **cada** subida de `versionName`; el test
  `ChangelogTest` lo exige y la sección **Ajustes → Novedades** lo muestra sin conexión.
- **TODO:** `CHANGELOG.md` en la raíz generado desde releases/commits (la spec exige que no se edite a mano). Aún no existe ni su generador; se define en una tarea propia del backlog. Hasta entonces el changelog es la página de Releases.

## Puerta previa (una sola vez)

Ya ejecutada: el keystore y los secrets están en el Environment `release`, y las releases firmadas se publican desde `v0.17.0`. Ver [`cicd.md`, puerta de usuario (ejecutada)](cicd.md#puerta-de-usuario-ejecutada).

## Flujo de git

El modelo de ramas, la integración, la promoción, la protección y los tags se definen en [`git.md`](git.md) y [ADR 0012](../adr/0012-ramas-cortas-y-auto-merge-a-staging.md): ramas cortas por cambio y PRs pequeños a `staging` con squash automático cuando checks y verificación previa están en verde; nada llega a `main` sin pasar por `staging`; la promoción `staging → main` es un PR con merge commit y orden explícita del propietario; `main` y `staging` protegidas con los checks de [`cicd.md`](cicd.md#puerta-de-usuario-ejecutada); tags siempre sobre commits de `main` y con orden explícita. Este flujo (release) solo ordena las decisiones de versionado; la mecánica (jobs, secrets, firma, verificación extremo a extremo, rollback) vive en [`cicd.md`](cicd.md#distribución-android-y-actualizaciones). El admin web no tiene releases versionadas: cada merge a `staging` despliega staging y cada PR `staging → main` mergeado despliega producción (ver [`cicd.md`](cicd.md#despliegues)).

## Criterio de cierre

La release está cerrada cuando existe el GitHub Release con la APK firmada, `apksigner verify` muestra el certificado propio, la APK se instaló sobre un dispositivo y abre, y el usuario lo ha aceptado.
