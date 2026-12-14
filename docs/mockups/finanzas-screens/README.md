# Finanzas — pantallas (mockup)

**Sprint:** 26 · **Spec:** [`sprint-26-finanzas/spec.md`](../../tasks/sprint-26-finanzas/spec.md) (§6 flujo de
revisión y §10 superficies) · **Rama:** `design/finanzas-screens` · **Estado:** concepto para revisión
del propietario antes de construir el resto de pantallas.

Módulo `finanzas` · nombre visible **Finanzas** · icono **G** (monograma F,
[`proposal-g-monogram-f-amber.svg`](../finances-branding-3/proposal-g-monogram-f-amber.svg)) · color
**graphite** (`#334155` en claro, `#94A3B8` en oscuro).

Los datos son inventados pero realistas; no hay IBAN, secretos ni nada de un extracto real.

## Ficheros

| Fichero | Qué es |
|---|---|
| [`panel-review.png`](panel-review.png) | 1600 × 1194 · panel, tema oscuro · revisión de importación en memoria |
| [`panel-dashboard.png`](panel-dashboard.png) | 1600 × 1072 · panel, tema claro · resumen/dashboard de una cuenta |
| [`app-390.png`](app-390.png) | 1320 × 940 · app Android, tema oscuro · tres pantallas de 390 × 844 lado a lado |
| [`panel-review.html`](panel-review.html) · [`panel-dashboard.html`](panel-dashboard.html) · [`app-390.html`](app-390.html) | fuentes HTML de los tres PNG |

`app-390.png` contiene tres marcos de **390 × 844** (Inicio del módulo, Revisión, Fila expandida con
hoja de categoría) en una misma imagen; el ancho total es 1320, no 390.

## Prototipo clicable

[`apps/admin/public/mockups/finanzas/index.html`](../../../apps/admin/public/mockups/finanzas/index.html)
es un prototipo de una sola página servido por el panel en **`/mockups/finanzas/`** (estático, sin
build ni dependencias de red). Muestra las mismas pantallas y datos ficticios en dos layouts — app a
390 px con pestañas inferiores, tarjetas y hojas; panel con barra lateral en escritorio — y navega
Inicio, Revisión, Importaciones y Sobres con estado solo en memoria: recargar reinicia la revisión.
Incluye el grupo `banca` en el catálogo y el dashboard y una fila Bizum marcada «categoría
variable». Los PNG y las fuentes HTML de este directorio se conservan como referencia del diseño.

Para regenerar los PNG (desde la raíz del repo):

```bash
cd docs/mockups/finanzas-screens
../../../apps/admin/node_modules/.bin/playwright screenshot --viewport-size=1600,900 --full-page panel-review.html panel-review.png
../../../apps/admin/node_modules/.bin/playwright screenshot --viewport-size=1600,900 --full-page panel-dashboard.html panel-dashboard.png
../../../apps/admin/node_modules/.bin/playwright screenshot --viewport-size=1320,940 --full-page app-390.html app-390.png
```

## 1 · `panel-review.png` — Revisar importación (panel, oscuro)

**Qué hace el usuario aquí.** Viene de subir el extracto en `/panel/finanzas/import`. La extracción
ya ocurrió en el servidor y la revisión vive solo en memoria en esta pestaña. Aquí comprueba el
cuadre, corrige fila a fila categoría, atributos, sobre y `learn_rule`, quita alguna fila si el
parseo se equivocó, filtra para encontrar lo dudoso y confirma. En la captura el checksum **no
cuadra**, así que el acuse está sin marcar y **Confirmar está deshabilitado**.

**Decisiones visibles en pantalla.**

- **Cabecera de contexto**: cuenta (`Cuenta familiar`), cuenta bancaria (`CaixaBank · Cuenta nómina
  ····4821`), periodo (`1–30 nov 2026`), moneda y número de movimientos. Pestañas del módulo con
  `Importar` activa.
- **Aviso honesto de memoria**: «La revisión vive solo en esta pestaña. No se guarda en el
  servidor.» y explica que recargar o cerrar la página la pierde y obliga a otra extracción (otra
  llamada de IA).
- **Checksum en rojo/aviso con el detalle que devuelve el paso 1**: cuadre de saldo, entradas y
  salidas, cada una con declarado, calculado y diferencia. Aquí: saldo declarado 3.094,78 € frente a
  3.091,18 € calculado; entradas 2.480,00 € = 2.480,00 €; salidas declaradas −625,72 € frente a
  −629,32 € calculado; diferencia +3,60 €. El acuse («He revisado la diferencia y quiero confirmar
  igualmente») está **sin marcar**; el motivo que se registrará es `mismatch` y está escrito a la
  vista.
- **Barra de filtros** (confianza, idénticas, categoría) y nota explícita de que solo ocultan filas:
  Confirmar envía la revisión completa. A la derecha, la acción en bloque **«Aceptar todas las de
  confianza alta (5)»**.
- **Tabla de revisión** con fecha, concepto, importe (monoespaciada, ingresos en verde), chip de
  confianza (`Alta` verde, `Media` ámbar, `Baja` roja), categoría y atributos como selects
  compactos, sobre (`Casa`, `Coche`, `Sin sobre`) y el interruptor **Aprender regla** por fila. Las
  filas sin regla lo llevan encendido y muestran «se aprenderá»; las que ya tienen regla lo llevan
  apagado y muestran «regla existente». El icono de papelera quita la fila.
- **Aviso de idénticas en las dos filas** de `Cafetería La Plaza` del 10 nov (−4,20 €), con el texto
  de la spec: «Dos movimientos idénticos en este extracto, ¿son correctos?» y «Quitar este».
- **Pie**: 10 movimientos, 5 altas, 4 medias, 1 baja, 2 idénticas, 0 sin clasificar. «Confirmar 10
  movimientos» deshabilitado con la pista de que falta el acuse del checksum.

## 2 · `panel-dashboard.png` — Resumen / dashboard de una cuenta (panel, claro)

**Qué hace el usuario aquí.** Entra en el módulo desde la barra lateral (`Finanzas`), elige cuenta y
mes y responde «¿en qué se me ha ido el dinero este mes?». Ve el gasto personal del mes, su reparto
por categoría y por sobre con el coste anual de cada sobre, el bloque de trabajo separado y las
últimas importaciones confirmadas. El botón **Importar extracto** abre el flujo de subida y revisión.

**Decisiones visibles en pantalla.**

- **Cabecera del módulo**: icono G en tile tintado graphite, título «Finanzas», cuenta y cuenta
  bancaria; selector de cuenta, selector de mes (`‹ Noviembre 2026 ›`) y botón primario «Importar
  extracto». Debajo, pestañas de las páginas declaradas en §10.1: Resumen, Importaciones, Importar,
  Reglas, Informe, Miembros.
- **Total de gasto personal** (`1.372,32 €`) con la aclaración de que excluye traspasos internos y
  gasto de trabajo, y tres líneas «aparte» que no suman: Ingresos 2.480,00 €, Traspasos internos
  300,00 € y Trabajo 403,70 €. Es la lectura de D7 y §6.7: ingresos y traspasos no se mezclan.
- **Por categoría**: los 9 grupos con gasto en noviembre (de los 13 del catálogo) con su importe, barra proporcional (graphite) y las
  hojas que lo componen en el subtexto. Suma `1.372,32 €`, igual al total.
- **Por sobre**: Coche y Casa, con lo gastado este mes, el **coste anual 2026** y las 12 barras
  mensuales del año natural en la misma escala (noviembre resaltado). Cierra con la comprobación
  visible: `182,70 € (Coche) + 1.189,62 € (Casa) = 1.372,32 €`.
- **Trabajo, bloque separado** con marca «Fuera del gasto personal»: total 403,70 € por categoría
  (Desplazamientos, Viajes de trabajo, Comidas, Software) y desglose por reembolsable (adelanto
  240,00 €, pendiente 48,50 €, coste real 115,20 €). La nota recuerda que no suma al total personal.
- **Últimas importaciones**: periodo, cuenta bancaria, creados, omitidos, checksum (`OK` / `Con
  acuse`) y fecha de confirmación; sin fichero ni detalle de extracción.

## 3 · `app-390.png` — App Android (oscuro, tres pantallas 390 × 844)

Lenguaje Android Material con los tokens de la app (`Tokens.kt` / `app.css`): barra de estado,
barra superior con botón atrás de 48 dp, logo del módulo de 28 dp y título de 20 sp, tarjetas de
radio 16, controles 14/10, hoja modal de radio 28 arriba con asa. Fuera del módulo la app usa su
acento verde; dentro del módulo se sigue `ModuleTheme` con graphite suave (`#94A3B8` sobre oscuro,
texto `#08090A` en botones y controles).

### 3.1 · Inicio del módulo

**Qué hace el usuario.** Ve el resumen del mes de su cuenta y las últimas importaciones, y desde
aquí arranca una importación nueva.

**Decisiones visibles.** Cabecera «Finanzas» con logo G; línea de cuenta y miembros; tarjeta de
resumen con gasto personal del mes (`1.372,32 €`), nota de qué excluye y tres huecos aparte
(Ingresos, Traspasos, Trabajo); botón lleno «+ Importar extracto»; dos últimas importaciones con
chip de checksum (`Checksum OK` / `Con acuse`) y recuento de creados/omitidos; nota de que los
extractos no se guardan. Barra inferior de tres destinos con `Módulos` seleccionado.

### 3.2 · Revisión en memoria

**Qué hace el usuario.** Revisa la lista extraída en el ViewModel antes de confirmar: lee el aviso
de memoria y el de checksum, localiza las filas idénticas y decide si quitar una; la lista es
desplazable y se corta donde corresponde.

**Decisiones visibles.** Aviso de que la revisión vive en memoria y se pierde si se cierra la app;
tarjeta de checksum con diferencia de 3,60 €, casilla de acuse sin marcar; línea de cuenta, periodo
y 10 movimientos; tarjetas con fecha, concepto, importe, categoría › sobre y chip de confianza
(`Alta`, `Media`, `Baja`); aviso exacto de idénticos en las dos cafeterías con acción «Quitar»;
pie fijo con 10 movimientos, 2 idénticos, 0 sin clasificar, 1 baja y «Confirmar» deshabilitado.

### 3.3 · Fila expandida y hoja de categoría

**Qué hace el usuario.** Toca la fila de Mercadona S.A. para editarla: la fila se expande en línea
(categoría, sobre, beneficiario, atributos, `Aprender regla`, quitar fila) y la categoría abre una
hoja inferior agrupada por el catálogo cerrado, con la hoja actual marcada.

**Decisiones visibles.** Fila expandida con borde de acento; botón de categoría como campo
seleccionado; selects compactos de sobre y beneficiario; chips de atributos; interruptor
`Aprender regla` apagado con «regla existente»; «Quitar fila»; hoja modal con asa, título
«Categoría», subtítulo con comercio, fecha e importe, grupos `Alimentación` y `Suministros`,
`Supermercado` seleccionado con check y botón lleno «Aplicar». El fondo queda bajo el velo de la
hoja.

## Los números cuadran

- **Revisión (10 filas)**: entradas `+2.480,00 €` (Nómina). Salidas: `−300,00` (Transferencia a
  ahorro) `−84,37` (Mercadona) `−63,41` (Iberdrola) `−49,99` (AMZN Mktp ES) `−4,20` × 2
  (Cafetería La Plaza) `−52,60` (Restaurante El Puerto) `−58,20` (Gasolinera Repsol) `−12,35`
  (Farmacia Ruiz) = **−629,32 €**. Neto `+1.850,68 €`; saldo inicial `1.240,50 €` → saldo calculado
  **3.091,18 €** frente a **3.094,78 €** declarados; salidas declaradas **−625,72 €** frente a
  −629,32 €; misma diferencia de **+3,60 €** en las dos comprobaciones. Entradas declaradas y
  calculadas coinciden en 2.480,00 €. Conteos: 5 altas, 4 medias, 1 baja, 2 filas idénticas, 0 sin
  clasificar.
- **Dashboard (noviembre 2026)**: Alimentación 526,93 + Vehículo 182,70 + Suministros 171,16 + Hogar
  147,00 + Compras 114,49 + Salud 79,15 + Familia y educación 75,00 + Ocio 69,89 + Finanzas 6,00 =
  **1.372,32 €**. Sobres: Coche 182,70 + Casa 1.189,62 = **1.372,32 €**. Coste anual: Coche
  2.184,60 € y Casa 9.840,20 €, suma exacta de las 12 barras mensuales de cada sobre. Trabajo:
  86,20 + 240,00 + 48,50 + 29,00 = **403,70 €**; por reembolsable: 240,00 + 48,50 + 115,20 (86,20 +
  29,00) = 403,70 €, fuera del total personal.
- **App**: reproduce las mismas cifras del dashboard en Inicio (`1.372,32 €`; aparte 2.480,00 /
  300,00 / 403,70) y las mismas filas y conteos de la revisión; las tarjetas visibles de la pantalla
  2 son 6 de las 10 filas (la lista sigue hacia abajo).

## Decisiones que la spec deja abiertas (para el propietario)

Lo que sigue son huecos del diseño o decisiones de interacción que este mockup rellena para poder
enseñar la pantalla; ninguna se da por aprobada.

### Revisión (panel)

1. **Acción en bloque «Aceptar todas las de confianza alta (5)».** No está en la spec; se pide en
   el encargo. El mockup la sitúa en la barra de filtros y asume que acepta la propuesta
   (categoría, atributos, sobre) de las filas con confianza `Alta` sin tocar `learn_rule`, sin tocar
   las idénticas, sin marcar el acuse del checksum y sin confirmar. ¿Es así? ¿Debe poder deshacerse?
   ¿Afecta solo a las filas visibles si hay filtro?
2. **Filtros (confianza, idénticas, categoría).** Tampoco están en la spec; se piden en el encargo.
   El mockup los trata como filtro local que solo oculta filas: Confirmar envía las 10. ¿Los
   contadores del pie deben ser del total o de lo filtrado? ¿Los filtros deben incluir «sin
   clasificar»? El select de categoría filtra por grupo; ¿basta el grupo o hace falta la hoja?
3. **Motivos de confianza.** El paso 1 devuelve `motivos` junto a la confianza; la tabla solo pinta
   el chip y una línea corta en `Media`/`Baja`. ¿Se quiere poder ver el motivo completo (tooltip,
   detalle al expandir la fila, columna)?
4. **Detalle del checksum.** El mockup enseña tres comprobaciones (cuadre de saldo, entradas,
   salidas) porque el extracto de ejemplo no trae saldo por fila; la cuarta (continuidad) solo
   existirá si el banco lo da. La diferencia se muestra como declarado − calculado (+3,60 €) y el
   acuse fija el motivo `mismatch` sin texto libre. ¿Se quiere poder desplegar el detalle por fila o
   el saldo inicial de otra forma?
5. **`learn_rule` con regla existente.** Se muestra apagado y con la etiqueta «regla existente»
   cuando la fila ya encaja con una regla (coherente con §7.3: por defecto sí solo cuando no había
   regla). Si el usuario cambia la categoría o atributos de esa fila, ¿debe poder encender
   `learn_rule` para actualizar la regla, o se deja apagado para no reescribir el futuro sin querer?
6. **Sobres y «Sin sobre».** El desplegable tiene `Coche`, `Casa` y `Sin sobre`. Ingresos y
   traspasos internos van a `Sin sobre`. ¿Los ingresos pueden tener sobre? ¿`Coche` y `Casa` son solo
   ejemplo o son los sobres iniciales que se sembrarán?
7. **Atributos en la tabla.** Las cinco dimensiones cerradas se pintan como cinco selectores
   compactos por fila (naturaleza, recurrencia, coste, beneficiario, reembolsable), sin etiqueta de
   dimensión visible en cada uno. ¿Se entiende así o prefieren un único «Atributos» desplegable por
   fila?
8. **Quitar filas.** La papelera de cada fila y «Quitar este» en las idénticas actúan directamente
   en el mockup. ¿Piden confirmación? ¿Se puede deshacer mientras la revisión siga en memoria?
9. **Pestañas del módulo.** La spec lista las páginas de §10.1 pero no fija su navegación; el mockup
   las pone como pestañas bajo el título (y `Finanzas` en la barra lateral). ¿Tabs, menú lateral
   dentro del módulo u otra organización?

### Dashboard (panel)

10. **Resumen frente a dashboard por cuenta y selector de mes.** La spec tiene «Resumen» (cuentas,
    cuentas bancarias, últimas importaciones y accesos a importar) y el informe tiene rango libre. El
    mockup combina el resumen con el bloque mensual de una cuenta y añade selector de cuenta y de
    mes. ¿Dónde debe vivir el selector de mes: en Resumen, en Informe o en ambos? ¿El selector de
    cuenta es una página por cuenta o un desplegable?
11. **Coste anual del sobre.** Se interpreta como año natural del mes seleccionado (2026), con 12
    cubos y las barras en la misma escala entre sobres. ¿Debe seguir el año seleccionado o mostrar
    siempre el año en curso? ¿Basta la barra o quieren cifra por mes?
12. **Nivel de agrupación por categoría.** El desglose usa los 9 grupos del catálogo y enseña las
    hojas en el subtexto; no despliega las 56 hojas. ¿Grupo o hoja? ¿Debe poder expandirse un grupo?
13. **«Sin sobre» en el dashboard.** Todos los movimientos personales del ejemplo tienen sobre
    (Coche o Casa). Si hay gasto sin sobre, §6.7 pide que no se esconda; el mockup no lo enseña
    porque no hay ninguno. ¿Quieren una fila «Sin sobre» fija o solo cuando exista?
14. **Líneas «aparte».** Ingresos, traspasos internos y trabajo se enseñan como cifras aparte que no
    suman al total personal. ¿Es suficiente o quieren bloques propios más desarrollados (por
    ejemplo, ingresos por categoría)?
15. **Checksum en últimas importaciones.** El mockup usa `OK` y `Con acuse`; la spec guarda
    `checksum_ok` y `checksum_ack_reason` (`mismatch`/`unverifiable`). ¿Basta con «Con acuse» o debe
    verse el motivo?
16. **Botón de importar.** «Importar extracto» se sitúa en la cabecera del módulo; ¿la entrada
    principal es esa o también el acceso de la barra lateral (`/panel/finanzas/import`)?

### App Android

17. **Color del módulo dentro de la app.** El mockup aplica `ModuleTheme`: dentro del módulo el
    acento y los botones son graphite (`#94A3B8` oscuro, texto `#08090A`), mientras el panel
    conserva su acento verde para controles y usa graphite en icono, tile y barras. Es la
    diferencia real entre `ModuleTheme.kt` y el panel. Además, el `ModuleTheme.kt` actual solo
    mapea `slate` a `#334155`/`#94A3B8` y **no tiene aún `graphite`**: la tarea 03 debe añadirlo en
    `moduleAccent`/`moduleAccentSoft` (o unificar `graphite` con ese par) además del DS y el panel.
18. **Alcance de la pantalla de inicio.** El mockup enseña resumen del mes, últimas importaciones,
    botón «Importar extracto» y una línea de «3 miembros». La spec lista cuentas, cuentas bancarias,
    últimas importaciones, miembros y rol. ¿Falta una tarjeta de miembros/rol o basta la línea de la
    cabecera? ¿La importación arranca con el botón lleno o con la acción de app `finanzas_import`
    del FAB de Inicio?
19. **Fila expandida y hoja de categoría.** Se eligió expandir la fila en la lista (no una pantalla
    de edición aparte) y abrir una hoja modal con el catálogo agrupado por grupos; la hoja enseña
    dos grupos y no lleva buscador. Para 56 hojas, ¿basta la lista agrupada con scroll o hace falta
    buscador? ¿Se aplica al tocar una opción o con el botón «Aplicar» (el mockup usa botón)?
20. **Textos de memoria y copia.** En Android dice «si cierras la app se pierde»; en el panel habla
    de recargar o cerrar la pestaña. Son borradores en español; los definitivos van a i18n en los
    nueve idiomas. ¿Se unifica el mismo mensaje en panel, PWA y app?
21. **Filas sin clasificar.** No hay ninguna en el ejemplo (0 sin clasificar). La spec dice que se
    pintan «sin clasificar» y bloquean Confirmar; falta decidir su aspecto exacto en tabla y app
    (chip, color, aviso en el pie).
22. **Acciones de quitar.** En el panel se quita una fila con la papelera y en la app con «Quitar» /
    «Quitar fila». ¿Se pide confirmación antes de descartarla?

### Notas de ejecución

- **Tokens y medidas**: panel con los de `apps/admin/src/design-tokens.css` y los slots de
  `globals.css` (barra lateral 220 px, cabecera 64 px, `p-4`, radios 12/8, tablas de 11 px en
  mayúsculas, importes monoespaciados); app con los de `Tokens.kt` y `app.css` (borde oscuro
  pre-mezclado `#1E1F20`, padding lateral 20, tarjetas 16, hoja 28, tipografía M3 recortada). El
  PNG de la app usa la barra inferior real de `AppBottomBar` (píldora horizontal seleccionada en
  `muted`).
- **Tipografía**: los HTML usan Inter como primera opción con el fallback del sistema y JetBrains
  Mono para importes; el panel real sirve Inter/JetBrains Mono con `next/font` y la app usa la
  tipografía de Compose. Es una aproximación de concepto, no un cambio de fuentes.
- **Fuera de este mockup**: importaciones, reglas, informe (salvo los bloques que pide el dashboard),
  miembros, ajustes de IA/conectores, PWA y estados de error/vacío. No se han inventado pantallas ni
  flujos que la spec no declare; la acción en bloque y los filtros son los dos añadidos pedidos en el
  encargo y están marcados arriba como decisión abierta.
