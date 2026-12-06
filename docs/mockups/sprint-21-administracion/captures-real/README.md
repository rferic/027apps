# Capturas reales — Módulos y Administración en la app Android

Una captura por pantalla y estado, en pareja claro/oscuro, **tomada del emulador con la app
debug ejecutándose**: no hay render de JVM ni fixture. Lo que se ve es la app real contra un
servidor local, con sesión `super_admin` y los datos de esa instancia. Arriba, una diapositiva por
módulo (la portada y sus ajustes reales); debajo, la sección Administración completa.

Índice: [`index.html`](index.html) (diapositivas de módulo y rejilla con marco de dispositivo,
pareja lado a lado).

## Cómo se generan

Con el panel en `http://localhost:3000` desde el worktree, Supabase local levantado y el emulador
arrancado:

```bash
# 0. Módulos: OweNo y NotNow instalados y activos, con datos de ejemplo
#    (grupo Casa Ferrer con gastos y miembros; lista Casa con tareas y power).
#    Los módulos privados se conceden al superadmin desde Administración → Módulos.

# 1. Panel (apps/admin/.env.local con las claves locales, archivo sin trackear)
pnpm --filter admin dev

# 2. APK debug e instalación
cd apps/android && ./gradlew :app:assembleDebug
~/Library/Android/sdk/platform-tools/adb install -r app/build/outputs/apk/debug/app-debug.apk

# 3. La app entra por el host del emulador; el auth de Supabase (127.0.0.1) se alcanza por reverse
adb reverse tcp:54321 tcp:54321

# 4. Captura
adb exec-out screencap -p > docs/mockups/sprint-21-administracion/captures-real/<pantalla>-<tema>.png
```

Las pantallas de módulo se capturan en la app de producto (**Módulos → OweNo / NotNow**); las de
Administración, dentro de **Ajustes → Administración**. La instancia se elige en la app con
**Cambiar** → `http://10.0.2.2:3000`. El tema se cambia en **Ajustes → Tema** (Claro / Oscuro),
no con el tema del sistema: el valor vive en el perfil y la app lo aplica al instante.


- **Dispositivo:** Pixel 7 (AVD `admin21`), 1080 × 2400 px, densidad 420.
- **Idioma:** el perfil está en `es`; la app pinta en español.
- **Datos:** instancia local con `eric.rojasfuerte@gmail.com` como `super_admin`, los usuarios
  demo y el módulo NotNow instalado; la clave API se creó por la propia API de la app.
- **Barra de estado:** los iconos de la barra los pinta el sistema, no la app. Para que la pasada
  oscura no salga con iconos oscuros sobre negro, el emulador va en modo oscuro
  (`adb shell cmd uimode night yes`) y la pasada clara en modo claro (`... night no`).
- **Sin retoque:** el PNG es la pantalla tal cual, incluida la barra de estado y la de navegación.

Las pantallas de Administración se montan fuera del armazón (lo sustituyen mientras están
abiertas), así que cada una lleva su propio `AdminFrame`: un `Scaffold` de Material 3 —el mismo
que usa el armazón— que convierte los insets del sistema en el margen de la cabecera. Eso es lo
que mantiene el título y el botón de volver por debajo de la barra de estado y pulsables.

## Inventario

### Módulos (nuevo, arriba en el índice)

| Fichero base | Pantalla | Estado en la captura |
|---|---|---|
| `owe-no-dashboard` | OweNo · portada del grupo | Casa Ferrer: 3 personas, 6 gastos del mes y el balance del grupo |
| `owe-no-members` | OweNo · miembros | Eric, Luis y Marta, con su balance y el alta de personas |
| `owe-no-categories` | OweNo · categorías | Las categorías del grupo, con editar y archivar desde el gasto |
| `todo-dashboard` | NotNow · portada de la lista | Casa: 7 tareas, 2 hechas, temporada de power mensual |
| `todo-settings` | NotNow · ajustes de la lista | Miembros, editar y borrar la lista |
| `todo-edit` | NotNow · configuración de la lista | Nombre, power y temporada |

### Administración

| Fichero base | Pantalla | Estado en la captura |
|---|---|---|
| `ajustes` | Ajustes con la entrada a Administración | Armazón completo: cabecera, barra inferior y fila de Administración |
| `admin-blocks` | Bloques de Administración | Nueve bloques y ojo de privacidad |
| `admin-home` | Inicio de Administración | Cuatro cifras cargadas y cuatro atajos |
| `admin-people` | Personas | Seis personas con búsqueda y filtros |
| `admin-person` | Ficha de persona | `super_admin`, módulos con acceso y zona de peligro |
| `admin-invitations` | Invitaciones | Una pendiente con sus acciones |
| `admin-modules` | Módulos | NotNow y OweNo activos, cada uno con su logo |
| `admin-module` | Detalle de módulo | Cabecera con el logo, ajustes del descriptor y desactivar |
| `admin-categories` | Categorías | `Demo family` con 3 miembros |
| `admin-category` | Detalle de categoría | Miembros, buscador y módulo con acceso |
| `admin-keys` | Claves API | Una clave de servicio con prefijo y caducidad |
| `admin-backups` | Copias | Sin copia previa; acciones disponibles |
| `admin-settings` | Ajustes de la instancia | Grupos de ajustes con su número |
| `admin-settings-security` | Ajustes · Seguridad | JWT y CORS en lectura |
| `admin-requests` | Peticiones | Sin peticiones pendientes |

## Verificación

```bash
cd docs/mockups/sprint-21-administracion/captures-real
for f in *.png; do echo "$f $(stat -f%z "$f") $(md5 -q "$f")"; done
```

Cada PNG pesa más de 30 KB y `light`/`dark` de la misma pantalla tienen checksum distinto: si
coincidieran, el tema no se aplicó.
