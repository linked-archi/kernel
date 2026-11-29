/**
 * How many concepts may be at each end of a relationship (core 0.8.0, linked-archi-meta's DD-46):
 * `arch:sourceMultiplicity` and `arch:targetMultiplicity` on the relationship resource, a plain string in the common
 * notation — `1`, `*`, `0..1`, `1..*`. A language whose specification defines multiplicity says so with its own
 * properties, subproperties of the core's (`am4:sourceMultiplicity`, `uml:targetMultiplicity`), so a relationship's
 * multiplicity is read under the core's properties and every property the loaded metamodels declare a subproperty of
 * them, at any depth (KD-18). Nothing is inferred into the model: the subproperties are read from the metamodels'
 * graphs, the values from the model's.
 *
 * The source multiplicity is the multiplicity at the source end: on a relationship from A to B, how many A one B may
 * be related to.
 */

import type { RdfStore } from '../rdf-engine/interfaces.js';
import { IRI, T, nn } from './vocabulary.js';

/** A relationship's multiplicity at each end, as written; an end without one is absent. */
export interface Multiplicity {
  source?: string;
  target?: string;
}

/** The properties a multiplicity is read under, for each end. */
export interface MultiplicityProperties {
  source: ReadonlySet<string>;
  target: ReadonlySet<string>;
}

/** `property` and every property declared a subproperty of it, at any depth, in any graph. */
function withSubproperties(store: RdfStore, property: string): Set<string> {
  const found = new Set([property]);
  const pending = [property];
  while (pending.length > 0) {
    const next = pending.pop()!;
    for (const q of store.getQuads(null, T.subPropertyOf, nn(next))) {
      if (q.subject.termType !== 'NamedNode' || found.has(q.subject.value)) continue;
      found.add(q.subject.value);
      pending.push(q.subject.value);
    }
  }
  return found;
}

/** The core's multiplicity properties and the loaded metamodels' subproperties of them (KD-18). */
export function multiplicityProperties(store: RdfStore): MultiplicityProperties {
  return {
    source: withSubproperties(store, IRI.sourceMultiplicity),
    target: withSubproperties(store, IRI.targetMultiplicity),
  };
}

/**
 * A relationship's multiplicity at each end, from the model. One value at an end is the multiplicity; more than one —
 * which the core's shape reports — are all given, each once, in order and separated by commas, so that what is drawn
 * is what the model says. A value is a literal; anything else is not a multiplicity and is left out.
 */
export function multiplicityOf(
  store: RdfStore,
  relationshipIri: string,
  properties: MultiplicityProperties = multiplicityProperties(store),
): Multiplicity {
  const source = new Set<string>();
  const target = new Set<string>();
  for (const q of store.getQuads(nn(relationshipIri), null, null)) {
    if (q.graph.termType !== 'DefaultGraph' || q.object.termType !== 'Literal') continue;
    if (properties.source.has(q.predicate.value)) source.add(q.object.value);
    if (properties.target.has(q.predicate.value)) target.add(q.object.value);
  }
  const written = (values: Set<string>) => [...values].sort().join(', ');
  return {
    ...(source.size > 0 ? { source: written(source) } : {}),
    ...(target.size > 0 ? { target: written(target) } : {}),
  };
}
