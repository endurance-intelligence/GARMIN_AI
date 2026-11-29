# Event-driven frontend release gate

GitHub runs the full production test workflow on every pull request. The release gate listens for its completion and for an explicit PR approval comment. No polling, AI service, new secret or external API key is required.

After reviewing the exact proposed commit, confirming this is a frontend-only change, and ensuring the branch includes current main, a repository user with write permission comments:

```
release-ready <40-character PR head SHA> <40-character main SHA>
```

The gate checks current collaborator permission, exact head and base, non-draft same-repository PR, full changed-file list, up-to-date branch, successful latest PR CI and the actual successful test job. It only accepts components, pages, styles and test changes. Changes to src/lib, Supabase, workflows, scripts, dependencies, renames and all other paths require the established manual release process. No Garmin or athlete data is accessed. No PR artifacts or code run in the privileged gate. A changed head or base invalidates the approval. If production is already running, repeat the approval after completion. The gate squash-merges an eligible PR and explicitly dispatches the production workflow, because GITHUB_TOKEN-generated push events do not trigger another workflow.

Production CI and Pages remain unchanged and must finish successfully before reporting a live release. The gate does not repair source code, initiate new features, deploy Edge functions or grant workout approval. GitHub's normal failure status and job logs remain available; the separate development automation handles intelligent fixes. An unexpected base change, permission denial, or dispatch failure requires manual investigation, not blind retries. No automatic rollback.

Initial rollout: deploy this gate by manual review and merge; validate it with a harmless approved frontend-only PR on the current main. Never report the gate as end-to-end proven until the event-triggered merge and production workflow are observed.
