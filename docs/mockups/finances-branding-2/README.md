# Finanzas — propuestas de marca (ronda 2)

Módulo `finances` · nombre canónico `Finances` · UI en español: **Finanzas**.

Hoja visual: [`proposals.png`](proposals.png) (1600×1700). Reproduce los tokens de
`apps/admin/src/design-tokens.css`, los slots `--module-*` de `apps/admin/src/app/globals.css`,
la tarjeta `.app-mod-card` de `apps/admin/src/app/app/app.css` y la fila de `PanelNav`
(`apps/admin/src/components/panel-nav.tsx`). Cada fila muestra el icono a 64, 24 y 20 px, la
tarjeta del módulo en tema oscuro y la fila de la barra lateral del panel en tema claro. Todas
las propuestas usan el color decidido `amber`: claro `#B45309`, oscuro `#FBBF24`.

Los seis iconos son SVG de una tinta, `viewBox="0 0 24 24"` y `currentColor`, sin colores
propios, degradados ni verde de marca. Ninguna propuesta repite recibo, libro mayor, cartera ni
anillo.

| Propuesta | Icono | Concepto | ¿Sobrevive a 20 px? |
|---|---|---|---|
| **E** | Etiqueta de precio girada, con agujero y una línea corta — [`proposal-e-price-tag-amber.svg`](proposal-e-price-tag-amber.svg) | Las categorías son literalmente etiquetas. | Sí. La silueta girada se reconoce; agujero y línea quedan pequeños y justos, pero separados. |
| **F** | Tres barras de anchura decreciente apiladas — [`proposal-f-bars-amber.svg`](proposal-f-bars-amber.svg) | Resumen de extracto. | Sí, sin reservas de forma; el riesgo es que parezca una lista genérica. |
| **G** | Monograma F de dos barras redondeadas y un punto — [`proposal-g-monogram-f-amber.svg`](proposal-g-monogram-f-amber.svg) | F de Finanzas sin curvas de letra. | Sí, la más limpia a 20 px; el punto se separa del asta y se lee. |
| **H** | Tarta de tres porciones con una separada, solo trazos — [`proposal-h-pie-amber.svg`](proposal-h-pie-amber.svg) | Reparto por categorías. | Sí, al límite: se leen las tres porciones, pero es la más densa. |
| **I** | Cuadrícula 2×2 con una celda maciza y tres contornos — [`proposal-i-grid-amber.svg`](proposal-i-grid-amber.svg) | Cuatro celdas, una sólida. | Sí; las cuatro celdas y la maciza se distinguen, aunque el significado es genérico. |
| **J** | Sobre: rectángulo con un único pliegue diagonal — [`proposal-j-envelope-amber.svg`](proposal-j-envelope-amber.svg) | El concepto de «sobres» del producto. | Sí como forma nítida; con reservas serias de significado. |

## Lectura honesta a 20 px

- **E · Etiqueta.** Aguanta bien: la silueta girada y el corte interior no se emborronan. A 20 px
  el agujero mide unos 2,4 px de diámetro, la línea unos 3,2 × 1,6 px y entre ambos queda un
  hueco de unos 2,1 px, así que se ven como dos cortes separados, aunque justos. Si se bajara de
  20 px o el contraste fuera pobre, agujero y línea tenderían a juntarse; el contorno de etiqueta
  seguiría leyéndose.
- **F · Barras.** Es la más estable. A 20 px las barras miden ~2,7 px de alto con ~2 px de
  separación y las anchuras (13,2 → 9,7 → 6,2 px) se diferencian. El pero no es de tamaño: sin
  el contexto de «extracto» puede confundirse con un icono genérico de lista o alineación.
- **G · Monograma F.** Sobrevive sin discusión: dos barras de ~3,5 px de grosor y un punto de
  ~4 px separado unos 2 px del asta a 20 px. No se convierte en mancha. Su debilidad es de
  lenguaje, no de legibilidad: el punto puede leerse como puntuación y un monograma se aparta de
  los iconos pictográficos del resto de módulos.
- **H · Tarta.** A 20 px los trazos bajan a ~1,6 px y el hueco entre la porción separada y el
  resto queda en ~1,5 px. La porción separada y la divisoria se distinguen: no es la mancha del
  anillo anterior, pero está al límite. A 16 px o con menos contraste perdería las líneas
  internas. Es la propuesta más densa de las seis.
- **I · Cuadrícula.** Las celdas ocupan ~6,5 px con huecos de ~2 px a 20 px; los contornos de
  ~1,5 px dejan huecos internos de ~3,4 px que siguen abiertos y la celda maciza se ve sin
  esfuerzo. El problema es semántico: a 20 px parece una rejilla o un menú de apps, no finanzas.
- **J · Sobre.** No se convierte en mancha: el rectángulo (~14 px de ancho a 20 px) y el pliegue
  diagonal (~1,7 px) son nítidos. Pero un rectángulo con una diagonal completa se parece a un
  icono de «imagen no disponible» o a una tarjeta tachada, también a 64 px. Cumple el pliegue
  único pedido, aunque su parecido con un placeholder es un riesgo real de lectura.

## Recomendación

**E · Etiqueta.** Es la que mejor equilibra mensaje y forma: la etiqueta girada se reconoce a
20 px, funciona con relleno de una tinta y conecta con las categorías como etiquetas sin volver
al recibo ni al libro mayor. Es la candidata que elegiría.

**Segunda mejor: G · Monograma F.** Es la más robusta a 20 px y la más directa al nombre
`Finanzas`: dos barras y un punto, sin curvas de letra ni riesgo de mancha. Pierde riqueza
simbólica frente a E, pero es la apuesta segura si se prioriza legibilidad mínima. Si el
producto quisiera apostar por «sobres» pese al riesgo de parecer un placeholder, **J** sería la
tercera, no la segunda.
