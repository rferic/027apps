# Documents

Family documents, their holders and when each one expires. The technical module
key is `documents` and its panel route is `/panel/documents`; the public name,
color and icon are provisional until the sprint branding task replaces them.

## Requirements

- The Core's identity helper (`public.core_current_user_id()`), installed by the
  platform.
- Nothing else: the module owns its schema (`module_documents`) and never reads
  another module's tables or declares a dependency on another module.

## Install and activate

Install it from the panel (`Modules → Install`) and activate it. Installing
runs the 1.0.0 DDL (holders, the closed 5 × 17 category catalogue, documents,
renewal state and visibility, the separate document number table and RLS) and
the 1.1.0 DDL (`document_renewals`, the append-only cycle history with its RLS),
and seeds its settings and nine locales; activation makes it visible to the
users it is granted to. Uninstalling reverses both migrations and drops the
schema.

## Capabilities

- Closed category catalogue: 5 groups and 17 categories seeded in the module
  schema, with `other.other` as the fallback that always exists.
- Holders with an optional linked user, documents with a mandatory category, an
  optional subject and issuer, dates, renewal state and `household`/`private`
  visibility.
- Renewal state machine (`pending` / `in_progress` / `renewed`): explicit
  `start`, `cancel` and `finish` transitions only, no automatic transition;
  archiving never changes the state. `document_renewals` keeps every cycle and
  a renewal that does not advance the expiry is refused with
  `expiry_not_advanced`.
- Document numbers in a separate table with no read policy for authenticated
  callers: listings and details expose only `number_last4`, and the full number
  is revealed only by `GET /api/v1/documents/{id}/number` (`Cache-Control:
  no-store`, 60 reveals per user per hour).
- Settings: `documents.default_visibility`.
- Locales: English, Spanish, Catalan, Italian, French, German, Portuguese,
  Galician and Basque labels for categories, states and expiry copy.

The API and event bridge land in their sprint tasks.
