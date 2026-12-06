# Issue tracker: tracked Markdown specs

Specs and tickets live under `specs/`, tracked in git. Research notes live under `research/` but are **not** tracked: they record what was true on the day they were written, and the claim they support is stated inline in the ticket that cites them.

They are tracked for one concrete reason: **a git worktree only contains what git tracks.** The parallel workflow (`/implement-spec`, one implementer per worktree) hands each worker a ticket path, and a worker that cannot read its own ticket is dead on arrival. An ignored tracker works for one session in the main checkout and fails the moment there are two.

`.scratch/` is still gitignored. It now holds only disposable working artifacts: review reports, prototypes, handoffs, notes, one-off scripts. If something would be needed by a fresh clone or another worktree, it does not belong there.

## Layout

- One feature per directory: `specs/<feature-slug>/`
- The spec is `specs/<feature-slug>/spec.md`
- Implementation issues are one file per ticket at `specs/<feature-slug>/issues/<NN>-<slug>.md`, numbered from `01`, never a single combined tickets file
- Research notes live at `research/<NN>-<slug>.md` and are gitignored. Link them from a ticket for the reader's benefit, but never make the ticket's reasoning depend on the link: a worktree will not have the file, and a stale copy is misleading anyway
- Triage state is recorded as a `Status:` line near the top of each issue file (see `triage-labels.md` for the role strings)
- Blocking is a `Depends on: NN, NN` line near the top; `Depends on: none` for a ticket that can start immediately
- Comments and conversation history append to the bottom of the file under a `## Comments` heading

Anything durable — a decision that outlives the work — still belongs in `docs/adr/`, not in a ticket. A ticket is a plan, not a record.

## Worktrees and parallel runs

- A new worktree already contains every tracked spec and ticket, but no research notes. Verify with `ls specs/<feature>/issues`; if the directory is empty, the worktree was branched from before the tracker was tracked.
- Never copy the tracker into a worktree and never re-add an ignored `.scratch/` beside it. Two copies drift, and the worktree's copy disappears on cleanup.
- Treat ticket files as **read-only inputs** during a run. The orchestrator owns the frontier and assigns each ticket; workers do not self-select.
- A worker records completion the only way a worktree can: `Status: done` plus its evidence under `## Comments`, committed on its own branch. The merge into the integration branch carries it, and the orchestrator computes the frontier from what has merged, not from what a ticket file claims.
- Claims exist for hand-driven parallel sessions, where two humans (or two loose agent sessions) share the main checkout. They are not visible across worktrees, so put them in `.scratch/<feature>/run.md` in the main checkout, one line per ticket: `NN — claimed by <name> at <time>`. Never put a claim in the tracked ticket; it is the one write that would collide across branches.

## When a skill says "publish to the issue tracker"

Create a new file under `specs/<feature-slug>/` (creating the directory if needed) and `git add` it in the same commit as the code change that resolves it.

## When a skill says "fetch the relevant ticket"

Read the file at the referenced path. The user will normally pass the path or the issue number directly.

## Wayfinding operations

Used by `/wayfinder`. The **map** is a file with one **child** file per ticket.

- **Map**: `specs/<effort>/map.md` (the Notes / Decisions-so-far / Fog body).
- **Child ticket**: `specs/<effort>/issues/NN-<slug>.md`, numbered from `01`, with the question in the body. A `Type:` line records the ticket type (`research`/`prototype`/`grilling`/`task`); a `Status:` line records `claimed`/`resolved`.
- **Blocking**: a `Blocked by: NN, NN` line near the top. A ticket is unblocked when every file it lists is `resolved`.
- **Frontier**: scan `specs/<effort>/issues/` for files that are open, unblocked, and unclaimed; first by number wins.
- **Claim**: set `Status: claimed` and save before any work.
- **Resolve**: append the answer under an `## Answer` heading, set `Status: resolved`, then append a context pointer (gist + link) to the map's Decisions-so-far in `map.md`.

Wayfinding is a single-session, human-in-the-loop flow, so its file-level claims are safe. Do not run two wayfinder sessions against one map.
