/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** The automatic dimensions measured again after a new version of the model was loaded (`whatchanged/renew-dimensions.ts`). */
export const renewedDimensionsEn = {
  'renewedDimensions.done': {
    one: '{count} automatic dimension no longer matched the model; measured on it now in its place: {added}, on: {views}.',
    other: '{count} automatic dimensions no longer matched the model; {added} measured on it now take their place, on: {views}.',
  },
  'renewedDimensions.unread': 'The drawing of {views} did not come, so its dimensions were not checked against the new model. Run WHATCHANGED again when it shows.',
  'renewedDimensions.byHand': {
    one: '{count} dimension drawn, moved or typed over by hand was not checked against the new model, on: {views}.',
    other: '{count} dimensions drawn, moved or typed over by hand were not checked against the new model, on: {views}.',
  },
  'renewedDimensions.noState': 'The project did not keep which model its dimensions were measured on; they were measured again on this one.',
  'renewedDimensions.opened': 'The project was saved on another version of the model, so its dimensions were measured again.',
  'renewedDimensions.failed': 'The dimensions could not be measured again on this model: {reason}',
  'renewedDimensions.measuring': 'Measuring the dimensions…',
  'renewedDimensions.show': 'Show in {view} ({count})',
  'renewedDimensions.open': 'See which',
  'renewedDimensions.unvouched': 'The project does not say which model its dimensions were measured on. Some may not match this one.',
  'renewedDimensions.again': 'Measure again',
  'renewedDimensions.allRight': 'The dimensions match the model.',
  'renewedDimensions.beforeIssue': {
    one: '{count} automatic dimension does not match the model, on: {views}.',
    other: '{count} automatic dimensions do not match the model, on: {views}.',
  },
  'renewedDimensions.asIs': 'Issue as it is',
  'renewedDimensions.looking': 'Checking the dimensions against the model…',
  'renewedDimensions.issuedUnread': 'Warning: the drawing of {views} did not come, so its dimensions were not checked against the model before the issue.',
  'renewedDimensions.issuedAsIs': {
    one: 'Warning: {count} automatic dimension does not match the model and is issued as it is, on: {views}.',
    other: 'Warning: {count} automatic dimensions do not match the model and are issued as they are, on: {views}.',
  },
} as const satisfies Record<string, TranslationValue>;
