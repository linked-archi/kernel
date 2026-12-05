# Requirements: linked-archi-kernel

## Introduction

The kernel is the model logic la-gram and the Linked.Archi workspace share. These requirements say what it
guarantees the tools that use it. What each module does in detail is specified by la-gram's requirements, which the
code cites (Req n.m in `la-gram/.agents/specs/la-gram/requirements.md`). Numbers here are KReq n.m and are stable.

---

### Requirement 1: One behaviour for every user

**User story:** As an architect, I want a model saved by the workspace to be the model la-gram would have saved, so
that I can open and edit it in either tool and lose nothing.

1. For the same model and the same edits, the kernel mints the same IRIs and writes the same triples, whichever tool
   calls it.
2. Saved Turtle is la-gram's canonical form: the same order, prefixes and layout every time, on any machine.
3. Validation gives the same findings for the same model and metamodels.
4. A conformance suite holds models with their expected IRIs, canonical Turtle and findings. It is run by the
   kernel, by la-gram and by the platform's validator (K02).
5. Triples the kernel does not interpret are kept as they are, and saved again unchanged.
6. Bulk writes preserve their effective added and removed quads in the batch notification, any active
   recording, and the provenance and undo paths, including when a write holds a large model.
7. The model reaches the inner store (Oxigraph) when SPARQL asks for it: a query, an update, a bulk load into the
   model, or the store's size (KD-28).
   - Until then, every read gives what it gave before, and so do the diffs and the notifications. A write's terms
     are refused as the inner store would refuse them, when it is made.
   - A write made in bulk (`inBulk`), or of 5 000 quads or more, reaches the store's copy alone. A small write, once
     the inner store holds the model, reaches both.
   - Listing the model questions does not give the inner store the model.
8. The same work, done again and again in one process, does not fault the store: no segmentation fault and no
   *memory access out of bounds* (Oxigraph 0.5.13, KD-31). A term Oxigraph accepted is not made again to check a later
   write.
9. Palettes made one after another read the metamodels from one copy while none of their graphs is written to: a
   presentation switch, or a palette for each presentation context, does not copy the metamodels again (KD-34).

### Requirement 2: Where it runs

1. In Node 22 or later and in current browsers, with no DOM required.
2. Where a filesystem or a worker is missing, the kernel uses what is there instead. It never reports success for
   work it did not do.
3. It defines nothing on the global object and starts nothing that runs without being asked.

### Requirement 3: Metamodels

1. Linked.Archi metamodels load:
   - by IRI;
   - from files a user gives;
   - from the bundled copies, with no network.
2. The bundled metamodels ship in the package, in `assets/`, laid out as `https://meta.linked.archi/` (KD-3).
3. The bundled copies are byte-identical to their published source and are refreshed with `npm run sync-assets`.

4. SHACL property descriptors retain declared groups, order, names and constraints without choosing a screen layout.
   Named and anonymous node shape references can be read directly, including conjunctive targets and diagnostics
   for recursive or unsupported forms.
5. Unloading a metamodel drops its documents' graphs without reading the model again, however large the model: no
   change to the model is told, since there is none (KD-23).
6. Files a user gives may be several at once — a folder — whose IRIs resolve nowhere. All of them are read before any
   is looked up, so their order does not matter. Each RDF file is found by every IRI it can be referred to by: what it
   says it is (`owl:Ontology`, `owl:versionIRI`, `skos:ConceptScheme`, `arch:Metamodel`), with or without a trailing
   `#` or `/`; failing that, the document such a name is in, as a manifest refers to an individual in it
   (`<…/presentation-contexts#>` for `…/presentation-contexts#BackstagePresentationContexts`); failing that, what it
   types, then their namespace — under the upload's own bases, never the published site's. It loads into the graph named by its own name, and its status names its path. An upload reports, file by
   file, what it read, kept, left out and could not read, the files that declare a model, the metamodels declared and
   two files saying they are one IRI; the first by path is used, and a later upload stands in for an earlier (KD-27).
7. An IRI under the base of an uploaded manifest that came with another of its documents, and that no uploaded file
   provides, is not asked of the network: it is
   *unavailable*, *not among the uploaded files*. The bundle is still asked, and no base under
   `https://meta.linked.archi/` is claimed (KD-27).
8. An icon IRI under an uploaded document's base names the uploaded image at the matching path, the base matched to
   the file's folder by the path they end in alike; failing that, the one uploaded image of its file name (KD-27).

### Requirement 4: Model operations

1. Elements, relationships, views and their geometry are created, renamed, retyped and deleted as la-gram's
   Req 3–4 and Req 12 specify.
2. A relationship is written as la-gram writes it:
   - the qualified resource, with its ends;
   - the plain triple, which the resource `rdf:reifies`;
   - its membership in the model.
3. Every removal that can be undone has a twin that returns exactly the quads it removes.
4. Generic property and type edits preserve other predicates, additional types and contexts. Application identity,
   command history and recovery policy remain in the consumer.
5. Model data has no blank nodes.
6. Creating a nested part records its parent, property, ownership and membership with a minted IRI. Editing
   requires exclusive ownership. Removing a shared, unknown or non-leaf part preserves its RDF and removes
   the chosen link. Safe leaf removal uses an exact quad set for undo.
7. A node's drawing order is its `arch-vis:zOrder` (core-vis 0.10; linked-archi-meta's DD-45): read with the node,
   written as an `xsd:integer`, none for 0, copied with the node, one value in a merge. Among the nodes drawn in the
   same place the higher is drawn above, the same in IRI order. Bringing nodes to the front or the back, or one step
   forward or backward, changes only the order between the nodes moved and those beside them: a step passes the next
   node a node overlaps, and no other two nodes that overlap change places.
8. The properties offered for adding to a concept (la-gram's Req 3.6) each say how many of the model's concepts of
   the concept's kind have the property — its type and its subtypes, and a parent type a concept can be of, not an
   abstract grouping (`arch:isAbstractClass`) nor core's; named (`usage.over`) when broader than its own type
   (KD-14) — counted once per concept, the concept itself included, as a count of the
   type's concepts. Each lists the values those concepts have, each as it is written (text with its language or
   datatype, or an IRI) and with how many have it: the most used first, then by value, at most 50 — none when five
   or more concepts have it and no two the same value, each a concept's own, as a cost or an identifier is
   (KD-16). Each says whether
   a SHACL shape for the type asks for a value (`sh:minCount` 1 or more) (KD-9). The model's custom properties
   (KReq 4.10) are offered by name in the same way, counted and with their values; a pair's own `schema:name` and
   `schema:value` are not offered. Within a group, properties are sorted by the prefixed name they are shown with, as
   text, those no prefix covers after them by IRI, then by name (KD-10); a consumer's list of a concept's properties
   can be sorted the same way (`compareProperties`, `PropertyCatalog.curie`). Typed text that is no CURIE with a
   known prefix and no absolute IRI is the name of a custom property, as typed. A property the model uses is offered
   under *used in this model* when its value is text, when it is in the model's namespace, or when it links to a
   resource and no loaded vocabulary declares it (`schema:about` with an address); such a property takes links when
   its values in the model are links. A property the model uses from a vocabulary that is not loaded — not in the
   model's namespace, no documentation property — is marked as such (`outside`), so that a consumer may suggest it
   for every type; where no concept of the type has it, its values are what the model's concepts have, counted over
   the model (`valuesInModel`). A provenance record's statements (`prov:` types: the edits, the tool, the user) are no concept's
   and are not offered (KD-13). An attribute — a datatype or annotation property — is offered for a type its `rdfs:domain` or its
   `arch:domainIncludes` covers, and not for a type neither covers; and a property offered for the type with a
   subproperty offered for it too is not, but under *used in this model* when the model uses it (KD-19).
9. A property's datatype, for a value no SHACL shape constrains, is the XSD datatype its vocabulary declares as its
   `rdfs:range`. There is none when the range is text in general (`rdfs:Literal`), a class, or not declared (KD-11).
10. A custom property — a name and a value no vocabulary declares — is kept as the Linked.Archi converters keep one:
    a `schema:PropertyValue` the concept has through `schema:additionalProperty`, with `schema:name` and
    `schema:value` as plain text, named `{concept}/property/{digest}` exactly as the converters' `PartIri` names it.
    The same name and value on the same concept give the same IRI, whichever tool wrote them. Custom properties are
    read, added — with the source's property ID (`schema:propertyID`), and without a name or a value the source
    lacks, as the converters write them — edited (the pair keeps its IRI) and removed (with a `collect…` twin). A pair goes with its concept
    when the concept is deleted, unless something else links to it (KD-12).
11. A concept's custom property is renamed by its name: each of the concept's pairs by that name is given the new name,
    as plain text, and keeps its IRI. A pair something else links to as well keeps its name for that, and the concept
    has a copy of it by the new name. A pair that would then have the same name and value as another of the concept's
    is removed, so the concept has it once. An empty name, or the same name, changes nothing. A custom property is
    renamed across the model in the same way on everything in the model that has it — elements, relationships, views
    and the model itself — a pair several of them share renamed once (KD-12).
12. A concept's custom property is made a property — one a vocabulary declares, or a new one in the model's
    namespace, typed as a name (`Cost center` → `m:costCenter`) — on the concept, or across the model on everything
    that has it: each value written as the property takes one (a link, where it takes links and the value is an
    address; a value of its datatype; one of its values, by value or label; text in a language given) and the pair
    taken away, unless something else links to it. A value the property does not take — not of its datatype, not
    one of its values — stays a custom property, and the change says which. A property's values are made a custom
    property in the same way, on the concept or across the model: each value a pair named as KReq 4.10 names it,
    text as written and a link its address. In neither direction is a value had twice, and each is one
    inverse-diffable change (KD-15).
13. A relationship's multiplicity at each end is read under core 0.8.0's `arch:sourceMultiplicity` and
    `arch:targetMultiplicity` and every property a loaded metamodel declares a subproperty of them, at any depth,
    from the model alone: one value as written; a value under two names once; several at one end each once, in order,
    separated by commas; a value that is no literal left out. Nothing is inferred into the model (KD-18).
14. Suggesting properties for a concept (KReq 4.8) reads, of the model, the concept's peers and what they have of the
    properties offered — not every statement in the model at every call. What it reads of the model whole is kept
    until the model is written to, where the store tells of each write. The suggestions are the same either way
    (KD-22).
15. A folder's list entry — what its `schema:itemListElement` names, a `schema:ListItem` with the member it lists —
    is named `{folder}/item/{digest}` exactly as the converters' `PartIri.listItem` names it: the digest DD-41's of
    the folder, `item` and the member, each part written as its length, `:`, itself and `;`. The same member in the
    same folder gives the same IRI, whichever tool wrote it, and is one entry however often it is listed (KD-26).
16. Looks to share, and a concept's own, are kept as core-vis 0.11 says (linked-archi-meta's DD-47), and what the
    kernel writes of them conforms to core-vis-shapes 0.7.0 (KD-33):
    - A style set is minted `{ns}styleset/{uuid}`, named, and used by its model (`arch-vis:usesStyleSet`); its
      styles are `{set}/style/{uuid}`, each named, in the set, for every presentation context and based on no other.
      A style's look for one context is `{style}/{hash}`: a style of the set, for that context, based on the style,
      at most one each; made when it is first given a value, gone when emptied. The sets a model uses that it holds
      are listed by name, each with its styles by name and each style's looks for each context. A set or a style is
      renamed in a language, its other names kept.
    - A concept's own look is `{concept}/style` for every presentation context, its saved look, and
      `{concept}/style/{hash}` for one; at most one each, never based on another style or in a set. A change writes
      what differs; a look for a context comes with the saved look, saying nothing where it has no values, which
      stays while there is a look for a context; a look emptied goes. One another tool wrote as a blank node is read,
      and named so when it changes.
    - A diagram element's style for every context, or for one, may be based on a style (`arch-vis:basedOn`, written
      as its other values are): a style of a set its model uses, or its concept's saved look — never a look for one
      context. A node or a link brings the looks its styles are based on, for every context and for each. Drawn for a
      context, a value is the first of: its style for the context, then that style's base — its look for the context,
      then for every context; its style for every context, then that style's base, the same way; and, under them, its
      notation. A concept's looks are drawn only where a style is based on its saved look. A style a diagram element
      shared with others is copied on its first change, except one of a set or its concept's saved look, which it is
      based on instead.
    - A change to a named style, a saved look or a look for a context of either reaches every diagram element based
      on it. Deleting a named style, a set or a concept's look as a whole leaves what it gave with the styles based on
      it — for each context, on the diagram element's style for that context — so nothing drawn changes; several
      deleted at once are detached together. A look emptied by a change takes nothing from them. A concept's looks go
      with it when it is deleted, a view's with it.
    - The sets a model uses are written as edited in one change (*File › Settings… › Styles* in la-gram): sets and
      styles made, renamed, given their looks and deleted, a set left without a style gone.
    - *Duplicate view* keeps every `basedOn`. A paste keeps one where the target model uses the set or the concept
      it draws has that look, and otherwise writes what the base gives in where the style sets none, its looks for
      each context too: the copy holds them.

### Requirement 5: Change, diff and merge

1. A change is an inverse-diffable step, from which undo and change sets (platform decision PD-08) are built.
2. Two versions of a model differ by element: each concept added, removed or changed.
3. A three-way merge combines two edits of one base. It reports conflicts by element, in la-gram's kinds:
   - a value;
   - an end;
   - a position or route;
   - deleted on one side and changed on the other;
   - placed twice.

### Requirement 6: Validation

1. SHACL validation runs against the loaded metamodels' shapes and the core shapes, including SPARQL-based
   constraints.
2. Where workers exist, validation runs in one, so editing never waits for it.
3. A finding names the value it is about when the report does (`sh:value`): an IRI — a custom property's pair — or
   a literal, as written, through the worker's report too (KD-17).
4. A consumer may switch advice off: a shape that reports only Warnings or Infos — it and every property shape under
   it — and has a target. Switched off, it reports nothing; a rule (a Violation, or a shape with no severity) cannot
   be. The shapes say which shapes are advice, by label and severity, and switching off never changes the store
   (KD-20).
5. After an edit, validation finds again only what the edit can change, and finds what validating the whole model
   finds: the findings of the nodes the shapes, the relationship tables and the reference check reach from the
   changed triples along the predicates they read, and those around the changed triples the SPARQL-based
   constraints' queries name. A triple by a predicate nothing reads — an edit's stamps on the model and on the edit's
   activity — is validated on its own subject and object, unless it brings its subject into the model or takes it
   out. A SPARQL-based constraint runs only for the nodes among its targets (KD-21).
6. A change too large to validate incrementally, such as a model opened or imported, is applied as a reload, with the
   same findings as loading that model (KD-29). The validation's Oxigraph copy is built in one native load, and the
   copy it replaces is freed.
7. The timing a validation reports names each SPARQL-based constraint that took 500 ms or more, by its shape, slowest
   first (KD-30).

### Requirement 7: Files

1. Models are read and written in Turtle, TriG, JSON-LD, N-Quads, N-Triples and RDF/XML.
2. Formats that carry graphs get the `{ns}graph/model`, `semantic`, `views` and `provenance` partition (DD-15,
   platform decision PD-06), each graph holding what the converters put in it: the model graph is the curated model —
   the `arch:Model` resource, the folders, their list entries and each concept's place in a folder — and the
   provenance graph holds PROV-O and what replaced what. A part of the model is written in the graphs the whole would
   put it in (KD-24).
3. Opening a file migrates retired vocabulary, as la-gram's file reference says.

### Requirement 8: The package

1. Published as `@linked.archi/kernel` under Apache-2.0, with semantic versions. A breaking change to the public API
   takes a major version once 1.0 is reached.
2. Until K02, the public API is provisional (KD-5).
3. The kernel speaks for no tool: the tool's identity in provenance, its build flags and its asset location come from
   the caller (K02).
4. A version is released from its tag, `v<version>`, by the repository's workflow (KD-32): the file npm has is the one
   the workflow packed and checked, with provenance, and public only once a maintainer approves it on npm. A
   pre-release goes under the dist-tag `next`.
