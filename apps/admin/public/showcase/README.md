# Module captures in the landing

The modules section of the app landing (`/`) shows the real OweNo and NotNow screens from
[`docs/mockups/showcase`](../../../../docs/mockups/showcase). Eight screens, each in light and
dark:

| Landing capture | Source |
|---|---|
| `owe-no-activity-*` | OweNo group, day by day (hero) |
| `owe-no-groups-*` | OweNo group list |
| `owe-no-balances-*` | OweNo balances |
| `owe-no-settlement-*` | OweNo settlement plan |
| `todo-tasks-*` | NotNow list with tasks (hero) |
| `todo-lists-*` | NotNow lists |
| `todo-power-*` | NotNow power ranking |
| `todo-requests-*` | NotNow requests |

They are resized to 540 × 1200, quantized to 256 colours and stripped of metadata with
ImageMagick, so the sixteen files weigh about 640 KB together and stay legible at the size the
landing paints them (250 px hero, 96 px secondary).

```bash
for base in owe-no-activity owe-no-groups owe-no-balances owe-no-settlement \
            todo-tasks todo-lists todo-power todo-requests; do
  for theme in light dark; do
    magick "docs/mockups/showcase/${base}-${theme}.png" \
      -resize 540x1200 -strip -colors 256 -define png:compression-level=9 \
      "apps/admin/public/showcase/${base}-${theme}.png"
  done
done
```

`ModuleShowcase` renders both images of every pair and the landing's theme class chooses one,
exactly like the brand wordmark; the capture is never tinted or darkened with a filter. The
landing is dark today, so the dark set is what visitors see.
