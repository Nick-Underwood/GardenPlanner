# QA Testing Process

This process is designed to be executable on demand and to reliably surface both defects and UI improvements.

## Goals

- Catch regressions before merge/release.
- Produce consistent bug reports with reproducible steps.
- Identify UX friction and accessibility improvements, not just hard failures.

## Execute The Process

From repo root:

```powershell
./scripts/Run-QA-Process.ps1
```

Optional (includes Playwright e2e if configured):

```powershell
./scripts/Run-QA-Process.ps1 -IncludeE2E
```

Sync findings to Forgejo issue drafts after manual review:

```powershell
./scripts/Run-QA-Process.ps1 -SyncOnly -SyncForgejoIssues
```

Create Forgejo issues directly (requires `FORGEJO_TOKEN`):

```powershell
./scripts/Run-QA-Process.ps1 -SyncOnly -SyncForgejoIssues -CreateForgejoIssues
```

Output:

- Timestamped report in `docs/qa/reports/qa_report_<timestamp>.md`
- Non-zero exit if any automated gate fails

## Automated Gates Included

1. API build
2. API targeted route tests (design + recommendation signals)
3. API full tests
4. Web type check (`svelte-check`)
5. Web unit/integration tests
6. Web deep-link analysis behavior test
7. Optional web e2e suite

## Manual UI Review Pass

Complete these during each QA run and record findings in the generated report:

1. Navigation and command palette usability
2. Garden map paint flows and interaction smoothness
3. Design studio entity creation/edit/delete behavior
4. Analysis deep-link behavior (`/?analysis=1`) and panel clarity
5. Loading/empty/error states in key routes
6. Keyboard accessibility and visible focus states
7. Mobile layout check around 390px viewport width

## Severity Rubric

- Critical: Data loss, security exposure, hard crash, blocked primary workflow
- High: Major workflow broken but workaround exists
- Medium: Noticeable UX bug or wrong behavior in secondary flow
- Low: Polish/UI consistency issue without functional impact

## Bug and Improvement Logging Standard

For every finding include:

1. Severity
2. Type (`Bug` or `UI Improvement`)
3. Area/route
4. Reproduction steps
5. Expected behavior
6. Actual behavior
7. Suggested fix or improvement

The sync parser expects findings in this exact key format:

- `- Severity:`
- `- Type:`
- `- Area:`
- `- Repro steps:`
- `- Expected result:`
- `- Actual result:`
- `- Suggested fix or UI improvement:`

## Execution Cadence

- Every PR touching API or web behavior
- Before release tags/hotfix release
- After significant dependency/tooling updates
