import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DataFactory, Parser } from 'n3';
import type { Quad } from '@rdfjs/types';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { OxigraphRdfStore } from '../../rdf-engine/rdf-store.js';
import { NAMESPACES } from '../../rdf-engine/namespaces.js';
import { typeClosure } from '../model-queries.js';
import { PropertyCatalog } from '../property-catalog.js';
import { T, nn } from '../vocabulary.js';

/**
 * What the bundled core says of a metamodel's classes and predicates is no property to add to a concept (la-gram's
 * Req 3.6: never a metamodel-authoring term; KReq 4.8). The core declares each of these terms an annotation property
 * with no domain, and that is how the catalog offers a property for every concept, so the catalog has to name them:
 * `arch:undirected` (core 0.9.0), which says of a relationship class that its relationships have no direction, was
 * offered for every element and relationship until it did.
 */
const ARCH = NAMESPACES.arch;
const EX = 'https://example.org/lang#';
const M = 'https://example.org/model/';

/** The core's terms for a class or a predicate of a metamodel, each declared with no domain. */
const AUTHORING_TERMS = ['isAbstractClass', 'undirected', 'domainIncludes', 'rangeIncludes'];

const MODEL = `
@prefix ex: <${EX}> .
@prefix m: <${M}> .
@prefix arch: <${ARCH}> .
@prefix rdfs: <${NAMESPACES.rdfs}> .

<https://example.org/lang> {
  ex:Component rdfs:subClassOf arch:Element .
}

m:a a ex:Component .
m:b a ex:Component .
m:r a arch:Association ; arch:source m:a ; arch:target m:b .
`;

let store: OxigraphRdfStore;
let catalog: PropertyCatalog;

beforeAll(async () => {
  store = await OxigraphRdfStore.create();
  // The core as it is bundled, in a graph of its own, as a loaded vocabulary is.
  const core = readFileSync(fileURLToPath(new URL('../../../assets/core/core-onto.ttl', import.meta.url)), 'utf8');
  const graph = DataFactory.namedNode(ARCH);
  store.addQuads(
    new Parser().parse(core).map((q) => DataFactory.quad(q.subject, q.predicate, q.object, graph)) as unknown as Quad[],
  );
  store.addQuads(new Parser({ format: 'TriG' }).parse(MODEL) as unknown as Quad[]);
  const closure = typeClosure(store);
  catalog = new PropertyCatalog(store, {
    closure: () => closure,
    prefixes: () => ({ arch: ARCH, ex: EX, m: M }),
    modelNamespace: () => M,
  });
});
afterAll(() => store.dispose());

describe('PropertyCatalog.suggest — the bundled core’s terms for a metamodel (KReq 4.8)', () => {
  const CONCEPTS = [`${M}a`, `${M}r`];

  it.each(AUTHORING_TERMS)('does not offer arch:%s, for an element or for a relationship', (term) => {
    // Declared the way that offers a property for every concept: an annotation property, with no domain.
    const property = nn(ARCH + term);
    expect(store.getQuads(property, T.rdfType, nn(`${NAMESPACES.owl}AnnotationProperty`)).length).toBeGreaterThan(0);
    for (const domain of [`${NAMESPACES.rdfs}domain`, `${ARCH}domainIncludes`]) {
      expect(store.getQuads(property, nn(domain))).toHaveLength(0);
    }
    for (const concept of CONCEPTS) {
      expect(catalog.suggest(concept).map((s) => s.iri)).not.toContain(ARCH + term);
    }
  });

  it('offers what the core declares the same way for a concept: arch:rationale', () => {
    for (const concept of CONCEPTS) {
      expect(catalog.suggest(concept).find((s) => s.iri === `${ARCH}rationale`)?.group).toBe('more');
    }
  });
});
