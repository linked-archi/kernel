# Public npm scope

- [x] Pack `@linked.archi/kernel@0.1.5` and verify the API and RDF payload against the qualified candidate.
  Typecheck and 923 unit tests pass. The archive's 275 assets and fixtures match byte for byte.
  The manifest, README and entry-point comments carry the new scope.
- [x] Install the same archive in la-gram, the workspace and Metamodel Studio. Check the package
  versions in all lockfiles and compare the vendored archive checksums.
- [ ] Verify clean registry installs after the owner reviews the archive and it is published.

SHA-256 `67b7f31e12cf31bd5e1ce076722686877ea76507c9873d36ecd4ff36e0f91158`.
The package passes the public npm publication dry run. Consumer results are recorded in the
[Phase C release review](../../../../linked-archi-workspace/.agents/tasks/phase-c-release/tasks.md).

The maintainer [release guide](../../../RELEASING.md) documents packing, publication and verifying the
registry tarball. It lives outside the packed files. The 2026-11-30 repack matches the reviewed
kernel archive byte for byte.
