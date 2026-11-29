# Branch Protection and Required Checks

Repository admin configuration required.

## Required Status Checks

Set these checks as required for `main`:

- build-api
- test-api
- lint-api
- build-web
- test-web
- lint-web
- security-api
- security-web
- dependency-check

## Additional Protection Rules

- Require pull request before merge
- Require at least one review approval
- Dismiss stale approvals when new commits are pushed
- Restrict direct pushes to main

This step cannot be enforced purely from repository code; it must be configured in Forgejo/GitHub repository settings.
