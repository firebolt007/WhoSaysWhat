# Character page design v2

**Status — Design draft, pending implementation.** The character page (「角色后台」)
is the home page. Users choose a cast, choose or create a collection, then press
「开始！」 to open that collection in the reader's text mode.

Start the [local prototype server](../prototype/README.md) to review the
[empty cast](http://127.0.0.1:8765/) or [five selected characters](http://127.0.0.1:8765/?cast=k,t,s,o,a).
The prototype shares choices across both pages until refresh. The persistence
rules below apply to the app.

See [Art direction v2](ART_DIRECTION_V2.md#character-page) for the scene
and [chibi poses](ART_DIRECTION_V2.md#chibi-poses). Follow the [UI guide](UI_IMPLEMENTATION_V2.md#character-page)
for the curtain, door and card layout. All growing lists support
[internal scrolling and mouse dragging](UI_IMPLEMENTATION_V2.md#scrolling-within-controls).

## 1. Home page and reader

```text
导入   导出全部   属性开启         万 WhoSaysWhat
              今天上场  ★桂  高杉  ＋    原作台词 ▾   开始！ →

                      Backstage scene                       ◀ 人物

                                                        ＋ 新角色
```

- **Home** owns the collection picker and 「＋ 新建台词集」 (New collection).
  Place the selected title just left of 「开始！」 on the curtain.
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
Both actions are available before choosing a cast or collection.

- 「导入」 opens the file picker. After validation, show the confirmation
  「导入 N 个台词集。原作备注将合并，同名用户台词集以副本导入。」 before merging.
- 「导出全部」 downloads `whosayswhat-backup.json` with the saved reader data,
  including collections, notes and model settings. To restore local models,
  import their files separately.

The reader retains 「分享」 and 「导出这个台词集」 for the current collection.

### Backstage languages

The Aa button beside 「属性开启」 opens the reader's display control with
「原文」 and 「翻译」. Both start on and at least one must stay on. Save this
preference for the backstage independently of each reader collection.
It applies to the card's 「台下台词」 fields, the [Book of Answers](ANSWER_BOOK.md)
and all speech bubbles, including originals already on screen.
If a line lacks the chosen language, show its
available text. New rows start with the selected fields. Changing the display
preserves both texts and the remaining time on an active bubble.

### Gintama content switch (属性开启 / 属性关闭)

Place a switch beside 「导入」 and 「导出全部」. Its label names the state:
「属性开启」 when on (the default), 「属性关闭」 when off. Turning it off hides
everything from Gintama across the site:

- **Built-in characters** (all of them are Gintama characters): the
  backstage scene, the roster (including 「已隐藏 N」), the cast strip and
  its menus, character cards, the reader's people panel and speaker chips.
  A built-in in the floating window leaves it, and none can be dragged out
  to float.
- **The original, 「原作台词」**: the collection picker lists only personal
  collections, the reader's address returns home, and 「搜索台词」, which
  searches the original only, leaves the reader's toolbar.
- **Shared links** import as usual: they carry a personal collection, and
  importing one opens neither the original nor a built-in.

Personal collections stay as they are, including lines copied from the
original and lines spoken by built-in characters, with their names and
colours.

Turning it off changes no saved choice: the cast, the main character,
hidden built-ins and the selected collection stay saved, and turning it on
restores them. While it is off, built-ins in the saved cast are left out;
if the main character is one, the first character left stands in. With the
original selected, the picker reads 「选择台词集」. Either way 「开始！」 waits
for a character and a collection of the user's own. There is no default
main character in either state.

## 2. Cast and collection picker

### Choosing characters

Keep 「今天上场」 (Today's cast) and ＋ fixed. Scroll the names between
them horizontally in one row. Give each name its full width with 0.85 em
between names. Mark the first name with ★. This character speaks on the
left in the reader. The others speak on the right.

Click a name to open the vertically scrolling cast menu. Show 「主视角」
beside the main character there. Click ＋ to open the roster. Dragging
the names scrolls the strip without opening the menu or changing the order.

- The first character added to an empty cast becomes the main character.
- Use the star on another cast member to make them the main character.
  The previous main character stays in the cast.
- Use × to remove a cast member. If the main character leaves, the first
  remaining member takes their place. Disable Start when the cast is empty.

### Choosing a collection

The picker groups 「原作台词」 and 「我的台词集」 (My collections), followed by
「＋ 新建台词集」. Mark the current selection. Keep the new-collection action
available even when no existing collection matches the chosen characters.
Scroll long menus vertically within the dropdown. Keep the curtain fixed.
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
and 「阿星的江户日记」 qualify. A collection featuring only 青禾 does not.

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

In a personal collection the reader offers just the current cast in both
「选择人物」 and the line editor. This includes automatic additions.
Return home to add someone outside that cast. See the [reader toolbar](FRONTEND_DESIGN_V2.md#33-text-mode-toolbar)
for the rules while the picker is open.

## 3. Backstage scene

Draw backstage figures at **112% of their base size**. Apply this scale to
chibis, full-body and half-body models, and groups. Keep full-body figures
anchored at the feet anywhere from the lower door rail to the front of the floor.

### Who appears

1. The veranda shows every character that is **not** in 「今天上场」. Cast
   members have gone on stage, so they never appear on the veranda,
   including characters added by the current collection. Adding a
   character to the cast sends it off the veranda; removing it brings it
   back. Hidden built-ins never appear.
   A character in the floating window appears there instead of on the veranda.
2. There is no random guest draw. A capacity remains only as a safety cap:
   above it, pick at random once per visit. The capacity will be set after
   checking how the figures fit the finished scene.
3. 「属性关闭」 hides the Gintama characters from the veranda, along with
   the rest of the site ([§1](#gintama-content-switch-属性开启--属性关闭)).

Groups form only on the veranda (§3 Character groups). To make a group with a
cast member, take it off the cast first.

Characters on the veranda continue their normal activities.

Start with the roster closed and the nameplates hidden. Hovering over the
right-edge triangle previews the roster. Keep it open as the pointer moves
into the list, then dismiss the preview on exit. Clicking or tapping the
triangle opens the roster until dismissed. Keyboard focus also reveals a
character’s nameplate, its separate cast control and its switch button.

| Target | Action |
| --- | --- |
| Click the character body | Trigger a reaction from the reaction table ([BACKSTAGE_BEHAVIOUR §2.8c](BACKSTAGE_BEHAVIOUR.md#28c-reaction-table)), per character: an off-stage line (「……」 when the list is empty), a face, a hop, or a supported expression or motion; asleep, it wakes up surprised. A click never changes the model (the switch button does). In a meeting of a group, a member first draws from the group’s lines assigned to them, then from their personal sources (§3 Group lines). The combined figure draws from the whole group list. Cast membership stays unchanged. |
| Drag a picture above its marshmallow | Pull sideways to tilt the picture or vertically to stretch or compress it. The base stays in place. Release to let it rebound, or press Escape to cancel. |
| Drag the marshmallow or a character without one | With reduced motion the entire picture works as a handle. Move the character within the scene. Picked up and put down, it reacts by the reaction table (a face; put down at a free place at the table, it sits there). Put down next to another character, the two meet at once (§3 Character groups); the heart shows if they form no group yet. Drop it onto the hanging lantern to open a floating window. |
| Heart (♡) above two characters in a meeting | Make them a group (§3 Character groups): listed under 「小组」 in the roster; the meeting goes on in group mode, under the pink ♡ bubble, for a fresh 15 s. |
| Hover over a character | Reveal their nameplate, cast control and, with two or more models, a switch button (⇄). Keep them visible while the pointer moves onto any of them. |
| Click a nameplate | Open the roster and highlight that character’s row. |
| Separate button beside the nameplate | Add the character to the cast. It leaves the veranda. |
| Switch button (⇄) after the cast control | Change to the character's next model, in the card's order (the chibi first), going round; a heavy one only within the model pool (nothing happens when none can show). The figure keeps it for the visit; it is not saved. It does not end a meeting while the members show as two figures (see §3 "A member's own model takes priority"). |
| Character in the right-hand roster | Open their card, even when they are outside the scene. |
| Book leaning against the folding screen | Open [「答案之书」](ANSWER_BOOK.md). Select one or more name slips and press 「翻书」 for a single answer. |

Keep ordinary interaction labels accessible. Leave the group gesture out of
the on-screen instructions so it can be discovered through play.

### Book of Answers

The [approved design and implementation steps](ANSWER_BOOK.md) cover the
book, the new translucent screen and the resulting change to half-body
placement. The slips include eligible characters already on stage. Opening
the book and choosing slips leave 「今天上场」 unchanged. A source link
opens the same temporary reader visit as a speech bubble.

### Half-body models

Use the framing of the **model currently on display**. A character can have
both full-body and half-body models. Apply the same rule to a
combined group's own model. The chibi and default stack are full-body.
Images, both imported and supplied with the site, also use the floor.
Each image has an optional marshmallow base, on by default. It follows
the visible lower edge of the first frame and turns, lifts and fades with
the image. At rest its height is 12% of the frame height, with a 2% overlap.
The cushion bends and stretches slightly with the picture as it rebounds.
With the base off the same edge rests on the floor with a contact shadow,
even for a cropped portrait. The picture stops roaming. It can still be
dragged and glides into place when a card opens or it needs to make room.
Live2D and PNGTuber models still use their
measured framing.
The screen and the table are always in the room, whatever the framings.
Beside the open card a half body stands in front as a whole body until the card closes.

- **Full body.** Walk on the open floor with a contact shadow. Pass behind
  or in front of the furniture, but never come to rest where it hides the
  feet.
- **Half body.** Use the solid tabletop on the right to hide the lower
  edge of half-framed animated models. Omit foot shadows. The translucent
  folding screen on the left lets passing figures show through.
- **Portrait size.** Keep the portrait size constant while dragging.
  When several figures share the table, fit each within its share of
  the available width.
- **Interaction.** Keep the nameplate and speech above the visible figure.
  Drag along the tabletop and keep the lower cut hidden at both ends.
  The pointer can still reach
  another character or the lantern. A drop away from those targets keeps
  the figure behind its assigned piece. Escape cancels the move.
- **Changing models.** Switch the model and its placement together.
  Remember the floor position separately from the offset behind the
  furniture. Recheck the bounds on resize and when returning from a
  floating window. Keep idle poses and hops within the available cover.

These rules apply only to the backstage scene. They leave the stage default,
reader layout and cast membership unchanged. See [model framing](READER_DATA_V2.md#model)
and the [desktop and phone examples](UI_IMPLEMENTATION_V2.md#half-body-models).

### Model changes

Characters walk, idle, sit, sleep, doze, spring, speak and hop. How each activity
looks (stepping instead of sliding, hops with squash and stretch) is in
[BACKSTAGE_BEHAVIOUR.md](BACKSTAGE_BEHAVIOUR.md) §2.3 and §2.8a. A figure
never crosses the scene's edges: arriving (back from the cast, back from
the floating window, a new character beside its card) it appears in a puff
where it stands; leaving (sent on stage, hidden) it disappears in a puff
where it is (§2.2).

A figure shows its chibi until its switch button (⇄) changes the model; a
model never changes on its own. The switch button goes through all the
character's models (§4 Models) and the figure keeps the one it reaches for
the visit. A model clicked on the open card shows on the figure beside the
card while the card is open (§4 Models). Decided 2026-12-26: the card's
backstage check marks and the random changes are gone.

**Model pool.** The chibi and image models are light. Live2D and PNGTuber
models are heavy and share a pool:

- At most 3 heavy models are loaded at once. The switch button skips a
  heavy model while no slot is free.
- The character whose card is open has priority for a slot while the card is
  open; another figure shows its chibi meanwhile if need be.
- Load one model at a time. A character keeps its current look until the new
  model is ready.
- These numbers are provisional.

Model changes are temporary. They leave the saved stage default and all
line settings untouched.

### Floating window

Drag a character or a combined group onto the hanging lantern. Release inside
the highlighted area to request the [native floating window](FLOATING.md).
Passing over the lantern alone has no effect. Escape cancels the drag.
A lantern drop never triggers a body click or creates a group.

- **Single character.** When members appear separately, only the dragged
  character floats. End any meeting involving that character.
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
  visible and none is in another meeting. Otherwise return eligible members
  separately. Keep the saved group, its models and its lines.
- **Failure.** If the browser cannot open the window, leave the figure and
  any meeting in place and show a brief message.

The reader keeps its existing drag gesture.

### Character groups (Easter egg)

Groups persist between visits. Decided 2026-12-26
([BACKSTAGE_IMPLEMENTATION step 10c](BACKSTAGE_IMPLEMENTATION.md#step-10c-groups)):
a group is made with the heart shown during a meeting. Redesigned
2026-12-26 ([step 10d](BACKSTAGE_IMPLEMENTATION.md#step-10d-meetings-that-last)):
a meeting lasts.

| Meeting | No saved group | Group already exists |
| --- | --- | --- |
| Two characters meet ([BACKSTAGE_BEHAVIOUR §2.11](BACKSTAGE_BEHAVIOUR.md#211-meetings)): always when one is put down next to the other, at once; by chance when they bump while wandering | For 5 s they stand together, each with a face, under a heart button (♡); then one walks away. Clicking the heart creates the group, lists it in the roster and starts group mode for a fresh 15 s. | No heart; for 15 s, with a group's own faces (BACKSTAGE_BEHAVIOUR §2.8a, `together`; two who form no group `greet`). At the group's chance, group mode: the pink ♡ bubble; otherwise only their faces. |

**Group size.** Two members for now; trios later.

**The name.** The members' names joined with "x", in the roster's order
(「桂x高杉」). It is not stored and cannot be edited: it follows a
renamed member.

**Group mode.** A group's meeting in group mode (at the group's chance,
or after the heart's click) shows the group figure (BACKSTAGE_IMPLEMENTATION
step 10e): the two figures disappear with a puff and one figure of the
group stands in for them for its 15 s, for now a placeholder picture
(the default chibi stack needs a lying pose; models of the group's own
come later). Like every meeting it ends after its time: the group figure
disappears, the two reappear side by side, and one walks away. A click on
the group figure says one of the group's lines (§3 Group lines); dragging
it, opening a member's card, sending a member on stage or deleting the
group ends it at once: the two reappear and stand. Until the group figure
is built, group mode shows a pink bubble with ♡ above the two standing
side by side, a click on a member reacts as usual, and switching a
member's model (⇄) does not end it. Neither bumps anyone else meanwhile. A group's meeting without group mode looks
like any meeting, with no heart, for its 15 s; deleting the group then
changes nothing.

**The roster.** After all the characters, one 「小组 N」 entry with an
expand button lists every group, and a group opens its card. While
「属性关闭」 hides a member, its groups are not listed.

**The group card.** Like a character card, headed 「小组卡」: the members'
chibis side by side, the group's name (from its members) and
「你结成的小组 · 保存在这个浏览器」; its members, a button each opening its
own card; the group's own off-stage lines (台下台词), each with its
speaker; 「删除小组」 at the foot. No colour picker: the members' colours
blend. No models yet: the group figure is a placeholder picture until
the stacked chibi and models the user adds (BACKSTAGE_IMPLEMENTATION step
10e), and no figure stands beside the card.

**Group lines.** Lines are added to the group's list only in the group card.
Each is said by one member, picked with the speaker chips on the line
(桂 | 高杉): a new line goes to the other member than the line above, the
first line to the first member. 「台下」 in the reader adds a shared line to
each member's own list, never to a group's. During a meeting of the two, a
member first draws from the group lines assigned to that member. If the
list has no matching dialogue, use the usual personal sources described in
§4 Speaking backstage. A combined figure can draw any line from the group
list. An empty draw shows 「……」.

**Deleting a group.** A group is never a speaker, so its lines exist only in
its own list. The confirmation only counts what will go, for example
「删除小组？ 5 句台下台词」, with no choice about affected lines.
Confirming 「删除小组」 removes the group and its lines (and its models,
once groups have them), and the card closes; a meeting in group mode
ends. Both individual characters and their data remain intact. A later
meeting's heart can create a fresh group.

**A member's own model takes priority.** During a meeting the
right-hand roster stays available. Clicking a member there opens their
character card as usual (pinned beside its card, it leaves the
meeting). Once a combined figure exists, changing a member's model (its
switch button, or a model clicked on its card, §4) ends the meeting, so
the member shows its own model; the saved group and its lines remain
intact. Until then the two members are separate figures, and a switch
leaves the meeting running.

**Checks**

- Put 桂 down next to 高杉. The heart shows at once, without moving the
  pointer; clicking it lists 「桂x高杉」 under 「小组」, and the two stand
  together with the pink ♡ bubble for 15 s; then one walks away.
- Leave a meeting of two who form no group alone: after 5 s one walks
  away, and the heart goes.
- In the group card, add a line for 桂: the chips show 桂; the next line
  goes to 高杉. Let 桂 and 高杉 meet and click 桂 until it speaks: it says
  the group's line; after the meeting, one of its own.
- Put them together again: no heart; at the group's chance the pink
  bubble, otherwise only their faces.
- Open the group card from the roster, add a line, close it and open it
  again: the line is there.
- During a meeting, switch 桂's model (⇄): 桂 shows the new model and
  the meeting carries on.
- Drop a pair on the lantern (with the combined figure, later). Check that
  it floats as one figure, with no duplicates on the veranda.
- Cancel deletion and verify that the group survives. Confirm deletion and
  verify that both characters keep their own models and lines. Their next
  meeting shows the heart again.

## 4. Character card

Keep the roster between the door rails. Scroll its rows vertically between
the heading and the fixed 「新角色」 control.
Click the portrait or name to open a card. The separate ＋ or − changes
cast membership directly.

Replace the roster with one full-height card on the right. The handle
stays on its rails. Keep back and close at the top and the hide or delete
and cast actions at the bottom. Back restores the roster. Close dismisses
the panel. Keep all sections together and scroll only the lists inside them.
On short landscape screens, place identity, palette and models beside the
lines, with appearances below both columns. See the [card layouts](UI_IMPLEMENTATION_V2.md#sliding-roster-and-character-card).

When the character is on the veranda, opening the card pins the character
beside it and moves nearby characters clear. Release the character when the
card closes. Opening a cast member's card leaves the scene unchanged.

The card has a 「上场」 / 「下场」 button for its character. 「上场」 adds the
character to the cast: it leaves the veranda, and the card stays open.
「下场」 removes it from the cast: it returns to the veranda, into view and
pinned while the card is open.

Keep the name, origin, local
storage notice and colour palette at the top of an individual character's card.
A built-in's name is read-only; a user character's name is edited in place.
There is no 「恢复默认」 (reset) or 「复制角色」 (duplicate).

### Models

Scroll model tiles horizontally in a single row. Dragging the row leaves
the default unchanged. Click a model tile to save it as that character's
stage default, which the reader uses. Highlight the default tile with a
border. There is no separate model star. The cast star still controls the
main character.

When the selected tile is an image, show 「关闭底座」 or 「开启底座」 beside
「模型」. The button changes only that image's backstage base. Show a small
cream-pink cloud under each enabled image thumbnail, including unselected
images. The setting is independent of the stage default and survives
switching models. Chibi, Live2D and PNGTuber tiles have no base control.

A clicked tile also shows that model on the figure beside the card while
the card is open: drawn in front of everything, a half body standing as a
whole body. Closing the card brings back the figure's own model (its chibi,
or what its switch button chose). Pressing the figure's switch button
meanwhile goes on from the shown model, and that one stays. A model added
with 「导入并使用」 shows the same way. There are no backstage check marks
(removed 2026-12-26): on the veranda a figure changes its model only with
its switch button (§3 Model changes).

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
  Keep the heading and ＋ fixed. Give the list the remaining height and
  scroll its lines vertically. Preserve text selection in the fields.
  Edit Japanese and Chinese inline, press Enter to insert the next line, use ＋ to add a line,
  and use × to remove one.
- **Speaking backstage.** When a click triggers speech, 高杉 and 桂 draw
  from the original and their own off-stage lists. A user character draws
  from all personal collections and their own list. Each source has an
  equal chance when both are available. If only one is available, use it.
  If neither provides a line, show 「……」.
  [QuoteLibrary](../app/src/quotes.ts) prepares one automatic line per
  visible speaker. For user characters, each nonempty solo dialogue line
  in any personal collection has equal weight regardless of which collection
  is open. The buffer keeps the collection and line IDs, reads the latest
  text when used, and redraws if the line no longer qualifies.
  For 高杉 and 桂, use the original character index, keeping reading groups
  together and skipping translations shared across groups. For random originals, skip
  a line if it or the previous dialogue in the episode ends in a continuation
  dash (such as 「―」 or 「-」). Ignore annotations when looking back, even
  across a speaker change. Skip pure interjections, laughs, panting and grunts.
  Keep short replies and lines that also contain speech. These subtitle
  filters apply only to the original. Avoid the last five draws when the
  chosen source has alternatives. Count a pool copy and its direct source
  as a repeat using `copiedFrom`, including all subtitles of a reading group.
  A missing source never prevents a pool copy from being spoken. Drawing
  leaves saved collections, off-stage lists and the current episode unchanged.
- **Opening a spoken line.** Original and personal collection quotes show
  a link in the bubble. Hovering over the bubble or focusing the link keeps
  it visible. Off-stage lines, including copies with `copiedFrom`, and 「……」
  have no link. The link opens the reader in text mode at the highlighted
  line with the speaker as 主视角. Personal collections add their other
  speakers as usual. Returning to the backstage restores the previous cast,
  collection and episode. Edits to the collection are saved as usual.
  Reloading the page or going forward opens the reader with the saved
  selection. The browser history keeps no quote position.
- **「出现在」** (Appears in) lists collection names as **read-only labels**.
  Keep the heading in place and scroll the labels horizontally on one row.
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

When the door is closed, click the small 「＋ 新角色」 sign on the floor
at the bottom right. It opens the creation dialog directly. Hide the sign
while the roster or a card is open. The roster footer opens the same dialog.
Closing the door restores the sign, including when the cast is empty.

The dialog requires a non-blank name and
offers a robe colour with a preselected swatch. On creation, the character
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
