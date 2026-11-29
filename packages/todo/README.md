# Tareas

Shared tasks as post-its. A group holds tasks; each user also has a personal group.

- A task is **pending** or **done**, with one holder or none.
- Free: any member edits it and can take it. Held: only its holder edits and
  completes it. There are no creator privileges.
- One-off (optional due date) or periodic (weekly, monthly, yearly) with a history
  per period. A one-off task may also say the day it is **planned** for, and both
  the plan and the deadline take an optional local time (`Plan: 3 dic, 18:00`,
  `Vence: 5 dic`); the group's list orders by plan and then deadline, and
  «Planificadas» filters the ones that have a day. The planned day and the
  deadline each send one push, once, to the holder or to the group while the task
  is free.
- A holder may release a task; another member may request it, and the holder
  accepts or denies from a push with buttons or from the app inbox.
- A group may enable **power**: tasks are worth 1–5 and whoever completes one earns
  them, in seasons that close into a results page.
- Titles carry their own emoji (`🏠 Casa`, `💡 Cambiar la bombilla`). The app and
  the categories panel offer the same grouped palette of everyday emojis —
  home, kitchen, family, papers, health, travel — and any other emoji can still
  be typed. The palette uses the app's and the panel's semantic tokens, so it
  follows their light and dark themes.

See `docs/api.md`, `docs/settings.md` and `docs/events.md`. The full specification
is `docs/superpowers/specs/2026-11-27-todo.md`.
