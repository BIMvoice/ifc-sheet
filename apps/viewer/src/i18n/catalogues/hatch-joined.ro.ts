/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** O singură hașură peste elementele secționate îmbinate sau peste un material (#985), schimbarea lor împreună (#984), hașuri care urmează modelul (#988). */
export const hatchJoinedRo = {
  'hatchJoined.prompt.joined': 'Alegeți un element secționat: el și toate elementele secționate îmbinate cu el primesc o singură hașură [tipar {pattern} · Scară {scale} · Unghi {angle}°] — AREA, JOINED sau MATERIAL aleg ce umple un clic, Enter pentru a termina:',
  'hatchJoined.prompt.material': 'Alegeți un element secționat: toate fețele secționate din materialul lui, pe acest desen, primesc o singură hașură [tipar {pattern} · Scară {scale} · Unghi {angle}°] — AREA, JOINED sau MATERIAL aleg ce umple un clic, Enter pentru a termina:',
  'hatchJoined.msg.noCut': 'Nu este niciun element secționat acolo. Faceți clic într-un perete, o placă sau un stâlp secționat, sau alegeți Această zonă pentru a umple o zonă închisă.',
  'hatchJoined.msg.noMaterial': 'Elementul de acolo nu are material. Alegeți Toate îmbinate sau Această zonă.',
  'hatchJoined.msg.made': { one: 'O singură hașură peste {count} element. Urmează elementul când modelul este reîncărcat.', few: 'O singură hașură peste {count} elemente. Le urmează când modelul este reîncărcat.', other: 'O singură hașură peste {count} de elemente. Le urmează când modelul este reîncărcat.' },
  'hatchJoined.scope.label': 'Un clic umple',
  'hatchJoined.scope.area': 'Această zonă',
  'hatchJoined.scope.joined': 'Toate îmbinate',
  'hatchJoined.scope.material': 'Același material',
  'hatchJoined.auto': 'Elementele secționate se pot hașura și după materialul lor, pe fiecare desen, fără niciun clic.',
  'hatchJoined.autoLink': 'Materiale',
  'hatchJoined.change.label': 'Schimbă',
  'hatchJoined.change.this': { one: 'Această hașură', few: 'Aceste {count} hașuri', other: 'Aceste {count} de hașuri' },
  'hatchJoined.change.joined': 'Toate îmbinate ({count})',
  'hatchJoined.change.material': 'Același material ({count})',
  'hatchJoined.change.pattern': 'Același tipar ({count})',
  'hatchJoined.change.note': { one: 'Tiparul, scara și unghiul de mai jos schimbă această hașură.', few: 'Tiparul, scara și unghiul de mai jos schimbă aceste {count} hașuri dintr-un singur pas.', other: 'Tiparul, scara și unghiul de mai jos schimbă aceste {count} de hașuri dintr-un singur pas.' },
  'hatchJoined.follows': { one: 'Făcută din {count} element secționat: îl urmează când modelul este reîncărcat.', few: 'Făcută din {count} elemente secționate: le urmează când modelul este reîncărcat.', other: 'Făcută din {count} de elemente secționate: le urmează când modelul este reîncărcat.' },
  'check.what.hatch': { one: 'Hașura', few: 'Hașurile', other: 'Hașurile' },
} as const satisfies Record<string, TranslationValue>;
