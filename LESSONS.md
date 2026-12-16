# Lessons

One line per correction: the date, what was wrong, the rule from now on. Read this before every task (see "How we work" in [AGENTS.md](AGENTS.md)). Newest at the bottom. A lesson that applies to every agent also goes into AGENTS.md.

- 2026-10-20 · Agents waited for issues to be marked ready before starting. Rule: maintainers can label an issue `ready` themselves ("we don't need to wait for him to mark them with ready").
- 2026-10-20 · New work was started while finished PRs sat unmerged. Rule: get green, conflict-free PRs merged before starting new development.
- 2026-10-21 · Work spread across point clouds, glTF and other formats. Rule: "for now forget about other file formats, focus on IFC first." Format PRs stay parked as drafts.
- 2026-10-21 · Rule: the product name is IfcSheet; don't rename it.
- 2026-10-21 · Rule: "always prioritise PRs, then the rest of agents fixing issues." A failing or conflicting PR gets the next free agent before any new issue.
- 2026-10-21 · Rule: no AI attribution anywhere: no co-author trailers and no "generated with" lines in commits, PR bodies or comments.
- 2026-10-25 · A verification comment said the title block was "seeded with date only"; the other fields are read live from the model elsewhere. Rule: read the code path that actually renders a value before calling it missing; say "not verified" when unsure.
- 2026-10-25 · Two PRs hand-rolled a CSV escaper and three hit the 400-line limit on the catalogue barrel. Rule: these are in AGENTS.md "Working in parallel"; read it before writing code.
- 2026-10-26 · Agents were started early and polled for an hour waiting for another PR. Rule: start dependent work only after the PR it builds on has merged.
- 2026-10-26 · Rule: "cheap agents if they are enough": the cheapest model that does the job, verified on real examples before moving a task down.
- 2026-11-07 · An issue (#749) was filed with a cause read off a render of #651; measuring the geometry showed a different cause, and the issue had to be rewritten. Rule: a bug report separates "Seen" from "Cause", and states a cause only with a command output, a test or a `file:line` behind it; otherwise it says "cause not measured yet".
- 2026-11-07 · The queue guard (#748) failed on its first live run: GitHub refused the draft conversion to `github.token` ("Resource not accessible by integration"), and only the decision logic had tests. The same happened earlier with label automerge. Rule: a workflow that writes to GitHub is unverified until its first live run; the PR says so and gives the `gh workflow run` command, and someone reads that run's log the day it merges.
- 2026-11-07 · An agent ran `pkill -f` on a command pattern and killed another agent's typecheck. Rule: kill only processes you started, by PID; agents share the machine.
- 2026-11-09 · #751 drew the pieces of lines inside a cut face dashed when the view showed hidden lines, and the dashes over the cut fill printed as stray "F"-like marks on bloc-p4 Section A-A. Rule (Petru): a line piece that lies strictly inside a cut face is left out in every view, never dashed, even when the view shows hidden lines.
- 2026-11-10 · Our own planned and in-progress work was tracked as issues, and the list grew to dozens. Rule (Petru): "the goal is to have zero issues... let people open if they have an issue... I want this to be clean 100%". Issues are for users only; our work lives in ROADMAP.md, on the project board and in open PRs.
- 2026-12-16 · A mutation run was undone with `git checkout -- <path>` on a file that still held the uncommitted fix, and the fix was wiped. Rule: before a mutation run, commit (or `git diff > /tmp/x.patch`) first, and undo a mutation with `git restore -p`, or by re-applying the patch, never with `git checkout -- <path>` on a file holding your edit.
