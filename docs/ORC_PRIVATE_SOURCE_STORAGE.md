# Private ORC source import (phase 2)

The owner uploads the original ZIP in Calendar > Trainingsbibliothek > ORC-Originalbibliothek. The local reader verifies all manifest entries and original SHA-256 values before sending individual records over the already authenticated archive endpoint. Each independent source keeps its UUID, raw manifest entry, full original image and review flag. Re-import is idempotent for exact source data; conflicting UUIDs are rejected. No data or images are included in GitHub or Pages.

The private source table is deliberately separate from the reviewed workout archive. It is not read by the planner or Coach. Opening a source is read-only; explicitly copying into the reviewed editor creates a separately approved workout. No automatic planning, no remote workout writes, no paid image processing. Athlete-specific prescriptions and reviewed cross-instance synchronization remain separate. Never treat a false review flag as a user's training approval.

The ZIP can be imported independently under either instance's authenticated owner session. An administrator may copy only the immutable source rows between the two isolated projects, never athlete data. Compare IDs, hashes and image bytes after copying.

## Explicit cross-instance photo sharing

A new reviewed group photo can be marked `shareScope: both_orc_libraries` only after the user explicitly confirms sharing non-personal group content and its original image with both accounts. The regular reviewed workout save remains private. Legacy ZIPs and existing originals are not implicitly opted in. Shared sources are immutable, with a validated normalized trainer structure, preserved image SHA-256, and review-required flag. Personal pace selections remain separate.

Dedicated `orc-library-sync` Edge workers accept only verified GitHub OIDC for the exact main-branch scheduled/manual workflow, with a project-specific audience. No browser route, no Garmin credentials, no athlete data, no updates/deletes. The job exchanges only explicitly shared originals in memory, never in logs or artifacts; records are verified at both endpoints. UUID/fingerprint conflicts fail closed. The 15-minute schedule is best effort, not an immediate-delivery promise. Each run is bounded and exposes only counts; repeated runs reconcile missing copies. The local UI reports pending, not successful cross-project delivery, until a future authenticated status integration. Original upload currently limited to 2.45 MB.

Release order: full CI, review the worker and deploy matching bundles in both projects, verify anonymous/invalid token denial and dedicated identity on both, then merge and verify scheduled transfer using synthetic group templates. Do not test on private athlete records. Physical-device/account checks remain separate.
