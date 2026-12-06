# orgx

## Commands

- `npm run dev` — Electron window with renderer hot reload.
- `npm run typecheck` — the three tsconfigs: node, web, e2e.
- `npm test` — unit tests (vitest).
- `npm run test:e2e` — builds, then drives the real app (Playwright + Electron).
- `npm run check:startup` — asserts the launch budget with no debugger attached.
- `npm run verify` — all of the above.

## Agent skills

### Issue tracker

Issues and specs live as markdown files under `.scratch/<feature>/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-role vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` at the repo root and ADRs in `docs/adr/`. See `docs/agents/domain.md`.

## Skill map

Auto-invoked skills advertise themselves each step. The rest are manual: load one with `@<id>` or by name.

- **Understand:** `how` (runtime behavior), `why` (decision history), `blast-radius` (what a change can break)
- **Shape work:** `ask-matt` (router), `grill-with-docs` (interview + glossary/ADRs), `to-spec`, `to-tickets`, `implement`, `implement-spec`, `wayfinder`, `triage`, `improve-codebase-architecture`
- **Design:** `architect` (types/seams), `arena` (N candidates)
- **Verify:** `interrogate` (adversarial review), `benchmark-checklist`, `create-verification-skill`, `maintain-verification-skill`
- **Parallel:** `swarm` (N workers)
- **TypeScript:** `typescript-best-practices` (type discipline), `setup-ts-deep-modules` (dependency-cruiser boundaries)
- **Write:** `unslop` (strip AI tells), `technical-writing` (docs/RFC/PR prose)
- **Process:** `handoff`, `show-me-your-work`, `correct`, `retro`, `wait-what`, `teach`, `to-questionnaire`
- **Setup:** `setup-matt-pocock-skills`
