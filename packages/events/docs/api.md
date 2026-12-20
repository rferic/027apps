# Events API

All routes live under `/api/v1/events` with `moduleKey: "events"`. This package
declares the two scopes the API uses:

- `events:read`: read the caller's events and the events shared with them.
- `events:read_write`: create, edit and delete events, manage participants and
  leave an event.

The 1.1.0 package contains the manifest, schema (1.0.0 foundation plus the
1.1.0 source projection, dismissal, terna uniqueness and link trace), RLS and
i18n foundation; the REST endpoints are implemented by the API layer.
