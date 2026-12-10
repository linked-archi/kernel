/**
 * A descriptor based on another (`arch-vis:basedOn` on an `arch-vis:VisualNotation`, core-vis 0.12; KReq 3.9, KD-35):
 * a tailoring's specializations, each with a descriptor that says only what differs from its parent type's, drawn
 * with the standard set and with a set of a presentation context's own.
 */

import { describe, it, expect } from 'vitest';
import { Parser, Store } from 'n3';
import { buildSuperClassMap } from '../class-hierarchy.js';
import { buildVisualNotations, labelExpressionIn, labelExpressionsAlong, type NotationSet } from '../notation.js';
import { NotationResolver } from '../notation-resolver.js';

const LANG = 'https://example.org/lang#';
const STD = 'https://example.org/lang/notation#';
const CTX = 'https://example.org/lang/contexts#';
const EX = 'https://example.org/tailoring#';
const IMG = 'https://example.org/img/';

const STANDARD = `${STD}Standard`;
const OWN = `${EX}Own`;
const BOARD = `${EX}Board`;

const PREFIXES = `
  @prefix owl:      <http://www.w3.org/2002/07/owl#> .
  @prefix rdfs:     <http://www.w3.org/2000/01/rdf-schema#> .
  @prefix xsd:      <http://www.w3.org/2001/XMLSchema#> .
  @prefix arch:     <https://meta.linked.archi/core#> .
  @prefix arch-vis: <https://meta.linked.archi/core-vis#> .
  @prefix lang:     <${LANG}> .
  @prefix std:      <${STD}> .
  @prefix ctx:      <${CTX}> .
  @prefix ex:       <${EX}> .
  @prefix img:      <${IMG}> .
`;

const FIXTURE = `${PREFIXES}
  # ── The language: a component, and its standard notation ─────────────
  lang:Component a owl:Class ; rdfs:subClassOf arch:Element .
  lang:Flow a owl:Class ; rdfs:subClassOf arch:QualifiedRelationship .

  std:Standard a arch-vis:NotationSet .
  std:ComponentNotation a arch-vis:VisualNotation ;
    arch-vis:notationFor lang:Component ;
    arch-vis:inNotationSet std:Standard ;
    arch:prefVisNotation img:component.svg ;
    arch-vis:defaultStyle [
      arch-vis:shapeType     arch-vis:Rectangle ;
      arch-vis:fillColor     "#AFFFFF" ;
      arch-vis:lineColor     "#000000" ;
      arch-vis:renderingMode arch-vis:ShapeWithBadge ;
      arch-vis:iconSymbol    "https://example.org/glyphs/component.svg"^^xsd:anyURI ;
      arch-vis:iconPlacement arch-vis:TopLeft ;
      arch-vis:defaultWidth  "120.0"^^xsd:double ;
      arch-vis:defaultHeight "55.0"^^xsd:double
    ] ;
    arch-vis:alternativeStyle [ arch-vis:shapeType arch-vis:RoundedRectangle ] .
  std:FlowNotation a arch-vis:VisualNotation ;
    arch-vis:notationFor lang:Flow ;
    arch-vis:inNotationSet std:Standard ;
    arch-vis:lineStyle arch-vis:DashedLine ;
    arch-vis:targetDecor arch-vis:ClosedArrowhead ;
    arch-vis:nestedEnd arch-vis:TargetEnd .

  # ── The tailoring: kinds of component, each a subclass of its parent ──
  ex:Microservice a owl:Class ; rdfs:subClassOf lang:Component .
  ex:EdgeService a owl:Class ; rdfs:subClassOf ex:Microservice .
  # Nothing of its own: it inherits an edge service's look.
  ex:Gateway a owl:Class ; rdfs:subClassOf ex:EdgeService .
  ex:StrongFlow a owl:Class ; rdfs:subClassOf lang:Flow .

  ex:Own a arch-vis:NotationSet .
  ex:MicroserviceNotation a arch-vis:VisualNotation ;
    arch-vis:notationFor ex:Microservice ;
    arch-vis:inNotationSet ex:Own ;
    arch-vis:basedOn std:ComponentNotation ;
    arch-vis:labelExpression [ arch-vis:expression "«{type}»\\n{name}" ] .
  ex:EdgeServiceNotation a arch-vis:VisualNotation ;
    arch-vis:notationFor ex:EdgeService ;
    arch-vis:inNotationSet ex:Own ;
    arch-vis:basedOn ex:MicroserviceNotation ;
    arch-vis:defaultStyle [
      arch-vis:fillColor  "#D2F5F5" ;
      arch-vis:iconSymbol "https://example.org/glyphs/edge.svg"^^xsd:anyURI
    ] ;
    arch-vis:labelExpression [ arch:inPresentationContext ctx:Executive ; arch-vis:expression "{name}" ] .
  ex:StrongFlowNotation a arch-vis:VisualNotation ;
    arch-vis:notationFor ex:StrongFlow ;
    arch-vis:inNotationSet ex:Own ;
    arch-vis:basedOn std:FlowNotation ;
    arch-vis:lineWidth 3 ;
    arch-vis:sourceDecor arch-vis:CircleDot .

  # ── The board's set: the standard component, in grey ─────────────────
  ex:Board a arch-vis:NotationSet .
  ex:BoardComponentNotation a arch-vis:VisualNotation ;
    arch-vis:notationFor lang:Component ;
    arch-vis:inNotationSet ex:Board ;
    arch-vis:basedOn std:ComponentNotation ;
    arch-vis:defaultStyle [ arch-vis:fillColor "#E8EAED" ; arch-vis:lineColor "#5F6368" ] .
`;

function graphOf(...parts: string[]): Store {
  const parser = new Parser();
  const store = new Store();
  for (const ttl of parts) store.addQuads(parser.parse(ttl));
  return store;
}

function setIn(graph: Store, iri: string): NotationSet {
  const built = buildVisualNotations(graph, iri);
  if (!built) throw new Error(`fixture set <${iri}> has no descriptors`);
  return built;
}

function resolverOver(graph: Store, active: string | null, fallbacks: string[] = []): NotationResolver {
  return new NotationResolver(
    graph,
    active ? setIn(graph, active) : null,
    fallbacks.map((iri) => setIn(graph, iri)),
    buildSuperClassMap(graph),
  );
}

const graph = graphOf(FIXTURE);
/** Drawn with the standard set, the tailoring's own a fallback layer: as a loaded tailoring is. */
const standard = () => resolverOver(graph, STANDARD, [OWN]);
/** Drawn for the board: its set active, the standard one and the tailoring's the fallback layers. */
const board = () => resolverOver(graph, BOARD, [STANDARD, OWN]);

const COMPONENT_LOOK = {
  shapeType: 'Rectangle',
  fillColor: '#AFFFFF',
  lineColor: '#000000',
  renderingMode: 'ShapeWithBadge',
  iconSymbol: 'https://example.org/glyphs/component.svg',
  iconPlacement: 'TopLeft',
  defaultWidth: 120,
  defaultHeight: 55,
};
const STEREOTYPE = '«{type}»\n{name}';

describe('a set read from the graph', () => {
  it("holds a based-on descriptor's own values, and names the descriptor and what it is based on", () => {
    const own = setIn(graph, OWN);
    expect(own.notations.get(`${EX}Microservice`)).toMatchObject({
      iri: `${EX}MicroserviceNotation`,
      basedOnIri: `${STD}ComponentNotation`,
      style: { labelExpressions: [{ expression: STEREOTYPE }] },
    });
    expect(own.notations.get(`${EX}Microservice`)?.style?.fillColor).toBeUndefined();
    expect(own.notations.get(`${EX}EdgeService`)?.style).toMatchObject({ fillColor: '#D2F5F5' });

    const standardSet = setIn(graph, STANDARD);
    expect(standardSet.notations.get(`${LANG}Component`)?.iri).toBe(`${STD}ComponentNotation`);
    expect(standardSet.notations.get(`${LANG}Component`)?.basedOnIri).toBeUndefined();
  });
});

describe('NotationResolver — a descriptor based on another', () => {
  it("draws a specialization with its parent's look where its descriptor says nothing", () => {
    const resolved = standard().resolve(`${EX}Microservice`);
    // Found as before: the tailoring's own descriptor of the class itself, in a fallback layer.
    expect(resolved).toMatchObject({
      source: 'fallback',
      notationSetIri: OWN,
      matchedClassIri: `${EX}Microservice`,
    });
    expect(resolved.notation).toMatchObject({ iri: `${EX}MicroserviceNotation`, conceptIri: `${EX}Microservice`, notationSetIri: OWN });
    expect(resolved.notation?.style).toMatchObject(COMPONENT_LOOK);
    // Its own: the stereotype above the name, in every context.
    expect(resolved.notation?.style?.labelExpressions).toEqual([{ expression: STEREOTYPE }]);
    // Each other value where it says none of that kind: its parent's other figures.
    expect(resolved.notation?.style?.alternatives).toEqual([expect.objectContaining({ shapeType: 'RoundedRectangle' })]);
  });

  it('takes the values value by value, the nearest first, through a descriptor based on another', () => {
    const resolved = standard().resolve(`${EX}EdgeService`);
    expect(resolved.notation?.style).toMatchObject({
      ...COMPONENT_LOOK,
      // Its own fill and glyph…
      fillColor: '#D2F5F5',
      iconSymbol: 'https://example.org/glyphs/edge.svg',
      // …and the place its parent's parent declares for the glyph: not the place made up for a glyph that names none.
      iconPlacement: 'TopLeft',
    });
    const expressions = resolved.notation?.style?.labelExpressions;
    // Its own label for a context comes before the one it takes; elsewhere the one it takes.
    expect(labelExpressionIn(expressions, `${CTX}Executive`)).toBe('{name}');
    expect(labelExpressionIn(expressions, `${CTX}Architect`)).toBe(STEREOTYPE);
    expect(labelExpressionIn(expressions, undefined)).toBe(STEREOTYPE);
  });

  it('gives a class with nothing of its own the look its nearest superclass is drawn with', () => {
    const resolved = standard().resolve(`${EX}Gateway`);
    expect(resolved).toMatchObject({
      source: 'fallback-superclass',
      notationSetIri: OWN,
      matchedClassIri: `${EX}EdgeService`,
      // The picture of the descriptor it inherits: the one that takes, since none on the way has its own.
      prefVisNotation: `${IMG}component.svg`,
    });
    expect(resolved.notation?.style).toMatchObject({ ...COMPONENT_LOOK, fillColor: '#D2F5F5', iconSymbol: 'https://example.org/glyphs/edge.svg' });
    expect(labelExpressionIn(resolved.notation?.style?.labelExpressions, `${CTX}Architect`)).toBe(STEREOTYPE);
  });

  it("takes from the active set's descriptor of the parent in place of the one it names", () => {
    // The board's set has a descriptor of a component: a microservice is grey there, as a component is, with its label.
    const microservice = board().resolve(`${EX}Microservice`);
    expect(microservice).toMatchObject({ source: 'fallback', notationSetIri: OWN, matchedClassIri: `${EX}Microservice` });
    expect(microservice.notation?.style).toMatchObject({ ...COMPONENT_LOOK, fillColor: '#E8EAED', lineColor: '#5F6368' });
    expect(microservice.notation?.style?.labelExpressions).toEqual([{ expression: STEREOTYPE }]);

    // An edge service the same, with its own fill and glyph.
    const edge = board().resolve(`${EX}EdgeService`);
    expect(edge.notation?.style).toMatchObject({
      ...COMPONENT_LOOK,
      fillColor: '#D2F5F5',
      lineColor: '#5F6368',
      iconSymbol: 'https://example.org/glyphs/edge.svg',
    });
  });

  it("follows the active set's own descriptor to the one it names: no descriptor twice", () => {
    // The board's component is based on the standard one, of the same concept: the stand-in for it is itself.
    const resolved = board().resolve(`${LANG}Component`);
    expect(resolved).toMatchObject({ source: 'active', notationSetIri: BOARD, matchedClassIri: `${LANG}Component` });
    expect(resolved.notation?.style).toMatchObject({ ...COMPONENT_LOOK, fillColor: '#E8EAED', lineColor: '#5F6368' });
  });

  it('ends a ring where it closes', () => {
    const ring = graphOf(`${PREFIXES}
      ex:A a owl:Class ; rdfs:subClassOf arch:Element .
      ex:B a owl:Class ; rdfs:subClassOf arch:Element .
      ex:Ring a arch-vis:NotationSet .
      ex:ANotation a arch-vis:VisualNotation ; arch-vis:notationFor ex:A ; arch-vis:inNotationSet ex:Ring ;
        arch-vis:basedOn ex:BNotation ; arch-vis:defaultStyle [ arch-vis:fillColor "#AAAAAA" ] .
      ex:BNotation a arch-vis:VisualNotation ; arch-vis:notationFor ex:B ; arch-vis:inNotationSet ex:Ring ;
        arch-vis:basedOn ex:ANotation ; arch-vis:defaultStyle [ arch-vis:fillColor "#BBBBBB" ; arch-vis:lineColor "#111111" ] .
      ex:SelfNotation a arch-vis:VisualNotation ; arch-vis:notationFor ex:Self ; arch-vis:inNotationSet ex:Ring ;
        arch-vis:basedOn ex:SelfNotation ; arch-vis:defaultStyle [ arch-vis:fillColor "#CCCCCC" ] .
    `);
    const resolver = resolverOver(ring, `${EX}Ring`);
    expect(resolver.resolve(`${EX}A`).notation?.style).toMatchObject({ fillColor: '#AAAAAA', lineColor: '#111111' });
    expect(resolver.resolve(`${EX}B`).notation?.style).toMatchObject({ fillColor: '#BBBBBB', lineColor: '#111111' });
    expect(resolver.resolve(`${EX}Self`).notation?.style).toMatchObject({ fillColor: '#CCCCCC' });
  });

  it('draws a descriptor based on one that is not loaded with its own values', () => {
    const alone = graphOf(`${PREFIXES}
      ex:Microservice a owl:Class ; rdfs:subClassOf lang:Component .
      ex:Own a arch-vis:NotationSet .
      ex:MicroserviceNotation a arch-vis:VisualNotation ; arch-vis:notationFor ex:Microservice ; arch-vis:inNotationSet ex:Own ;
        arch-vis:basedOn std:ComponentNotation ;
        arch-vis:defaultStyle [ arch-vis:fillColor "#D2F5F5" ] ;
        arch-vis:labelExpression [ arch-vis:expression "«{type}»\\n{name}" ] .
    `);
    const resolved = resolverOver(alone, OWN).resolve(`${EX}Microservice`);
    expect(resolved.source).toBe('active');
    expect(resolved.notation?.style).toMatchObject({ fillColor: '#D2F5F5', labelExpressions: [{ expression: STEREOTYPE }] });
    expect(resolved.notation?.style?.shapeType).toBeUndefined();
  });

  it('is based on a descriptor of a set that is not consulted', () => {
    // Only the tailoring's set is consulted: the descriptor it names is read where the graph has it.
    const resolved = resolverOver(graph, OWN).resolve(`${EX}Microservice`);
    expect(resolved.source).toBe('active');
    expect(resolved.notation?.style).toMatchObject(COMPONENT_LOOK);
  });

  it('puts a relationship together value by value too', () => {
    const resolved = standard().resolve(`${EX}StrongFlow`);
    expect(resolved).toMatchObject({ source: 'fallback', matchedClassIri: `${EX}StrongFlow` });
    expect(resolved.notation?.relationshipStyle).toEqual({
      // Its own…
      lineWidth: 3,
      sourceDecor: 'CircleDot',
      // …and its parent's, where it says none of that kind.
      lineStyle: 'DashedLine',
      targetDecor: 'ClosedArrowhead',
      nestedEnds: ['target'],
    });
  });
});

describe('what a descriptor based on another is drawn with', () => {
  /** One class with a descriptor based on `ex:BaseNotation`, each written as given. */
  function drawn(own: string, base: string, classExtra = ''): ReturnType<NotationResolver['resolve']> {
    const g = graphOf(`${PREFIXES}
      ex:Base a owl:Class ; rdfs:subClassOf arch:Element .
      ex:Kind a owl:Class ; rdfs:subClassOf ex:Base ${classExtra} .
      ex:Set a arch-vis:NotationSet .
      ex:BaseNotation a arch-vis:VisualNotation ; arch-vis:notationFor ex:Base ; arch-vis:inNotationSet ex:Set ${base} .
      ex:KindNotation a arch-vis:VisualNotation ; arch-vis:notationFor ex:Kind ; arch-vis:inNotationSet ex:Set ;
        arch-vis:basedOn ex:BaseNotation ${own} .
    `);
    return resolverOver(g, `${EX}Set`).resolve(`${EX}Kind`);
  }

  it("shows the descriptor's own picture, then the class's own, then the one it takes", () => {
    const pictured = '; arch:prefVisNotation img:base.svg ; arch-vis:defaultStyle [ arch-vis:fillColor "#FFFFFF" ]';
    expect(drawn('; arch:prefVisNotation img:kind.svg', pictured, '; arch:prefVisNotation img:class.svg').prefVisNotation).toBe(`${IMG}kind.svg`);
    // What is published for the class itself comes before what its descriptor takes.
    expect(drawn('', pictured, '; arch:prefVisNotation img:class.svg').prefVisNotation).toBe(`${IMG}class.svg`);
    expect(drawn('', pictured).prefVisNotation).toBe(`${IMG}base.svg`);
    expect(drawn('', '; arch-vis:defaultStyle [ arch-vis:fillColor "#FFFFFF" ]').prefVisNotation).toBeUndefined();
  });

  it("places a glyph of its own where none says, after the values are put together", () => {
    // No descriptor on the way names a place: top right, as for any glyph.
    const none = drawn(
      '; arch-vis:defaultStyle [ arch-vis:iconSymbol "https://example.org/glyphs/kind.svg"^^xsd:anyURI ]',
      '; arch-vis:defaultStyle [ arch-vis:fillColor "#FFFFFF" ]',
    );
    expect(none.notation?.style).toMatchObject({ fillColor: '#FFFFFF', iconSymbol: 'https://example.org/glyphs/kind.svg', iconPlacement: 'TopRight' });
    // A place of its own for the glyph it takes.
    const moved = drawn(
      '; arch-vis:defaultStyle [ arch-vis:iconPlacement arch-vis:BottomCenter ]',
      '; arch-vis:defaultStyle [ arch-vis:iconSymbol "https://example.org/glyphs/base.svg"^^xsd:anyURI ; arch-vis:iconPlacement arch-vis:TopLeft ]',
    );
    expect(moved.notation?.style).toMatchObject({ iconSymbol: 'https://example.org/glyphs/base.svg', iconPlacement: 'BottomCenter' });
  });

  it("takes a shape whole: a core shape of its own leaves the other's templates", () => {
    const base = `; arch-vis:defaultStyle [ arch-vis:shapeType ex:Cylinder ; arch-vis:fillColor "#FFFFFF" ] .
      ex:Cylinder a arch-vis:ShapeType ; arch-vis:fallbackShape arch-vis:Ellipse ; arch-vis:outlinePath "M0 0 H{w} V{h} H0 Z"`;
    const taken = drawn('', base);
    expect(taken.notation?.style).toMatchObject({ shapeType: 'Ellipse', customShape: { iri: `${EX}Cylinder` } });
    const own = drawn('; arch-vis:defaultStyle [ arch-vis:shapeType arch-vis:Hexagon ]', base);
    expect(own.notation?.style).toMatchObject({ shapeType: 'Hexagon', fillColor: '#FFFFFF' });
    expect(own.notation?.style?.customShape).toBeUndefined();
  });

  it('keeps its own other figures and nested ends in place of the ones it would take', () => {
    const figures = drawn(
      '; arch-vis:alternativeStyle [ arch-vis:shapeType arch-vis:Circle ]',
      '; arch-vis:defaultStyle [ arch-vis:fillColor "#FFFFFF" ] ; arch-vis:alternativeStyle [ arch-vis:shapeType arch-vis:Diamond ]',
    );
    expect(figures.notation?.style?.alternatives?.map((a) => a.shapeType)).toEqual(['Circle']);
    const ends = drawn(
      '; arch-vis:nestedEnd arch-vis:SourceEnd',
      '; arch-vis:lineStyle arch-vis:DottedLine ; arch-vis:nestedEnd arch-vis:TargetEnd',
    );
    expect(ends.notation?.relationshipStyle).toEqual({ lineStyle: 'DottedLine', nestedEnds: ['source'] });
  });

  it('says nothing to draw of a style that names only where its icon goes, unless it takes the rest', () => {
    const alone = graphOf(`${PREFIXES}
      ex:Kind a owl:Class ; rdfs:subClassOf arch:Element .
      ex:Set a arch-vis:NotationSet .
      ex:KindNotation a arch-vis:VisualNotation ; arch-vis:notationFor ex:Kind ; arch-vis:inNotationSet ex:Set ;
        arch-vis:defaultStyle [ arch-vis:iconPlacement arch-vis:TopLeft ] .
    `);
    expect(resolverOver(alone, `${EX}Set`).resolve(`${EX}Kind`).notation?.style).toBeUndefined();
  });
});

describe('labelExpressionsAlong', () => {
  const forEvery = (expression: string) => ({ expression });
  const forContext = (expression: string, context: string) => ({ expression, context });
  const pick = (layers: Parameters<typeof labelExpressionsAlong>[0], context?: string) =>
    labelExpressionIn(labelExpressionsAlong(layers), context);

  it("reads its own for every context before the other's for the context shown", () => {
    const layers = [[forEvery('own')], [forContext('base for a', 'a'), forEvery('base')]];
    expect(pick(layers, 'a')).toBe('own');
    expect(pick(layers, 'b')).toBe('own');
    expect(pick(layers)).toBe('own');
  });

  it("reads its own for the context shown, then the other's the same way", () => {
    const layers = [[forContext('own for a', 'a')], [forContext('base for a', 'a'), forContext('base for b', 'b'), forEvery('base')]];
    expect(pick(layers, 'a')).toBe('own for a');
    expect(pick(layers, 'b')).toBe('base for b');
    expect(pick(layers, 'c')).toBe('base');
    expect(pick(layers)).toBe('base');
  });

  it('goes on through a descriptor that says nothing, the nearest first', () => {
    const layers = [[], [forContext('middle for a', 'a')], [forContext('far for a', 'a'), forContext('far for b', 'b')]];
    expect(pick(layers, 'a')).toBe('middle for a');
    expect(pick(layers, 'b')).toBe('far for b');
    expect(pick(layers, 'c')).toBeUndefined();
    expect(labelExpressionsAlong([])).toEqual([]);
  });
});
