/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TAG: label a model element on a view — click the element (the arrow
 * goes there), then where the label sits. The label is a leader whose text
 * is the element's mark (its Tag, else its Name), Name or class — MARK /
 * NAME / CLASS switch — kept by the element's GlobalId (`tagOf`) and
 * refreshed when the element changes (`useElementTagSync`).
 */

import { renderIdGlobalId } from '@/project/element-guid';
import { elementLabel, type TagField } from '@/tagfields/element-tag';
import { editDrafts, newDraft } from '../draft-store';
import { useProjectStore } from '@/project/project-store';
import { styledParams } from '@/project/drafting-standards';
import { entitySkeleton } from '../annotation';
import { anchorRing, tagShape } from '@/labels/tag-leader';
import { labelTargets } from '@/labels/label-all';
import type { Pt } from '../types';
import { ringToRef } from '@bimvoice/ifcsheet';
import type { DraftCommandDef } from './types';

const FIELDS: Record<string, TagField> = { MARK: 'mark', NAME: 'name', CLASS: 'class', TYPE: 'class', TYPENAME: 'typeName', CODE: 'classification', CODETITLE: 'classificationTitle' };

export const tagCommand: DraftCommandDef = {
  id: 'tag',
  aliases: ['TAG', 'TG'],
  labelKey: 'drafting.cmd.tag',
  create(ctx) {
    // What a typed keyword chose, else: a tag type brings its own field; with none, the project's choice, read at each click so the Tag card changes a running tool (#676), else what the session last used.
    let typed: TagField | null = null;
    const currentField = (): TagField => typed ?? (ctx.settings.annotationType?.tool === 'tag' ? ctx.settings.tagField : useProjectStore.getState().tagField ?? ctx.settings.tagField);
    let anchor: { p: Pt; guid: string; text: string; ring: Pt[] | null } | null = null;
    // A tag type that sets when its leader shows (#1028) draws the tag as a label does: a text, with a leader or none by where it is.
    const typeOf = () => (ctx.settings.annotationType?.tool === 'tag' ? (useProjectStore.getState().annotationTypes ?? []).find((t) => t.id === ctx.settings.annotationType?.id) : undefined);
    const shapeAt = (a: NonNullable<typeof anchor>, to: Pt, text: string) => tagShape(a.p, a.ring, to, text, ctx.settings.textHeight, typeOf()?.tagLeader, ctx.viewId);
    return {
      prompt: () => ({ key: anchor ? 'drafting.prompt.tagLabel' : 'drafting.prompt.tagElement', params: { field: currentField().toUpperCase(), tagField: currentField() } }),
      input: () => 'point',
      basePoint: () => anchor?.p ?? null,
      onKeyword(word) {
        const next = FIELDS[word];
        if (!next) return undefined;
        typed = next;
        if (anchor) anchor = { ...anchor, text: elementLabel(anchor.guid, next) ?? anchor.text };
        return 'continue';
      },
      onPoint(p) {
        if (!anchor) {
          const id = ctx.elementAt(p);
          const guid = id === null ? null : renderIdGlobalId(id);
          const text = guid ? elementLabel(guid, currentField()) : null;
          if (!guid || text === null) {
            ctx.say('drafting.msg.notAnElement');
            return 'continue';
          }
          // The outline is looked up only for a type that sets the leader (#1028); the default tag needs none. An element with no
          // outline in the view (a room on a section) keeps the point picked: its type still decides its leader.
          const mode = typeOf()?.tagLeader;
          const ring = mode && mode !== 'always' ? labelTargets(ctx.viewElements()).find((t) => t.renderId === id)?.ring ?? anchorRing(p) : null;
          anchor = { p, guid, text, ring };
          return 'continue';
        }
        const field = currentField();
        const shape = shapeAt(anchor, p, elementLabel(anchor.guid, field) ?? anchor.text);
        const styled = styledParams(ctx.viewId, shape, { textStyle: ctx.settings.currentTextStyle, dimStyle: ctx.settings.currentDimStyle });
        editDrafts({ add: [newDraft(ctx.viewId, ctx.layerId, shape, { ...styled, tagOf: anchor.guid, tagField: field, ...(shape.type === 'text' && anchor.ring ? { labelRef: ringToRef(anchor.ring) } : {}), ...(ctx.settings.annotationType?.tool === 'tag' ? { atype: ctx.settings.annotationType.id } : {}) })] });
        anchor = null;
        return 'continue';
      },
      onEnter: () => 'done',
      preview: (cursor) => (anchor ? entitySkeleton(shapeAt(anchor, cursor, anchor.text)) : []),
    };
  },
};
