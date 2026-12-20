/**
 * The ArchiMate badge glyphs as the canvas draws them (`arch-vis:iconSymbol`):
 * transparent wherever the published picture of the same element shows the
 * element's colour, so the badge looks like the picture's on any fill, and
 * with every outline drawn as a line.
 *
 * The picture (`arch:prefVisNotation`) and the glyph are paired through the
 * notation data, not by file name. The picture's badge marks each part
 * `look="background"` (painted in the element colour), `look="border"` (the
 * line grey) or `look="allInOne"` (stroked, and filled with either). The
 * picture draws an outline as a ring filled grey; the glyph strokes the shape
 * the ring surrounds instead. A filled ring grows with an element drawn as its
 * icon and stretched over its node, where a line can keep the width it has at
 * the icon's own size. The value stream pictures were drawn by hand without
 * these marks and are not compared.
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Parser, Store } from 'n3';
import { buildVisualNotations } from '../notation.js';
import { resolveIconUri } from '../bundled-assets.js';

const read = (path: string) => readFileSync(join(process.cwd(), 'assets', path), 'utf8');

/** The line grey: the one colour a glyph paints. */
const GREY = '#333333';

/** The attributes that give a part its shape. */
const GEOMETRY = ['d', 'points', 'x', 'y', 'width', 'height', 'cx', 'cy', 'r', 'rx', 'ry', 'x1', 'y1', 'x2', 'y2', 'transform'];

/** How many numbers each path command takes. */
const ARGUMENTS: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };

interface Part {
  tag: string;
  look?: string;
  fill?: string;
  stroke?: string;
  mask?: string;
  /** The element with its geometry, a path's as {@link outline} reads it: equal for two parts of one shape. */
  shape: string;
}

/**
 * Path data as the segments it draws, in absolute coordinates, so that two
 * spellings of one shape read the same. A straight line back to where the
 * subpath started, just before the subpath is closed, is left out: closing the
 * subpath draws that line anyway.
 */
function outline(d: string): string {
  let cursor = 0;
  const next = (pattern: RegExp) => {
    pattern.lastIndex = cursor;
    const match = pattern.exec(d);
    if (match) cursor = pattern.lastIndex;
    return match?.[1];
  };
  const round = (value: number) => Math.round(value * 1000) / 1000;
  const segments: string[] = [];
  let [x, y, startX, startY] = [0, 0, 0, 0];
  let command = '';
  while (/[^\s,]/.test(d.slice(cursor))) {
    const letter = next(/[\s,]*([MmZzLlHhVvCcSsQqTtAa])/y);
    if (letter === undefined && /^[Zz]?$/.test(command)) throw new Error(`no command before ${d.slice(cursor)}`);
    // Numbers after a command's own repeat it, but those after a move draw lines.
    command = letter ?? (command === 'M' ? 'L' : command === 'm' ? 'l' : command);
    const upper = command.toUpperCase();
    const relative = command !== upper;
    // An arc's fourth and fifth numbers are flags, which may be written with nothing after them.
    const values = Array.from({ length: ARGUMENTS[upper]! }, (_, i) =>
      Number(next(upper === 'A' && (i === 3 || i === 4) ? /[\s,]*([01])/y : /[\s,]*([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)/y)),
    );
    if (values.some(Number.isNaN)) throw new Error(`unreadable path data at ${d.slice(cursor)}`);
    if (upper === 'Z') {
      if (segments.at(-1) === `L ${round(startX)} ${round(startY)}`) segments.pop();
      segments.push('Z');
      [x, y] = [startX, startY];
      continue;
    }
    // The points the command names, absolute: H and V name one coordinate, an arc's radii, rotation and flags are none.
    const points =
      upper === 'H' ? [relative ? x + values[0]! : values[0]!, y]
      : upper === 'V' ? [x, relative ? y + values[0]! : values[0]!]
      : upper === 'A' ? [...values.slice(0, 5), ...(relative ? [x + values[5]!, y + values[6]!] : values.slice(5))]
      : values.map((value, i) => (relative ? value + (i % 2 ? y : x) : value));
    [x, y] = points.slice(-2) as [number, number];
    if (upper === 'M') [startX, startY] = [x, y];
    segments.push(`${upper === 'H' || upper === 'V' ? 'L' : upper} ${points.map(round).join(' ')}`);
  }
  return segments.join(' ');
}

/** The drawn parts of an SVG, in document order, without what `<defs>` holds (masks). */
function parts(svg: string): Part[] {
  const drawn = svg.replace(/<defs>[\s\S]*?<\/defs>/g, '');
  return [...drawn.matchAll(/<(path|polygon|polyline|rect|circle|ellipse|line)\b([^>]*)>/g)].map(([, tag, attrs]) => {
    const attribute = (name: string) => new RegExp(`(?<![-\\w])${name}="([^"]*)"`).exec(attrs!)?.[1];
    const geometry = GEOMETRY.flatMap((name) => {
      const value = attribute(name);
      return value === undefined ? [] : [`${name}="${name === 'd' ? outline(value) : value}"`];
    });
    return {
      tag: tag!,
      look: attribute('look'),
      fill: attribute('fill')?.toLowerCase(),
      stroke: attribute('stroke')?.toLowerCase(),
      mask: attribute('mask'),
      shape: [tag, ...geometry].join(' '),
    };
  });
}

/** A part as it looks: its shape and paint, an unset stroke being none. */
const look = (part: Part) => `${part.shape} fill=${part.fill ?? 'unset'} stroke=${part.stroke ?? 'none'}`;

/** A part of the picture painted in the element colour. */
const elementColoured = (part: Part) => part.look === 'background' || (part.look === 'allInOne' && part.fill !== GREY);

/** A part of the picture filled grey in two or more subpaths: an outline drawn as a ring. */
const ring = (part: Part) => part.tag === 'path' && part.fill === GREY && (part.shape.match(/\bM /g)?.length ?? 0) >= 2;

/** The badge nested in a picture, or undefined when the picture has none. */
function badgeOf(picture: string): string | undefined {
  const start = picture.indexOf('<svg', 5);
  return start < 0 ? undefined : picture.slice(start, picture.indexOf('</svg>', start));
}

describe('a path outline', () => {
  it('reads relative and absolute spellings, and a line closing the subpath, alike', () => {
    expect(outline('m10 20 h30 v40 h-30 z')).toBe(outline('M10,20 L40,20 L40,60 L10,60 V20 Z'));
    expect(outline('M0,0 A5,5 0 0,1 10,0')).toBe(outline('M0 0a5 5 0 0110 0'));
  });

  it('keeps a line that ends elsewhere than where the subpath started', () => {
    expect(outline('M10,20 H40 V60 H20 z')).not.toBe(outline('M10,20 H40 V60 z'));
  });
});

describe.each([
  ['ArchiMate 4.0', 'archimate4/archimate4-notation.ttl'],
  ['ArchiMate 3.2', 'archimate3/archimate3.2-notation.ttl'],
])('%s badge glyphs', (_language, notationPath) => {
  const notations = [...buildVisualNotations(new Store(new Parser().parse(read(notationPath))))!.notations.values()];
  const paired = notations.flatMap((notation) => {
    const picturePath = notation.prefVisNotation && resolveIconUri(notation.prefVisNotation);
    const glyphPath = notation.style?.iconSymbol && resolveIconUri(notation.style.iconSymbol);
    const badge = picturePath ? badgeOf(read(picturePath)) : undefined;
    return badge?.includes('look="') && glyphPath ? [{ concept: notation.conceptIri.split('#')[1]!, badge, glyph: read(glyphPath) }] : [];
  });

  it('pair a picture badge with a glyph for most elements', () => {
    expect(paired.length).toBeGreaterThan(30);
  });

  it('are transparent where the picture shows the element colour, and outline it with a line', () => {
    for (const { concept, badge, glyph } of paired) {
      const outlined = parts(glyph).filter((part) => part.fill === 'none' && part.stroke === GREY).map((part) => part.shape);
      for (const part of parts(badge).filter(elementColoured)) expect(outlined, concept).toContain(part.shape);
    }
  });

  it('paint nothing but the line grey', () => {
    for (const { concept, glyph } of paired) {
      for (const part of parts(glyph)) {
        // A line has no inside to fill.
        expect(part.tag === 'line' ? [GREY, 'none', undefined] : [GREY, 'none'], `${concept}: ${part.shape}`).toContain(part.fill);
        expect([GREY, 'none', undefined], `${concept}: ${part.shape}`).toContain(part.stroke);
      }
    }
  });

  it('draw what the picture draws grey as the picture does, but for an outline drawn as a ring', () => {
    for (const { concept, badge, glyph } of paired) {
      const drawn = parts(glyph).map(look);
      for (const part of parts(badge).filter((p) => p.look === 'border' && !ring(p))) expect(drawn, concept).toContain(look(part));
    }
  });

  it('mask a line where a transparent part drawn after it would have hidden some of it', () => {
    const masked = paired.filter(({ glyph }) => parts(glyph).some((part) => part.mask));
    // The application component's small boxes cross its body, the collaboration's
    // second circle crosses the first, and the artifact's fold crosses its page.
    expect(new Set(masked.map(({ glyph }) => glyph)).size).toBeGreaterThanOrEqual(3);
    for (const { glyph } of masked) {
      for (const part of parts(glyph).filter((p) => p.mask)) {
        const id = /url\(#([^)]+)\)/.exec(part.mask!)![1];
        expect(glyph).toContain(`<mask id="${id}"`);
      }
    }
  });
});
