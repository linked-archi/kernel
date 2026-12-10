# Working on linked-archi-kernel

## Principles and conventions

- **One behaviour for every user.** la-gram and the Linked.Archi workspace run this code: a change
  here changes both.
- **The model rules.** The store is the model of record. The metamodel is data, not code. SHACL is
  the contract. The published vocabulary is used exactly. Undo is an inverse diff.
- **No UI, no DOM requirement.** The kernel runs in Node 22+ and in browsers. Where it needs
  something the environment may not have (a filesystem, a worker), it probes for it; it never
  sniffs globals.
- **Neutral to its user.** The tool's name, its build identity and its asset location come from the
  caller.
- **Model data** lives in the store's default graph, with no blank nodes. IRIs are minted only
  through `rdf-engine/iri.ts`. Labels are language-tagged. Terms come from
  `model-manager/vocabulary.ts`. Every removal that can be undone has a `collect…` twin.
- **Comments** say why, and name the requirement (Req n.m, KReq n.m) or decision (KD-n) behind a
  choice.
- **Imports** are relative, with `.js` extensions; no path aliases.
- **`assets/`** holds byte-identical copies of the published metamodels. Refresh them with
  `npm run sync-assets`; never edit them here.
- **Consumers** install the published package. Don't copy modules into a consumer or edit an
  installed package.
- **No working notes.** Don't add `.agents/`, `.kiro/`, `todo/`, plan or proposal files.

Finishing a change: `npm run typecheck` and `npm test`. A fixed bug gets a test that fails without
the fix.
