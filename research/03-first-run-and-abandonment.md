# First run and abandonment

**Scope.** This file covers three questions for orgx: (A) what a brand-new user actually sees and must do in the first minute of eight note tools; (B) why people stop using five of them, grouped by cause type; and (C) whether progressive disclosure has real evidence behind it and how shipping tools teach advanced features after the first run. It is research only, not design. Sources are official docs/source code where possible; hands-on teardowns, forum posts and essays are labelled as such. Timings are **not** measured stopwatch data — no public dataset of first-run timings exists for these tools, so the time column is a qualitative estimate derived from the documented number of steps, and is marked as such. Where I could not reach a primary source (Roam's site is a login-gated SPA), I say so.

---

## A. First run

### A.0 How the columns were counted

| Column | Rule |
|---|---|
| **Decisions before first character** | Distinct choices the user must commit to before a text cursor accepts input: storage location, name, mode, account, file path. Opening the app and clicking once does not count. Reading is not a decision. |
| **Concepts introduced on screen** | Distinct named things the UI or bundled onboarding asks the user to hold in mind *before* typing (e.g. vault, graph, block, page, journal, workspace). Synonyms for the same thing count once. |
| **Time to first keystroke** | Estimate from the documented step count, not measurement. "Fast" ≈ cursor is live after one modal decision; "medium" ≈ 3–5 UI steps; "slow" ≈ user must first acquire a mental model or leave the app for docs. |

### A.1 The documented first-run sequence, in order

| Tool | Ordered first-run steps (as documented) |
|---|---|
| **Logseq** | 1. Launch → "you'll see the following screen telling you to open a local directory" ([docs: create a new graph](https://github.com/logseq/docs/blob/master/pages/How%20to%20create%20a%20new%20graph.md)). 2. Pick a folder. 3. App opens **today's Journals page**, cursor ready ([docs: Journals page](https://github.com/logseq/docs/blob/master/pages/Getting%20started%20with%20the%20Journals%20page.md)). 4. The graph you just created already contains a tutorial page: "Hi, welcome to Logseq!" with seven numbered steps covering `[[ ]]`, `(( ))`, `/` commands, block embeds, tags, TODO cycling and graph view ([tutorial.md](https://github.com/logseq/docs/blob/master/pages/tutorial.md)). |
| **Obsidian** | 1. Launch → "The first time you open Obsidian, you'll be asked to add a new vault. You have two options, either create a new empty vault, or use an existing folder." ([Create a vault](https://help.obsidian.md/Getting+started/Create+a+vault)). 2. Create → name → Browse location → Create (three sub-steps). 3. Empty vault. 4. `Ctrl/Cmd+N`, type a note name, `Enter`, type ([Create your first note](https://help.obsidian.md/Create+your+first+note)). The help page also points at a **Sandbox vault** "to explore other features". |
| **Bear** | 1. Launch. 2. A bundled note, **"Welcome to Bear"**, explains the three columns (Sidebar / Notes List / Editor), the style panel and note linking, then links onward to a second note, "Organize and publish" ([copy of the bundled note, with `bear://` callback links](https://xtmgah.github.io)). 3. Click New Note → type; "The first line of every note is its title" ([Bear: get started](https://blog.bear.app/2023/07/get-started-with-bear)). iCloud/Apple ID only matters for sync. |
| **Workflowy** | 1. **Account required**: "You need a WorkFlowy account to continue" ([signup gate](https://workflowy.com/accounts/signup_or_login/?next=/teams/signup/)). 2. Land on one infinite list. 3. Four ideas are the whole onboarding: "Write anything… Press `Enter`", "Press `Tab` to indent", "Click any bullet and it becomes your whole world", "Start typing and your document filters" ([Get started](https://workflowy.com/help/get-started)). |
| **Notion** | 1. Sign up with work email → emailed code (no password). 2. Profile. 3. "Choose how you will use Notion". 4. "Say how you heard about Notion". 5. "Pick the kind of work you do". 6. "Choose what you want to get done". 7. Offer to connect Gmail/Calendar. 8. Invite team. 9. Choose plan (Business trial or Free). 10. Get the desktop app. 11. Land on a **"Welcome to Notion" checklist page** that is itself made of Notion blocks ([teardown, 14 screens, recorded 3 Nov 2026](https://useronboarding.academy/onboarding-teardowns/notion)). |
| **Roam** | 1. Create account / start 31-day trial. 2. Create or open a graph. 3. Land on **today's Daily Notes page**. 4. Learn `[[ ]]`, `(( ))`, Tab indent, `Ctrl/Cmd+U` search, `/` menu from the help panel at bottom right ([beginner walkthrough](https://nesslabs.com/roam-research-beginner-guide)). A first-hand tutorial author describes the arrival: "it's very overwhelming when you first open roam because you don't really know what to do" ([video transcript](https://www.youtube.com/watch?v=qwZTagG3RRo)). |
| **Apple Notes** | 1. Launch. 2. If more than one account exists, notes are "organized first by … accounts (iCloud or On My Mac, for example)" ([About accounts and folders](https://support.apple.com/en-ge/guide/notes/notc3b2d538b/mac)); on a Mac already signed into iCloud this is effectively pre-decided. 3. Click **Create a note** in the toolbar → type ([Get started with Notes](https://support.apple.com/en-ge/guide/notes/get-started-apd441e46563/mac)). |
| **Emacs + Org (stock)** | 1. Launch → the **"GNU Emacs"** splash buffer. 2. Links are `Emacs Tutorial`, `Emacs Guided Tour`, `View Emacs Manual`, plus warranty/copying/ordering; the "Useful tasks" section adds `Visit New File`, `Open Home Directory`, `Customize Startup` ([`lisp/startup.el`](https://github.com/emacs-mirror/emacs/blob/emacs-30/lisp/startup.el), [Emacs manual: Entering Emacs](https://www.gnu.org/software/emacs/manual/html_node/emacs/Entering-Emacs.html)). 3. To write Org you choose `Visit New File` (`C-x C-f`), type a path — conventionally ending `.org` — and `RET`. Org is bundled since Emacs 22.1, so nothing is installed ([Org for beginners](https://orgmode.org/worg/org-tutorials/org4beginners.html)). Nothing on the splash screen mentions Org. |

### A.2 Decisions, concepts, time

| Tool | Decisions before first char | Concepts on screen before typing | Time to first keystroke | Dominant first-run cost |
|---|---|---|---|---|
| Apple Notes | **0–1** (which account; usually pre-set) | ~2–3 (note, folder, account) | **Fast** | None; nothing to learn |
| Bear | **0** (1 if enabling sync) | ~3 (note, tag, three-pane layout) | **Fast** | None; welcome note is optional reading |
| Workflowy | **1–2** (account creation) | **1** (the bullet) + zoom + search | **Fast after signup** | Account gate, not comprehension |
| Logseq | **1** (folder) — plus a second, newer decision: file graph vs DB graph | ~8–11 (graph, journal, page, block, `[[]]`, `(())`, slash command, TODO, linked refs, sidebar, graph view) | **Fast** (cursor live on the journal) | Concept load arrives immediately after the cursor |
| Obsidian | **3–4** (vault mode, name, location, note name) | ~4 (vault, note, Markdown, link) | **Medium** (4 documented UI steps) | A storage abstraction ("vault") before any content exists |
| Emacs + Org | **2–3** (tutorial vs new file; file path; knowing `.org` matters) | ~6–8 (buffer, file, point, key chord, major mode, tutorial, manual) | **Slow** (must choose a path in a filesystem before typing) | Unfamiliar interaction model, no Org-specific entry point |
| Roam | **2–3** (account, graph) | ~8–10 (daily note, page, block, `[[]]`, `(())`, graph, sidebar, magic bar, shortcuts) | **Medium** | "What am I supposed to do here?" |
| Notion | **5 setup questions** + plan + optional offers | ~8+ (workspace, page, block, subpage, database, template, teamspace, slash command) | **Slow** (14 documented screens) | Personalisation interview before any writing |

Notes on contested cells:

- **Logseq's second decision is new.** Since the 2.0 split there are two products: file-based "Logseq OG" and a database-backed app whose canonical store is `db.sqlite`. The project's own README says the DB version is beta and "data loss is possible" ([summary with the quoted README](https://kompozy.io/news/logseq-2-0-db-version-beta); [official DB update thread](https://discuss.logseq.com/t/whats-new-with-logseq-db-april-26-2026/34977)). A new user in late 2026 therefore meets a storage-model decision that did not exist in 2023. This is a *regression* in first-run simplicity caused by an architecture migration.
- **Obsidian's "vault" is the single most-cited trip-up.** A hands-on 2026 test puts it plainly: "The first launch opens not on a note but on a screen asking what to do about a vault. It trips people up, but there's only one thing to do" ([hands-on account](https://simplememofast.com/en/obsidian/getting-started)). Same source measured "under 15 minutes" from install to first note + link + graph — that is one tester's session, not a benchmark.
- **Emacs' splash screen is genuinely helpful and genuinely irrelevant to Org.** It offers a tutorial, a guided tour and a manual, but none of them is about Org. The Org-specific path is `C-h i` → Org manual, or the Worg beginner tutorial — i.e. the user must already know Org exists as a separate thing.
- **Roam's own pricing page could not be read** (JavaScript app, no static content). Trial length and price ($15/mo, no free tier) are taken from secondary reviews and should be re-verified before being quoted as fact.

### A.3 What the evidence actually supports about friction and adoption

There is **no public dataset** linking first-run friction to adoption for these tools. Anyone quoting a percentage for "users who abandon at vault creation" is quoting vendor marketing. What the evidence does support:

| Claim | Strength | Evidence |
|---|---|---|
| Low first-run friction is achievable and is treated as a product feature by the tools that have it. | Strong | Apple Notes needs one click; Bear ships a welcome note and zero decisions; Workflowy's entire onboarding is four sentences ([Workflowy](https://workflowy.com/help/get-started)). |
| Friction before value is a *known* churn mechanism in software generally. | Moderate, and mostly vendor-sourced | The SaaS onboarding literature is dominated by unsourced numbers ("40–60% onboarding abandonment"). I found no primary study. Treat all such figures as marketing until traced. |
| High first-run friction does **not** prevent devoted adoption — it filters for a population. | Strong | Org-mode and Roam are the two highest-friction entries here, and both produced unusually committed users ("I'm on my seventh year… I can still be using org-mode" — [HN](https://news.ycombinator.com/item?id=44655385)). |
| First-run friction is **rarely the stated reason people quit**. | Strong, and the most useful finding | In the abandonment corpus in Part B, people who leave cite sync, performance, data trust and project direction. "Overwhelming" appears at the start ("I've been trying to use this app for over two months, but whenever I start, there's too much to learn" — [r/ObsidianMD](https://www.reddit.com/r/ObsidianMD/comments/1rhsk7x/very_overwhelming/)), but it is an *entry filter*, not usually the exit reason. |
| A blank canvas is not the same as simplicity. | Moderate (opinion, well-argued) | "The blank canvas isn't a bug. It's a design philosophy… It's paralyzing if you just need to write something down" ([Unmarkdown](https://unmarkdown.com/blog/obsidian-is-too-complicated)). |

The defensible synthesis: **first-run friction controls who starts; lifecycle trust controls who stays.** They are different funnels and should be measured separately. A tool can be slow to start and still retain fiercely (Org); a tool can be instant to start and still lose people (Apple Notes users leaving for structure). The failure mode that kills a product is not "hard to start" but "easy to start, then betrays you later" — which is exactly the pattern in Part B.

---

## B. Abandonment

Grouping rule: **(i) inherent** = the cost comes from the tool's model and would persist even if perfectly implemented; **(ii) implementation** = bugs, performance, data loss, sync; **(iii) lifecycle/trust** = direction changes, pricing, abandonment, uncertainty. Quotes are verbatim; where the source is a blog/essay rather than the user's own words, it is marked.

### B.1 Org-mode

| Category | Documented cause | Representative quote | Link |
|---|---|---|---|
| (i) Inherent | The model is Emacs. Org's power is its integration with agenda, calendar, mail, git — which does not port. | "Org Mode *is* that good, but part of its goodness is due to being in Emacs." | [HN](https://news.ycombinator.com/item?id=44657420) |
| (i) Inherent | Configuration is an unbounded second job; users describe it as a rabbit hole. | "I recently realized that I've been getting a bit too deep into the org mode rabbit hole for the past three years." | [r/emacs](https://www.reddit.com/r/emacs/comments/6suy3m/realized_that_org_mode_is_a_rabbit_hole/) |
| (ii) Implementation | Mobile is third-party and sync is manual/conflict-prone. | "I do not have time and patience for sync conflicts in 2025. It can work but I have to be very cautious, and iCloud sync being a bit mysterious does not help." | [HN](https://news.ycombinator.com/item?id=44658359) |
| (ii) Implementation | Basic ergonomics are missing out of the box (pasting images). | "The friction of doing this in vanilla org-mode is the only reason I'm not doing everything in org-mode." | [HN](https://news.ycombinator.com/item?id=44658152) |
| (ii) Implementation | "90% working" integrations. | "It's like every single functionality only works 90%, and breaks on the last 10% required to actually be a valid alternative." | [HN](https://news.ycombinator.com/item?id=44659437) |
| (iii) Lifecycle | **Inverted risk**: the fear is not abandonment but irrelevance/stagnation, which users treat as a feature. | "I can still be using org-mode, and it will always work as I learned it." | [HN](https://news.ycombinator.com/item?id=44656372) |
| (iii) Lifecycle | Attrition after a genuine attempt, not a rage-quit. | "I used Org-Mode for about a year then gave up on it." | [HN](https://news.ycombinator.com/item?id=44659456) |

Note: no credible "Org was abandoned" claim exists — it ships with Emacs and is maintained on its own release cadence. The Org risk profile is the opposite of Logseq's.

### B.2 Logseq

| Category | Documented cause | Representative quote | Link |
|---|---|---|---|
| (i) Inherent | Outliner-first is wrong for long prose; queries are a language. | "hard to master query language for power users" | [Logseq forum, 2023](https://discuss.logseq.com/t/im-moving-my-main-graph-away-from-logseq-here-are-the-reasons-why/15229) |
| (ii) Implementation | Performance and memory on real graphs. | "slow UI with bigger graphs, navigating Logseq doesn't feel snappy"; a reply confirms "Logseq uses ~5 GB of RAM on your system. This is not normal for any program, it looks like a memory leak" | [same thread](https://discuss.logseq.com/t/im-moving-my-main-graph-away-from-logseq-here-are-the-reasons-why/15229) |
| (ii) Implementation | Sync requires the whole graph everywhere; two graphs open misbehave. | "When I want to quickly add a note from my phone it syncs all content (often via cellular network)… I don't want to sync all of it to my phone." | [same thread](https://discuss.logseq.com/t/im-moving-my-main-graph-away-from-logseq-here-are-the-reasons-why/15229) |
| (ii) Implementation | Mobile auth/crash failures; search misses content. | "Can't login right now to beta or pre-beta desktop app without Logseq immediately crashing." / "right now I have to login around 25% of the time I open the app" | [Logseq forum, Apr 2026](https://discuss.logseq.com/t/leaving-logseq-alternative-suggestions/34942) |
| (iii) Lifecycle | Two-year rewrite with no roadmap, no ETA, file version frozen. | "There's been almost zero transparency. no roadmap, no ETA, no real sense of how far along" | [r/logseq](https://www.reddit.com/r/logseq/comments/1kwju84/why_do_you_still_stick_with_logseq/) |
| (iii) Lifecycle | Explicit fear of being an alpha tester. | "Just switched to Obsidian. I'll probably come back if db ever exists as a well polished and supported product. Not interested in abandonware or being an alpha tester." | [r/logseq](https://www.reddit.com/r/logseq/comments/1lph1et/would_you_recommend_logseq_to_new_knowledge) |
| (iii) Lifecycle | Silence itself is the churn driver. | "it sucks, we all love logseq and want it to succeed, but having zero idea what is going on makes it really difficult to stick around." | [Logseq forum](https://discuss.logseq.com/t/leaving-logseq-alternative-suggestions/34942) |

### B.3 Obsidian

| Category | Documented cause | Representative quote | Link |
|---|---|---|---|
| (i) Inherent | Unlimited structure means the user is the architect; configuration competes with writing. | "flexibility has a cost: you have to configure it to do anything" (essay) | [Mem guide](https://get.mem.ai/guides/why-people-leave-obsidian) |
| (i) Inherent | Plugin ecosystem turns note-taking into a hobby. | "I jumped into plugins way too soon, and I found I messed around with plugins more than I wrote notes." | [r/ObsidianMD](https://www.reddit.com/r/ObsidianMD/comments/1jma0tw/small_rant_arguments_against_relying_on_plugins) |
| (i) Inherent | Overwhelm at the start is a recurring self-report. | "I've been trying to use this app for over two months, but whenever I start, there's too much to learn, and I get overwhelmed." | [r/ObsidianMD](https://www.reddit.com/r/ObsidianMD/comments/1rhsk7x/very_overwhelming/) |
| (ii) Implementation | Mobile dies on large vaults. | "on my iPhone 14 Pro, the app becomes almost completely unusable… I can't interact with anything – not even disable plugins – because it just locks up entirely" | [Obsidian forum](https://forum.obsidian.md/t/performance-issues-on-iphone-14-pro-with-large-vault-40-000-notes-using-obsidian-sync/98759) |
| (ii) Implementation | Sync is the paid path and still slow/unreliable for some. | "it takes anywhere from 15 minutes to never happening at all with Obsidian Sync" | [r/ObsidianMD](https://www.reddit.com/r/ObsidianMD/comments/10meaps/obsidian_sync_is_too_slow/) |
| (ii) Implementation | Plugin breakage on update; no sandbox. | "Every time Obsidian updates, there's a chance one of your plugins will stop working" (quoted in essay) | [Unmarkdown](https://unmarkdown.com/blog/obsidian-is-too-complicated) |
| (iii) Lifecycle | **Lowest lifecycle risk of the five.** Local files; app is free with no sign-up. | "Free without limits. No sign-up required." | [Pricing](https://obsidian.md/pricing) |
| (iii) Lifecycle | Commercial licence anxiety — **changed recently**: no longer required. | "No. You are not *required* to pay for a commercial license" | [Pricing FAQ](https://obsidian.md/pricing) |

Flag: the "commercial use requires a licence" belief is still widely repeated in 2026 blog posts and was true until Obsidian changed it; several 2026 comparison articles still state it as a requirement. This is a live example of stale third-party documentation creating a false lifecycle cost.

### B.4 Roam

| Category | Documented cause | Representative quote | Link |
|---|---|---|---|
| (i) Inherent | Everything is a block; prose fights the editor. | "For people who think in paragraphs, forcing every sentence into a nested bullet is friction that compounds daily." (analysis) | [Flow Productivity](https://www.flowproductivity.space/blog/roam-research-alternative) |
| (i) Inherent | The graph does not produce insight by itself; the promise overshoots. | "The tool-vs-thinking gap… Graphs grew; insight did not." (analysis) | [Build First Brain](https://buildfirstbrain.com/journal/why-roam-research-felt-like-magic-and-why-it-faded) |
| (ii) Implementation | Performance degrades with graph size; typing lag reorders characters. | Issue title: "Lag during typing is causing characters to be re-ordered during auto completion" | [Roam issue #449](https://github.com/Roam-Research/issues/issues/449) |
| (ii) Implementation | Data loss / sync failures reported repeatedly. | "since yesterday I'm experiencing data loss in roam. I write notes, then refresh the page and note is not saved correctly." (user group post) | [Facebook group](https://www.facebook.com/groups/roamresearch/posts/1925696131648802/) |
| (iii) Lifecycle | Price with no free tier underneath it. | "the price of the app was a bit too high, it's development too intransparent and it's continued existence too uncertain" (first-hand switch account) | [YouTube](https://www.youtube.com/watch?v=eX15p1tOeis) |
| (iii) Lifecycle | Cloud-only: ownership is a promise, not a property. | "First is data ownership. But what does it mean to own your own notes? For me, that partly means being able to access your notes at any time" (a former investor) | [YouTube](https://www.youtube.com/watch?v=AWUk8-6yG2g) |
| (iii) Lifecycle | Founder/community controversy accelerated early-adopter exit. | "Founder controversies drove user exodus" (analysis, contested — treat as claim not fact) | [RapidDev](https://www.rapidevelopers.com/clone/roam-research) |

### B.5 Notion

| Category | Documented cause | Representative quote | Link |
|---|---|---|---|
| (i) Inherent | Databases + blocks + subpages is a large model to hold; the blank page returns. | "nothing says which of the many first steps to take" (teardown) | [UserOnboarding.Academy](https://useronboarding.academy/onboarding-teardowns/notion) |
| (i) Inherent | The workspace arrives pre-filled with choices, so the user must decide what kind of user they are before writing. | "the workspace opens already filled… the cost is that nothing says which of the many first steps to take" (teardown) | [UserOnboarding.Academy](https://useronboarding.academy/onboarding-teardowns/notion) |
| (ii) Implementation | Latency; pages that used to be instant. | "Pages that used to open instantly now take forever to load, and switching" | [r/Notion](https://www.reddit.com/r/Notion/comments/1ng38hl/notion_unbearably_slow_since_the_offline_update) |
| (ii) Implementation | Large databases degrade. | "Notion being unable to handle the load of large databases. I spent a long time setting up" | [r/Notion](https://www.reddit.com/r/Notion/comments/1cvyr9i/honest_notion_question) |
| (ii) Implementation | Offline arrived very late — August 2025 — and only for "the most essential blocks". | "We're excited to finally say it: you can access pages… offline." | [Notion 2.53 release](https://www.notion.com/releases/2025-08-19) |
| (iii) Lifecycle | AI folded into the tier gate: the price of AI is the Plus→Business jump. | Business $20/seat vs Plus $10/seat, AI included only from Business | [Notion pricing](https://www.notion.com/pricing), [analysis](https://pricinginnovation.substack.com/p/notion-pricing-update) |

### B.6 Cross-cutting

| Observation | Evidence |
|---|---|
| **Implementation failures dominate the exit reasons**, not model mismatch. Sync, speed and data loss appear for every tool that has a server or an index. | B.1–B.5 above; Logseq and Roam are the extreme cases. |
| **The most damaging failure is silent divergence between what the app shows and what is on disk.** Logseq's "login 25% of the time" and Roam's "refresh and it's not saved" are the same fear. | [Logseq forum](https://discuss.logseq.com/t/leaving-logseq-alternative-suggestions/34942), [Roam FB](https://www.facebook.com/groups/roamresearch/posts/1925696131648802/) |
| **Architecture migrations are trust events, not technical events.** Logseq's DB rewrite converted a file-based promise into a beta disclaimer. | "data loss is possible so we recommend automated backups" — [Logseq 2.0 beta README, quoted](https://kompozy.io/news/logseq-2-0-db-version-beta) |
| **Tools with files-on-disk have the lowest lifecycle risk**, because leaving is copying a folder. Obsidian's abandonment complaints are about effort, not captivity. | [Obsidian pricing](https://obsidian.md/pricing), [Unmarkdown](https://unmarkdown.com/blog/obsidian-is-too-complicated) |
| **Free-tier absence is a churn accelerant only when a free substitute exists.** Roam lost to free Logseq/Obsidian; Notion's paid tiers survive because nothing free is equivalent. | [Roam pricing analysis](https://mentalclone.com/blog/roam-research-alternative), [Notion pricing](https://www.notion.com/pricing) |

---

## C. Progressive disclosure

### C.1 Evidence that it helps

| Source | Claim | Number / detail |
|---|---|---|
| [NN/g, *Progressive Disclosure* (Nielsen, 2006)](https://www.nngroup.com/articles/progressive-disclosure) | Defer secondary options; show "only a few of the most important options" first. Improves **learnability, efficiency, error rate** — 3 of usability's 5 components. | Warns: more than 2 disclosure levels has "low usability"; the route to the second level must be visible and labelled with strong information scent. |
| [Carroll & Carrithers, *Training Wheels in a User Interface*, CACM 27(8), 1984](https://cacm.acm.org/research/training-wheels-in-a-user-interface/) | Blocking advanced features during initial learning improved both initial **and later** performance. | Initial: 26% / 21% faster on task; 69% / 21% more facts learned; 28% higher satisfaction. Later, with training wheels removed: **52% faster, 10% more facts** ([NN/g summary of both studies](https://www.nngroup.com/articles/training-wheels-user-interface/)). Caveat: 1984 word-processor studies, small samples. |
| [Apple HIG, Layout](https://developer.apple.com/design/human-interface-guidelines/layout) | "Use progressive disclosure to make layouts cleaner and easier to interact with." | Prescribes disclosure triangles, menus, nested views. |
| [Apple HIG, Disclosure controls](https://developer.apple.com/design/human-interface-guidelines/disclosure-controls) | "Use a disclosure control to hide details until they're relevant." | Requires a descriptive label: "Make sure your labels indicate what is disclosed or hidden, like 'Advanced Options.'" |
| [Microsoft, UX checklist for desktop apps](https://learn.microsoft.com/en-us/windows/win32/uxguide/top-violations) | Use More/Fewer progressive disclosure for advanced or rarely used items. | **"Don't hide commonly used items, because users might not find them."** |
| [Microsoft, Progressive Disclosure Controls](https://learn.microsoft.com/en-us/windows/win32/uxguide/ctrl-progressive-disclosure-controls) | The control must be recognisable as a disclosure control "based on the control's visual appearance alone". | Single chevron = in place; double chevron = pop-up menu. |

### C.2 Counter-evidence and limits

| Source | Finding | Why it matters for "reveal power later" |
|---|---|---|
| [NN/g, *User Expertise Stagnates at Low Levels* (2013)](https://www.nngroup.com/articles/stagnating-expertise) | Long-term users know "only a tiny fraction" of available commands; expertise flattens "and barely moves thereafter". | Revealing power later assumes the user comes looking. Mostly they do not. |
| Same | Microsoft's pre-Office-2007 research: most "new feature" requests were for features **that had shipped years earlier**. The ribbon was a discoverability fix, not a feature release. | The problem is not too few features; it is invisible ones. |
| Same | Users' reaction when finally shown a feature: "Wow, I didn't know that this app could do that." | Discovery has to be *pushed*, not merely *available*. |
| Same | Levers that work: fewer features, visible features, visible signifiers, just-in-time learning, teachable moments, forgiveness/undo, low-commitment previews. | "Sure, you can use progressive disclosure to hide advanced features, but you must offer users a visible way to unhide them." |
| [uxpatterns.dev, Search field vs command palette](https://uxpatterns.dev/pattern-guide/search-field-vs-command-palette) | Command palette discoverability: **"Weak to medium"**; "visible search… is easier to discover, easier to teach". | A TUI whose only path to power is a shortcut is a power-user tool by construction. |
| [Command-palette pattern analysis](https://github.com/mjmirza/patterns/blob/main/patterns/26-interaction-hci/command-palette-ux.md) | "invisible until the shortcut is already known" | The palette is a *speed* layer for people already onboarded; it is not an onboarding layer. |
| [NN/g, progressive disclosure](https://www.nngroup.com/articles/progressive-disclosure) | "designs that go beyond 2 disclosure levels typically have low usability" | "Basic → Advanced → Advanced-er" is a trap. One hidden layer. |

Honest gap: I found **no peer-reviewed study** of command palettes as a discovery mechanism. The claims for and against are practitioner analyses. The NN/g stagnation findings are the strongest empirical anchor, and they cut against pure hiding.

### C.3 How shipping tools teach advanced features after the first run

| Tool | Mechanism | What is actually distinctive |
|---|---|---|
| **Emacs** | `C-h t` / the splash "Emacs Tutorial" link; `C-h r` manual; `C-h k` / `C-h f` / `C-h v` / `C-h m` self-documentation | The tutorial is **a buffer of real text the user edits while reading it**: "This is a copy of the Emacs tutorial text… Later on we will instruct you to try various commands to alter this text" ([TUTORIAL source](https://github.com/emacs-mirror/emacs/blob/master/etc/tutorials/TUTORIAL)). Learning is doing the actual operation on the actual artefact. |
| **Emacs 30** | **which-key is now bundled** | "displays a table of key bindings upon entering a partial key chord and waiting for a moment… if you enter 'C-x' and wait for one second, the minibuffer will expand with all available key bindings that follow 'C-x'" ([etc/NEWS](https://github.com/emacs-mirror/emacs/blob/emacs-30/etc/NEWS)). This is progressive disclosure with a *built-in discovery affordance*: the tree is hidden, but pressing a prefix reveals the next level in place. |
| **Vim** | `vimtutor` | ~25–30 minutes, seven lessons, "learning by doing, not memorization"; it opens a **copy** so mistakes are free ([Vim school](https://vimschool.netlify.app/introduction/vimtutor)). |
| **Obsidian** | Changelog as prose, per release, with `New` / `Improvements` / `No longer broken` sections; in-app release notes; a Sandbox vault | Features are announced as sentences a human reads, not as a feature matrix: "Date and time properties now have a calendar and time picker that follows your theme" ([changelog](https://obsidian.md/changelog)). Existing users learn by reading release notes, not by re-onboarding. |
| **Logseq** | Docs *are* a graph; the tutorial is a page inside the user's own graph; per-release Changelog page in the docs graph | The tutorial is not a separate manual — it is content the user can edit, break, and link from. Onboarding and the product share one medium. ([tutorial.md](https://github.com/logseq/docs/blob/master/pages/tutorial.md), [Changelog](https://github.com/logseq/docs/blob/master/pages/Changelog.md)) |
| **Notion** | The "Getting Started" checklist is built from Notion blocks (checkboxes, a toggle, a sub-page) | "the onboarding is built from Notion's own blocks… so learning about the page teaches the product at the same time" ([teardown](https://useronboarding.academy/onboarding-inspirations/notion-intial-onboarding)). |

### C.4 What the evidence does and does not support

**Supported:**

1. Reducing the initial set improves learning and later performance on the advanced set (Carroll 1984, via [NN/g](https://www.nngroup.com/articles/training-wheels-user-interface/)).
2. Hiding things is safe **only** when the route to unhide is visible, labelled, and one layer deep ([NN/g](https://www.nngroup.com/articles/progressive-disclosure); [Apple](https://developer.apple.com/design/human-interface-guidelines/disclosure-controls); [Microsoft](https://learn.microsoft.com/en-us/windows/win32/uxguide/top-violations)).
3. Just-in-time teaching beats front-loaded teaching, because users will not read manuals ([NN/g stagnation](https://www.nngroup.com/articles/stagnating-expertise)).
4. Teaching *inside the artefact* (Emacs tutorial buffer, Logseq in-graph tutorial, Notion's block-built checklist) is a repeated, independently-invented pattern.

**Not supported:**

1. That users will discover hidden power on their own. The strongest evidence says the opposite.
2. That a command palette is a discovery mechanism. It is a speed mechanism with weak discoverability; treat it as an accelerator, not an onboarding surface.
3. That "advanced" can be a separate mode/screen. Two-level disclosure is the ceiling; three levels loses people.
4. That first-run simplicity alone drives adoption. Part A/B show the opposite direction of causation: people leave for trust and data reasons, not for having been asked one question too many.

**Therefore, for a TUI:** "start simple, reveal power later" is defensible only if the reveal has a *persistent, visible affordance on the first screen* — not a memorised chord. Emacs needed 30 years and a bundled which-key to approximate this; that is the bar, and also the warning.

---

## Candidate features worth stealing

1. **Pick a folder, land with the cursor already in today's page** — zero naming decisions before typing ([Logseq docs](https://github.com/logseq/docs/blob/master/pages/How%20to%20create%20a%20new%20graph.md)).
2. **Ship the tutorial as real content in the user's own workspace**, editable and linkable, not as a modal ([Logseq tutorial.md](https://github.com/logseq/docs/blob/master/pages/tutorial.md)).
3. **Make the onboarding checklist out of the product's own primitives**, so completing it teaches the product ([Notion teardown](https://useronboarding.academy/onboarding-inspirations/notion-intial-onboarding)).
4. **Offer a sandbox workspace so experimentation cannot damage real notes** ([Obsidian "Sandbox vault"](https://help.obsidian.md/Create+your+first+note)).
5. **A labelled More/Fewer disclosure, never mystery meat** — "Don't hide commonly used items, because users might not find them" ([Microsoft UX guide](https://learn.microsoft.com/en-us/windows/win32/uxguide/top-violations)).
6. **which-key-style reveal: press a prefix, pause, see what is possible in place** ([Emacs 30 NEWS](https://github.com/emacs-mirror/emacs/blob/emacs-30/etc/NEWS)).
7. **A command palette that is also advertised in the UI**, not shortcut-only ([uxpatterns.dev](https://uxpatterns.dev/pattern-guide/search-field-vs-command-palette)).
8. **A tutorial that edits its own text** — learning by doing the real operation ([Emacs TUTORIAL](https://github.com/emacs-mirror/emacs/blob/master/etc/tutorials/TUTORIAL), [vimtutor](https://vimschool.netlify.app/introduction/vimtutor)).
9. **A bundled welcome note that teaches the layout in the app's own medium**, with a link onward ([Bear](https://xtmgah.github.io)).
10. **Release notes written as prose with New / Improvements / Fixed**, so existing users keep learning without re-onboarding ([Obsidian changelog](https://obsidian.md/changelog)).
11. **Import as an optional offer at first run, never a gate** — Notion's offers each have an easy skip ([teardown](https://useronboarding.academy/onboarding-teardowns/notion)).
12. **State the file-format escape hatch on the first screen** ("plain text files in a folder you own") — the single strongest defence against the lifecycle fear documented in Part B ([Obsidian help](https://help.obsidian.md/Getting+started/Create+a+vault)); Logseq's DB beta is the cautionary counter-example ([source](https://kompozy.io/news/logseq-2-0-db-version-beta)).
