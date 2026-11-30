# Large RDF batches

The workspace passes the full draft to an embedded editor in one load batch (WD-51). A quad array
large enough to exceed the JavaScript argument limit currently throws while the kernel records that
batch. Use the same accumulation rule for notifications, recordings and provenance.

- [x] Reproduce the overflow with a synthetic model in the kernel suite. The 160,000-quad load failed
  in the pending batch accumulator before the fix.
- [x] Preserve the full batch, its notification, recording, provenance and undo (KReq 1.6, KD-25).
  The regression and the full suite pass, with 941 tests and a clean typecheck.
- [x] Qualify the packed fix in the workspace and its embedded and standalone modeller builds.
  The workspace's 0.1.5 repack changes only the observable store source in the prior qualified
  archive. The modeller's separate build passes typecheck, 2,205 unit tests, 102 web and two
  freshly built Electron checks. The workspace passes the large real-file handoff and all 57
  interoperability checks on the same archive.
