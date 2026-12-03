# Large models: memory and validation time

Recorded 2026-12-02 on `perf-improvement`. B1–B5 done the same day; packed as `0.1.6` on 2026-12-03, not yet
published.

This is for la-gram's large-model work: the goal, what was measured, the requirements (LM-n) and the design are in
la-gram's `.agents/tasks/large-model-footprint/`.

On a model of 365 126 triples:
- two bundled SPARQL-based rules took 111 of the worker's 120 s;
- the worker built its Oxigraph copy quad by quad, 55 s;
- `ObservableRdfStore` wrote the model into Oxigraph, which only SPARQL reads, for 8 of an import's 12 s.

Part letters (B1–B5) are la-gram's `design.md`, part B.

## The budget first

- [x] B4 (2026-12-02): `scripts/bench-model.mjs --nesting <share>`, off by default.
  - That share of each view's other nodes is drawn inside a container node with `arch-vis:inNode`, as the converters
    write it. The container is the view's first Location, made large enough to hold them.
  - Without the option the script writes the same model, byte for byte.
  - la-gram's copy of the script is identical. Its *bench-model.test* checks the nesting and that validation finds
    the same with and without it.
- [x] B4 (2026-12-02): `src/rdf-engine/__tests__/bench-sparql-rules.test.ts`, in the `timing` project.
  - It generates 300 000 triples with `nesting: 0.5` (4 631 nested nodes), in 4.0 and in 3.2. It holds them as the
    worker's Oxigraph copy does and times each bundled SPARQL-based constraint alone with `lastTimings`.
  - It fails over 10 s (LM-3). Like the other timing tests it runs locally, not on CI (`kernel.yml`).
  - On the registry's `0.1.5` assets it fails. In 4.0, `NestedNodeShape` takes 269 s and
    `TechnologyServingBusinessDirectlyShape` 20 s. In 3.2, the `SinglePointOfFailureShape` of then crashes the
    test's worker.
  - Its first run found `TechnologyServingBusinessDirectlyShape` (4.0) at 20 s. meta rewrote it, synced here: 0.2 s.
  - With the assets now, the 44 rules for 4.0 take 12 s together and the 46 for 3.2 take 15 s. The slowest is
    `CapabilityWithoutBehaviorRealizationShape`, 4.9 s and 4.3 s.
  - `npm test` takes 40 s with it, where it took 17 s.

## Validation

- [x] B3 (2026-12-02): `SparqlRunner` times each constraint, and `lastTimings` holds its last run's.
      `PlainReport.timing.slowRules` gives those of 500 ms (`SLOW_RULE_MS`) or more, slowest first (LM-4, KReq 6.7,
      KD-30).
  - The worker posts the whole report, so `onTiming` receives it with the rest of the timing. `fromPlainReport`
    carries no timing and needs no change.
  - The tests: a constraint that fails is timed once, and a run times only its own constraints
    (*sparql-constraints.test*); a rule at 600 ms is named, and none when all were quick
    (*validation-engine.test*).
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
- [x] B5 (2026-12-02): `OxigraphRdfStore.check` remembers the terms it made, up to a million (KD-31). Profiled in
      Chrome, `check` took 0.75 s of the large import's longest task, 5.5 s — *rdf-store-check.test*.
- [x] Oxigraph 0.5.13, where it was 0.5.11 (2026-12-03, KD-31).
  - The suite's run of *bench-sparql-rules.test* failed once with *memory access out of bounds* in
    `ServingLayerDirectionShape`'s query, and once at the start of the 3.2 test.
  - Its work, done again in one Node process (la-gram's `.agents/local/stress-oob.mjs`), ended in a segmentation fault
    in four runs of nine on 0.5.11, within one to eleven rounds. The core dump: a store, in WebAssembly code, to
    address 2.
  - On 0.5.13: nine runs of eight rounds, 144 times the work, no fault; each round about a quarter faster.
  - Loads in a transaction were tried first. On 0.5.11 they still crashed, and the conformance test's metamodels took
    25 s to load instead of 3 s. They went back to `no_transaction`.
  - la-gram and la-gram-git depend on `oxigraph` `^0.5.13` themselves: one copy with the kernel's, as in the
    workspace's and the Studio's lockfiles.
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
- [x] B4's audit: `archimate4/archimate4-principle-shapes.ttl` synced again from meta's working copy, with
      `TechnologyServingBusinessDirectlyShape` rewritten (2026-12-02).
- [ ] Once meta publishes them, `npm run sync-assets -- --check` against the site shows the same bytes. On
      2026-12-03, 270 of 272 were the same. `archimate4/archimate4-principle-shapes.ttl` differs by the rewrite,
      which meta has not yet published. `catalog.ttl` is the site's of 2026-12-02 there and of 2026-11-20 here, as
      in `0.1.5`.
- [x] `npm run typecheck` and `npm test`: 972 tests across 65 files, twice (2026-12-02, with B3 and B4); 973 across
      66, three times (2026-12-03, with Oxigraph 0.5.13 and the terms remembered).
- [x] Specs:
  - KReq 1.7, 6.6, 6.7 and 1.8, KD-28 to KD-31;
  - the change log entry in `specs/kernel/tasks.md`.
- [x] `0.1.6` packed (2026-12-03): SHA-256 `0c59559ab5f19dcdc63953ae23cbc12eddb7458d819216c4e2dae1fa276e893f`, the
      same twice. la-gram, the workspace and Metamodel Studio install that archive with their lockfiles, and their
      checks pass (`specs/kernel/tasks.md`).
- [ ] `0.1.6` published (`RELEASING.md`), and installed clean from the registry in the three.
