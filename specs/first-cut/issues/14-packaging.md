# Packaging and distribution

Status: ready-for-agent
Depends on: 01

## What

A build that produces a runnable macOS app, unsigned for now, with a documented and reproducible Windows path.

## Why

A tool you cannot install is not a tool. This ticket is last on purpose: it can be finished in an afternoon once the app is worth installing.

## Acceptance

- `npm run build` produces an installer for the current platform.
- macOS build opens without a Gatekeeper scare when run locally; the README documents the two extra steps a real distribution needs (signing identity, notarisation).
- Windows build is documented and produced on demand, not required for this cut.
- App bundle contains no source maps in production.
- The app writes nothing to the workspace except Documents and nothing to the OS except its own config and history directories, both documented.
- Uninstall instructions state exactly which directories to delete, and that deleting them does not touch the user's notes.
- Version number is read from one place.
