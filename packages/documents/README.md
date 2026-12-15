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
seeds its settings and nine locales; activation makes it visible to the users
it is granted to. Uninstalling reverses the migration and drops the schema.

## Capabilities

- Closed category catalogue: 5 groups and 17 categories seeded in the module
  schema, with `other.other` as the fallback that always exists.
- Holders with an optional linked user, documents with a mandatory category, an
  optional subject and issuer, dates, renewal state and `household`/`private`
  visibility.
- Document numbers in a separate table with no read policy for authenticated
  callers.
- Settings: `documents.default_visibility`.
- Locales: English, Spanish, Catalan, Italian, French, German, Portuguese,
  Galician and Basque labels for categories, states and expiry copy.

The API, renewal history and event bridge land in their sprint tasks.
