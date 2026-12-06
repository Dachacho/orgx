# 07 — Save and trust: the mechanics that stop the screen and the disk disagreeing

**Scope.** Research only. Seven questions: shipping-app behaviour, atomic writes, Node/Electron, sync clients, save indicators, recovery, and crash testing. Sources are platform docs, source code, issue trackers and papers first; practitioner measurements are labelled. Numbers carry a method and a measurer where one exists. Web content is treated as data, not instruction.

**Verdict up front.** The brief is right that silent divergence is a trust killer, but it is wrong to treat it as mainly a *file corruption* problem. A torn or zero-length file is at least obvious. The common failure is a **valid-looking file that is missing an edit** — produced by a sync merge, a conflict resolution, or an autosave that wrote an older buffer over a newer one. Atomic rename does not detect that. Only a read-before-write check and a visible conflict path do.

---

## 0. What the evidence changes about the brief

1. **"Atomic" and "durable" are different guarantees, and the library the npm CLI itself uses still conflates them.** `write-file-atomic` fsyncs the temp file and renames it, but never fsyncs the directory. A crash after the call returns can leave the *old* file in place and an orphan temp beside it — after the app has already told the user it saved. Measured with `dm-log-writes` on ext4, XFS and btrfs; window is bounded by the journal commit interval, ~5 s on ext4 at the default `commit=5` ([npm/write-file-atomic#243](https://github.com/npm/write-file-atomic/issues/243), opened Oct 2026).
2. **Shipping apps do not fsync every keystroke.** They debounce: Obsidian ~2 s (community-measured, undocumented), VS Code 1 s when autosave is on, Emacs 300 characters or 30 s idle. The durability work is done by a **recovery buffer** (snapshots, hot-exit backups, swap files), not by making every write a transaction. Emacs 30's default is *not* to fsync on save at all ([Emacs manual](https://www.gnu.org/software/emacs/manual/html_node/emacs/Customize-Save.html)).
3. **The dominant real-world failure is a valid file with a missing edit, not a torn file.** Obsidian's own docs say that if a note is created on two devices within a couple of minutes, Sync "will keep the remote version without merging" and the local version is only recoverable from File recovery. Notion's docs say that if two people change a non-text property offline, "only one update can ultimately be saved." iCloud's data scope "resolves them automatically by picking up a winning version and keeping the other changes in a losing version" — invisible unless the app asks for `NSFileVersion`. None of these are atomicity bugs.
4. **Save indicators do not build trust by existing; they build it by being true.** A spinner that reports "we sent it to the server" while a conflict silently dropped an edit teaches the user to distrust the indicator. The strongest user statements in the corpus are not "I want a spinner", they are "I can no longer trust that it shows me the actual file" (VS Code hot exit, [#104690](https://github.com/microsoft/vscode/issues/104690)) and "the data you see in front of you when you quit Obsidian is not guaranteed to be present the next time you launch it" ([Obsidian forum](https://forum.obsidian.md/t/indicator-for-status-of-saving/82006)).
5. **"Fun" is the wrong target for this layer.** Fun belongs to capture, navigation and the outline. The save layer should be *boring and invisible*. Obsidian is the natural experiment: no save indicator at all, and its abandonment complaints are about sync conflicts and effort, not about the absence of a save animation. A delightful save animation would be attention paid to a 15 µs–3 ms event, which is the opposite of what the timing evidence supports (§5.2).

---

## 1. What shipping apps actually do

### 1.1 Write model

| App | Storage unit | When it writes | Cadence documented? | Save UI |
|---|---|---|---|---|
| **Obsidian** | One `.md` per note, plus `.obsidian/` config | Debounced after input; then again every ~2 s while text keeps changing | **No.** The help docs describe storage, not save cadence. The 2 s figure comes from forum moderators and plugin authors, not a spec ([forum](https://forum.obsidian.md/t/how-do-i-know-when-obsidian-has-saved-my-work/118290), [plugin author](https://forum.obsidian.md/t/plugin-autosave-control-delay-automatic-saves-keep-manual-saves-immediate/104651)) | None. Explicit `Ctrl/Cmd+S` exists but is redundant. No built-in "Saved" state. |
| **Bear** | One SQLite database (`database.sqlite`) plus attachments in the group container | Autosave into the database; "already on disk almost immediately" per a Bear community reply | No | "Edited" state, which Bear says means "changes since your last explicit save point", *not* "unsaved". This is a manual-save concept left over from macOS document architecture ([Bear community](https://community.bear.app/t/autosave-or-ask-to-save-before-closing/19625)) |
| **Apple Notes** | SQLite `NoteStore.sqlite` (+ WAL/SHM) plus `Accounts/<id>/Media`; CloudKit sync for iCloud accounts ([Apple Notes guide](https://support.apple.com/guide/notes/welcome/mac)) | Continuous autosave; no Save command | No | None |
| **Notion** | Server-authoritative block tree; local cache, with server-side merging of text edits | Every edit is queued; the status flips on edit, not on a timer | Partly: docs describe offline save and sync, not debounce | Cloud icon: "Saving…" → "Saved"; docs tell users to "check the sync indicator" ([Notion](https://www.notion.com/help/use-pages-offline)) |
| **VS Code** | One file per editor | **Explicit save by default.** Autosave is off; when enabled, `afterDelay` default **1000 ms**; also `onFocusChange`, `onWindowChange` | Yes ([docs](https://code.visualstudio.com/docs/editing/codebasics)) | Dot on the tab; count badge in Explorer. Dot means "not on disk", not "not in memory". |
| **Logseq** | One `.md`/`.org` per page, plus `logseq/bak` | Block-level commit around leaving a block; whole-file rewrite. The file can lag the UI | No | No reliable indicator. Users report the file lagging and the UI reverting after ~60 s ([#10510](https://github.com/logseq/logseq/issues/10510)) |
| **Emacs** | One file per buffer | **Explicit save** (`C-x C-s`). Auto-save to `#file#` every **300 characters** or **30 s idle**; `auto-save-visited-mode` saves the real file after **5 s idle** | Yes ([manual](https://www.gnu.org/software/emacs/manual/html_node/emacs/Auto-Save-Control.html)) | Echo area: "Auto-saving…" / "Wrote file". Mode line shows `**` for modified. |
| **Vim** | One file per buffer | Explicit `:w`. Swap file updated every **4 s** idle or **200 characters** (`updatetime`, `updatecount`) | Yes (`:help 'updatetime'`) | `[Modified]` flag; swap file existence is the real safety net ([options](https://vimhelp.org/options.txt.html), [recover](https://vimhelp.org/recover.txt.html)) |

Two families matter for orgx:

- **File-per-note** (Obsidian, Logseq, VS Code, Emacs, Vim): the atomic-write problem is real, and the recovery mechanism is a second local artifact (snapshot, backup, swap).
- **Database-backed** (Bear, Apple Notes, Notion): the atomic-write problem is delegated to SQLite/CloudKit/a server. The cost is that "your notes are files on disk" becomes false, or true only on export.

### 1.2 Recovery buffer and indicator semantics

| App | Recovery buffer | Default retention | Scope | What the indicator actually means |
|---|---|---|---|---|
| Obsidian | **File recovery** core plugin: full snapshots | Snapshot at most every **5 min**, kept **7 days**; both configurable | Local device only; `.md` and `.canvas` only; stored **outside the vault**, keyed by absolute path ([docs](https://obsidian.md/help/plugins/file-recovery)) | No indicator. "Saved" is not a state the UI exposes. |
| Bear | Manual `.bear2bk` backup (whole library) | None automatic | Whole library; restore **replaces all notes**, including trash ([docs](https://bear.app/faq/backup-restore)) | "Edited" = changed since manual save point. Users read it as "unsaved". |
| Apple Notes | "Recently Deleted" | ~30 days (practitioner observation, not Apple docs) | Per note | None |
| Notion | Page history / version history | Plan-dependent | Server-side | "Saved" = the client believes the op reached Notion. It does not mean every concurrent edit survived. |
| VS Code | **Hot exit** backups of unsaved buffers + **Local history** (Timeline) | Hot exit: until restored. Local history: **50 entries/file**, **256 KB** max file, **10 s** merge window ([docs](https://code.visualstudio.com/docs/editing/userinterface#_timeline-view)) | Local user-data folder; per file | Dot = not on disk. With hot exit, the dot can survive a restart, which is exactly what users find untrustworthy. |
| Logseq | `logseq/bak` file copies + page history | Not documented | Per page | None. In #10510 the `bak` directory was not updated either. |
| Emacs | Auto-save file `#file#`, backup `file~` | One auto-save per buffer; backups accumulate | Per buffer | `**` = buffer modified; "Wrote file" = `write-region` returned. Not a durability claim. |
| Vim | Swap file `.file.swp` | Until clean exit or `:recover` | Per buffer | `[Modified]`; swap file presence after a crash is the recovery prompt. |

### 1.3 What happens on a crash

| App | On restart after a crash | What the user sees | Worst case |
|---|---|---|---|
| **Obsidian** | Vault reopens from disk; the in-memory buffer is gone | The note as of the last debounced write; no recovery prompt | Up to ~2 s of typing; if the write itself failed, up to 5 min (last File recovery snapshot) |
| **Bear** | SQLite WAL recovery; app opens the database | The note as of the last DB commit | Whatever was not in the DB; no per-note restore |
| **Apple Notes** | SQLite WAL recovery; CloudKit reconciles | The note as of the last local commit | Same; Recently Deleted only helps deletions |
| **Notion** | Local cache replays queued ops; server merges | The page plus a sync indicator | A non-text op lost to conflict; text merge can duplicate |
| **VS Code** | Hot exit restores unsaved buffers | Tabs come back with the dot still on them | If the periodic backup did not reach disk, the unsaved buffer is gone |
| **Logseq** | Reloads the page from the file | The file as of the last block commit; the UI can revert | The ~60 s window in [#10510](https://github.com/logseq/logseq/issues/10510) |
| **Emacs** | Detects the `#file#` auto-save; prompts / `M-x recover-this-file` | "Auto-save file exists" | Up to 300 characters or 30 s; the auto-save itself is not fsynced |
| **Vim** | Detects the `.swp`; prompts | "Swap file already exists" | Up to 4 s or 200 characters; swap durability depends on `'fsync'` (default on) |

### 1.4 The docs promise more than the write path can deliver

- **Obsidian** promises ownership: "the data will always primarily live on your hard disk" ([Obsidian](https://obsidian.md/help/obsidian)). That is true of the *file*, not of the last 2 s of typing, and not of a sync merge that silently kept the remote version. Obsidian's own backup page says File recovery "is useful but limited" and "not a complete backup" ([docs](https://obsidian.md/help/backup)).
- **Bear** says changes are "already on disk almost immediately" ([community](https://community.bear.app/t/autosave-or-ask-to-save-before-closing/19625)). At the SQLite level that is plausible; at the durability level it is not a claim about `fsync`, and Bear has no per-note file for the user to inspect.
- **Apple Notes** documents how to create, format and delete notes, not what "saved" means; there is no Save command and no durability statement ([guide](https://support.apple.com/guide/notes/welcome/mac)). The absence is the promise: the app is the store.
- **Notion** promises that offline edits "save locally and sync automatically" and tells users to "check the sync indicator", while warning that non-text conflicts can save only one update ([docs](https://www.notion.com/help/use-pages-offline)). The indicator is a sync claim, not a survival claim.
- **VS Code** says unsaved changes "are automatically backed up so they can be restored if the application closes unexpectedly" ([docs](https://code.visualstudio.com/docs/editing/codebasics)). The backup is periodic and its interval is undocumented; it is a recovery buffer, not a durable save.
- **Emacs** is the most honest: "Using fsync does not eliminate the risk of data loss... partly because Emacs's file-saving procedure typically relies also on directory updates that might not survive a crash even if fsync works properly" ([manual](https://www.gnu.org/software/emacs/manual/html_node/emacs/Customize-Save.html)).
- **Logseq** promised plain-text files, then shipped a database version whose own beta README said "data loss is possible so we recommend automated backups" (quoted in [03](03-first-run-and-abandonment.md)).

---

## 2. Atomic writes: what each step actually buys

### 2.1 The canonical sequence

```
write(temp, bytes) → fsync(temp fd) → close → rename(temp, target) → fsync(parent dir)
```

| Step | What it guarantees | What it does **not** guarantee |
|---|---|---|
| Write to a temp file in the **same directory** | The target is untouched until the swap. A crash leaves an orphan temp. | Anything about durability. |
| `fsync(temp fd)` | Data and inode attributes reach the storage device. On macOS via Node/libuv this is `F_FULLFSYNC`, which also asks the drive to flush its cache ([libuv source](https://raw.githubusercontent.com/libuv/libuv/v1.x/src/unix/fs.c)). | That the *name* is durable. |
| `rename(temp, target)` | Atomic name replacement **within one filesystem**: a reader sees old or new, never a mix. POSIX; implemented by APFS, ext4, btrfs, XFS, NTFS. | Durability of the rename itself. Across filesystems it fails `EXDEV`; a copy+rename fallback is not atomic. |
| `fsync(parent dir)` | The directory entry change is durable. Without it, the rename can be lost and the old name/content can return. | That the app's own in-memory state matches. |
| Optional: `fsync(dir)` after creating the temp | The temp's own name survives, so it can be found and cleaned up. | Not needed for atomic replace; useful for recovery/cleanup. |

This is not a theoretical sequence: the TxFS paper describes it as the standard "atomic rename" protocol used by editors and GNOME config files, including the directory fsync ([TxFS, ACM TOS 2019](https://dl.acm.org/doi/fullHtml/10.1145/3318159)).

### 2.2 Omission → failure

| Omission | Crash outcome | Where it bites |
|---|---|---|
| Write in place (`open(O_TRUNC)` + write) | Truncated or zero-length file; the old content is already gone | Any editor that rewrites the open file directly |
| Temp + rename, **no fsync(temp)** | Rename can commit before data: zero-length or partial new file | New files on ext4 (the `auto_da_alloc` heuristic only protects replace-via-rename/truncate, not a newly created name — [kernel docs](https://www.kernel.org/doc/html/latest/admin-guide/ext4.html), [practitioner experiment](https://www.mehdi.cz/blog/the-zero-length-file-problem-and-what-ext4-does-about-it)) |
| fsync(temp) + rename, **no fsync(dir)** | Rename lost: old content returns, temp orphaned beside it | All POSIX filesystems; measured on ext4/XFS/btrfs ([#243](https://github.com/npm/write-file-atomic/issues/243)) |
| fsync(temp) + fsync(dir), but no read-back/parse check | A "successful" write of malformed or stale content is indistinguishable from a good one | Any app that trusts its own serializer |
| All of the above, but no external-change check | Another writer (sync client, second editor, script) is silently overwritten | The failure mode atomicity cannot see |

### 2.3 Filesystem by filesystem

| Filesystem | Rename atomic? | Data-before-rename without app fsync? | Directory fsync available? | Unflushed window | Notes |
|---|---|---|---|---|---|
| **APFS** (macOS) | Yes, within a volume | No. `fsync()` only flushes the host cache; the drive may reorder or hold data. `F_FULLFSYNC` flushes the drive cache ([Apple fsync(2)](https://developer.apple.com/library/archive/documentation/System/Conceptual/ManPages_iPhoneOS/man2/fsync.2.html)) | Yes (Node can open and sync a directory) | Apple does not publish the checkpoint interval; treat it as nonzero | APFS is copy-on-write and checksummed, which protects filesystem metadata, not your file's latest bytes. Node's `fs.fsync` maps to `F_FULLFSYNC` via libuv, so it is stronger than C `fsync` — and slower. |
| **ext4** (`data=ordered`, default) | Yes | Mostly, for **replace-via-rename**: `auto_da_alloc` forces delayed blocks out before the rename commits. Not for new names. | Yes | ~**5 s** at `commit=5`; ~**60 s** at `commit=60` | The 2009 zero-length-file incident is the reason `auto_da_alloc` exists. It is a compatibility heuristic, not a contract. |
| **btrfs** | Atomic in principle, but CrashMonkey found workloads where **both** old and new files disappear (rename atomicity broken) ([OSDI'18](https://www.usenix.org/system/files/osdi18-mohan.pdf)) | No general replace heuristic; fsync flushes the log tree | Yes | Bounded by btrfs's transaction commit, not ext4's 5 s | Do not rely on "rename is atomic" as a filesystem-independent fact. |
| **XFS** | Yes | No `auto_da_alloc` equivalent; fsync the temp | Yes | Bounded by XFS's log/writeback timers | The #243 reproduction covers XFS too. |
| **NTFS** (Windows) | Yes at the metadata level; `MoveFileEx` with `MOVEFILE_REPLACE_EXISTING` | No. `MoveFileEx` does not flush file data. `MOVEFILE_WRITE_THROUGH` makes the *move* reach disk before the call returns (the doc's explicit flush guarantee is for copy+delete), but it says nothing about the file's contents ([Microsoft](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-movefileexw)) | **No via Node**: syncing a directory handle throws `EPERM`/`EISDIR` | NTFS log checkpoint; no published interval | Node's `fs.rename` is `MoveFileExW(..., MOVEFILE_REPLACE_EXISTING)` with no write-through ([libuv](https://raw.githubusercontent.com/libuv/libuv/v1.x/src/win/fs.c)). Call `FlushFileBuffers` on the file; accept that the directory entry is on the journal. |
| **SMB / network shares** | Depends on server and protocol; do not assume | Do not assume | Often not supported | Server-dependent | Treat any workspace on a network share as a second-writer scenario (§4), not a local disk. |

### 2.4 The crash-consistency evidence

| Study | Method | Findings that matter here |
|---|---|---|
| **Pillai et al., OSDI 2014**, "All File Systems Are Not Created Equal" | BOB empirically tests persistence properties of 6 Linux filesystems; ALICE explores application crash states from syscall traces | **60 vulnerabilities across 11 applications**; **7 of 11** had durability expectations unmet, "often due to directory operations not being flushed"; ~half manifest on ext3/ext4/btrfs; 10 of 11 assumed atomicity that is not portable ([paper](https://files.usenix.org/s3fs-public/cdn/osdi14-paper-pillai.pdf)) |
| **Mohan et al., OSDI 2018 / ACM TOS 2019**, CrashMonkey and ACE | Record-and-replay power-loss testing; bounded black-box workload generation | Found **24 of 26** known crash-consistency bugs; **10 new** bugs in mature filesystems, **7 since 2014**; btrfs could **lose both files** on a rename; one bug required an fsync on an *unrelated sibling file* ([OSDI'18](https://www.usenix.org/system/files/osdi18-mohan.pdf), [TOS](https://dl.acm.org/doi/10.1145/3320275)) |
| **Rebello et al., ACM TOS 2021**, "Can Applications Recover from fsync Failures?" | Fault injection of fsync failures; 3 filesystems, 5 applications | Filesystems mark pages clean even when the write failed; **none** of the five apps handled fsync failure sufficiently; outcomes include data loss and corruption ([paper](https://dl.acm.org/doi/10.1145/3450338)) |
| **npm/write-file-atomic #243**, 2026 | `dm-log-writes` at block layer; replay to each crash point; mount and run filesystem recovery | With the library's current behaviour, a crash at the moment `writeFile` returns recovers the **old** contents, with `target`, `target.tmp`, `lost+found`. Adding a directory fsync recovers the **new** contents with only `target`. The temp file (which is fsynced) survives; only the rename does not ([issue](https://github.com/npm/write-file-atomic/issues/243)) |

The important correction to the usual folklore: **the file fsync is not enough, and the directory fsync is the step almost everyone omits.** The 2026 issue is the clearest demonstration because the control is inside the same measurement.

### 2.5 The real risk window if you only rename

"Only rename and do not fsync" hides two different windows:

| What you did | Window | What a power loss can produce |
|---|---|---|
| `write(temp)` → `rename` (no fsync at all) | From write to the filesystem's writeback of the data. Linux dirty-page defaults are tens of seconds, but the page cache survives a *process* crash, so a `kill -9` test will not show it. | Zero-length or partial new file; on ext4 replace-via-rename, often the old file instead (because `auto_da_alloc`). |
| `write` → `fsync(temp)` → `rename` (no dir fsync) | From rename to the journal commit. **~5 s** on ext4 at `commit=5`; **~60 s** at `commit=60`; unspecified on APFS/NTFS/btrfs. | Old file still in place; temp orphaned. The app already returned success. |
| `write` → `fsync(temp)` → `rename` → `fsync(dir)` | Essentially zero for the replace, modulo drive-cache lies. | Old or new, never a mix. This is the smallest correct local sequence. |

A process crash (`kill -9`) is **not** a power loss: the page cache and the filesystem journal survive, so dirty data is still written later. A 300-kill experiment on ext4 produced "zero cut files" for the no-fsync rename pattern, which is exactly why it is a misleading test ([practitioner experiment](https://www.mehdi.cz/blog/the-zero-length-file-problem-and-what-ext4-does-about-it)). To see the real window you need a VM or `dm-log-writes`.

---

## 3. Electron/Node specifics

### 3.1 What the APIs actually promise

| API | Guarantee | Gotcha |
|---|---|---|
| `fs.writeFile(path, data)` | Convenience wrapper: opens with `w` (truncate), then writes until done | **Not atomic.** If the process dies mid-write, the file is truncated/partial. Node's own docs warn it is unsafe to call it multiple times on the same path without waiting ([Node docs](https://nodejs.org/api/fs.html)). |
| `fs.writeFileSync` | Same, blocking | Same. Blocking the main process is also an Electron UI problem. |
| `fs.rename(old, new)` | Atomic within one filesystem | `EXDEV` across filesystems. On Windows it can fail `EPERM`/`EACCES`/`EBUSY` when antivirus, Search or another process holds the target open; `write-file-atomic` has no retry and fails immediately ([#227](https://github.com/npm/write-file-atomic/issues/227)). |
| `fs.fsync(fd)` / `fdatasync(fd)` | Flushes file data (and metadata for `fsync`) to the device | On macOS Node/libuv uses `F_FULLFSYNC`, with fallback to `F_BARRIERFSYNC` then `fsync` ([libuv](https://raw.githubusercontent.com/libuv/libuv/v1.x/src/unix/fs.c)). On Windows it is `FlushFileBuffers`. Directory handles are not syncable from Node on Windows (`EPERM`). |
| `fs.copyFile` | Copies bytes; `COPYFILE_FICLONE` can be CoW | Not a rename; not atomic; a crash leaves a partial copy. |
| `fs.open(dir, 'r')` + `fs.fsync(dir)` | Directory fsync on POSIX | Windows throws; catch `EPERM`/`EISDIR` and treat the rename as journal-durable only. |

### 3.2 What the libraries actually do

| Library / app | Sequence | Directory fsync? | Windows handling |
|---|---|---|---|
| **`write-file-atomic`** (npm CLI dependency) | open temp → write → `fsync` (default on) → close → chmod/chown → rename; per-file queue serializes concurrent writes | **No** — `dirname` does not appear in the source ([source](https://github.com/npm/write-file-atomic/blob/main/lib/index.js)) | Bare `fs.rename`, no retry; `#227` documents transient `EPERM` |
| **`atomically`** | temp → write → fsync → rename | No ([audit](https://github.com/agentscope-ai-java/durablewrite)) | No special retry |
| **`conf` / `electron-store`** | Built on `atomically`: temp → write → fsync → rename ([source](https://unpkg.com/conf@14.0.0/dist/source/index.js)) | No | No |
| **VS Code** `pfs.writeFile` | open target with `w` → `fs.writeFile(fd)` → **`fdatasync`** → close; per-path queue | No | `rename` wrapper retries `EPERM`/`EACCES`/`EBUSY` for up to 60 s; `fdatasync` failure disables flushing for the session ([source](https://github.com/microsoft/vscode/blob/main/src/vs/base/node/pfs.ts)) |
| **Git** | Objects: temp + rename; refs and index: `<path>.lock` + rename ([lockfile.c](https://github.com/git/git/blob/master/lockfile.c)) | Not applicable to app files | Lock-file creation is the mutual exclusion |

The VS Code case is the useful counter-example. It does **not** do temp+rename for a normal save; it writes in place and relies on `fdatasync` + hot-exit backups + local history. That is a deliberate trade: fast saves, with a separate recovery buffer. It is not a model to copy wholesale for a notes app, because the user's expectation there is "my file is the truth", not "my editor will restore my buffer".

### 3.3 Electron lifecycle

- `before-quit` can be cancelled with `event.preventDefault()`; if you do asynchronous work after it, you must prevent the default, await the flush, then call `app.quit()` again ([Electron docs](https://www.electronjs.org/docs/latest/api/app#event-before-quit)). A renderer `beforeunload` handler is not a durability mechanism.
- A renderer crash loses everything in the renderer's memory. The authoritative buffer should live in the main process, or the renderer should stream changes to it.
- fsync cost makes per-keystroke durability impossible on macOS: a 4 KB `F_FULLFSYNC` measured **~2.975 ms median** (p99 ~3.826 ms, ~355/s) on an M6 Mac mini internal SSD, versus **15 µs** for `fsync()` and **109 µs** for `F_BARRIERFSYNC` ([practitioner benchmark, Oct 2026](https://wickkit.cc/posts/2026-10-13-a-full-fsync-on-a-mac-flushes-everyone.html)). Worse, a full sync can wait behind other processes' dirty data: **33 ms** behind a 256 MB backlog, **104 ms** behind 1 GB. Debounce is not laziness; it is the only way to keep typing responsive while still being durable.

---

## 4. Sync clients as a second writer

### 4.1 How each client behaves

| Client | Conflict artifact | Detection / rule | Does temp+rename help? | Deleted-file behaviour |
|---|---|---|---|---|
| **Dropbox** | `Name (User's conflicted copy YYYY-MM-DD).ext`; folders can conflict too | Two different contents for the same path; no merge. "The last version saved will always appear as the conflicted copy" ([docs](https://help.dropbox.com/organize/conflicted-copy)) | Mostly. Dropbox ignores temp files named `~$…`, `.~…`, and `~*.tmp` ([docs](https://help.dropbox.com/sync/files-not-syncing)), so a temp with one of those names will not itself be synced. The rename into the real name is a normal update. | Deleted files go to Dropbox's deleted-files area; a delete on one device and an edit on another is a conflict. |
| **iCloud Drive** | **Document scope:** a "bounced" file, usually `Name 2`, shown in a conflict dialog. **Data scope:** a winning version plus a losing `NSFileVersion`; no bounced file ([TN2336](https://developer.apple.com/library/archive/technotes/tn2336/_index.html)) | Same file changed on two offline devices; iCloud picks a winner | Partly. A delete+create looks like a new-file conflict, which produces a bounced copy. Rename-over preserves identity better. | Data-scope losers are invisible unless the app enumerates conflict versions; apps are told to remove them or they consume quota forever. |
| **Syncthing** | `<name>.sync-conflict-<date>-<time>-<modifiedBy>.<ext>`; older mtime loses; ties broken by device ID ([docs](https://docs.syncthing.net/users/syncing)) | Content hash differs on two devices before either sees the other's change | Yes. Syncthing itself "never writes directly to a destination file"; it uses `.syncthing.<name>.tmp` / `~syncthing~<name>.tmp` and moves it into place ([docs](https://docs.syncthing.net/users/syncing)). A third-party temp is **not** automatically ignored, so use an ignore pattern or a name it recognises. | If a delete and a modify conflict, a deletion can win in recent versions and the modified file is renamed to a conflict copy. |
| **Git** | No conflict copy. A merge leaves `<<<<<<<` markers in the file; the working tree is "conflicted" until resolved | Three-way merge; content divergence on the same lines | Yes for object writes (temp+rename). Refs/index use `.lock` + rename. | A delete/modify merge is a conflict; Git will not silently pick a winner. |

### 4.2 Where conflict copies and deleted files actually come from

1. **Autosave while offline.** Dropbox's own doc says conflicts are "especially common when using applications with an auto-save feature" ([docs](https://help.dropbox.com/organize/conflicted-copy)). An app that rewrites every 2 s gives the client a moving target.
2. **Same note created on two devices.** Obsidian documents this exact case: if a note is created locally and a remote version of the same name arrives within a couple of minutes, "Sync will keep the remote version without merging"; the local version is only in File recovery ([docs](https://obsidian.md/help/sync/troubleshoot)). This is a **silent overwrite with a valid file**, not corruption.
3. **Delete on one device, edit on another.** Syncthing: "If the conflict is between a modification and a deletion... the file is renamed to a conflict copy" ([docs](https://docs.syncthing.net/users/syncing)). The user sees the note disappear from its old name.
4. **Clock skew and mtime.** Syncthing picks the older mtime as the loser; a device with a wrong clock can lose consistently.
5. **Case-only renames.** Dropbox and Syncthing both have case-conflict paths; on case-insensitive filesystems one name wins and the other is renamed.
6. **Writing a temp file inside the synced folder with a name the client does not ignore.** The client uploads the temp, then the rename produces a delete+create or a conflict. This is why Dropbox's ignored `~$` / `.~` prefixes matter, and why Syncthing's own temp names are hidden.

### 4.3 Real incidents

| Incident | Mechanism | Source |
|---|---|---|
| Logseq edits never reached the `.md` file; UI reverted after ~60 s; `bak` not updated | App-level save pipeline, not the filesystem | [#10510](https://github.com/logseq/logseq/issues/10510), [forum](https://discuss.logseq.com/t/edits-in-logseq-not-being-written-to-local-files-unrecoverable-data-loss/23031) |
| Logseq + Syncthing produced empty files when an external editor changed a page | Sync second writer + app reload; the app wrote its stale buffer | [#6005](https://github.com/logseq/logseq/issues/6005) |
| iCloud Drive silently deleted paragraphs; no conflict file; backups overwrote the good version | Data-scope conflict resolved to a losing `NSFileVersion` that the editor never surfaced | [practitioner report](https://www.dominikmayer.com/2023/09/icloud-drive-silently-deletes-your-content), [TN2336](https://developer.apple.com/library/archive/technotes/tn2336/_index.html) |
| Obsidian Sync merge produced duplicated text or lost lines | `diff-match-patch` best-effort merge of two finished files | [Obsidian docs](https://obsidian.md/help/sync/troubleshoot), [forum](https://forum.obsidian.md/t/sync-intermittently-merging-files-from-myself-loses-data/97564) |
| Syncthing user found "a couple of thousand" conflict files with no UI indication | Conflict copies are ordinary files; the GUI does not aggregate them | [forum, Sep 2026](https://forum.syncthing.net/t/sync-conflict-for-no-reason/27069) |

### 4.4 Is there a write pattern that survives them better?

Yes, but it is a combination, not a single trick:

1. **Keep file identity stable.** Rename over the target; do not delete and recreate. Delete+create is what turns an update into a new-file conflict in iCloud and a delete/modify conflict in Syncthing.
2. **Write the temp in the same directory, with a name the client ignores.** Dropbox ignores `~$…` and `.~…`; Syncthing ignores its own `.syncthing.*.tmp` pattern, so add an ignore rule for yours. Same directory matters: `rename` must not cross filesystems.
3. **Write whole files, never patch in place.** A sync client that sees a partially written file will upload the partial bytes.
4. **fsync the temp, rename, fsync the directory.** This is the only sequence that gives old-or-new under power loss (§2).
5. **Take a single-writer lock and check before writing.** A lock file (`.orgx.lock`) plus a compare of mtime/size/hash against the last read catches the sync client or external editor. If it differs, do not write; show the diff.
6. **Read back and hash after the rename.** If the bytes on disk are not the bytes you wrote, stop and surface an error. This catches the case where the filesystem or a filter (antivirus, cloud placeholder) interfered.
7. **Never auto-merge two finished Markdown files silently.** Produce a visible conflict copy named with device and timestamp. Obsidian's own default auto-merge is the cautionary example: it can "create duplicate text or formatting problems" ([docs](https://obsidian.md/help/sync/troubleshoot)).
8. **Put the recovery store outside the synced workspace.** Obsidian does this deliberately: File recovery snapshots live in global settings, not the vault ([docs](https://obsidian.md/help/plugins/file-recovery)).

A note on Git: `*.md merge=union` keeps both sides' lines, but it can interleave two paragraphs into nonsense. It reduces loss; it is not a merge. If orgx supports Git workspaces, ship a documented conflict path, not a magic merge driver.

---

## 5. What "saved" should say

### 5.1 Do indicators build or undermine trust?

| Evidence | What it shows |
|---|---|
| Google Docs shows "Saving…" then "All changes saved in Drive", and the message disappears after a few seconds ([2020 Workspace update](https://workspaceupdates.googleblog.com/2020/06/new-save-status-online-offline-google-docs.html), [9to5Google](https://9to5google.com/2020/05/27/google-docs-document-status/)) | Users still ask what the states mean. A 2020 help-forum question — "has that edit been saved?" — has **65** "I have the same question" ([thread](https://support.google.com/docs/thread/42091686/how-can-i-tell-if-my-google-docs-has-saved)). |
| Notion tells users to "check the sync indicator" ([docs](https://www.notion.com/help/use-pages-offline)) | The indicator reports *sync*, not *survival*. Notion's own docs warn that a non-text offline conflict can save only one update. A green check can coexist with a lost property change. |
| VS Code's dot is honest (not on disk), but hot exit preserves the dot across restarts | Users report a trust rupture: "VSCode just showed me i can no longer trust that it shows me the actual file I'm opening" ([#104690](https://github.com/microsoft/vscode/issues/104690)). The indicator was right; the mental model was wrong. |
| Obsidian has no indicator; users ask for one; regulars argue it "is just gonna flicker all the time" ([thread](https://forum.obsidian.md/t/indicator-for-status-of-saving/82006)) | The demand is for *evidence*, not animation. A stable state word would satisfy it; a spinner would not. |
| Bear's "Edited" means "changed since manual save", not "unsaved" ([community](https://community.bear.app/t/autosave-or-ask-to-save-before-closing/19625)) | A label inherited from a different save model is worse than no label. |

The pattern: **an indicator that reports a proxy (server ack, buffer state, "no errors seen") undermines trust the first time the proxy diverges from the user's edit.** Once that happens, the user stops reading the indicator and starts copying text into a second app — the exact behaviour the product is trying to prevent.

### 5.2 Timing: why a save spinner is usually wrong

NN/g's limits are perceptual, not technical: **0.1 s** feels instantaneous, **1 s** keeps flow, **10 s** is the limit for holding attention; percent-done indicators are recommended only for operations over ~10 s, and for 2–10 s a true progress bar is "overkill" and can violate "display inertia" ([NN/g](https://www.nngroup.com/articles/response-times-3-important-limits/)).

A local disk write plus fsync is **15 µs to ~3 ms** on the hardware measured above. A per-save spinner therefore:

- animates for less than one frame at 60 Hz, so it is either invisible or a flicker;
- draws attention to the least interesting event in the app;
- trains the user that saving is an event worth watching, which makes its absence alarming.

If the write takes longer than ~300 ms (network drive, huge file, slow disk), a quiet "Saving…" is justified. If it fails, the error must persist until resolved. But the steady state should be a **word**, not motion.

### 5.3 Copy that does not lie

| State | When it is true | Copy | Must not say |
|---|---|---|---|
| **Saved** | `fsync(file)` + `rename` + `fsync(dir)` returned; read-back hash matches; the document parses | `Saved` (quiet, persistent, optionally with a relative time) | `Synced`, `All changes saved`, `Backed up` |
| **Saving** | A write is in flight for >300 ms | `Saving…` | A spinner for a 2 ms write |
| **Not saved** | Write failed, disk full, permission denied, fsync error, read-back mismatch | `Not saved — <reason>` + `Retry` + path to the recovery copy | `All changes saved`, a green check, a disappearing toast |
| **Changed on disk** | Current file's mtime/size/hash differs from what the app last read | `Changed outside orgx — review` | Silent overwrite; "merged" unless a human chose |
| **Synced** (optional, separate) | The user's sync client acknowledges the file | `Synced 2 min ago` | Merged into `Saved` |

Two rules follow:

- **Never merge "saved locally" and "synced".** They are different writers and different failure modes. A single green check that means "we think Dropbox has it" is the Notion/Google Docs failure.
- **Never show a global "all changes saved" if any open document is in an error or external-change state.** Scope the claim to the document, or list the exceptions.

---

## 6. Recovery

### 6.1 What is worth the disk and complexity

| Mechanism | Granularity | Default retention | Where it lives | Survives app crash | Survives power loss | Survives disk loss | Cost |
|---|---|---|---|---|---|---|---|
| **Obsidian File recovery** | Full snapshot of changed files | ≥5 min between snapshots; **7 days** | Outside the vault, per device | Yes | Yes (snapshot already written) | No | Full copies of changed files; simple |
| **VS Code hot exit** | Unsaved buffer backups | Until restored | User data `Backups` | Yes | Yes if backup reached disk | No | ~buffer size per file |
| **VS Code local history** | Full file snapshot per save | **50 entries/file**, **256 KB** cap, **10 s** merge window | User data `History` | Yes | Yes | No | ≤12.8 MB/file worst case; typically far less |
| **Vim swap** | Block-updated swap file | Until clean exit or `:recover` | Same directory (or `directory` option) | Yes | Yes if the swap write reached disk (`'fsync'` default on) | No | ~file size, frequent small writes |
| **Emacs auto-save** | Full buffer to `#file#` | One per buffer | Same directory | Yes | Only if the auto-save write reached disk (Emacs does **not** fsync it) | No | ~buffer size |
| **Emacs backups** | Previous version `file~` | Accumulates; manual cleanup | Same directory | Yes | Yes if backup reached disk | No | ~file size per save |
| **Obsidian Sync version history** | Server-side versions | 1 month (Standard), 12 months (Plus); attachments 2 weeks | Server | Yes | Yes | Yes | Subscription |
| **Notion page history** | Server-side versions | Plan-dependent | Server | Yes | Yes | Yes | Subscription |
| **Bear `.bear2bk`** | Whole library | Manual | User-chosen | Yes (if run) | Yes (if run) | Yes (if off-device) | Full library per backup |

**Caveat on the "survives power loss" column.** A recovery artifact is only as durable as its own write path. None of these apps documents an fsync of the history store; Obsidian, Emacs and Vim write snapshots/swap files through the same page cache as the live file. Read the column as "would survive if the history write reached disk", not as a guarantee. This is exactly the gap that a directory-fsynced history writer closes.

**The disk arithmetic.** A 500 KB note saved 288 times a day (every 5 min for 24 h) is ~144 MB/day if every snapshot is a full copy. Seven days is ~1 GB for *one* busy note; a workspace of hundreds of notes is tens of GB. Full-copy retention only works if:

- snapshots are **content-addressed** (hash → blob) so unchanged bytes are stored once;
- or snapshots are **per-document deltas**, which reintroduces reconstruction complexity;
- or retention is short and tiered.

A defensible tier for a personal notes app:

- **Every 5 min for 24 h** (covers "I broke it just now").
- **Hourly for 7 days** (covers "I noticed at the weekly review").
- **Daily for 30 days** (covers "I deleted that section last month").
- **Cap total at 1–2 GB**, evict oldest first; show the size in settings.
- **Store outside the workspace**, so a vault deletion or a sync client wiping the folder does not take the history with it. Obsidian's design choice here is correct ([docs](https://obsidian.md/help/plugins/file-recovery)).

**Complexity ranking:** swap/auto-save (one file, overwrite) < periodic snapshots (append + GC) < operation log / CRDT (replay, compaction, conflict semantics). For a single-user app, periodic snapshots plus a diff view buy most of the trust for a fraction of the complexity. An operation log is only worth it if undo-across-restart must be *exact* and *per-keystroke*; snapshots plus "restore this version" are usually enough.

### 6.2 Undo that survives a restart

Undo in memory dies with the process. Three ways to make it survive:

1. **Persist the undo stack** with the document (serialize the command log). Exact, but the log format becomes a compatibility surface and grows without bound.
2. **Snapshot + diff** (Obsidian's model): restore a whole version, or copy a hunk out of the diff view. Coarse, robust, no replay semantics.
3. **Journal the last N edits** (a ring buffer of patches) for "undo the last 20 actions after restart", plus snapshots for older history. A middle path; the journal is small and can be discarded.

For orgx, option 2 plus a small option 3 is the honest trade: the user's real question after a crash is "give me back the paragraph", not "replay my keystrokes in order".

---

## 7. Testing it

### 7.1 Techniques and what they actually prove

| Technique | Catches | Misses | Cost | Tool |
|---|---|---|---|---|
| **Fake-fs unit tests**: inject failures at each syscall (`open`, `write`, `fsync`, `rename`, `fsync(dir)`) | Every error path; wrong ordering; missing dir fsync in the code | Real filesystem behaviour | Hours | Hand-rolled `FileSystem` interface |
| **Model/property tests**: after any crash prefix, the target is old-or-new; bytes hash-match; parse succeeds | Partial writes, stale content, serializer bugs | Durability (the model assumes fsync works) | Hours | [Hypothesis stateful](https://hypothesis.readthedocs.io/en/latest/stateful.html), fast-check |
| **`SIGKILL` loop**: child writes N versions, parent kills at random, reopen and verify | Truncation, lost buffer, recovery-path bugs | **Power loss** — page cache survives process death, so dirty data still lands | Hours | `child_process` + `kill -9` |
| **`dm-log-writes` + replay**: record every block write, replay to each crash point, mount and recover | Rename lost, zero-length file, journal ordering | Bugs outside the block layer; slow | Days + Linux root | [dm-log-writes](https://docs.kernel.org/admin-guide/device-mapper/log-writes.html) |
| **CrashMonkey / ACE** | Filesystem crash-consistency bugs, rename atomicity | App-level logic; heavy setup | Research-scale | [CrashMonkey](https://dl.acm.org/doi/10.1145/3320275) |
| **`strace` audit**: assert the exact `openat/write/fsync/fdatasync/rename/fsync` sequence | Missing fsync, fsync on the wrong fd, writes to the target before rename | Windows/macOS; code paths not exercised | Minutes | [strace](https://man7.org/linux/man-pages/man1/strace.1.html) |
| **`strace -e inject=fsync:error=EIO`** | fsync-failure handling (the Rebello et al. failure mode) | Real disk errors | Minutes | strace fault injection |
| **Sync-client matrix**: run Dropbox/iCloud/Syncthing against a test workspace while a script edits | Conflict copies, temp files leaking, delete/modify behaviour | Rare races; long-run behaviour | Days | Manual + scripted edits |
| **Soak**: 10k saves, watch temp orphans, fd leaks, p99 latency | Leaks, queue growth, latency cliffs | Correctness under crash | Hours | Script + metrics |

### 7.2 What `kill -9` does and does not prove

`kill -9` kills the process. The kernel page cache and the filesystem journal are unaffected, so a `write()` that never reached `fsync()` will still be written later. A 300-iteration kill test of the no-fsync rename pattern produced **zero** cut files, which is why that test is common and why it is misleading ([practitioner experiment](https://www.mehdi.cz/blog/the-zero-length-file-problem-and-what-ext4-does-about-it)). The OSDI work is explicit that the dangerous states are *system* crashes, not process crashes ([Pillai et al.](https://files.usenix.org/s3fs-public/cdn/osdi14-paper-pillai.pdf)).

So: run `kill -9` for buffer/recovery bugs, but do not use it to claim durability. For durability you need a VM power cut or `dm-log-writes`.

### 7.3 A solo-developer plan that is actually runnable

1. **Day 1 — fake-fs unit tests.** Make the write path take a small `fs` interface. Fail every call. Assert old-or-new and no partial file. This is the highest-value test per hour.
2. **Day 1 — `SIGKILL` harness.** Child process writes versions of a 1 MB file; parent kills at random; parent reopens and asserts the content is one of the versions and parses. Run nightly in CI.
3. **Hour 1 — `strace` audit.** A single test that records the syscall sequence and asserts `fsync(temp)` before `rename` and `fsync(dir)` after. This catches regressions that unit tests miss because a library changed.
4. **Half a day — `dm-log-writes` in a Linux VM.** One workload: create a new note, edit it, replace it, crash at each flush point. This is the only test that reproduces the #243 table. Run per release, not per commit.
5. **Quarterly — a real power cut.** An old laptop or a Raspberry Pi with a test workspace; pull power during a save; reboot; verify. Slow, but it is the only end-to-end ground truth.
6. **Per release — the sync matrix.** A script that edits the same note from two "devices" (two folders + a sync client) and counts conflict copies. Include the case where the app is writing while the client is uploading.

---

## The smallest set of guarantees that would let a user believe their notes are safe

| # | Guarantee | Test that proves it |
|---|---|---|
| **G1** | **No partial file, ever.** Every write is same-directory temp → `fsync(temp)` → `rename` → `fsync(dir)`. A reader sees the old file or the new file, never a mix. | Fake-fs failure injection at every step; `dm-log-writes` replay. |
| **G2** | **"Saved" means durable.** The indicator flips to Saved only after the file fsync, the rename, the directory fsync, a read-back hash match, and a parse. Any failure leaves it in a persistent "Not saved — reason" state. | Unit test the truth table; fault-inject `fsync` EIO; kill the process after the rename but before the dir fsync. |
| **G3** | **No silent overwrite of someone else's bytes.** The app records the mtime/size/hash it last read; before writing, it compares. A mismatch stops the write and shows a diff. | Two-writer test: modify the file externally while the app is open; assert the app refuses and surfaces it. |
| **G4** | **At most ~2 seconds of typing can be lost, and never more than one save.** Use a debounce with a maximum-interval cap (write at least every 2 s while typing), not a trailing timer that resets indefinitely; flush on blur, tab switch, window close, app quit, and `before-quit` (with `preventDefault`). | Kill the process at random within the debounce window; assert the lost suffix is bounded. |
| **G5** | **A local recovery copy survives app crash, restart and workspace deletion.** History lives outside the workspace, with tiered retention and a size cap; restore is reachable in ≤2 actions. | Delete the workspace folder; restore from history. Corrupt the live file; restore the previous version. |
| **G6** | **"Saved" and "Synced" are different words.** The UI never claims a remote copy exists unless a sync client acknowledged it, and never merges the two states. | UI state-table review; simulate a sync conflict and assert the local state still says "Saved" while a separate "Synced" state reports the conflict. |
| **G7** | **Conflicts are visible, never auto-merged silently.** A conflicting external change produces a named copy (device + timestamp) and a single place that lists all conflicts. | Sync matrix: force a conflict on two devices; assert both versions exist and one is listed. |
| **G8** | **Startup reconciliation.** On launch, scan for orphan temps, replay/verify the recovery journal, and parse every document touched since last launch. Report failures instead of silently opening a stale buffer. | Inject an orphan temp and a truncated file; assert the app reports both. |

If only three can be built first: **G1, G2, G5.** They cover the failures that produce the "I watched it disappear" feeling. G3 and G7 cover the failures that produce the quieter "I don't know which version is real" feeling, which the abandonment research says is worse for retention.

---

## What to copy, what to avoid

| Decision | Evidence |
|---|---|
| **Copy:** same-directory temp → `fsync(temp)` → `rename` → `fsync(dir)` for every document write. | [Pillai et al., OSDI 2014](https://files.usenix.org/s3fs-public/cdn/osdi14-paper-pillai.pdf); [npm/write-file-atomic#243](https://github.com/npm/write-file-atomic/issues/243) |
| **Copy:** debounce writes (1–2 s) and flush on blur/close/quit, instead of writing every keystroke. | VS Code `afterDelay` 1000 ms ([docs](https://code.visualstudio.com/docs/editing/codebasics)); Obsidian ~2 s community measurement ([forum](https://forum.obsidian.md/t/how-do-i-know-when-obsidian-has-saved-my-work/118290)) |
| **Copy:** a recovery buffer separate from the live file, stored outside the workspace. | Obsidian File recovery, 5 min / 7 days, outside the vault ([docs](https://obsidian.md/help/plugins/file-recovery)) |
| **Copy:** full snapshots at a coarse interval plus a diff view, rather than a per-keystroke op log. | Obsidian snapshots are full copies; VS Code local history keeps 50 full snapshots/file ([docs](https://code.visualstudio.com/docs/editing/userinterface#_timeline-view)) |
| **Copy:** a persistent "Saved" word, not a spinner or a disappearing toast. | NN/g response-time limits ([article](https://www.nngroup.com/articles/response-times-3-important-limits/)); Google Docs users still asking what the states mean ([thread](https://support.google.com/docs/thread/42091686/how-can-i-tell-if-my-google-docs-has-saved)) |
| **Copy:** separate "Saved locally" from "Synced"; scope the claim to the document. | Notion's sync indicator reports server state, while non-text conflicts can drop an update ([docs](https://www.notion.com/help/use-pages-offline)) |
| **Copy:** visible conflict copies named with device and timestamp, and one place that lists them. | Syncthing `.sync-conflict-<date>-<time>-<device>` ([docs](https://docs.syncthing.net/users/syncing)); Obsidian's optional conflict file ([docs](https://obsidian.md/help/sync/troubleshoot)) |
| **Copy:** lock file + read-before-write mtime/hash check for the second-writer problem. | Git's `<path>.lock` discipline ([lockfile.c](https://github.com/git/git/blob/master/lockfile.c)); VS Code's per-path write queue ([pfs.ts](https://github.com/microsoft/vscode/blob/main/src/vs/base/node/pfs.ts)) |
| **Copy:** temp names that sync clients ignore (`~$…`, `.~…` for Dropbox; the client's own temp pattern where documented). | Dropbox ignored temporary files ([docs](https://help.dropbox.com/sync/files-not-syncing)); Syncthing temp names ([docs](https://docs.syncthing.net/users/syncing)) |
| **Avoid:** treating `rename` as durable without a directory fsync. | [npm/write-file-atomic#243](https://github.com/npm/write-file-atomic/issues/243); [Pillai et al.](https://files.usenix.org/s3fs-public/cdn/osdi14-paper-pillai.pdf) found 7/11 apps with unmet durability expectations, often from unflushed directory ops |
| **Avoid:** `fs.writeFile` on the target as the save path. It truncates first and is not atomic. | [Node docs](https://nodejs.org/api/fs.html) |
| **Avoid:** "All changes saved" as a single global claim. It is either false or unfalsifiable. | Google Docs ambiguity thread ([65 same-question](https://support.google.com/docs/thread/42091686/how-can-i-tell-if-my-google-docs-has-saved)); Notion's non-text conflict warning ([docs](https://www.notion.com/help/use-pages-offline)) |
| **Avoid:** auto-merging two finished Markdown files without telling the user. Obsidian's own docs admit the merge can duplicate text. | [Obsidian Sync troubleshooting](https://obsidian.md/help/sync/troubleshoot) |
| **Avoid:** assuming `kill -9` proves crash safety. It leaves the page cache and journal intact. | [Practitioner 300-kill experiment](https://www.mehdi.cz/blog/the-zero-length-file-problem-and-what-ext4-does-about-it); [Pillai et al.](https://files.usenix.org/s3fs-public/cdn/osdi14-paper-pillai.pdf) define the dangerous case as system crash |
| **Avoid:** fsync per keystroke. On macOS a 4 KB `F_FULLFSYNC` is ~3 ms and can block behind other writers' dirty data. | [Practitioner benchmark](https://wickkit.cc/posts/2026-10-13-a-full-fsync-on-a-mac-flushes-everyone.html); libuv uses `F_FULLFSYNC` on macOS ([source](https://raw.githubusercontent.com/libuv/libuv/v1.x/src/unix/fs.c)) |
| **Avoid:** hiding notes in a database when the product promise is "your files on disk". Bear and Apple Notes can do it because their promise is the app, not the folder. | Bear stores notes in SQLite ([FAQ](https://bear.app/faq/backup-restore)); Apple Notes uses `NoteStore.sqlite` ([forensic description](https://www.macforensics.app/en/artifacts/apple-notes)) |
| **Avoid:** "fun" as a design goal for the save layer. The evidence supports boring, invisible and truthful. | Obsidian's no-indicator design is compatible with wide use; its forum complaints are about sync, not the absence of a save UI ([forum](https://forum.obsidian.md/t/indicator-for-status-of-saving/82006)); NN/g timing limits make a save animation attention, not delight |
