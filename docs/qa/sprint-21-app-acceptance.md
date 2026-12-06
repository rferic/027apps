# Aceptación funcional de Administración en la app — 2026-12-06

Emulador `admin21` (`emulator-5554`), APK `0.23.1-debug (2301)`, instancia
`http://10.0.2.2:3000` con Supabase local (`adb reverse tcp:54321`), sesión `super_admin`.
La comprobación de permisos se hizo en el segundo emulador (`qa34`, `emulator-5556`) con una cuenta
`user` real. Criterio: ejecutar, recargar o volver a entrar, y comprobar que el efecto persiste.

## Casos

| # | Caso | Acción ejecutada | Observado | Veredicto |
|---|---|---|---|---|
| 1 | Personas — rol | Ana Gil `Usuario` → `Admin`; app cerrada y reabierta | La lista y la ficha muestran `Admin` tras el reinicio | **OK** |
| 1 | Personas — baja y alta | Luis Soto → *Desactivar cuenta* (confirmación escrita) → *Reactivar* | Pasa a `Desactivada` con *Reactivar*; al reactivar vuelve a `Activa` | **OK** |
| 2 | Invitaciones | Crear, *Enlace*, *Revocar* | «Invitación creada»; *Enlace* → «Copiado»; tras revocar, `Revocada` | **OK** |
| 3 | Módulos — ajuste | `Power por defecto` 1 → 2, salir y volver | Persiste en 2; se dejó en 1 | **OK** |
| 3 | Módulos — activar/desactivar | *Desactivar módulo* / *Activar* | Desactivar funciona (estado `disabled` en `module_registry` y la UI lo refleja). **Activar no cambió el estado al pulsar dos veces**; activado por API (200) la app lo muestra correcto | **falla (activar desde la UI)** |
| 3 | Módulos — tarea | — | El módulo no declara tareas en ejecución (`—`) | **no aplicable** |
| 3 | Módulos — reordenar | ↓ y ↑ entre NotNow y OweNo | El orden cambia y se restaura | **OK** |
| 4 | Categorías | Crear «QA aceptacion», añadir a Ana Gil | La categoría queda con `member_count: 1` y Ana Gil en miembros (verificado por API) | **OK** |
| 4 | Accesos — conceder/retirar módulo | Interruptores OweNo/NotNow en la persona y en la categoría | Deshabilitados: ambos módulos son `delegable: false`; no hay nada que conceder | **no aplicable** |
| 5 | Claves API | Crear delegada con `api_keys:read` + `currencies:read`; *Revocar* | El secreto `027_usr_…` se muestra una sola vez con el aviso; tras revocar, `Revocada` | **OK** |
| 6 | Copias — estado | Abrir el bloque | Última copia `Nunca`, simulacro `Nunca`, `0` ejecuciones, historial vacío | **OK** (lectura) |
| 6 | Copias — probar credenciales | *Probar credenciales* | La app dice **«No tienes acceso»**; la API responde `403 not_available` (proveedor sin configurar) | **falla (error engañoso)** |
| 7 | Ajustes | Cambiar `Instance name` y guardar | La app muestra `not_found` y **no persiste**: envía `PATCH /settings/instance/instance.name` (el `key` del DTO ya lleva el prefijo) y el servidor resuelve `instance.instance.name` → 404. El mismo cambio por API con `/settings/instance/name` responde 200 | **falla** |
| 8 | Peticiones | Aprobar la de Ana Gil; rechazar la de Luis Soto con motivo | Lista vacía al terminar; en la base, `approved` y `rejected` con su motivo | **OK** |
| 9 | Permisos de UI | Sesión `user` real en `qa34`; Ajustes | **No aparece Administración** (0 menciones) y no hay otra entrada; la API ya devuelve 403 en las 56 operaciones | **OK** |

## Defectos encontrados (no maquillados)

1. **Ajustes de la instancia no se pueden guardar desde la app.** `adminWriteSetting` recibe
   `setting.key` completo (`instance.name`) además de la categoría, y la ruta concatena
   `${category}.${key}` → `instance.instance.name` → `404 not_found`; la pantalla pinta el código
   crudo en rojo. Ningún ajuste de la sección se persiste desde el móvil. Lo correcto es enviar el
   sufijo (`name`) o dejar que la ruta acepte la clave completa.
2. **«Probar credenciales» miente.** El endpoint responde `403 not_available` cuando el proveedor
   de copias no está configurado; `adminMessage` traduce todo 403 a «No tienes acceso». Debería
   leer el código del cuerpo y decir que faltan credenciales, y el endpoint no debería usar 403
   para «no disponible».
3. **Activar módulo desde la UI no aplica el cambio.** Pulsado dos veces sobre `Activar`, el
   estado siguió `disabled`; por API funciona y la app lo refleja al recargar.
4. **No hay concesiones de módulo que probar**: OweNo y NotNow son `delegable: false`, así que los
   interruptores están deshabilitados. No es un fallo de la app.

## Sin crashes

`logcat -b crash` vacío y sin `FATAL EXCEPTION` de `com.rferic.zero27apps.debug` en ninguno de los
dos emuladores. Sin ANR.

## Incoherencia landing / APK (decisión del propietario)

Antes del revert, `https://027apps.ericrf.com` afirmaba que la app trae la administración y
`/download/android` servía `027apps-v0.23.1.apk`, que no la incluye. Tras el revert de #264 la
portada ya no lo afirma. **La re-promoción exige publicar el APK 0.24.0 o corregir la afirmación**;
no se toca por cuenta del worker.

## Veredicto

La matriz de autorización está cerrada (56 operaciones, `user` 403 en todas) y la app se comporta
bien en persistencia, claves de un solo uso, peticiones y ocultación por rol. **No está lista para
re-promocionar**: los ajustes de la instancia no se guardan desde la app y el error de credenciales
de copias es engañoso. Con esos dos arreglos y el APK 0.24.0, el sprint se puede volver a promover.
