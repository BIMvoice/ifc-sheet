/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A model whose IfcProject has no name prints its file name in the title block, not "Untitled project": the
 * order is LongName, Name, file name, and only an in-memory model with nothing at all is untitled. The IFC of
 * ISSUE_034_HouseZ has `IFCPROJECT('...',#6,$,'',$,$,$,(#14),#8)`: an empty Name and no LongName.
 */

import { describe, expect, it } from 'vitest';
import { openModel, projectNameOf } from './model.js';

const step = (name: string, longName: string): string => `ISO-10303-21;
HEADER;FILE_SCHEMA(('IFC4'));ENDSEC;
DATA;
#1=IFCPROJECT('0lY6P5Ur90TAQnnnI6wt01',$,${name},$,$,${longName},$,$,$);
ENDSEC;
END-ISO-10303-21;`;
const open = (name: string, longName: string, fileName?: string) =>
  openModel(new TextEncoder().encode(step(name, longName)), { geometry: false, ...(fileName ? { fileName } : {}) });

describe('projectNameOf', () => {
  it('reads the LongName first, then the Name, then the file name', () => {
    expect(projectNameOf(['Casa Țăran', 'Casa'], 'x.ifc')).toBe('Casa Țăran');
    expect(projectNameOf([undefined, 'Casa'], 'x.ifc')).toBe('Casa');
    expect(projectNameOf(['', 'Casa'], 'x.ifc')).toBe('Casa');
    expect(projectNameOf([undefined, ''], 'ISSUE_034_HouseZ.ifc')).toBe('ISSUE 034 HouseZ');
  });
  it('treats blanks and exporter defaults as no name', () => {
    expect(projectNameOf(['  ', 'Project Number'], 'House.ifc')).toBe('House');
  });
  it('is empty only when there is nothing at all (an in-memory model)', () => {
    expect(projectNameOf([undefined, ''])).toBe('');
  });
});

describe('openModel names the project', () => {
  it('uses the file name when the IfcProject Name is empty and there is no LongName', async () => {
    expect((await open("''", '$', 'ISSUE_034_HouseZ.ifc')).projectName).toBe('ISSUE 034 HouseZ');
  });
  it('uses the LongName when the Name is empty', async () => {
    expect((await open("''", "'Long one'", 'a.ifc')).projectName).toBe('Long one');
  });
  it('keeps the IfcProject name over the file name', async () => {
    expect((await open("'Casa'", '$', 'a.ifc')).projectName).toBe('Casa');
  });
  it('is empty without a name and without a file name', async () => {
    expect((await open("''", '$')).projectName).toBe('');
  });
});
