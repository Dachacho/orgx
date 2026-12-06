# New document and title editing

Status: ready-for-agent
Depends on: 02, 03

## What

`Ctrl/Cmd+Shift+N` creates a document whose title line is focused and empty. The title becomes the filename on commit; nothing is written inside the file.

## Why

Every naming dialog is a decision before the first character. Every duplicate title field is a chance for the screen and the disk to disagree ([ADR 0003](../../../docs/adr/0003-markdown-with-heading-nodes.md)).

## Acceptance

- `Ctrl/Cmd+Shift+N` from anywhere in the outline creates a document with the title line focused, empty, caret live.
- Typing a title and committing it (blur or Enter) creates `<title>.md` and puts the caret in the body.
- Leaving the title empty and moving away produces `Untitled.md`, then `Untitled 2.md` on collision.
- Renaming an existing document's title renames the file exactly once, on commit — never per keystroke.
- Renaming onto an existing filename is refused with a visible message; the old name is kept and no content is lost.
- Filename-unsafe characters are replaced, and the replacement is visible in the title line before commit.
- The Daily Document's title is not editable, and attempting it explains why in one line.
- The title is not stored in the file: opening it in another editor shows no title text.
- The rename is a single filesystem rename, not write-and-delete, so Git and Syncthing record a move.
