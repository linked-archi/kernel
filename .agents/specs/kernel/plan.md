# Plan: linked-archi-kernel

The kernel's part of the platform's editing track (`linked-archi-platform/docs/plan.md`, E0, tickets K01, K02 and
L01). Baseline: **20 November 2026**.

```mermaid
flowchart LR
    K01[K01 repository, copy, build, tests] --> H[History import]
    K01 --> W02[workspace W02: the kernel in the browser]
    K01 --> L01[la-gram L01: la-gram on the package]
    W02 -. calls it uses .-> K02[K02 public API, conformance suite, first published version]
    L01 -. calls it uses .-> K02
    K02 --> L02[la-gram L02: canvas component]
```

| Ticket | Work | Done when |
|---|---|---|
| **K01** | Repository; the modules, their tests, fixtures, scripts and assets copied from la-gram; package, type-check, tests, CI; Git history imported | `npm install`, `npm run typecheck` and `npm test` pass; `npm pack` produces a tarball that installs in an empty project; the history import matches the copy file for file |
| **K02** | The public API, frozen from the calls the workspace (W03, W04) and la-gram (L01) make; the findings queued in `tasks.md`; the conformance suite; the first published version | A published version installs from the registry; the conformance suite gives the same IRIs, Turtle and findings in the kernel, la-gram and the platform's validator |

**L01 complete, 2026-11-27.** la-gram and the workspace passed the full local metamodel matrix on the same
`0.1.5` archive. la-gram's migration task records web, desktop, CLI and browser checks and the API inventory.
Updates are made in the kernel and delivered through a qualified archive and consumer lockfiles.

## K01 qualification

The [history audit](../../tasks/import-from-la-gram/README.md) verifies the import of 98 la-gram commits.
On `7f17a3a`, GitHub Actions and a clean local rehearsal passed dependency install, typecheck, 852 unit tests
and package inspection. A clean consumer loaded the repacked archive and the W04 preview in separate installs.
The [task log](tasks.md) records the artifact digests and the exact ArchiMate 3.2 asset difference.

## K02 package and conformance

The K02b local editor API is frozen in `0.1.5` through the explicit export map in `package.json`. It includes
the shared open/save/validation runner and fixtures used by the kernel, workspace and modeller unit suites.
The release carries the candidate's code and bundled assets, including the ArchiMate 3.2 asset from kernel
`7f17a3a` and the drawing-order assets. The [task log](tasks.md) records the import audit, exact archive
and fresh test results in both applications.

The K02b exit still requires the approved registry publication and consumer qualification on that artifact.
Kotlin validation, the wider Studio engine contract and the newer meta snapshot have separate qualification.

## Property usage in suggestions (2026-11-28)

la-gram's Properties tab gets a *Suggested for ‹type›* fold. It shows the properties the metamodel declares for
the type, and those that other concepts of the type have, as rows ready to fill. Decision confirmed on
2026-11-28: the counting is the kernel's (KReq 4.8, KD-9), so la-gram's picker and fold, and the workspace, share
one answer.

| Step | Work | Done when |
|---|---|---|
| **1. Kernel** | `PropertySuggestion.usage` and `required`, and the order they give | Typecheck and the unit tests pass, with *property-usage.test.ts* |
| **2. Archive** | `0.1.5` repacked, as it is not published yet (decision confirmed on 2026-11-28), and installed in la-gram, the workspace and metamodel-studio with their lockfiles | The consumers' unit suites pass on it, with la-gram's retained `property-catalog.test.ts`. The fields are optional additions, so no consumer changes anything else |
| **3. la-gram** | The fold, and the picker's count beside an entry, specified in la-gram's own specs | la-gram's unit and browser suites pass |

### Values, range datatypes and the picker's order (2026-11-28)

The fold proposes what other concepts of the type have as values; a property no shape constrains takes the
datatype of its range; the picker lists each group by namespace, then by name. Decision confirmed on 2026-11-28:
all three are the kernel's (KReq 4.8–4.9, KD-9 to KD-11), on the same unpublished `0.1.5`.

| Step | Work | Done when |
|---|---|---|
| **1. Kernel** | `PropertySuggestion.values`, `PropertyCatalog.datatypeOf`, the order by namespace | Typecheck and the unit tests pass, with *property-usage.test.ts* |
| **2. Archive** | `0.1.5` repacked again and installed in la-gram, the workspace and metamodel-studio | The consumers' suites pass on it |
| **3. la-gram** | Proposed values, range datatypes, the fold's details on demand, a property's values as a group | la-gram's unit and browser suites pass |

### Custom properties (2026-11-28)

A property no vocabulary declares is kept as the converters keep one, a `schema:PropertyValue` pair; a name typed in
la-gram's picker becomes one, and the model's are suggested by name. Decision confirmed on 2026-11-28: a name typed
is a custom property, its value plain text, and the kernel stays `0.1.5` (KReq 4.10, KD-12).

| Step | Work | Done when |
|---|---|---|
| **1. Kernel** | `custom-properties.ts`, exported; the catalog's custom suggestions and `resolve`; a concept's pairs in its cascade | Typecheck and the unit tests pass, with *custom-properties.test.ts* |
| **2. Archive** | `0.1.5` repacked again and installed in la-gram, the workspace and metamodel-studio | The consumers' suites pass on it |
| **3. la-gram** | A pair as a property: listed by name, edited, removed, added from the picker and the fold | la-gram's unit and browser suites pass |

### Renaming a custom property (2026-11-28)

A concept's custom property is renamed by its name, all its values together, on that concept or across the model.
Decisions confirmed on 2026-11-28, on the same unpublished `0.1.5` (KReq 4.11, KD-12).

| Step | Work | Done when |
|---|---|---|
| **1. Kernel** | `customPropertyRename` and `customPropertyRenameInModel` (the changes), `renameCustomProperty`, `renameCustomPropertyInModel` and `customPropertyOwners` | Typecheck and the unit tests pass, with *custom-properties.test.ts* |
| **2. Archive** | `0.1.5` repacked again and installed in la-gram, the workspace and metamodel-studio | The consumers' suites pass on it |
| **3. la-gram** | A custom property's name edited in the Properties tab, *Only here* or *Across the model*, one undoable step | la-gram's unit and browser suites pass |
