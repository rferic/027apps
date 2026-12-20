# Documents API

The module endpoints will live under `/api/v1/documents` (`moduleKey:
"documents"`) and require one of the two scopes this module declares.

## Scopes

- `documents:read`: read the visible documents, their holders, the closed
  category catalogue and the document detail without the full number.
- `documents:read_write`: create and edit holders and documents, manage their
  renewal state and archive them.

The API routes, validation and OpenAPI entries land in their sprint task. The
schema already enforces the closed `state` and `visibility` values, the
mandatory category reference and the date ordering checks.

## Renewal transitions

The package service (`@027apps/documents/service.js`) implements the renewal
machine behind `POST /documents/{id}/renewal` and `POST /documents/{id}/archive`:

- `start`: `pending` or `renewed` to `in_progress`, opening a cycle in
  `document_renewals` with `started_on` set to today in `localization.timezone`.
  Documents without `expires_on` stay `pending`.
- `cancel`: `in_progress` to `pending`, closing the open cycle without a new
  expiry (`expires_after = null`).
- `finish`: `in_progress` to `renewed` with a later `expires_on`; it closes the
  cycle with `expires_before` / `expires_after` and sets `renewed_at`. Equal or
  earlier dates are refused with `expiry_not_advanced`.
- Any other pair is refused with `invalid_renewal_transition`; an archived
  document is refused with `document_archived`.
- Archive and unarchive only set or clear `archived_at`; they never change
  `state`. Renewals never delete earlier cycles.

There are no automatic transitions: an expired document keeps its stored state
until an explicit action runs.

## Expiry projection and list

Expiry status is derived when reading, never stored as a column and never
written by a job (spec §6, §4.3.10):

- `projectExpiry(expires_on, today)` and `projectExpiryAt(expires_on, now, timezone)`
  return `days_left` (`expires_on - today` in `localization.timezone`), the
  derived `expiry_status` (`none`, `expired`, `due_7`, `due_30`, `due_60`, `ok`)
  and `band_days` (`7`, `30` or `60`; null for expired, ok and none). The
  threshold constant is `EXPIRY_BANDS_DAYS = [60, 30, 7]`.
- `expiryLabel`, `bandLabel` and `expiryText` resolve the label and band in the
  nine locales. They describe only the date (`Expires today`,
  `Expired {days} days ago`, `Up to date`, `No expiry date`, `Expiring soon`);
  none mentions events, alerts or reminders.
- `dueSoon(documents, today, windowDays = 60)` returns upcoming documents
  inside the window (`0 <= days_left <= windowDays`), soonest first, excluding
  expired, archived and no-expiry documents.
- `canOfferAlertsSwitch(document, eventLinkAvailable)` is true only with an
  expiry date, not archived, and the Core event port available.

The list projection (`@027apps/documents/list.js`) receives the visible
document rows and the request locale/today:

- `listDocuments(documents, options)` defaults to expiry ascending, with
  expired first and no-expiry last; `sort: "category"` orders by group
  `sort_order`, then category `sort_order`, then expiry.
- Filters: `category_key` (unknown keys are rejected with
  `category_not_found`), `group_key` (a group key or the list of its category
  keys), `state`, `expiry_status` (its bands included), `include_archived`
  (default false) and `q` over holder name, subject and the translated
  category label, case- and accent-insensitive.
- Each projected item carries the localized category and group labels, the
  expiry projection, its label and its visual band.

## Document numbers

The full number lives only in the separate `document_numbers` table, which has
RLS enabled and no policy for `authenticated`: only the service role reads it.
The service normalizes it on write (trimmed, whitespace collapsed, uppercase,
1–40 characters) and stores its last four characters in `documents.number_last4`.

- `listDocumentSummaries` and `getDocumentSummary` select only `documents`
  columns and `number_last4`; their query never touches `document_numbers`.
- `saveDocumentNumber` upserts or clears the single number row and recomputes
  `number_last4` on write, never on read.
- `revealDocumentNumber` is the only query that reads the full number. It
  checks visibility first (another user's `private` document is a uniform
  `not_found`) and is exposed only by `GET /api/v1/documents/{id}/number`,
  which requires `documents:read`, answers `Cache-Control: no-store`, never
  logs the value and is limited to 60 reveals per user per hour. The panel and
  PWA reveal actions spend the same hourly bucket and module gate.
