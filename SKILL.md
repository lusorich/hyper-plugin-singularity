---
name: singularity
description: "Read and change SingularityApp tasks, projects, habits, checklists and time entries, and report where time and effort went in a period, with deletions gated by explicit confirmation."
---

# Singularity

Works with a person's [SingularityApp](https://singularity-app.com) account through its REST API v2:
tasks, projects, sections, tags, habits, checklists and time-tracking entries, plus a focus report.

## Setup

- **Token** — SingularityApp → settings → API (Pro/Elite). Save it on the plugin's Settings page, or
  with a chat form (`input.request({ kind: "secret", spec: { saveAs: "secret://singularity/api-token" } })`).
  The token never appears in results or errors.
- **Timezone** — setting `singularity.timezone` (IANA, e.g. `Europe/Belgrade`); empty means the machine's.
  Singularity stores a local day as the UTC instant of its local midnight, so "today", "overdue" and the
  days of a report depend on it.

## What to use

- Where did my time go / what did I do this week → `singularity.focus`.
- What's on today, what's overdue, what's in the inbox, find a task → `singularity.tasks`; one task → `singularity.task`.
- Projects, sections, habits and their marks, tags, checklists → `singularity.list`.
- Time entries of a period or a task → `singularity.timeStats`.
- Create or change → `createTask`, `updateTask`, `setTaskState` (complete, cancel, archive…), `moveTask`,
  `saveProject`, `archiveProject`, `markHabit`, `logTime`, `checklist`.
- Delete → `singularity.remove` (see below).
- Anything else → `singularity.api`, with the same safety rules.

Options and their meaning are in each function's documentation (`plugins.read({ name: "singularity" })`).

## Safety: deleting needs a yes

Reads and ordinary changes run immediately. **Deleting never does.** `singularity.remove({ entity, id })`
and every deleting call of `singularity.api` (DELETE, `/v2/batch`, a body with `deleteDate`,
`showInBasket: true`, `removed: true` or habit `status: 3`) refuse unless `confirm: true` is passed. Before
passing it, tell the person exactly what will be deleted (title and id), ask, and act only on a clear yes.
A DELETE without an id — directly or inside a batch — deletes by filters and also needs `bulk: true`:
practically never right. Archiving (`setTaskState` archive, `archiveProject`) hides without deleting and
needs no confirmation.

## Things worth knowing

- Recurring tasks: the series is `T-<uuid>`, each day's occurrence is `T-<uuid>-YYYYMMDD`. Completing an
  instance closes one day; `completeToday` marks today's occurrence of the series. Completed and cancelled
  tasks are archived (`tasks` with `status: "done"` finds them). Missed open occurrences pile up as overdue;
  `tasks` and `focus` fold them into one row per recurring task with a count.
- Habit marks: `done`, `skip` (a deliberate skip) and `empty`. In `focus`, `missed` means no mark that day —
  the API exposes no habit schedule, so a habit not planned for a day still counts as missed.
- Time entries are finished timer sessions only; the API does not show a timer that is running now.
  One entry is at most 2 h for pomodoro and 24 h for stopwatch.
- Ids: projects `P-`, tasks `T-`, sections `Q-`, tags `A-`, habits `HB-`, time entries `TS-`.
- Kanban boards are not covered by named functions; use `singularity.api` if needed.

## Tests

`bun <hyper-code>/script/plugin-test.ts .` runs the fast tests (stubbed `fetch`, no network).
The live test reads the real account only when `SINGULARITY_LIVE=1` (token in `SINGULARITY_API_TOKEN`);
with `SINGULARITY_LIVE_WRITE=1` it also creates a task titled `[hyper-test] …`, completes it and deletes it.
