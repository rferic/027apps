# Capturas — Administración en la app Android

Una captura por pantalla y estado, en pareja claro/oscuro, renderizada desde el
propio código Compose de la app. **No** son mockups dibujados: salen de las
composiciones reales con un `ApiClient` que responde un `MockEngine` de Ktor, así
que si la pantalla cambia, la captura cambia.

Índice: [`index.html`](index.html) (rejilla con marco de dispositivo, pareja lado
a lado).

## Cómo se generan

```bash
cd apps/android
./gradlew :app:captureAdminScreens
```

El test `ui/admin/capture/AdminCapturesTest` compone cada pantalla con
`createComposeRule()` sobre Robolectric (gráficos nativos), espera a que el texto
de datos aparezca —las pantallas cargan en `LaunchedEffect`, así que sin esa
espera se capturaría el spinner— y escribe el PNG con Roborazzi:

- **Tamaño:** 390 × 844 dp a densidad 3 (`@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi")`)
  → 1170 × 2532 px.
- **Fondo:** `Surface(color = MaterialTheme.colorScheme.background)`, el mismo
  envoltorio que `AppRoot`; opaco, nunca transparente.
- **Idioma:** español (`LocalStrings provides AppStrings.es`), y el locale del
  dispositivo es `es-ES` para que las fechas no se pinten en inglés.
- **Datos:** `Fixture.kt` —nombres, importes y estados de una instancia familiar
  real—. Nada de red y nada de credenciales.
- **Tema:** la misma composición, cambiando `Zero27AppsTheme(preference = …)`
  entre las dos capturas; por eso claro y oscuro difieren solo en color.

La tarea es **opt-in**: `:app:testDebugUnitTest` no la ejecuta (el test se
excluye y además pide el flag `-P`/`-D`), porque arranca Robolectric y escribe
ficheros. Para regenerar solo una pareja:

```bash
./gradlew :app:testDebugUnitTest --tests "*AdminCapturesTest.person" -PcaptureScreens
```

## Verificación

```bash
cd docs/mockups/sprint-21-administracion/captures
for f in *.png; do echo "$f $(stat -f%z "$f") $(md5 -q "$f")"; done
```

Cada PNG pesa más de 20 KB y `light`/`dark` de la misma pantalla tienen checksum
distinto: si coincidieran, el tema no se aplicó.

## Inventario

| Fichero base | Pantalla | Estado |
|---|---|---|
| `admin-blocks` | Lista de bloques | Superadmin: nueve bloques |
| `admin-home` | Inicio de Administración | Cifras cargadas |
| `admin-people` | Personas | Lista con búsqueda y filtros |
| `admin-person` | Ficha de persona | Rol, módulos concedidos y zona de peligro |
| `admin-invitations` | Invitaciones | Pendientes, usada y caducada |
| `admin-modules` | Módulos | Catálogo con tres módulos |
| `admin-module` | Detalle de módulo | Pantallas, ajustes (secreto enmascarado) y tareas |
| `admin-categories` | Accesos y categorías | Tres categorías |
| `admin-category` | Detalle de categoría | Miembros, búsqueda y módulos |
| `admin-keys` | Claves API | Servicio, delegadas, caducada y revocada |
| `admin-backups` | Copias | Última copia, simulacro caducado e historial |
| `admin-settings` | Ajustes de la instancia | Seis secciones |
| `admin-settings-security` | Ajustes › Seguridad | Solo superadmin |
| `admin-requests` | Peticiones | Tres peticiones pendientes |

Cada nombre existe como `<base>-light.png` y `<base>-dark.png`.
