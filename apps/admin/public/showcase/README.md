# Real captures in the landing

The landings (`/` and `/self-host`) use real screens from the app and the panel. No hand-built UI
mock is left in the hero, the modules, the desktop panels or the Android section. Fifteen screens, each in light
and dark (28 PNG):

| Landing capture | Where it appears | Source |
|---|---|---|
| `home-*` | Hero, first phone | `docs/mockups/showcase` |
| `owe-no-activity-*` | Hero, second phone; OweNo hero | `docs/mockups/showcase` |
| `owe-no-groups-*` | OweNo secondary | `docs/mockups/showcase` |
| `owe-no-balances-*` | OweNo secondary | `docs/mockups/showcase` |
| `owe-no-settlement-*` | OweNo secondary | `docs/mockups/showcase` |
| `todo-tasks-*` | NotNow hero; Android section | `docs/mockups/showcase` |
| `todo-lists-*` | NotNow secondary | `docs/mockups/showcase` |
| `todo-power-*` | NotNow secondary | `docs/mockups/showcase` |
| `todo-requests-*` | NotNow secondary | `docs/mockups/showcase` |
| `admin-categories-*` | Categories feature row | `docs/mockups/sprint-21-administracion/captures-real` |
| `admin-people-*` | Members feature row | `docs/mockups/sprint-21-administracion/captures-real` |
| `admin-modules-*` | Modules feature row | `docs/mockups/sprint-21-administracion/captures-real` |
| `panel-members-*` | App landing, the panel section | Captured from the local panel with Playwright (1440 × 900, temporary superadmin) |
| `panel-overview-*` | Self-host landing, the desktop panel hero | Captured from the local panel with Playwright (1440 × 900, temporary superadmin) |

The phone captures are resized to 540 × 1200 and the panel to 1200 × 750, all quantized to 256
colours and stripped of metadata with ImageMagick. The 28 files weigh about 1.0 MB and stay
legible at the size the landing paints them (250 px hero, 96 px secondary, 560 px panel).

```bash
for base in home owe-no-activity owe-no-groups owe-no-balances owe-no-settlement \
            todo-tasks todo-lists todo-power todo-requests; do
  for theme in light dark; do
    magick "docs/mockups/showcase/${base}-${theme}.png" \
      -resize 540x1200 -strip -colors 256 -define png:compression-level=9 \
      "apps/admin/public/showcase/${base}-${theme}.png"
  done
done

for base in admin-categories admin-people admin-modules; do
  for theme in light dark; do
    magick "docs/mockups/sprint-21-administracion/captures-real/${base}-${theme}.png" \
      -resize 540x1200 -strip -colors 256 -define png:compression-level=9 \
      "apps/admin/public/showcase/${base}-${theme}.png"
  done
done
```

The panel pair comes from the running panel:

```bash
magick panel-members-light.png -resize 1200x750 -strip -colors 256 \
  -define png:compression-level=9 apps/admin/public/showcase/panel-members-light.png
```

`ThemeImage` renders both images of every pair and the landing's theme class chooses one, exactly
like the brand wordmark; the capture is never tinted or darkened with a filter. The landing is dark
today, so the dark set is what visitors see.
