# orgx

A personal place for writing thoughts down as outlines, where a thought can later become a task without changing what it is.

## Language

**Workspace**:
The folder holding every **Document**; the unit you open, back up and move between machines.
_Avoid_: Vault, graph, notebook

**Index**:
A derived lookup over the **Workspace** that makes search fast. Deleting it loses nothing; it rebuilds from the files.
_Avoid_: Cache, database

**Document**:
The container of one tree of **Nodes**; the unit you name, open and browse.
_Avoid_: Page, note, file

**Title**:
The name of a **Document**, which is its filename and is shown as its first line.
_Avoid_: Name, heading, filename field

**Node**:
A heading together with its body text. The unit a **Link** points at and a **State** sits on.
_Avoid_: Block, item, entry, heading

**Property**:
A `key:: value` line directly under a **Node**'s heading, holding one fact about it.
_Avoid_: Front matter, metadata field

**Link**:
A reference from one **Node** to another by stable identifier.
_Avoid_: Reference, wikilink

**Backlink**:
A **Link** arriving at this **Node**, shown from this side.
_Avoid_: Mention

**State**:
The keyword on a **Node** saying whether it is a task and where it is in its lifecycle.
_Avoid_: Status, label, tag

**Task**:
A **Node** carrying a **State**. Not a separate kind of thing, and not a record in another system.
_Avoid_: To-do, item, issue

**Agenda**:
A view over the **Workspace**'s **Tasks** (plus hand-dated stateless **Nodes**), split into an `Open` view (`OVERDUE`, `TODAY`, `NEXT 7 DAYS`, `LATER`, `UNDATED`, `NEEDS FIX`) and a `Done` view for `DONE` **Tasks** not yet **Closed**.
_Avoid_: Planner, calendar, dashboard

**Closed**:
A `DONE` Task carrying `closed:: YYYY-MM-DD` in its **Property** block. It is settled: kept in plain Markdown for history, hidden from both Agenda views, and returned to `TODO` only by reopening it.
_Avoid_: Archived, deleted, completed date

**Reveal line**:
The one dimmed line showing the actions available right now and their keys.
_Avoid_: Help bar, status bar

**Daily Document**:
The **Document** belonging to one day, created the moment something is written in it.
_Avoid_: Journal, daily note, diary

**Stream**:
The default continuous vertical view of recent **Daily Documents** (`TODAY` at the top, followed seamlessly by `YESTERDAY` and earlier days), backed directly by plain `YYYY-MM-DD.md` files on disk.
_Avoid_: Feed, timeline, journal view

**Focus rail**:
The calm right-hand pane of the workbench showing active **Tasks**, an inline quick-add input, and today's completed **Tasks** with one-click tactile check-off. Toggleable with `⌘\`.
_Avoid_: Todo widget, right sidebar, card panel
