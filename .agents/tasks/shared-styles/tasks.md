# Shared styles and a concept's own look

core-vis 0.11 (linked-archi-meta, branch `core-vis-0.11-styles`) adds style sets of named styles a diagram
element's style is based on (`arch-vis:StyleSet`, `inStyleSet`, `usesStyleSet`, `basedOn`) and a model
concept's own look (`arch-vis:conceptStyle`): one for every presentation context and one for each, kept
together for its diagram elements to take; a named style has looks for each context too. la-gram drives the
work; its part is in `la-gram/.agents/specs/la-gram/`. The decisions below are as first taken; the last
checked item says what changed after the maintainer's review.

Decisions (meta's DD-47, recorded here as KD-33):

- `basedOn` is a key of `Appearance`, written with `setAppearance`, so copies, paste and the format painter
  carry it; `APPEARANCE_KEYS` stay the look's values and `STYLE_KEYS` add `basedOn`.
- A node or a link brings what it is drawn from: `basedOnLooks` (the looks its styles are based on) and
  `conceptLooks` (its concept's looks per context). `drawnLook` takes the first value that says it: the
  style for the context, then its base; the style for every context, then its base; the concept's look for
  the context. The notation is under all of it, the caller's.
- A style based on a style that is not there, or not one it may be based on, is detached: the base's
  values written in where it sets none, `basedOn` dropped. Deleting a named style or a concept's look
  detaches what is based on it. A paste keeps `basedOn` only where the target model uses the set or the
  concept drawn has that look.
- Names (DD-41, meta's IRI minting guide): a set `{ns}styleset/{uuid}`, its styles `{set}/style/{uuid}`, a
  concept's look `{concept}/style`, `{concept}/style/{hash}`.

- [x] Vocabulary, `Appearance.basedOn`, `STYLE_KEYS`, `drawnLook`, `detachedLook`
- [x] `style-values.ts`, `concept-styles.ts`, `style-sets.ts`
- [x] View manager: `basedOnLooks`, `conceptLooks`, `ownStyle` basing on a named style, a view's looks go with it
- [x] Cascade, clipboard (follow `basedOn`, keep or detach on paste), placement copy, IRI kinds and parts
- [x] Tests, conformance against core-vis-shapes 0.7.0 (`shared-styles-shapes.test.ts`): 1,002 pass
- [x] KReq 4.16, KD-33, change log; meta's IRI minting guide; version 0.1.7
- [x] After the maintainer's review (2026-12-04): a named style's looks for each context (`{style}/{hash}`, a style
  of its set based on it); a concept's looks drawn only through its saved look (`basedOnContextLooks` in place of
  `conceptLooks`); detaching per diagram element, each context's looks kept (`detachedLooks`); the copy holds a
  base's looks for each context; `styleSetsEditChange` for la-gram's Settings › Styles. 1,012 tests pass
- [ ] Release, once meta's branch is published; then la-gram, Metamodel Studio and the workspace pinned to it
