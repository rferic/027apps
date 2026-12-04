# Tareas

Shared tasks as post-its. A **list** holds tasks (the API calls it a group); every user starts
with no lists and creates the ones they need — there is no automatic personal folder.

- A task is **pending** or **done**, with one holder or none.
- Free: any member edits it and can take it. Held: only its holder edits and
  completes it. There are no creator privileges.
- One-off (optional due date) or periodic (daily, weekly, monthly, yearly) with a
  history per period. A periodic task may say its **end date**
  (`repeat_until`): the period that is open always finishes, and the task stops
  repeating when the next period would start after that day, staying as a done
  one-off. A one-off task may also say the day it is **planned** for, and both
  the plan and the deadline take an optional local time (`Plan: 3 dic, 18:00`,
  `Vence: 5 dic`); the group's list orders by plan and then deadline, and
  «Planificadas» filters the ones that have a day. The planned day and the
  deadline each send one push, once, to the holder or to the group while the task
  is free.
- A holder may release a task; another member may request it, and the holder
  accepts or denies from a push with buttons or from the app inbox.
- Every member orders their own list of groups (the position lives on the
  membership): «Ordenar» on the module's front door, saved per person.
- A group may enable **power**: tasks are worth 1–5 and whoever completes one earns
  them, in seasons that close into a results page.
- Titles carry their own emoji (`🏠 Casa`, `💡 Cambiar la bombilla`). The app
  offers a grouped palette of everyday emojis — home, kitchen, family, papers,
  health, travel — and any other emoji can still be typed. The palette uses the
  app's semantic tokens, so it follows its light and dark themes.

See `docs/api.md`, `docs/settings.md` and `docs/events.md`. The full specification
is `docs/superpowers/specs/2026-11-27-todo.md`.
