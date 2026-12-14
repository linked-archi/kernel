/**
 * Viewpoint Manager implementation.
 *
 * Queries arch:Viewpoint instances from the RDF store and determines
 * permitted element/relationship types per viewpoint.
 *
 * ## Which graphs these queries read
 *
 * Viewpoints are metamodel content: ArchiMate 4.0 publishes its 17 of them in
 * `archimate4-viewpoints.ttl`, which `N3MetamodelLoader` loads into the named
 * graph `https://meta.linked.archi/archimate4/viewpoints#`. An unscoped SPARQL
 * pattern sees the default graph only, so it would find none of them — measured
 * against the bundle, `getViewpoints()` returned nothing at all, and 17 once
 * scoped. Both queries
 * therefore go through {@link GraphScope}, which spans the default graph *and*
 * every named graph, so a hand-written viewpoint added graph-less still works.
 *
 * A class the model's own graph declares under a class a viewpoint includes —
 * a specialization, `ex:Microservice rdfs:subClassOf am4:ApplicationComponent` —
 * is on the other side of the model's graph from the viewpoint, where neither
 * run of a scoped query finds it. Those are added by pattern, after the query
 * (KReq 4.17, KD-36).
 *
 * A viewpoint the model keeps itself — a file's own definition, once imported —
 * is the same the other way round: it is stated in the model's graph and names
 * classes of a metamodel's documents. The run over the model's graph finds each
 * class it names and nothing of it: a relationship type came back as an element
 * type, with none of its subclasses. And the application's store answers a
 * metamodel query before a model just opened has reached Oxigraph, so such a
 * viewpoint was not listed at all until it had. What the model's graph states of
 * a viewpoint is therefore read by pattern, which that store answers from its
 * own copy, and the hierarchy under what it names from every graph (KReq 4.25,
 * KD-44).
 */

import { DataFactory } from 'n3';
import type { NamedNode } from '@rdfjs/types';
import type { RdfStore } from '../rdf-engine/interfaces.js';
import { NAMESPACES } from '../rdf-engine/namespaces.js';
import { graphScope, type GraphScope, type SparqlBindings } from '../rdf-engine/graph-scope.js';
import { labelOf, subclassesInModel, superClassesIn } from '../model-manager/model-queries.js';
import { IRI, T, nn } from '../model-manager/vocabulary.js';
import type { ViewpointManager, ViewpointInfo } from './interfaces.js';

/** The default graph: the model. */
const MODEL_GRAPH = DataFactory.defaultGraph() as unknown as NamedNode;

/** What names a viewpoint's concepts, and whether as a relationship type outright (`getPermittedTypes`). */
const NAMING: ReadonlyArray<readonly [NamedNode, boolean]> = [
  [T.includesConcept, false],
  [T.legacyPermitsElement, false],
  [T.legacyPermitsRelationship, true],
];

/**
 * Concrete ViewpointManager backed by SPARQL queries against an RdfStore.
 */
export class SparqlViewpointManager implements ViewpointManager {
  constructor(private store: RdfStore) {}

  /**
   * Every viewpoint: the model's own, in IRI order, then the metamodels'.
   *
   * Each is named as a concept is ({@link labelOf}): its `skos:prefLabel` in
   * the language asked for, else in English or in none, else another; and one
   * with no name by the end of its IRI, so that a view can still be given it and
   * shown as conforming to it (KReq 4.25).
   */
  getViewpoints(preferredLanguage = 'en'): ViewpointInfo[] {
    // One scope for the viewpoint list and every per-viewpoint follow-up, and the model's own classes read once.
    const scope = graphScope(this.store);
    const inModel = subclassesInModel(this.store);

    // The model's own by pattern, not by the query below: see the module doc.
    const iris = this.store
      .getQuads(null, T.rdfType, T.Viewpoint, MODEL_GRAPH)
      .filter((q) => q.subject.termType === 'NamedNode')
      .map((q) => q.subject.value)
      .sort();

    const rows = scope.select(
      (from) => `
      PREFIX rdf:  <${NAMESPACES.rdf}>
      PREFIX arch: <${NAMESPACES.arch}>

      SELECT ?vp
      ${from}
      WHERE {
        ?vp rdf:type arch:Viewpoint .
      }
    `,
    );
    for (const row of rows) {
      const term = row['vp'];
      // A viewpoint is named by an IRI: a view conforms to it by naming it.
      if (term && 'termType' in term && term.termType === 'NamedNode') iris.push(term.value);
    }

    const viewpoints: ViewpointInfo[] = [];
    const seen = new Set<string>();

    for (const iri of iris) {
      if (seen.has(iri)) continue;
      seen.add(iri);

      const permitted = this.getPermittedTypes(iri, scope, inModel);
      viewpoints.push({
        iri,
        label: labelOf(this.store, iri, preferredLanguage),
        permittedElements: permitted.elements,
        permittedRelationships: permitted.relationships,
      });
    }

    return viewpoints;
  }

  /**
   * Concepts a viewpoint names.
   *
   * Published viewpoints use `arch:includesConcept`, whose `rdfs:range` is
   * `arch:ModelConcept` — one predicate for elements and relationship types
   * alike. Verified against `archimate4-viewpoints.ttl`, where all 17 viewpoints
   * use it and `arch:permitsElement` / `arch:permitsRelationship` never appear.
   * Those two are still read so older or hand-written data keeps working.
   *
   * `arch:includesConcept` does not say which kind a concept is, so its class
   * does: a subclass of `arch:QualifiedRelationship` is reported under
   * `relationships`, anything else under `elements`. ArchiMate 4.0's viewpoints
   * name element types only, so theirs come back with no relationships — which
   * the palette reads as "any the metamodel permits between them".
   *
   * A viewpoint that names a class includes its subclasses (`rdfs:subClassOf*`):
   * one naming `c4:Container` offers `c4:Database`, one naming `am4:Access` its
   * kinds of access, and a class an extension adds under an ArchiMate element
   * appears wherever that element does. The named classes come first, and a
   * class the model's own graph declares under any of them last (module doc).
   *
   * What the model's graph states of the viewpoint is read by pattern, with the
   * classes under what it names from the metamodels' documents, and held to the
   * same rules (module doc; KReq 4.25, KD-44).
   *
   * @param scope Dataset to query. Supplied by {@link getViewpoints} so the
   *   named-graph list is enumerated once per listing rather than per viewpoint;
   *   omit it and one is built here.
   * @param inModel The model's own classes by superclass (`subclassesInModel`),
   *   supplied likewise; read here when omitted.
   */
  getPermittedTypes(
    viewpointIri: string,
    scope: GraphScope = graphScope(this.store),
    inModel: ReadonlyMap<string, readonly string[]> = subclassesInModel(this.store),
  ): { elements: string[]; relationships: string[] } {
    // What the model's graph says the viewpoint names. The query's run over that graph finds each of these classes
    // and nothing of it, so its rows for them are left out and they are read whole below.
    const viewpoint = nn(viewpointIri);
    const stated: Array<{ named: string; asRelationship: boolean }> = [];
    for (const [predicate, asRelationship] of NAMING) {
      for (const q of this.store.getQuads(viewpoint, predicate, null, MODEL_GRAPH)) {
        if (q.object.termType === 'NamedNode') stated.push({ named: q.object.value, asRelationship });
      }
    }
    const statedNames = new Set(stated.map((s) => s.named));

    const rows = scope.select(
      (from) => `
      PREFIX arch: <${NAMESPACES.arch}>
      PREFIX rdfs: <${NAMESPACES.rdfs}>

      SELECT ?concept ?relationshipClass ?named
      ${from}
      WHERE {
        {
          { <${viewpointIri}> arch:includesConcept ?named . }
          UNION
          { <${viewpointIri}> arch:permitsElement ?named . }
          ?concept rdfs:subClassOf* ?named .
          OPTIONAL {
            ?concept rdfs:subClassOf+ arch:QualifiedRelationship .
            BIND(true AS ?relationshipClass)
          }
        } UNION {
          <${viewpointIri}> arch:permitsRelationship ?named .
          ?concept rdfs:subClassOf* ?named .
          BIND(true AS ?relationshipClass)
        }
      }
    `,
    );
    const found: Array<{ concept: string; relationship: boolean; subclass: boolean }> = [];
    for (const row of rows) {
      const concept = row['concept']?.value;
      if (!concept || statedNames.has(row['named']?.value ?? '')) continue;
      found.push({ concept, relationship: Boolean(row['relationshipClass']), subclass: isSubclassRow(row) });
    }

    // Each class the model's graph names, with the classes the metamodels' documents declare under it, nearest
    // first and of one class in IRI order. A class is a relationship type where it was named as one outright or is
    // under `arch:QualifiedRelationship`, as the query's `rdfs:subClassOf+` has it — over every graph, a model's own
    // relationship type having its parent in a metamodel's (KD-36).
    const relationshipClass = new Map<string, boolean>();
    const isRelationshipClass = (classIri: string): boolean => {
      let known = relationshipClass.get(classIri);
      if (known === undefined) {
        known = superClassesIn(this.store, classIri).slice(1).includes(IRI.QualifiedRelationship);
        relationshipClass.set(classIri, known);
      }
      return known;
    };
    for (const { named, asRelationship } of stated) {
      const classes = [named];
      for (let i = 0; i < classes.length; i++) {
        const below = this.store
          .getQuads(null, T.subClassOf, nn(classes[i]))
          // The model's own classes come last, for every viewpoint alike (below).
          .filter((q) => q.graph.termType !== 'DefaultGraph' && q.subject.termType === 'NamedNode')
          .map((q) => q.subject.value)
          .sort();
        for (const classIri of below) if (!classes.includes(classIri)) classes.push(classIri);
      }
      for (const concept of classes) {
        found.push({ concept, relationship: asRelationship || isRelationshipClass(concept), subclass: concept !== named });
      }
    }

    // Named classes before their subclasses, so the list reads as the viewpoint
    // states it.
    found.sort((a, b) => Number(a.subclass) - Number(b.subclass));

    const elements: string[] = [];
    const relationships: string[] = [];

    // The two passes overlap when the same triple sits in both the default graph
    // and a named graph, so membership is checked before appending.
    for (const { concept, relationship } of found) {
      const into = relationship ? relationships : elements;
      if (!into.includes(concept)) into.push(concept);
    }

    // The model's own classes under what the viewpoint includes: of the kind their parent is. A list visits what
    // is added to it, so a specialization of a specialization follows.
    if (inModel.size > 0) {
      for (const list of [elements, relationships]) {
        for (let i = 0; i < list.length; i++) {
          for (const own of inModel.get(list[i]) ?? []) {
            if (!elements.includes(own) && !relationships.includes(own)) list.push(own);
          }
        }
      }
    }

    return { elements, relationships };
  }
}

/** A row a subclass of a named class contributed, rather than the named class itself. */
function isSubclassRow(row: SparqlBindings): boolean {
  const named = row['named']?.value;
  return row['concept']?.value !== named;
}
