-- Optional MCP tools the instance switched on, by the name the manifest declares.
-- `default` tools are always part of the curated catalogue and never appear here;
-- the instance ceiling (`mcp_exposed`) still decides how far the module can go.
-- Additive: existing rows read `[]`, which keeps only the defaults visible.
alter table public.module_registry
  add column mcp_tools_optional_enabled jsonb not null default '[]'::jsonb;

comment on column public.module_registry.mcp_tools_optional_enabled is
  'Manifest names of the optional MCP tools this instance enabled; [] means defaults only.';
