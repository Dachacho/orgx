# Modern notes/PKM/task tools: features, switch-in reasons, leave reasons

**Scope.** This is a feature and user-sentiment survey of the mainstream note/PKM/task tools as of December 2026, written to inform orgx but deliberately not to design it. For each tool I record the storage model and exit path, linking model, task/agenda capability, daily-note behaviour, mobile/sync reality, the feature proponents cite when switching in, the complaint cited when leaving, licence and price. I prioritise vendor documentation, specs, changelogs, GitHub issues and project forums; Reddit and blog posts are used only as evidence of user experience and are labelled as such. Prices are list prices from vendor pages in November–December 2026 and exclude tax and regional variation. Roam's pricing page renders client-side, so its price is taken from secondary reporting rather than vendor HTML. Some Reddit threads were read through public search snippets and may be login-gated in a browser; where a claim rests only on one angry thread I say so. No paywalled sources were used.

**Evidence strength legend:** ●●● repeated pattern across independent sources · ●● one primary source plus corroboration · ● single loud thread or anecdote, not a measured trend.

## What changed recently (read this first)

| Tool | Change | Date | Consequence |
|---|---|---|---|
| Logseq | Split into **Logseq OG** (file-based) and **Logseq** (DB graphs). OG gets security/Electron updates only, no new features. | 2026-04-24 ([announcement](https://logseq.io/p/e3YDyX5AYr)) | The best-known file-based outliner is now frozen; the actively developed version makes SQLite canonical. |
| Logseq | 2.0 DB beta shipped; still labelled beta at 2.0.4. | 2.0.1 on 2026-07-13, 2.0.4 on 2026-12-04 ([releases](https://github.com/logseq/logseq/releases)) | DB version is usable but not stable by the project's own labelling. |
| Obsidian | Official **CLI** with a TUI mode, shipped in 1.12. | 2026-02-27 ([changelog](https://obsidian.md/changelog/2026-02-27-desktop-v1.12.4), [CLI page](https://obsidian.md/cli)) | A mainstream GUI notes app now has a terminal surface, but it drives the running GUI app; it is not a structural editor. |
| Tana | Company split the brand: **Tana** is now an agentic meeting platform; the outliner continues as **Tana Outliner**. | 2026 ([post](https://outliner.tana.inc/blog/the-next-chapter-for-tana)) | Outliner is maintained, but the company's centre of gravity moved; roadmap risk is real. |
| Reflect | Rewrote as **Reflect Open**: MIT, local Markdown, iCloud/Git sync, free on Mac, paid iOS. Classic still maintained. | 2026 ([site](https://reflect.app/), [repo](https://github.com/team-reflect/reflect-open)) | A commercial networked-notes app moved *toward* plain files, the opposite of Logseq. |
| Bear | Bear Pro repriced and Bear Web announced. | 2026-11-24 ([post](https://blog.bear.app/2026/11/bear-web-is-almost-here-and-bear-pro-is-getting-a-new-price)) | $2.99→$3.99/mo, $29.99→$39.99/yr; Apple-only is softening. |
| Trilium | Original `zadam/trilium` is maintenance-only; **TriliumNext** fork is the live project. | ongoing; v0.108 Nov 2026 ([repo](https://github.com/TriliumNext/Trilium)) | Project survival depends on a fork, not the original author. |
| Notion | 3.0 Agents; offline mode remains page-by-page. | 2025-09-18 ([release](https://notion.com/releases/2025-09-18)); offline docs current | Agentic features are the priority; offline is still partial. |

## 1. Storage, linking, tasks, journal, mobile

| Tool | Storage model / can you leave? | Linking model | Tasks and agenda (blunt) | Daily/journal | Mobile and sync |
|---|---|---|---|---|---|
| **Logseq OG** | Markdown (or Org) files + assets; full exit by opening the folder elsewhere. | Page refs and block refs by UUID; linked references panel. | TODO/DOING states, `scheduled`/`deadline`, query dashboards. No real calendar agenda. | Journals built in. | iOS/Android; official Sync is paid ($5/mo Backer); Syncthing/iCloud workarounds. |
| **Logseq (DB)** | SQLite (`db.sqlite`) canonical + assets; Markdown mirror/export. Exit is export, not live files; forum reports tags/properties dropping on MD export. | Blocks and pages unified as nodes; `[[]]` refs for both; block `(())` removed. | Tasks are `Status`/`Priority`/`Deadline`/`Scheduled` properties; queries and tables. Still no calendar agenda. | Journals; date format migration handled in 2.0.4. | iOS/Android; E2EE Sync; self-hosted graphs. |
| **Obsidian** | Markdown files + attachments in a vault; full exit. | Wikilinks, heading links, block IDs (`^id`), backlinks; graph. | Native checkboxes have no dates; the Tasks plugin adds due/scheduled/recurrence and queries. No native agenda. | Daily Notes core plugin. | iOS/Android free; Sync $4/mo (annual) or iCloud/Git/third-party. |
| **Roam Research** | Cloud graph; export Markdown, JSON or EDN. Markdown export flattens block refs. | Page refs and block refs by UID; daily notes are the hub. | TODO/DOING plus ad-hoc attributes; no native agenda. | Daily Notes core. | iOS/Android apps exist; mobile is widely described as the weak point (App Store rating ~2.6/5, secondary). |
| **Tana Outliner** | Cloud; export Markdown or JSON. Structure and supertag semantics degrade. | Every bullet is a node; node refs and backlinks; `@` references. | Checkboxes, date objects, search nodes and views; no dedicated agenda/calendar. | Day/week/month/year nodes. | iOS/Android + desktop; cloud sync, desktop offline. |
| **Anytype** | Local encrypted object store (protobuf) + optional encrypted backup node; export Markdown or Any-Block (JSON/Protobuf). No live plain-text folder. | Object links, relations, block links (cards to objects), backlinks. | Tasks are objects with status/date relations; no agenda. | Date objects and templates; no first-class daily-note page. | iOS/Android/desktop; P2P + encrypted node; sync bugs are the top complaint. |
| **SilverBullet** | Markdown files in a “space” folder; full exit. | `[[page#heading]]` links, linked mentions, transclusions. | Checkboxes plus Space Lua queries; no agenda. | Template-based daily pages. | PWA + desktop; self-hosted server or hosted from $2/mo. |
| **Workflowy** | Cloud; OPML/JSON/Markdown export and local desktop backup. Not a file folder. | Backlinks plus **mirrors** (live copies of a bullet in several places). | Date tags, Calendar, Timeline (next 30 days); closest to an agenda among outliners. | Calendar daily items. | All platforms; cloud sync, offline desktop/mobile. |
| **Bear** | SQLite database + iCloud; export Markdown/PDF/text. Not a live Markdown folder. | Wikilinks and backlinks, page-level only. | Checkboxes only; no dates, priorities or agenda. | None native (Shortcuts/templates). | Apple only (Mac/iPad/iPhone) + Bear Web 2026; iCloud. |
| **Notion** | Cloud blocks; export Markdown/CSV/HTML, whole workspace export can take up to 30 h. | Page links, block links, synced blocks; linked mentions page-level. | Databases with date properties, calendar view, reminders. Inline checkboxes have no dates. | None native; template/duplicate. | All platforms; cloud, partial per-page offline. |
| **Joplin** | SQLite database locally; sync target is a file/object store. Export Markdown/JEX. **Not** plain files on disk. | Note links; backlinks via plugin only. | To-dos with alarms; no agenda. | None native; plugins. | All platforms + CLI; sync via Joplin Cloud, Dropbox, OneDrive, WebDAV, S3. |
| **Trilium(Next)** | SQLite database; export Markdown/HTML. Not plain files. | Note links, relations, **cloning** (one note in several tree positions). | Task manager + day notes + calendar collections; not a real agenda. | Day notes built in. | Desktop, Android app, mobile web, third-party iOS client; self-hosted sync server. |
| **Zettlr** | Markdown files; full exit. | File/ID links; **no automatic backlinks** (long-standing issue #810). | Checkboxes only; no agenda. | Date-named files by convention; no daily-note workflow. | Desktop only (Win/mac/Linux); sync via Dropbox/Git. |
| **Foam** | Markdown files in a VS Code workspace; full exit. | Wikilinks, backlinks, graph. | None. | Daily notes. | VS Code desktop only; no mobile app. |
| **Capacities** | Cloud + local cache; export Markdown/CSV. No live files. | Object links and **block references**; backlinks. | Task management is **Pro-only**; calendar integration. | Daily notes core. | Web/Mac/Win/Linux/iOS/Android; cloud sync, offline cache. |
| **Reflect (Open)** | Markdown files in a folder you choose; full exit. | `[[wiki links]]`, backlinks, tags. | Checkboxes plus `reflect tasks` CLI; no agenda. | Opens to today's note. | Mac + iOS; iCloud Drive or Git; Android explicitly out of scope. |
| **Apple Notes** | iCloud/local database; Apple documents single-note export as PDF/Markdown (macOS 27); bulk export is contested — some 2026 guides report folder-level Markdown export on macOS 26+, others one-at-a-time. | Note-to-note links; **no backlinks**. | Checklists only; no due dates, reminders or agenda. | None. | Apple only. |
| **Amplenote** | Cloud; export Markdown. No live files. | Note links, backlinks with context, transclusion. | Strong: tasks, deadlines, durations, two-way Google/Outlook calendar sync. | Daily Jots are auto-created every day; calendar. | All platforms; cloud sync. |
| **RemNote** | Cloud/local knowledge base; export Markdown/JSON. | References/portals, block-level links. | Todo-ish notes; exam scheduler, not a general agenda. | Daily notes (basic). | Desktop/iOS/Android; cloud or local KB. |
| **SiYuan** | `.sy` JSON documents in a workspace; export Markdown. **Not** Markdown on disk. | Block refs, two-way links, backlinks. | Task lists; no agenda. | Daily note command. | Desktop/Android/iOS/HarmonyOS; self-host or paid cloud sync. |
| **Octarine** | Markdown files in a workspace folder; full exit. | Wiki links, heading links, backlinks, plain-text mentions ([docs](https://octarine.app/docs/note-management/references)). | Tasks + calendar + views. | Daily notes. | Mac/Win/Linux; iOS beta; user-managed sync. |
| **NotePlan** | Markdown files; full exit. | `[[wiki links]]`, backlinks. | Tasks + calendar + daily notes, time-blocking. | Daily notes core. | Mac/iPad/iPhone; iCloud/CloudKit. |
| **Org-mode** (baseline) | Plain text `.org` files; full exit. | ID links; org-roam adds backlinks. | The gold standard: TODO keywords, scheduling/deadlines, agenda across files, stuck projects. | Datetree/journal. | Any Emacs; sync via files/Git. |
| **Taskwarrior** (baseline) | Local task files in Taskwarrior's own format; export. | None. | CLI tasks, urgency, calendar, `task next`; TUI via taskwarrior-tui. | None. | Any terminal; sync via TaskChampion (Taskserver is legacy). |

## 2. Switch-in and leave reasons

| Tool | Why proponents switch **to** it | Why people leave (evidence strength) | OSS / cost |
|---|---|---|---|
| **Logseq OG** | Local Markdown + block refs + free/open source, i.e. “Roam without the cloud”. README pitches privacy, longevity, user control, Markdown/Org and task management ([README](https://github.com/logseq/og)). | The file-based version is frozen: “security and Electron upgrades, but no new features” ([announcement](https://logseq.io/p/e3YDyX5AYr)). Users: “One of the best parts of Logseq was being app-agnostic via Markdown. Now we lose the ability to use other editors” ([Reddit](https://www.reddit.com/r/logseq/comments/1swpxht/big_update_logseq_is_splitting_into_two_versions/)). ●●● | AGPL-3.0; free; Sync $5/mo. |
| **Logseq DB** | Faster large graphs, real sync/collaboration, unified nodes, properties ([changes](https://github.com/logseq/docs/blob/master/db-version-changes.md)). | Still beta; corruption reports: “DB version still not stable, got corrupted somehow” ([Reddit](https://reddit.com/r/logseq/comments/1v1i5xe/db_version_still_not_stable_got_corrupted_somehow)); 100% CPU/lag issues ([#12263](https://github.com/logseq/logseq/issues/12263)); Markdown mirror can block edits ~30 s ([#13938](https://github.com/logseq/logseq/issues/13938)). ●●● | AGPL-3.0; free; Sync $5/mo. |
| **Obsidian** | Plain files + huge plugin ecosystem + free personal use; “Free without limits. No sign-up” ([pricing](https://obsidian.md/pricing)). | “Obsidian is not a task manager. It can do it, yes, but is far from good at it” ([Reddit](https://www.reddit.com/r/ObsidianMD/comments/1kslb42/good_tasks_template)); long-standing request for a core task/date plugin ([forum](https://forum.obsidian.md/t/core-plugin-for-dealing-with-tasks-and-dates/66234)). Calendar view for Bases was still “planned” in late 2025 ([forum](https://forum.obsidian.md/t/base-calendar-view/104383)). ●●● | Proprietary; free; Sync $4/mo; commercial $50/yr. |
| **Roam** | Block references and daily notes invented the modern “networked thought” workflow ([site](https://roamresearch.com/)). | Price plus stagnation: “Development has indeed been slow” ([Outliner Software](https://www.outlinersoftware.com/topics/viewt/10622)); $15/mo, $165/yr, no free tier ([secondary](https://pando.ink/blog/pando-vs-roam)). ●●● | Proprietary; $15/mo or $165/yr. |
| **Tana Outliner** | Supertags turn bullets into typed objects with fields and views ([supertags](https://outliner.tana.inc/learn/features/supertags), [views](https://outliner.tana.inc/learn/features/views)). | “Tana is entirely too complex compared to its cloud based competitors” ([Reddit](https://reddit.com/r/TanaInc/comments/17yof8u/tana_overly_complex)); “the more I tried to use it the more I realized it was overly complicated” ([Reddit](https://www.reddit.com/r/ObsidianMD/comments/1i1vse0/back_to_obsidian_after_trying_tana_anyone_have_a/)). The 2026 split adds roadmap uncertainty. ●●● | Proprietary; free / $8 Plus / $14 Pro per month (yearly). |
| **Anytype** | Local-first, E2EE “Notion alternative” with objects and relations ([site](https://anytype.io/), [links](https://doc.anytype.io/anytype/create/links)). | Sync/stability: “Sync just doesn't work” ([Reddit](https://reddit.com/r/Anytype/comments/1v5hq6u/sync_just_doesnt_work)); a 2026 bug pushed some local-only users' data to the network ([Reddit](https://reddit.com/r/Anytype/comments/1r6tjqh/local_only_but_somehow_not)). ●● | Open source (AGPL); free 100 MB; Plus $4/mo; Pro $8/mo. |
| **SilverBullet** | Self-hosted Markdown + PWA + Space Lua scripting ([features](https://silverbullet.md/features)); MIT, hackable. | “Silverbullet is a bit too geeky for me for quick notes and has a steep learning curve” ([Reddit](https://reddit.com/r/selfhosted/comments/1i48qma/silverbullet_sweet_little_app_for_markdown_notes)); onboarding is “configure everything with text / code” ([forum](https://community.silverbullet.md/t/first-run-experience-and-onboarding/4049)); reliability worries ([forum](https://community.silverbullet.md/t/reliability-concerns/3788)). ●● | MIT; free; Desktop Pro $50/yr; cloud from $2/mo. |
| **Workflowy** | Frictionless infinite outline, keyboard speed, mirrors, date tags + Calendar/Timeline ([mirrors](https://community.workflowy.com/t/mirrors/1645), [dates](https://workflowy.com/help/tags-dates), [calendar](https://workflowy.com/help/plan-with-calendar)). | Cloud-only and export limits: users say OPML/JSON are “kind of useless” for large trees ([forum](https://community.workflowy.com/t/backup-alternatives/1431)). A 2026 data-loss thread: “5 years of my life disappeared in one second” ([Reddit](https://reddit.com/r/Workflowy/comments/1s4wrbc/5_years_of_my_life_disappeared_in_one_second)) — anecdote, not a pattern. ●● | Proprietary; free 100 nodes/mo; Pro $6.99/mo annual. |
| **Bear** | Fast, beautiful Markdown writing on Apple, wiki links/backlinks now built in ([links](https://bear.app/faq/how-to-link-notes-together/), [backlinks](https://bear.app/faq/how-to-use-the-info-panel-table-of-contents-and-backlinks-in-bear/)). | Apple-only and subscription fatigue; “Leaving Bear, and what the subscription actually buys” ([blog](https://cyanote.app/blog/leaving-bear/)). Todos have no dates ([docs](https://bear.app/faq/lists-and-todos-in-bear/)). ●● | Proprietary; free tier; Pro $3.99/mo or $39.99/yr. |
| **Notion** | Flexible databases + collaboration + templates; the default “all-in-one workspace”. | Offline and speed: “without offline mode, it's hard to see the point of anything else they want to roll out” ([Reddit](https://www.reddit.com/r/Notion/comments/1y0ungt/offline_mode_should_be_at_the_top_of_the_list_i/)). Notion's own docs admit pages must be marked offline one by one and only the first 50 database rows download ([docs](https://www.notion.com/help/guides/working-offline-in-notion-everything-you-need-to-know)). ●●● | Proprietary; free; Plus $10/mo annual ($12 monthly). |
| **Joplin** | Open source + E2EE + sync through your own cloud ([site](https://joplinapp.org/)). | “Joplin does not store notes as discrete files, it stores them in a sqlite database” ([forum](https://discourse.joplinapp.org/t/simply-save-text-note-files-on-a-computer-from-a-smartphone-to-a-computer-copy-paste/28278)); sync conflicts are a recurring complaint ([forum](https://discourse.joplinapp.org/t/community-feedback-sync-conflict-resolution-ui-mockups/50366)). ●●● | AGPL-3.0; free; Cloud paid. |
| **Trilium(Next)** | Deep hierarchy + cloning + scripting + self-host, scales to 100k notes ([README](https://github.com/TriliumNext/Trilium)). | “Basic Lego blocks” — simple todos need JavaScript ([critical review](https://unsubbed.co/tools/trilium-notes/)); editor indentation and weak mobile ([Reddit](https://www.reddit.com/r/Trilium/comments/1pvfmmz/i_love_trilium_but/)). ●● | AGPL-3.0; free. |
| **Zettlr** | Academic writing + citations (Zotero/JabRef) + plain Markdown ([site](https://zettlr.com/)). | No automatic backlinks; the feature request is open for years ([issue #810](https://github.com/Zettlr/Zettlr/issues/810), [discussion #2572](https://github.com/Zettlr/Zettlr/discussions/2572)). ●● | GPL; free. |
| **Foam** | VS Code + Git + wikilinks/backlinks, zero lock-in ([repo](https://github.com/foambubble/foam)). | VS Code-only, no mobile, “alpha-grade software” by its own README; no tasks/agenda. ●● | MIT; free. |
| **Capacities** | Object-based notes with daily notes, backlinks and block refs, without Notion's database ceremony ([product](https://capacities.io/product), [block refs](https://docs.capacities.io/reference/block-based-linking)). | Data-loss/export anxiety: “I've lost a lot of really important information” ([Reddit](https://reddit.com/r/capacitiesapp/comments/1vxuo70/disappointed_after_losing_files_advice_on)); links inside tables export as online Capacities links, not local files ([bug report](https://feedback.capacities.io/b/bugs/posts/post_01m8a1ht2nenesayjmby9sv508)). ●● | Proprietary; free; Pro $9.99/mo annual. |
| **Reflect** | Opens to a daily note, backlinks, local Markdown, optional AI with your own key ([site](https://reflect.app/)). | Platform limits: “Android and a plugin API are out of scope for now” ([README](https://github.com/team-reflect/reflect-open)). Mac-first, iOS second. ●● | MIT (Open); Mac free; iOS paid; Classic $10/mo. |
| **Apple Notes** | Ubiquity, speed, zero setup, deep OS integration. | Apple documents single-note export; bulk export is contested, and folders/inter-note links are lost even when it works ([2026 guide](https://harbor.my/blog/export-apple-notes) vs [contra](https://flaviocopes.com/apps/tutorials/export-all-apple-notes-mac/)); checklists “have no due dates and send no notifications” ([secondary](https://iapplist.com/apple-notes-to-do-list)); no backlinks. ●● | Proprietary; free with Apple device. |
| **Amplenote** | Notes + tasks + calendar in one app, with real backlinks and calendar sync ([pricing](https://amplenote.com/pricing), [backlinks](https://www.amplenote.com/help/backlinking_bidirectional_linking)). | “The UI Feels Chunky & Overwhelming” ([Reddit](https://www.reddit.com/r/Amplenote/comments/1js9uip/why_amplenotes_design_is_holding_it_back_and_why/)); 2026 update made basic formatting worse ([Reddit](https://www.reddit.com/r/Amplenote/comments/1x36lok/reason_10001_amplenotes_ui_is_unusable/)). ●● | Proprietary; free; Pro $5.84/mo annual. |
| **RemNote** | Flashcards + spaced repetition inside an outliner; students' “notes and Anki in one”. | Flashcard-first; not a general PKM or task tool; cloud/local-KB split. ● | Proprietary; free; Pro $8/mo annual. |
| **SiYuan** | Block refs + local workspace + open source, with a CLI ([README](https://github.com/siyuan-note/siyuan)). | `.sy` JSON is the storage format, not Markdown; third-party sync disks are explicitly unsupported because data may corrupt ([FAQ](https://github.com/siyuan-note/siyuan#faq)). ●● | AGPL-3.0; free; paid sync/cloud. |
| **Octarine** | Local Markdown + tasks + calendar, one-time Pro licence ([site](https://octarine.app/), [pricing](https://octarine.app/pricing.md)). | Young product, small ecosystem, iOS still beta. ● | Proprietary; free; Pro $79 one-time. |
| **NotePlan** | Calendar + daily notes + tasks, all in plain Markdown ([site](https://noteplan.co/)). | Apple-only and $99/yr; no free tier ([pricing](https://noteplan.co/pricing)). ●● | Proprietary; $99/yr or $12/mo. |
| **Org-mode** | The agenda, TODO states, clocking, capture, export — still unmatched ([agenda](https://orgmode.org/manual/Agenda-Views.html), [TODO](https://orgmode.org/manual/TODO-Items.html)). | “The steep learning curve was the biggest hurdle… understanding Lisp, configurations, keyboard shortcuts” ([HN](https://news.ycombinator.com/item?id=42590179)); “If you aren't an emacs person, it is not going to be a fit” (same thread). ●●● | GPL; free. |
| **Taskwarrior** | CLI speed, urgency ranking, `task next`, TUI ([taskwarrior-tui](https://github.com/kdheepak/taskwarrior-tui)). | CLI/terminal learning curve; tasks only, no notes. ●● | MIT; free. |

## 3. Per-tool notes (contested or load-bearing claims)

**Logseq.** The split is the single most important data point for orgx. Logseq OG proves demand for “outliner + Markdown files + block refs”, then stops adding features; Logseq DB proves the performance/sync argument for a database, but makes the database canonical. Logseq's own FAQ says the DB version “is always canonical” and Markdown is export-only ([DB FAQ](https://logseq.io/page/e87c7359-51f7-44fe-87b3-4a0cd9f2dee3/695feeec-88be-4c5b-8bf2-572513c2f730)). The 2.0.3 release notes now write a “desktop Markdown mirror”, which is a mirror, not the source of truth. That is precisely the trade orgx is trying to avoid.

**Obsidian.** Two 2026 facts matter. (1) Bases made database-like views native and file-backed ([Bases](https://help.obsidian.md/bases)); (2) the CLI shipped with a TUI mode, and it must talk to a running Obsidian GUI ([CLI](https://obsidian.md/cli)). So Obsidian now has table views, a terminal surface and a huge plugin ecosystem, but the terminal is a remote control, not an editor. The task gap remains: native checkboxes have no dates; the Tasks plugin layers emoji syntax on top ([Tasks](https://github.com/obsidian-tasks-group/obsidian-tasks)). Users repeatedly say Obsidian is a knowledge base, not a task manager.

**Roam.** Still the purest expression of block-level networked thought, and still charging $15/mo with no free tier while development is widely described as slow. Its mobile apps exist but are not why anyone stays. The export path (JSON/EDN) is decent for data, poor for block-ref fidelity in Markdown.

**Tana.** The outliner is genuinely novel: every bullet is a node, supertags turn nodes into typed objects, and views can render the same data as outline, table, cards, calendar or document ([views](https://outliner.tana.inc/learn/features/views)). The cost is conceptual: users must design a schema before they get value. The 2026 brand split (“Tana Outliner is staying. Nothing is being taken away”) is officially reassuring but strategically ambiguous; the new Tana is a different product with a different data model, and there is no migration path from Outliner into it that I could verify.

**Anytype.** The most serious “local-first Notion” claim: encrypted local objects, P2P sync, optional backup node, export to Markdown/JSON. But it is object-first, not outline-first, and its reliability reputation is poor. The 2026 local-only leak is a single bug thread, but it is exactly the failure mode that matters to a local-first user.

**Workflowy.** Underrated on tasks: date tags, Calendar and Timeline, mirrors, backlinks. It is the best evidence that outliner users *do* want planning views. It is also the best evidence that “cloud-only” is the deal-breaker: export is a snapshot, not a workspace.

**Bear.** The pleasant surprise: wiki links and backlinks are now first-class, and there is a CLI. The hard limits are Apple-only (Bear Web is only just arriving) and todos without dates. Bear is a writing app, not a planner.

**Notion.** Its databases are still the most flexible “tasks with dates + calendar view” in the mainstream, but the offline model is page-by-page, first-50-rows, and desktop/mobile only. That is not offline-first; it is offline-selected.

**Joplin.** Often miscategorised as “Markdown files”. It is a SQLite app with Markdown export and a sync target that looks like files. Backlinks are plugins. It is a solid E2EE notebook, not an outliner and not a planner.

**Trilium.** The most powerful hierarchy in the survey: arbitrary-depth tree, cloning, attributes, scripting, day notes, task manager, calendar collections. The price is that you build your workflow; simple todos can require JavaScript. TriliumNext is active, but the original author is out.

**Zettlr.** Excellent for academic prose and citations; not an outliner, not a task manager, and no automatic backlinks. It is a writing workbench, not a PKM graph.

**Foam.** The purest “files + VS Code + Git” option, MIT, backlinks and daily notes. No mobile, no tasks, no agenda, self-described alpha-grade.

**Capacities.** Object-based but not outline-based; it *does* have block references, which many summaries miss ([docs](https://docs.capacities.io/reference/block-based-linking)). Task management is behind Pro, and its export fidelity is the recurring anxiety.

**Reflect.** The most interesting 2026 move: a commercial app rewrote itself around a folder of Markdown, a disposable SQLite index, iCloud/Git sync and an MIT licence. It is Mac/iOS only, and tasks are still checkboxes plus a CLI command, not an agenda.

**Apple Notes.** The default that wins by being there. It exports a single note as Markdown/PDF on macOS 27; whether multi-select export works is genuinely contested — one 2026 guide reports folder-level Markdown export on macOS 26+, another reports one note at a time. Either way folders and inter-note links are lost. No backlinks, and checklists have no dates. It is a capture tool, not a system.

**Dark horses.** **Amplenote** is the closest mainstream “notes + tasks + calendar” app and the best comparator for orgx's task/agenda ambition; its weakness is UI density. **NotePlan** and **Octarine** are the closest “plain Markdown + tasks + calendar” apps; both are GUI-only, and NotePlan is Apple-only. **SiYuan** is the closest open-source “block refs + local + CLI” app, but stores JSON. **RemNote** owns the student flashcards niche and is not a general planner. **Org-mode** remains the feature ceiling; **Taskwarrior** the terminal task ceiling. **Dendron**, the other VS Code PKM contender, has been maintenance-only since 2023 ([status](https://earkeep.com/pkm-for-developers)) — a reminder that plugin-hosted note apps inherit both the host's and the maintainer's risk.

## 4. Cross-tool matrix

● = yes / native · ◐ = partial, plugin, or with a caveat · ○ = no.

| Tool | (a) Hierarchical outline | (b) Tasks with dates | (c) Agenda / planner | (d) Backlinks | (e) Fast full-text | (f) Plain files | (g) Offline | (h) TUI |
|---|---|---|---|---|---|---|---|---|
| Logseq OG | ● | ● | ○ | ● | ● | ● | ● | ○ |
| Logseq DB | ● | ● | ○ | ● | ● | ○ | ● | ○ |
| Obsidian | ◐ | ◐ | ○ | ● | ● | ● | ● | ◐ |
| Roam | ● | ◐ | ○ | ● | ● | ○ | ○ | ○ |
| Tana Outliner | ● | ● | ◐ | ● | ● | ○ | ◐ | ○ |
| Anytype | ◐ | ◐ | ○ | ● | ● | ○ | ● | ○ |
| SilverBullet | ◐ | ◐ | ○ | ● | ● | ● | ● | ◐ |
| Workflowy | ● | ● | ● | ● | ● | ○ | ◐ | ○ |
| Bear | ◐ | ○ | ○ | ● | ● | ○ | ● | ○ |
| Notion | ◐ | ● | ◐ | ◐ | ● | ○ | ◐ | ○ |
| Joplin | ○ | ◐ | ○ | ◐ | ● | ○ | ● | ◐ |
| Trilium | ● | ◐ | ◐ | ● | ● | ○ | ● | ○ |
| Zettlr | ○ | ○ | ○ | ○ | ● | ● | ● | ○ |
| Foam | ○ | ○ | ○ | ● | ● | ● | ● | ○ |
| Capacities | ◐ | ◐ | ◐ | ● | ● | ○ | ● | ○ |
| Reflect | ○ | ◐ | ○ | ● | ● | ● | ● | ◐ |
| Apple Notes | ○ | ○ | ○ | ○ | ● | ○ | ● | ○ |
| Amplenote | ◐ | ● | ● | ● | ● | ○ | ◐ | ○ |
| RemNote | ● | ◐ | ○ | ● | ● | ○ | ◐ | ○ |
| SiYuan | ◐ | ◐ | ○ | ● | ● | ◐ | ● | ◐ |
| Octarine | ◐ | ● | ● | ● | ● | ● | ● | ○ |
| NotePlan | ○ | ● | ● | ● | ● | ● | ● | ○ |
| Org-mode | ● | ● | ● | ◐ | ● | ● | ● | ● |
| Taskwarrior | ○ | ● | ● | ○ | ● | ◐ | ● | ● |

Footnotes: Obsidian's calendar/agenda is a community Bases view, not native ([Bases calendar](https://forum.obsidian.md/t/base-calendar-view/104383)). Joplin/Reflect/SiYuan/SilverBullet “TUI” means a CLI or command console, not a structural editor. Bear and Joplin are Markdown-*based* but not Markdown-*on-disk*. Notion and Bear backlinks are page-level. Roam has no true offline mode; Tana/Notion/Workflowy are cloud-first with partial offline. Trilium's “plain files” is ○ because SQLite is canonical; export is Markdown/HTML.

## 5. The gaps nobody fills

I am defining a gap as a combination that no shipping tool offers *well*, not a combination that literally does not exist. Several near-misses exist, and naming them is more useful than pretending the space is empty.

### Gap 1 — Outliner + dated tasks + agenda + plain files, in one app

| Near-miss | What it has | What it lacks |
|---|---|---|
| Logseq OG | outliner, tasks with scheduled/deadline, Markdown files | no agenda/calendar; frozen |
| Workflowy | outliner, date tags, Calendar/Timeline, backlinks | no plain files; cloud-only |
| NotePlan | Markdown files, tasks, calendar, daily notes | not an outliner; Apple-only; $99/yr |
| Octarine | Markdown files, tasks, calendar, views | not an outliner; young; iOS beta |
| Org-mode | all of it | Org syntax, Emacs, steep learning curve |

Evidence people want the missing intersection: Obsidian's own forum has a long-running request for core task/date support ([thread](https://forum.obsidian.md/t/core-plugin-for-dealing-with-tasks-and-dates/66234)); Obsidian users say “I have yet to find a good calendar as well as a timeline solution that pulls from already created notes” ([forum](https://forum.obsidian.md/t/base-calendar-view/104383)); Logseq users built their planning around `scheduled`/`deadline` and queries because there is no agenda; Workflowy shipped Calendar/Timeline, which is evidence outliner users want planning views, not a niche.

### Gap 2 — A terminal-native structural editor with notes + tasks + agenda

Only Org-mode (and Taskwarrior for tasks alone) occupies this. Obsidian's CLI/TUI is the strongest signal that the terminal is no longer a fringe surface: it shipped in 1.12 with autocomplete, history and `daily:append` ([CLI](https://obsidian.md/cli)), and the press reaction was “I stopped opening the app” ([XDA, Jul 2026](https://www.xda-developers.com/obsidian-cli-terminal-workflow/), blog). But it is a command console driving a GUI; you cannot edit the outline structurally in it. Org-mode users repeatedly cite the learning curve and Emacs coupling as the barrier ([HN](https://news.ycombinator.com/item?id=42590179)). The gap is not “a TUI for notes”; it is “Org-mode's model without Emacs”.

### Gap 3 — Task state as plain text on a node, not a database property

Org-mode's TODO keywords are text and survive any editor ([TODO](https://orgmode.org/manual/TODO-Items.html)). Logseq OG had `TODO` keywords; Logseq DB moved them to `Status`/`Priority`/`Deadline` properties ([changes](https://github.com/logseq/docs/blob/master/db-version-changes.md)). Obsidian's Tasks plugin encodes dates as emoji syntax ([Tasks](https://github.com/obsidian-tasks-group/obsidian-tasks)). Nobody in the Markdown world has a clean, human-readable, app-independent task grammar that also supports agenda queries. That is a real gap, and it is exactly the “thought can become a task without changing what it is” thesis.

### Gap 4 — Local-first mobile without a sync subscription or a cloud account

Obsidian Sync is $4/mo ([pricing](https://obsidian.md/pricing)); Logseq Sync is $5/mo; Reflect Open relies on iCloud Drive or Git and explicitly excludes Android ([README](https://github.com/team-reflect/reflect-open)); Octarine leaves sync to the user. Apple Notes is free but Apple-only. The only free, cross-platform, file-based sync that “just works” is still the user's own Dropbox/Syncthing/Git, which is a setup tax, not a product. People do pay to avoid it, which is evidence of demand.

### Gap 5 — Agenda over arbitrary documents without a query language

Org-mode can build an agenda from a list of files ([Agenda Files](https://orgmode.org/manual/Agenda-Files.html)). Every other tool makes you learn a query language (Logseq queries, Dataview, Tasks, Bases formulas) or design a database first (Notion, Tana, Anytype). The repeated complaint is not “I want more query power”; it is “I want to see what is due today across everything I wrote” (Obsidian task threads; Logseq scheduled/deadline workflows). That is a product gap, not a power-user gap.

### Gap 6 — One surface for capture and long-form prose

Outliners (Logseq, Roam, Tana, Workflowy) are fast to capture but poor for long-form writing; prose tools (Obsidian, Bear, Zettlr, Ulysses) are good at long-form but weak at block-level structure. Tana added a “document view” precisely because an outline is not always the right rendering ([views](https://outliner.tana.inc/learn/features/views)). orgx's “Node = heading + body text” is an attempt to sit between the two; no incumbent does that cleanly with tasks and agenda attached.

### What is *not* a gap (avoid motivated reasoning)

- “Notes + tasks + calendar + plain files” is **not** empty: NotePlan and Octarine ship it. The gap is the *outliner + agenda + TUI* intersection, not the basic combination.
- “Backlinks” are table stakes; every serious PKM tool has them except Zettlr and Apple Notes.
- “Local-first” is no longer rare: Logseq, Obsidian, Anytype, SilverBullet, Reflect, SiYuan, Octarine, NotePlan and Org-mode all qualify to some degree. The differentiator is *plain text as the source of truth*, not local storage.
- “Open source” is not a user-visible feature for most buyers; Logseq, Joplin, Trilium and SiYuan are open source and still lose users on UX/reliability. Do not treat licence as a substitute for product quality.

## Candidate features worth stealing

- **Agenda as a first-class buffer across the whole workspace** — one key opens today/this week, grouped by file and state, with direct jump-to-node ([Org-mode agenda](https://orgmode.org/manual/Agenda-Views.html)).
- **TODO keywords as plain text states with fast cycling** — `TODO`/`NEXT`/`WAITING`/`DONE` on the node line, no database required ([Org-mode TODO](https://orgmode.org/manual/TODO-Items.html)).
- **Scheduled vs deadline as distinct dates** — “when I will work on it” vs “when it must be done”, a distinction most tools collapse ([Org-mode deadlines](https://orgmode.org/manual/Deadlines-and-Scheduling.html)).
- **Block/node references that render the referenced node inline** — transclusion, not just a link ([Logseq block refs](https://github.com/logseq/docs/blob/master/db-version.md), [Amplenote transclusion](https://www.amplenote.com/help/transclusion)).
- **A linked-references panel that shows the surrounding context**, not just a list of files ([Logseq linked references](https://docs.logseq.com/#/page/linked%20references), [Amplenote backlinks](https://www.amplenote.com/help/backlinking_bidirectional_linking)).
- **Mirrors: the same node in several places, edited once** — the cleanest answer to “this task belongs to two projects” ([Workflowy mirrors](https://community.workflowy.com/t/mirrors/1645)).
- **Date tags with natural-language input and a calendar/timeline view** ([Workflowy dates](https://workflowy.com/help/tags-dates), [Workflowy calendar](https://workflowy.com/help/plan-with-calendar)).
- **Typed nodes without leaving the outline** — a tag that adds fields, not a separate database page ([Tana supertags](https://outliner.tana.inc/learn/features/supertags)).
- **Saved views over plain files** — table/list/calendar from frontmatter, no import step ([Obsidian Bases](https://help.obsidian.md/bases)).
- **Task queries that edit in place** — tick a box in the query, the source line changes ([Obsidian Tasks](https://github.com/obsidian-tasks-group/obsidian-tasks)).
- **A disposable index over files** — SQLite for speed, files remain canonical, index rebuilds from scratch ([Reflect Open](https://github.com/team-reflect/reflect-open)).
- **Terminal capture that appends to today's note** — `daily:append` is the one CLI verb that earns its keep ([Obsidian CLI](https://obsidian.md/cli)).
- **One node in multiple tree positions (cloning)** — hierarchy without duplication ([Trilium cloning](https://docs.triliumnotes.org/user-guide/concepts/notes/cloning)).
- **Day notes that automatically collect that day's tasks** — journal and agenda in one page ([Trilium day notes](https://triliumnext.github.io/Docs/Wiki/day-notes.html), [Trilium task manager](https://triliumnext.github.io/Docs/Wiki/task-manager.html)).
- **A “stuck projects” view** — projects with no next action, the single most useful GTD query ([Org-mode agenda](https://orgmode.org/manual/Agenda-Views.html)).
- **Fast state filtering from the keyboard** — `task next` / urgency list, no mouse, no dashboard ([Taskwarrior](https://taskwarrior.org/), [taskwarrior-tui](https://github.com/kdheepak/taskwarrior-tui)).
- **Plain-text export that preserves IDs and hierarchy**, not a lossy Markdown flattening ([Logseq DB export caveat](https://discuss.logseq.com/t/how-to-go-back-from-logseq-db-version-to-logseq-og/34773)).
- **A one-time-price, local-files licence** — a real differentiator against subscription fatigue ([Octarine pricing](https://octarine.app/pricing.md)).
