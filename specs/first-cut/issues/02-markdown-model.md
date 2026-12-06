# Markdown document model: parse, serialise, round-trip

Status: done
Depends on: none

## What

A pure module that turns a `.md` file into a tree of Nodes and back, with a byte-identical round-trip guarantee for anything the app has not edited.

## Why

Files are the source of truth ([ADR 0001](../../../docs/adr/0001-plain-files-as-source-of-truth.md)) and the format is Markdown with heading Nodes ([ADR 0003](../../../docs/adr/0003-markdown-with-heading-nodes.md)). If the parser is lossy, the whole premise fails.

## Contract

- Node = ATX heading (`#`..`######`) plus its body, up to the next heading of same or higher level.
- State is inline on the heading line: `TODO`, `DONE`, or none. Anything else is part of the title.
- Properties are `key:: value` lines immediately after the heading, before body text. Recognised: `id`, `deadline`, `repeat`, `closed`. Unknown keys are preserved verbatim.
- Body text is never reflowed, re-wrapped, or normalised.

## Acceptance

- Property test: for every file in `test/fixtures/corpus/`, `parse` then `serialise` equals the input byte for byte.
- Specifically covered: CRLF, missing trailing newline, trailing whitespace, tabs, fenced code containing heading-like lines, setext headings, HTML blocks, front matter, emoji and CJK.
- Fenced code blocks and front matter are never interpreted as Nodes.
- A `####### ` line (seven hashes) is body text, not a heading.
- `key:: value` inside a fenced block is body text.
- Duplicate `id` values across a workspace are reported by a separate validation function, not silently accepted.
- The module has no dependency on Electron, the DOM, or the filesystem.
