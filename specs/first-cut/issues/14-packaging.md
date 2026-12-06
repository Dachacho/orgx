# Packaging and distribution

Status: ready-for-agent
Depends on: 01

## What

A build that produces a runnable macOS app, unsigned for now. macOS is the only target in this cut.

## Why

A tool you cannot install is not a tool. This ticket is last on purpose: it can be finished in an afternoon once the app is worth installing.

## Acceptance

- `npm run build` produces a macOS installer.
- macOS build opens without a Gatekeeper scare when run locally; the README documents the two extra steps a real distribution needs (signing identity, notarisation).
- No Windows or Linux target is configured. Adding one later is a new ticket; it is not a flag flipped in this one.
- Nothing in the build or the docs promises a platform the app is not tested on.
- App bundle contains no source maps in production.
- The app writes nothing to the workspace except Documents and nothing to the OS except its own config and history directories, both documented.
- Uninstall instructions state exactly which directories to delete, and that deleting them does not touch the user's notes.
- Version number is read from one place.

## Comments

**Scope change, 2026-12-07.** Windows dropped. The owner does not intend to release there "any time soon or probably ever", and nothing in the repo targets it — no `electron-builder` config, no CI matrix, no Windows-specific code. The old acceptance bullet was a promise with no work behind it, and it would have cost an agent a documented build it could not verify on this machine. ADR 0002 still records Windows as a reason for the Electron choice; that is history, so it stays untouched.
