# Real captures in the landing

The landings (`/` and `/self-host`) use real screens from the app and the panel. No hand-built UI
mock is left in the hero, the modules, the desktop panels or the Android section. Fourteen screens, each in light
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
| `admin-categories-*` | Categories feature row | `docs/mockups/showcase` |
| `admin-people-*` | Members feature row | `docs/mockups/showcase` |
| `admin-modules-*` | Modules feature row | `docs/mockups/showcase` |
| `panel-members-*` | App landing, the panel section | Captured from the local panel with Playwright (1440 × 900, local superadmin) |
| `panel-overview-*` | Self-host landing, the desktop panel hero | Captured from the local panel with Playwright (1440 × 900, local superadmin) |

The phone captures are resized to 540 × 1200 and the panel to 1200 × 750, all quantized to 256
colours and stripped of metadata with ImageMagick. The 28 files weigh about 1.0 MB and stay
legible at the size the landing paints them (250 px hero, 96 px secondary, 560 px panel).

Every capture is in English, with impersonal demo data: Alex Carter, Mia Turner, Noah Bennett and
Ava Brooks. No real name, email or Spanish string appears in the set. They were taken from the
`0.24.1-debug` app and the local panel; see `docs/mockups/showcase/README.md`.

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
    magick "docs/mockups/showcase/${base}-${theme}.png" \
      -resize 540x1200 -strip -colors 256 -define png:compression-level=9 \
      "apps/admin/public/showcase/${base}-${theme}.png"
  done
done
```

The panel pairs come from the running panel at 1440 × 900: `panel-overview` (dashboard) and
`panel-members` (members list), each in light and dark. Playwright signs in with the local
superadmin, dismisses the cookie notice and sends every pair through:

```bash
for base in panel-overview panel-members; do
  for theme in light dark; do
    magick "${base}-${theme}.png" -resize 1200x750 -strip -colors 256 \
      -define png:compression-level=9 "apps/admin/public/showcase/${base}-${theme}.png"
  done
done
```

`ThemeImage` renders both images of every pair and the landing's theme class chooses one, exactly
like the brand wordmark; the capture is never tinted or darkened with a filter. The landing is dark
today, so the dark set is what visitors see.
