# Character page design v2

**Status — Design draft, pending implementation.** The character page (「角色后台」)
is the home page. Users choose a cast, choose or create a collection, then press
「开始！」 to open that collection in the reader's text mode.

This document records the decisions from the character page review. Use the
interactive prototype for layout and interactions that remain unchanged. Start
the [local prototype server](../prototype/README.md) and open the Characters
board (`board.html?board=Characters.dc.html`). The source file
[Characters.dc.html](../prototype/project/Characters.dc.html) does not render on its own. The Chinese labels below match the interface.

See [Art direction v2](ART_DIRECTION_V2.md#character-page) for the veranda
scene, lighting, control trial and [chibi poses](ART_DIRECTION_V2.md#chibi-poses).

## 1. Home page and reader

```text
銀魂台詞    角色后台                       导入   导出全部
─────────────────────────────────────────────────────────
今天上场    ★ 桂 主视角 ×    高杉 ☆ ×     [ 原作台词 ▾ ]  开始！

                Backstage scene                 ◀ Roster

                                      ＋ 新角色
```

- **Home** owns the collection picker and 「＋ 新建台词集」 (New collection).
  The picker replaces the prototype's collection count. It shows the selected
  title and sits immediately to the left of 「开始！」 (Start).
- **Start** is the only reader entry in the home page header. Remove 「阅读页 →」.
  Start always opens text mode, even after the last visit ended in stage mode.
  Users can switch to stage mode in the reader.
- **Reader** keeps the back link to 「角色后台」 and inline renaming for personal
  collections. Remove the collection dropdown and adjacent new-collection button
  from its title row. Return home to browse collections or create an empty one.
  In the reader, 「＋ 新建台词集并加入」 creates a collection directly from
  selected lines without interrupting reading.

| Visit | Main character | Other cast members | Collection |
| --- | --- | --- | --- |
| First visit | None | None | 「原作台词」 (Original) |
| Return from the reader or reopen the site | Restore the last main character | Restore the last cast | Restore the last selection |

The first visit starts with an empty cast: 「还没有人上场」, and 「开始！」 is
disabled until someone is added.

Selections persist in this browser. The reader's people panel and the home page
share the same cast. Returning home preserves the distinction between manual
and automatic cast members described below.

### Import and backup

Place 「导入」 (Import) and 「导出全部」 (Export all) in the home header.
Keep the storage reminder 「我的台词集 · 保存在这个浏览器里」 with these controls.
Both actions are available before choosing a cast or collection.

- 「导入」 opens the file picker. After validation, show the confirmation
  「导入 N 个台词集。原作备注将合并，同名用户台词集以副本导入。」 before merging.
- 「导出全部」 downloads `whosayswhat-backup.json` with the saved reader data,
  including collections, notes and model settings. To restore local models,
  import their files separately.

The reader retains 「分享」 and 「导出这个台词集」 for the current collection.

## 2. Cast and collection picker

### Choosing characters

「今天上场」 (Today's cast) shows the main character first, marked with a star
and 「主视角」. The main character speaks on the left in the reader. The other
characters appear in order and speak on the right.

- The first character added to an empty cast becomes the main character.
- Use the star on another cast member to make them the main character.
  The previous main character stays in the cast.
- Use × to remove a cast member. If the main character leaves, the first
  remaining member takes their place. Disable Start when the cast is empty.

### Choosing a collection

The picker groups 「原作台词」 and 「我的台词集」 (My collections), followed by
「＋ 新建台词集」. Mark the current selection. Keep the new-collection action
available even when no existing collection matches the chosen characters.
「台下台词」 (off-stage lines) stay out of this picker.

1. **Filter by the manual cast.** Include every collection featuring **at least
   one** manually chosen character. A collection can include other characters.
   Always list the current selection and empty collections, even when they
   match no one. With an empty cast, list every collection.
2. **Select a personal collection.** Keep the manual cast and main character.
   Add any missing speakers from the collection automatically, once each.
3. **Switch collections.** Discard the previous automatic additions and compute
   them again for the new selection. The manual cast remains in place.
   Removed automatic members return.
4. **Select the original.** Keep only the manual cast. The original currently
   features 桂 and 高杉. This exception still applies as more characters join
   the original.

For example, with 桂 as main and 高杉 also chosen manually, both 「高杉语录」
and 「阿星的江户日记」 qualify. A collection featuring only 冲田 does not.

| Selection | Manual cast | Automatic additions | Cast shown |
| --- | --- | --- | --- |
| 「阿星的江户日记」 featuring 阿星 and 桂 | ★ 桂, 高杉 | 阿星 | ★ 桂, 高杉, 阿星 |
| Switch to 「高杉语录」 | ★ 桂, 高杉 | None | ★ 桂, 高杉 |
| Select 「原作台词」 with only 桂 chosen manually | ★ 桂 | None | ★ 桂 |

**Changing the cast after selecting a collection.**

- Starring or moving an automatic member makes them a manual member.
  They stay in the cast when the collection changes.
- × on an automatic member removes them until the collection changes.
  Adding them again from the roster makes them a manual member.
- A cast change never changes the selected collection, even when the
  collection no longer matches anyone in the manual cast. The selection stays
  in the picker as described in rule 1.

## 3. Backstage scene

### Who appears

1. The veranda shows every character that has at least one model checked
   for the backstage (§4 Models) and is **not** in 「今天上场」. Cast members
   have gone on stage, so they never appear on the veranda, including
   characters added by the current collection. Adding a character to the
   cast sends it off the veranda; removing it brings it back. A character
   with nothing checked never appears. Hidden built-ins never appear.
   A character in the floating window appears there instead of on the veranda.
2. There is no random guest draw. A capacity remains only as a safety cap:
   above it, pick at random once per visit. The capacity will be set after
   checking how the figures fit the finished scene.
3. 「显示银魂人物」 (Show Gintama characters) defaults to on. Turning it off
   hides the Gintama characters from the veranda.

The switch affects only the backstage scene. It leaves the right-hand roster,
cast, main character, collection picker and reader unchanged. For example,
switching off 「显示银魂人物」 hides 冲田 from the veranda; 冲田 remains
available from the roster and can still join the cast.

Groups form only on the veranda (§3 Character groups). To make a group with a
cast member, take it off the cast first.

Characters on the veranda continue their normal activities.

Start with the roster closed and the nameplates hidden. Hovering over the
right-edge triangle previews the roster. Keep it open as the pointer moves
into the list, then dismiss the preview on exit. Clicking or tapping the
triangle opens the roster until dismissed. Keyboard focus also reveals a
character’s nameplate and its separate cast control.

| Target | Action |
| --- | --- |
| Click the character body | Trigger a random interaction such as a change to another of the character's checked models (within the model pool), an off-stage line (「……」 when the list is empty), or a supported expression or motion. A group encounter changes nothing: a member shown separately reacts as usual, and a combined group display picks from the group's own models, its chibi and its lines (§3 Group lines). A random model change is temporary and never ends an encounter. Cast membership stays unchanged. |
| Drag the character body | Move the character within the scene. Drop onto another character to create or edit a group, or onto the hanging lantern to open a floating window. |
| Hover over a character | Reveal just their nameplate and cast control. Keep them visible while the pointer moves onto either control. |
| Click a nameplate | Open the roster and highlight that character’s row. |
| Separate button beside the nameplate | Add the character to the cast. It leaves the veranda. |
| Character in the right-hand roster | Open their card, even when they are outside the scene. |

Keep ordinary interaction labels accessible. Leave the group gesture out of
the on-screen instructions so it can be discovered through play.

### Random model changes

Characters walk, idle, sleep, speak and hop as in the prototype. They can also
occasionally change appearance **during the visit**. Each character switches
at random among the models checked for the backstage (§4 Models). With one
checked model, it keeps that model.

**Model pool.** The chibi and image models are light and switch freely.
Live2D and PNGTuber models are heavy and share a pool:

- All characters together may check at most 8 heavy models. Checking another
  is refused with 「太多人啦」 until the user unchecks a heavy model.
- At most 3 heavy models are loaded at once. Over time the pool rotates
  through every checked heavy model: one active model is released and the
  next waiting one loads, so the active set slides (a, b, c → b, c, d).
- The character whose card is open has priority for a slot while the card is
  open; the others take turns.
- Load one model at a time. A character keeps its current look until the new
  model is ready.
- A character whose checked models are all heavy and none is loaded shows its
  chibi meanwhile, even if the chibi is unchecked.
- These numbers are provisional.

Pause random changes for the character whose card is open. Resume them when
the card closes. Both spontaneous and body-click changes are temporary. They
leave the saved stage default and all line settings untouched.

### Floating window

Drag a character or a combined group onto the hanging lantern. Release inside
the highlighted area to request the [native floating window](FLOATING.md).
Passing over the lantern alone has no effect. Escape cancels the drag.
A lantern drop never triggers a body click or creates a group.

- **Single character.** When members appear separately, only the dragged
  character floats. End any encounter involving that character.
- **Combined group.** Drag the pair or trio as one figure, whether it shows
  the default stack or a custom group model. The whole group shares one
  window. Hide the temporary editor entry while the group floats.
- **While floating.** Start with the current appearance. Hide the figure on
  the veranda and mark each affected roster row 「浮窗中」. A group uses its
  own models and chibi. Model and expression changes in the window are
  temporary. Keep the cast, viewpoint, collection and saved defaults intact.
- **Replacement and close.** A new drop replaces the current character or
  group in the same window. Return the previous figure to the veranda on
  replacement or close. Restore the combined group if all members are still
  visible and no other encounter is active. Otherwise return eligible members
  separately. Keep the saved group, its models and its lines.
- **Failure.** If the browser cannot open the window, leave the figure and
  any encounter in place and show a brief message.

The reader keeps its existing drag gesture.

### Character groups (Easter egg)

Groups persist between visits. Only a deliberate overlapping drop can create
a group. Once it exists, any encounter between its members reveals a temporary
editing entry in the right-hand roster. Keep individual entries available.
The cast, viewpoint, collection and guest selection stay unchanged.

| Encounter | No saved group | Group already exists |
| --- | --- | --- |
| Drag and drop to overlap | Create the group and reveal its editor entry. | Reveal the same group's editor entry in either drag order. |
| Characters meet while wandering | Continue separately without creating a group. | Reveal the editor entry whether the members merge or stay separate. |

**Group size.** A group has two or three members. A drop counts only the
dragged character and the topmost body under the pointer.

- Dropping a character onto another character makes or reveals a pair.
- Dropping a third character onto a pair's stack makes or reveals a trio.
  The trio is a separate group from the pair, with its own models and lines.
- Dropping onto a trio's stack ends the drag without creating anything.
- A trio's natural encounter needs all three members together, for example
  the third member reaching the pair's stack.

**Creating and editing.** Pause the dragged character's movement and random
model changes during the drag. Suppress the normal click interaction. Cancel
or release away from both the lantern and other characters to end the drag
without opening anything.

A deliberate drop holds the members together while the user accesses the
roster. Opening the group editor during either kind of encounter keeps it
open until dismissed. Closing the editor releases the members. Hide the entry
when the encounter ends. There is no permanent group list, create button or
tutorial.

A new group can appear immediately using the [default chibi stack](ART_DIRECTION_V2.md#chibi-poses).
The editor manages the group's own models and off-stage lines. Blend the
members' current colours automatically and omit the colour picker.

**Group lines.** Lines are added to the group's list only in the group editor.
「台下」 in the reader adds a shared line to each member's own list, never to
a group's. When the group speaks in the scene, it picks at random from its
own lines and its members' off-stage lines. It only shows a member's line:
the group editor neither lists nor edits it, and no copy is made. With no
lines anywhere, the group says 「……」.

**Deleting a group.** A group is never a speaker, so its lines exist only in
its own list. The confirmation only counts what will go, for example
「删除小组？ 2 个模型 · 5 句台下台词」, with no choice about affected lines.
Confirming 「删除小组」 removes the group, its models and its lines. Both
individual characters and their data remain intact. A later deliberate
overlap can create a fresh group.

**Free movement.** At each natural encounter of a saved group, reveal the
entry and randomly choose the visual outcome once. Either show a single group
model briefly or leave the members visible separately. Let them resume
wandering when the encounter ends.

**A member's own model takes priority.** During an encounter the right-hand
roster stays available. Clicking a member there opens their character card as
usual, and the encounter continues while the card is open. Changing that
member's checked backstage models in the card (§4) ends the encounter:

- clear any combined display and release the members;
- hide the temporary group entry;
- do not retrigger until the members separate and meet again.

The saved group, its models and its lines remain intact.

**Checks**

- Let 桂 and 高杉 meet before discovery. No group or editor entry appears.
- Drag 桂 onto 高杉, add a group model and a line, then close the editor.
  Verify that the entry disappears. Drag 高杉 onto 桂 to recover the same data.
- Let the same pair meet naturally. Verify the editing entry appears for
  both visual outcomes and can open the same saved group.
- During an encounter, open 桂's card from the roster. The group stays
  together. Choose another model for 桂. 桂 appears in that model, the
  members separate and the entry disappears. Verify that the group and its
  content return on the next encounter.
- Drop a pair and then a trio on the lantern. Check that each floats as one
  figure, with no duplicates on the veranda. Switch to a solo character or
  close the window and verify that the group returns with its models and lines.
- Cancel deletion and verify that the group survives. Confirm deletion and
  verify that both characters keep their own models and lines. Subsequent
  natural encounters leave them separate until the group is created again.

## 4. Character card

Keep the prototype's right-hand panel. When the character is on the veranda,
opening its card brings it into view beside the panel and pins it there until
the card closes; nearby characters move clear. A cast member is not on the
veranda, so opening its card changes nothing in the scene.

The card has a 「上场」 / 「下场」 button for its character. 「上场」 adds the
character to the cast: it leaves the veranda, and the card stays open.
「下场」 removes it from the cast: it returns to the veranda, into view and
pinned while the card is open.

Keep the name, origin, local
storage notice and colour palette at the top of an individual character's card.
A built-in's name is read-only; a user character's name is edited in place.
There is no 「恢复默认」 (reset) or 「复制角色」 (duplicate).

### Models

Click a model tile to save it as that character's stage default, which the
reader uses. Highlight the default tile with a border. There is no separate
model star. The cast star still controls the main character.

A small check mark at the bottom right of each tile turns that model on or off
for the backstage, independently of the default. A character may have several
models checked and switches between them backstage (§3 Random model changes).
By default only the chibi is checked. With nothing checked, the character does
not appear on the veranda. Checking a heavy model may be refused with
「太多人啦」 (§3 Model pool).

Keep the chibi available permanently. The add control supports images or frame
sequences, PNGTuber and Live2D. If the saved default is deleted, fall back to
the chibi. A character starts with their saved default in a new collection.
A model chosen on a line carries forward to that character's later lines
until the next explicit choice.

### Off-stage lines and appearances

- **「台下台词」** (off-stage lines) is managed entirely in the character card.
  The reader can add or remove lines from this list in text and stage modes.
  The list itself never opens as a reader collection. Every line in it
  belongs to the character: 「台下」 in the reader adds a copy, so editing a
  line here leaves its source collection unchanged, and the reverse.
  Keep the prototype's full scrollable list. Edit Japanese and
  Chinese inline, press Enter to insert the next line, use ＋ to add a line,
  and use × to remove one. Backstage, a body click may make the character say
  one of these lines; with an empty list the character says 「……」.
- **「出现在」** (Appears in) lists collection names as **read-only labels**.
  Clicking a label does nothing. Only the top picker selects a collection.

### Character management

Follow the [v2 data draft](READER_DATA_V2.md#creating-and-deleting) for model
ownership, hiding and deletion. Built-ins can be hidden but not deleted.
Hidden built-ins collect in a 「已隐藏 N」 entry at the bottom of the
right-hand roster. Clicking a name there shows the character again, backstage
and outside the cast. The entry is absent when nothing is hidden.
Before deleting a user character, show the affected collections and line counts,
and list the groups that will be deleted with them. Hiding a built-in keeps
its groups, but they stay inactive until the built-in is shown again.
Let the user delete the affected lines, reassign them or leave them unassigned.

## 5. Creating a character

Keep the existing 「＋ 新角色」 flow. The dialog requires a non-blank name and
offers a scarf colour with a preselected swatch. On creation, the character
drops into the scene as a rounded chibi and their card opens. They start outside
the cast with an empty off-stage collection. Models can be added later.

## 6. Handoff to the other v2 drafts

- [Frontend design](FRONTEND_DESIGN_V2.md) covers the reader header, text
  editing and stage mode. Its §3.2 describes how the reader updates off-stage lines.
- [Reader data](READER_DATA_V2.md#everything-saved-in-localstorage) stores
  the manual cast in `settings.main` and `settings.others`, the selection in
  `settings.collectionId`, and removed automatic members in
  `settings.castDismissed`. Automatic additions are computed, not stored.
  The backstage appearance may differ from `defaultModelId` during a visit.
