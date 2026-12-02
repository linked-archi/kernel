# Large models: memory and validation time

Recorded 2026-12-02 on `perf-improvement`. B1, B2 and B5 done the same day, not yet released; B3 and B4 not
started.

This is for la-gram's large-model work: the goal, what was measured, the requirements (LM-n) and the design are in
la-gram's `.agents/tasks/large-model-footprint/`.

On a model of 365 126 triples:
- two bundled SPARQL-based rules took 111 of the worker's 120 s;
- the worker built its Oxigraph copy quad by quad, 55 s;
- `ObservableRdfStore` wrote the model into Oxigraph, which only SPARQL reads, for 8 of an import's 12 s.

Part letters (B1–B5) are la-gram's `design.md`, part B.

## The budget first

- [ ] B4: `scripts/bench-model.mjs --nesting <share>`, off by default. Its nodes are drawn inside container nodes with
      `arch-vis:inNode`, as the converters write them. la-gram's copy of the script is kept identical.
- [ ] B4: `src/rdf-engine/__tests__/bench-sparql-rules.test.ts`, in the `timing` project.
  - It generates 300 000 triples with nesting, in 4.0 and in 3.2, and times each bundled SPARQL-based constraint alone.
  - It fails over 10 s, longer on CI (LM-3).
  - It is seen failing on the registry's `0.1.5` assets, on `NestedNodeShape`.
  - On the 527 000-triple model, the slowest rules left (in Node) are under it:
    `CapabilityWithoutBehaviorRealizationShape` 5.4 s, `OrphanedElementShape` 3.8 s,
    `BusinessProcessOwnershipShape` and `RelationshipEndpointConformanceShape` 2.9 s.

## Validation

- [ ] B3: `SparqlRunner` times each constraint. `PlainReport.timing.slowRules` gives those of 500 ms or more, slowest
      first, and `fromPlainReport` keeps it (LM-4, KReq 6.7, KD-30) — *sparql-constraints.test,
      validation-engine.test*.
- [x] B1 (2026-12-02): `rdf-engine/native-load.ts` (`canLoadAsTriples`, `splitForNativeLoad`, `nTriples`), used by
      the store and by `rebuildSparqlData`.
  - `rebuildSparqlData` loads natively, the rest one by one, and frees the store it replaces.
  - `ValidationEngine.dispose()` frees its own, and `InlineValidationService.dispose` calls it (LM-7, KReq 6.6,
    KD-29).
  - The test: a blank node by the quad path, the rest in one load, the same findings — *validation-engine.test*.
- [x] B2 (2026-12-02): a change past the incremental limit is applied as a reload. The n3 copy and the references are
      updated as before, the whole model is due, and the Oxigraph copy is rebuilt once at the end (LM-2).
  - The test: the same report as `load` with the same quads, three single adds where there were 908, and an edit
    after it validated incrementally again — *validation-engine.test*.
  - The test fails without the reload.

## The store

- [x] B5 (2026-12-02): `ObservableRdfStore` gives the inner store the model when SPARQL asks (LM-6, KReq 1.7, KD-28).
  - It does so by clearing the inner store's default graph and giving it the copy, through B1's module. There is no
    backlog; a flag says whether the inner store is behind.
  - A write reaches the copy alone while the inner store is behind, in `inBulk`, or at 5 000 quads or more. A small
    write afterwards reaches both.
  - Removing the whole model clears the inner store.
  - The background giving is removed.
  - `giveInBackground()` was not needed: the first query on the 527 000-triple model waits about 2 s.
  - *rdf-store.test*: rewritten, five new tests.
- [x] B5: `listQuestions` reads the question sets through `queryMetamodels`. It ran at every metamodel load and gave
      Oxigraph the model on opening — *rdf-store.test*.
- [ ] B5: `OxigraphRdfStore.check` remembers the terms it accepted. Not needed yet: the import's 5 s left on the UI
      thread is not in `check`. Profile it before doing this.
- [x] B5: a property test of random writes, bulk scopes and queries against a reference n3 store, with the same reads
      and the same model for SPARQL throughout — *observable-store.property.test*.
  - It fails on a store that never gives the model.
- [x] B5: readers of `.inner`.
  - Neither the kernel nor la-gram reads the model there.
  - The workspace reads only `check` and `canonical` there, and calls `giveAll()` itself before its inventory
    (`editor-session.ts`).
- [x] Measured in the desktop app with la-gram (its `tasks.md`, part 0).

## Assets, release

- [x] Part A's rules from meta's working copy, for trying them in la-gram (2026-12-02). `npm run sync-assets -- --meta
      ../../../linked-archi-meta` updated `core/core-vis-shapes.ttl` and both principle-shapes files, nothing else.
      Packed into `dist/npm/` and installed in la-gram with `--no-save` (la-gram's `DEVELOPING.md` › *Trying a change
      before it is published*).
- [ ] Once meta publishes them, `npm run sync-assets -- --check` against the site shows the same bytes. B4's test then
      passes.
- [x] `npm run typecheck` and `npm test`: 968 tests across 64 files (2026-12-02).
- [x] Specs:
  - KReq 1.7 and 6.6, KD-28 and KD-29;
  - the change log entry in `specs/kernel/tasks.md`.
  - KReq 6.7 and KD-30 come with B3.
- [ ] `0.1.6` released. la-gram, the workspace and Metamodel Studio install the same archive with their lockfiles and
      run their checks.
