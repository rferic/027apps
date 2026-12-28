# Real captures in the landing

The landings (`/` and `/self-host`) use real screens from the Android app and the panel. No
hand-built UI mock is left in the hero, the modules, the desktop panels or the Android section.
Twenty-seven screens, each in light and dark (54 PNG):

| Landing capture | Where it appears | Source |
|---|---|---|
| `home-*` | Hero, first phone | `docs/mockups/showcase` (real Android app) |
| `owe-no-activity-*` | Hero, second phone; OweNo hero | `docs/mockups/showcase` (real Android app) |
| `owe-no-groups-*` | OweNo secondary | `docs/mockups/showcase` (real Android app) |
| `owe-no-balances-*` | OweNo secondary | `docs/mockups/showcase` (real Android app) |
| `owe-no-settlement-*` | OweNo secondary | `docs/mockups/showcase` (real Android app) |
| `todo-tasks-*` | NotNow hero; Android section | `docs/mockups/showcase` (real Android app) |
| `todo-lists-*` | NotNow secondary | `docs/mockups/showcase` (real Android app) |
| `todo-power-*` | NotNow secondary | `docs/mockups/showcase` (real Android app) |
| `todo-requests-*` | NotNow secondary | `docs/mockups/showcase` (real Android app) |
| `finances-budgets-*` | Hero, Finances tab; Finances hero | `docs/mockups/showcase` (real Android app) |
| `finances-report-*` | Finances secondary (Report) | `docs/mockups/showcase` (real Android app) |
| `finances-movements-*` | Finances secondary (Movements) | `docs/mockups/showcase` (real Android app) |
| `finances-bank-accounts-*` | Finances secondary (Bank accounts) | `docs/mockups/showcase` (real Android app) |
| `dates-upcoming-*` | Hero, Dates tab; Dates hero | `docs/mockups/showcase` (real Android app) |
| `dates-calendar-*` | Dates secondary (Calendar) | `docs/mockups/showcase` (real Android app) |
| `dates-january-*` | Dates secondary (Linked events) | `docs/mockups/showcase` (real Android app) |
| `dates-detail-*` | Dates secondary (Event details) | `docs/mockups/showcase` (real Android app) |
| `papers-list-*` | Hero, Papers tab; Papers hero | `docs/mockups/showcase` (real Android app) |
| `papers-categories-*` | Papers secondary (By category) | `docs/mockups/showcase` (real Android app) |
| `papers-detail-*` | Papers secondary (Renewal history) | `docs/mockups/showcase` (real Android app) |
| `papers-expiry-*` | Papers secondary (Expiry and alerts) | `docs/mockups/showcase` (real Android app) |
| `papers-qr-*` | Papers secondary (Encrypted QR) | `docs/mockups/showcase` (real Android app) |
| `admin-categories-*` | Kept in the folder; no longer shown (Categories folded into Members) | `docs/mockups/showcase` (real Android app) |
| `admin-people-*` | Hero, Members tab; Members feature row | `docs/mockups/showcase` (real Android app) |
| `admin-modules-*` | Kept in the folder; no longer shown (Modules folded into Members) | `docs/mockups/showcase` (real Android app) |
| `panel-members-*` | App landing, the panel section | Captured from the local panel with Playwright (1440 × 900, local superadmin) |
| `panel-overview-*` | Self-host landing, the desktop panel hero | Captured from the local panel with Playwright (1440 × 900, local superadmin) |

The phone captures are resized to 540 × 1200 and the panel to 1200 × 750, all quantized to 256
colours and stripped of metadata with ImageMagick. The 54 files weigh about 3.0 MB and stay
legible at the size the landing paints them (250 px hero, 96 px secondary, 560 px panel).

Every capture is in English, with impersonal demo data: Alex Carter, Mia Turner, Noah Bennett and
Ava Brooks. No real name, email or Spanish string appears in the set. Every phone capture comes
from the `0.27.38-debug` app on the Pixel 7 emulator (AVD `admin21`, 1080 × 2400, profile in
`en`, app theme and system night mode matched per pass), running against the local stack. The
panel pairs come from the running local panel at 1440 × 900. See
`docs/mockups/showcase/README.md` for the full method.

```bash
for base in home owe-no-activity owe-no-groups owe-no-balances owe-no-settlement \
            todo-tasks todo-lists todo-power todo-requests \
            finances-budgets finances-report finances-movements finances-bank-accounts \
            dates-upcoming dates-calendar dates-january dates-detail \
            papers-list papers-categories papers-detail papers-expiry papers-qr; do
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

The Finanzas pairs come from the Android app against the local stack, signed in as the local
superadmin (`Alex Carter`) with English demo data: the `Carter household` group, the Chase bank
accounts `Everyday card` and `Joint account` (····4821), six monthly budgets and 134 movements
across January–December 2026. December hits the monthly budgets with warnings (Home 94 %,
Utilities 85 %, Food 90 %, Vehicle 90 %, Family and education 80 %) and Leisure on track at
60 %. The screens show the Budgets tab, the Report (personal spending €24,669.95, income
€43,200.00, savings and investment €4,800.00 and the 12-month stacked trend), Movements (bulk
action, filters and category icons) and Bank accounts. They replace the earlier PWA `/app`
overview and import-review pairs, which were the only mobile captures whose frame and status bar
differed from OweNo and NotNow; the import review stays in the app and was not re-captured here.
The source frames are the emulator's 1080 × 2400 screenshots; the public copies follow the
540 × 1200, 256-colour command above. No owner or family data appears.

The Dates and Papers pairs come from the same Android app and the same local demo dataset. Dates
shows the Upcoming list, the December 2026 calendar, the January 2027 calendar with January 3
selected (the winter trip and the linked event from Papers) and the event detail with
participants, reminder and notes. Papers shows the list with its Expiring soon block, the By
category browser, the Annual policy detail scrolled to its renewal history (Cycle 2027 renewed to
July 1, 2028 after an in-app renewal), the passport detail with alerts on and its encrypted local
file, and the QR viewer on that attachment (`passport-qr-code.png`, stored encrypted on the
emulator and detected as a web link to `example.test`). The emulator had a screen-lock PIN set so
the encrypted attachments could be added and read. No owner or family data appears.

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

Routines has no captures yet: its landing card is `in-development` with no images (never mockups)
until T08 closes and the real emulator and panel captures are taken.
