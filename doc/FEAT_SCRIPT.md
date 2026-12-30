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
| 2 | Entries on the group card, and the editor | Done 2026-12-30, committed in `9c52006` |
| 3 | Playback on the veranda | Done 2026-12-30, committed in `d371717` |
| 4 | Playback controls: choosing a script, next line, stop | The menu done 2026-12-30, not committed; the rest not started |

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

A model has two inputs for its face: the **expression** (the reader's choice
for a line) and the **face word** in its pose (what the figure is doing:
`neutral`, `sleepy` and so on). The face word wins. The backstage sends one on
every frame, `neutral` for a figure that just stands, so an expression alone
stays hidden there. The reader sends none.

`poseOf` in [`app/src/figures/motion.ts`](../app/src/figures/motion.ts) makes
an exception: while a passing expression has time left and names no face, no
face word is sent and the model's own expression shows. Playback holds this
exception for the whole script (`express` with `lasts: Infinity`) and ends it
with `lasts: 0`. It does not translate expressions into face words, because
most expressions have no matching word.

### Playback

| Part | Where |
| --- | --- |
| The script as a list of lines, with every model read first | `scriptLines` in [`app/src/home/script-play.ts`](../app/src/home/script-play.ts) |
| Where the two stand | `sideBySide` in the same file |
| Starting, line by line, and ending | `play`, `perform` and `endPlay` in [`app/src/home/scene.ts`](../app/src/home/scene.ts) |

The performance belongs to the meeting (`Ongoing.play`), so whatever ends a
meeting ends the script: a drag, opening a member's card, sending a member on
stage, deleting the group, or leaving the page.

1. 「播放」 is pressed. With several scripts a menu opens and one is chosen;
   with one it starts at once. The meeting waits, and the button says 「准备中…」 while
   the models are read. A PNGTuber took about ten seconds the first time on the
   development server; portraits took about 15 ms.
2. Both put on the model of their first line behind the group figure, which
   then comes apart.
3. Each line: the speaker puts on its model and expression and says it. The
   next one starts 0.35 s after the bubble goes. The listener keeps the look of
   their own last line.
4. Three seconds after the last line both get their own models back, and one
   walks away as after any meeting.

## UI prototype

`prototype/group-script/` (ignored by Git) adds the feature to the real home
page without changing the site's files. Run
`node prototype/group-script/serve.mjs` and open
[127.0.0.1:4198](http://127.0.0.1:4198/). The first visit adds a sample group
with two scripts. `?clean` hides the review bar. The prototype still has the
small stage, which was dropped; `?layout=a` shows the editor without it.

The prototype's playback also draws an expression's background behind a chibi.
The site draws it for pictures only, as the reader does.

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

- [x] `figures/machine.ts`: `express` takes `lasts`, and `appear` takes
  `facing`.
- [x] `home/script-play.ts`: `scriptLines`, `asChibi` and `sideBySide`.
- [x] `home/scene.ts`: 「播放」 on the group figure's tag, and the performance.
- [x] The background of a picture's own expression (`background` in
  `avatar/scene.ts`), which the backstage did not draw before.
- [x] The models of the script are kept through a redraw of the home page, and
  the switch button's choice is not touched.
- [x] The two stand by their widths, clear of the book and in front of any
  furniture they would be behind, on a phone too. Once in front they stay
  there for the whole script.
- [x] The chibi takes the place of a half-body model, of one that cannot be
  read, and of a Live2D or PNGTuber when three are already shown.
- [x] Clicks and hovers cause no reactions during a script, because a reaction
  would put a face over the line's expression.
- [ ] The editor's picker does not yet say that a half-body model will be
  played by the chibi.

Until step 4 is finished a script is stopped by dragging one of the two.

### Step 4: Controls

- [x] A menu on 「播放」 when there are several scripts (`pressPlay` in
  `home/scene.ts`, the menu itself in `home/script-menu.ts`; the scene does
  not import `ui/overlay.ts`, because it also runs without the app's page). `playableScripts` in `groups.ts` lists them in the order
  of the group card, without those that say nothing.
  - The meeting waits while the menu is open (`Ongoing.choosing`) and goes on
    with the time it had left when the menu is closed.
  - Escape or a click outside closes it, and so does dragging the group or
    anything else that ends the meeting.
  - `closeOverlay` in `ui/overlay.ts` now gives focus back before it clears
    `aria-expanded`: the tag is shown only while its button is expanded,
    focused or under the pointer, and a hidden button cannot take focus.
- [ ] Progress, next line and stop below the two.
- [ ] A click on either figure goes to the next line.

## Known gaps

- Importing a backup does not restore groups, so their off-stage lines and
  scripts are lost, although 「导出全部」 includes them. This was already so
  for groups and their lines.
- 「播放」 is on the group figure only, and that figure appears by chance (half
  of the times the two meet).
- Other figures can walk behind the two while they play.
- Not tried on the page: a half-body model and Live2D. The half-body rule is
  covered by a unit test.

## Tests

[`app/tests/groups.spec.ts`](../app/tests/groups.spec.ts) covers scripts beside
the off-stage list, saving and loading, a lost off-stage list, deletion,
validation and `scriptLooks`. [`app/tests/quotes.spec.ts`](../app/tests/quotes.spec.ts)
checks that a script is never said at random.
[`app/tests/scripts.spec.ts`](../app/tests/scripts.spec.ts) covers the entries
and the editor on the page: writing, order, speaker, name, deletion, languages,
models and expressions, and three phone sizes.
[`app/tests/script-play.spec.ts`](../app/tests/script-play.spec.ts) covers
playback: the lines prepared, the chibi stand-ins, where the two stand, a held
expression, two scripts played on the page, one with a portrait, a redraw
and a drag, and the menu: the meeting waiting, closing it, choosing a script,
and dragging the group away.

Checked 2026-12-30 for the menu of step 4:

- `npm run typecheck` passes, and so do the nine tests in `script-play`.
- The whole frontend suite, without `chibi-faces`, has no new failures. 21 of
  the 22 known ones failed again. Nine more failed on the busy computer; run
  again, eight passed at once and `lift:58` in five of five later runs.
- `quotes:738` passes or fails by chance: a character that happens to be
  dozing only wakes at the first click and says nothing.
- Looked at in Chrome at 1440, 390 and 844×390 pixels wide.
- Run the suite from the repository root. From `app/` the tests do not find
  their sample files.

Checked 2026-12-30 for step 3:

- `npm run typecheck` passes, and so do the seven tests in `script-play`.
- The whole frontend suite, without `chibi-faces`, has no new failures. Of the
  22 known ones listed under step 2, 21 failed again and `quotes:655` passed.
  Seven more failed on the busy computer (`floating:363`, `home:1530`,
  `home:2182`, `answer-book:188`, `lift:58`, `reader:459`, `reader:512`) and
  passed when run alone.
- `home:1186`, `1251`, `1313` and `1434` stop at outdated labels (「青禾x白露」
  without spaces, 「小组 1」) before they reach the meeting code. Temporary
  copies with the labels corrected pass.
- Looked at in Chrome at 1440, 390 and 844×390 pixels wide, with a script of
  two portraits, a PNGTuber and a chibi.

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
