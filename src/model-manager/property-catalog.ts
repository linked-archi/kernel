/**
 * Which properties to offer when adding one to a concept, and how to read
 * what the modeller types instead.
 *
 * Offering every property the loaded vocabularies declare is too much, and
 * mostly wrong: the core-vis ontology alone brings the diagram geometry
 * (`bounds-x`, `point-y`) and the notation styling (`fillColor`), the core
 * ontology brings the metamodel-authoring annotations (`unqualifiedForm`) and
 * the deliverable-template machinery. The vocabularies say where each property
 * applies (`rdfs:domain`), so the catalog uses that:
 *
 * | group           | what                                                        |
 * |-----------------|-------------------------------------------------------------|
 * | `type`          | properties whose domain — or a SHACL shape — covers the concept's type |
 * |                 | (a link by `rdfs:domain` or `arch:domainIncludes` more particular than `arch:Element`) |
 * | `model`         | properties the model already uses (custom ones included)    |
 * | `documentation` | SKOS / Dublin Core / PROV documentation properties          |
 * | `more`          | the rest that may apply: no declared domain                 |
 *
 * A link — an object property — that a loaded relationship class draws is not
 * offered: its `arch:unqualifiedForm`, the inverse a vocabulary declares of one
 * (`ap:taskOfActivity`, of the drawn `ap:hasTask`), and a qualified predicate,
 * which leads to a relationship resource. Those are made on the canvas, where a
 * link is a line with a resource behind it, not a value typed here. Nor is a link
 * whose domain is any element (`arch:Element`, `arch:ModelConcept`, `owl:Thing`):
 * core's are metamodel authoring and notation (`arch:templateResource`,
 * `arch:prefVisNotation`), and the rest can be typed.
 *
 * An attribute — a datatype or annotation property — applies by `rdfs:domain`
 * or by the classes its vocabulary says it is for (`arch:domainIncludes`):
 * ArchiMate 4.0's `am4:sourceMultiplicity`, for its relationships. Of a property
 * and a subproperty of it that both apply to the type, the subproperty alone is
 * offered for it — the language's narrower term, not the core's
 * `arch:sourceMultiplicity` — the broader one still under *Used in this model*
 * when the model uses it (KD-19).
 *
 * A property the model declares itself, in its own graph — an attribute of one
 * of its profiles (KReq 4.17, KD-36) — is offered as a loaded vocabulary's is:
 * by its domain, for the profile's class and the classes under it.
 *
 * A property whose domain is some other class is not offered — it does not
 * apply — nor is one its vocabulary deprecates (`owl:deprecated true`, as
 * ArchiMate's `accessType`, replaced by the kinds of access); both can still be
 * typed. Anything can be typed: a CURIE with a known prefix is expanded, a full
 * IRI is taken as it is, and anything else is the name of a custom property, as
 * typed ({@link resolve}).
 *
 * A custom property is a name and a value no vocabulary declares, a
 * `schema:PropertyValue` pair as the converters write one (`custom-properties.ts`,
 * KD-12). The model's are offered by name under *Used in this model*: `iri` is
 * `schema:additionalProperty` and `customName` the name, counted and with values
 * as any other. The pairs' own `schema:name` and `schema:value` are not offered.
 * A property the model defines for its custom properties — one of its own that no
 * class has, as an exchange file's property definition of no profile is kept — is
 * offered by name with them, whether a concept has it or not, and marked `defined`
 * (KReq 4.27, KD-47).
 *
 * Each suggestion also says how the model and the metamodel stand on it (KD-9):
 * `usage`, how many of the model's concepts of the concept's type have it (the
 * concept itself among them); `values`, what they have, the most used first, so
 * that what a team fills in on every Application Component can be picked on the
 * next one; and `required`, a SHACL shape for the type asks for at least one
 * value (`sh:minCount`). Within a group, suggestions are sorted by the prefixed name
 * they are shown with, then by name ({@link compareProperties}, KD-10).
 *
 * A value typed for a property no shape constrains takes the datatype its
 * vocabulary declares as its range ({@link PropertyCatalog.datatypeOf}): core's
 * `isAbstract` is an `xsd:boolean`.
 */

import { DataFactory, type Store as N3Store } from 'n3';
import type { NamedNode, Quad, Term } from '@rdfjs/types';
import type { PrefixMap, RdfStore } from '../rdf-engine/interfaces.js';
import { NAMESPACES } from '../rdf-engine/namespaces.js';
import type { TypeClosure } from './model-queries.js';
import { modelQuads } from './model-queries.js';
import {
  CUSTOM_PROPERTY,
  PAIR_NAME,
  PAIR_VALUE,
  definedCustomPropertiesIn,
  isCustomPropertyValuePart,
  type DefinedCustomProperty,
} from './custom-properties.js';
import { IRI, T, conceptTypeAmong, humanize, localName, nn, sentenceCase } from './vocabulary.js';

/** Where a suggestion is listed. */
export type PropertyGroup = 'type' | 'model' | 'documentation' | 'more';

/** A property offered for adding. */
export interface PropertySuggestion {
  iri: string;
  /** What the modeller reads: the vocabulary's label, or the local name in words. */
  label: string;
  /** The IRI as a prefixed name when a prefix covers it, else the IRI. */
  curie: string;
  group: PropertyGroup;
  /** The group's heading (`For Business Actor`, `Used in this model`, …). */
  groupLabel: string;
  /** The vocabulary's definition, when it has one. */
  description?: string;
  /**
   * How many of the model's concepts of this concept's type have the property:
   * `count` of the `of` concepts of the type, this one included. Absent when none has.
   */
  usage?: PropertyUsage;
  /**
   * The values the model's concepts of this concept's type have, the most used first, then by value; at most
   * {@link MAX_PROPOSED_VALUES}. Given with `usage`, and absent as it is — but for a property from outside that no
   * concept of the type has ({@link outside}), whose values are the model's concepts', counted over the model
   * ({@link valuesInModel}).
   */
  values?: ProposedValue[];
  /** `values` are counted over the model's concepts, not the type's (KD-13): no concept of the type has the property. */
  valuesInModel?: true;
  /** A SHACL shape for the concept's type asks for at least one value (`sh:minCount` 1 or more). */
  required?: true;
  /** A custom property (KD-12): its name, as written. `iri` is then `schema:additionalProperty`. */
  customName?: string;
  /**
   * A custom property the model defines (KReq 4.27, KD-47): a property of the model's own that no class has is called
   * `customName`. Offered whether a concept has it or not; added, it says the definition's identifier
   * (`definedPropertyId`).
   */
  defined?: true;
  /**
   * Offered because the model uses it, from a vocabulary that is not loaded (KD-13): no loaded vocabulary declares it,
   * it is not in the model's namespace, and it is no documentation property. Without a declared domain it may apply to
   * any concept, so a consumer may suggest it for every type, not only where others of the type have it.
   */
  outside?: true;
}

/** How many concepts of a type have a property (see {@link PropertySuggestion.usage}). */
export interface PropertyUsage {
  count: number;
  of: number;
  /**
   * The type counted over, by name, when it is not the concept's own (KD-14): a Microservice — a kind of Application
   * Component — is counted among the Application Components.
   */
  over?: string;
}

/** A value the model's concepts of a type have for a property (see {@link PropertySuggestion.values}). */
export interface ProposedValue {
  /** A literal's text, or an IRI. */
  value: string;
  /** The value is an IRI — a link — not text. */
  isIri?: true;
  /** A literal's datatype, when it is not a plain string (`xsd:string`) or text in a language. */
  datatype?: string;
  /** A literal's language. */
  language?: string;
  /** How many of the type's concepts have it. */
  count: number;
}

/** The most values a suggestion proposes: a property whose values are all different proposes few that help. */
export const MAX_PROPOSED_VALUES = 50;

/**
 * From how many concepts on, values no two of them share are not proposed (KD-16): each says what one concept is — a
 * cost, an identifier, an address — and helps no one pick the next. Below it, a few values are proposed whatever they
 * are.
 */
export const IDENTIFYING_VALUES = 5;

/** What {@link PropertyCatalog.resolve} makes of typed text. */
export interface ResolvedProperty {
  iri: string;
  curie: string;
  label: string;
  /** A custom property's name, as typed (KD-12); `iri` is then `schema:additionalProperty`. */
  customName?: string;
}

/**
 * Documentation properties, offered for anything. Not `skos:definition` — the
 * panel always lists it under the name — nor `dcterms:description`, which says
 * the same again.
 */
export const DOCUMENTATION_PROPERTIES = [
  NAMESPACES.skos + 'altLabel',
  NAMESPACES.skos + 'note',
  NAMESPACES.skos + 'scopeNote',
  NAMESPACES.skos + 'example',
  NAMESPACES.dcterms + 'source',
  NAMESPACES.dcterms + 'creator',
  NAMESPACES.dcterms + 'created',
  NAMESPACES.rdfs + 'comment',
  NAMESPACES.rdfs + 'seeAlso',
];

/**
 * Never offered: what the tool writes itself (type, membership, the ends of a
 * relationship, conformance, the model's namespace), the name and the
 * definition (always listed in the panel), and the annotations that describe
 * classes, not model concepts.
 */
const NOT_OFFERED = new Set([
  IRI.rdfType,
  IRI.prefLabel,
  IRI.definition,
  IRI.inModel,
  IRI.inView,
  IRI.source,
  IRI.target,
  IRI.modelConformsToMetamodel,
  IRI.viewConformsToViewpoint,
  IRI.dctermsModified,
  IRI.unqualifiedForm,
  NAMESPACES.arch + 'domainIncludes',
  NAMESPACES.arch + 'rangeIncludes',
  NAMESPACES.arch + 'isAbstractClass',
  NAMESPACES.arch + 'undirected',
  NAMESPACES.vann + 'preferredNamespacePrefix',
  NAMESPACES.vann + 'preferredNamespaceUri',
]);

/** Documentation properties whose values are things — another concept, a page — rather than text. */
const LINKING_PROPERTIES = new Set([
  NAMESPACES.rdfs + 'seeAlso',
  NAMESPACES.prov + 'wasDerivedFrom',
  NAMESPACES.dcterms + 'source',
  NAMESPACES.dcterms + 'relation',
  NAMESPACES.dcterms + 'references',
]);

/** Ranges that are text, not things. */
const LITERAL_RANGES = new Set([
  NAMESPACES.rdfs + 'Literal',
  NAMESPACES.rdf + 'langString',
  NAMESPACES.rdf + 'HTML',
  NAMESPACES.rdf + 'PlainLiteral',
]);

/**
 * Namespaces whose properties are never offered: diagram geometry and notation; and provenance, which la-gram
 * and the converters record and the panel shows read-only (Req 9.16).
 */
const NOT_OFFERED_NAMESPACES = [NAMESPACES['arch-vis'], NAMESPACES.sh, NAMESPACES.owl, NAMESPACES.prov];

const GROUP_ORDER: PropertyGroup[] = ['type', 'model', 'documentation', 'more'];

/** What a vocabulary declares a property as: an attribute (its values text), or a link. */
const PROPERTY_KINDS = {
  attributes: [NAMESPACES.owl + 'DatatypeProperty', NAMESPACES.owl + 'AnnotationProperty'],
  all: new Set([NAMESPACES.owl + 'DatatypeProperty', NAMESPACES.owl + 'AnnotationProperty', NAMESPACES.owl + 'ObjectProperty']),
};

/** What the catalog reads from its surroundings, current at each call. */
export interface PropertyCatalogContext {
  /** Superclasses (and the class itself) of a class. */
  closure: () => TypeClosure;
  /** Prefixes for CURIEs, the model's own included. */
  prefixes: () => PrefixMap;
  /** Where a typed plain name is minted: the model's namespace. */
  modelNamespace: () => string;
}

/**
 * What {@link PropertyCatalog.suggest} reads of the model whole (KD-22): which resources are the model, provenance
 * records and custom property pairs, the pairs' owners and names, and how the model uses each property that may be
 * offered. Read again after a change to the model, else kept.
 */
interface ModelFacts {
  /** The model resources (`arch:Model`): what they say is the tool's metadata, no property to offer. */
  models: Set<string>;
  /** Provenance records — the edits, the tool and the user (`prov:Activity`, `prov:SoftwareAgent`, `prov:Person`). */
  records: Set<string>;
  /**
   * Custom property pairs (KD-12), each linked to by `schema:additionalProperty`, and the parts that hold a value of
   * one (KD-43): what they say is their custom property's, not a property to offer.
   */
  pairs: Set<string>;
  /** Each pair's concepts, the model resources left out. */
  pairOwners: Map<string, string[]>;
  /** Each pair's name, the first one it has, for the pairs a concept has. */
  pairNames: Map<string, string>;
  /** The properties the model defines for its custom properties (KReq 4.27), by identifier. */
  defined: DefinedCustomProperty[];
  /** The types the model's resources have. */
  types: string[];
  /**
   * How the model's concepts — not the model resources, the pairs or the records — use each property that may be
   * offered: with text, with an IRI, with anything.
   */
  uses: Map<string, { literal: boolean; iri: boolean; any: boolean }>;
}

/** The model's triples by pattern, and what is in it. */
interface ModelReader {
  quads(subject: Term | null, predicate: Term | null, object: Term | null): Iterable<Quad>;
  predicates(): string[];
  types(): string[];
}

/** The catalog of properties for the add-property picker. */
export class PropertyCatalog {
  /** What was read of the model whole, while it is current ({@link ModelFacts}). */
  private facts: ModelFacts | null = null;
  /** Whether the store tells of every write, so that what was read can be kept until one (KD-22). */
  private readonly keepsFacts: boolean;

  constructor(
    private readonly store: RdfStore,
    private readonly context: PropertyCatalogContext,
  ) {
    const observed = store as RdfStore & { onEveryWrite?(listener: () => void): unknown };
    this.keepsFacts = typeof observed.onEveryWrite === 'function';
    if (this.keepsFacts) {
      observed.onEveryWrite!(() => {
        this.facts = null;
      });
    }
  }

  /** The properties to offer for a concept, grouped and sorted (see the module doc). */
  suggest(subjectIri: string): PropertySuggestion[] {
    const store = this.store;
    const prefixes = this.context.prefixes();
    const types = store
      .getQuads(nn(subjectIri), T.rdfType)
      .filter((q) => q.graph.termType === 'DefaultGraph')
      .map((q) => q.object.value);
    const closure = this.context.closure();
    const applicable = new Set(types.flatMap((t) => closure(t)));
    // The heading names the concept's type as the model's list does, never a class beside it (KReq 4.20, KD-38).
    const typeIri = conceptTypeAmong(types, closure);
    const typeLabel = typeIri ? this.labelOf(typeIri) : 'this concept';

    const groupOf = new Map<string, PropertyGroup>();
    const deprecated = (iri: string) =>
      store.getQuads(nn(iri), nn(NAMESPACES.owl + 'deprecated')).some((q) => q.object.value === 'true');
    const offer = (iri: string, group: PropertyGroup) => {
      if (!offerable(iri) || deprecated(iri)) return;
      const current = groupOf.get(iri);
      if (!current || GROUP_ORDER.indexOf(group) < GROUP_ORDER.indexOf(current)) groupOf.set(iri, group);
    };

    // Declared in a vocabulary: by domain.
    const objectProperties = new Set(
      store.getQuads(null, T.rdfType, nn(NAMESPACES.owl + 'ObjectProperty')).map((q) => q.subject.value),
    );
    // Links: by domain too, except what a relationship class draws (see the module doc).
    const drawn = new Set<string>();
    for (const q of store.getQuads(null, T.unqualifiedForm, null)) {
      drawn.add(q.object.value);
      // The qualified predicate names the form too: it leads to the resource.
      if (objectProperties.has(q.subject.value)) drawn.add(q.subject.value);
    }
    for (const q of store.getQuads(null, nn(NAMESPACES.owl + 'inverseOf'), null)) {
      if (drawn.has(q.object.value)) drawn.add(q.subject.value);
      else if (drawn.has(q.subject.value)) drawn.add(q.object.value);
    }
    const anyElement = new Set([IRI.Element, IRI.ModelConcept, NAMESPACES.owl + 'Thing']);
    for (const iri of objectProperties) {
      if (drawn.has(iri)) continue;
      const domains = [
        ...store.getQuads(nn(iri), nn(NAMESPACES.rdfs + 'domain')),
        ...store.getQuads(nn(iri), nn(NAMESPACES.arch + 'domainIncludes')),
      ].map((d) => d.object.value);
      if (domains.some((d) => applicable.has(d) && !anyElement.has(d))) offer(iri, 'type');
    }

    // Attributes: by domain, or by the classes a vocabulary says they are for (`arch:domainIncludes`, KD-19) — a
    // language's own attributes say where they apply so, as ArchiMate 4.0's `am4:sourceMultiplicity` does. Whichever
    // graph declares them: a loaded vocabulary's, or the model's own for a profile of its own (KD-36).
    for (const kind of PROPERTY_KINDS.attributes) {
      for (const q of store.getQuads(null, T.rdfType, nn(kind))) {
        if (q.subject.termType !== 'NamedNode') continue;
        const domains = [
          ...store.getQuads(q.subject as NamedNode, nn(NAMESPACES.rdfs + 'domain')),
          ...store.getQuads(q.subject as NamedNode, nn(NAMESPACES.arch + 'domainIncludes')),
        ].map((d) => d.object.value);
        if (domains.length === 0) offer(q.subject.value, 'more');
        else if (domains.some((d) => applicable.has(d))) offer(q.subject.value, 'type');
      }
    }

    // Constrained by a shape for the type: the shape says it belongs here.
    const required = new Set<string>();
    for (const q of store.getQuads(null, nn(NAMESPACES.sh + 'targetClass'))) {
      if (!applicable.has(q.object.value)) continue;
      for (const link of store.getQuads(q.subject as NamedNode, nn(NAMESPACES.sh + 'property'))) {
        // A shape that lists the values (`sh:in`) makes even a link an attribute —
        // Backstage's bs:lifecycleState takes one of three named states.
        const listed = store.getQuads(link.object as NamedNode, nn(NAMESPACES.sh + 'in')).length > 0;
        const atLeastOne = store
          .getQuads(link.object as NamedNode, nn(NAMESPACES.sh + 'minCount'))
          .some((m) => Number(m.object.value) >= 1);
        for (const path of store.getQuads(link.object as NamedNode, nn(NAMESPACES.sh + 'path'))) {
          // A shape on a relationship predicate constrains a relationship, drawn on the canvas.
          if (path.object.termType === 'NamedNode' && (listed || !objectProperties.has(path.object.value))) {
            offer(path.object.value, 'type');
            if (atLeastOne) required.add(path.object.value);
          }
        }
      }
    }

    // The model's concepts of its kind, this one included: what they have is counted (KD-9, KD-14). Its kind is its
    // type and the types above it a concept can be of — not an abstract grouping (`arch:isAbstractClass`) nor core's —
    // and a concept of any of those, subtypes included, is of its kind.
    const kind = new Set(types.flatMap((t) => closure(t).filter((c) => c === t || this.placeable(c))));
    const model = modelReader(store);
    const facts = this.modelFacts(model);
    const { models, records, pairs, pairOwners, pairNames } = facts;
    const peers = new Set<string>();
    for (const type of facts.types) {
      if (!closure(type).some((c) => kind.has(c))) continue;
      for (const q of model.quads(null, T.rdfType, nn(type))) peers.add(q.subject.value);
    }
    // Named, when it is not the concept's own type: the broadest of its kind.
    const broadest = [...kind].find((k) => ![...kind].some((other) => other !== k && closure(k).includes(other)));
    const over = broadest && !types.includes(broadest) ? this.labelOf(broadest) : undefined;
    // Who of them has each property offered, and their values, each with the concepts that have it.
    const holders = new Map<string, Set<string>>();
    const valuesOf = new Map<string, Map<string, { value: Omit<ProposedValue, 'count'>; subjects: Set<string> }>>();

    // Used in this model: literal-valued properties, anything in the model's
    // namespace, and a link by a property no loaded vocabulary declares — on its
    // concepts, not on the model resource (the tool's metadata).
    const namespace = this.context.modelNamespace();
    const usedInModel = new Set<string>();
    const undeclared = new Map<string, boolean>();
    const external = (p: string) => {
      let is = undeclared.get(p);
      if (is === undefined) {
        is = isExternalLink(store, p, drawn);
        undeclared.set(p, is);
      }
      return is;
    };
    for (const [p, use] of facts.uses) {
      if (use.literal || (use.any && p.startsWith(namespace)) || (use.iri && external(p))) {
        offer(p, 'model');
        usedInModel.add(p);
      }
    }

    for (const iri of DOCUMENTATION_PROPERTIES) offer(iri, 'documentation');

    // The narrower term, for the type: a property offered for it that has a subproperty offered for it too is not —
    // the core's `arch:sourceMultiplicity`, where ArchiMate's `am4:sourceMultiplicity` applies (KD-19). Used in the
    // model, it is still offered there.
    // Decided on the offers as they stand, so that a chain (core, language, a team's own) leaves only its narrowest.
    const forType = new Set([...groupOf].filter(([, group]) => group === 'type').map(([iri]) => iri));
    for (const iri of forType) {
      const narrower = store
        .getQuads(null, T.subPropertyOf, nn(iri))
        .some((q) => q.subject.value !== iri && forType.has(q.subject.value));
      if (!narrower) continue;
      if (usedInModel.has(iri)) groupOf.set(iri, 'model');
      else groupOf.delete(iri);
    }

    // What the concept's peers have of what is offered: read by property, not every statement of every peer (KD-22).
    for (const p of groupOf.keys()) {
      for (const q of model.quads(null, nn(p), null)) {
        const peer = q.subject.value;
        if (!peers.has(peer) || models.has(peer) || pairs.has(peer) || records.has(peer)) continue;
        const subjects = holders.get(p);
        if (subjects) subjects.add(peer);
        else holders.set(p, new Set([peer]));
        const value = proposedValue(q.object);
        if (value) {
          const key = valueKey(value);
          const byValue = valuesOf.get(p) ?? new Map();
          valuesOf.set(p, byValue);
          const known = byValue.get(key);
          if (known) known.subjects.add(peer);
          else byValue.set(key, { value, subjects: new Set([peer]) });
        }
      }
    }

    // Custom properties by name: offered when any concept has one, counted and with values over the type's — and when
    // the model defines one by that name, whether a concept has it or not (KReq 4.27, KD-47).
    const customHolders = new Map<string, Set<string>>();
    const customValues = new Map<string, Map<string, { value: Omit<ProposedValue, 'count'>; subjects: Set<string> }>>();
    for (const [pair, owners] of pairOwners) {
      const name = pairNames.get(pair);
      if (!name) continue;
      if (!customHolders.has(name)) customHolders.set(name, new Set());
      for (const owner of owners) {
        if (!peers.has(owner)) continue;
        customHolders.get(name)!.add(owner);
        for (const { object } of model.quads(nn(pair), nn(PAIR_VALUE), null)) {
          // An amount in a currency is proposed by its amount (KD-43).
          const term = isCustomPropertyValuePart(pair, object) ? [...model.quads(object as NamedNode, nn(PAIR_VALUE), null)][0]?.object : object;
          const value = term && proposedValue(term);
          if (!value) continue;
          const key = valueKey(value);
          const byValue = customValues.get(name) ?? new Map();
          customValues.set(name, byValue);
          const known = byValue.get(key);
          if (known) known.subjects.add(owner);
          else byValue.set(key, { value, subjects: new Set([owner]) });
        }
      }
    }
    // A definition is offered by each of its names a concept's custom property has — in whichever language its file
    // wrote them — and, where none has one, by its first: once, not once a language. Of two that share a name, the
    // first by identifier is the one the name stands for.
    const definedBy = new Map<string, DefinedCustomProperty>();
    for (const definition of facts.defined) {
      const used = definition.names.filter((name) => customHolders.has(name));
      for (const name of used.length > 0 ? used : definition.names.slice(0, 1)) {
        if (!definedBy.has(name)) definedBy.set(name, definition);
        if (!customHolders.has(name)) customHolders.set(name, new Set());
      }
    }

    const heading: Record<PropertyGroup, string> = {
      type: `For ${typeLabel}`,
      model: 'Used in this model',
      documentation: 'Documentation',
      more: 'More',
    };
    const mostUsed = (byValue: Map<string, { value: Omit<ProposedValue, 'count'>; subjects: Set<string> }> | undefined) => {
      const found = [...(byValue?.values() ?? [])];
      // Each its own concept's, and enough of them to say so: none proposed (KD-16).
      if (found.length >= IDENTIFYING_VALUES && found.every(({ subjects }) => subjects.size === 1)) return [];
      return found
        .map(({ value, subjects }): ProposedValue => ({ ...value, count: subjects.size }))
        // The same text in two languages or types: by language, then type, however the model was read (KD-22).
        .sort(
          (a, b) =>
            b.count - a.count ||
            a.value.localeCompare(b.value) ||
            (a.language ?? '').localeCompare(b.language ?? '') ||
            (a.datatype ?? '').localeCompare(b.datatype ?? '') ||
            Number(Boolean(a.isIri)) - Number(Boolean(b.isIri)),
        )
        .slice(0, MAX_PROPOSED_VALUES);
    };
    const customCurie = curieOf(CUSTOM_PROPERTY, prefixes);
    const documentation = new Set([...DOCUMENTATION_PROPERTIES, ...LINKING_PROPERTIES]);
    const outside = (iri: string, group: PropertyGroup) =>
      group === 'model' && !iri.startsWith(namespace) && !documentation.has(iri) && isExternalLink(store, iri, drawn);
    // A property from outside that no concept of the type has: what the model's concepts have, counted over the model.
    const modelValues = (iri: string) => {
      const byValue = new Map<string, { value: Omit<ProposedValue, 'count'>; subjects: Set<string> }>();
      for (const q of model.quads(null, nn(iri), null)) {
        const subject = q.subject.value;
        if (models.has(subject) || pairs.has(subject) || records.has(subject)) continue;
        const value = proposedValue(q.object);
        if (!value) continue;
        const known = byValue.get(valueKey(value));
        if (known) known.subjects.add(subject);
        else byValue.set(valueKey(value), { value, subjects: new Set([subject]) });
      }
      return mostUsed(byValue);
    };
    return [
      ...[...groupOf].map(([iri, group]): PropertySuggestion => {
        const description = this.descriptionOf(iri);
        const count = holders.get(iri)?.size ?? 0;
        const isOutside = outside(iri, group);
        const inModel = count === 0 && isOutside ? modelValues(iri) : [];
        return {
          iri,
          label: this.labelOf(iri),
          curie: curieOf(iri, prefixes),
          group,
          groupLabel: heading[group],
          ...(description ? { description } : {}),
          ...(count > 0
            ? { usage: { count, of: peers.size, ...(over ? { over } : {}) }, values: mostUsed(valuesOf.get(iri)) }
            : inModel.length > 0
              ? { values: inModel, valuesInModel: true as const }
              : {}),
          ...(required.has(iri) ? { required: true as const } : {}),
          ...(isOutside ? { outside: true as const } : {}),
        };
      }),
      ...[...customHolders].map(([name, subjects]): PropertySuggestion => ({
        iri: CUSTOM_PROPERTY,
        customName: name,
        label: name,
        curie: customCurie,
        group: 'model',
        groupLabel: heading.model,
        // What the model's definition says it is, where it has one and says so.
        description:
          definedBy.get(name)?.description ??
          (definedBy.has(name)
            ? 'A custom property this model defines: a name and a value that no vocabulary declares.'
            : 'A custom property: a name and a value that no vocabulary declares.'),
        ...(subjects.size > 0
          ? { usage: { count: subjects.size, of: peers.size, ...(over ? { over } : {}) }, values: mostUsed(customValues.get(name)) }
          : {}),
        ...(definedBy.has(name) ? { defined: true as const } : {}),
      })),
    ].sort((a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group) || compareProperties(a, b));
  }

  /** What is read of the model whole: kept until the store tells of a write, where it can (KD-22). */
  private modelFacts(model: ModelReader): ModelFacts {
    if (this.facts) return this.facts;
    const subjectsOf = (type: string) => new Set([...model.quads(null, T.rdfType, nn(type))].map((q) => q.subject.value));
    const types = model.types();
    const models = subjectsOf(IRI.Model);
    // Provenance records are no concepts: their statements (the tool's `schema:softwareVersion`) are not properties to
    // offer.
    const records = new Set(types.filter((t) => t.startsWith(NAMESPACES.prov)).flatMap((t) => [...subjectsOf(t)]));
    // Custom properties (KD-12): each pair's concepts — not the model resource's — and its name.
    const pairs = new Set<string>();
    const pairOwners = new Map<string, string[]>();
    for (const q of model.quads(null, nn(CUSTOM_PROPERTY), null)) {
      if (q.object.termType !== 'NamedNode') continue;
      pairs.add(q.object.value);
      for (const value of model.quads(q.object as NamedNode, nn(PAIR_VALUE), null)) {
        if (isCustomPropertyValuePart(q.object.value, value.object)) pairs.add(value.object.value);
      }
      if (!models.has(q.subject.value)) pairOwners.set(q.object.value, [...(pairOwners.get(q.object.value) ?? []), q.subject.value]);
    }
    const pairNames = new Map<string, string>();
    for (const q of model.quads(null, nn(PAIR_NAME), null)) {
      if (pairOwners.has(q.subject.value) && !pairNames.has(q.subject.value)) pairNames.set(q.subject.value, q.object.value);
    }
    // How the concepts use each property that may be offered; a pair's own statements are what its custom property
    // says, not properties to offer.
    const uses = new Map<string, { literal: boolean; iri: boolean; any: boolean }>();
    for (const p of model.predicates()) {
      if (!offerable(p)) continue;
      const use = { literal: false, iri: false, any: false };
      for (const q of model.quads(null, nn(p), null)) {
        const subject = q.subject.value;
        if (models.has(subject) || pairs.has(subject) || records.has(subject)) continue;
        use.any = true;
        if (q.object.termType === 'Literal') use.literal = true;
        else if (q.object.termType === 'NamedNode') use.iri = true;
        if (use.literal && use.iri) break;
      }
      if (use.any) uses.set(p, use);
    }
    const facts: ModelFacts = { models, records, pairs, pairOwners, pairNames, defined: definedCustomPropertiesIn(model.quads), types, uses };
    if (this.keepsFacts) this.facts = facts;
    return facts;
  }

  /**
   * A property from typed text: a CURIE with a known prefix (`dcterms:source`,
   * `m:owner`) or an absolute IRI; anything else is the name of a custom
   * property, as typed (`Cost center` — KD-12). `undefined` for nothing typed.
   */
  resolve(text: string): ResolvedProperty | undefined {
    const input = text.trim();
    if (!input) return undefined;
    const prefixes = this.context.prefixes();
    let iri: string | undefined;
    const curie = /^([A-Za-z][\w.-]*)?:([\w.-]*)$/.exec(input);
    if (curie && (curie[1] ?? '') in prefixes && curie[2]) iri = prefixes[curie[1] ?? ''] + curie[2];
    else if (/^[A-Za-z][A-Za-z0-9+.-]*:\/\/\S+$/.test(input) || /^urn:\S+:\S+$/i.test(input)) iri = input;
    if (iri) return { iri, curie: curieOf(iri, prefixes), label: this.labelOf(iri) };
    return { iri: CUSTOM_PROPERTY, curie: curieOf(CUSTOM_PROPERTY, prefixes), label: input, customName: input };
  }

  /**
   * A property from typed text, for a custom property made one (KReq 4.12, KD-15): a CURIE with a known prefix or an
   * absolute IRI, as {@link resolve} reads them; a plain name — letters, digits, `_`, `-` and spaces, from a letter — a
   * property in the model's namespace, its words run together (`Cost center` → `m:costCenter`). `undefined` for
   * anything else (`Cost (EUR)`), and for nothing typed.
   */
  resolveProperty(text: string): ResolvedProperty | undefined {
    const resolved = this.resolve(text);
    if (!resolved || resolved.customName === undefined) return resolved;
    const input = text.trim();
    if (!/^[A-Za-z][\w -]*$/.test(input)) return undefined;
    const iri = this.context.modelNamespace() + camelCase(input);
    return { iri, curie: curieOf(iri, this.context.prefixes()), label: this.labelOf(iri) };
  }

  /**
   * Whether a property's values are resources rather than text: one of the
   * documentation properties that point at things ({@link LINKING_PROPERTIES}),
   * an object property, or one whose range is a class rather than a datatype.
   */
  takesLinks(iri: string): boolean {
    if (LINKING_PROPERTIES.has(iri)) return true;
    const subject = nn(iri);
    if (this.store.getQuads(subject, T.rdfType, nn(NAMESPACES.owl + 'ObjectProperty')).length > 0) return true;
    // A property no loaded vocabulary declares is a link where the model links by it (`schema:about`, an address).
    if (iri !== CUSTOM_PROPERTY && !declared(this.store, iri)) {
      const values = this.store.getQuads(null, subject, null).filter((q) => q.graph.termType === 'DefaultGraph');
      return values.length > 0 && values.every((q) => q.object.termType === 'NamedNode');
    }
    return this.store
      .getQuads(subject, nn(NAMESPACES.rdfs + 'range'))
      .some((q) => q.object.termType === 'NamedNode' && !LITERAL_RANGES.has(q.object.value) && !q.object.value.startsWith(NAMESPACES.xsd));
  }

  /**
   * The datatype a property's vocabulary declares as its range (`rdfs:range xsd:boolean`), for a value typed where
   * no shape says: `undefined` when the range is text in general (`rdfs:Literal`), a class, or not declared.
   */
  datatypeOf(iri: string): string | undefined {
    return this.store
      .getQuads(nn(iri), nn(NAMESPACES.rdfs + 'range'))
      .find((q) => q.object.termType === 'NamedNode' && q.object.value.startsWith(NAMESPACES.xsd))?.object.value;
  }

  /** A property's IRI as it is shown: `prefix:local` when one of the prefixes covers it, else whole ({@link curieOf}). */
  curie(iri: string): string {
    return curieOf(iri, this.context.prefixes());
  }

  /**
   * Whether a concept can be of `type` itself, so that it is a kind to count by (KD-14): not an abstract grouping
   * (`arch:isAbstractClass true`: ArchiMate's Application Domain Element), and not core's, OWL's or RDFS's.
   */
  private placeable(type: string): boolean {
    if ([NAMESPACES.arch, NAMESPACES.owl, NAMESPACES.rdfs].some((ns) => type.startsWith(ns))) return false;
    return !this.store.getQuads(nn(type), nn(NAMESPACES.arch + 'isAbstractClass')).some((q) => q.object.value === 'true');
  }

  /** The vocabulary's label for a property, else its local name in words. */
  labelOf(iri: string): string {
    const subject = nn(iri);
    for (const predicate of [T.rdfsLabel, T.prefLabel]) {
      const labels = this.store.getQuads(subject, predicate).map((q) => q.object as { value: string; language?: string });
      const label = labels.find((l) => l.language === 'en') ?? labels.find((l) => !l.language) ?? labels[0];
      // A label that is just the local name again (`decorSymbol`) reads no better than the name.
      if (label && label.value !== localName(iri)) return label.value;
    }
    return sentenceCase(humanize(localName(iri)));
  }

  private descriptionOf(iri: string): string | undefined {
    const subject = nn(iri);
    for (const predicate of [T.definition, nn(NAMESPACES.rdfs + 'comment')]) {
      const text = this.store.getQuads(subject, predicate)[0]?.object.value.trim();
      if (text) return text;
    }
    return undefined;
  }
}

/**
 * The model's triples by pattern (KD-22): from the copy of the model the store keeps, where it keeps one
 * (`ObservableRdfStore.modelGraph`), read in place; else from the store's default graph.
 */
function modelReader(store: RdfStore): ModelReader {
  const copy = (store as RdfStore & { modelGraph?(): N3Store }).modelGraph?.();
  if (copy) {
    const graph = DataFactory.defaultGraph();
    return {
      quads: (s, p, o) => copy.getQuads(s as never, p as never, o as never, graph) as unknown as Quad[],
      predicates: () => copy.getPredicates(null, null, graph).map((t) => t.value),
      types: () => copy.getObjects(null, T.rdfType as never, graph).filter((t) => t.termType === 'NamedNode').map((t) => t.value),
    };
  }
  const graph = DataFactory.defaultGraph() as unknown as NamedNode;
  return {
    quads: (s, p, o) => store.getQuads(s as NamedNode | null, p as NamedNode | null, o as NamedNode | null, graph),
    predicates: () => [...new Set(modelQuads(store).map((q) => q.predicate.value))],
    types: () => [
      ...new Set(
        store
          .getQuads(null, T.rdfType, null, graph)
          .filter((q) => q.object.termType === 'NamedNode')
          .map((q) => q.object.value),
      ),
    ],
  };
}

/**
 * Whether `p` is a property from outside the loaded vocabularies — `schema:about`, typed as an IRI — which the model's
 * use of it offers again, with a link as its value as with text (KD-13). A loaded vocabulary's link is offered by its
 * domain instead; one a relationship class draws is drawn on the canvas, and a custom property's link to its pair, or
 * RDF's own (a list's cells), is no property to add.
 */
function isExternalLink(store: RdfStore, p: string, drawn: ReadonlySet<string>): boolean {
  if (p === CUSTOM_PROPERTY || p.startsWith(NAMESPACES.rdf) || drawn.has(p)) return false;
  return !declared(store, p);
}

/**
 * Whether `p` is declared: a loaded vocabulary — a named graph — says anything of it, or the model declares it a
 * property of its own, typed so in its graph (KD-36). What the model merely says of a property it uses — a name for
 * one it made of a custom property — declares nothing.
 */
function declared(store: RdfStore, p: string): boolean {
  return store
    .getQuads(nn(p), null, null)
    .some((q) => q.graph.termType !== 'DefaultGraph' || (q.predicate.value === IRI.rdfType && PROPERTY_KINDS.all.has(q.object.value)));
}

/** Whether a property may be offered at all. */
function offerable(iri: string): boolean {
  return !NOT_OFFERED.has(iri) && !NOT_OFFERED_NAMESPACES.some((ns) => iri.startsWith(ns));
}

/** A value's identity among those proposed: whether it is an IRI, its datatype, its language and its text. */
function valueKey(value: Omit<ProposedValue, 'count'>): string {
  return `${value.isIri ? '<' : '"'}${value.datatype ?? ''}@${value.language ?? ''} ${value.value}`;
}

/** A value proposed as it is written: a literal or an IRI; nothing else is model data. */
function proposedValue(term: Term): Omit<ProposedValue, 'count'> | undefined {
  if (term.termType === 'NamedNode') return { value: term.value, isIri: true };
  if (term.termType !== 'Literal') return undefined;
  const language = term.language || undefined;
  const datatype = !language && term.datatype.value !== NAMESPACES.xsd + 'string' ? term.datatype.value : undefined;
  return { value: term.value, ...(datatype ? { datatype } : {}), ...(language ? { language } : {}) };
}

/**
 * `Cost center` → `costCenter`: the words run together, each after the first from a capital, the first from a small
 * letter unless it is an acronym (`SLA tier` → `SLATier`).
 */
function camelCase(words: string): string {
  const [first = '', ...rest] = words.trim().split(/\s+/);
  const head = /^[A-Z]{2}/.test(first) ? first : first.charAt(0).toLowerCase() + first.slice(1);
  return head + rest.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join('');
}

/** A property as it is shown: its IRI, that IRI prefixed when a prefix covers it (`curie`), and its name. */
export interface ShownProperty {
  iri: string;
  curie: string;
  label: string;
}

/**
 * The order of properties by what identifies them as shown (KD-10): by prefixed name, as text (`ad:hasDecisionGoal`
 * before `ad:justification`, whatever their names), those no prefix covers after them by their IRI; then by name —
 * the custom properties, which all are `schema:additionalProperty`, by theirs; then by IRI.
 */
export function compareProperties(a: ShownProperty, b: ShownProperty): number {
  const whole = (p: ShownProperty) => (p.curie === p.iri ? 1 : 0);
  return whole(a) - whole(b) || a.curie.localeCompare(b.curie) || a.label.localeCompare(b.label) || a.iri.localeCompare(b.iri);
}

/** The IRI as `prefix:local` when a prefix covers it with a local name Turtle can write. */
export function curieOf(iri: string, prefixes: PrefixMap): string {
  let best: string | undefined;
  let bestLength = 0;
  for (const [prefix, namespace] of Object.entries(prefixes)) {
    if (!iri.startsWith(namespace) || namespace.length <= bestLength) continue;
    const local = iri.slice(namespace.length);
    if (/^[\w-]*$/.test(local)) {
      best = `${prefix}:${local}`;
      bestLength = namespace.length;
    }
  }
  return best ?? iri;
}
