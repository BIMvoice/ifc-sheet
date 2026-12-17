/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Milestone 1 review (#557): schependomlaan's 36 `liftdeur` doors (IFC2X3, ArchiCAD, an IfcDoorStyle '60 RVS' whose OperationType is
 * NOTDEFINED) were drawn as a pair of swinging leaves opening into the lift shaft. Nothing in the model states how they open, but their name
 * says they are lift doors, and a lift door slides. A door that states no operation, by itself or by its type, and whose Name or type Name
 * names a lift door is read as DOUBLE_DOOR_SLIDING; a stated operation still wins, a USERDEFINED one still states no hand, and another
 * door (the `stelkozijn` sub-frame among them) keeps the default.
 */

import { describe, expect, it } from 'vitest';
import { doorOperationOf, LIFT_DOOR_OPERATION, namesLiftDoor } from './door-operation.js';
import { typeIndex } from './joinery-schedule.js';
import { openModel } from './headless.js';

const HEAD = `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('doors'),'2;1');\nFILE_NAME('d.ifc','2026-12-16T00:00:00',(''),(''),'','','');\nFILE_SCHEMA(('IFC2X3'));\nENDSEC;\nDATA;\n`;
const model = HEAD + `#1=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);
#2=IFCUNITASSIGNMENT((#1));
#3=IFCPROJECT('0000000000000000000001',$,'P',$,$,$,$,$,#2);
#6=IFCBUILDINGSTOREY('0000000000000000000004',$,'00 begane grond',$,$,$,$,$,.ELEMENT.,0.);
#20=IFCDOOR('00000000000000000000L0',$,'liftdeur',$,$,$,$,'E2330848',$,$);
#21=IFCDOOR('00000000000000000000L1',$,'liftdeur',$,$,$,$,'E2330849',$,$);
#22=IFCDOOR('00000000000000000000K0',$,'stelkozijn',$,$,$,$,'K',$,$);
#23=IFCDOOR('00000000000000000000N0',$,'Door',$,$,$,$,'N',$,$);
#24=IFCDOOR('00000000000000000000T0',$,'Door 7',$,$,$,$,'T',$,$);
#30=IFCDOORSTYLE('00000000000000000000Y0',$,'60 RVS',$,$,$,$,$,.NOTDEFINED.,.NOTDEFINED.,.F.,.F.);
#31=IFCRELDEFINESBYTYPE('0000000000000000000011',$,$,$,(#20,#22,#23),#30);
#32=IFCDOORSTYLE('00000000000000000000Y1',$,'Liftdeur rechts',$,$,$,$,$,.SINGLE_SWING_RIGHT.,.NOTDEFINED.,.F.,.F.);
#33=IFCRELDEFINESBYTYPE('0000000000000000000012',$,$,$,(#21),#32);
#34=IFCDOORSTYLE('00000000000000000000Y2',$,'Elevator door',$,$,$,$,$,.NOTDEFINED.,.NOTDEFINED.,.F.,.F.);
#35=IFCRELDEFINESBYTYPE('0000000000000000000013',$,$,$,(#24),#34);
#40=IFCRELCONTAINEDINSPATIALSTRUCTURE('0000000000000000000010',$,$,$,(#20,#21,#22,#23,#24),#6);
ENDSEC;\nEND-ISO-10303-21;\n`;

describe('a lift door that states no operation (#557)', () => {
  it('slides, as two leaves parting, when its own name or its type\'s says it is a lift door; what is stated still wins', async () => {
    const { dataStore } = await openModel(new TextEncoder().encode(model), { geometry: false });
    const live = { dataStore, view: null };
    const types = typeIndex(live);
    const at = (id: number) => doorOperationOf(live, id, types.get(id) ?? null);
    expect(at(20), 'schependomlaan\'s liftdeur, of a NOTDEFINED style').toEqual(LIFT_DOOR_OPERATION);
    expect(at(24), 'a door named by its type').toEqual(LIFT_DOOR_OPERATION);
    expect(at(21), 'a lift door whose type states a swing').toMatchObject({ motion: 'swing', hinge: 'right' });
    expect(at(22), 'the sub-frame').toBeNull();
    expect(at(23), 'any other door').toBeNull();
  });

  it('reads a lift door\'s name in the languages IfcSheet reads, and nothing that merely contains "lift"', () => {
    for (const n of ['liftdeur', 'Liftdeur 2', 'Lift door', 'lift-door', 'Elevator Door', 'Aufzugstür', 'Aufzugtuer', 'Fahrstuhltür', 'Heisdør', 'Ușă lift', 'usa de lift']) {
      expect(namesLiftDoor(n), n).toBe(true);
    }
    for (const n of ['lifting door', 'Forklift door', 'liftschacht', 'stelkozijn', 'Door', 'Shift door', null, 12]) expect(namesLiftDoor(n), String(n)).toBe(false);
  });
});
