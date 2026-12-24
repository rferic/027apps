# Administración en la app Android — Centro de mando

Fecha: 2026-12-24 · Decisión del propietario: dirección **A · Centro de mando** del mockup de
rediseño de Administración · Implementado en la app 0.27.36.

Sustituye al «Inicio de Administración» del sprint 21 (cuatro cifras y cuatro atajos) y a la
lista plana de diez bloques. La sección conserva su entrada única en **Ajustes → Administración**
y la puerta de rol del servidor: `user` sigue sin verla y recibe `403` en cualquier endpoint de
administración.

## Qué hay ahora

- **Héroe de estado**: «Todo en orden», «N cosas requieren tu atención», «Comprobando…» o «No se
  pudo comprobar el estado». Lleva la versión y el modo mantenimiento como chips. Se calcula solo
  con endpoints existentes; `GET /maintenance/status` sigue sin tipar en el contrato y no se pinta.
- **Requiere tu atención**: tarjetas accionables, en este orden:
  1. peticiones de invitación pendientes → Peticiones;
  2. última copia correcta con 7 días o más (o ninguna copia correcta todavía) → Copias;
  3. conector de IA activo con estado distinto de `active` (`no_balance`, `error`) → IA.
  Una lectura fallida no inventa un aviso ni da la instancia por buena: el héroe pasa a «no se
  pudo comprobar».
- **Tres grupos** con icono, título, subtítulo con cifras reales e insignia cuando toca:
  - *Personas y acceso*: Personas, Invitaciones (pendientes), Peticiones (pendientes), Accesos y
    categorías.
  - *Plataforma*: Módulos (activos/instalados), Copias (última copia, caducada o «sin copias»),
    IA (conectores o avisos), Claves API (activas/de servicio).
  - *Ajustes*: Ajustes de la instancia; un `admin` ve «N de M secciones · Seguridad solo
    superadmin» y un `super_admin` ve «M secciones».
- **Barra inferior visible** en toda la sección (incluidas las pantallas de detalle), con
  **Ajustes** seleccionada; tocar Inicio, Módulos o Ajustes cierra la administración y lleva a esa
  pestaña. La fila «Administración» de Ajustes muestra el resumen de peticiones pendientes y su
  insignia.
- **Descripción**: la fila «Resumen» desaparece; su contenido vive en el Centro de mando.

## Permisos alineados con el servidor

`Desactivar cuenta`, `Reactivar` y `Eliminar definitivamente` exigen el scope `users:deactivate`,
que `packages/core/src/auth/guard.ts` concede solo a `super_admin` (y `users/api.ts` lo aplica en
`DELETE /users/{id}`, `POST /users/{id}/restore` y `DELETE /users/{id}/purge`). El panel ya
ocultaba esas acciones a un `admin`; la app ahora hace lo mismo:

- `AdminAccess.canDeactivateUsers(role)` es la única fuente en la app (`role == "super_admin"`).
- Un `admin` ve la «Zona de peligro» con las acciones bloqueadas y la nota «Solo un superadmin
  puede desactivar, reactivar o eliminar cuentas.», sin ningún botón que vaya a devolver `403`.
- Un `super_admin` conserva las acciones y la confirmación escribiendo el nombre; nunca se
  ofrecen sobre la propia cuenta (el servidor también lo rechaza).
- Un `admin` que abre la ficha de un `super_admin` ve la nota «Un admin no puede cambiar el rol
  de un superadmin.».

No cambia ninguna regla de permisos, contrato, endpoint ni dato.

## Lenguaje visual y accesibilidad

- Solo tokens de `ui/theme` (claro y oscuro): `surface`, `border`, `accent`, `success`, `warning`,
  `destructive`, `muted`, `mutedForeground`, `primary`. Sin colores nuevos.
- Objetivos táctiles de 44 dp: filas del centro de mando (`defaultMinSize(minHeight = 60.dp)`),
  tarjetas de aviso (64 dp), chips de filtro (`AdminChip`, 44 dp) y botones de cuenta
  (`DockActionButton`). Cabeceras con acción (`Nueva invitación`, `Instalar`, `Nueva clave`,
  `Nueva categoría`) a 44 dp.
- Chips de filtro con `FlowRow` para que envuelvan a 360 dp y en traducciones largas (Personas,
  Invitaciones, Copias).
- `Icons.AutoMirrored.Filled.KeyboardArrowRight` y `ArrowBack`; padding start/end; el layout de
  Compose respeta RTL. Iconos propios de sección en `res/drawable/ic_admin_*.xml` (inbox, tag, box,
  db, spark, key).
- Cadenas nuevas en los 9 idiomas de `Strings.kt` (comprobado por `AppStringsTest`), y changelog
  de la versión en los 9 idiomas de `Changelog.kt`.

## Textos del servidor traducidos en la app

- `GET /settings-categories` devuelve `label`/`help` en inglés. `InstanceSettings.categoryLabel` y
  `categoryHelp` traducen por `categoryKey` (`instance`, `localization`, `security`,
  `notifications`, `rate_limit`, `invitations`, `backups`, `integrations`, `ai`) con la misma copia
  que el panel; una categoría desconocida cae al texto del servidor.
- La segunda línea de una clave API usa `ApiKeys.meta`: tipo traducido (`Servicio`/`Delegada`),
  «{count} permisos» y la caducidad formateada en el idioma (`caduca el 1 sept 2026`) o «Sin
  caducidad», nunca `service · 2 · Sep 1, 2026`.
- Las etiquetas y ayudas **internas** de cada ajuste siguen viniendo del catálogo del servidor
  (inglés); traducirlas es trabajo aparte.

## Paridad entre clientes

- **Android**: todo lo anterior (Centro de mando, permisos, traducciones de categorías/claves,
  0.27.36).
- **Panel**: sin cambios; ya ocultaba desactivar, reactivar y eliminar a un `admin`
  (`members/[id]/page.test.tsx`). Su panel de inicio no se toca.
- **PWA**: sin cambios; por decisión (`docs/conventions/client-parity.md`) la Administración no
  vive en la PWA.

## Pruebas

- `AdminHomeStateTest`: alertas, umbral de 7 días, copia inexistente, lector fallido, héroe,
  subtítulos, claves usables, ajustes por rol, `parseInstant`.
- `AdminAccessTest`: `canDeactivateUsers` y orden/lista de bloques del Centro de mando.
- `AdminScreenUiTest` (Robolectric): héroe, avisos, tres grupos, navegación y barra inferior;
  límite de rol para `admin`; denegación honesta para `user`.
- `AdminPeoplePermissionsUiTest` (Robolectric): fondo bloqueado sin botones para `admin` (cuenta
  activa y desactivada), acciones para `super_admin`, sin zona de peligro en la propia cuenta.
- `AdminFrameInsetsTest` y `AdminCapturesTest` actualizados; `ApiKeysStateTest` cubre `meta`.
- `AppStringsTest` valida las cadenas nuevas en los 9 idiomas y `ChangelogTest` la entrada 0.27.36.
