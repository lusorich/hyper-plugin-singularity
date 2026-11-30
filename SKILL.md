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
  The env var `SINGULARITY_API_TOKEN` overrides it. The token never appears in results or errors.
- **Timezone** — setting `singularity.timezone` (IANA, e.g. `Europe/Belgrade`); empty means the machine's.
  Singularity stores a local day as the UTC instant of its local midnight, so "today", "overdue" and the
  days of a report depend on it.

## What to use

- Where did my time go / what did I do this week → `singularity.focus({ from?, to? })`
  (hours per project and task with share %, closed tasks, overdue tasks, habits done / skipped / missed).
- Task lists → `singularity.tasks({ view: "today" | "onlyToday" | "overdue" | "inbox", projectId?, tag?, from?, to?, status?, query? })`;
  one task with its checklist → `singularity.task({ id })`.
- Other lists → `singularity.list({ what: "projects" | "taskGroups" | "habits" | "habitProgress" | "tags" | "checklist", parent? })`.
- Time entries → `singularity.timeStats({ from, to, taskId? })`.
- Changes (run at once): `createTask`, `updateTask`, `setTaskState` (complete, uncomplete, cancel,
  completeToday, archive, unarchive), `moveTask`, `saveProject`, `archiveProject`, `markHabit`,
  `logTime`, `checklist`.
- Anything else → `singularity.api({ method, path, query, body })` with the same safety rules.

## Safety: deleting needs a yes

Reads and ordinary changes run immediately. **Deleting never does.** `singularity.remove({ entity, id })`
and every deleting call of `singularity.api` (DELETE, `/v2/batch`, a body with `deleteDate` or
`showInBasket: true`) refuse unless `confirm: true` is passed. Before passing it, tell the person exactly
what will be deleted (title and id), ask, and act only on a clear yes. A DELETE without an id would delete
by filters and also needs `bulk: true` — practically never right. Archiving (`setTaskState` archive,
`archiveProject`) hides without deleting and needs no confirmation.

## Things worth knowing

- Recurring tasks: the series is `T-<uuid>`, each day's occurrence is `T-<uuid>-YYYYMMDD`. Completing an
  instance closes one day; `completeToday` marks today's occurrence of the series. Past instances are archived,
  so lists hide them unless `includeArchived: true`; `focus` includes them and folds them into their series.
- Habit marks: `done`, `skip` (a deliberate skip, not a miss) and `empty`.
- Time entries are finished timer sessions only; the API does not show a timer that is running now.
  One entry is at most 2 h for pomodoro and 24 h for stopwatch.
- Ids: projects `P-`, tasks `T-`, sections `Q-`, tags `A-`, habits `HB-`, time entries `TS-`.
- Kanban boards are not covered by named functions; use `singularity.api` if needed.

## Tests

`bun <hyper-code>/script/plugin-test.ts .` runs the fast tests (stubbed `fetch`, no network).
The live test reads the real account only when `SINGULARITY_LIVE=1`; with `SINGULARITY_LIVE_WRITE=1` it also
creates a task titled `[hyper-test] …`, completes it and deletes it.
