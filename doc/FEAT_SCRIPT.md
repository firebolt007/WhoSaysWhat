# Group scripts (小组台词集)

A group can have several scripts: dialogue for its two members, written on the
group card and played in order on the veranda. Each line can have its own
model and expression. This file holds the implementation steps and their
progress. It is updated with every code change for this feature.

## Progress

| Step | What | Status |
| --- | --- | --- |
| UI | Prototype of the card entries, the editor and playback | Design chosen 2026-12-29: editor with the small stage |
| 1 | Data: scripts beside the off-stage list | Done 2026-12-30, not committed |
| 2 | Entries on the group card, and the editor | Not started |
| 3 | Playback on the veranda | Not started |
| 4 | Playback controls: next line, stop, choosing a script | Not started |

## Decisions

- A script is a `pool` collection owned by the group and marked `script`. The
  group's off-stage list (台下台词) stays, and is still said at random.
- A group can have several scripts.
- The editor is a dialog of its own, not the reader. It saves while typing.
- A small stage above the lines shows both members as they look at the line
  being edited, and previews an expression under the pointer.
- During playback the group figure splits, and the two stand side by side. The
  stacked figure has only two faces (默认 and 犯困) and cannot show each
  member's model.
- Notes, annotations, sharing and the reader's stage mode are left out.

## How it works

| Need | Where it comes from |
| --- | --- |
| The scripts of a group | `scriptsOf` in [`app/src/groups.ts`](../app/src/groups.ts) |
| The order of the lines | the script's `lines` |
| Who says what | `speakerIds`, `ja` and `zh` of each entry in `userLines` |
| Each line's model and expression | the script's `avatars`, the field the reader already uses |

Step 1 sets the structure, step 2 writes into it, and step 3 only reads it.

Two pools can now have the same group as owner, so code that wants the
off-stage list must call `offStagePool` in
[`app/src/store.ts`](../app/src/store.ts), never look for the first pool of an
owner. The collection picker, 「我的台词集」 and the index of personal lines
take only `orig` and `user` collections, so they leave scripts out already.

### Expressions during playback

The backstage gives every figure a face on every frame, and that face hides
the model's own expression. `poseOf` in
[`app/src/figures/motion.ts`](../app/src/figures/motion.ts) already makes an
exception: while a passing expression has time left and names no face, the
model's own expression shows. Playback uses this exception:

1. Load the packages of all the models used. A picture's expressions are known
   only once its file is read.
2. Work out each line's look with `resolveAppearances`, as the reader does. A
   line without its own choice keeps the speaker's previous look.
3. For each line, call `setState` with the expression, dispatch `express` with
   no end, then say the line. The listener keeps the look of their last line.
4. At the end, or when interrupted, clear the expression and restore the
   models the two had before.

## UI prototype

`prototype/group-script/` (ignored by Git) adds the feature to the real home
page without changing the site's files. Run
`node prototype/group-script/serve.mjs` and open
[127.0.0.1:4198](http://127.0.0.1:4198/). The first visit adds a sample group
with two scripts. `?clean` hides the review bar and `?layout=a` shows the
editor without the stage, which was not chosen.

One difference to settle in step 3: the prototype's playback also draws an
expression's background behind a chibi, but the small stage does not. The site
will draw it for pictures only, so that the two agree.

## Steps

### Step 1: Data

- [x] `Collection.script` in `types.ts`, valid only as `true` on a pool that a
  group owns (`validateData`).
- [x] `offStagePool(data, owner)` in `store.ts`. The bubbles (`quotes.ts`), the
  card's line list (`home/card.ts`) and the count when deleting a group
  (`home/group-card.ts`) use it.
- [x] `ensurePools` gives a group its missing off-stage list even when it has
  scripts.
- [x] `scriptsOf`, `createScript` (named with the first free 「台词集 N」) and
  `deleteScript` in `groups.ts`.
- [x] Deleting a group, or one of its members, also deletes its scripts and
  their lines. This needed no change.

Nothing on the page changes yet.

### Step 2: Card entries and the editor

- [ ] `home/card.ts`: share the parts of the off-stage line editor that both
  need.
- [ ] `home/script-editor.ts`: name, lines, speaker, order, deletion and the
  small stage (`AvatarStage`).
- [ ] `avatar-ui/picker.ts`: separate the picker's content from its popover, so
  it can open under a line. A second overlay would close the editor. Uploading
  and deleting models stay out of it.
- [ ] `ui/overlay.ts`: an optional `onClose` for `openModal`, to drop empty
  lines and redraw the card.
- [ ] `home/group-card.ts`: the 「台词集」 section, and the scripts counted when
  the group is deleted.

### Step 3: Playback

- [ ] `figures/machine.ts`: an optional duration for the `express` event.
- [ ] `home/scene.ts`: split the group figure, play the lines in order, and
  keep the meeting going until the end. A drag, deleting the group or leaving
  the page stops it.
- [ ] Draw the background of a picture's expression, which the backstage does
  not do yet.
- [ ] Keep the models used in playback apart from the visit's own, so a redraw
  of the home page does not undo them.
- [ ] Place the two by their widths and clear of the furniture. On a phone they
  stand in front of it.
- [ ] A half-body model stands behind the furniture, so the chibi takes its
  place, and the picker says so.

### Step 4: Controls

- [ ] 「播放」 on the group figure's tag, with a menu when there are several
  scripts. The meeting waits while the menu is open.
- [ ] Progress, next line and stop below the two.
- [ ] A click on either figure goes to the next line. The usual reaction would
  put a backstage face over the line's expression.

## Known gaps

- Importing a backup does not restore groups, so their off-stage lines and
  scripts are lost, although 「导出全部」 includes them. This was already so
  for groups and their lines.
- Not tried yet: a half-body model, and PNGTuber or Live2D through a whole
  script.

## Tests

[`app/tests/groups.spec.ts`](../app/tests/groups.spec.ts) covers scripts beside
the off-stage list, saving and loading, a lost off-stage list, deletion and
validation. [`app/tests/quotes.spec.ts`](../app/tests/quotes.spec.ts) checks
that a script is never said at random.

Checked 2026-12-30 for step 1:

- `npm run typecheck` passes, and so do the five new tests.
- The groups, store, quotes, transfer, characters, pools, reader, home and
  floating specs have 12 failures left. All 12 also failed on `59d350b`, before
  this feature: `floating:394`, `reader:331`, `home:363`, `410`, `1186`,
  `1251`, `1313` and `1434`, and four in `groups` that expect a group's name
  without spaces around the "x".
- `home:1434`, the group card's test, stops before it reaches the lines. The
  card was therefore checked by hand on the running site, with a script stored
  before the off-stage list: it lists, adds to and counts only the off-stage
  lines, and deleting the group removes both.
