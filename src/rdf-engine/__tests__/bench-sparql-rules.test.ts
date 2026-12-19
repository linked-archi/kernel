/**
 * No bundled SPARQL-based rule takes long on a large model (la-gram's LM-3): the benchmark's generated model of
 * 300 000 triples, half of each view's nodes drawn inside a container (`--nesting 0.5`), and each view annotated in
 * one of two overlays, with a style of the overlay laid over a tenth of its nodes and lines (`--overlays 0.1`, 18 000
 * triples more; core-vis 0.13) — in ArchiMate 4.0, and the same in ArchiMate 3.2 — held as the validation worker's
 * Oxigraph copy holds it: the model in the default graph, every metamodel graph beside it, read as one (KD-29). Each
 * constraint runs alone, as `SparqlRunner` runs it for a whole validation, timed by `lastTimings` (KD-30), and the
 * times are printed, slowest first.
 *
 * Measured (2026-12-02): the 44 rules for 4.0 take 12 s together, the slowest
 * `CapabilityWithoutBehaviorRealizationShape` 4.9 s; the 46 for 3.2 take 15 s, the same rule the slowest at 4.3 s.
 * On `0.1.5`'s assets the test fails: for 4.0, core-vis-shapes 0.6.0's `NestedNodeShape` takes 269 s and the
 * principle shapes' `TechnologyServingBusinessDirectlyShape` 20 s; for 3.2, the `SinglePointOfFailureShape` of then
 * crashes the test's worker. A client's model of 365 000 triples, whose 5 213 nested nodes no benchmark had, showed
 * the first.
 *
 * Measured with the overlays (2026-12-19): the 58 rules for 4.0 take 7 s together and the 60 for 3.2 take 9 s, the
 * slowest still `CapabilityWithoutBehaviorRealizationShape` at 4.5 s; no overlay rule takes more than 21 ms. On
 * core-vis-shapes 0.9.0 as first written the test fails: `OverlayLineShape` takes 76 s and `OverlayNestingShape`
 * 10.5 s, each starting a branch from every overlay's members, which Oxigraph then reads for each line or node. A
 * model without overlays showed neither, as a model without nesting had not shown `NestedNodeShape`.
 *
 * The limit leaves room for a slower machine and still catches a rule that grows with the square of the
 * model. Like the other timing tests, this runs locally (`npm test`), not on CI, where a shared runner's time varies
 * with its neighbours'.
 */

import { describe, it, expect } from 'vitest';
import * as oxigraph from 'oxigraph';
import type { Quad, Term } from '@rdfjs/types';
import { OxigraphRdfStore, toOxQuad } from '../rdf-store.js';
import { N3TtlParser } from '../ttl-parser.js';
import { nTriples, splitForNativeLoad } from '../native-load.js';
import { SparqlRunner, sparqlConstraintsOf } from '../sparql-constraints.js';
import { BundledAssetSource } from '../../metamodel-manager/asset-sources.js';
import { N3MetamodelLoader } from '../../metamodel-manager/metamodel-loader.js';
import { nn } from '../../model-manager/vocabulary.js';
// @ts-expect-error — the benchmark generator is a plain script
import { generateModel } from '../../../scripts/bench-model.mjs';

const TRIPLES = 300_000;
const NESTING = 0.5;
const OVERLAYS = 0.1;
/** Milliseconds a rule may take on the model (LM-3). */
const LIMIT_MS = 10_000;
/** Any named graph will do: the queries read every graph as the default one, as the worker's do. */
const CONTEXT = oxigraph.namedNode('urn:la-gram:sparql-context');

interface Timed {
  shape: string;
  ms: number;
  failed?: string;
}

/** Each bundled SPARQL-based constraint of `metamodel`, with the core's, timed alone on the generated model. */
async function timeRules(metamodel: 'archimate4' | 'archimate3', language: '4.0' | '3.2'): Promise<{ times: Timed[]; nested: number; overlaid: number; highlights: number }> {
  const store = await OxigraphRdfStore.create();
  const data = new oxigraph.Store();
  try {
    const loader = new N3MetamodelLoader(new N3TtlParser(), store, new BundledAssetSource());
    const core = await loader.loadCoreAssets();
    const loaded = await loader.loadBundledMetamodel(metamodel);
    const graphs = [...new Set([...(core.coreShapes ?? []), ...(loaded.graphsByRole.shapes ?? [])])];
    const { constraints } = sparqlConstraintsOf(graphs.flatMap((g) => store.getQuads(null, null, null, nn(g))));
    expect(constraints.map((c) => c.shape)).toContain('https://meta.linked.archi/core-vis-shapes#NestedNodeShape');
    expect(constraints.map((c) => c.shape)).toContain('https://meta.linked.archi/core-vis-shapes#OverlayLineShape');

    const model = generateModel({ triples: TRIPLES, seed: 1, language, nesting: NESTING, overlays: OVERLAYS }) as {
      text: string;
      nested: number;
      overlaid: number;
      highlights: number;
    };
    data.load(model.text, { format: 'text/turtle', no_transaction: true });
    const context: Quad[] = store.getQuads().filter((q) => q.graph.termType !== 'DefaultGraph');
    const { native, oneByOne } = splitForNativeLoad(context);
    data.load(nTriples(native), { format: 'application/n-triples', no_transaction: true, to_graph_name: CONTEXT });
    for (const q of oneByOne) {
      const ox = toOxQuad(q);
      data.add(oxigraph.quad(ox.subject, ox.predicate, ox.object, CONTEXT));
    }

    const select = { select: (query: string) => data.query(query, { use_default_graph_as_union: true }) as Array<Map<string, Term>> };
    const times = constraints.map((constraint): Timed => {
      const runner = new SparqlRunner([constraint], select);
      runner.run();
      const failed = [...runner.failures.values()][0];
      return { shape: constraint.shape, ms: Math.round(runner.lastTimings[0]?.ms ?? 0), ...(failed ? { failed } : {}) };
    });
    times.sort((a, b) => b.ms - a.ms);
    console.log(
      `ArchiMate ${language}, ${TRIPLES} triples, ${model.nested} nested nodes, ${model.overlaid} nodes and lines in an overlay, ` +
        `${model.highlights} highlights — ${times.length} SPARQL-based rules, ` +
        `${times.reduce((sum, t) => sum + t.ms, 0)} ms:\n` +
        times.map((t) => `  ${String(t.ms).padStart(6)} ms  ${t.shape}${t.failed ? `  FAILED: ${t.failed}` : ''}`).join('\n'),
    );
    return { times, nested: model.nested, overlaid: model.overlaid, highlights: model.highlights };
  } finally {
    (data as { free?(): void }).free?.();
    store.dispose();
  }
}

describe('the bundled SPARQL-based rules on a large model with nesting and overlays', () => {
  for (const [metamodel, language] of [
    ['archimate4', '4.0'],
    ['archimate3', '3.2'],
  ] as const) {
    it(`each runs on ${TRIPLES.toLocaleString('en')} triples of ArchiMate ${language} within ${LIMIT_MS} ms`, async () => {
      const { times, nested, overlaid, highlights } = await timeRules(metamodel, language);
      expect(nested).toBeGreaterThan(4000);
      // Something for the overlay rules to read: a rule about what a model lacks is never slow.
      expect(overlaid).toBeGreaterThan(1000);
      expect(highlights).toBeGreaterThan(2000);
      // A rule the engine refused would not have been timed.
      expect(times.filter((t) => t.failed)).toEqual([]);
      expect(times.filter((t) => t.ms > LIMIT_MS).map((t) => `${t.shape} ${t.ms} ms`)).toEqual([]);
    }, 600_000);
  }
});
