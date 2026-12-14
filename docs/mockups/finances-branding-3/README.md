# Finanzas — propuestas de marca (ronda 3)

Módulo `finances` · nombre canónico `Finances` · UI en español: **Finanzas**.

Hoja visual: [`proposals.png`](proposals.png) (1600×1686). La fila 0 reproduce **G** tal como
está en la ronda 2 y, debajo, presenta cinco propuestas nuevas **K–O**. Cada fila muestra el
icono a 64, 24 y 20 px, la tarjeta del módulo en tema oscuro y la fila de la barra lateral del
panel en tema claro, con los tokens de `apps/admin/src/design-tokens.css`, los slots
`--module-*` de `apps/admin/src/app/globals.css`, la tarjeta `.app-mod-card` de
`apps/admin/src/app/app/app.css` y la fila de `PanelNav`
(`apps/admin/src/components/panel-nav.tsx`). Todas las propuestas usan `amber`: claro
`#B45309`, oscuro `#FBBF24`.

Los seis iconos son SVG de una tinta, `viewBox="0 0 24 24"` y `currentColor`, sin colores
propios, degradados ni el verde de marca. No usan recibo, libro mayor, cartera,
anillo segmentado, cuadrícula ni sobre, y evitan las formas de los iconos de pestañas de la app
(casa, cuadrícula 2×2, engranaje).

| Propuesta | Icono | Concepto | ¿Sobrevive a 20 px? |
|---|---|---|---|
| **G** | Monograma F de dos barras redondeadas y un punto — [`proposal-g-monogram-f-amber.svg`](proposal-g-monogram-f-amber.svg) | F de Finanzas, referencia de la ronda 2. | Sí, sin discusión. Es la más limpia a 20 px: las dos barras y el punto se separan con holgura. |
| **K** | Rectángulo redondeado con banda magnética arriba y chip abajo a la izquierda, sin números — [`proposal-k-bank-card-amber.svg`](proposal-k-bank-card-amber.svg) | Tarjeta bancaria: banca y finanzas directas. | Sí. El contorno, la banda y el chip siguen separados; no se emborrona. |
| **L** | Cuadrado con dial central de una aguja y dos marcas de bisagra — [`proposal-l-vault-door-amber.svg`](proposal-l-vault-door-amber.svg) | Puerta de caja fuerte: ahorro y banca. | Sí, al límite: el cuadrado y el dial se leen, pero la aguja y las bisagras son detalles finos. |
| **M** | Viga horizontal sobre poste central con dos platillos, solo trazos — [`proposal-m-balance-scale-amber.svg`](proposal-m-balance-scale-amber.svg) | Balanza: equilibrio, contabilidad o justicia. | Sí como silueta; los platillos son la parte más densa y casi se rellenan a 20 px. |
| **N** | Tres barras ascendentes con una línea diagonal que sube por encima — [`proposal-n-growth-chart-amber.svg`](proposal-n-growth-chart-amber.svg) | Gráfico de crecimiento: evolución y ahorro. | Sí, con claridad: las barras y la diagonal se distinguen y no se tocan. |
| **O** | Círculo con ranura rectangular fina y dos arcos concéntricos de canto — [`proposal-o-coin-slot-amber.svg`](proposal-o-coin-slot-amber.svg) | Moneda con ranura: dinero en efectivo. | Como forma sí, pero con un problema de lectura: a 20 px los huecos entre arcos bajan a ~1 px y el conjunto puede leerse como «contacto sin contacto» o señal. |

## Lectura honesta a 20 px

- **G · Monograma F.** Sobrevive sin reservas. A 20 px el asta y el travesaño miden ~3,5 px de
  grosor, el punto ~4 px y quedan ~2 px de hueco entre el punto y el asta: los tres elementos
  se leen por separado. No se convierte en mancha ni en otro objeto. Su límite es de lenguaje:
  evoca la inicial de Finanzas, no un objeto de banca.

- **K · Tarjeta.** Sobrevive bien. A 20 px la tarjeta mide ~15 × 11 px, la banda magnética ~2 px
  de alto y el chip ~3,7 × 2,7 px, con ~1,6 px de hueco respecto a la banda. El contorno y los
  dos cortes internos siguen nítidos: no es una mancha ni un objeto ajeno. Lo que evoca es
  inmediato (tarjeta bancaria), aunque es un símbolo genérico de pago y puede asociarse también
  a una tarjeta de crédito concreta más que al módulo entero de finanzas.

- **L · Caja fuerte.** Sobrevive, pero con matices. A 20 px el cuadrado ocupa ~14 px y el dial
  ~8,3 px de diámetro exterior, con un hueco interior de ~5 px; la aguja (~3,3 px de largo y
  ~1,5 px de grosor) se alcanza a ver como un trazo dentro del dial. Las dos bisagras (~2,5 ×
  2,2 px) se apoyan en el borde izquierdo y se leen como dos pequeños salientes más que como
  bisagras inequívocas. El conjunto se reconoce como caja fuerte o cámara acorazada a 64 px; a
  20 px puede parecer una cámara, un reloj o un objetivo. No es una mancha, pero los detalles
  de segundo nivel están en el límite.

- **M · Balanza.** Sobrevive como silueta de balanza, con reservas. A 20 px la viga mide ~13,3 px,
  el poste ~10,5 px y cada platillo ~4,8 px de ancho por ~2,4 px de fondo. Los platillos son
  grupos de trazos de ~1,7 px que dejan un hueco interior de apenas ~1 px: a 20 px se ven
  gruesos, casi macizos, y si el render o el contraste bajan tienden a cerrarse. Aun así, viga,
  poste, base y platillos permanecen separados y no se forma un bloque. Evoca balanza, justicia
  o contabilidad; sin contexto puede leerse como un icono legal o de comparación.

- **N · Gráfico de crecimiento.** Sobrevive sin problemas. A 20 px las tres barras miden ~3,3 px
  de ancho, ~5,2/8/11,2 px de alto y dejan ~2,3 px entre sí; la diagonal (~1,7 px) pasa por
  encima sin tocar las barras. Es limpia y no se convierte en mancha. Su debilidad es semántica:
  evoca crecimiento, analítica o inversión, un gráfico genérico que sirve para cualquier app y
  no exclusivamente para finanzas personales.

- **O · Moneda con ranura.** No se convierte en una mancha, pero sí puede convertirse en un
  objeto distinto. A 20 px el círculo mide ~10,7 px de diámetro exterior y la ranura ~1,5 ×
  4,3 px; los dos arcos de canto quedan a ~1 px del círculo y entre sí, separados solo por
  trazos de ~1,25 px. El hueco es tan estrecho que en pantallas de baja densidad o con
  antialias los arcos se fusionan en una media luna gruesa. La ranura vertical dentro del
  círculo recuerda a un botón de encendido o a un cero, y los arcos a la derecha se leen como
  ondas de sonido o pago sin contacto: el icono puede pasar por contactless antes que por una
  moneda. Funciona a 64 y 24 px, pero a 20 px falla en significado.

## Comparación frente a G: 20 px, significado y distancia con OweNo y NotNow

OweNo usa dos círculos superpuestos (solape central) y NotNow una nota maciza con esquina
doblada y check recortado. Son las dos referencias contra las que debe distinguirse el icono de
Finanzas.

| Propuesta | Legibilidad a 20 px | Qué evoca | Distancia de OweNo y NotNow |
|---|---|---|---|
| **G** | Excelente: la mejor de las seis. | La inicial F de Finanzas; monograma, no un objeto bancario. | Muy alta: ni círculos ni nota; silueta de esquina superior izquierda con punto. |
| **K** | Muy buena: contorno, banda y chip separados. | Tarjeta bancaria, pago, cuenta. Banca directa. | Muy alta: rectángulo horizontal redondeado, sin solapes ni esquina doblada. |
| **L** | Buena, justa en aguja y bisagras. | Caja fuerte, cámara acorazada, ahorro; también cámara u objetivo. | Alta: cuadrado hueco con dial; distinto de los círculos superpuestos y de la nota maciza, aunque comparte el contorno cuadrado con NotNow. |
| **M** | Aceptable: platillos casi macizos a 20 px. | Balanza, justicia, equilibrio contable. | Muy alta: solo trazos simétricos con poste central; no se parece a círculos ni a una nota. |
| **N** | Muy buena: barras y diagonal nítidas. | Crecimiento, analítica, inversión; gráfico genérico. | Muy alta: barras verticales y diagonal; nada que ver con círculos superpuestos ni con la nota. |
| **O** | Débil en significado a 20 px; la forma aguanta a duras penas. | Moneda con ranura, pero a 20 px deriva a pago sin contacto, señal o botón de encendido. | Media: un solo círculo con arcos abiertos no es el solape de dos círculos de OweNo, pero a 20 px los arcos pueden confundirse con un icono circular genérico. |

## Recomendación

**K · Tarjeta.** Es la única propuesta nueva que aporta el significado bancario directo que se
buscaba sin perder la claridad a 20 px: la tarjeta, la banda y el chip se leen por separado y la
silueta no se acerca a OweNo ni a NotNow. Su coste es ser un símbolo de pago reconocible pero
genérico; aun así, es la que mejor cumple «banca y finanzas» con evidencia de tamaño pequeño.

**Segunda opción: G · Monograma.** Sigue siendo la más robusta a 20 px y la más propia del
nombre `Finanzas`: no compite con la silueta de ningún otro módulo y no depende de un objeto
genérico. Si el propietario prefiere lo más limpio y distintivo por encima de la pista bancaria
literal, G es la elección; K es la alternativa si se quiere una pista bancaria inequívoca. **N**
queda tercera por legibilidad, pero su lectura de gráfico genérico la aleja del dinero.
