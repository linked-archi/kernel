# Public npm scope

- [x] Pack `@linked.archi/kernel@0.1.5` and verify the API and RDF payload against the qualified candidate.
  Typecheck and 923 unit tests pass. The archive's 275 assets and fixtures match byte for byte.
  The manifest, README and entry-point comments carry the new scope.
- [x] Install the same archive in la-gram, the workspace and Metamodel Studio. Check the package
  versions in all lockfiles and compare the vendored archive checksums.
- [ ] Verify clean registry installs after the owner reviews the archive and it is published.

## Candidate on 2026-12-01

Commit `ae584d7`, SHA-256 `a2b0665e307687426cd2aa19a88562321ddb659e0383b2bcdef48c885fc93314`.
Two packs reproduce the archive in la-gram `9aa9386`. The workspace and Studio install those bytes.
Typecheck, 960 tests and the public npm dry run pass. See the
[Phase C release review](../../../../linked-archi-workspace/.agents/tasks/phase-c-release/tasks.md).
The [release guide](../../../RELEASING.md) covers publication and verifying the registry download.

The earlier `67b7f31e12cf31bd5e1ce076722686877ea76507c9873d36ecd4ff36e0f91158` archive
records the 2026-11-29 scope qualification.
