# Tasks: linked-archi-kernel

`(KReq n.m)` points at `requirements.md`; `(Req n.m)` at la-gram's requirements.

---

## 0.1.8 — planned 2026-12-05

Decision confirmed on 2026-12-05: `0.1.8` holds a view read in IRI order, an uploaded file found by the document its
name is in, and palettes from one copy of the metamodels. Style sets published apart, a named style's label
expression read through `basedOn` and the element duplicate wait for a later release. `0.1.8` comes out before
la-gram 0.6.0, which pins it, and rdf2docs 0.2.0, whose renderer is built on it.

- [x] The three changes committed, and the version: pull request #1 (`pre-0.1.8`), merged on 2026-12-05.
- [x] Assets as the site has them: `npm run sync-assets -- --check --online`, in a scratch copy, found 272 unchanged
  and none differing (2026-12-05).
- [x] Released by the workflow on 2026-12-05 from the tag `v0.1.8`, with provenance: SHA-256 `1b5a54f1…`, integrity
  `sha512-0rNwdCEX…`.
- [x] The three changes packed and tried in la-gram (124 browser tests; the unit tests but the one test of an element
  placed twice, above) and Metamodel Studio (49 tests, 33 kernel checks, the build), each given the registry's
  `0.1.7` back after (2026-12-05).
- [x] la-gram (and its packages' peers), Metamodel Studio and rdf2docs' renderer pin it, their checks passing
  (2026-12-05): la-gram 2,427 unit tests three times over and 124 browser tests, its *view-canvas.test* expecting the
  first placement by node IRI; Studio 49 tests, 33 kernel checks, 19 page checks, 13 Python tests; rdf2docs 41 tests,
  its own registration of uploaded files gone, ArchiSurance's palettes 4.2 s → 0.9 s in Chrome.
- [x] The workspace pins it, with la-gram's canvas and session 0.6.0 from npm (2026-12-06, on its `main`): 106 unit
  tests, 29 host checks, 56 interoperability checks with la-gram 0.6.0, and its platform check on Git and RDF4J with
  la-gram-git 0.1.2.

## Palettes from one copy of the metamodels — 2026-12-05

A palette read every metamodel graph out of the store into a store of its own, for each palette: on ArchiSurance's
111,161 metamodel quads, about 0.4 s of a palette's 0.56 s. rdf2docs draws for nine presentation contexts, nine
copies; la-gram's presentation switch makes one each time (its *Queued next*, recorded 2026-12-01).

- [x] The observable store keeps one copy of its named graphs until one is written to, held weakly, and the palette
  generator reads it (KReq 1.9, KD-34). The two tests fail without it. *rdf-store.test.ts, palette-generator.test.ts*
  Typecheck and 1,018 tests pass. Nine palettes for ArchiSurance: 5.1 s, now 1.2 s (Node).

## An uploaded file found by the document its name is in — 2026-12-05

A manifest names a part by an individual in it, and the loader asks for the document that individual is in. Under the
published site, an upload's file that names its scheme alone was not found by that document, and the network was
asked for it: rdf2docs' renderer, drawing offline, missed backstage's presentation contexts that way.

- [x] `UploadedAssetSource` indexes each file by the documents its names are in, after its names and before what it
  types (KReq 3.6, KD-27). The two new tests fail without it. *uploaded-files.test.ts* Typecheck and 1,016 tests
  pass; la-gram's 2,427 unit and 124 browser tests pass on it.
- [x] Released with `0.1.8` (2026-12-05). Then la-gram's guide lists the new level among the lookup's
  (*docs-site/guide/metamodels.md*), and rdf2docs' renderer stops registering its notation files under those
  documents itself (`scripts/la-gram-renderer/renderer.ts`).

## A view read in IRI order — 2026-12-05

A store gave a view's nodes and links in the order it was given them, so two stores holding the same view — la-gram's,
and rdf2docs' renderer's — gave them differently. la-gram orders the shapes of a place by DD-45 itself, but draws the
lines in the order it reads them, so crossing lines could be drawn the other way round.

- [x] `getNodes` and `getLinks` in IRI order, by code point; the links then each after the links it ends on. The test
  fails without it. *view-manager.test.ts* Typecheck and 1,013 tests pass. On it, la-gram's 124 browser tests pass,
  and its 2,427 unit tests but one: *view-canvas.test*'s element placed twice expects the placement added first to
  keep the element's IRI as its id, and the first is now the first by node IRI, so with random node IRIs it fails
  about half the time (found 2026-12-05). It changes with la-gram's pin of `0.1.8`.
- [x] Released as `0.1.8` on 2026-12-05. la-gram and rdf2docs' renderer (`scripts/la-gram-renderer/`) then take it.

## Looks to share, and a concept's own — 2026-12-04

For la-gram's standard styles and an element's own colour (its Req 3.38–3.41), on linked-archi-meta's core-vis 0.11
and core-vis-shapes 0.7.0 (DD-47, branch `core-vis-0.11-styles`); the handoff is `.agents/tasks/shared-styles/`.

- [x] Assets from meta's branch (`npm run sync-assets -- --meta`): `core-vis-onto.ttl`, `core-vis-shapes.ttl`.
- [x] `Appearance.basedOn`, `STYLE_KEYS`, `lookValues`, `detachedLook`, `drawnLook` (KReq 4.16, KD-33).
  *appearance.test.ts*
- [x] `style-values.ts`, `concept-styles.ts`, `style-sets.ts`: a style's values, a concept's looks, style sets and
  their styles as `{ remove, add }` changes; detaching; `mayBaseOn`. *concept-styles.test.ts, style-sets.test.ts*
- [x] The view manager: `basedOn` written and read, `basedOnLooks` and `conceptLooks` on nodes and links, a named
  style or a saved look based on rather than copied, a view's looks deleted with it, the cache read again when a
  look changes. *view-manager.test.ts*
- [x] Cascade (a concept's looks go with it), *Duplicate view* and paste (kept, or detached), the IRI kind
  `styleset` with its Turtle prefix and the layout check's parts. *clipboard.test.ts, iri-layout.test.ts,
  turtle-writer.test.ts*
- [x] What the kernel writes conforms to core-vis-shapes 0.7.0, SPARQL rules included; what breaks them is reported
  by name. *shared-styles-shapes.test.ts*
- [x] Version `0.1.7`. Typecheck and 1,002 tests pass.
- [x] Meta's branch merged and published. `npm run sync-assets -- --online` took the site's catalogue, the core
  ontology and the ArchiMate manifests (2026-12-04), so `--check --online` lists nothing. Typecheck and 1,012
  tests pass.
- [x] Released by the workflow on 2026-12-04, with provenance: SHA-256 `b9ca48a8…`, integrity `sha512-Ar71ol/A…`.
- [x] la-gram and Metamodel Studio pinned to `0.1.7` from the registry, their checks passing (2026-12-04); both
  committed (checked 2026-12-05).
- [x] The workspace pinned to the kernel from the registry, with la-gram's canvas and session built on it: `0.1.8`,
  with both packages from npm (2026-12-06).
- [ ] Recorded (2026-12-04), not started: a named style's label expression read through `basedOn`; style sets read
  from a document of their own the model names but does not hold.

## Released by the workflow — 2026-12-03

From `0.1.6`, a tag `v<version>` releases the kernel, as la-gram's workflow releases la-gram-git (KReq 8.4, KD-32).

- [x] `kernel.yml`: `version` (the tag is `v` and `package.json`'s version), `check`, `package` (packed once,
  installed into an empty project, its version, `assets/` and `fixtures/` checked; its SHA-256 and integrity in the
  run's summary) and, on a tag, `npm` (`npm stage publish … --provenance` by trusted publishing, in the
  environment `npm`). The package job's script tried here on `0.1.6`; the workflow parses.
- [x] `RELEASING.md`: the jobs, the one-time setup, each release, and how `0.1.5` was published by hand.
- [x] Once, by a maintainer: the environment `npm` (a required reviewer, the tags `v*`), the ruleset for the tags
  `v*`, and the package's trusted publisher on npm (`linked-archi/kernel`, `kernel.yml`, `npm`).
- [x] `0.1.6`, its run's approval and npm's: published on 2026-12-03 by the workflow, through trusted publishing,
  with provenance.

## Large models: the model in Oxigraph for SPARQL alone; the validation copy rebuilt — 2026-12-02

For la-gram's large models (its `.agents/tasks/large-model-footprint/`):
- a 527 000-triple model held the renderer at 4.8 GiB, with its findings 51 s after opening;
- a 365 000-triple exchange import held the page for 12 s.

Version `0.1.6`, to be released by the workflow (`RELEASING.md`). The assets are synced from the site once meta
published that task's part A and `TechnologyServingBusinessDirectlyShape`'s rewrite: all 272 the site's bytes
(`sync-assets --check --online`, 2026-12-03), the catalogue and the questions among them.

- [x] `ObservableRdfStore` gives the inner store the model when SPARQL asks, in one native load from its copy (KReq
  1.7, KD-28).
  - `inBulk(fn)` is for a model written in many small steps.
  - Small writes made after reach both stores.
  - The background giving goes.
  - `rdf-engine/native-load.ts` holds the split and the N-Triples writing, for both uses.
  - *rdf-store.test.ts*: the large-addition tests rewritten, five new. *observable-store.property.test.ts*: random
    writes, bulk scopes and queries against a reference n3 store.
- [x] `listQuestions` reads the question sets through `queryMetamodels` (KReq 1.7) — *rdf-store.test.ts*.
- [x] `ValidationEngine.apply` applies a change past the incremental limit as a reload (KReq 6.6, KD-29).
  `rebuildSparqlData` builds the Oxigraph copy in one native load and frees the one it replaces; `dispose()` frees the
  engine's own — *validation-engine.test.ts*, two new.
- [x] `SparqlRunner` times each constraint it runs. `PlainReport.timing.slowRules` names those that took 500 ms or
  more, slowest first, for la-gram's console note (KReq 6.7, KD-30) — *sparql-constraints.test.ts*,
  *validation-engine.test.ts*, one new each.
- [x] `scripts/bench-model.mjs --nesting <share>` draws that share of each view's other nodes inside a container node.
  la-gram's copy is the same file.
- [x] *bench-sparql-rules.test.ts*, in the `timing` project: each bundled SPARQL-based rule under 10 s on 300 000
  generated triples with nesting, in 4.0 and 3.2 (la-gram's LM-3).
  - It fails on `0.1.5`'s assets.
  - It found ArchiMate 4.0's `TechnologyServingBusinessDirectlyShape` at 20 s. meta rewrote it, and the file is
    synced again: 0.2 s.
- [x] Oxigraph 0.5.13, where it was 0.5.11, and the terms `check` made remembered (KReq 1.8, KD-31; 2026-12-03).
  - 0.5.11 corrupted its memory now and then under heavy use: segmentation faults in Node, a crashed renderer in
    Chrome. The same work ran clean on 0.5.13, and its rules run about a quarter faster.
  - Loads in a transaction were tried first, and did not help; they made the metamodels' loading eight times slower.
  - The terms took 0.75 s of a large import's time on the UI thread — *rdf-store-check.test.ts*, which fails without
    the change.
- [x] Typecheck and the tests across 66 files pass. `npm test` takes 40 s, where it took 17 s.
- [x] Installed in la-gram for the trial: typecheck, 2 360 unit tests, and 111 of 113 browser tests pass. The two
  failures are a narrow-window timing flake that passes alone, and the Git conflict test, which fails the same on the
  registry's `0.1.5`.
- [x] Measured in the desktop app:
  - the 527 000-triple TriG opened: renderer peak 4.8 → 3.4–3.7 GiB, findings 51 → 27 s with part A's rules, the UI
    held at most 2.1 s;
  - the 365 000-triple exchange import: the UI held 12 → 5 s, findings 43 → 27 s.
- [x] Packed here as `0.1.6`, for trying it (2026-12-03): SHA-256
  `0c59559ab5f19dcdc63953ae23cbc12eddb7458d819216c4e2dae1fa276e893f`, the same twice. Not the release: the assets
  were synced again from the site after it, and the workflow packs the release.
- [x] Installed with their lockfiles, which name that trial archive's integrity (2026-12-03):
  - la-gram pins it exactly, with its packages' peers, and the registry's archive: typecheck, 2 371 unit tests, the
    build, 110 of 111 browser tests (the Git conflict test fails as on `0.1.5`) and *electron.spec*'s three;
  - the workspace from `vendor/`, with la-gram's preview and session packed on it: 103 unit tests, 29 host checks,
    and the interoperability checks but the two Studio extension cases, which need external fields the Studio's
    `v0.1.0` does not write;
  - Metamodel Studio, its fixtures refreshed from it: 43 Node tests, 13 Python tests, 31 kernel checks and 18 page
    checks.
- [x] Released by the workflow (`RELEASING.md`): the tag `v0.1.6`, both approvals; published on 2026-12-03.
- [x] la-gram and Metamodel Studio name the registry's integrity in their lockfiles (checked 2026-12-04, committed:
  checked 2026-12-05).
- [x] The workspace names it too, installs clean and runs its checks again: `0.1.8` from the registry, its archive
  gone from `vendor/` (2026-12-06).

## A metamodel uploaded as several files or a folder — 2026-12-01

For la-gram's upload of several files or a folder as one metamodel whose IRIs resolve nowhere (its Req 1.15–1.18,
`.agents/tasks/local-asset-upload/` there). Kept at `0.1.5`, still unpublished.

- [x] `UploadedAssetSource.addFiles(files)` (KReq 3.6, KD-27): every RDF file read before any is looked up, indexed by
  its names, with or without a trailing `#` or `/`, then by what it types and their namespace under the upload's own
  bases; the report — documents, metamodels with their labels, images, models, files left out, unreadable files,
  conflicts. `metamodels()`, `files()`, `clear()`; `uploadFileKind`, `UPLOAD_RDF_EXTENSIONS`,
  `UPLOAD_IMAGE_EXTENSIONS` (*uploaded-files.test.ts*).
- [x] The source names the graph: `AssetDocument.documentIri` is the file's own name from an upload; the loader names
  the graph, the status and its dedup entry after it, and records the path as the status's `location`
  (`MetamodelAssetStatus.location`, `loadDocument`'s `location`). Two spellings of one file load it once.
- [x] `claims(iri)` on `AssetSource` (optional), `UploadedAssetSource` and `ChainedAssetSource` (KReq 3.7): under an
  uploaded manifest's base, outside the published site, the chain skips its remote sources and the loader reports
  *Not among the uploaded files*. A lone ontology claims nothing, nor does a manifest uploaded alone.
- [x] `resourcePathFor(iri)` (KReq 3.8): an icon IRI to the uploaded image at the matching path, or the one image of
  its file name.
- [x] Typecheck and 960 tests across 63 files pass.
- [x] Repack `0.1.5`, still unpublished: SHA-256 `a2b0665e307687426cd2aa19a88562321ddb659e0383b2bcdef48c885fc93314`,
  365 files, the same twice; integrity
  `sha512-honq6jm8CRTEa+hB/PMXe5FWE4VF5Gy0zmLL+cBPjeizwsDurIMXKnixm/NmszSTNHEPW6m1a/3nkCMwdOKSBQ==`. Against
  `1f36746c…` only `asset-sources.ts`, `interfaces.ts` and `metamodel-loader.ts` differ.
- [x] Installed in la-gram, its lockfile changing only the archive's integrity: typecheck, 2 358 tests and 113
  browser tests pass.

## A folder's entries as the converters name them — 2026-12-01

For la-gram's import of an ArchiMate exchange file's folders, written as the ArchiMate converter writes them (its
Req 13.10, `.agents/tasks/archimate-exchange/` part 2): the list entries are named by the kernel. Kept at `0.1.5`,
still unpublished.

- [x] `folderEntryIri(folder, member)` in `model-manager/folders.ts`, the converters' `PartIri.listItem` (KReq 4.15,
  KD-26): two entries the converter wrote, from its output for an exchange file, named alike; one entry for a member
  however often it is named; `-` under a `#` (*folder-entries.test.ts*).
- [x] `partKey` in `model-manager/short-hash.ts`, the converters' `PartIri.encode`, used by `customPropertyIri` too
  (*short-hash.test.ts*; *custom-properties.test.ts* unchanged and passing).
- [x] Comments on a folder's list entry: named, or a blank node in a file written before DD-41 (`folders.ts`,
  `model-queries.ts`).
- [x] Typecheck and 945 tests across 62 files pass.
- [x] Repack `0.1.5`, still unpublished: SHA-256 `1f36746ce54cfed7db710ebc19b9052262fe0c7a945bf8491661603c5c441871`,
  365 files, the same twice; integrity
  `sha512-hSB3OgNo1f9IDh+sdT1CDFPjhPN0+dLGxQUtXIO+q04lAz+EYiHH1KYMuMm4BW6ZzjfMQzYcvUShbJW0hhK6sA==`. Against
  `efdcd00e…` only `folders.ts`, `short-hash.ts`, `custom-properties.ts` and `model-queries.ts` differ.
- [x] Installed in la-gram and Metamodel Studio, each lockfile changing only the archive's integrity. la-gram: its
  import holds the converter's folder statements for one exchange file (167, less the 5 about an element it does
  not import). Studio: its fixtures match, its kernel checks (32) and its 49 tests pass.

## The DD-15 graphs as the converters fill them — 2026-11-30

A model written by the ArchiMate converter (527 724 triples), opened in la-gram and saved as TriG: the same four
graphs, every triple kept, but the folder tree moved from the model graph to the semantic graph and the identity
alias out of the provenance graph. Kept at `0.1.5`, still unpublished.

- [x] `partitionModel` fills the graphs as DD-15 and the converters do (KReq 7.2, KD-24): the folders, their list
  entries and each concept's place in a folder in the model graph; every `dcterms:replaces` and
  `dcterms:isReplacedBy`, and a former name's `owl:sameAs`, in the provenance graph. A model's own `owl:sameAs`, and
  a `dcterms:isPartOf` something not a folder, stay in the semantic graph (*model-io.test.ts*, four tests failing
  without the change).
- [x] `PartitionContext`, `partitionContext(quads)` and `storePartitionContext(store)`: a part of the model written
  on its own (`serialize` with `quads`) goes into the graphs the whole would put it in.
- [x] Typecheck and 940 tests across 61 files pass.
- [x] Repack `0.1.5`, still unpublished: SHA-256 `f1a2e60ffd0a96ce01c034ad33bcce186f8bf6ba25fe020b5d1aa66440c6dec9`,
  365 files, the same twice. Against `23db6fe2…` only `model-io.ts` and a comment in `model-queries.ts` differ.
- [x] Installed in la-gram and Metamodel Studio, each lockfile changing only the archive's integrity. la-gram: 2 285
  tests and 109 browser tests; the converter's fixture opened and saved keeps every statement in its graph, and so
  does the model of 527 724 triples. Studio: its fixtures match, its kernel checks (32) and its 49 tests pass.
- [x] Repacked with *Large RDF batches* (KReq 1.6, KD-25) beside it, as the working tree has both: SHA-256
  `efdcd00e65c30032fe703f07821f9893ef97081aa4a48dde3b606a32e3a27564`, 365 files, the same twice. Against `f1a2e60f…`
  only `observable-store.ts` differs; against the workspace's `3bc41e0f…` (`67b7f31e…` with the batch fix alone),
  the nine files of this day's changes. Typecheck and 941 tests pass.
- [x] Installed in la-gram and Metamodel Studio in place of `f1a2e60f…`, each lockfile changing only the integrity.
  la-gram: typecheck, 2 291 tests and 109 browser tests; the model of 527 724 triples opened and saved keeps every
  statement in its graph. Studio: its fixtures match, its kernel checks (32) and its 49 tests pass.

## A large model: validation after an edit, suggestions, one slow principle — 2026-11-30

On a model of 350 000 triples (ArchiMate 3.2, opened in la-gram) every edit was followed by a validation of the whole
model — 400 s, most of it one principle shape — and the Properties pane read the whole model at every selection. Kept
at `0.1.5`, still unpublished.

- [x] Bundled assets from linked-archi-meta's working tree: ArchiMate 3.2's principle shapes, whose
  `BusinessProcessOwnershipShape` looks first for what is assigned to the process, then at its type — the same
  findings on that model, in 67 ms instead of 421 s. `npm run sync-assets -- --meta`: 1 updated, 271 unchanged;
  `catalog.ttl` unchanged.
- [x] After an edit, what reads the changed triples is what is validated again (KReq 6.5, KD-21): a triple the shapes,
  the tables or the reference check read, walked back along what they read; one the SPARQL-based constraints name,
  around its ends; one nothing names — an edit's stamps, its activity — on its ends alone; a subject's first or last
  triple by all. A model's stamp no longer validates every concept; a new activity's type no longer reaches the
  model; the walk back no longer stops at a node the edit also points to (*validation-engine.test.ts*, three of its
  tests failing without the change; an edit after edit of every kind compared with a whole validation).
- [x] `shape-reach.ts`: `predicatesRead`, every IRI a shapes graph has as a value, or `every` with a closed shape.
  `missing-references.ts`: `REFERENCE_PREDICATES`.
- [x] `SparqlRunner.run(focus, isTarget)`: a rule none of the nodes is a target of is not run; the others are given
  their targets only (*sparql-constraints.test.ts*).
- [x] `PropertyCatalog.suggest` reads by pattern, from the store's copy of the model where it keeps one, and keeps
  what it reads of the model whole until a write (KReq 4.14, KD-22). The same suggestions from either store, edit
  after edit, as a new catalog gives; the model whole read once until a write (*property-catalog-reads.test.ts*, two
  of its tests failing when what is kept is never dropped).
- [x] Measured in Node on that model, from la-gram's application: a validation after an edit 130–150 ms (1.5–2 s with
  views among the nodes), from 16 s; `suggest` 41–48 ms, from 450–530 ms.
- [x] Typecheck and 935 tests across 61 files pass.
- [x] Repack `0.1.5`, still unpublished: SHA-256 `23db6fe20c35d32c4111a976b8fb6d7fbede91f130d285ba7c3f219761e5ce82`,
  365 files, the same twice. Against `67b7f31e…` only `validation-engine.ts`, `sparql-constraints.ts`,
  `shape-reach.ts`, `missing-references.ts`, `property-catalog.ts`, `observable-store.ts` and 3.2's principle shapes
  differ.
- [x] Installed in la-gram and Metamodel Studio, each lockfile changing only the archive's integrity. Studio's kernel
  checks (32) and its 49 tests pass.
- [ ] Recorded (2026-11-30), not started: the core's viewpoint conformance rules evaluate a `MINUS` over the whole
  model — 0.7 s each on that model whatever the nodes validated. In linked-archi-meta.
- [x] Unloading a metamodel does not read the model back (KReq 3.5, KD-23): `ObservableRdfStore.update` passes an
  update that drops or clears one named graph straight to the inner store, telling no listener. Unloading ArchiMate
  4.0 with that model open held la-gram's page for 34 s (*rdf-store.test.ts*: the model's graph not read, nothing
  told, the graphs gone, another update read back as before).

## Public npm scope for K02b — 2026-11-29

- [x] Pack version `0.1.5` as `@linked.archi/kernel`. The publication dry run, typecheck and 923
  unit tests pass. All 275 assets and fixtures match the previous candidate byte for byte.
- [x] la-gram, the workspace and Metamodel Studio install that exact archive.
- [x] Published by hand on 2026-12-01, byte for byte the archive the three had installed. Clean installs from the
  registry are tracked for `0.1.6`, in the 2026-12-02 section.

## Advice switched off — 2026-11-29

For la-gram's *File › Settings… › Validation* (its Req 6.13): a consumer may leave advice out of validation, a rule
never (KReq 6.4, KD-20).

- [x] `rdf-engine/shape-switches.ts`, exported: `switchableShapes` lists a shapes document's advice — a shape with a
  target whose `sh:severity` is `sh:Warning` or `sh:Info`, and so is every property shape under it, at any depth —
  by label (`skos:prefLabel`, `rdfs:label`, `sh:name`, else its IRI's local name in words, without `Shape`), with
  its severity, definition and messages (`sh:message`: its own, its SPARQL-based constraints', its property shapes'). `switchShapesOff` adds `sh:deactivated true` beside each named one, in its graph; a
  name that is no advice is passed over, and nothing named gives the same array back.
- [x] Among the bundled assets: all 21 of ArchiMate 4.0's principle shapes and 23 of 3.2's, the core's ten Warnings
  and Infos and none of its three Violations, no relationship shape. A Warning node shape whose property shape names
  no severity is not advice (*shape-switches.test.ts*).
- [x] Both engines leave a shape switched off out: the SHACL library (the core's view rule) and the SPARQL-based
  constraints (the single point of failure), in the validation engine (*shape-switches.test.ts*).
- [x] Typecheck and 923 tests across 59 files pass.
- [x] Repack `0.1.5` again, still unpublished: SHA-256 `3fa26abd57e7d84f72f07e1c2debcaa65be875c427c936eaafd039fd5109bbf9`,
  365 files, the same twice (`2001d3a8…` before it). Against that archive `shape-switches.ts` is new and
  `package.json` exports it.
- [x] Each switchable shape carries its findings' messages, so that la-gram tells a finding's switch by its text, and
  one with no label is named from its IRI in words. Repacked: SHA-256
  `6a209139712ccb165ee309ef6de80bf8a0ca39443c7455644736d4e634e5a0b8`, the same twice; against `3fa26abd…` only
  `shape-switches.ts` differs.
- [x] Installed in la-gram and Metamodel Studio, each lockfile changing only the archive's integrity.
- [x] The workspace installs the same `6a209139…` archive. Its clean build, 102 unit tests, 28 host
  checks and 56 browser interoperability checks pass with la-gram `b2a582b`.

## The principle shapes: single points of failure in technology, and the shop's deployment — 2026-11-29

For linked-archi-meta's principle shapes, 4.0 and 3.2. In both a single point of failure is a service one node,
device or system software provides, no longer a service one application component realizes; the shapes that clashed
with it or repeated another are removed, and the rest are corrected (meta's history notes list each). The shop the
interoperability fixture is built from had no technology, so under the new rule it raised no finding at all, and the
consumers' conformance check would have compared two empty lists.

- [x] Bundled assets from linked-archi-meta's working tree: ArchiMate 4.0's and 3.2's principle shapes.
  `npm run sync-assets -- --meta`: 2 updated, 270 unchanged; `catalog.ttl` kept.
- [x] `fixtures/interoperability/shop-seed.ttl`, still la-gram's documentation model byte for byte, gains a Shop
  server, in no view, that realizes both components and is the only provider of a Hosting service, which serves
  them. `archimate4-demo.trig` is the seed opened, given the Payments → Gift wrapping realization and its editorial
  note, and saved, as the workspace's editor test makes it; that procedure rebuilt today's fixture byte for byte
  from today's seed before it built the new one. Its note names the Shop server.
- [x] `expected-findings.json`: still three, all Info — Payments and Web shop each deployed on only one node
  (`CriticalNodeSingleDeploymentShape`), and Hosting provided by one technology element
  (`SinglePointOfFailureShape`). No other finding: the derived realizations from the node raise none.
- [x] Typecheck and 918 tests across 58 files pass, `conformance.test.ts` among them.
- [x] Repack `0.1.5` again, still unpublished: SHA-256 `2073e162ed8ddcda7e10ba1de5cef6f76da428b027b31e231b2a4a39ff2feba3`,
  the same twice (`7a095263…` before it). Against that archive the two principle shapes and the three fixture files
  differ.
- [x] ArchiMate 3.2's single point of failure moves to technology too (a business, application or technology
  service); the 3.2 principle shapes synced again, 1 updated, 271 unchanged; 918 tests pass. Repacked:
  SHA-256 `2001d3a84a808e18bc0b2a4296e055f3aa40de297b86ea702c7a7364a558a9cd`, the same twice; against `2073e162…`
  only `archimate3.2-principle-shapes.ttl` differs.
- [x] Installed in la-gram and Metamodel Studio, each lockfile changing only the archive's integrity.
- [x] The workspace installs the same `2001d3a8…` archive and qualifies the new fixture on 2026-11-29.
  The seed rebuild matches the packaged TriG. The host verifies the informational deployment and
  Hosting findings. The mock and read-only host projections use the new canonical data.
  Typecheck, build, 102 unit tests, 27 strict-CSP host checks and 55 interoperability checks pass
  with an isolated la-gram `9ef80f9` web build.

## Realization first from internal active structure to a service; interface flow questions — 2026-11-29

For linked-archi-meta's ArchiMate taxonomies: from an application component to a service la-gram proposed
Assignment first. Every relationship the tables permit from internal active structure to a service is derived, so
the general order decided among them. Meta adds `:ActiveStructureServiceProposalOrder` to both versions (Realization,
Serving, Assignment), and the manifests name it. From an interface, assignment to a service is drawn directly and
stays first.

- [x] Bundled assets from linked-archi-meta's working tree, which differs from `HEAD`, `53a89ef`, only by this
  change: ArchiMate 4.0's and 3.2's taxonomies and manifests, and the questions of `53a89ef` (Which flows involve
  application interfaces?, 4.0 and 3.2). `npm run sync-assets -- --meta`: 6 updated, 266 unchanged; `catalog.ttl`
  kept.
- [x] `questions-bench.test.ts`: 41 questions with ArchiMate 4.0, 40 with 3.2. As committed, `interface-flows` took
  3.7 s on the 350 000 triples, over its 1 s limit: it tested every relationship's type against the flow types, and
  each end's against the interface types, in every named graph. Meta's query now finds the flow types and the
  interface types once and joins; meta's example models give the same answers (`validate.sh --questions`).
- [x] Typecheck and 918 tests across 58 files pass.
- [x] Repack `0.1.5` again, still unpublished: SHA-256 `7a09526303993b1e90ddaba660c04be2c0ce6b0a16acbd2c8705c11f02714e2d`,
  364 files, the same twice (`486eb909…` before it). Against that archive only the six assets differ.
- [x] Installed in la-gram, the workspace and Metamodel Studio, each lockfile changing only the archive's integrity.
  la-gram proposes Realization first for the 23 pairs this changes (9 in 4.0, 14 in 3.2) and Assignment from an
  interface; its question counts follow. The workspace's typecheck and 102 tests pass. Studio's fixtures and
  templates follow (core 0.8.0 and ArchiMate 4.0's ontology from the archive before, the taxonomy and manifest from
  this one), and its checks count ten orders.

## A relationship's multiplicity — 2026-11-29

For linked-archi-meta's core 0.8.0 (DD-46): multiplicity on a relationship's ends, which ArchiMate 4.0 and UML define
with their own subproperties of the core's.

- [x] Bundled assets from linked-archi-meta's `HEAD`, `19eed77` (exported clean, so that uncommitted work in the
  checkout stays out): core 0.8.0, core-shapes 0.5.0 (`archsh:MultiplicityShape`), ArchiMate 4.0's ontology, taxonomy
  and element shapes. `npm run sync-assets -- --meta`: 5 updated, 266 unchanged; `catalog.ttl` kept.
- [x] `multiplicityOf`, `multiplicityProperties` (`model-manager/multiplicity.ts`, exported): read under the core's
  properties and every subproperty the metamodels declare, at any depth; a value under two names once, several each
  once, in order; a value that is no literal left out (KReq 4.13, KD-18, *multiplicity.test.ts*).
- [x] `IRI.subPropertyOf`, `IRI.sourceMultiplicity`, `IRI.targetMultiplicity` in `vocabulary.ts`.
- [x] `PropertyCatalog.suggest`: an attribute offered for a type by `arch:domainIncludes` as by `rdfs:domain`, and not
  for a type neither covers; a property with a subproperty offered for the type not offered for it, but under *used in
  this model* when the model uses it (KReq 4.8, KD-19, *multiplicity.test.ts*). Among the bundled vocabularies this
  moves ArchiMate 4.0's multiplicity from *More* to its relationships, and core's `arch:templateResource` from *More*
  to deliverable templates and presentation formats.
- [x] The bundled core and ArchiMate 4.0 shapes in the validation engine: the core's notation, order and one-per-end
  rules and ArchiMate's narrowing, under either property, each reported once, no constraint refused
  (*multiplicity.test.ts*).
- [x] Typecheck and 918 tests across 58 files pass.
- [x] Repack `0.1.5` again, still unpublished: SHA-256 `486eb9092d1f910864ceec3b4144cc071f61e0e801eb41e929ffe0d42300de06`,
  364 files, the same twice (`c4e21b8e…` before it). Against that archive the five assets, `package.json`,
  `property-catalog.ts` and `vocabulary.ts` differ, and `multiplicity.ts` is new.
- [x] Installed in la-gram, its lockfile changing only the archive's integrity; la-gram draws multiplicity by a
  line's ends (la-gram's Req 4.24); its unit and browser suites pass.
- [x] The workspace installs the same archive. Its preview and staged workbench were rebuilt from la-gram
  `48a14e9`. The browser checks display the core target multiplicity and the ArchiMate source
  multiplicity in the preview and staged editor, and compare the preview with standalone la-gram.
- [x] Install in Metamodel Studio: with the next archive, `7a095263…` (above), on 2026-11-29.

## A custom property made a property, and back; identifying values; a finding's value — 2026-11-29

- [x] `customPropertyConversion`, `customPropertyConversionInModel` and their `convert…`: a custom property's values
  written as a property's, as `ConversionTarget` says it takes them; a value it does not take kept (KReq 4.12, KD-15,
  *custom-properties.test.ts*).
- [x] `customPropertyFromProperty`, `customPropertyFromPropertyInModel`, their `make…` and `propertyOwners`: a
  property's values made pairs, as written; and back as they were (KReq 4.12, KD-15, *custom-properties.test.ts*).
- [x] `fitsDatatype`: a value's lexical form for the XSD datatypes la-gram's fields write (*custom-properties.test.ts*).
- [x] `PropertyCatalog.resolveProperty`: a property typed for a conversion, a plain name in the model's namespace (KD-15,
  *custom-properties.test.ts*).
- [x] `IDENTIFYING_VALUES`: no values proposed when five or more concepts each have their own (KReq 4.8, KD-16,
  *property-usage.test.ts*).
- [x] `ValidationResult.value` from `sh:value` and a SPARQL constraint's `$value`, through the worker's plain report
  (KReq 6.3, KD-17, *shacl-validator.test.ts*).
- [x] Typecheck and 909 tests across 57 files pass.
- [x] Repack `0.1.5` again, still unpublished: SHA-256 `c4e21b8ecb3cf97b7cf020155cd842c60412bfbb593acc56a87e9104554192a8`,
  363 files, the same twice (`c6e09a82…` before it). Against that archive `custom-properties.ts`,
  `property-catalog.ts`, `interfaces.ts`, `shacl-validator.ts`, `sparql-constraints.ts` and `validation-engine.ts` differ.
- [x] Installed in la-gram, the workspace and metamodel-studio, each lockfile changing only the archive's integrity.
  The workspace's typecheck and 102 tests pass; the studio's 48 Node tests, 13 Python tests and 32 kernel checks pass.
- [x] la-gram: converting a property both ways, a custom property's findings under its value, a suggestion's language
  (la-gram's Req 3.32, 3.33, 3.35); its unit and browser suites pass.

## Counted over the concept's kind — 2026-11-28

- [x] `suggest` counts over the concept's kind — its types, the placeable types above them, and their subtypes — and
  names it in `usage.over` when broader (KReq 4.8, KD-14, *property-usage.test.ts*: a subtype's concepts counted as the
  type's; a subtype's concept among its parent's, named; an abstract grouping's sibling not counted).
- [x] Typecheck and 896 tests across 57 files pass.
- [x] Repack `0.1.5` again, still unpublished: SHA-256 `c6e09a82f69c20a1d9c1896f63607a033d2818a67691fd7f0d8456bb377e068b`,
  363 files, the same twice (`b0f125f6…` before it). Against that archive `src/model-manager/property-catalog.ts`
  differs, and the core-vis markers `filled-diamond.svg` and `hollow-diamond.svg`, as committed in `3b71ed5`.
- [x] Installed in la-gram, the workspace and metamodel-studio, each lockfile changing only the archive's integrity.
  The workspace's typecheck and its tests pass; the studio's Node, Python and kernel checks pass.
- [x] la-gram: *Suggested for ‹type›* counted over the kind, and the type counted over named (la-gram's Req 3.24);
  its unit and browser suites pass.

## Values from the model for a property from outside — 2026-11-28

- [x] `PropertySuggestion.valuesInModel`: an `outside` suggestion no concept of the type has proposes the model's
  values, counted over the model (KReq 4.8, KD-13, *property-usage.test.ts*).
- [x] Typecheck and 894 tests across 57 files pass.
- [x] Repack `0.1.5` again, still unpublished: SHA-256 `b0f125f66a2af1f685652f7cf6b62012467265dae773a480323026d617867e37`, 363 files
  (`1ad54496…` before it). Against that archive only `src/model-manager/property-catalog.ts` differs. Packed before
  the working tree's change to `assets/core-vis/markers/filled-diamond.svg` and `hollow-diamond.svg`, which is not
  this change's and is not in it.
- [x] Installed in la-gram, the workspace and metamodel-studio, each lockfile changing only the archive's integrity.
  The workspace's typecheck and its tests pass; the studio's Node, Python and kernel checks pass.
- [x] la-gram: the value of a property from outside, on a type that has none, proposes the model's (la-gram's Req
  3.25); its unit and browser suites pass.

## A property from outside, for every type — 2026-11-28

- [x] `PropertySuggestion.outside`: a property the model uses from a vocabulary that is not loaded (KReq 4.8, KD-13,
  *property-usage.test.ts*, *custom-properties.test.ts*).
- [x] Provenance records skipped: their statements were offered as the model's properties (a test that fails
  without the fix, *property-usage.test.ts*).
- [x] Typecheck and 894 tests across 57 files pass.
- [x] Repack `0.1.5` again, still unpublished: SHA-256 `1ad54496a69a4539452e77c9d5a2ea1645366aca674c43b9a37905b990e67cfd`, 363 files, the same twice
  (`e35c1042…` before it). Against that archive only `src/model-manager/property-catalog.ts` differs.
- [x] Installed in la-gram, the workspace and metamodel-studio, each lockfile changing only the archive's integrity.
  The workspace's typecheck and its tests pass. The studio's 48 Node tests, 13 Python tests and 32 kernel checks
  pass, the new one a form's field `https://schema.org/about` offered for its type (its SReq 9.6).
- [x] la-gram: *Suggested for ‹type›* lists them for every type, behind a switch (la-gram's Req 3.24); its unit and
  browser suites pass.

## A link by a property from outside — 2026-11-28

- [x] `suggest` offers a link by a property no loaded vocabulary declares under `model` (`isExternalLink`,
  `declared`): not a drawn relationship form, a pair's link or RDF's own; `takesLinks` is true for one whose values in
  the model are links (KReq 4.8, KD-13, *property-usage.test.ts*, *custom-properties.test.ts*).
- [x] Typecheck and 894 tests across 57 files pass.
- [x] Repack `0.1.5` again, still unpublished: SHA-256 `e35c1042284d994a6db95ce09e195d0e0be135a09ffd2c2b45b74bd68a3aa5da`, 363 files, the same
  twice (`1f25f02a…` before it). Against that archive only `src/model-manager/property-catalog.ts` differs.
- [x] Installed in la-gram, the workspace and metamodel-studio, each lockfile changing only the archive's integrity.
  The workspace's typecheck and 101 tests pass. The studio's 48 Node tests, 13 Python tests and 31 kernel checks
  pass.
- [x] la-gram: `schema:about` typed on one concept is offered on the next, its value a link (la-gram's Req 3.6,
  3.24); its unit and browser suites pass.

## The order by prefixed name — 2026-11-28

- [x] `compareProperties`: by CURIE as text, those no prefix covers after them by IRI, then by label, then by IRI;
  `suggest` sorts each group with it, and `PropertyCatalog.curie` gives the CURIE shown, for la-gram's list of a
  concept's properties (KReq 4.8, KD-10, *property-usage.test.ts*: a label that sorts before its CURIE's place).
- [x] Typecheck and 893 tests across 57 files pass.
- [x] Repack `0.1.5` again, still unpublished: SHA-256 `1f25f02a1537d48be1012bae44d08a13d19f8d617d1ec13faa45c1da3a03249c`, 363 files, the same
  twice (`c5c63bbc…` before it). Against that archive only `src/model-manager/property-catalog.ts` differs.
- [x] Installed in la-gram, the workspace and metamodel-studio, each lockfile changing only the archive's integrity.
  The workspace's typecheck and 101 tests pass. The studio's 48 Node tests, 13 Python tests and 31 kernel checks
  pass.
- [x] la-gram: *Add a property…* and the Properties tab's list in this order (la-gram's Req 3.6, 3.24); its unit and
  browser suites pass.

## Renaming a custom property — 2026-11-28

For la-gram's rename of a custom property (see `plan.md`, *Renaming a custom property*).

- [x] `customPropertyRename`, the change, and `renameCustomProperty`. Every pair of the concept by the name is renamed
  and keeps its IRI. A pair another concept links to is copied for the concept instead. A value the concept has
  already by the new name is not had twice. An empty name, or the same name, changes nothing (KReq 4.11, KD-12,
  *custom-properties.test.ts*).
- [x] Across the model: `customPropertyOwners`, `customPropertyRenameInModel` and `renameCustomPropertyInModel`, on
  one rule with the rename on one concept; a pair the renamed concepts share renamed once; each change undone as its
  inverse gives the model back (KReq 4.11, KD-12, *custom-properties.test.ts*).
- [x] Typecheck and 892 tests across 57 files pass.
- [x] Repack `0.1.5` again, still unpublished. `npm pack --ignore-scripts` (Node 26.13.1, npm 11.20.0) twice gives
  the same 363-file archive, SHA-256 `c5c63bbc7acf5ff089ff85f181775a292ed986d3501aade3aa5aa51d7f6a1dbd`
  (`38b1a395…`, with the rename on one concept, and `04dc594b…` before it). Against `04dc594b…` only
  `src/model-manager/custom-properties.ts` differs.
- [x] Installed in la-gram, the workspace and metamodel-studio, each lockfile changing only the archive's integrity.
  The workspace's typecheck and 101 tests pass. The studio's 48 Node tests, 13 Python tests and 31 kernel checks
  pass.
- [x] la-gram: a custom property renamed from its name in the Properties tab, *Only here* or *Across the model*
  (la-gram's Req 3.29); its unit and browser suites pass.

## Custom properties — 2026-11-28

For la-gram's custom properties (see `plan.md`, *Custom properties*).

- [x] `custom-properties.ts`: `customPropertyIri`, the converters' `PartIri.propertyValue` (their output's digests
  for the payment platform's merchant reproduced); `customPropertiesOf`, `customPropertyQuads` (none when the concept
  has the pair, a UUID-named one when the converters' IRI names an edited pair; with a source's property ID, and
  without a name or a value it lacks — the converter's pair, quad for quad), `addCustomProperty`,
  `setCustomPropertyValue`, `collectCustomProperty` and `removeCustomProperty` (KReq 4.10, KD-12,
  *custom-properties.test.ts*).
- [x] `cascade.ts`: a concept's unshared pairs go with it (*custom-properties.test.ts*).
- [x] `PropertyCatalog`: the model's custom properties offered by name with `usage` and `values`; a pair's own
  statements not offered; a name typed that is no CURIE with a known prefix and no absolute IRI resolved to a custom
  property (KReq 4.8, KD-12, *custom-properties.test.ts*).
- [x] Exported as `./model-manager/custom-properties.js`: the export map has 80 entries.
- [x] Typecheck and 886 tests across 57 files pass.
- [x] Repack `0.1.5` again, still unpublished (decision confirmed on 2026-11-28). `npm pack --ignore-scripts` (Node
  26.13.1, npm 11.20.0) twice gives the same 363-file archive, SHA-256
  `04dc594b26332ae57eaface173891873c346d6ea8c44cbd4f4ea1258e128e1d1` (with the property ID; `8123ea74…` before it). Against the second repack of the day,
  `package.json`, `cascade.ts` and `property-catalog.ts` differ and `custom-properties.ts` is new.
- [x] Installed in la-gram, the workspace and metamodel-studio, each lockfile changing only the archive's integrity.
  The workspace's typecheck and 101 tests pass. The studio's 48 Node tests, 13 Python tests and 31 kernel checks
  pass, and its fixtures match the assets.
- [x] la-gram: custom properties listed, edited, removed, added from the picker and the fold (la-gram's Req 3.28,
  DD-55), and its ArchiMate exchange import's properties written as the converter's pairs (Req 13.7); its unit and
  browser suites pass.

## Values, range datatypes and the picker's order — 2026-11-28

For la-gram's values proposed, its several values and *Is abstract* as a boolean (see `plan.md`, *Values, range
datatypes and the picker's order*).

- [x] `PropertySuggestion.values`: what the concepts of the concept's asserted types have, each as written (`isIri`,
  `language`, `datatype` other than `xsd:string`) with its `count`, the most used first, then by value, at most
  `MAX_PROPOSED_VALUES` (50); given with `usage` (KReq 4.8, KD-9, *property-usage.test.ts*).
- [x] Within a group, sorted by namespace as the CURIE shows it, then by label, then by IRI; replaces required, then
  most used (KReq 4.8, KD-10, *property-usage.test.ts*).
- [x] `PropertyCatalog.datatypeOf(iri)`: the first XSD `rdfs:range` (KReq 4.9, KD-11, *property-usage.test.ts*).
- [x] Typecheck and 877 tests across 56 files pass.
- [x] Repack `0.1.5` again, still unpublished. `npm pack --ignore-scripts` (Node 26.13.1, npm 11.20.0) twice gives
  the same 362-file archive, SHA-256 `8472ce5fa8cb7e37035cdc37ab6450a090ef272a0cd791045957d6f2c581281c`. Against
  the first repack of the day only `src/model-manager/property-catalog.ts` differs.
- [x] Installed in la-gram, the workspace and metamodel-studio, each lockfile changing only the archive's
  integrity. The workspace's typecheck and 94 tests pass. The studio's 48 Node tests, 13 Python tests and 31 kernel
  checks pass, and its fixtures match the assets.
- [x] la-gram: values proposed, several values as a group, a datatype from the range, the fold's counts on demand
  (la-gram's Req 3.24–3.27, DD-50 to DD-53); its unit and browser suites pass.

## Property usage in suggestions — 2026-11-28

For la-gram's *Suggested for ‹type›* fold in the Properties tab (see `plan.md`, *Property usage in suggestions*).

- [x] `PropertySuggestion.usage` gives `{ count, of }` for the concepts of the concept's asserted types, the concept
  included. `required` marks a property that a shape for the type asks for a value of (`sh:minCount` ≥ 1). Within a
  group: required, then most used, then by name (KReq 4.8, KD-9, *property-usage.test.ts*); the order is KD-10's
  since the second repack of the day.
- [x] Typecheck and 875 tests across 56 files pass.
- [x] Repack `0.1.5`, which is not published yet: decision confirmed on 2026-11-28 to keep that version for now.
  `npm pack --ignore-scripts` (Node 26.13.1, npm 11.20.0) twice gives the same 362-file archive, SHA-256
  `72456ae11533334ca9af1984933d5d67f72e3af4287507304c1af9f5d3872de7`. Against the archive of 2026-11-27 only
  `src/model-manager/property-catalog.ts` differs.
- [x] Installed in la-gram, the workspace and metamodel-studio, each with its lockfile. la-gram's and the
  workspace's lockfiles change only the archive's integrity. The studio moves from `0.1.5-k02b.1`. la-gram's
  typecheck and retained `property-catalog.test.ts` (13) pass. The workspace's typecheck and 94 tests pass. The
  studio's 48 Node tests, 13 Python tests and 31 kernel checks pass, and its fixtures match the assets.
- [x] la-gram: *Suggested for ‹type›* and the picker's count, on that archive (la-gram's Req 3.24, DD-50). la-gram's
  2,147 unit tests and its browser check of the fold pass.

## K02b local 0.1.5 release — 2026-11-27

- [x] Freeze the explicit 79-entry export map, including its asset wildcard, from the reviewed
  `0.1.5-k02b.3` candidate. Audit literal imports across application source, tests and build scripts.
  All 36 workspace package paths and 89 named imports, and all 65 la-gram paths and 307 named
  imports, resolve to the expected files and symbols. The modeller's application-only inventory
  lists 60 module paths.
- [x] Set the package and lockfile to `0.1.5`. Two runs of `npm pack --ignore-scripts` produce the
  same 362-file archive on Node 26.13.1 and npm 11.20.0. SHA-256
  `56820a90bb081232e7bb59ea289f8c44096749642fadaea2ea6dda9917c3789c`. Repacked ten times on 2026-11-28: with the
  property use counts, with the values, range datatypes and order, with custom properties, twice with their
  rename, with the order by prefixed name, three times with properties from outside, and with the count over
  the concept's kind; again on 2026-11-29, with conversion between custom and vocabulary properties, as the
  sections above record. The export map has 80 entries since the third.
  The release README and package version account for all changes from the candidate. All 275
  assets and fixtures, and all TypeScript files, compare byte for byte.
- [x] Typecheck and 871 tests across 55 files pass. Clean locked installs in the workspace
  (`b4a43af`) and la-gram (`8a8a2ad`) use that archive and resolve one n3 `2.13.12` and one
  Oxigraph `0.5.11` each. Both consumer unit suites run the packaged conformance runner.
- [x] The two production browser builds pass 42 interoperability checks across the bundled 4.0
  snapshot, declared 3.2 and the Studio extension. Workspace typecheck, build, 94 unit tests, 20
  strict-CSP host checks and the dev demo pass. la-gram typecheck, web/Electron/CLI builds, 2,141
  unit and timing tests, 102 browser tests including both Electron checks, strict docs and the
  installed la-gram-git checks of two RDF models pass.
- [x] The owner selected public npm. The publication dry run passes for the exact `6a209139…`
  candidate.
- [x] Approve and publish the package, then qualify it in both consumers: published by hand on 2026-12-01, after
  the consumers had qualified the same archive. Broader Studio API and Kotlin qualification follow separately
  (*Queued for K02*).

## Stage A pre-release recheck (2026-11-27)

- [x] Typecheck and all 871 tests across 55 files pass on the `0.1.5-k02b.3` candidate source.
- [x] `npm pack --ignore-scripts` reproduces the existing consumer archive byte for byte with SHA-256
  `849484b31ef75d36c9e9b6fc6b42ceae8bfbe6dce6309a069caa1fdf62996cfa`.
- [x] Prepare the local `0.1.5` archive after the owner's go-ahead. See the release evidence above.

## K02b local Stage A candidate — 2026-11-27

- [x] Take the asset cache version, software agent and checkpoint database name from the caller. la-gram
  passes its established values through the migration task. The package has no la-gram build globals.
- [x] Use the requested RDF label language for generated validation messages with stable ordering of fallback
  labels. Test regional language selection and reversed RDF statement order. The Studio browser case compares
  the English finding in both apps on a bilingual model (KReq 6.1, *shacl-validator.test.ts*).
- [x] Typecheck and 871 kernel tests passed. Pack `0.1.5-k02b.3` with Node 26.13.1 and npm 11.20.0. The
  reproducible 362-file archive has SHA-256 `849484b31ef75d36c9e9b6fc6b42ceae8bfbe6dce6309a069caa1fdf62996cfa`.
  All 275 asset and fixture files match `0.1.5-k02b.2` byte for byte. The subsequent meta commits have their
  own asset-refresh scope.
- [x] Clean locked installs use one n3 `2.13.12` and one Oxigraph `0.5.11` per application. Both consumers
  use the same archive and pass the packaged shop conformance check. The workspace and isolated la-gram
  browser builds compare all 272 bundled asset files and exercise the default, 3.2 and Studio variant.
- [x] Qualify the final local version. The registry release is tracked under K02b local 0.1.5.

## K02b pending-write performance candidate — 2026-11-27

- [x] Finish a large checked pending write with one native insertion. Retain the JavaScript graph and its
  language fallback order. Verify removed statements stay removed, nested RDF survives, and materializing the
  batch emits no edit event. Keep the quad path for blank nodes and after a partial native load failure
  (KD-8, KReq 1.5, 5.1, *rdf-store.test.ts*).
- [x] Kernel typecheck and 870 tests pass. Pack `0.1.5-k02b.2` from `a9f0b38` plus the working store change
  in an isolated source tree. The 364-entry archive reproduces byte for byte. SHA-256
  `648b6539767017d31061adff7c2f2fdbfca19aa9b840fc8476a76dac8838984d`. The store module and package version
  account for the difference from `0.1.5-k02b.1`.
- [x] The workspace and isolated la-gram `9542540` install this exact archive. The 34 browser interoperability
  checks pass, including ArchiMate 3.2, drawing order, the Studio extension and RDF 1.2 terms. In the isolated
  modeller, typecheck, web and Electron builds, 97 browser checks, two Electron smoke tests, and the
  la-gram-git build and checks of example models pass.
- [x] Align both consumer pins in the successor `0.1.5-k02b.3` candidate through the migration task.

## Drawing order — 2026-11-26

For la-gram 0.4.0, which ships the K02b kernel (la-gram's `.agents/tasks/drawing-order/`).

- [x] Sync core-vis 0.10 and core-vis-shapes 0.6.0 from meta: `arch-vis:zOrder`, an integer on a node. The asset check
  found only those two files differ; the catalogue is unchanged (KReq 3.3).
- [x] `NodeInfo.zOrder`, read with the node; `setNodeZOrder`, by node IRI, an `xsd:integer`, none for 0; copied by
  `copyPlacements` (*Duplicate view*, paste); one value in a merge, with the bounds in the built-in limits
  (KReq 4.7) — *view-manager.test, single-valued.test*
- [x] `drawing-order.ts`: `compareDrawingOrder`, `sortByDrawingOrder`, `reorder` — front, back, one step forward or
  backward — exported from `modelManager` (KReq 4.7) — *drawing-order.test*, with property tests that a step changes
  places only with the node it passes and that front and back keep each group's order
- [x] Typecheck and the unit tests: 52 files, 863 tests
- [x] Packaged as `0.1.5-k02b.1` from `a9f0b38` (2026-11-26), as `0.1.5-k02b.0` was: an isolated source tree,
  `npm version 0.1.5-k02b.1 --no-git-tag-version --ignore-scripts`, `npm pack --ignore-scripts` (Node 26.13.1, npm
  11.20.0). 364 files, SHA-256 `f37701a717664d8f8ac82796c2755158ea462d6c71dca0d82144078a64783474`; repacked, the
  same bytes. Against `k02b.0` only the two core-vis files, `drawing-order.ts`, the four changed modules and the
  version differ; the package map is unchanged (consumers import `reorder` through `./model-manager`). Pinned in
  la-gram and the workspace; the workspace's typecheck, 76 tests, build, 15 host checks and 23 interoperability checks
  (against la-gram's build with drawing order) pass

## K02b shared package candidate — 2026-11-26

- [x] Replace the provisional wildcard with 78 explicit package entries plus the bundled asset pattern.
  The map covers the current application and Studio imports and the supported barrels. A clean install
  resolved the entries and all 272 asset files. The 14 retained la-gram tests still use application code.
- [x] Export `@linked-archi/kernel/conformance` and run the bundled shop fixture through normal model open,
  save and validation in the kernel and both applications. The runner verifies model and metamodel IRIs,
  canonical TriG and three pinned SHACL results. Each repository's existing unit-test job includes the test.
- [x] Build `0.1.5-k02b.0` from kernel `7f17a3a` plus `package.json`, `README.md`, `src/conformance.ts`
  and `src/__tests__/conformance.test.ts` from this task. In the isolated source tree, set the version using
  `npm version 0.1.5-k02b.0 --no-git-tag-version --ignore-scripts` and pack with `npm pack --ignore-scripts`
  (Node 26.13.1 and npm 11.20.0). The archive has 363 files and SHA-256
  `7781026305766c8b8f0b3cd2e20bba6171b625fb3bdc472e255cc57a5b387b41`.
  Repacking the same source with those tool versions produced identical bytes.
  The bundled ArchiMate 3.2 ontology matches meta `9a8dd0b` (SHA-256
  `5ed7f2856c30262cb82e7d50e87f4d6797fd7ec932f509dec291881c437cc051`).
  The in-progress drawing-order work is qualified separately.
- [x] Install that archive in both consumers. Each resolves one copy of n3 and Oxigraph. The isolated
  candidate passed typecheck and 856 kernel tests, including timing tests. la-gram's typecheck, web,
  Electron and CLI builds, and la-gram-git package and model checks passed. Clean installs with both
  consumer lockfiles passed. The kernel CI steps passed locally on Node 22.23.5 and npm 10.9.9
  with 853 unit tests and a 363-file pack dry-run.
- [x] The matched browser builds passed all 23 workspace interoperability checks, including declared
  ArchiMate 3.2 and the Studio extension. The 3.2 check compares both built ontology files to the installed
  kernel asset. la-gram `c0d399f` passed 2,069 tests and all 97 browser checks, including two Electron checks.
  The workspace passed 76 tests and 15 strict-CSP host checks.
- [x] Promote the candidate through the local 0.1.5 release checks above.

The local workspace supplies its asset base, validation worker, software identity and storage scope.
With `0.1.5-k02b.3`, la-gram also supplies its existing asset cache version, provenance identity and
channel-scoped IndexedDB history at its call sites.

## Nested SHACL forms and owned resources — 2026-11-26

- [x] Read conjunctive named and anonymous `sh:node` targets directly. Keep the singular descriptor field
  for existing consumers. Report unsupported paths and recursive or malformed forms (KReq 3.4).
- [x] Mint named parts and verify explicit ownership, model membership and competing references before edits.
  Exact removals preserve shared parts, branches and unrecognised predicates, types and RDF terms (KReq 4.6).
- [x] Typecheck and run all 855 kernel tests on the draft package source. Compare archive contents with
  the reviewed 0.1.4 package. All 272 assets and all fixtures match. The draft `0.1.5-w04.0` SHA-256 is
  `def9927ba0103fb5a1963721b189fd041364fd4fb72a1390123b48d06cf16e16`.
- [x] Install the same archive in the workspace and an isolated la-gram build. The browser harness verifies
  exact change-set replay, undo, bidirectional RDF and unlinking a shared resource. All 93 la-gram web tests
  passed. The browser-only build skipped two Electron smoke tests.
- [x] The workspace interoperability suite generated a pinned ArchiMate 4.0 extension through Studio and
  both browsers passed the edited RDF handoff on the draft archive (2026-11-26).
- [x] Freeze the shared API and qualify the local `0.1.5` release in both apps. Publication is tracked above.

## SHACL presentation in the draft 0.1.4 package — 2026-11-25

- [x] Remove the field-presence calculator and its weight vocabulary. Keep tool-neutral SHACL property
  descriptors, language selection and validation. The descriptor tests cover section order and conflicting orders.
- [x] Sync the restored core ontology and shapes and the edited default element shapes. The asset check found
  all 272 mapped files match the meta checkout.
- [x] Typecheck and 841 tests passed across 52 files. Both apps install the same draft archive with SHA-256
  `69ec56c0a6fb4b988a5dae789f1f9b041ff3a2b6f08d213f52cbdaf79c136a88`.
  The final repack trims one trailing blank line from the browser-tested payload.
- [x] Recheck against the reviewed meta revision `d46b2c1`. All 272 mapped files match, and the two installed
  consumer archives are byte-identical.
- [x] Repack from kernel `b96d741` and compare to the pinned file in both apps. The SHA-256 above matches.
  A fresh temporary project installed the archive and Vitest 4.1.12 on Node 26.13.1. The smoke test used the
  package root, loaded the core and ArchiMate 4.0 assets offline, and read the authored SHACL field sections.
  `npm ls n3 oxigraph --all` showed one copy of each. Source typecheck and all 841 tests passed again.

## RDF labels in the draft 0.1.3 package

- [x] Remove the dedicated terminology reader and vocabulary constants. Refresh the three matching semantic
  assets from the meta working tree.
- [x] Use a shared language selector for authored model, ontology, taxonomy and property-shape labels. The palette
  accepts a preferred language. The workspace supplies its locale and la-gram uses the existing English preference.
- [x] Typecheck and 841 tests passed. A non-ArchiMate metamodel test checks regional and base language selection
  for ontology types and relationships, and taxonomy axes and groups.
- [x] Both apps installed the same local archive (SHA-256
  `f55c045892169290977d990fcd196efdbdd2d2a55f4bc60e02d2957d75aecd98`). Review the working-tree diff
  before committing or publishing the changes.

## S01 presentation contract — 2026-11-25

- [x] Sync the four source assets from linked-archi-meta commit `0a9d774` (core 0.8.0, core shapes 0.5.0 and
  ArchiMate 4.0).
- [x] Read sections and field order independently. Preserve inherited presentation metadata and disclose
  conflicts. Resolve localised element terms from the loaded manifests and calculate optional completeness
  by property path. The untyped resource case returns no type-specific descriptors.
- [x] Typecheck and 52 files / 840 tests passed, including the timing project. Earlier timing overruns were
  reproduced on the prior commit under the same machine load. No timing criteria changed.
- [x] Pack 0.1.2. Both consumers verified its matching lockfile integrity and SHA-256
  `fa5e5d9a682061fc32e782892b7afeb9b2d36773cd38f3eea48a97f1c15d0a96`.

The default interoperability fixture documents the qualified Payments → Gift wrapping relation. Its three
informational findings stay pinned. The source package keeps neutral metadata and RDF operations. The
workspace determines how it displays them.

## Workspace integration verification — 2026-11-24

- [x] Owner step 3: removed the copy-transition section from conventions; README/design/plan describe the installed
  package and retained application tests. la-gram's migration task owns its API usage inventory. Remaining K01
  history and K02 publication work are not marked complete.


The owner requested checks before the migration commits, then documentation, then moving application-specific
`src/workspace/` code out of this package. This records executable evidence; it does not close K01 history import,
K02 API publication, or the PD-17 two-tool gate.

- [x] Re-read platform PD-16/PD-17 and workspace WD-15: any chosen metamodel; fixed screens; Studio authors extensions.
- [x] `npm run typecheck` passed on the `b9c940c` code checkpoint.
- [x] `npm test` passed: **51 files, 844 tests** (including seven editor/fixture checks).
- [x] Both consumers install the same `vendor/linked-archi-kernel-0.1.0.tgz`; their lockfiles pin its integrity.
- [x] Workspace browser handoff opens, edits, saves, imports into la-gram, renames on its canvas, imports back,
  and compares all RDF quads. The strict CSP workspace reports no errors.
- [x] Owner step 4: `src/workspace/` removed. Neutral `property-shapes` and `resource-edits` remain here;
  session/recovery/history and seven integration tests moved to the workspace. Fixtures renamed `interoperability`.
  Package 0.1.1 passes typecheck and **52 files / 839 tests**; the missing seven now run in the consumer.
  Source declarations include their ambient build types; asset factory accepts optional bundled URL options.
  Both consumers pass typecheck, units, builds, host/modeller browser suites and the bidirectional handoff;
  la-gram-git passes documentation/smoke checks, including an isolated installed package.
- [ ] E1/A remains open for the Studio-generated extension and remaining inventory, form and performance criteria.
  The local ArchiMate 3.2 handoff is covered by the browser evidence.

## K01 Repository, copy, build, tests

**2026-11-26.** K01 source history and clean CI are verified. The source package at `7f17a3a` still declares
`0.1.4`. Its package and the staged `0.1.5-w04.0` consumer preview were checked separately.

- **First run.** `npm test` passed on 2026-11-21: 49 test files, 47 unit and 2 timing, none failed. It ran before the
  sync below, so it no longer counts.
- **The sync.** la-gram's changes of 2026-11-21 had reached only some of the copied files. Six files and the new
  `src/storage-scope.ts` were copied from la-gram's `pre-release` branch.
- **Oxigraph** is pinned at 0.5.11, as la-gram's lock has it. The install had taken 0.5.13.

- [x] Repository and `.agents` (conventions, requirements, design, plan, tasks), `.kiro` links, README, `AGENTS.md`, `CLAUDE.md` (2026-11-20)
- [x] Licence: Apache-2.0 (PD-04), `LICENSE` copied from la-gram, `NOTICE` (2026-11-20)
- [x] Copied from la-gram's `basic-interaction` working tree: 413 files, byte for byte except one test; manifest in `.agents/tasks/import-from-la-gram/copy-manifest.json` (2026-11-20)
- [x] `turtle-writer.test.ts` adapted: checks the kernel's n3 pin, no longer la-gram-git's (2026-11-20)
- [x] Static checks: every relative import and every `new URL('../…')` path in `src/` resolves inside the repository; every file the bundled-asset registry names is in `assets/` (2026-11-20)
- [x] `package.json` (source package, exports, n3 pinned at 2.13.12), `tsconfig.json` (la-gram's options), `vitest.config.ts` (unit, then timing), `src/index.ts`, CI *(written)*
- [x] Where bundled metamodels ship: in the kernel (KD-3) (2026-11-20)
- [x] Synced with la-gram's `pre-release` (2026-11-23): `model-diff.ts`, `model-diff-text.ts`, `provenance.ts`, `version-history.ts`, `build-flags.d.ts`, `model-diff.test.ts`, and `src/storage-scope.ts`, which `version-history.ts` now imports. Every copied file now matches la-gram's, except the one adapted test
- [x] Oxigraph pinned at `0.5.11` in `package.json` and `package-lock.json`, as la-gram's lock has it (2026-11-23)
- [x] `npm install` (2026-11-20)
- [x] `npm ls oxigraph n3` shows 0.5.11 and 2.13.12, one copy each. The lockfile is committed in `b96d741`.
- [x] `npm run typecheck` passes on `b96d741`.
- [x] `npm test` passes on `b96d741` (52 files, 841 tests).
- [x] Verified all 98 inherited commits against the filtered la-gram history, with all 429 entries at its tip
  matching by path, mode and blob. The first kernel commit and the follow-up sync match the expected
  exceptions recorded in the [history audit](../../tasks/import-from-la-gram/README.md).
- [x] `npm pack` and the empty-project Vitest check pass on `b96d741`, with the exact consumer archive.
- [x] The checks on GitHub Actions (`.github/workflows/kernel.yml`): typecheck, the unit tests and `pack:check` pass on `main` at `894c295` (2026-11-25).
- [x] GitHub Actions on `7f17a3a27bc6a573116c91e23da7e0d904ec1dde` passed locked install, typecheck,
  852 unit tests across 51 files and `pack:check` (362 files) on Node 22.23.5 and npm 10.9.9.
  A clean macOS ARM64 rehearsal with the same versions passed the same four steps and produced the
  same package SHA-1 `179b1500c7fdf89916c1beee361d8901407c9e72`.
  [GitHub Actions check](https://github.com/linked-archi/kernel/actions/runs/45754850667/job/139690964871)
- [x] Repack `7f17a3a` from a fresh source tree and install it in an empty Vitest project. Repeat with the
  workspace's W04 preview in a separate project. Both consumers loaded core, the ArchiMate 4.0 metamodel
  and its authored field sections offline with one `n3@2.13.12` and `oxigraph@0.5.11` each. The archive
  matching CI has SHA-256 `6a8f8a892a5226918ee1701b729a70c9b53d230821f406d3b143ab7fb1b50068`.
  npm 10.9.9 installed the kernel alone and hit `edgesOut` while resolving the Vitest harness. The smoke
  test against those same package bytes passed with Node 22.23.5, npm 11.20.0 and Vitest 4.1.12.
- [x] Audit the asset difference between `7f17a3a` and the W04 preview. All 362 package paths match.
  Three files have changed bytes: `README.md`, `package.json`, and `assets/archimate3/archimate3.2-onto.ttl`.
  The RDF diff consists of a changed `dct:modified` date plus 71 removed and 60 added `arch:prefVisNotation`
  statements. The K02b candidate above uses the committed asset and passes the ArchiMate 3.2 browser case.

## Queued for K02

- [x] Support a caller-supplied browser asset base, validation worker, provenance agent and IndexedDB name.
  Qualify these seams with the local workspace and the embedded strict-CSP host (K02a).
- [x] Move la-gram's asset version, software agent and storage-scope values to explicit caller settings.
  Preserve its archive asset URLs, version IRIs and release/channel history names.
- [x] Audit the 14 retained la-gram files. Each depends on the application, canvas or CLI and continues
  to check the packed kernel. The underlying merge and diff fixtures run in the kernel.
- [x] Supply the shared canonical model test and explicit API export map to both apps in the K02b candidate
  (KReq 1.4, KD-5). The candidate's test covers current workspace and modeller I/O.
- [x] Qualify the stable local archive in both apps. Registry qualification is tracked in the release checks.
- [ ] Extend shared conformance to the Kotlin validator and qualify further Studio engine calls after K02b.

## Known limitations

- **Qualification:** current consumer evidence is recorded above; historical K01 entries are retained below.
- **No compiled build:** consumers need a TypeScript-aware bundler or runner (KD-2).

## Change log

- **2026-12-05. Version `0.1.8`, released by the workflow.** A view read in IRI order, an uploaded file found by the
  document its name is in, palettes from one copy of the metamodels. SHA-256 `1b5a54f1…`, integrity
  `sha512-0rNwdCEX…`, with provenance.

- **2026-12-05. Palettes from one copy of the metamodels (KReq 1.9, KD-34), for `0.1.8`.** The observable store
  keeps the named graphs read into an n3 store until one is written to, held weakly (`namedGraphStore()`), and the
  palette generator reads it, where each palette copied every metamodel graph again: 0.4 s of a palette's 0.56 s on
  ArchiSurance. *rdf-store.test.ts, palette-generator.test.ts* Typecheck and 1,018 tests pass. Released in `0.1.8`.

- **2026-12-05. An uploaded file found by the document its name is in (KReq 3.6, KD-27), for `0.1.8`.** A manifest
  names a part by an individual in it, and the loader asks for that individual's document: `<…/presentation-contexts#>`
  for `bspc:BackstagePresentationContexts`. `UploadedAssetSource` did not find a file that names its scheme alone by
  it under the published site, and the network was asked. Each file is now indexed by the documents its names are in
  too, after its names and before what it types. *uploaded-files.test.ts* Typecheck and 1,016 tests pass. Not
  released yet.

- **2026-12-05. A view read in IRI order (DD-45), for `0.1.8`.** `getNodes` and `getLinks` give a view's nodes and
  links in IRI order, the links then each after the links it ends on: a store gives them in the order it was given
  them, and la-gram draws lines in the order it reads them, so two stores drew crossing lines differently.
  *view-manager.test.ts* Typecheck and 1,013 tests pass. Not released yet.

- **2026-12-04. Assets as the site has them, for `0.1.7`.** The catalogue with the `examples/styles` datasets; the
  core ontology's note on `arch:crossLanguageMappings`; the ArchiMate 3.2 and 4.0 manifests with their generated
  cross-language mappings (meta's DD-48), which the metamodel loader does not follow. Typecheck and 1,012 tests
  pass.

- **2026-12-04. A named style's looks for each presentation, a concept's looks one style (KReq 4.16, KD-33), still
  `0.1.7`.** After la-gram's maintainer tried the first version: a named style has a look for each presentation
  context — `{style}/{hash}`, a style of its set based on it (`namedStyleChange` with a context,
  `removeNamedStyleLookChange`, `namedStyleLookIri`) — and a concept's looks for a context are drawn only through its
  saved look, which a look for a context now comes with (`deleteConceptLookChange` for the whole). Nodes and links
  bring `basedOnContextLooks` in place of `conceptLooks`; `drawnLook` and `baseLook` read a base for the context first.
  Detaching is per diagram element (`detachedLooks`, `holderLooks`): a base's looks for each context go to the
  element's style for that context, so nothing drawn changes in any presentation, for deletes and for a paste into
  another model, whose copy now holds them (`baseContextLookQuads`). `styleSetsEditChange` writes la-gram's
  Settings › Styles as one change. Assets synced from meta's branch (core-vis-shapes 0.7.0 as changed there).
  *appearance.test.ts, concept-styles.test.ts, style-sets.test.ts, view-manager.test.ts, clipboard.test.ts,
  shared-styles-shapes.test.ts*. Typecheck and 1,012 tests pass.

- **2026-12-04. Looks to share, and a concept's own (KReq 4.16, KD-33), version `0.1.7`.** core-vis 0.11's style
  sets and `arch-vis:basedOn`, and `arch-vis:conceptStyle`: a team's standard looks kept in the model, which a diagram
  element's style is based on and follows, and an element's own look, for every presentation context — kept for its
  diagram elements to take — and for each, drawn wherever it is shown. `basedOn` is one more value of a style;
  nodes and links bring `basedOnLooks` and `conceptLooks`, and `drawnLook` gives the look drawn over the notation.
  Deleting a named style, a set or a look detaches what is based on it; a paste keeps `basedOn` where the target may
  be based on it and writes the values in otherwise. *appearance.test.ts, concept-styles.test.ts,
  style-sets.test.ts, view-manager.test.ts, clipboard.test.ts, iri-layout.test.ts, turtle-writer.test.ts,
  shared-styles-shapes.test.ts*. Typecheck and 1,002 tests pass.

- **2026-12-01. A folder's entries as the converters name them (KReq 4.15, KD-26).** `folderEntryIri` names a
  folder's list entry as `PartIri.listItem` does, so la-gram's import of an exchange file's folders writes the
  converter's entries; `partKey`, the converters' key encoding, shared with `customPropertyIri`. *folder-entries.test.ts,
  short-hash.test.ts*. Typecheck and 945 tests pass. la-gram and metamodel-studio have it in `0.1.5`, repacked again.

- **2026-11-30. The DD-15 graphs as the converters fill them (KReq 7.2, KD-24).** `partitionModel` puts the folders,
  their list entries and each concept's place in a folder in the model graph, and what replaced what in the
  provenance graph; `partitionContext` and `storePartitionContext` for a part of the model. *model-io.test.ts*.

- **2026-11-30. Large RDF batches (KReq 1.6, KD-25).** Appending effective quads in order preserves
  notifications, recordings and provenance without a single call with an unbounded argument list.
  The 160,000-quad regression covers load, removal and undo. Typecheck and 941 tests pass.
  See [packed consumer qualification](../../tasks/large-rdf-batches/tasks.md).

- **2026-11-29** — Prepared `@linked.archi/kernel@0.1.5` for the owner's public npm organization and
  aligned the consumers on the same archive.

- **2026-11-29. A custom property made a property, and back (KReq 4.12, KD-15); identifying values (KReq 4.8, KD-16); a
  finding's value (KReq 6.3, KD-17).**
  - **`custom-properties.ts`:** conversion both ways, on a concept or across the model, as inverse-diffable changes;
    a value the property does not take stays a pair. `fitsDatatype`, `propertyOwners`. *custom-properties.test.ts*
  - **`property-catalog.ts`:** `resolveProperty`, a plain name a property in the model's namespace; no values
    proposed when each of five or more concepts has its own. *custom-properties.test.ts, property-usage.test.ts*
  - **`interfaces.ts`, `shacl-validator.ts`, `sparql-constraints.ts`, `validation-engine.ts`:** `ValidationResult.value`,
    the value a finding is about, so that la-gram places a finding about a custom property under it.
    *shacl-validator.test.ts*
  - **la-gram, the workspace and metamodel-studio** have it in `0.1.5`, repacked again.

- **2026-11-28. Counted over the concept's kind (KReq 4.8, KD-14).**
  - **`property-catalog.ts`:** a concept's peers are the concepts of its kind — its types and the placeable types
    above them, subtypes included — not of its asserted types alone; `PropertyUsage.over` names the type counted over
    when broader. *property-usage.test.ts*
  - **la-gram, the workspace and metamodel-studio** have it in `0.1.5`, repacked again.

- **2026-11-28. Values from the model for a property from outside (KReq 4.8, KD-13).**
  - **`property-catalog.ts`:** an `outside` suggestion no concept of the type has carries the model's values, with
    `valuesInModel`; a shared `valueKey`. *property-usage.test.ts*
  - **la-gram, the workspace and metamodel-studio** have it in `0.1.5`, repacked again.

- **2026-11-28. Properties from outside marked, and provenance records left out (KReq 4.8, KD-13).**
  - **`property-catalog.ts`:** `PropertySuggestion.outside` for a property the model uses from a vocabulary that is
    not loaded, so la-gram suggests it for every type. Subjects with a `prov:` type are skipped: the tool's
    `schema:softwareVersion` was offered as a property. *property-usage.test.ts, custom-properties.test.ts*
  - **la-gram, the workspace and metamodel-studio** have it in `0.1.5`, repacked again.

- **2026-11-28. A link by a property from outside offered as the model uses it (KReq 4.8, KD-13).**
  - **`property-catalog.ts`:** a property no loaded vocabulary declares, whose value is an IRI, is offered under
    *used in this model*, and `takesLinks` is true for it when its values are links. It was offered only with a text
    value, so `schema:about` with an address had to be typed again on each concept.
    *property-usage.test.ts, custom-properties.test.ts*
  - **la-gram, the workspace and metamodel-studio** have it in `0.1.5`, repacked again.

- **2026-11-28. Suggestions sorted by prefixed name (KReq 4.8, KD-10).**
  - **`property-catalog.ts`:** `compareProperties` sorts by CURIE as text, then by name; `suggest` uses it in each
    group, and `PropertyCatalog.curie` gives a property's CURIE. It sorted by prefix and then by name, so CURIEs
    were out of order where a label differs from its local name.
  - **Why:** la-gram's picker shows each entry's CURIE, and its list of a concept's properties takes the same order.
    *property-usage.test.ts*
  - **la-gram, the workspace and metamodel-studio** have it in `0.1.5`, repacked again.

- **2026-11-28. Renaming a custom property, on a concept or across the model (KReq 4.11, KD-12).**
  - **`custom-properties.ts`:** `customPropertyRename` gives the quads a rename removes and adds, and
    `renameCustomProperty` applies them. A concept's pairs by the name are renamed and keep their IRIs. A pair
    another concept links to is copied for the concept being renamed. A value the concept already has by the new
    name is not had twice. `customPropertyRenameInModel` and `renameCustomPropertyInModel` do the same on
    everything `customPropertyOwners` finds with the name, a shared pair renamed once.
  - **Why:** a custom property's name was set only when it was added; la-gram renames one in its Properties tab.
    *custom-properties.test.ts*
  - **la-gram, the workspace and metamodel-studio** have it in `0.1.5`, repacked again.

- **2026-11-28. Custom properties, as the converters keep them (KReq 4.10, KD-12).**
  - **`custom-properties.ts`**, new and exported: a concept's `schema:PropertyValue` pairs read, added — named
    `{concept}/property/{digest}` as the converters' `PartIri` names them — edited, keeping the IRI, and removed
    with a `collect…` twin. **`cascade.ts`:** a concept's unshared pairs go with it.
  - `customPropertyQuads` takes a source's property ID and leaves out a name or a value it lacks, so la-gram's
    ArchiMate exchange import writes the converter's pairs.
  - **`property-catalog.ts`:** the model's custom properties are offered by name, counted and with values; a name
    typed that is no CURIE with a known prefix and no IRI is a custom property, no longer a property in the model's
    namespace.
  - **Why:** the converters keep a property no vocabulary declares as a pair; la-gram minted `m:owner` for the same
    property, so one model held it two ways, and showed a converted pair as a link named by a digest.
    *custom-properties.test.ts*
  - **la-gram, the workspace and metamodel-studio** have it in `0.1.5`, repacked again.

- **2026-11-28. Values proposed, a property's range datatype, and the order by namespace (KReq 4.8–4.9, KD-9 to
  KD-11).**
  - **`property-catalog.ts`:** a suggestion with `usage` lists `values`, what the type's concepts have, as written and
    with how many, at most 50. `datatypeOf` gives a property's XSD `rdfs:range`. A group is sorted by namespace,
    as the CURIE shows it, then by name.
  - **Why:** la-gram proposes what others of the type have as a value, and adds it as they have it. core's
    `isAbstract` has a boolean range and no shape, and was saved as text. The picker is read by eye; by count, its
    entries moved about from one concept to the next. *property-usage.test.ts*
  - **la-gram, the workspace and metamodel-studio** have it in `0.1.5`, repacked again.

- **2026-11-28. A property suggestion says how its type uses it (KReq 4.8, KD-9).**
  - **`property-catalog.ts`:** each `PropertySuggestion` has `usage`, how many of the model's concepts of the
    concept's type have the property, of how many, the concept included. `required` marks a property that a SHACL
    shape for the type asks for a value of. Within a group, required comes first, then the most used, then by name.
  - **Why:** the picker's *Used in this model* listed every property used on any concept, by name. la-gram's
    Properties tab is to offer what the type's other concepts have, as rows ready to fill, and the count belongs
    with the catalog both tools use. *property-usage.test.ts*
  - **la-gram, the workspace and metamodel-studio** have it in `0.1.5`, repacked. The version is unpublished, so
    it stays the same.

- **2026-11-27. Kernel 0.1.5 local release.** Freeze the verified package exports and conformance entry
  point. Both editors pass on a reproducible archive with the candidate's code, assets and fixtures.

- **2026-11-26. A node's drawing order (core-vis 0.10; linked-archi-meta's DD-45).**
  - **Assets:** `core-vis-onto.ttl` and `core-vis-shapes.ttl`, refreshed from meta: `arch-vis:zOrder`, an integer on a
    node, its drawing order among the nodes in the same place; absent, 0; the same, by IRI.
  - **`view-manager.ts`:** `NodeInfo.zOrder`; `setNodeZOrder`. **`placement-copy.ts`:** a copy keeps it.
    **`single-valued.ts`:** one value in a merge, as a node's bounds.
  - **`drawing-order.ts`**, new: the order, and the zOrders that bring nodes to the front or the back, or one step
    forward or backward. A diagram's drawing order was nowhere in its data, so overlapping nodes could swap places
    after a save and a load. *drawing-order.test, view-manager.test, single-valued.test*
  - **la-gram and the workspace** have it with the next kernel archive; la-gram draws in that order and offers the
    four after its 0.4.0.
- **2026-11-25. On GitHub, with la-gram's test timeout.**
  - **Repository:** <https://github.com/linked-archi/kernel>, public, its history starting with la-gram's history
    of its files (la-gram's `.agents/tasks/github-move/`). `.github/workflows/kernel.yml` checks types, the unit
    tests and the package on each pull request and push to `main`; `.gitlab-ci.yml`, never run, is gone.
  - **Test timeout:** `vitest.config.ts` has la-gram's `testTimeout` of 20 s again, lost when its configuration was
    adapted. The first run on GitHub failed one property test at Vitest's 5 s
    (`model-merge.property.test.ts`: 6.9 s on the runner, 0.7 s in a local full run). No test changed.
- **2026-11-25. ArchiMate 3.2's pictures are ones meta.linked.archi serves.**
  - **Asset:** `archimate3.2-onto.ttl`, refreshed from meta. Its classes named pictures under
    `https://meta.linked.archi/archimate/v3/img/`, which meta.linked.archi answers 404 for. An element type's is now
    the one its notation gives, under `archimate3/icons/`, so the two agree; the relationship types name none, as
    ArchiMate 4's do. The palette's 3.2 relationships, whose notation gives no picture, fell back to those IRIs; they
    now have no `iconUrl`. No code changed; the tests pass.
  - **la-gram** has it with the next vendored kernel tarball.
- **2026-11-23. Synced with la-gram; Oxigraph pinned.**
  - **What had drifted.** la-gram's work of 2026-11-21 (the edit record in the model diff, the Git account in
    provenance, the alpha/release storage channel) had reached eight of the copied files but not six others.
  - **Copied** from la-gram's `pre-release` branch: those six, and `src/storage-scope.ts`, which `version-history.ts`
    now imports. The copy manifest records it under `syncs`.
  - **Oxigraph** is pinned at 0.5.11, matching la-gram. The checks have to run again.
  - **Queued for K02:** the checkpoint storage name.
- **2026-11-23. ArchiMate's relationship hints name ArchiMate's classes (linked-archi-meta's DD-40).**
  - **Assets:** `archimate4-onto.ttl` and `archimate3.2-onto.ttl`, refreshed from meta: the hints of 4.0's
    Composition, Aggregation, Association and Specialization, and of every one of 3.2's relationships, name
    ArchiMate's own classes, where they named `arch:Element`. The relationship tables still decide what is offered.
  - **Comments** in `class-hierarchy.ts` and `relationship-manager.ts` no longer give ArchiMate as the example of a
    type a table governs whatever its hints name. Both files are la-gram's, file for file. No test changed.
- **2026-11-22. A language's relationship types for its own elements (la-gram Req 4.2, 4.21; linked-archi-meta's
  DD-40).**
  - **`relationship-manager.ts`:** `getValidRelationships` never offers a relationship class marked
    `arch:isAbstractClass true` (EDGY's Enterprise Relationship), the mark read from every graph. A type no shape
    covers whose hints name only core classes, or none, is offered only between elements of its own metamodel,
    which the new **`own-metamodel.ts`** works out: the documents a loaded manifest names as its concepts beside the
    one that declares the type, and what they import; else that document and its imports; else the type's
    namespace. So between elements of two languages the core's types are offered, where C4's Uses and EDGY's
    Enterprise Relationship were, while an extension's type that names `arch:ModelConcept` at one end still relates
    any concept there. Its reasons say so. **Comments** in `class-hierarchy.ts`, `interfaces.ts`, `catalogue.ts`
    and `bundled-assets.ts` no longer call Basic's Connection a relationship between any elements, and
    `relationship-table.ts` says that C4's and Backstage's relationship shapes, which meta now writes in the form
    ArchiMate's take, are read as relationship tables too.
  - **The assets:** `assets/basic/basic-onto.ttl` (Connection names Basic's three element types),
    `basic-tax.ttl` (an order of proposal: Aggregation, Connection, Association) and `basic-metamodel.ttl`, which
    names it; `assets/core/core-onto.ttl` and `core-notation.ttl`, whose notes cite DD-40, into which meta folded
    DD-43. All byte for byte linked-archi-meta's.
  - **Tests:** `cross-language-relationships.test.ts` (new: an abstract type, a type with core-only hints or none,
    the core's types between two languages and for a line drawn between them before, an extension's type, a
    metamodel's documents through its manifest and without one); `relationship-manager.test.ts` (a type with no
    hints relates its own namespace's elements).
  - Made in la-gram as well, file for file: the files above are identical in both. Checked: `npm run typecheck`,
    `npm test` (50 files, 835 tests); `node scripts/sync-assets.mjs --meta ../../../linked-archi-meta --check`
    (272 unchanged).
- **2026-11-22. Questions about dependencies, across languages (la-gram Req 16.4; linked-archi-meta's DD-44).**
  - **The assets:** `assets/core/core-questions.ttl`, with `archq:what-depends-on-it` and
    `archq:what-it-depends-on`, which follow every predicate declared a subproperty of `arch:dependsOn`, and of
    `arch:dependencyOf` read the other way, two steps out; `assets/archimate4/archimate4-onto.ttl` and
    `assets/archimate3/archimate3.2-onto.ttl`, whose `serves` is a subproperty of `arch:dependencyOf`; and
    `assets/arch-decision/arch-decision-onto.ttl` (0.0.10), whose `dependsOn` is one of `arch:dependsOn`. All
    byte for byte linked-archi-meta's. No code changed: nothing in the kernel reads `rdfs:subPropertyOf`.
  - **Tests:** `questions-bench.test.ts` counts the two (40 questions with ArchiMate 4.0, 39 with 3.2), and each
    answers 350 000 triples within its limit.
  - Made in la-gram as well, file for file, where `questions.test.ts` also asks both questions of meta's example
    model. Checked: `npm run typecheck`, `npm test` (49 files, 827 tests);
    `node scripts/sync-assets.mjs --meta ../../../linked-archi-meta --check` (272 unchanged).

- **2026-11-22. Depends On, the core's dependency type (la-gram Req 4.21; linked-archi-meta's DD-40, core 0.7.0).**
  - **The assets:** `assets/core/core-onto.ttl` (0.7.0) and `assets/core/core-notation.ttl`, byte for byte
    linked-archi-meta's: `arch:DependsOn`, `arch:dependsOn`, its inverse `arch:dependencyOf` and
    `arch:qualifiedDependsOn`, from a concept to one it needs; the notation draws it dashed, with an open arrowhead
    at the concept depended on, and nesting does not draw it.
  - **`relationship-manager.ts`:** `CORE_ORDER` offers it second, after Association and before Has Part and
    Refines, where no loaded language relates the two. **Comments** in `bundled-assets.ts`, `notation-resolver.ts`
    and `interfaces.ts` name it.
  - **Tests:** `palette-generator.test.ts` (one of the core's types, its dashed line, no nesting),
    `model-session.test.ts` (a bare `arch:dependencyOf` adopted as a Depends On from the dependent, its
    `arch:dependsOn` stated).
  - Made in la-gram as well, file for file: the files above are identical in both. Checked: `npm run typecheck`,
    `npm test` (49 files, 827 tests); `node scripts/sync-assets.mjs --meta ../../../linked-archi-meta --check`
    (272 unchanged).

- **2026-11-22. The core notation describes the core's three relationship types (la-gram Req 2.25, 3.23, 4.21;
  VC-DD-5; linked-archi-meta's DD-42).**
  - **The asset:** `assets/core/core-notation.ttl`, still 0.1.0, byte for byte linked-archi-meta's. Beside Refines'
    descriptor, one for `arch:Association` (a solid line, nothing at either end, not drawn by nesting) and one for
    `arch:HasPart` (a solid line, an open arrowhead at the part, `arch-vis:nestedEnd arch-vis:TargetEnd`: the part
    inside the whole). The lines are those a relationship type with no notation was drawn with already.
  - **Comments** in `bundled-assets.ts`, `notation-resolver.ts` and `palette-generator.ts` name the three; no code
    changed.
  - **Tests:** `palette-generator.test.ts` — each of the three from the core set, Has Part's and Refines' nested
    ends, Association's none; Has Part's nesting where the language has no notation.
  - Made in la-gram as well, file for file: the files above are identical in both. Checked: `npm run typecheck`,
    `npm test` (49 files, 826 tests); `node scripts/sync-assets.mjs --meta ../../../linked-archi-meta --check`
    (272 unchanged).

- **2026-11-21. A view as a model concept, and the core's own notation (la-gram Req 3.23, DD-42; VC-DD-1, VC-DD-5,
  VC-DD-6, VC-DD-7).** A reference to a view is the view's placement, as an element's box is the element's.
  - **`view-manager.ts`:** a reference node's concept is the view it opens. A link may end on one, its end the view
    (`conceptOf`); a view's IRI keys its references in a view, as an element's IRI keys its boxes (`nodeIrisFor`,
    so `getNode`, `removeElementFromView` and `addRelationshipToView` take it); `placedIn` and `viewsContaining`
    count them. `collectViewQuads` takes the relationships the view is an end of, as an element's go with it, and
    a concept's `arch:refinedInto` it. `setReferenceViewQuads` takes the lines of the old view's relationships at
    the node, and keeps lines standing for no relationship. New: `viewsRefining(concept)`, the views with
    `V arch:refines concept` or `concept arch:refinedInto V`, by name. **`interfaces.ts`:** `viewsRefining`,
    optional. **`vocabulary.ts`:** `refines`, `refinedInto`.
  - **The core notation:** `assets/core/core-notation.ttl` (`https://meta.linked.archi/core-notation#`, 0.1.0),
    byte for byte linked-archi-meta's, bundled with the core (`coreNotation`, `bundled-assets.ts`). Its one set
    draws `arch:Refines` and lets nesting draw it, the refining view inside. **`notation-resolver.ts`:**
    `coreNotationSetIris`, its sets; **`palette-generator.ts`** consults them after every loaded metamodel's
    default set; **`notation.ts`:** never the set a palette is styled by (`CORE_NOTATION_NS`).
  - **Tests:** `view-manager.test.ts` (a view's placement, its relationships deleted with it and back, the old
    view's lines on re-pointing, `viewsRefining`), `palette-generator.test.ts` (Refines and its nesting, never the
    active set), `bundled-assets.test.ts`, `clipboard.test.ts` (a relationship with a view, copied and pasted).
  - Made in la-gram as well, file for file: the files above are identical in both. Checked: `npm run typecheck`,
    `npm test` (49 files, 826 tests); `node scripts/sync-assets.mjs --meta ../../../linked-archi-meta --check`
    (272 unchanged). Until linked-archi-meta publishes the core notation, an online sync cannot fetch it.

- **2026-11-21. Finding and re-pointing references to other views (la-gram Req 3.23, VR-DD-2, VR-DD-4).**
  - **`interfaces.ts`:** `ViewReferenceInfo`, a reference and the view it is drawn in; `ViewManager.referencesTo`,
    `setReferenceView` and `setReferenceViewQuads`, optional as the other figure methods are.
  - **`view-manager.ts`:** `referencesTo(view)` lists the references that open a view, in every view, each with its
    holder. `setReferenceView(holder, node, view)` points one at another of the model's views and moves the
    presence by the rule `addFigure` and `collectNodeQuads` follow: the view it opened leaves the holder with its
    last reference there, and the new one is presented there unless it is the holder. Its text of its own stays.
    `setReferenceViewQuads` reads what it removes and adds before anything changes, so the change is one recorded
    step to undo. Nothing changes for a node that is no reference of the holder, or a view the model lacks.
  - Made in la-gram as well, file for file (its VR-DD-6): `interfaces.ts`, `view-manager.ts` and
    `view-manager.test.ts` are identical in both. Checked: `npm run typecheck`, `npm test` (49 files, 811 tests).
  - **Then:** `addFigure` writes a figure's text when it is given at all, an empty one too: a reference whose text
    was emptied keeps it, and draws nothing, where one with none of its own shows its view's name. Copied with its
    view, it stays so. Checked again: 49 files, 812 tests.

- **2026-11-21. References to other views (core-vis 0.9; la-gram Req 3.23, DD-42).**
  - **Vocabulary:** `ViewReferenceNode` and `referencesView`. **Figures:** `FigureKind` gains `reference`, its view
    `FigureInfo.view`.
  - **`view-manager.ts`:** a reference is read and written as a figure; its view's `arch:inView` is written with
    its first reference in a view and taken with its last; deleting a view deletes the references to it, in the
    same undo twin (`collectViewQuads`). **`placement-copy.ts`:** one pasted into a model without its view is a
    note. **`iri-conformance.ts`, `model-diff.ts`:** the class is a node type and a shape type.
  - Made in la-gram as well, file for file, as the copy rule asks: the five files and `view-manager.test.ts`
    are identical in both; `model-diff.ts` differs as before, by la-gram's later provenance work.

- **2026-11-20. Repository started (K01).**
  - **Copied** from la-gram (branch `basic-interaction`), at the same paths: `rdf-engine`, `metamodel-manager`,
    `model-manager` and `import-export/model-io.ts`, with 49 test files; the merge and diff fixtures; the asset sync
    and its test; the benchmark model generator; `assets/`. 14 tests stayed in la-gram because they need its
    application.
  - **Adapted:** `turtle-writer.test.ts` checks the kernel's n3 pin only.
  - **Written:** the package, CI and specifications.
  - **Decisions:** KD-1 to KD-5.
