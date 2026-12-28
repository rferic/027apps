# MCP tools — Routines

T02 declares the module without MCP tools: `mcp` and `mcp_tools` are added to
`manifest.json` in T04, together with the eight `routines_*` tools
(`routines_list`, `routines_today`, `routines_history`, `routines_create`,
`routines_update`, `routines_mark`, `routines_correct`, `routines_delete`) and
their `routines_*` tool sections in this document. The catalogue snapshot
does not change in T02.

Tool names use the `routines_` prefix; reads require `routines:read` and
writes require `routines:read_write`, and every tool applies the same
membership filter and validation as the REST API.
