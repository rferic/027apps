# Finanzas — propuestas de marca

Módulo `finances` · nombre canónico `Finances` · UI en español: **Finanzas**.

Hoja visual: [`proposals.png`](proposals.png) (1600×1200). Es una reproducción estática fiel de
los tokens de `apps/admin/src/design-tokens.css`, de los slots `--module-*` de
`apps/admin/src/app/globals.css`, de la tarjeta `.app-mod-card` de
`apps/admin/src/app/app/app.css` y de la fila de `PanelNav`
(`apps/admin/src/components/panel-nav.tsx`). Cada fila muestra el icono a 64 y 20 px, la tarjeta
del módulo en tema oscuro y la fila de la barra lateral del panel en tema claro, con los valores
claro/oscuro del color. Los cuatro iconos son SVG de una tinta, `viewBox="0 0 24 24"` y
`currentColor`, sin colores propios ni degradados.

| Propuesta | Icono | Color (`branding.color`) | Claro / oscuro | Qué sugiere |
|---|---|---|---|---|
| **A** | Recibo con borde en zigzag y dos líneas — [`proposal-a-receipt-amber.svg`](proposal-a-receipt-amber.svg) | `amber` | `#B45309` / `#FBBF24` | Un recibo o apunte de gasto: transacción puntual, más cerca del dominio de OweNo. |
| **B** | Página de libro mayor con esquina doblada y tres líneas — [`proposal-b-ledger-teal.svg`](proposal-b-ledger-teal.svg) | `teal` | `#09795F` / `#1CC29F` | Contabilidad y extracto: un informe ordenado, sobrio y documental. |
| **C** | Cartera de lado con un solo pliegue y la muesca del cierre — [`proposal-c-wallet-sky.svg`](proposal-c-wallet-sky.svg) | `sky` | `#035ADE` / `#5B9BFF` | Dinero guardado o cartera; es una cartera, no un informe. |
| **D** | Anillo segmentado de tres porciones, una separada, solo con trazos — [`proposal-d-ring-violet.svg`](proposal-d-ring-violet.svg) | `violet` | `#7624F4` / `#9D6CFF` | Gráfico o reparto por categorías; más analítico y algo más denso a 20 px. |

## Recomendación

**B · Teal.** La página de libro mayor es la metáfora más directa de un informe financiero y no de
una cartera; su silueta maciza con tres líneas recortadas se lee bien a 20 px y resulta la más
sobria de las cuatro. `teal` se separa del `emerald` de OweNo por el matiz cian y del `indigo` de
NotNow, y mantiene la paleta fría del producto. Si se prioriza la máxima distancia cromática
respecto a OweNo, `amber` es el color más alejado, pero el icono de recibo encaja mejor en gastos
que en un informe.
