# MCP tools — Dates

Dates declares four tools in `manifest.json` (`mcp_tools`): one `read`
(`dates_list_upcoming`) and three `write` (`dates_create`, `dates_update`,
`dates_delete`). Every tool is `audience: user`; `dates_delete` is
`exposure: optional` so it does not sit in the curated context by default. The
registry lives in `apps/admin/src/lib/mcp/dates.ts`, serves the module at
`/mcp/dates` and calls the same use cases as the REST surface
(`apps/admin/src/lib/dates-cases.ts`, `/api/v1/dates`): the same zod edge, the
same temporal validation, the same audit fields (`last_edited_by` and
`last_edited_at`), the same idempotency and the same source-date protection.
Responses return the event fields without `notes` or `participants`; the
event's timezone is the instance `localization.timezone` frozen at creation,
not a tool argument.

All writes accept an optional `idempotency_key` argument in place of the REST
`Idempotency-Key` header: repeating a key with the same payload replays the
stored answer, and reusing it with another payload is `conflict`.

The three time shapes are validated with the shared temporal domain, on create
and on update (including a change from one shape to another):

- all-day: `allDay: true` + `startsOn` (optional `endsOn >= startsOn`); no
  `startsAt` and no `endsAt`;
- timed instant: `allDay: false` + `startsAt`, without `endsAt`;
- timed range: `allDay: false` + `startsAt` + `endsAt > startsAt`.

`startsAt` with `allDay: true`, `endsAt <= startsAt`, `endsOn` without
`allDay` and `endsOn < startsOn` are `validation_failed`. A `birthday` or
`anniversary` is always `yearly` and therefore all-day; every other category is
`none`. Event responses expose the static `category` style projection
(`{ key, group_key, color, icon, group_color, group_icon }`) next to `kind`.

### `dates_list_upcoming`

List the caller's upcoming family events (all future events up to 50, or only
those starting within the next N days when `days` is given), ordered by
`starts_at` (the derived 09:00 `tz` anchor for an all-day event).

- Kind: `read` · Scope: `dates:read` · Exposure: `default`
- Arguments: `days?` (integer 1..365; omitted means every future event, at most 50).
- Returns: `{ events: Event[] }` for the caller's audience (creator or
  participant with a `user_id`); archived and dismissed events are omitted.
  Each event carries `id`, `title`, `kind`, `category`, `recurrence`, `allDay`,
  `startsOn`, `endsOn`, `startsAt`, `endsAt`, `tz`, `reminders`, `source`,
  `created_by`, `last_edited_by`, `last_edited_at`, `created_at` and
  `updated_at`; `notes` and `participants` are never returned.
- Errors: `validation_failed`, `insufficient_scope`.

### `dates_create`

Create an event owned by the caller with one of the three time shapes.

- Kind: `write` · Scope: `dates:read_write` · Exposure: `default`
- Arguments: `title`, `kind` (one of the 18 selectable catalogue categories:
  `birthday`, `anniversary`, `child`, `wedding`, `school`, `extracurricular`,
  `medical`, `vaccine`, `party`, `trip`, `sport`, `paperwork`, `bill`, `car`,
  `home`, `reminder`, `work`, `other`), `allDay?`,
  `startsOn?`, `endsOn?`, `startsAt?`, `endsAt?`, `reminders?`
  (`[{ value: 1..365, unit: "hours"|"days" }]`, at most `dates.max_reminders`),
  `notes?`, `participants?`, `idempotency_key?`. A `source` cannot be created
  here.
- Returns: `{ event: Event }` without `notes` or `participants`.
- Errors: `validation_failed` (malformed body, invalid calendar date or UTC
  instant, or an incoherent time shape such as `startsAt` with `allDay: true`
  or `endsAt <= startsAt`), `insufficient_scope`, `conflict` (an
  `idempotency_key` reused with another payload).

### `dates_update`

Change an event's title, notes, category (`kind`), time shape or date, reminders
or participants; any member of the audience may edit. A date field or a category
change on a `source` event is rejected with `source_managed`: the origin module
is the only writer of its projection's date, while the title and reminders stay
editable locally. The update records `last_edited_by` and `last_edited_at`.

- Kind: `write` · Scope: `dates:read_write` · Exposure: `default`
- Arguments: `event_id`, `title?`, `kind?`, `allDay?`, `startsOn?`, `endsOn?`,
  `startsAt?`, `endsAt?`, `notes?`, `reminders?`, `participants?`,
  `idempotency_key?`. At least one change field is required. A change of time
  shape sends the complete new shape coherently; the same temporal validation
  as the API applies.
- Returns: `{ event: Event }` without `notes` or `participants`.
- Errors: `validation_failed`, `not_found` (unknown id or outside the caller's
  audience), `insufficient_scope` (for example a non-creator managing
  participants), `source_managed` (any of `allDay`, `startsOn`, `endsOn`,
  `startsAt`, `endsAt` or `kind` on a `source` event), `conflict` (an
  `idempotency_key` reused with another payload).

### `dates_delete`

Delete an event for every member of its audience: a local event is archived and
a `source` projection is dismissed (never revived by the origin's `create` or
`update`); both cancel its scheduled reminders.

- Kind: `write` · Scope: `dates:read_write` · Exposure: `optional`
- Arguments: `event_id`, `idempotency_key?`.
- Returns: `{ deleted: true }`.
- Errors: `validation_failed`, `not_found`, `insufficient_scope`, `conflict`
  (an `idempotency_key` reused with another payload).
