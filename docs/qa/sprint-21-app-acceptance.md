# Aceptación funcional de Administración en la app — 2026-12-06

Emulador `admin21` (`emulator-5554`), APK `0.23.1-debug (2301)` recién instalado, instancia
`http://10.0.2.2:3000` con Supabase local (`adb reverse tcp:54321`), sesión `super_admin`
(Eric Rojas). Cada caso se ejecutó en la UI real y se comprobó el efecto tras recargar o reabrir.

## Casos

| # | Caso | Acción ejecutada | Observado | Veredicto |
|---|---|---|---|---|
| 1 | Personas — rol | Ana Gil `Usuario` → `Admin`; app cerrada y reabierta | La lista y la ficha muestran `Admin` tras el reinicio | **OK** |
| 1 | Personas — baja y alta | Luis Soto → *Desactivar cuenta* (confirmación escrita «Luis Soto») → *Reactivar* | Estado pasa a `Desactivada` con *Reactivar* / *Eliminar definitivamente*; al reactivar vuelve a `Activa` | **OK** |
| 2 | Invitaciones | Crear (`qa-aceptacion@example.test`), *Enlace*, *Revocar* | «Invitación creada»; *Enlace* muestra «Copiado»; tras revocar, la fila queda `Revocada` | **OK** |
| 3 | Módulos | — | No ejecutado | **pendiente** |
| 4 | Accesos y categorías | — | No ejecutado | **pendiente** |
| 5 | Claves API | Crear delegada «QA aceptacion» con `api_keys:read` y `currencies:read`; *Revocar* | El secreto `027_usr_…` se muestra una sola vez con el aviso «Esta es la única vez…»; tras revocar, `Revocada` | **OK** |
| 6 | Copias | — | No ejecutado (depende de restic/R2) | **pendiente** |
| 7 | Ajustes de la instancia | — | No ejecutado | **pendiente** |
| 8 | Peticiones | — | No ejecutado | **pendiente** |
| 9 | Permisos de UI | Inicio de sesión como usuario normal en un AVD aparte | **Bloqueado**: las cuentas locales se invalidaron a mitad de la prueba (otra sesión está reiniciando la autenticación local; las cuentas `qa-*` desaparecen entre pasos). La parte de API está probada al 100 % en la matriz | **pendiente (bloqueado)** |

## Sin crashes

`logcat -b crash` vacío y sin `FATAL EXCEPTION` de `com.rferic.zero27apps.debug` en ninguno de los dos
emuladores durante la pasada. No hubo ANR.

## Veredicto

Lo crítico que solo se puede ver en la app se comportó como debe: los cambios **persisten** al
recargar (rol, baja/alta, invitación, clave) y el **secreto de una clave se muestra una sola vez**.
No es suficiente para dar por aceptada toda la sección: quedan cinco casos funcionales sin ejecutar
(módulos, accesos/categorías, copias, ajustes, peticiones) y el de permisos de UI, bloqueado por los
reinicios concurrentes del entorno local. La autorización de API sí está cerrada y probada con la
matriz de `docs/qa/sprint-21-authz-matrix.md`.

## Entorno inestable

Durante la pasada, otra sesión recreó las cuentas `qa-authz-*` con otro dominio (`@example.test`) y
después las invalidó; el usuario creado para la prueba de permisos (`qa-ui-user@test.local`) dejó de
existir entre dos pasos. Cualquier pasada completa necesita el entorno local sin otra sesión
tocándolo.
