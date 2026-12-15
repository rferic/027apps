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
