# orgx

## Commands

- `npm run dev` — Electron window with renderer hot reload.
- `npm run typecheck` — the three tsconfigs: node, web, e2e.
- `npm test` — unit tests (vitest), pinned to a UTC+14 timezone.
- `npm run test:e2e` — builds, then drives the real app headless (Playwright + Electron).
- `npm run check:startup` — asserts the launch budget; needs a build, opens real windows.
- `npm run verify` — typecheck, unit, build + e2e. No windows.
- `npm run verify:full` — the above plus `check:startup`; four windows flash by.

## Delegation

- **Lead (Gemini 4 Neon)** owns specs, design decisions, frontier selection, and final review.
- **Worker (`opencode-go/deepseek-v4.1-flash`)** takes implementation, codebase exploration, and mechanical cleanups. Use `isolation: "worktree"` for code tickets; `variant: "low"` for exploration/docs, `"high"` for implementation/review, `"max"` for tricky debugging.
- **Worker exit contract:** read the GitHub issue, its parent spec, `GLOSSARY.md`, and relevant `docs/adr/`; build with TDD; run `npm run verify` until green; commit on the worktree branch referencing `Closes #<N>`; return a concise summary.

## Agent skills

### Design

Read `docs/design.md` before any UI, CSS, or interaction work; it owns the tokens, typography, components, and motion rules.

### Issue tracker

Specs and tickets live as GitHub Issues on this repo (managed via `gh`, with native sub-issues and `blocked_by` dependencies). Research notes under `research/` and scratch work under `.scratch/` are local-only and gitignored. See `docs/agents/issue-tracker.md`.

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
