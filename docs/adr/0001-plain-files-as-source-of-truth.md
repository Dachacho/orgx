# Plain files are the source of truth

Your documents live as plain-text files in a folder you own. Any index (SQLite or otherwise) is a derived cache that can be deleted and rebuilt; the app must still open your data with the cache gone. The alternative — a database as the source of truth with a file export for backup — was rejected because it makes leaving the app a migration project rather than copying a folder, and because a widely-used note app that made exactly that move left its file-based users stranded.

## Considered Options

- **Database as truth, files as export.** Faster queries, cleaner transactions, easier sync. Rejected: it inverts the promise that your notes outlive the app, and the export tends to become a backup nobody validates.
- **Dual write, database and files kept in sync.** Rejected: two sources of truth means conflict resolution, drift, and a permanent tax on every feature.
- **Files as truth, SQLite as a rebuildable index** — chosen.

## Consequences

Search, backlinks and the agenda need a local index to feel instant, so a cache will exist early. It is not optional to make that cache disposable: deleting it must never lose data, and rebuilding it must be a single command.
