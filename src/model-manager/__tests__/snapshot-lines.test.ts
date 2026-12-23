/**
 * Snapshot lines taken apart (`snapshot-lines.ts`). The tests include lines that
 * `snapshotOf` never writes: a line cut short, a comment after a line, and a
 * language tag that is not in lower case. `parseLine` and `nodesIn` are exported,
 * so a caller can give them a line as a file holds it.
 */

import { describe, it, expect } from 'vitest';
import { nodesIn, parseLine } from '../snapshot-lines.js';

const XSD_INT = 'http://www.w3.org/2001/XMLSchema#int';

describe('nodesIn', () => {
  it('reads the IRIs and blank nodes of a triple term, and skips its literal and the literal’s datatype', () => {
    expect(nodesIn(`<<( <urn:a> <urn:b> "1 <urn:not> \\" <urn:not>"^^<${XSD_INT}> )>>`)).toEqual(['<urn:a>', '<urn:b>']);
    expect(nodesIn('<<( _:b1 <urn:b> <urn:c> )>>')).toEqual(['_:b1', '<urn:b>', '<urn:c>']);
  });

  it('stops at a `<` that is never closed, and returns the terms read before it', () => {
    expect(nodesIn(`<<( <urn:a> <urn:b> "1"^^<${XSD_INT}`)).toEqual(['<urn:a>', '<urn:b>']);
    expect(nodesIn('<<( <urn:a> <urn:b')).toEqual(['<urn:a>']);
  });
});

describe('parseLine', () => {
  it('reads the terms of a line with a comment after it that holds a `<`', () => {
    const line = parseLine('<urn:r> <urn:reifies> <<( <urn:a> <urn:b> <urn:c> )>> . # drawn from <urn:d');
    expect(line.s).toBe('<urn:r>');
    expect(line.p).toBe('urn:reifies');
    expect(line.refs).toEqual(['<urn:a>', '<urn:b>', '<urn:c>']);
  });

  it('gives a literal its language in lower case, without the base direction', () => {
    expect(parseLine('<urn:a> <urn:label> "Colour"@en-GB .').lang).toBe('en-gb');
    expect(parseLine('<urn:a> <urn:label> "اسم"@ar--rtl .').lang).toBe('ar');
    expect(parseLine('<urn:a> <urn:label> "Name"@EN--LTR .').lang).toBe('en');
    expect(parseLine('<urn:a> <urn:label> "Name" .').lang).toBe('');
    expect(parseLine(`<urn:a> <urn:size> "1"^^<${XSD_INT}> .`).lang).toBe('');
  });
});
