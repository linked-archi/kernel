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
