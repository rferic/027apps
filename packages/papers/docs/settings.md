# Papers settings

## `papers.default_visibility`

Visibility a new document starts with: `household` or `private`. Default:
`household`. The panel and the Android administration show it as a select with
translated Household / Private labels; an unknown stored value stays visible
and falls back to `household` until a valid choice is saved. Each document can
override it, and `private` requires the holder to be linked to a user.
