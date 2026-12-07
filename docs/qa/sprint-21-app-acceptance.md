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
| 3 | Módulos — activar/desactivar | *Desactivar módulo* / *Activar* | Desactivar funciona. **«Activar» sí funciona**: la primera pasada falló porque la automatización pulsó fuera del botón (el texto «Activar» ocupa x 74–191 y se pulsó en x 227); pulsando su área real, el módulo pasa a `active` y la UI muestra *Desactivar módulo*. **No es un defecto de la app** | **OK** |
| 3 | Módulos — tarea | — | El módulo no declara tareas en ejecución (`—`) | **no aplicable** |
| 3 | Módulos — reordenar | ↓ y ↑ entre NotNow y OweNo | El orden cambia y se restaura | **OK** |
| 4 | Categorías | Crear «QA aceptacion», añadir a Ana Gil | La categoría queda con `member_count: 1` y Ana Gil en miembros (verificado por API) | **OK** |
| 4 | Accesos — conceder/retirar módulo | Interruptores OweNo/NotNow en la persona y en la categoría | Deshabilitados y con la nota «Este módulo no se delega» (verificado en pantalla); ambos módulos son `delegable: false`, no hay nada que conceder | **no aplicable (explicado)** |
| 5 | Claves API | Crear delegada con `api_keys:read` + `currencies:read`; *Revocar* | El secreto `027_usr_…` se muestra una sola vez con el aviso; tras revocar, `Revocada` | **OK** |
| 6 | Copias — estado | Abrir el bloque | Última copia `Nunca`, simulacro `Nunca`, `0` ejecuciones, historial vacío | **OK** (lectura) |
| 6 | Copias — probar credenciales | *Probar credenciales* | La app dice **«Esta función no está configurada en la instancia.»**; la API responde `403 not_available` porque falta el proveedor | **OK (mensaje honesto)** |
| 7 | Ajustes | Cambiar `Instance name` y guardar; luego revertirlo | Guarda y persiste (`027Apps QA` en el servidor) y el revert vuelve a `027Apps`; sin `not_found` | **OK** |
| 8 | Peticiones | Aprobar la de Ana Gil; rechazar la de Luis Soto con motivo | Lista vacía al terminar; en la base, `approved` y `rejected` con su motivo | **OK** |
| 9 | Permisos de UI | Sesión `user` real en `qa34`; Ajustes | **No aparece Administración** (0 menciones) y no hay otra entrada; la API ya devuelve 403 en las 56 operaciones | **OK** |

## Defectos encontrados (no maquillados)

1. **Ajustes de la instancia no se guardaban desde la app.** `adminWriteSetting` recibía
   `setting.key` completo (`instance.name`) además de la categoría, y la ruta concatena
   `${category}.${key}` → `instance.instance.name` → `404 not_found`; la pantalla pintaba el código
   crudo. **Arreglado**: `InstanceSettings.path(setting)` compone la categoría real del ajuste y el
   sufijo de la clave; test en `InstanceSettingsStateTest`. Verificado en el emulador: guarda y
   revierte de verdad.
2. **«Probar credenciales» mentía.** El endpoint responde `403` con el cuerpo
   `{"error":"not_available"}` (sin el sobre del Core), el cliente lo leía como `http_403` y
   `adminMessage` traducía todo 403 a «No tienes acceso». **Arreglado**: el parser acepta también el
   código suelto (`ApiClientTest`) y `adminMessage` solo dice «No tienes acceso» para
   `insufficient_scope`; `not_available` explica que la función no está configurada
   (`AdminMessageTest`). Verificado en el emulador.
3. **«Activar módulo»: falso positivo.** No era un defecto de la app: la automatización pulsaba a
   x=227 cuando el botón ocupa x 74–191. Pulsando su área real, activa y la UI se refresca. No se
   cambió código.
4. **Concesiones de módulo.** OweNo y NotNow son `delegable: false`: los interruptores se muestran
   deshabilitados con la nota «Este módulo no se delega» en la fila (persona y categoría), cadena en
   los nueve idiomas. `Categories.offers` incluye los no delegables como no concedibles, con test.
   El modelo (un módulo privado no se delega) es intencionado; no se tocó.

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
bien en persistencia, claves de un solo uso, peticiones, ajustes y ocultación por rol. Los dos
defectos que bloqueaban la re-promoción están arreglados, con test y verificados en el emulador.
Queda una sola puerta: **publicar el APK 0.24.0** (o corregir la afirmación de la landing) antes de
volver a promover; con eso, el sprint puede volver a `main`.

## Resuelto (2026-12-06)

La puerta se cerró el mismo día: el APK 0.24.0 se publicó en el release `v0.24.0` y el sprint volvió
a `main` con el PR #274 (merge `48aa4691`). `/download/android` sirve ese APK (sha256 `61f1aa56…`),
así que la landing puede afirmar lo que ya se descarga.
