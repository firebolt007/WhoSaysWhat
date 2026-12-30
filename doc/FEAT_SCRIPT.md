# Group scripts (小组台词集)

A group can have several scripts: dialogue for its two members, written on the
group card and played in order on the veranda. Each line can have its own
model and expression. This file holds the implementation steps and their
progress. It is updated with every code change for this feature.

## Progress

| Step | What | Status |
| --- | --- | --- |
| UI | Prototype of the card entries, the editor and playback | Design chosen 2026-12-29; the small stage dropped 2026-12-30 |
| 1 | Data: scripts beside the off-stage list | Done 2026-12-30, committed in `d74e2b6` |
| 2 | Entries on the group card, and the editor | Done 2026-12-30, not committed |
| 3 | Playback on the veranda | Not started |
| 4 | Playback controls: next line, stop, choosing a script | Not started |

## Decisions

- A script is a `pool` collection owned by the group and marked `script`. The
  group's off-stage list (台下台词) stays, and is still said at random.
- A group can have several scripts.
- The editor is a dialog of its own, not the reader. It saves while typing.
- The editor has no stage, so an expression is seen in playback, not while
  choosing it. The prototype's small stage would have loaded both members'
  models each time and taken much of a phone's screen. Adding it later would
  not change the saved data.
- The editor shows the languages chosen with Aa, by the same rule as the
  off-stage lines: a line written only in the other language still shows.
- A line can change its model and expression, but not its motion, because
  playback has no motions.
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

`scriptLooks` in `groups.ts` works out how each line's speaker looks: the
line's own model and expression, else those of the same member's line before.
It counts only the lines a member says. A choice made before a line was given
to the other member therefore has no effect, and is back if the line is.
Playback must use the same function, so that it shows what the editor shows.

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
2. Work out each line's look with `scriptLooks`, as the editor does.
3. For each line, call `setState` with the expression, dispatch `express` with
   no end, then say the line. The listener keeps the look of their last line.
4. At the end, or when interrupted, clear the expression and restore the
   models the two had before.

## UI prototype

`prototype/group-script/` (ignored by Git) adds the feature to the real home
page without changing the site's files. Run
`node prototype/group-script/serve.mjs` and open
[127.0.0.1:4198](http://127.0.0.1:4198/). The first visit adds a sample group
with two scripts. `?clean` hides the review bar. The prototype still has the
small stage, which was dropped; `?layout=a` shows the editor without it.

One difference to settle in step 3: the prototype's playback also draws an
expression's background behind a chibi. The site will draw it for pictures
only, as the reader does.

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

### Step 2: Card entries and the editor

- [x] `home/group-card.ts`: 「台词集」 above 台下台词, with ＋ and one entry per
  script. The confirmation for deleting a group counts its scripts.
- [x] `home/script-editor.ts` and `script-editor.css`: name, lines, speaker,
  order, deletion, and each line's model and expression.
- [x] `avatar-ui/picker.ts`: `appearanceChoices`, the models and expressions
  without the popover, shared by the reader's picker and the editor. The
  reader's picker looks and works as before.
- [x] `home/card.ts`: `speakersOf`, the speaker chips, shared with the editor.
  The rows are not shared: the card's are single-line inputs in a list.
- [x] `ui/overlay.ts`: `openModal` takes `onClose` and `staysOnResize`, and
  focus goes back to a button that was drawn again, by its `data-ui-key`.
- [x] `main.ts`: a window resize closes popovers and dialogs, except one that
  asks to stay. Turning a phone would otherwise close the editor.
- [x] `groups.ts`: `scriptLooks`.

How the editor behaves:

- It saves while typing. 「完成」, ×, Escape or a click outside closes it.
- Enter starts the next line, said by the other member. Shift+Enter is a new
  line of text.
- The line being edited shows its tools: speaker, up, down and delete. A face
  opens that line's models and expressions, and carries the expression's mark.
- Lines left empty go when it closes. A script left without lines stays, and
  so does the old name when the name is left blank.
- A choice draws only the faces and the open choices again, never the text
  fields, so a model's expressions can arrive while someone is typing.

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
  place, and the editor's picker says so.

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
the off-stage list, saving and loading, a lost off-stage list, deletion,
validation and `scriptLooks`. [`app/tests/quotes.spec.ts`](../app/tests/quotes.spec.ts)
checks that a script is never said at random.
[`app/tests/scripts.spec.ts`](../app/tests/scripts.spec.ts) covers the entries
and the editor on the page: writing, order, speaker, name, deletion, languages,
models and expressions, and three phone sizes.

Checked 2026-12-30 for step 2:

- `npm run typecheck` and `npm run build:avatar` pass, and so do the six tests
  in `scripts` and the new one in `groups`.
- The whole frontend suite, without `chibi-faces` (it cannot load), has no new
  failures. 22 tests failed before this step too: `floating:394`,
  `reader:331`, `edit:276`, `figures:532`, six in `framing`,
  `marshmallow:238`, `quotes:655`, `home:363`, `410`, `1186`, `1251`, `1313`
  and `1434`, and four in `groups` that expect a group's name without spaces
  around the "x".
- On a busy computer `avatars:427`, `avatars:640`, `quotes:576`, `quotes:714`
  and `lift:58` can fail as well. Run alone they pass. The two in `avatars`
  were seen to fail the same way without this step.
- Two of the three production picker tests (`avatar/production:70` and `:109`)
  fail with and without this step.
- Looked at in Chrome at 1440, 844×390 and 390 pixels wide. Not tried: Safari,
  a real phone's keyboard, and uploaded PNGTuber or Live2D models in the
  editor.
