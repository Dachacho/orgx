# Markdown files with heading nodes and inline properties

A Workspace is a folder of `.md` files. A Node is a Markdown heading plus the body beneath it. Per-node metadata lives in `key:: value` lines directly under the heading — `id::`, `deadline::`, `repeat::`, `closed::` — while Task state stays inline on the heading line, because it is the one signal worth seeing at a glance. Bodies remain standard Markdown, so a file can be read, rendered and grepped by anything; only the property lines are orgx's own convention.

A Document's title is its filename. For ordinary titles, nothing inside the file repeats it and there is no title field to keep in sync: the name on disk is the name in the UI. When a title contains characters that are unsafe across filesystems (`?`, `:`, `/`, etc.), the file is given a clean sanitized filename on disk and a single line-1 `title:: <Title>` property preserves the exact display title inside the plain file (so copying the Workspace preserves it verbatim). A new document is created by typing a title, which becomes the filename when it is committed; later title edits rename the file once, on commit, never per keystroke. The Daily Document is the exception — its title is its date and is not editable.

```
## TODO Renew the domain
id:: 7f3c1e2a
deadline:: 2026-12-01
repeat:: yearly

Porkbun invoice came through. Card expires in March.
```

## Considered Options

- **Org syntax (`.org`).** Every concept already has syntax and Emacs can read all of it, but it caps the audience at Emacs users and makes this a port of the tool we are deliberately not copying.
- **Markdown with YAML front matter.** Front matter is document-level only; node metadata has nowhere to live.
- **Metadata in HTML comments.** Hidden from anyone reading the file, and fragile inside a heading block.
- **A custom format.** Readable by nothing, including the user's other tools.

## Consequences

- Markdown allows six heading levels. Deeper trees imported from elsewhere flatten into body lists rather than losing content.
- Nothing else parses the `key::` lines. That is the price of app-independent task state; the mitigation is that bodies are standard Markdown and the properties read as plain text.
- No Org importer ships today. If one is added, Org drawers and timestamps map onto these lines.
