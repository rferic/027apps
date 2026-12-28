---
name: new-module
description: Use when the user asks to create, plan, or define a new 027apps module, or asks how new modules are created. Triggers on "nuevo módulo", "crear módulo", "new module", "module manifest", "module spec", or when a capability should become a module package instead of Core code.
---

# New module

## Overview

Guide the creation of a 027apps module from idea to an implemented module living in the living spec,
with a manifest and a mockup when there is UI. A module is a feature package under `packages/<key>/`
with a `manifest.json`; it follows `docs/flows/feature.md`. This skill asks, analyzes, enriches,
applies defaults, and writes the spec delta and plan in the task file. Do not duplicate the manifest
contract; link to `docs/ai/module-system.md`.

## Read first

1. `docs/ai/module-system.md` — canonical contract: manifest, requirements, lifecycle,
   security, tests, API/MCP.
2. `docs/flows/new-module.md` — methodology (§1.1 assumptions, defaults and questions that change
   the design). Use that model; do not improvise a long questionnaire.
3. `docs/specs/README.md` and the relevant area specs (`docs/specs/modules.md`, `ui.md`,
   `parity.md`) — living requirements (`REQ-...`) and traceability.
4. `docs/ai/manifest.schema.json` — machine-readable contract.
5. `docs/ai/landing.md` — catalog and state of the public landing, and when to update it.
6. `docs/flows/feature.md` and `docs/flows/agents.md` — base feature flow and roles/gates.
7. `.opencode/skills/new-module/templates/` — `manifest.json`, `module-spec.md`, `state.md`, and
   `docs/tasks/_template.md`.

Do not proceed without reading the canonical docs. If a document is missing, stop and report.

## When to use

- The user asks to create, plan, or define a new module.
- The user asks how modules are created.
- A requested capability belongs in a module rather than the Core.

## When not to use

- Changes inside an existing module: use `feature.md` or `bugfix.md`.
- Changes to the Core: use the Core flow.
- A screen, resource, or table that belongs to the Core: decide with the Core spec first.

## Workflow

Run the phases in `docs/flows/new-module.md` in order. There is no questionnaire; apply assumptions and
defaults and ask the owner only what changes the design (one question at a time, with a
recommendation). The only owner gates are **product intent/ambiguity** and **irreversible actions**;
spec/plan approval and merging to `staging` are automatic when checks and pre-delivery verification
pass.

1. **Intake** — capture idea, need, features, and general concept in the task file
   `docs/tasks/changes/<slug>.md`. Fill the **Supuestos y decisiones** section with whatever you can
   infer; ask only what truly changes the product/design, with a recommended default.
2. **Examples** — propose similar apps/patterns and what fits or not; do not block on the owner.
3. **Identity and manifest** — apply defaults (`key` kebab-case, `name` English, `branding` icon and
   DS colour slot, `version: 1.0.0`, `is_public: false`, nine locales). Ask only for a real product
   choice (name/icon/brand) or ambiguity.
4. **Analysis and enrichment** — propose an enriched idea with features; check fit with project
   entities and the Core; detect undefined, contradictory, or problematic points and propose
   alternatives with a default.
5. **Write the four MCP decisions explicitly** (owner answer or accepted default): exposes MCP or
   not; tools with `kind` and scopes (one operation per tool); `audience` (`user`/`admin`) and
   `exposure` (`default`/`optional`); `mcp.description` and `mcp.questions` in English. Missing or
   unrecorded decisions are not allowed to start.
6. **Spec delta + mockup** — write the requirement delta (`REQ-<area>-NNN`, Given/When/Then) in the
   task file and merge it into `docs/specs/<area>.md` with its test in
   `docs/specs/traceability.json`. When there is UI, create an HTML+JS mockup in
   `docs/mockups/<key>/index.html` following `docs/specs/ui.md` (action dock, shared `Select`,
   datepicker, capitalisation). Ask only if there is a new product/visual direction.
7. **Plan** — exact files, commands, tests and acceptance criteria go in the task file
   (`docs/tasks/changes/<slug>.md`). No owner approval gate.
8. **Implementation** — follow `feature.md`: TDD, review, security audit, converge and pre-delivery
   verification. Then auto-squash merge to `staging` when checks and verification are green;
   promotion to `main` stays a merge-commit PR with the owner's explicit order.
9. **Public landing** — implement the module's entry in `docs/ai/landing.md` and on both public pages
   (`/` and `/self-host`): state, description, three features, and a real screenshot with demo data
   once it is `available`. Translate the new keys in the nine languages and run `pnpm i18n:scan` +
   `pnpm i18n:check`. This ships in the same PR; the module is not `finalizada` without it.

## Gates and stop conditions

- Ask the owner only for (a) product intent or ambiguity that changes the design (propose a default
  recommendation first) and (b) irreversible actions (production promotion, production migrations,
  secrets, deletions, history rewrite, tags/releases).
- Do not block on spec/plan approval or merge to `staging` for work that passes checks and
  pre-delivery verification.
- If a Core piece is missing (registry, RLS suite, design system, i18n pipeline, installer,
  `/api/v1`, admin shell), do not invent stubs. Report it and mark the capability as blocked.
- Never mark a module `finalizada` while a declared capability lacks real verification. Use `test`
  with the list of blockers.
- Do not put secrets in the skill, spec, manifest, or mockup.

## Templates

Copy from `.opencode/skills/new-module/templates/`:

- `state.md` — resumable state: brief, assumptions/decisions, analysis, requirements, dependencies,
  artifacts, gates, open questions, log.
- `module-spec.md` — spec delta skeleton with Given/When/Then; fill it and replace placeholders.
- `manifest.json` — manifest shape; replace placeholders and delete unused capabilities.
- `docs/tasks/_template.md` — canonical task ledger file for the change.

## Common mistakes

- Starting code without a spec delta, recorded assumptions and MCP decisions.
- Asking the owner a long questionnaire instead of proposing defaults and asking only what changes
  the design.
- Inventing registry, installer, or RLS suite.
- Putting `group_id` only on some tables.
- Referencing `profiles` instead of `participants`.
- Seeding scopes in the database.
- Using free hex colors in `branding.color`.
- Omitting `down` or migration digests.
- Declaring capabilities without their documentation.
- Exposing MCP `write` tools by default.
- Marking `finalizada` with Core blockers.
- Skipping traceability (`docs/specs/traceability.json`) or the converge step.
- Implementing a module and leaving the public landing (or `docs/ai/landing.md`) stale.

## References

- `docs/ai/module-system.md`
- `docs/ai/landing.md`
- `docs/flows/new-module.md`
- `docs/specs/README.md`
- `docs/ai/manifest.schema.json`
- `docs/flows/feature.md`
- `docs/flows/agents.md`
- `docs/conventions/security-checklist.md`
- ADRs 0004, 0007, 0008, 0009
