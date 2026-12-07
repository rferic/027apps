# Spec (borrador) — Importadores de OweNo con origen seleccionable

- **Fecha:** 2026-12-07
- **Estado:** preparada, sin aprobar · será el sprint 23 si el propietario lo confirma
- **Ámbito:** elegir el origen del import en el asistente de OweNo. Hoy solo Splitwise.
- **Fuentes consultadas:** FAQ oficial de Tricount (publicada 2026-11-24) y repositorio
  comunitario `marcomc/tricount-exporter`.

## 1. Lo que hay hoy

`packages/owe-no/src/splitwise.ts` lee un CSV de Splitwise y produce `ParsedMovement[]`;
`importer.ts` hace lo común: previsualización, hash por línea, duplicados, miembros sin resolver y
límites de 2 MB / 5.000 filas. El origen no es un parámetro: está cableado en el import.

Eso hace que la parte barata del sprint sea la correcta: **un contrato de origen** (una función que
devuelve `ParsedMovement[]`) y un registro (`splitwise`, `tricount`), sin tocar la capa de preview ni
la idempotencia.

## 2. Investigación: ¿Tricount deja exportar?

**No de forma autoservicio.** La FAQ oficial de Tricount, actualizada el 2026-11-24, lista «Export
tricount in CSV and PDF» entre las funciones Premium **retiradas**, y añade: «If you'd like to export
your tricount in CSV or ODF, reach out to us at support@bunq.com».

Consecuencias duras:

1. El flujo de Splitwise (el usuario descarga un CSV y lo sube) **no se puede replicar** con
   Tricount, porque no hay botón de descarga.
2. La única vía oficial es pedir el fichero al soporte de bunq, por correo, y esperar.
3. **No conocemos el formato de ese fichero.** Sin una muestra real, cualquier parser de Tricount es
   una suposición. Esto es la puerta del sprint, no un detalle.
4. Existe un exportador comunitario (`tricount-exporter`) que usa el **enlace público** de un
   tricount (`https://tricount.com/<KEY>`) y su API para sacar las transacciones, con repartos por
   importe o por proporción. No está afiliado a Tricount y avisa de que solo usa datos de enlaces
   públicos. Es una vía técnicamente posible, no una vía bendecida.

## 3. Opciones

**A. Fichero oficial pedido al soporte (recomendada).** El usuario solicita a support@bunq.com la
exportación, la recibe por correo y la sube. Legítimo, con el formato por confirmar. Coste: depende
de la respuesta del soporte, así que **hay que pedir una muestra hoy**, no cuando empiece el sprint.

**B. Enlace público del tricount.** El usuario comparte el tricount y pega el enlace; el servidor
lo lee y lo convierte. Sin fichero y al instante, pero: endpoint no documentado (puede cambiar sin
aviso), términos de Tricount sin garantía, y el tricount pasa a ser legible por cualquiera con el
enlace. Si se hace, con aviso explícito y solo con consentimiento del usuario.

**C. Solo la abstracción.** Fuente seleccionable con Splitwise funcionando y Tricount oculto hasta
tener la muestra. Barato, honesto, y deja el sprint listo para el día que llegue el fichero.

Recomendación: **A + C ahora, B solo si A no llega**. La abstracción se paga sola aunque Tricount
nunca se implemente: hoy el import está cableado a un solo formato.

## 4. Alcance propuesto (5 tareas)

| # | Tarea | Entregable |
|---|---|---|
| 01 | Contrato de origen y registro | `ParsedMovement[]` como interfaz común; Splitwise pasa detrás sin cambiar comportamiento ni tests |
| 02 | Asistente con origen | Selector de origen en panel y app; instrucciones propias de cada uno; Tricount solo aparece si su parser existe |
| 03 | Parser de Tricount (oficial) | CSV/ODF del soporte, con repartos por importe y por proporción, divisa original y tipo de cambio; puerta: muestra real |
| 04 | Adaptador de enlace público (opcional) | Solo si A falla; aviso de privacidad y consentimiento explícito |
| 05 | Documentación y landing | Qué se puede importar y qué no, sin prometer lo que no existe |

## 5. Decisiones del propietario que hacen falta

- ¿Pedimos la muestra a soporte ahora, para no llegar al sprint a ciegas?
- Si el soporte tarda o no responde: ¿se acepta la vía del enlace público, con su aviso, o se
  aparca Tricount?
- ¿El origen debe verse también en la app, o basta en el panel?

## 6. Fuera de alcance

Otros orígenes (Sesterce, Splid, hojas de cálculo ajenas) y cualquier importación automática en
segundo plano.
