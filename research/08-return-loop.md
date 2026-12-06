# The return loop: testing "simple and actually fun"

**Scope.** This file tests the premise behind orgx's core loop: that it should be "simple and actually fun." It covers (1) whether fun is a durable target, (2) what the habit literature says about day-30 return, (3) the daily-note loop and its failure mode, (4) flow conditions and the specific frictions that break them in note apps, (5) what reviewers praise as "feel," named as mechanisms, (6) what separates a toy from a tool, and (7) whether capture itself can be rewarding without a gimmick. Research only.

**Method note.** I read primary papers, product docs, changelogs and first-party blogs where reachable. Where a paywall blocked the paper (Hamari et al. 2014; Mark et al. 2008) or the data is company-internal (Duolingo, Linear), I say so and cite the best available secondary summary, labelled. Vendor A/B tests are marked as vendor data, not peer review. Two widely repeated statistics in this area turn out to be unsupported; both are named in §4.3. One section (Craft) is thinner than the others because I could not reach a first-party source for its interaction detail; I say so rather than invent one.

---

## Verdict, up front

1. **"Fun" as normally meant is a week-three cliff, not a durable target.** Hedonic stimulation decays by design (Kano's attractive→must-be drift; Hassenzahl's finding that stimulation loses dominance after use), and reward-based fun actively undermines intrinsic motivation (Deci et al. 1999; Hanus & Fox 2015). The word is doing two jobs at once, and only one of them is safe.
2. **The durable version is not "fun," it is "satisfying": competence plus autonomy plus visible progress.** Those are the three levers with the best evidence (SDT; the progress principle), and they are the ones a single-user local notes app can actually pull. Relatedness — the fourth lever, and the one Duolingo's strongest streak features depend on — is unavailable to orgx by design.
3. **The evidence does not support building gamification into the core loop.** Of 66 controlled gamification experiments, 28.7% were fully positive, 47.0% mixed-but-mostly-positive, and 2 fully negative; gamification's effect measurably decays after about four weeks before partly recovering ([Koivisto & Hamari 2019](https://www.sciencedirect.com/science/article/pii/S0268401217305169)). That is the shape of a launch tactic, not a core loop.
4. **The real day-30 risk is not boredom, it is betrayal.** The abandonment corpus in `03-first-run-and-abandonment.md` is dominated by sync failures, performance, silent data loss and project silence — not by "it stopped being fun." Designing for delight while shipping a save model the user doesn't trust is optimising the wrong variable.
5. **There is one non-gimmick mechanism that makes capture rewarding, and it is not a reward.** It is closure: a specific plan attached to the captured thought measurably stops it intruding ([Masicampo & Baumeister 2011](http://users.wfu.edu/masicaej/MasicampoBaumeister2011JPSP.pdf)). Capture without a plan does not do this. That distinction is the most actionable finding in this file.

---

## 1. Is fun the right target?

### 1.1 Intrinsic vs extrinsic: what the two big literatures actually establish

| Claim | What the evidence says | Strength | Source |
|---|---|---|---|
| Intrinsic motivation is sustained by autonomy, competence and relatedness | The core of Self-Determination Theory; hundreds of studies, but mostly correlational or short experimental | Strong as a framework; weaker as point predictions | [SDT overview](https://selfdeterminationtheory.org/the-theory/) |
| Expected tangible rewards undermine intrinsic motivation | Meta-analysis of 128 experiments. Engagement-contingent rewards d = −0.40, completion-contingent d = −0.36, performance-contingent d = −0.28 on free-choice persistence. Self-reported interest fell less: d = −0.15 and −0.17 | Strong, replicated, and the effect sizes are not small | [Deci, Koestner & Ryan 1999](https://home.ubalt.edu/tmitch/642/articles%20syllabus/Deci%20Koestner%20Ryan%20meta%20IM%20psy%20bull%2099.pdf) |
| Unexpected rewards and task-non-contingent rewards do **not** undermine motivation | d ≈ 0 across 9 and 7 studies respectively | Strong | same |
| Informational positive feedback **increases** intrinsic motivation | Free-choice behaviour d = +0.33; self-reported interest d = +0.31 | Strong | same |
| The undermining effect is about *control*, not about reward per se | Rewards read as controlling reduce autonomy; rewards read as competence information do not | Strong, and it is the mechanism the popular version omits | same |

**The design consequence.** This is not "never reward the user." It is: any reward that tells the user *what to do* or *when to do it* is the dangerous kind; anything that tells them *they did well* is the safe kind. A checkbox that ticks is informational. A streak that says "you must write tomorrow or lose 41 days" is controlling, and it is the exact shape the meta-analysis says backfires.

### 1.2 Gamification: the meta-analytic record is much weaker than the marketing

| Study | Design | Headline result | Caveat that matters |
|---|---|---|---|
| [Hamari, Koivisto & Sarsa 2014](https://doi.org/10.1109/HICSS.2014.377) | **Literature review**, 24 empirical studies — *not* a meta-analysis | 62.5% of studies reported mainly positive results | No pooled effect size. Heterogeneous contexts, mostly short. Widely mis-cited as a meta-analysis, including in this brief. I could not read the IEEE PDF (paywall); figures via [secondary summary](https://drimify.com/en/resources/gamification-hamari-koivisto-sarsa-review). |
| [Sailer & Homner 2020](https://link.springer.com/content/pdf/10.1007/s10648-019-09498-w.pdf) | Meta-analysis, random effects | Cognitive g = 0.49 (k=19, N=1686); motivational g = 0.36 (k=16, N=2246); behavioural g = 0.25 (k=9, N=951) | Motivational and behavioural effects were **not stable** in the high-rigour subsplit. Cognitive effect was. |
| [Koivisto & Hamari 2019](https://www.sciencedirect.com/science/article/pii/S0268401217305169) | Review of 819 studies; deep dive on 66 controlled experiments | 28.7% fully positive; 47.0% mixed-but-mostly-positive; 2 of 66 fully negative | The authors' own conclusion: "gamification is not a silver-bullet type of solution." |
| [Hanus & Fox 2015](https://doi.org/10.1016/j.compedu.2014.08.019) | 16-week semester, 2 courses, 71 students, 4 survey points | Gamified course: less motivated, less satisfied, less empowered over time; lower final exam scores, mediated by intrinsic motivation | Leaderboard + badges. Directly contradicts the "gamification improves engagement" default. |
| [Oliveira et al. 2022](https://link.springer.com/article/10.1186/s41239-021-00314-6) | 14 weeks, N = 756, 2×7 quasi-experiment | Gamification's effect **decreased after four weeks**, stayed depressed for 2–6 weeks, then partially recovered (U-shape) | This is the best direct measurement of the "week-three/four cliff." It exists, and it is specific to extrinsic game elements. |

Read together: gamification produces small, unstable, context-dependent effects that decay on a timescale of weeks and partly return as users become familiar with the system. The return is not the game element working; it is the *familiarisation* working. That is a reason to design for the familiarisation curve, not to bolt on points.

### 1.3 Streaks: what Duolingo's own numbers show, and what independent work shows

I could find **no peer-reviewed study of streaks published by Duolingo**; its public evidence is A/B tests on its own blog. That does not make it useless — it makes it vendor data with a large N and no control for novelty.

| Finding | Number | Who measured | Source |
|---|---|---|---|
| "Streak Wager" (spend currency to bet on a 7-day streak) | Day-7 retention **+14%** (relative), significant Day-1 and Day-14 lifts | Duolingo growth team, A/B test | [Duolingo blog, 2017](https://blog.duolingo.com/how-streaks-keep-duolingo-learners-committed-to-their-language-goals) |
| "Weekend Amulet" (permission to skip the weekend) | **+4%** more likely to return a week later; **−5%** less likely to lose the streak | Duolingo, A/B test | same |
| Streak redesign: one lesson counts instead of full daily goal | D14 retention **+3.3%** relative; DAU **+1%**; share of daily users with a streak **+10.5%** | Duolingo, reported secondhand | [secondary summary](https://dev.to/qtim/duolingos-dau-grew-23-heres-what-e-commerce-can-learn-from-its-retention-loops-on3) — treat as unverified |
| Friend Streak users | **22%** more likely to complete the daily lesson | Duolingo internal | [secondary](https://www.youtube.com/watch?v=ayDAXF7dKgY) — association, not causation |

Three things follow.

**First, the effect sizes are small.** One of the best-documented streak interventions in the world's most streak-dependent product moved day-14 retention by 3.3% *relative*. A solo notes app with no growth team and no notification budget should not expect a streak to carry retention.

**Second, the biggest number is social.** +14% on the Streak Wager and the 22% Friend Streak association both rely on loss aversion plus a social frame. orgx has no accounts and no sharing. Importing the mechanic without the social substrate imports its weakest half.

**Third, the mechanic has a measured dark side.** [Silverman & Barasch 2023](https://doi.org/10.1093/jcr/ucac029), seven studies plus a fitness-app field dataset of 980 users:

- Intact streak vs broken streak, same actual behaviour: **93.14% vs 68.66%** continued (Study 1), and **66.23% vs 57.86%** in a real-exercise study (Study 2). The *representation* did the work, not the history.
- A **repairable** broken streak partly rescued it (85.20%).
- The effect was stronger when people blamed themselves for the break.
- Field data: b = 0.38, SE = .03, Z = 11.27, p < .001 — i.e. small per-unit effect, highly reliable direction.

This is the single most important finding for a local, single-user app: **a streak is a loss-aversion machine, and losses loom larger than equivalent gains** ([Kahneman & Tversky 1979](https://doi.org/10.2307/1914185)) — the same asymmetry shows up in work diaries, where setbacks hit two to three times harder than progress ([Amabile & Kramer](https://www.library.hbs.edu/working-knowledge/how-small-wins-unleash-creativity)). You get a small lift while it holds and a larger drop when it breaks. On day 31, the user misses a day. The mechanic then has to either forgive (and lose its bite) or punish (and lose the user).

### 1.4 Where engagement turns into resentment

| Mechanism | What goes wrong | Evidence |
|---|---|---|
| The celebration is louder than the achievement | Superhuman showed a full-screen Inbox Zero image. A reviewer: "Users get punished for getting to Inbox Zero… The screen shouldn't be made busier to indicate a lack of business — that's no reward!" | [first-hand review, 2019](https://afit.co/superhuman-email-review) |
| Confetti at the wrong frequency | A product team shipped signup confetti; PMs demoed it; it was removed after UX and accessibility review: "fun to present in demos, but it can also be annoying to users" | [HN thread](https://news.ycombinator.com/item?id=40156330) |
| Confetti without a reduced-motion path | Recurring complaint in the same thread; the library had the option, defaulted off | same; [WCAG 2.3.3](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html) |
| Streak pressure | Duolingo itself shipped the Weekend Amulet because "losing a streak can be very discouraging" | [Duolingo blog](https://blog.duolingo.com/how-streaks-keep-duolingo-learners-committed-to-their-language-goals) |
| Reward displacing the reason | d = −0.36 for completion-contingent rewards; the user starts writing for the tick | [Deci et al. 1999](https://home.ubalt.edu/tmitch/642/articles%20syllabus/Deci%20Koestner%20Ryan%20meta%20IM%20psy%20bull%2099.pdf) |
| Novelty as the product | Awe fades in days even for a design reviewers call the best in its category | [MacStories on Things 3](https://www.macstories.net/reviews/things-3-beauty-and-delight-in-a-task-manager/) |

The pattern is consistent: **the resentment arrives when the celebration is compulsory, repetitive, or disproportionate.** Optional, rare, and quiet survives. Mandatory, frequent, and loud curdles.

### 1.5 So is "fun" the right target?

Plainly: **as stated, no.** But the word is hiding three different things, and two of them are good.

| Kind of "fun" | What it is | Does it decay? | Verdict for orgx |
|---|---|---|---|
| **Novelty fun** — the delight of a new interaction | Magic Plus drag, a new animation, an empty-state illustration | **Yes, in days to weeks.** Kano's attractive quality migrates to must-be: the TV remote was attractive in 1983, one-dimensional in 1989, must-be in 1998 ([empirical Kano study](https://pmc.ncbi.nlm.nih.gov/articles/PMC5584930/)). MacStories: "that initial sense of awe wore off after a few days of use" ([review](https://www.macstories.net/reviews/things-3-beauty-and-delight-in-a-task-manager/)). | Buy once, at first run. Do not build the loop on it. |
| **Sensorimotor fun** — the feel of the tool in the hand | Keystroke latency, typeface, cursor behaviour, scroll physics, the absence of a modal | **No.** It is re-experienced at every keystroke, so it cannot habituate away; it is a property of the interaction, not a surprise. | Invest heavily. This is the durable half of "feel." |
| **Mastery fun** — getting better at your own thinking | Fluency with the model, the pleasure of a clean tree, the moment an agenda answers a question | **Grows** with use, if the tool rewards practice. | The actual target. |

Hassenzahl's 2004 study is the theoretical version of the same split: products have *pragmatic* quality (getting the thing done) and *hedonic* quality (stimulation and identification), and after people actually use a product, **perceived usability becomes a strong determinant of satisfaction while stimulation loses dominance** ([Hassenzahl 2004](https://rutgerverstegen.nl/wp-content/uploads/2022/01/5_Papers.pdf)). Awe is a launch metric. Usability is a retention metric.

So: "simple" is the right word and "actually fun" is the wrong one. Replace it with **"satisfying, and never in the way."** That is testable, and it does not expire.

---

## 2. Habit and return

### 2.1 Evidence tier list

The habit literature is unusually polluted by self-help. Here is what is actually established versus what is a useful framework versus what is a book.

| Claim | Status | Key number / caveat | Source |
|---|---|---|---|
| Habits form through repetition in a stable context, on a plateauing curve | **Evidence** — one influential observational study | 96 volunteers, 82 analysed, model fitted for 62 and well for 39. Median 66 days to 95% of each person's plateau; range **18–254**. Self-report automaticity, not behaviour. | [Lally et al. 2010](https://doi.org/10.1002/ejsp.674) |
| Missing one day does not materially derail habit formation | **Evidence**, same study | The "never miss twice" advice is consistent with this; the "never miss once" version is not. | same |
| If–then plans ("after X, I will Y") improve goal attainment | **Strong evidence** — meta-analysis | d = **0.65**, 94 tests, 8,461 participants, 95% CI [.60, .70]; 88% experimental; 49% unpublished and effect sizes identical | [Gollwitzer & Sheeran 2006](https://doi.org/10.1016/S0065-2601(06)38002-1) |
| Cue → routine → reward | **Popularisation.** The cue-dependence part is well supported (context-dependent repetition); the "reward" step as a necessary mechanism is not well evidenced as stated | Duhigg's book, not a study. Treat as a metaphor for designing a cue, not as a causal model. | [Duhigg, *The Power of Habit*](https://charlesduhigg.com/the-power-of-habit/) — labelled self-help |
| B = MAP (behaviour = motivation × ability × prompt) | **Framework**, never RCT-tested as a whole | Fogg's own 2009 paper is a conference paper; a 2025 scoping review maps applications, it does not validate the model. The "celebration" mechanism is untested. | [Fogg 2009](https://doi.org/10.1145/1541948.1541999); [scoping review 2025](https://doi.org/10.1186/s12889-025-24525-y); critique: [Behavioral Scientist](https://www.thebehavioralscientist.com/articles/fogg-behavior-model) |
| Tiny Habits' "~80% success rate" | **Vendor self-report**, not peer-reviewed | 40,000 people in Fogg's own free programme, self-selected and self-reported | [summary](https://www.thebehavioralscientist.com/articles/fogg-behavior-model) |
| Starting absurdly small helps initiation | **Plausible and consistent with Lally**, but the specific claim is Fogg's, not a finding | Cite Lally when you need evidence | — |
| Streaks build habits | **Contested.** Streaks change *engagement with the log*, not necessarily the underlying behaviour; and they hurt after a break | See §1.3 | [Silverman & Barasch 2023](https://doi.org/10.1093/jcr/ucac029) |

**The honest summary:** the two things with strong evidence are (a) repetition in a stable context, and (b) a specific if–then plan. Everything else in the habit-advice industry is either a restatement of those or an untested framework.

### 2.2 The cue problem, which is orgx's actual problem

Lally's mechanism is *context*, and Gollwitzer's is *a pre-specified cue*. A notes app has no natural cue. Nothing in the world says "open orgx now" the way a toothbrush says "brush." That is why note apps converge on the daily note: it is an artificial cue that fires on a clock instead of on an event.

There are only four cue families available to a local app:

| Cue family | Mechanism | Evidence status | Cost |
|---|---|---|---|
| **Clock** (daily note appears at midnight) | The date is the prompt; the page is already there | Strong analogue in Lally's "same context, same time" and in Logseq/Roam's design | Requires the app to be open or to notify |
| **Event** (capture from anywhere, global hotkey) | The thought is the cue; the tool must be reachable in <1s | Strong: reduces the ability term in Fogg's model, which is the cheap lever | Needs a system-level hook and a fast window |
| **Social** (someone expects it) | Not available — single user, no accounts | Strongest lever in the literature, and deliberately excluded | — |
| **Obligation** (streak, reminder, guilt) | Loss aversion | Works short-term; measured rebound after a break | Resentment, per §1.4 |

This is the real constraint. orgx cannot use the strongest cue (social) and should not use the second-strongest (obligation). That leaves clock and event, and both are engineering problems, not motivation problems. **The day-30 answer is therefore mostly mechanical: be open, be one keystroke away, and put today's page in front of the cursor.**

### 2.3 Day 3 vs day 30: the motivations are not the same

| | Day 3 | Day 30 |
|---|---|---|
| What brings them back | Curiosity, novelty, "this might be the one" | A specific unfinished thing they don't want to hold in their head |
| What they are testing | Whether the model makes sense | Whether it is faster than the alternative (sticky note, memory, Apple Notes) |
| What kills it | Too many concepts before the first keystroke | A single lost note, a slow search, or a filing decision they can't answer |
| Evidence | First-run friction filters who starts; it rarely causes exit ([03 §A.3](03-first-run-and-abandonment.md)) | Abandonment is dominated by sync, performance, data trust ([03 §B](03-first-run-and-abandonment.md)) |
| Design target | One decision, then a live cursor | Retrieval speed and trust |

The important asymmetry: **day 3 is won by subtraction, day 30 by reliability.** Optimising day 30 with day-3 tactics (more delight, more onboarding) is the classic mistake.

---

## 3. The daily-note loop

### 3.1 Why journal-first converted so many people

The mechanical case, not the ideology:

| Mechanism | What it removes | Source |
|---|---|---|
| **No naming decision.** The page already has a name: today's date. | The highest-cost decision at capture time — "what do I call this and where does it go" — is deleted entirely | Conor White-Sullivan: "the default location for notes is usually a daily note" ([video](https://www.youtube.com/watch?v=-Aqg9Z5gWNg)); [Calvin: "before I start writing anything, I have to figure out where my writing should go… sometimes I lose the thought"](https://calv.info/designs-for-thought) |
| **No blank canvas.** The page exists whether or not you write. | The paralysis of an empty vault; the app has already started | [Logseq docs: you land on today's Journals page with the cursor ready](https://github.com/logseq/docs/blob/master/pages/Getting%20started%20with%20the%20Journals%20page.md) |
| **Yesterday is visible.** The previous day sits directly below. | The cost of "where was I" — the single most common re-entry cost | [Calvin](https://calv.info/designs-for-thought) |
| **Chronology gives backlinks a time axis.** A link from three weeks ago has a date attached. | Undated, context-free references | [Ness Labs on the Roam→Logseq journal model](https://nesslabs.com/roam-to-logseq) |
| **A default inbox that is allowed to be messy.** You can defer the filing decision. | The decision at the worst possible moment (mid-thought) | [Logseq forum: "the most popular reason is to avoid the mental burden of deciding where to put a note"](https://discuss.logseq.com/t/storing-information-on-journal-pages-vs-dedicated-files/18796) |

The last one is the load-bearing idea, and it is the same one in Org's capture template and GTD's inbox: **separate capture from classification.** The journal is an inbox that happens to be organised by time, which is the only organising principle that costs nothing to apply.

### 3.2 What it does for retention, mechanically

1. It guarantees a non-empty state on every launch, so the first five seconds are never a decision.
2. It creates a *record* as a side effect of use, which is what makes the app feel like it accumulates value rather than just storing it.
3. It gives the user a reason to scroll backwards, which is the closest thing a note app has to a "feed" — and it is a feed of their own thinking, which is the one feed that doesn't feel like sludge.

Point 3 is the honest one. Roam's retention was never really the graph; it was that opening the app showed you *your own recent life*.

### 3.3 The documented failure mode: the journal swamp

This is not a hypothetical. It is one of the most common complaints in the Logseq forum, with numbers:

| Symptom | Verbatim | Source |
|---|---|---|
| Page accumulation | "Within one year I created more than 3500 pages and 1660 files in the assets folder… Now I'm having anxiety of unable to take notes." | [Logseq forum, 2024](https://discuss.logseq.com/t/i-just-realized-i-took-too-many-notes-now-im-getting-nervous/27729) |
| Empty-page pollution | "This should be fixed. It's super annoying having to scroll down through a million empty pages to get to the next" | [r/logseq](https://www.reddit.com/r/logseq/comments/xdziu0/deleting_all_empty_journal_pages/) |
| Self-linking artefacts | "empty journal pages have started autogenerating links to themselves, which results in them not being 'orphaned'" | [Logseq forum](https://discuss.logseq.com/t/is-it-possible-to-delete-empty-journal-pages/10718) |
| The model's own limit | "Journals are for events. Other pages are for knowledge." | [Logseq forum](https://discuss.logseq.com/t/how-to-leverage-logseqs-linked-structure/21147) |
| The absent ritual | "Journal pages is where the work begins. Dedicated pages is where the work finishes." — i.e. the finish step is a *user discipline*, not a product feature | [Logseq forum](https://discuss.logseq.com/t/storing-information-on-journal-pages-vs-dedicated-files/18796) |
| The graph doesn't rescue it | "I've been using Logseq for nearly a year and things are not 'emerging'" | [Logseq forum](https://discuss.logseq.com/t/how-to-leverage-logseqs-linked-structure/21147) |

The mechanism is simple and it is not a bug: **the journal optimises capture, and capture without retrieval produces a pile.** Each individual note was rational. The aggregate is a diary nobody reads.

There is independent evidence that this pattern is harmful, not just untidy. Digital hoarding research finds the same two factors as physical hoarding — *accumulation* and *difficulty discarding* — and correlates them with anxiety and with difficulty finding things: DHQ scores correlated r = .483 with "difficulty finding information items" and r = .367 with "distress if item lost" (167 participants) ([Sweeten et al. 2018](https://doi.org/10.1016/j.chb.2018.03.031); [2023 follow-up](https://doi.org/10.1080/07370024.2023.2293001)). The qualitative study's themes were "over-accumulation, difficulties in deleting, and feelings of anxiety relating to this accumulation."

**So the journal is a good first five minutes and a bad thirtieth day, unless something graduates notes out of it.** The "graduation" step is community practice, not a researched intervention — label it accordingly. But its absence is the documented failure.

### 3.4 What this implies for orgx

- Keep journal-first for capture. The evidence for removing the naming decision is strong and the cost is zero.
- Do not make the journal the only surface. The swamp is what happens when every note's final resting place is a day.
- The mechanism that prevents the swamp is **retrieval**, not organisation: full-text search, recents, and "on this day." `00-synthesis.md` already has these as `now`.
- A daily page that shows *yesterday* is worth more than a daily page that shows a template.

---

## 4. Flow and friction

### 4.1 Csikszentmihalyi's conditions, translated to a text editor

The primary conditions are: clear proximal goals, immediate feedback, and a challenge–skill balance above the person's mean level ([Csikszentmihalyi 1990, ch. 4](https://pdf.stafforini.com/csikszentmihalyi-1990-flow-psychology-optimal.pdf); [Nakamura & Csikszentmihalyi 2002](https://nuovoeutile.it/wp-content/uploads/2015/12/2002-Flow.pdf)). The other five (concentration, action-awareness merge, control, loss of self-consciousness, time distortion) are usually described as features of the experience rather than preconditions of it. Designing for the features is how you get cargo-cult "flow" UI.

| Condition | What it is in a notes app | What breaks it |
|---|---|---|
| **Clear proximal goal** | "Get this thought out of my head and into the right place" | Any moment where the user has to decide *what the goal is* — new file vs new heading, which document, which state keyword |
| **Immediate feedback** | The character appears; the node folds; the state changes colour | Input latency, save spinners, "syncing…", a modal that appears after the keystroke |
| **Challenge–skill balance** | The tool's model matches the user's fluency. A beginner needs one obvious action; an expert needs the shortcut | A UI that only has one of those two. Too simple → boredom; too many concepts → anxiety |
| **Sense of control** | Nothing happens that the user didn't ask for | Autocorrect, auto-formatting surprises, a view that reorders itself, a save that fails silently |

The challenge–skill point is the one most often missed: **flow is not the same as ease.** Csikszentmihalyi is explicit that low challenge produces boredom, and that flow requires the challenge to be *above* the person's average. A note app's challenge is not difficulty of use; it is the difficulty of thinking clearly. The tool's job is to keep its own difficulty near zero so the user's difficulty can be high.

### 4.2 The friction inventory

| Friction | Why it breaks the loop | Measured cost | Source |
|---|---|---|---|
| **Modal dialog** | Forces a context switch mid-thought; the thought is held in working memory while the dialog is answered | Interrupted work was completed *faster* (20.31–20.60 min vs 22.77 min) but with significantly more stress, frustration, time pressure and effort. The cost is not time, it is load. | [Mark, Gudith & Klocke, CHI 2008](https://doi.org/10.1145/1357054.1357072) — abstract paywalled, figures via [fact-check](https://finance.biggo.com/news/202508240713_23_Minutes_Interruption_Recovery_Myth) |
| **Naming a note** | A decision with no feedback and no default; it competes with the thought | No direct measurement. The best proxy is that removing it is the first thing every journal-first tool does. | [Calvin](https://calv.info/designs-for-thought); [Logseq forum](https://discuss.logseq.com/t/storing-information-on-journal-pages-vs-dedicated-files/18796) |
| **Filing decision** | Same, but worse: the user must predict their future retrieval needs | Choice overload is *not* the mechanism — see §4.3. The cost is unresolvability at capture time, not option count. | — |
| **Input latency** | The character lags the finger; the sense of direct manipulation goes | Perceptual thresholds: drag ~2–11 ms, tap ~69 ms JND, typing likely <100 ms. Measured: Apple Magic keyboard 15 ms just to reach USB; 2014 MacBook Pro ~100 ms end-to-end; Slack channel switch ~220 ms | [Ink & Switch, Slow Software](https://www.inkandswitch.com/slow-software/); [Deber et al. CHI 2015](https://www.tactuallabs.com/papers/howMuchFasterIsFastEnoughCHI15.pdf) |
| **Nielsen's limits** | 0.1 s = feels instantaneous; 1.0 s = flow of thought survives; 10 s = attention survives | The 1 s limit is the one that matters for "open the app and type" | [NN/g](https://www.nngroup.com/articles/response-times-3-important-limits/) |
| **Save anxiety** | The user cannot tell whether the work exists; they stop composing and start checking | Loss aversion: losses loom larger than gains. Data loss is the top trust-breaker in the abandonment corpus. | [03 §B](03-first-run-and-abandonment.md); [Kahneman & Tversky 1979](https://doi.org/10.2307/1914185) |
| **Unknown state** | "Did that save?" / "Is this the same file?" — the user must build a mental model of the app's persistence | The fix is not a save button; it is a *visible, continuous* saved state and atomic writes | — |

### 4.3 Two folk statistics to discard

**(a) "It takes 23 minutes and 15 seconds to refocus after an interruption."** This number is everywhere. It has no paper behind it: it traces to a 2006 Gallup interview with Gloria Mark, and the paper most often cited for it (*The Cost of Interrupted Work*) found the opposite of the popular claim — interrupted workers finished *sooner*, by working faster, at the cost of stress ([fact-check](https://finance.biggo.com/news/202508240713_23_Minutes_Interruption_Recovery_Myth)). The 2005 companion study did report ~25 minutes to resume with ~2.26 intervening tasks. Use the *mechanism* (interruption costs load, not minutes) and drop the number.

**(b) "Too many choices paralyse users — the jam study."** The meta-analysis of 63 conditions from 50 experiments (N = 5,036) found a mean effect of **D = 0.02**, 95% CI [−0.09, 0.12] — effectively zero, with high heterogeneity ([Scheibehenne, Greifeneder & Todd 2010](https://academic.oup.com/jcr/article/37/3/409/1821467)). Trimming outliers left D = 0.001.

The consequence for orgx is important and counter-intuitive: **you cannot justify "no filing" with choice overload.** The honest justification is different and stronger — filing requires the user to predict their future retrieval context, and they cannot. The problem is not that there are too many folders; it is that the answer is unknown at the moment of capture.

### 4.4 What "no interruption" actually means in practice

Ranked by how much they cost the loop, from the evidence:

1. **A blocking modal before the first character.** Costs a decision and a context switch. Remove entirely: land in a document with a live cursor.
2. **A blocking modal mid-composition.** Costs working memory. Remove or make non-modal (inline completion, a status line, a popover that doesn't steal focus).
3. **Input latency above ~100 ms.** Costs the feeling of direct manipulation. This is an engineering budget, not a design preference.
4. **An ambiguous save state.** Costs trust, and trust is the thing that actually churns users (see §2.3).
5. **A view that reorders itself** (sort by date, "smart" grouping). Costs the user's spatial memory of their own document. This one is under-discussed and cheap to get right: don't move things the user didn't move.

---

## 5. Delight, concretely

Adjectives are useless here. Below, each row names the *mechanism*, the reviewer's words, and whether anyone disliked it.

| Product | Mechanism (not the adjective) | Evidence it worked | Evidence it was disliked / cost |
|---|---|---|---|
| **Things 3** | A draggable **Magic Plus** button: where you drop it determines what is created (inbox, project, a specific day) | "One of the most clever methods of task entry I've seen" ([MacStories](https://www.macstories.net/reviews/things-3-beauty-and-delight-in-a-task-manager/)); "a fun tool" ([The Verge](https://www.theverge.com/2017/5/19/15664348/things-3-review-ios-mac-productivity)) | Doesn't exist on macOS ([review](https://curtismchale.ca/2020/10/26/magic-button-things-3/)); "not the quickest available — especially when creating tasks in bulk" (MacStories); "initial sense of awe wore off after a few days" |
| **Things 3** | **Card pop + haptic** on tap: the task lifts out of the list and the list fades | "A sense of depth, of meaningful tactile engagement" (MacStories) | The pop is a *navigation* cost for bulk editing; Things has no review function and tasks "get buried" ([review](https://www.productived.net/reviews/things-3)) |
| **Bear** | **Hide Markdown until the cursor enters the line.** Syntax vanishes when not editing | "Use Markdown without even knowing it" ([Bear](https://blog.bear.app/2023/08/behind-the-scenes-of-the-journey-to-bear-2/)); "I love this option because writing a piece involves an entirely different part of my brain than editing" ([Rands](https://randsinrepose.com/archives/300-times-a-day/)) | "Markdown purists may take issue with this because they always want to see the formatting" (Rands, same piece) |
| **Bear** | **Typography as UI**: custom typeface, deliberate vertical rhythm, one font for writing | "The typography is exquisite" ([review](https://robertbreen.com/2024/02/23/bear-2-for-writing-and-thinking/)) | — |
| **Bear** | **Speed as a stated spec**: 206,052-word *Moby Dick* opens in **55 ms** | Bear's own benchmark, method unstated ([Bear](https://blog.bear.app/2023/08/behind-the-scenes-of-the-journey-to-bear-2/)) | Vendor benchmark; treat as an order of magnitude, not a guarantee |
| **iA Writer** | **Focus Mode**: everything but the current sentence fades to grey | Signature feature; shipped 2010 and still the differentiator ([iA](https://ia.net/topics/ia-writer-for-mac)) | "People will at first feel alienated" — iA's own admission about removing features ([iA](https://ia.net/topics/ia-writer-on-prices-and-features)) |
| **iA Writer** | **No preferences.** Two options: full screen, focus mode | "The more you think about how you use your writing tool, the less energy you have to think about your writing" (iA, same) | The absence is the product; users who want settings leave |
| **iA Writer** | **The cursor.** Months of work on one blinking element | "It took us months to make that cursor work" (iA, same) | — |
| **Raycast** | **One global hotkey + ⌘K action bar** that lists actions *and their shortcuts* | "It's not about saving time. It's about feeling like you're never wasting it" ([Raycast](https://www.raycast.com/)); "people enjoy Raycast because of how it feels, not because of what's under the hood" ([Raycast blog](https://www.raycast.com/blog/a-technical-deep-dive-into-the-new-raycast)) | "Using Raycast for the first time can be overwhelming because of just how many things it offers" ([The Verge](https://www.theverge.com/23170431/raycast-how-to-macos-search-extensions-alfred-spotlight)); the same reviewer "bounced off it" for a year before committing an hour or two |
| **Linear** | **Single-letter commands** (C = create) + ⌘K + a **safe-area triangle** so the cursor can move diagonally into a submenu | "It may only take a fraction to 1–2 seconds longer to move your mouse in an upside down L shape but the seconds add up" ([Linear](https://linear.app/now/invisible-details)) | Power-user grammar; no evidence it works for novices |
| **Linear** | **Local-first state**: no loading spinner because the data is already in the client | "Speed is a core feature of the product" ([Linear changelog](https://linear.app/changelog/2021-05-20-improving-performance-for-large-workspaces)) | The same architecture made it slow for large workspaces — speed is a treadmill |
| **Superhuman** | **⌘K + keyboard triage**; the founder's framing is explicitly flow | "We've designed Superhuman to keep you in flow" (Rahul Vohra, quoted in [review](https://afit.co/superhuman-email-review)) | "The keyboard shortcuts are punishing… they are on opposite sides of the keyboard"; "I kept finding myself going back to Gmail because it just felt easier" (same review) |
| **Superhuman** | **Inbox Zero celebration image** | — | "Users get punished for getting to Inbox Zero… that's no reward!" (same review). This is the cleanest documented case of delight becoming resentment. |
| **Craft** | *(gap)* I could not reach a first-party source describing the specific interaction mechanism, so I am not going to characterise it. | — | — |

**Three patterns from the table.**

1. **The mechanisms that survive are the ones that remove a step, not the ones that add a flourish.** Magic Plus removes a navigation; hide-Markdown removes syntax noise; ⌘K removes menu hunting; Focus Mode removes the rest of the document. Confetti adds.
2. **Every praised mechanism has a named cost.** Things loses bulk entry and macOS parity. Bear loses Markdown transparency. iA loses settings. Raycast loses first-run clarity. Superhuman loses familiarity. The design question is never "is this delightful" but "which cost am I buying."
3. **Delight is almost always a *first-impression* asset and a *fluency* liability.** The same animation that delights on day 1 is a 300 ms tax on day 100. The fix is not to remove it; it is to make it skippable, reduce it after N repetitions, or honour `prefers-reduced-motion`.

---

## 6. The toy-versus-tool test

There is no dataset of "delightful tools abandoned at month three." What exists is a set of adjacent measurements that all point the same way.

| Evidence | What it shows | Source |
|---|---|---|
| Gamification effect drops after ~4 weeks, recovers partly by week 10 | Novelty has a half-life measured in weeks | [14-week quasi-experiment, N=756](https://link.springer.com/article/10.1186/s41239-021-00314-6) |
| Fitbit novelty period ≈ 3 months; low-usage group's average usage fell 51% after 3 months | The cliff is real for tracking devices, and it separates two populations rather than killing everyone | [Fitbit longitudinal study](https://pmc.ncbi.nlm.nih.gov/articles/PMC6952057/) |
| Kano: attractive → one-dimensional → must-be (TV remote, 1983 → 1989 → 1998) | Delight is a depreciating asset by construction | [Kano empirical study](https://pmc.ncbi.nlm.nih.gov/articles/PMC5584930/) |
| Hassenzahl: after use, usability drives satisfaction; stimulation loses dominance | Awe is a launch metric | [Hassenzahl 2004](https://rutgerverstegen.nl/wp-content/uploads/2022/01/5_Papers.pdf) |
| Roam: loved, then abandoned for price, performance and opacity | "Delightful" did not survive contact with scale | [03 §B.4](03-first-run-and-abandonment.md) |
| Bear: used "300 times a day" for seven years; two books written in it | A tool can be delightful *and* durable when the delight is in the interaction | [Rands](https://randsinrepose.com/archives/300-times-a-day/) |
| Things: praised for design in 2017, still shipping; users report tasks getting buried at scale | Durable, but not because of the delight | [review](https://www.productived.net/reviews/things-3) |

### The five separators

1. **What happens on an ordinary Tuesday?** Novelty tools need a special occasion. Tools need to be useful on the day nothing interesting happens. Gamification's four-week decay is exactly this: the game element is an occasion, and occasions run out.
2. **Does it hold something you can't afford to lose?** Trust is the moat. Roam's cloud-only model made ownership a promise; Bear's on-device database made it closer to a property. The `03` corpus is unambiguous that data loss and sync failures, not boredom, are the exit reasons.
3. **Does it get faster with use, or slower?** Linear and Raycast get faster (muscle memory, local state). Roam and Logseq get slower (graph size, plugin conflicts, page accumulation). A tool whose performance degrades with the user's investment is a toy with a timer on it.
4. **Does it produce an artefact you use outside the tool?** Bear produces published writing. Things produces completed tasks. Roam produced a graph that mostly stayed in Roam. The tool that is a means to an external end outlives the tool that is the end.
5. **Is the pleasure in the interaction or the surprise?** Interaction pleasure (latency, typography, a fold that lands where you expect) is re-earned every session. Surprise pleasure is spent once. Kano's decay applies only to the second.

**The boring-tool test, stated as a question:** would this be worth using on the day the user is tired, the note is trivial, and nothing new happens? If the answer depends on the animation, it's a toy.

---

## 7. Can capture itself be rewarding without becoming a gimmick?

**Yes — but not in the way the question implies.** The reward is not in the capture. It is in the *closure* the capture produces, and closure has a specific, evidence-backed shape.

### 7.1 The mechanism

[Masicampo & Baumeister 2011](http://users.wfu.edu/masicaej/MasicampoBaumeister2011JPSP.pdf), five studies:

| Condition | Intrusive thoughts during a later reading task | Mind-wandering | Reading comprehension (out of 8) |
|---|---|---|---|
| Unfulfilled tasks, no plan | M = 3.00 | 65.2% wandered | 6.13 |
| Unfulfilled tasks **plus a specific plan** (how, when, where) | M = 1.77 — **indistinguishable from the already-completed control** | 33.3% | 6.94 |
| Already-completed tasks (control) | M = 1.82 | 50% | 6.93 |

Two details make this the right mechanism for orgx:

- **The plan, not the doing, did the work.** Participants had not completed anything. Forming a specific plan was sufficient to eliminate the cognitive interference.
- **Specificity was required.** A third condition where participants listed *possible* ways to do the task but committed to none showed no benefit. "I'll deal with it later" does not work. "Thursday, at the desk, after lunch" does.

This is the same construct as Gollwitzer's implementation intentions (d = 0.65, §2.1), reached from a different direction. The convergent finding is unusually clean.

### 7.2 Why this is not a gimmick

A gimmick rewards the *act*. This rewards the *state change*: the thought stops intruding. That is:

- **Intrinsic**, so it does not trigger the overjustification effect (Deci et al.: the undermining is specific to *expected tangible* rewards, not to the removal of an aversive state).
- **Self-limiting**, so it cannot be farmed. You cannot capture the same thought twice for two hits.
- **Verifiable by the user**, so it does not depend on the app's opinion. They know whether the thought is still circling.

### 7.3 Why capture alone is not enough — and can be harmful

The failure is documented in two places.

- **Cognitively:** offloading works, but it shifts memory from *what* to *where* ([Risko & Gilbert 2016](https://samgilbert.net/pubs/Risko2016TiCS.pdf)). If retrieval is bad, the offload is a loan at a bad rate.
- **Behaviourally:** capture without processing is the definition of the journal swamp, and digital hoarding research finds it correlates with anxiety and with difficulty finding things (§3.3).

So the answer to the question, precisely:

> **Capture is rewarding when it closes a loop. Capture is a gimmick when it only moves the loop.** A note that says "buy milk" and nothing else is a gimmick. A note that says "buy milk — Saturday, before the shop closes" is a closed loop, and the evidence says the user's mind lets go of it.

That gives orgx a testable design rule, and it is the most useful rule in this file:

**The unit of reward is not the note. It is the note plus its next action.**

Which means: capture should ask for *one* thing beyond the text, and only when the text implies a task — a date or a "when." Not a state keyword, not a project, not a tag. One field, and only for the subset of notes that need it.

### 7.4 What does *not* survive scrutiny

- **Points, badges, levels.** Effect sizes small and unstable; decay in weeks; two of 66 controlled studies fully negative and 47% mixed.
- **Streaks.** Real but small positive effect, larger negative effect on break, and the biggest wins are social — unavailable here.
- **Confetti and celebration screens.** Documented to annoy; the strongest case study is Superhuman's Inbox Zero image.
- **"Delightful" empty states and illustrations.** Kano decay applies; the reviewer's awe lasted days.
- **A "fun" writing surface** (typewriter sounds, paper textures). Sensorimotor if done well, kitsch if done loudly; no evidence either way, and it is a taste decision, not an evidence decision. Say so.

---

## Method notes and what I could not verify

- **Hamari et al. 2014** is a literature review, not a meta-analysis. I could not access the IEEE PDF; the 24-study / 62.5% figures come from secondary summaries and should be re-checked against the proceedings before being quoted as fact.
- **Mark et al. 2008** abstract is paywalled. The *direction* of the finding (faster completion, more stress) comes from a detailed fact-check of the paper's figures; the 23:15 figure is not in it.
- **Duolingo's streak redesign numbers** (D14 +3.3%, DAU +1%, streak share +10.5%) come from secondary write-ups of a company talk, not from Duolingo's blog. The 2017 Streak Wager and Weekend Amulet numbers are from Duolingo's own post.
- **Craft** is characterised nowhere in §5 because I could not reach a first-party description of its interaction detail. The gap is deliberate.
- **No public dataset** exists linking "delight" to retention for note apps. Every claim in §6 is an inference from adjacent measurements, and is marked as such.
- **I did not test any of this.** There is no substitute for putting a build in front of the user for thirty days and logging: time-to-first-keystroke, captures per active day, retrieval success (did they find the note again?), and the day-7/14/30 return rate split by whether they ever used search.

---

## What to copy, what to avoid

**The first five minutes**

- **Copy:** one decision, then a live cursor — land in today's document with the caret already blinking ([Logseq](https://github.com/logseq/docs/blob/master/pages/Getting%20started%20with%20the%20Journals%20page.md)).
- **Copy:** no naming step before the first character; the date is the name ([Calvin](https://calv.info/designs-for-thought)).
- **Copy:** yesterday's page visible below today's, so "where was I" costs nothing ([Calvin](https://calv.info/designs-for-thought)).
- **Copy:** a first-run tutorial that is real, editable content inside the user's own workspace, not a modal ([03 §C.3](03-first-run-and-abandonment.md)).
- **Copy:** show the shortcut next to the action, in the UI, so the app teaches fluency while it is used ([Linear](https://linear.app/now/invisible-details)).
- **Avoid:** any setup interview or personalisation question before typing — 14 screens is the anti-pattern ([03 §A.1](03-first-run-and-abandonment.md)).
- **Avoid:** a "fun" empty state as the main welcome; awe has a half-life of days ([MacStories](https://www.macstories.net/reviews/things-3-beauty-and-delight-in-a-task-manager/)).
- **Avoid:** an onboarding tour that teaches concepts the user cannot use yet; teach at the moment of first applicability ([03 §C](03-first-run-and-abandonment.md)).

**The thirtieth day**

- **Copy:** perceived-instant interaction — target <100 ms for any action the user takes mid-thought ([Ink & Switch](https://www.inkandswitch.com/slow-software/)).
- **Copy:** a visible, continuous saved state and atomic writes; never a save button, never a silent failure ([03 §B](03-first-run-and-abandonment.md)).
- **Copy:** retrieval as the first-class feature — full-text search, recents, "on this day" — because the swamp is a retrieval failure, not an organisation failure ([Logseq forum](https://discuss.logseq.com/t/i-just-realized-i-took-too-many-notes-now-im-getting-nervous/27729)).
- **Copy:** one extra field at capture, and only for task-like notes: *when*, not *where* ([Masicampo & Baumeister 2011](http://users.wfu.edu/masicaej/MasicampoBaumeister2011JPSP.pdf)).
- **Copy:** a way for a note to graduate out of the journal into a document, because "journals are for events, other pages are for knowledge" ([Logseq forum](https://discuss.logseq.com/t/how-to-leverage-logseqs-linked-structure/21147)).
- **Avoid:** streaks. Small positive effect while intact, larger negative effect on break, and the strongest version is social, which orgx does not have ([Silverman & Barasch 2023](https://doi.org/10.1093/jcr/ucac029)).
- **Avoid:** points, badges and levels in the core loop; 28.7% of controlled experiments fully positive and the effect decays in about four weeks ([Koivisto & Hamari 2019](https://www.sciencedirect.com/science/article/pii/S0268401217305169)).
- **Avoid:** celebration screens and mandatory sound; optional, rare, quiet, and honour `prefers-reduced-motion` ([WCAG 2.3.3](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html); [Superhuman review](https://afit.co/superhuman-email-review)).
- **Avoid:** letting the journal be the only destination; a year of daily pages is 3,500 pages of anxiety ([Logseq forum](https://discuss.logseq.com/t/i-just-realized-i-took-too-many-notes-now-im-getting-nervous/27729)).
- **Avoid:** designing for "fun" as the success metric. Measure *satisfying*: time-to-first-keystroke, retrieval success, and whether the user comes back on a day when nothing interesting happened ([Hassenzahl 2004](https://rutgerverstegen.nl/wp-content/uploads/2022/01/5_Papers.pdf)).
