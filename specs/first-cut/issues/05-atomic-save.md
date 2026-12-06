# Atomic save pipeline and save indicator

Status: ready-for-agent
Depends on: 02

## What

Writes that are atomic and durable, a debounce with a maximum interval, and an indicator that only says "Saved" when the bytes are on disk.

## Why

The abandonment research says silent divergence between screen and disk is the most damaging failure a notes app can have ([03 §B](../../../research/03-first-run-and-abandonment.md)). The mechanism is specified in [07](../../../research/07-save-and-trust.md).

## Acceptance

- Every write is: same-directory temp file → `fsync(temp)` → `rename` → `fsync(dir)`. No path writes in place.
- The save indicator shows `Saved` only after fsync, rename, directory fsync, read-back hash match, and a successful parse.
- Any failure produces a persistent `Not saved — <reason>` state that does not clear until a later write succeeds.
- Writes are debounced at 500 ms with a maximum interval of 2 s; a continuous typist is written at least every 2 s.
- Flush on blur, window close, `before-quit`, and before suspend.
- Killing the process with `kill -9` at any moment loses at most ~2 s of typing and never produces a partial file.
- There is no save button and no spinner.
- Unit tests cover the indicator truth table and fault injection at each of the four steps.
