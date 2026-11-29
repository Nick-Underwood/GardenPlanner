# Hotfix Runbook

## When to Use

Use this runbook for urgent production fixes (security, outage, data integrity).

## Procedure

1. Create Forgejo issue for incident and hotfix scope.
2. Branch from `main`:
   - `git checkout -b hotfix/<short-description>`
3. Implement minimal targeted fix.
4. Validate locally:
   - API: `npm run build && npm test`
   - Web: `npm run check && npm test`
5. Open PR and request expedited review.
6. Merge once CI passes.
7. Tag release:
   - `git tag v<version>`
   - `git push --tags`
8. Deploy updated tag.
9. Post-incident review and follow-up issue creation.

## Rollback

If hotfix causes regression:

1. Revert hotfix commit
2. Redeploy last known-good image tag
3. Restore database backup if required

## Communication Checklist

- Incident start timestamp
- Impact summary
- Fix summary
- Validation results
- Follow-up actions
