# Design: linked-archi-kernel

## Overview

The kernel is la-gram's model logic, copied out of la-gram with nothing changed but one test, and packaged for two
users: la-gram itself, once its migration task (L01) has moved it onto the package, and the Linked.Archi workspace,
from its ticket W02. How each module works is described in la-gram's design
(`la-gram/.agents/specs/la-gram/design.md`), which stays the reference until K02 moves the parts that are the
kernel's here.

```mermaid
flowchart LR
    subgraph Kernel["@linked.archi/kernel"]
        RE["rdf-engine: store, IRIs, Turtle, SHACL, worker"]
        MM["metamodel-manager: loader, palette, notation, viewpoints, bundled assets"]
        MO["model-manager: session, managers, diff, merge, questions"]
        IO["import-export/model-io: files"]
        AS[("assets/: bundled metamodels")]
    end
    LG["la-gram (after L01)"] --> Kernel
    WS["linked-archi-workspace (W02)"] --> Kernel
    PL["linked-archi-platform: conformance suite (K02)"] -.-> Kernel
```

## What came across, and what stayed

| Came across | Files |
|---|---|
| `src/rdf-engine/`, `src/metamodel-manager/`, `src/model-manager/`, with their tests | all, except 14 tests |
| `src/import-export/model-io.ts` and its test | `model-merge.ts` reads model files through it, and the kernel's API serializes models |
| `src/__tests__/fixtures/merge/`, `diff/`; `src/__tests__/sync-assets.test.ts` | fixtures of the merge, diff and missing-reference tests; the asset sync's test |
| `scripts/sync-assets.mjs`, `scripts/bench-model.mjs` | the asset refresh; the generated models of the timing tests |
| `assets/` | the bundled metamodels, 271 files |

The 14 tests that stayed in la-gram import la-gram's application (`src/app.ts`), its canvas or its command-line
tool. They test the modules through the application:

  - `src/metamodel-manager/__tests__/basic-metamodel.test.ts`
  - `src/metamodel-manager/__tests__/catalogue.test.ts`
  - `src/metamodel-manager/__tests__/palette-snapshot.test.ts`
  - `src/model-manager/__tests__/folders.test.ts`
  - `src/model-manager/__tests__/iri-conformance.test.ts`
  - `src/model-manager/__tests__/model-contents-index.test.ts`
  - `src/model-manager/__tests__/property-catalog.test.ts`
  - `src/model-manager/__tests__/provenance.test.ts`
  - `src/model-manager/__tests__/questions.test.ts`
  - `src/model-manager/__tests__/rdf-scope.test.ts`
  - `src/model-manager/__tests__/relationship-lookup-memo.test.ts`
  - `src/model-manager/__tests__/relationship-ranking.test.ts`
  - `src/model-manager/__tests__/relationship-validity.test.ts`
  - `src/rdf-engine/__tests__/validation-engine.test.ts`

They keep running in la-gram against its copy, and against the package after L01. K02 decides whether any is
rewritten on the kernel's API.

## Key design decisions

- **KD-1 The same paths as la-gram.** The modules keep `src/rdf-engine/…`, `src/metamodel-manager/…`,
  `src/model-manager/…` and `src/import-export/model-io.ts`.
  - After L01, a fix is delivered through a qualified package update, not a source copy.
  - Git history imported with `git filter-repo --path …` lands on the same files.
  - la-gram's migration changes import paths only.
  - Renaming the layout, if ever, waits until L01 has ended.
- **KD-2 A source package.** The package publishes its TypeScript, and the consumer's bundler or test runner
  compiles it.
  - **Why.** The modules already rely on being bundled:
    - the validation worker is created as `new Worker(new URL('./validation.worker.ts', import.meta.url))`, which
      webpack and Vite turn into a worker chunk, while `tsc` would leave a `.ts` path that no longer exists;
    - `bundled-assets.ts` finds `assets/` from `import.meta.url`;
    - Oxigraph's WebAssembly is resolved by the bundler.

    Publishing the source keeps all three working as they do in la-gram, and keeps the code byte-identical.
  - **The cost.** A consumer needs a TypeScript-aware bundler or runner (Vite, webpack with ts-loader, Vitest). All
    current consumers have one. la-gram-git, its command-line tool, is bundled by la-gram's webpack.
  - **A compiled build** is reconsidered in K02, if a consumer needs one.
- **KD-3 The bundled metamodels ship in the kernel.** `assets/` and `bundled-assets.ts`, the registry that names its
  files, are one unit: a change to one is a change to the other. So the kernel owns both, and owns their refresh
  (`npm run sync-assets`).
  - **In Node**, the existing discovery walks up from `src/metamodel-manager/` to the package root and finds
    `assets/`, in this repository and in an installed package alike.
  - **In a browser**, the application copies `assets/` into its build, as la-gram's webpack does from the installed package. `BundledAssetSource` and `assetUrl` accept a per-consumer
    base URL; legacy callers retain document-relative resolution (workspace WD-7).
  - **Answers K01's question** of where bundled metamodels ship.
- **KD-4 Tests that need la-gram's application stay in la-gram.** The 14 above. Copying them would bring the
  application with them.
- **KD-5 Consumer entry points.**
  - **Entry points:** `.` exports each module as a namespace (`rdfEngine`, `metamodelManager`, `modelManager`,
    `modelIo`), so names the modules share do not clash. `./rdf-engine`, `./metamodel-manager` and
    `./model-manager` export their own `index.ts`. The K02b candidate names the module paths exercised by
    the workspace, la-gram and Studio in `package.json#exports`, including previous barrel aliases and the
    asset paths. `./conformance` provides the shared fixture check for each consumer's model I/O.
  - Keep paths used by the shipped consumers. Adding a supported direct import also adds a package entry.
    Asset copying and package identity continue to use the `./assets/*` and `./package.json` entries.

## Open questions

| Question | Decided in |
|---|---|
| A compiled build beside the source (KD-2) | K02, if a consumer needs one |
| How the validation worker is created, so each bundler can build it: Vite needs `{ type: 'module' }` for a worker with ES imports | K02, with W02's first run |
| The browser asset base as a setting (KD-3) | K02 |
| Explicit consumer configuration for software identity, asset version and history database | K02b. la-gram supplies the same asset digest, version IRI and channel-scoped IndexedDB name at its call sites |

## KD-6 Neutral operations, consumer-owned sessions (2026-11-24)

There is no `src/workspace/` API. The workspace owns its session facade, draft checkpoint format, software agent,
undo history and save policy. `metamodel-manager/property-shapes.ts` reads SHACL metadata without a screen model;
`model-manager/resource-edits.ts` edits RDF properties/types and serializes change sets. Shared conformance RDF
lives in `fixtures/interoperability/`; application grid projections do not ship in this package. Optional bundled
asset options are passed through the existing source factory. Source declarations reference their own build-flag
ambient types so consumers need no global shim.

## KD-7 Shape descriptors and ownership are separate contracts (2026-11-26, KReq 3.4, 4.6)

`propertyShapesForNodeShapes` reads the SHACL terms a property references and returns fields, required classes
and diagnostics. The existing `nodeShape` string remains available to consumers. The `nodeShapes` term list
keeps named and anonymous references distinct. The validator remains responsible for evaluating the shape.

`model-manager/nested-resources.ts` mints a part IRI under the parent, records `dcterms:isPartOf` and inherits
`arch:inModel`. The IRI, explicit ownership and same-model membership are checked together. Extra incoming or
quoted RDF references make the part read-only. Its own verified children's ownership backlinks still allow edits
to the part. Unlink preserves shared data, branches and statements outside the field and class descriptors.
Exclusive leaves can be removed through the same quad collection used for undo.

## KD-8 Finish pending model writes in one native insertion (2026-11-27, KReq 1.5, 5.1)

The observable store keeps checked default-graph statements in its JavaScript graph during large writes.
When a caller requests synchronous completion, the store uses the native N-Triples loader for a large pending
batch, intersected with the statements still present in the model. The JavaScript graph keeps its original
order for the shared language and type fallback. Materializing the same statements in Oxigraph emits no edit
event. Batches that contain identity-sensitive terms such as blank nodes take the existing quad path.
A native load error replays the batch through that path, including after a partial insert.

## KD-9 A property suggestion says how its type uses it (2026-11-28, KReq 4.8)

`PropertyCatalog.suggest` gives each suggestion `usage`, `{ count, of }`. `of` is the number of concepts in the
default graph that have one of the concept's asserted types, the concept itself included. `count` is how many of
them have the property, counted once per concept however many values each has. The model resource's own
properties are not counted, as they are not offered. `usage` is absent when no concept of the type has the
property. With it come `values`: the values those concepts have, each as it is written — text with its language or
datatype, or an IRI with `isIri` — and with how many of them have it, the most used first, then by value, at most
`MAX_PROPOSED_VALUES` (50). `required: true` marks a property a shape for the type asks for a value of:
`sh:minCount` 1 or more, in a shape the catalog already reads (`sh:targetClass` over the type closure). The order
within a group is KD-10's.

- **Why in the kernel.** Counting what a type's concepts have is a model query. la-gram's add-property picker and
  its Properties tab's *Suggested for ‹type›* fold read the same answer, and so can the workspace. Counting in a
  consumer would give each tool its own answer (Principle 1).
- **Asserted types, not the closure.** A team's conventions follow the type. An Application Component's owner
  says nothing about a Business Actor's, though both are `arch:Element`.
- **Only what is offered is counted.** Lines drawn on the canvas, geometry and notation stay out of the catalog,
  so their predicates get no count.
- **Required is a hint, not validation.** The SHACL validator decides conformance. `required` only orders and
  marks what to fill in.
- **The cost.** One more set lookup per model quad, in the pass the *Used in this model* group already makes, and
  one map entry per distinct value of a concept of the type.
- **Values as written.** A value proposed is added as it was found, so `"Legacy"@en` stays in English and
  `"2"^^xsd:integer` an integer. Fifty is enough for the names a team reuses (owners, platforms, states). A
  property whose values all differ, such as a cost or an identifier, proposes values that do not help, and the
  limit keeps them few.

## KD-10 Suggestions are sorted by prefixed name, then by name (2026-11-28, KReq 4.8)

Within a group, `suggest` sorts with `compareProperties`: by the suggestion's CURIE as text (`ad:hasDecisionGoal`
before `ad:justification`), those whose IRI no prefix covers after them, by that IRI; then by label; then by IRI.
`PropertyCatalog.curie` gives the CURIE a property is shown with, so a consumer sorts its list of a concept's
properties the same way. Decision confirmed on 2026-11-28; it replaces KD-9's first order (required, then most
used), and then an order by prefix and label.

- **Why.** The add-property picker is read by eye, and each entry shows its prefixed name. Sorted by it, a
  vocabulary's properties stay together, alphabetical by what one reads. Sorted by prefix and then by label, the
  prefixed names were out of order wherever a label differs from its local name (*has decision goal* is
  `ad:hasDecisionGoal`; a model's properties are often named apart from their IRIs). Counts change as the model
  is edited, so the order by them moved entries about from one concept to the next.
- **What the type uses most is still first where it is suggested.** la-gram's *Suggested for ‹type›* fold sorts
  its own rows by required, then the type's, then the count (la-gram's DD-50). The picker shows the count beside
  an entry.

## KD-11 A value takes its range's datatype where no shape says (2026-11-28, KReq 4.9)

`PropertyCatalog.datatypeOf(iri)` is the first `rdfs:range` of the property that is in the XSD namespace. A
consumer uses it for a value it adds or edits when no SHACL shape gives `sh:datatype` for the property.

- **Why.** Core's `arch:isAbstract` has `rdfs:range xsd:boolean` and no shape. Without its range it was added as
  text: `"true"`, which its vocabulary's range contradicts.
- **Shapes first.** SHACL is the contract (la-gram's principle 3): a shape's `sh:datatype` decides where there is
  one, and the range is the fallback.
- **Only XSD.** `rdfs:Literal` says text of any kind, and a class says a link (`takesLinks`). `rdf:langString`
  takes a language, which the consumer adds as it does for text.

## KD-12 Custom properties are the converters' `schema:PropertyValue` pairs (2026-11-28, KReq 4.10–4.11)

`custom-properties.ts` reads and writes a property no vocabulary declares as the converters write one: the concept
`schema:additionalProperty` a pair, the pair `a schema:PropertyValue` with `schema:name` and `schema:value`, both
plain literals. `customPropertyIri` is the converters' `PartIri.propertyValue`: `partIri(owner, 'property',
keyDigest(encode(owner, 'property', propertyID, name, value, description)))`, each part written as its length, `:`,
itself and `;`, an absent one as `-;`. `customPropertyQuads` gives the quads to add — with a source's property ID,
and without a name or a value the source lacks, so la-gram's ArchiMate exchange import writes the converter's pairs:
none when the concept has that pair; a UUID-named pair (`{owner}/property/{uuid}`) when the converters' IRI
already names another pair, an edited one. `setCustomPropertyValue` replaces a pair's value and keeps its IRI;
`customPropertyRename` renames a concept's custom property (below). `collectCustomProperty` is the removal's twin:
the link, and the pair's own quads unless something else links to it. `cascade.ts` takes a concept's unshared pairs
with it. In `PropertyCatalog`, a typed name that is no CURIE with a known prefix and no absolute IRI
resolves to a custom property (`customName`), and the model's pairs are suggestions by name: `iri` is
`schema:additionalProperty`, `customName` the name, with `usage` and `values` over the type's concepts as KD-9
counts any property. The package exports the module, so its export map has 80 entries.

Decision confirmed on 2026-11-28. A name typed becomes a custom property, no longer a property in the model's
namespace (`owner` → `m:owner`); a value is plain text.

- **Why the converters' form.** A model converted from Archi or Structurizr keeps its free-text properties as
  pairs. Were la-gram to mint `m:owner` for the same property, one model would hold "Owner" two ways. The
  converters' IRI means a pair added in a tool and the same pair converted later are one resource.
- **Why not a predicate.** A name as typed — "Cost center (EUR)" — is kept as it is, not made into an IRI's local
  name, and no undeclared predicate enters the model's namespace. The cost, as the converters say, is that a pair
  is not queried as a predicate. A property in the model's namespace stays available, typed with its prefix
  (`m:owner`), and those already in a model are offered as before.
- **Plain text.** The converters write the value as a plain literal. An address typed stays text: a link to
  another resource is a property of its own.
- **An edit keeps the IRI.** A part is never renamed (la-gram's conventions), so after an edit the IRI no longer
  says what the pair says. Only a new pair the digest would give the same IRI needs another name.
- **A rename by name, for one concept or across the model (KReq 4.11).** `customPropertyRename` and
  `customPropertyRenameInModel` return the quads they remove and add, so a rename is one inverse-diffable change;
  `renameCustomProperty` and `renameCustomPropertyInModel` apply them. Both take every pair of a concept by the old
  name, because a property's values are listed together under it: the first on one concept, the second on each
  that `customPropertyOwners` finds — whatever in the default graph has a pair of that name through
  `schema:additionalProperty`, the model resource included. A pair's `schema:name` is replaced and its IRI kept, as an
  edited value keeps it, once however many of the renamed concepts share it. A pair something outside them links to
  as well is not renamed under that: each renamed concept drops its link and gets a copy, with every statement but
  the name, named as `customPropertyQuads` names a pair. A pair that would repeat one a concept has by the new name,
  value for value, is dropped by that concept, and removed when nothing else keeps it, as adding the same pair twice
  adds nothing. One rule for both, over a set of concepts (`renameChange`), so one concept is the set of one.

  Decision confirmed on 2026-11-28: the rename across the model is a choice la-gram offers beside the name; renaming
  on one concept stays the default.

## KD-13 A property from outside is offered as the model uses it, and marked so (2026-11-28, KReq 4.8)

`suggest` offers a property under `model` when a concept's statement by it has a text value, when it is in the
model's namespace, or — new — when its value is an IRI and `isExternalLink` holds: no named graph says anything of
it (`declared`), it is no relationship form drawn on the canvas (`drawn`), no custom property's link to its pair, and
not in RDF's namespace (list cells). `takesLinks` is true for an undeclared property whose values in the model's
default graph are all IRIs. Decision confirmed on 2026-11-28.

- **Why.** A property from a vocabulary that is not loaded, typed as its IRI with an address as its value, was never
  offered again: a link was offered only by a loaded vocabulary's domain, so the next concept had the IRI typed
  again. Its use in the model is all la-gram knows of it, as for a text one.
- **Why only undeclared.** A loaded vocabulary's link is offered by its domain, and one whose domain is another class
  does not apply (the module doc). Offering every link the model uses would bring back relationship forms, qualified
  predicates and core's structure.
- **A link takes links.** Its value on the next concept is picked as a link — what others of the type link to first —
  not typed as text that a host has to recognise as an address.
- **Marked `outside`, for every type.** A suggestion under `model` whose property is from a vocabulary that is not
  loaded — undeclared, not in the model's namespace, no documentation or linking property, no pair link, not RDF's
  — carries `outside: true`. It has no declared domain, so a consumer may suggest it for every type; la-gram does,
  behind a switch (its Req 3.24). A metamodel that wants it for some types only names it in a shape for them, and
  it is then the type's (`sh:path` to any IRI is offered by the shape). Decision confirmed on 2026-11-28.
- **Values from the model, for a type that has none.** An `outside` suggestion no concept of the type has gets the
  values the model's concepts have (not the model resource's, a pair's or a provenance record's), counted over the
  model, with `valuesInModel: true`: suggested for every type, it would otherwise propose nothing where it is new.
- **Provenance records are not concepts.** `suggest` skips subjects with a `prov:` type, as it skips the model
  resource and pairs: the tool's `schema:name` and `schema:softwareVersion` were offered under *used in this model*.

## KD-14 Counted over the concept's kind (2026-11-28, KReq 4.8)

`suggest` counts a property's use, and gathers its values, over the concept's kind: the types it is asserted to have
and those above them that a concept can be of — not marked `arch:isAbstractClass true`, not in core's, OWL's or RDFS's
namespace — and every concept whose type is one of those or below one. A Microservice under Application Component is
counted among the Application Components, and an Application Component's count includes the Microservices.
`usage.over` names the broadest type of the kind when it is not the concept's own, so that a consumer says what was
counted. Decision confirmed on 2026-11-28; it replaces counting the concept's asserted types alone.

- **Why.** A subtype's concepts are concepts of the type (RDFS), and an extension's subtype — Cloud Platform's
  Microservice — carries its parent's properties: counted apart, a new subtype proposed nothing its parent's concepts
  had, and the parent's counts missed the subtype's.
- **Why not the abstract groupings.** ArchiMate's *Application Domain Element* groups every application type:
  counted over it, an Application Component's counts would mix in its interfaces' and data objects'. A metamodel marks
  such a class `arch:isAbstractClass`; one it does not mark widens the counts.

## KD-15 A custom property is made a property, and back, as one change (2026-11-29, KReq 4.12)

`custom-properties.ts` converts both ways, over a set of concepts as a rename does (KD-12): one concept, or every one
that has the property. `customPropertyConversion` and `customPropertyConversionInModel` make the pairs by a name values
of a predicate, returning `{ removed, added, kept }`. `customPropertyFromProperty` and
`customPropertyFromPropertyInModel` make a predicate's values pairs, returning `{ removed, added }`. `convert…` and
`make…` apply them. `propertyOwners` finds what has a predicate's values: anything typed in the default graph but a
pair, a provenance record or a diagram part, so the tool's own statements are never converted.
`PropertyCatalog.resolveProperty` reads the property typed for a conversion. Decision confirmed on 2026-11-29.

- **Why.** A pair is not queried as a predicate (KD-12); a team that settles on `dcterms:creator` for its *Owner*, or
  wants `m:costCenter` in its queries, would otherwise retype every value. The reverse undoes a choice made later, or
  makes a property from a vocabulary that is not loaded a custom one.
- **What the property takes is the caller's to say** (`ConversionTarget`): links, a datatype, a list of values, the
  language for text. A consumer reads them where it reads them for a value typed — the shape for the concept's type,
  else the vocabulary — so a conversion writes what its add row would write. Across the model, the one concept's
  answer is used for every one.
- **A value not taken stays.** A value that is not of the datatype (`fitsDatatype`, by lexical form: `about 400` is no
  `xsd:decimal`) or not in the list stays a pair, and `kept` names it, rather than being written as something
  validation would reject or dropped. A pair without a value stays too.
- **Nothing lost going back.** Made a pair, a value keeps its language or datatype and a link becomes its address as
  text, so converting back with the same target gives the statements that were there. A pair is named as
  `customPropertyQuads` names one, a UUID where that IRI is taken.
- **A typed name is a property in the model's namespace** (`Cost center` → `m:costCenter`, `SLA tier` → `m:SLATier`):
  the words run together, the first lower-cased unless an acronym, as published vocabularies name properties. Only
  where a property is asked for: anywhere else a name typed is still a custom property (KD-12). A name that is no
  local name (`Cost (EUR)`) resolves to nothing; its IRI is typed instead.

## KD-16 Values that each identify one concept are not proposed (2026-11-29, KReq 4.8)

`suggest` proposes no values for a property when five or more concepts have it (`IDENTIFYING_VALUES`) and no two of
them the same value: `values` is empty while `usage` still counts them. Decision confirmed on 2026-11-29.

- **Why.** A cost, an identifier or an address is each concept's own: proposing the others' values for the next
  concept offers fifty that do not apply.
- **Why five.** Below it, a few values cost little to list, and two or three different owners are worth picking from.
  One value two concepts share proposes them all.

## KD-17 A finding names its value (2026-11-29, KReq 6.3)

`ValidationResult.value` is the report's `sh:value` — an IRI or a literal, copied out of the SHACL library's terms, a
blank node left out — and a SPARQL-based constraint's `$value` when its query selects one. The worker's plain report
carries it as its n3 id (`PlainResult.value`), and `fromPlainReport` gives the term back. Decision confirmed on
2026-11-29.

- **Why.** A finding about `schema:additionalProperty` is about one of a concept's pairs, and a consumer can place it
  under that custom property only by its value. The same holds for any property with several values.

## KD-18 A relationship's multiplicity is read through the subproperties (2026-11-29, KReq 4.13)

`multiplicityOf` reads a relationship's multiplicity under core 0.8.0's `arch:sourceMultiplicity` and
`arch:targetMultiplicity` and every property a loaded metamodel declares a subproperty of them, at any depth
(`multiplicityProperties`): ArchiMate 4.0's `am4:sourceMultiplicity`, UML's `uml:targetMultiplicity`. The values are
the model's, in the default graph; the subproperties the metamodels', in their graphs. A value stated under two names
is given once; several at one end are all given, in order, separated by commas. Decision confirmed on 2026-11-29.

- **Why the subproperties.** A language whose specification defines multiplicity has its own properties
  (linked-archi-meta's DD-46), so a consumer that read the core's alone would miss every language's. Read from the
  metamodel, a language added later is drawn without a change here (Principle 2).
- **Why not inferred.** A store that infers nothing (la-gram's) and one that does read the same, and the model is
  not given the core's triples beside the language's: one multiplicity, stated once (DD-44 in meta).
- **Why every value.** What is drawn is what the model says. Two values at an end are a finding of the core's shape,
  and drawing both shows it where the finding is.

## KD-19 An attribute is offered by `arch:domainIncludes`, and a language's narrower one in place of the core's (2026-11-29, KReq 4.8)

`suggest` offers a datatype or annotation property for a type when its `rdfs:domain` or its `arch:domainIncludes`
covers the type, and not for a type neither covers; one with neither is under *More*, as before. A property offered
for the type that has a subproperty offered for it too is not offered for the type: the narrowest of a chain is. Used
in the model, the broader one is still offered under *Used in this model*. Decision confirmed on 2026-11-29.

- **Why `arch:domainIncludes`.** Languages say where their attributes apply with it (core's definition: guidance for
  modelling tools), and a link was already offered by it. Of the bundled vocabularies' attributes, ArchiMate 4.0's
  multiplicity was offered under *More* for every concept, not for the relationships it is for, and core's
  `arch:templateResource` likewise, not for the deliverable templates and presentation formats it is for.
- **Why the narrower one.** On an ArchiMate relationship, the core's `arch:sourceMultiplicity` and ArchiMate's
  `am4:sourceMultiplicity` say the same thing; the language's cites its specification and is checked by its shapes.
  Offering both asks the modeller to choose between two names for one value.

## KD-20 Advice may be switched off, a rule may not, and switching off is `sh:deactivated` (2026-11-29, KReq 6.4)

`rdf-engine/shape-switches.ts`: `switchableShapes` lists a shapes document's advice — a shape with a target whose
`sh:severity` is `sh:Warning` or `sh:Info`, and so is every property shape under it — by label, with its severity,
definition and the messages its findings carry (`sh:message`, its own, its SPARQL-based constraints' and its property
shapes'), so that a consumer can tell a finding's shape by its text. `switchShapesOff` adds `<shape> sh:deactivated true` beside each named one, in its graph, to the shapes a
consumer hands the validator; a name that is no advice is passed over. Which ones are off is the consumer's to keep.
Decision confirmed on 2026-11-29.

- **Why advice only.** A rule is what makes a model conform: a relationship the tables forbid, a malformed
  multiplicity. A model a consumer shows as conforming with rules off would not conform anywhere else. Advice — the
  principles, a viewpoint's completeness — is what a team may weigh differently.
- **Why by severity, not by document.** The metamodel is data: no list of documents that are advice. The core shapes
  give both (three Violations, ten Warnings and Infos), and a language's principle shapes only advice. The severity
  is what a shape says of itself.
- **Why every property shape too.** SHACL does not hand a node shape's severity down: a Warning node shape whose
  property shape names no severity reports Violations from it (the core repeats `sh:severity` on its property shapes
  for this). Switching such a shape off would hide them.
- **Why `sh:deactivated`.** It is SHACL's own switch, honoured by the SHACL library and by the SPARQL-based
  constraints (`sparql-constraints.ts`). Added to the shapes handed over, not to the store, it changes nothing a
  model, an export or another consumer sees.

## KD-21 After an edit, what reads the changed triples is what is validated again (2026-11-30, KReq 6.5)

`ValidationEngine` notes each triple an edit adds or removes by what reads its predicate:

- **the shapes, the relationship tables or the reference check** — every IRI the shapes graph has as a value
  (`predicatesRead` in `shape-reach.ts`), or every predicate when a shape is closed; the predicates the tables cover,
  `rdf:type`, `arch:source` and `arch:target`; `REFERENCE_PREDICATES`: its subject is validated with the nodes up to
  the shapes' reach before it, walked back along those predicates only, and its object, when a node;
- **the SPARQL-based constraints' queries** — what `predicatesNamedBy` finds in them, and `rdf:type` for their class
  targets: its two ends, with the nodes one hop around them along any predicate;
- **nothing**: its two ends alone.

A triple that is its subject's first or its last is read by all three: the subject comes into the model, or leaves
it, and what refers to it is validated again. A SPARQL-based constraint runs only for the nodes among its targets, as
its query finds them (`SparqlRunner.run`, `isTarget`). Decision confirmed on 2026-11-30.

- **Why.** Every edit stamps the model resource (`dcterms:modified`, `prov:generatedAtTime`; la-gram's Req 9.16), and
  every concept points to the model (`arch:inModel`). Walked back from the model, any edit reached every concept, and
  a model of 350 000 triples was validated whole after each one: 16 s with meta's principle shapes as they are now,
  and 400 s before `BusinessProcessOwnershipShape` was reordered. On that model, measured in Node: 130–150 ms after
  a definition, a rename, an element created or deleted; 1.5–2 s after a relationship created or deleted, where views
  are among the nodes validated.
- **Why walking back along what is read.** A shape reaches a node only along its paths, which are made of the
  predicates it names; the tables and the reference check read one hop, along theirs. A new activity is typed —
  which the shapes read — but no shape reaches it from the model by `prov:wasGeneratedBy`.
- **Why a predicate nothing names can be left to its ends.** A shape reads a triple only along its paths, and a closed
  shape, which reads every predicate, turns this off. A query reads a predicate it does not name only through a
  variable, and every published rule puts that variable next to `$this` (`OrphanedElementShape`, `JunctionTypeShape`,
  `MultiplicityShape`), so its subject's and object's findings are the only ones it can change. A rule written
  otherwise would find the change at the next validation of the whole model (`FULL_EVERY`), as one reading further
  than a hop already does (`SPARQL_HOPS`).
- **Why only for the targets.** A query can cost as much for a few nodes as for all: the core's viewpoint conformance
  rules (`ViewElementConformanceShape`, `RelationshipEndpointConformanceShape`) evaluate a `MINUS` over the whole
  model, 0.7 s each on that model whatever the focus. Run only where a view is among the nodes, an edit to an element
  leaves them out. The results are the same: the query restricts the nodes to the targets in any case.
- **Fixed with it.** The walk back passed over a node the edit also pointed to — an object of a changed triple — and
  so missed what was before that node.

## KD-22 Suggestions read the model by pattern, and keep what they read of it whole (2026-11-30, KReq 4.14)

`PropertyCatalog.suggest` reads the model from the copy the store keeps (`ObservableRdfStore.modelGraph`), else from
the store's default graph, by pattern: the concept's peers by their types, then, one offered property at a time, which
of them have it and with which values. What it reads of the model whole — the model resources, the provenance
records, the custom property pairs with their owners and names, and how the concepts use each property that may be
offered — it keeps until the store tells of a write (`onEveryWrite`, as `RelationshipManager` keeps its memo). A store
that does not tell has them read at every call. Values of the same text are ordered by language, then datatype, so
their order does not depend on how the model was read. Decision confirmed on 2026-11-30.

- **Why.** The Properties pane asks at every selection and after every edit. Reading the model whole, three times,
  cost 450–530 ms a call on a model of 350 000 triples, measured in Node; read so, 41–48 ms, and 73–90 ms after a
  write. What remains is reading the loaded metamodels, which does not grow with the model.

## KD-23 Dropping a named graph does not read the model back (2026-11-30, KReq 3.5)

`ObservableRdfStore.update` reads the model's graph back after an update and diffs it against its copy: an arbitrary
update can touch the model anywhere. An update that drops or clears one named graph, and does nothing else —
`DROP SILENT GRAPH <…>`, `CLEAR GRAPH <…>` — is passed to the inner store without it, and told to no listener: it
cannot touch the model's graph, which is the default graph. Everything else is read back as before. Decision
confirmed on 2026-11-30.

- **Why.** The metamodel loader unloads each document of a metamodel with one such update, rather than materialising
  and removing its quads. Reading the model back cost about 3 s a document with a model of 347 000 triples, and
  unloading ArchiMate 4.0 — about ten documents — held the page for 34 s.
- **Why by the update's text.** It is the one form the loader writes, recognised exactly — one operation, `GRAPH`
  and an IRI, never `DEFAULT`, `ALL` or `NAMED` — so a text it does not recognise is read back as before. A method of
  its own would have asked every caller to change.

## KD-24 The graphs hold what the converters put in them (2026-11-30, KReq 7.2)

A model saved in a format that names graphs is partitioned as meta's DD-15 says and as the converters write it. The
model graph is the curated model: the `arch:Model` resource, the folders — every statement about an `arch:Folder` —
their list entries — every statement about what a folder's `schema:itemListElement` names, a resource or a blank
node — and each concept's `dcterms:isPartOf` its folder. The provenance graph also holds what replaced what: every
`dcterms:replaces` and `dcterms:isReplacedBy`, and a former name's `owl:sameAs`. Decision confirmed on 2026-11-30.

- **Why.** A converted model opened and saved moved its folder tree — 50 933 triples of a model of 527 724 — from the
  model graph to the semantic graph, and its identity alias from the provenance graph to the model and semantic
  graphs: the same graph names, other contents. DD-15 keeps the curated model apart because none of it comes from an
  input: the semantic graph is what the inputs asserted, which is what lets it be attributed to a source, and
  partitioned by one.
- **Why a former name's `owl:sameAs` only.** A model may say that a concept is the same as something elsewhere — a
  catalogue's entry — and that is its own statement. A former name is what a `dcterms:isReplacedBy` says is replaced,
  or what a `dcterms:replaces` names; the converters write its `owl:sameAs` beside those (`IdentityAliases`), and a
  view's successor with the two alone (`Succession`).
- **Why from the store, for a part.** `serialize` writes a part of the model too — a view's statements, a selection's,
  in la-gram's RDF panel — in the graphs the whole would put it in. A concept's `dcterms:isPartOf` is a place in a
  folder only by the folder's type, which a part need not hold, so a part's folders, list entries and former names
  are read from the store by pattern (`storePartitionContext`); `partitionModel` reads them from the quads it is
  given unless it is told.
- **What changes.** A TriG, N-Quads or JSON-LD file written before has those statements in other graphs; written
  again, they move. `la-gram-git check` reports such a file as not written as la-gram writes it, until
  `la-gram-git fix`. The statements, the graph names and their union stay the same.

## KD-25 Accumulate large batches in write order (2026-11-30, KReq 1.6)

A staged editor can load a full draft in one batch. The observable store appends the effective additions
and removals to its accumulators in order, one quad at a time. This avoids passing a whole model as the
arguments of one function call. The same accumulation serves batched notifications, recordings and
provenance, so each retains the existing edit and undo boundaries.

## KD-26 A folder's entries are named as the converters name them (2026-12-01, KReq 4.15)

`folders.ts`'s `folderEntryIri(folder, member)` is the converters' `PartIri.listItem`: `partIri(folder, 'item',
keyDigest(partKey(folder, 'item', member)))`. `partKey`, in `short-hash.ts` beside `keyDigest`, is their
`PartIri.encode` — each part as its length, `:`, itself and `;`, an absent one as `-;` — and `customPropertyIri`
(KD-12) now uses it too, so one function writes the key every part's digest is over.

Decision confirmed on 2026-12-01.

- **Why.** la-gram's ArchiMate exchange import writes a file's folders as the ArchiMate converter writes them (its
  Req 13.10), so that the same file imported and converted holds the same folder statements: the list entries are
  part of them, and an entry's name is model naming, which belongs here, next to the custom properties' pairs.
- **What it does not change.** la-gram's own folder edits still state a membership from the member's end only
  (`dcterms:isPartOf`, its key design decision 13); `readFolders` reads both ends, as before.

## KD-27 An upload is indexed by every IRI each file can be referred to by (2026-12-01, KReq 3.6–3.8)

`UploadedAssetSource.addFiles(files)` takes an upload — `{ path, text? }` each, text for an RDF file, the path alone
for an image — parses every RDF file once and indexes it at four levels: its *names* (`owl:Ontology`,
`owl:versionIRI`, `skos:ConceptScheme`, `arch:Metamodel` subjects), the documents those names are in (up to and
including their `#`, as the loader asks for an individual a manifest names), the IRIs it types, and their namespaces,
each key without a trailing `#` or `/`. A lookup tries the IRI registered with `add`, then the levels in order, newest upload
first, the first file by path within one. What a file types is indexed only under the bases its upload's names are in,
and never under `https://meta.linked.archi/`. A file's own name — its `owl:Ontology`, else its scheme, else its
manifest's document, else the namespace most of what it types is in — is the `documentIri` the source answers with,
and the loader names the graph, the status and its dedup entry after it, with the file's path as the status's
`location`. `claims(iri)` is true under the base of an uploaded manifest (its IRI up to the last `/`) outside the
published site, when the upload brought another document under that base; `ChainedAssetSource` skips its remote sources for a claimed IRI, and the loader reports one no source
provided as *not among the uploaded files*. `resourcePathFor(iri)` maps an icon IRI to an uploaded image: each file's
name and path, matched from the end segment by segment (extension and fragment dropped), give an IRI base and a
folder that stand for each other. Decision confirmed on 2026-12-01; the documents a file's names are in, on
2026-12-05.

- **Why.** A metamodel of one's own is a folder whose IRIs resolve nowhere, and the manifest refers to its parts by
  document (`<…/onto#>`) or by an individual in one (`arch:notationSet acme:Standard`), spelled as the manifest's
  author wrote them. One file at a time, under its `owl:Ontology` as written, missed `<…/onto>` asked for as
  `<…/onto#>`, refused a file naming no ontology, and sent every part not yet uploaded to the network.
- **Why these levels.** What a file says it is decides; what it types, or the namespace, only where no file says so.
  Limiting those two to the upload's own bases keeps a file that declares `skos:prefLabel` an annotation property, or
  re-declares `arch:Element`, from standing for SKOS or the core.
- **Why the documents its names are in.** A manifest names a part by an individual in it
  (`arch:presentationContextScheme bspc:BackstagePresentationContexts`), and the loader asks for the document that
  individual is in, `<…/presentation-contexts#>`. A file that names its scheme alone was found by neither on the
  published site, where what it types is not indexed, and the network was asked for it — offline, in vain. The
  documents come after the names, so that a file saying it is that document is still the one used.
- **Why the source names the graph.** Two spellings of one file load it once, into the graph its ontology IRI names,
  as the conventions say. The bundled and remote sources answer with the IRI asked for, so nothing changes for them.
- **Why a manifest's base, and not the published site's.** Uploading a manifest says the metamodel is here: a part it
  names that is not among the files is nowhere, and asking an unresolvable host costs the fetch's 10 s. A lone
  ontology says no such thing, and a local copy of a published metamodel must still have a missing part from the
  bundle or the site — which is why the bundle is asked in any case. A manifest uploaded alone claims nothing: its
  parts may well be published, and are fetched as they always were.
- **Why the kernel keeps paths, not images.** It never draws one; the consumer keeps the bytes and draws them (la-gram:
  as `data:` URLs).


## KD-28 The inner store holds the model for SPARQL alone, given it when SPARQL asks (2026-12-02, KReq 1.7)
`ObservableRdfStore` answers every read of the model from its n3 copy since Task 22, so Oxigraph's copy of the model
serves only SPARQL over it. The store now gives Oxigraph the model when SPARQL asks:
- **What asks:** `query`, an `update`, a bulk `load` into the default graph, or `size`.
- **How it is given:** the default graph is cleared and the copy given in one native load of N-Triples
  (`rdf-engine/native-load.ts`). A blank node, which a bulk load renames, and a directional literal go one by one.
- **Writes until then:** a write of the model reaches the copy alone, its terms checked at once (`check`), while the
  inner store is behind (`stale`), within an `inBulk` scope, or when it has 5 000 quads or more.
- **Small writes after:** a small write once the inner store holds the model reaches both, as before, so that SPARQL
  after an edit does not wait for the model again.
- **Clearing:** removing the whole model clears the inner store's default graph, and the two agree again.
- **Questions:** `listQuestions` reads the question sets through `queryMetamodels`.
- **The background giving goes.**

Decision confirmed on 2026-12-02.
- **Why.** Measured on a 365 000-triple exchange import in Chrome: writing the model into Oxigraph quad by quad took 8
  of the import's 12 s on the UI thread. A model opened had it given in background slices that cost the same time,
  spread out. Oxigraph's copy (315 MiB of WebAssembly memory, which never shrinks) was made for SPARQL that most
  sessions never run.
- **The cost.** The first SPARQL query after a model is opened pays for the load: about 2 s for 527 000 triples.
- **Why a write in bulk.** An import writes through the managers, a few quads at a time: 137 000 writes, each too
  small to leave the inner store behind on its own.
- **Why listing questions does not ask.** It ran on every metamodel load and gave the model to Oxigraph on opening a
  file, for question sets that live in the metamodel graphs.

## KD-29 A change past the incremental limit is a reload; the Oxigraph copy is built natively (2026-12-02, KReq 6.6)
- **Apply as a reload.** `ValidationEngine.apply` takes a change larger than the incremental limit (`max(FULL_FLOOR,
  size / FULL_SHARE)`) as a reload. A model opened or imported reaches the worker as one such change.
  - It marks the whole model due, so nothing is noted of what changed.
  - It updates the n3 copy and the references as ever.
  - It builds the Oxigraph copy again at the end instead of following it quad by quad.
- **Native build.** `rebuildSparqlData` builds that copy in one native load (KD-28's split) and frees the copy it
  replaces. `ValidationEngine.dispose()` frees the engine's own.

Decision confirmed on 2026-12-02.
- **Why.** In Node, on 365 000 triples, the copy took 55 s and 570 MiB of WebAssembly memory quad by quad, against
  2.1 s and 402 MiB in one load.
- **Why the reload.** Past the limit everything is validated again anyway, and noting each changed triple for the
  incremental walk filled four maps with half a million entries.
- **Why free.** WebAssembly memory does not shrink, but memory freed in it is used again. A model opened again then
  reuses the old copy's memory rather than growing past it.

## KD-30 The slow SPARQL-based rules are named in the timing (2026-12-02, KReq 6.7)
- **Timed.** `SparqlRunner` times each constraint it runs. `lastTimings` holds those of its last `run`, in the order
  run, one that failed included. A constraint that failed is not run again, so it is not timed again.
- **Reported.** `PlainReport.timing.slowRules` lists those that took `SLOW_RULE_MS` (500 ms) or more: the shape and
  the time, rounded, slowest first. It is absent when none did. The worker's report carries it to `onTiming` with
  the rest of the timing.

Decision confirmed on 2026-12-02.
- **Why.** On a 365 000-triple model, two published rules took 111 of a validation's 120 s, and the timing said only
  "SPARQL-based rules 110 901 ms". Finding which took a profiler, then a script that ran each rule alone.
- **Why a threshold.** A whole validation of an ArchiMate 3.2 model runs 46 SPARQL-based constraints. A note naming
  each would hide the one that matters.

## KD-31 Oxigraph 0.5.13; the terms checked once (2026-12-03, KReq 1.8)
- **Oxigraph 0.5.13**, pinned, where it was 0.5.11.
- **Terms remembered.** `OxigraphRdfStore.check` remembers the terms it made for the store's life: a term Oxigraph
  accepted once, it accepts always. Past a million, it forgets them and starts again.
- **Loads stay without a transaction** (`no_transaction`), as since the kernel began.

Decision confirmed on 2026-12-03.
- **Why 0.5.13.** Oxigraph 0.5.11 now and then corrupted its WebAssembly memory under heavy use. The work of the rule
  budget test (*bench-sparql-rules.test.ts*: 300 000 triples, every rule, in 4.0 and 3.2), done again and again in one
  Node process, ended in a segmentation fault or *memory access out of bounds* in four runs of nine. The core dump
  showed a store in WebAssembly code to address 2. The suite's own run of that test failed once with *memory access
  out of bounds*, and a Chrome renderer crashed (`SIGSEGV`) once in fourteen opens of the generated model. On 0.5.13
  the same work ran 144 times without a fault, and the rules take about a quarter less time.
- **Why not a transaction.** Loading in one was tried first, against the crashes. It did not stop them on 0.5.11, and
  the metamodels took 25 s to load in the conformance test instead of 3 s.
- **Why remember terms.** An exchange import checks 137 000 writes of a few quads each, mostly of the same terms. Made
  again for each write, they took 0.75 s of its time on the UI thread. The terms are strings the copy holds already.

## KD-32 Released by the workflow, staged by trusted publishing (2026-12-03, KReq 8.4)
- **What.** A tag `v<version>`, `package.json`'s version, runs `kernel.yml` to its end: the checks, the package
  packed once and tried installed, then `npm stage publish` of that file, with provenance, in the environment `npm`.
- **Two approvals.** The environment's reviewer approves the run; a maintainer approves the staged version on npm,
  with two-factor authentication.
- **No secret.** npm takes the run's OIDC token for this repository, workflow and environment. The trusted publisher
  may stage only: it can neither publish nor change a dist-tag.
- **The consumers pin the registry's file**, after it is published: the integrity in their lockfiles is the
  workflow's file's, which its run's summary gives.

Decision confirmed on 2026-12-03.
- **Why.** `0.1.5` was packed and published by hand, from a working copy: what npm had was whatever that copy held,
  with no record of where it came from. From a tag, the file is built from a commit anyone can see, provenance says
  which, and the same steps run each time. la-gram-git is released the same way (la-gram's `RELEASING.md`).
- **Why stage.** A changed workflow or a stolen GitHub account cannot publish alone: what npm has published cannot be
  taken back.
- **Why pin after.** The file the workflow packs is the release. A file packed elsewhere, even from the same commit,
  need not be the same bytes, so a lockfile names the registry's.

## KD-34 The palette reads one copy of the metamodels, kept until one of their graphs changes (2026-12-05, KReq 1.9)

`ObservableRdfStore.namedGraphStore()` gives the named graphs — the metamodels' documents — read into an n3 store, and
gives the same store again until a named graph is written to: whatever calls `namedChanged()` — a write of a quad in
a named graph, a load into one, an update — drops it, and the next call makes it again. It holds the copy in a
`WeakRef`. `SparqlPaletteGenerator` reads it, with the model's own copy beside it (KD-28), where it made a store of
its own for each palette. The copy is for reading: the palette's readers never write to it. Decision confirmed on
2026-12-05.

- **Why.** Over ArchiSurance's 111,161 metamodel quads, the copy was about 0.4 s of a palette's 0.56 s: 0.27 s to
  read the quads out of Oxigraph, one object per term, and 0.13 s to index them. la-gram made one at each
  presentation switch, most of the time of its workbench tests that switch; rdf2docs made nine for ArchiSurance's
  nine presentation contexts, 5.1 s, now 1.2 s.
- **Why weakly.** The copy was not kept because the metamodels' quads in JavaScript cost some 100 MB. Held weakly, it
  lasts while the collector leaves it: palettes made in one go — rdf2docs' — share it for certain, and la-gram's
  switches share it until the collector takes it, when it is made again.
- **Why the store keeps it.** The store knows when a named graph is written to; a generator, made anew by its
  callers, does not.

## KD-33 A style based on another is one more value; what it is drawn from comes with it (2026-12-04, KReq 4.16)
- **`basedOn` is a key of `Appearance`.** It names the style a diagram element's style takes its values from where it
  sets none (core-vis 0.11's `arch-vis:basedOn`), and is written, read and copied as the other values are:
  `setAppearance`, `appearanceOfStyle`, `copyPlacements`, the clipboard. `APPEARANCE_KEYS` stay the look's values,
  which a notation's look and the Appearance tab's fields are; `STYLE_KEYS` add `basedOn`, for what a style says.
- **What a node or a link is drawn from comes with it.** `NodeInfo` and `LinkInfo` bring `basedOnLooks`, the looks
  for every presentation context of the styles their styles are based on, by IRI, and `basedOnContextLooks`, those
  styles' looks for each context — a named style's, the styles of its set based on it; a concept's saved look's, the
  concept's looks for each (`baseContextLooks`). `drawnLook(info, context)` gives the look drawn over the notation,
  value by value: the style for the context, then its base for the context and for every context (`baseLook`); the
  style for every context, then its base the same way. A base's own base is not read: the shapes allow none but a
  named style's looks for a context, read through it, so there is no chain and no loop.
- **The styles no diagram element hangs are pure changes.** `style-sets.ts` and `concept-styles.ts` return
  `{ remove, add }`, as `context-names.ts` and `element-pictures.ts` do, for the consumer to apply in one undoable
  step; `style-values.ts` writes and reads a style's values for both, and for `setAppearance`. `styleSetsEditChange`
  writes a whole edit of the model's sets — la-gram's Settings › Styles — as one.
- **Detached, never dangling — per diagram element.** Deleting a named style, a set or a concept's look as a whole
  rewrites each diagram element based on it with `detachedLooks` (`detachAllChange`): each style takes what its base
  gave it, for a context the base's look there first, and drops `basedOn`; the base of the style for every context
  gives its looks for each context to the element's style for that context — made where it has none — where nothing
  drawn before them there sets the value. Element by element, so that one based on two styles deleted together is
  rewritten once, from what it was. A look emptied by a change is followed to nothing: what was based on it takes no
  values, and a style left saying nothing goes. A paste keeps `basedOn` where `mayBaseOn` holds in the target — a set
  the model uses, held in it; the concept's saved look — and detaches otherwise with the same `detachedLooks`: the
  copy has the base's quads and its looks for each context (`baseContextLookQuads`), which `placementQuads` follows
  `basedOn` to.
- **A concept's looks are one style, offered.** Its look for a context is drawn only through its saved look, as a
  named style's looks for a context are drawn through the style (linked-archi-meta's DD-47). The saved look is what a
  diagram element is based on, so a look for a context comes with it — saying nothing where it has no values — and it
  stays while there is one; `deleteConceptLookChange` deletes them together, `removeConceptLookChange` one context's.
- **A shared style is based on, not copied, when it is a base.** `ownStyle` copies a style a diagram element shares
  on its first change; one in a set, or its concept's saved look, it bases the new style on instead, so the element
  keeps following it and no copy says it is in a set.
- **Names.** `{ns}styleset/{uuid}` (a new `MintKind`, Turtle prefix `{p}ss:`), `{set}/style/{uuid}`,
  `{set}/style/{uuid}/{hash}` for a style's look for a context, `{concept}/style` and `{concept}/style/{hash}` —
  added to meta's IRI minting guide first. The layout check reads a set's style, and a style's look for a context, as
  the set's part by `arch-vis:inStyleSet`, the one part that names its owner.

Decision confirmed on 2026-12-04; the looks for a context of a named style, and a concept's drawn only through its
saved look, confirmed by la-gram's maintainer the same day.
- **Why a value, not a field of its own.** A separate `basedOn` beside `appearance` and each of `contextAppearances`
  would have had every copy — *Duplicate view*, paste, the format painter — learn a second thing to carry, and a
  missed one would silently drop the link to the standard.
- **Why bring the looks, not resolve them.** The canvas compares what it drew with what it reads; with the inputs in
  the node's info, a change to a named style changes every node based on it as read, and the view's cache, cleared by
  any `arch-vis` write, reads them again. A resolved look alone would hide which value came from where, which the
  Appearance tab shows.
- **Why detach.** Removing the values with the style would change every diagram element based on it; keeping
  `basedOn` to a style that is gone would leave data the shapes report.
