# Frontend design v2

**Status: draft.** This document covers the reader page and its connection to
the [character page](CHARACTER_PAGE_V2.md). See §5 for open design questions.

UI labels are given in 「」 exactly as they appear on the site.

## 0. Sources

| Source | Role |
| --- | --- |
| This document | The design. It changes the current site where it says so. |
| The current site's code (`app/src/`) | **Everything this document does not specify keeps the current behaviour, labels included.** Code references below point to it. |
| [Reader prototype](http://127.0.0.1:8765/#reader) and [UI implementation guide](UI_IMPLEMENTATION_V2.md#text-reader) | Layout, controls and interaction examples. Start the [local server](../prototype/README.md) to try them. Reloading resets sample edits. |
| `doc/READER_DATA_V2.md` | Data: characters, models, lines, collections |
| `doc/FRONTEND_UI_MAP.md`, `doc/AVATARS.md`, `doc/FLOATING.md` | The current site's UI, avatars and floating window in more detail |

See [Art direction v2](ART_DIRECTION_V2.md#reader) for the reader palette,
character colours and typography.

## 1. Site structure

| Page | Status |
| --- | --- |
| **Character page** (home): manage characters, choose the cast and choose or create a collection | [Character page design](CHARACTER_PAGE_V2.md) |
| **Reader page:** read, edit and stage a collection | §3 |

The separate collection editor page (「我的台词集」) is merged into the reader page.

**From home to the reader.** Pressing 「开始！」 opens the selected collection
in text mode, even if the previous visit ended in stage mode. Home has no
separate 「阅读页 →」 link.

**Temporary visits from backstage.** Links in speech bubbles and the
[Book of Answers](ANSWER_BOOK.md#text-attribution-and-navigation) share the
same reader entry. Open the source in text mode, make the speaker the main
character and highlight the line. Personal collections add their other
speakers as usual. On return, restore the previous cast, dismissals,
collection and episode. Save edits without persisting the temporary cast.
Reload and browser Forward use the saved selection.

**Reader navigation.** Keep 「銀魂台詞」, the caption `WHO SAYS WHAT / 銀魂` and
the back link 「← 角色后台」. Both the brand and the back link return home with
the current cast and collection preserved. Remove the old 「阅读」 and
「我的台词集 N」 navigation links.

## 2. Global rules

These are unchanged from the current site (`overlay.ts`, `main.ts`) unless marked *new*.

- ***New:* scrolling within controls.** Use [the shared scrolling rules](UI_IMPLEMENTATION_V2.md#scrolling-within-controls)
  for header initials, picker rows and speaker chips. Allow touch, wheel,
  trackpad and mouse drag. Once movement reaches 5 px along the scroll
  axis on an overflowing list, suppress the click on release.
- **Popovers and modals:**
  - One at a time; clicking the trigger again closes it.
  - An outside click only closes it. That click does nothing else, except that one avatar-picker trigger can switch straight to another.
  - Esc closes it and returns focus to the trigger.
- **Esc with no popover open:**
  - while editing a line, selects that line (§3.5, *new*);
  - otherwise, clears the selection.
- ***New:* clicking empty space** (anything that is not a line, a control or an open popover) does three things:
  - ends editing;
  - clears the selection;
  - closes popovers.
- **Touch:**
  - controls that appear on mouse hover appear after a 450 ms long press, and hide after 3.5 s;
  - fold hints read 「轻触展开」 instead of 「悬停预览 · 点击展开」.
- **Toast:**
  - Bottom centre. It hides after 5 s; hovering pauses it, and it hides 2.5 s after the mouse leaves.
  - Actions add 「撤销」 (undo) and, where useful, 「去编辑」, plus 「×」 to close.
  - 「去编辑」 now switches the reader page to the collection concerned. There is no editor page.
- **Storage:** all reader data stays in the browser (`doc/READER_DATA_V2.md`).

## 3. Reader page

### 3.1 Layout (*new*)

Keep the 「文字 / 逐句」 switch visible in both modes. Text mode uses the
fixed header below and scrolls the content area. Stage mode replaces the
header with one compact row and a thin progress bar (§3.6).

```
┌ 銀魂台詞   ← 角色后台 ──────────────────────────────────────────┐  fixed
├ [Title]                      [people ▾] 🔍 Aa │ [文字 | 逐句]       ┤  fixed
├ N 句 · description    按原作排序  分享  ⋯                          ┤  fixed
├ Progress bar (§3.4)                                              ┤  fixed
├──────────────────────────────────────────────────────────────────┤
│ Text content (§3.5)                                              │  scrolls
│                      [selection bar, pinned to its bottom]       │
└──────────────────────────────────────────────────────────────────┘
```

At narrow widths the header rows wrap, and text mode becomes a single column. Lines keep
their left or right alignment.

### 3.2 Collection header in text mode

This merges the reader header with the editor's title area (`renderReader()`,
`renderEditor()`).

The [home page](CHARACTER_PAGE_V2.md#import-and-backup) handles 「导入」 and
「导出全部」. The reader header starts with the title row directly below navigation.

**Title row:**
- **The title.** For the user's own collections it is an in-place text field: Enter confirms, and an empty name becomes 「未命名台词集」. The original collection shows a plain title.
- To browse collections or create an empty one, return to 「角色后台」.
  The reader title has no dropdown or adjacent ＋ button. The selection bar's
  「＋台词集」 action (§3.5) can create a collection from the selected lines.
- The reader opens only the original and personal collections. Manage 「台下台词」
  (off-stage lines) in the [character card](CHARACTER_PAGE_V2.md#off-stage-lines-and-appearances).
  In text and stage modes, 「台下」 and 「从台下移除」 update the speaker's list
  in place. These actions keep the current collection open and omit 「去编辑」.

**Subtitle row:** 「N 句 · description」, as on the current editor.

| Collection | Description |
| --- | --- |
| Original | 「原作台词：可修改备注、模型与状态 · 当前第 N 集」 |
| User's own | 「拖动排序，点文字直接编辑」 |

Plain text buttons follow the description:
- **「按原作排序」** (not for the original collection): sorts copies with an original source by episode and time. Keep lines without a timestamp after the preceding sourced line. It can be undone.
- **「分享」:** the share-link panel.
- **「⋯」:** a menu with 「导出这个台词集」, and 「删除台词集」 for the user's own collections only. After deleting, the reader returns to 「角色后台」 with 「原作台词」 selected; 「撤销」 restores the collection and its selection.

**Sharing and privacy.** Both 「分享」 and 「导出这个台词集」 include dialogue
and script annotations (「注记」) and omit private notes (「备注」) by default.
The Aa display setting has no effect on sharing. The full backup on the
character page (「导出全部」) preserves all notes.

### 3.3 Text mode toolbar

- **People.** Show all selected initials in one horizontally scrolling row.
  Click an initial or the fixed ▾ to open 「选择人物」. Scroll the rows
  vertically below the heading.
  - **Original.** List the main character first, then the remaining cast,
    then all other visible individual characters.
  - **Personal collection.** List only the current cast in that order,
    including speakers added automatically. Add anyone else on the
    [character page](CHARACTER_PAGE_V2.md#choosing-characters).
  - Click a checkbox or name to expand or fold that character's dialogue.
    The main character stays checked and speaks on the left. Click a star
    to set 「主视角」 and select that character. Keep the previous main checked.
  - Update the shared 「今天上场」 cast and initials immediately. Keep rows
    and order stable until the picker closes so a user can undo a deselection.
    Rebuild the rows on reopening. Deselecting a character preserves all
    existing speaker assignments.
  - Removing an automatic member lasts until the collection changes.
    Making them 「主视角」 makes them a manual member. See the
    [cast rules](CHARACTER_PAGE_V2.md#choosing-a-collection).
- **Search** (modal 「搜索台词」):
  - placeholder 「输入日文或中文，例如：銀髪、切腹、危险」;
  - scope 「所有角色」 or the selected characters;
  - results grouped by episode;
  - a result opens the original collection in text mode at that line.
- **Aa:** three toggles, 「原文」, 「翻译」 and 「备注」, remembered per collection. Two rules are *new*:
  - **What is shown is what can be edited.** With 「原文」 off, a line shows and edits only its Chinese; its Japanese is kept unchanged.
  - **At least one of 「原文」 and 「翻译」 stays on.** Turning off the last one shows the toast 「至少显示一种语言」.

  The existing display rule still applies. With 「原文」 off, Chinese is shown at body size.
- **Mode switch:** the existing two-icon control, 文字模式 and 逐句模式. The current mode is highlighted.

### 3.4 Progress bar

Keep the text-mode behaviour of `renderProgress()`. Stage progress follows playback steps (§3.6).

- **Original collection in text mode:** the episode bar.
  - Stack one segment per selected character in their own colour. Each
    segment counts that character's annotated lines in the episode index.
    Scale all bars to the largest selected total. Mark the current episode
    without covering its segments. Keep 「柱高 = 所选角色的已标注台词量」.
  - Then 「上一集」, the episode dropdown 「第 N 集 · S01E17」, and 「下一集」.
- **Personal collections in text mode:** one cell per dialogue line in the
  speaker's colour. Visible lines are bright. The caption reads
  「正在看第 a–b 条对话 / 共 N 条对话」.
- **Stage mode:** one cell per playback step, including a neutral cell for
  each annotation that stays outside folds (§3.5). Highlight the current step
  and show 「第 x / N 条」.
  In the original collection, keep the episode selector in the compact row.
  Show the full episode distribution only in text mode.
- **Clicking a cell** goes to the corresponding line or annotation.

### 3.5 Text mode

#### What stays the same (`renderText()`, `renderLine()`, `reading.ts`)

- **Two columns** around a centre line:
  - the main character's lines on the left, left-aligned, avatar on the left;
  - all other lines on the right, right-aligned, avatar on the right.
- **The original collection also has:**
  - episode headings (「第 N 集　S01E17」);
  - automatic sections 「片段 N · 自动分段 time–time」;
  - the empty episode state 「这里还没有相关台词」;
  - the link 「下一集相关对话 · 第 N 集」.
- **Name row:**
  - name: the line's site characters, then, on original lines, speakers the
    site has no character for, by the data's name without a reading
    (`display_speakers`; 「銀時(ぎんとき)」 shows 「銀時」; grey without a site
    character). 「未标注」
    only when a line has neither. These names are display only: filters,
    counts, the stage and models use site characters;
  - 「推测」 or 「自写」 tag;
  - source info, shown on hover: 「第 N 集 · scene · time」 for original lines, the same episode and time for editable copies from the original, and the source label for other self-written lines.
- **Bubble:**
  - Japanese with ruby, Chinese and note, according to Aa;
  - shared translations are shown once, labelled 「以上台词共享本组翻译」;
  - low-confidence translations are tagged 「翻译对齐可疑」.
- **Folding** applies to every collection:
  - The main character's and ticked characters' lines are shown.
  - Other dialogue and unassigned dialogue fold into 「其他对话 · N 句 · M 条注记」, with the hint 「悬停预览 · 点击展开」. Hovering previews it; clicking expands it in place (「点击收起」 folds it again).
  - For consecutive annotations, check the nearest dialogue on each side.
    Keep the annotations visible when both lines have a selected speaker and
    the lines and annotations belong to the same episode and section. These
    annotations stay outside the fold. Otherwise they join the surrounding
    fold. A fold containing only annotations reads 「字幕注记 · N 条」.
- **Annotations:** a centred grey box with no avatar, speaker, note or model.
- **Dragging an avatar** out of its area opens the floating window (`doc/FLOATING.md`).

#### What changes

| Current site | v2 |
| --- | --- |
| Clicking a bubble selects the line | Clicking a line starts editing it (see *Editing*). Selection moves to the handle, modifier-click and Esc (see *Selecting lines*). |
| Clicking an avatar enters stage mode at that line | Clicking an avatar opens the model picker for that line. To stage from a line, select it or edit it, then switch modes (§3.6). |
| The model button 「选择模型状态」 appears in the name row on hover | Removed. The avatar opens the picker, which is the only place that shows model details. |
| The editor is a separate page, with form-style rows | Editing happens in place in text mode, in the reading layout. |
| Lines that are being edited, or that text mode returns to from stage mode, can be folded away | These two lines are never folded, even if their speaker is unticked. |

#### Editing

- **What can be edited:**
  - in the user's own collections, the text of self-written lines and annotations;
  - in every collection, the note of every line.
- **The original collection keeps its text and speakers read-only.** Adding
  its dialogue to a personal collection creates editable 「自写」 lines. The
  copy has the full self-written dialogue toolbar, including speaker changes.
- **Editing is in place.**
  - Text keeps its reading look, with no input borders. Clicking puts the caret there.
  - The line being edited gets a frame in the speaker's colour, with a toolbar and a round ＋ under it.
- **Placeholders** follow the current editor: 「添加翻译…」 and 「添加备注…」. An empty Japanese field reads 「台词（台词、翻译、备注写一项就行）」.

| Key | Action |
| --- | --- |
| Enter | Ends this line and starts a new dialogue line below it, with the caret in it. (The current editor's Enter only confirms.) |
| Shift+Enter | New line inside the same line |
| Tab, in an empty line | Cycles the speaker: the main character, then the ticked characters, then 注记 |
| Backspace, in an empty line | Deletes it and moves the caret to the previous self-written line |
| Esc | Stops editing and selects this line |

- **IME:** while an input method is composing, these keys are left to it.
- **Empty lines are removed automatically,** as now. A self-written line whose Japanese, Chinese and note are all empty is removed when editing moves elsewhere.

#### Adding lines

| Way | Where |
| --- | --- |
| Enter | While editing a line |
| Round dashed 「＋」, no text | Under the line being edited |
| 「＋」 in the margin | Appears when hovering a line, next to the ⋮⋮ handle. Tooltip 「在下方插入台词」. |
| 「＋」 in the empty state | In an empty collection |

Insert a dialogue line immediately below the current line. Look back to
the last assigned dialogue, skipping annotations and unassigned lines.
If the main character spoke last, use the most recent other speaker still
in the cast. Fall back to the first other cast member, then to the main
character. In every other case, including an empty script, use the main
character.

There is no fixed writing box at the bottom.

#### Line toolbar

The toolbar sits under the line being edited.

**Self-written dialogue:**

```
[ 台词 | 注记 ]  │  (桂) (高) (?)  │  来源 ▾  │  移除
```

- **「台词 | 注记」** is a square segmented switch for the line type, visually distinct from the speakers.
  - 「注记」 turns the line into an annotation straight away: it moves to the centre and loses its speaker.
  - 「台词」 gives it a speaker again, by the default rule above.
- **Speakers** are small chips in each character's colour with just the first character of their name. Keep the full name accessible on hover and to screen readers. Choosing one immediately moves the line to that side and colour.
  - Use only the current cast in 「今天上场」 order, main first. Exclude groups.
    End with a dashed 「?」 for 「未标注」.
  - Keep all chips in one horizontally scrolling strip. Preserve their size
    and gaps. On phones the surrounding toolbar can wrap. Keep the source
    dropdown and removal action separate from the chips.
- **「来源 ▾」:** keep 原创, 漫画, 同人 and 其他. Copies from the anime start with 「动画原作」.
- **「移除」** removes the line from this collection. It can be undone.

**Other cases:**

| Line | Toolbar |
| --- | --- |
| Self-written annotation | 「台词 | 注记」 and 「移除」 |
| Original collection | The hint only |

#### Notes

- The note sits under the text, after a dashed divider, in the note colour.
- It is shown when Aa 「备注」 is on and the line has a note, or while the line is being edited.
- **Copied notes:** each new copy gets its own snapshot of the note at the time of copying.

#### Avatar and model

Clicking the avatar opens the model picker (`avatar-ui/picker.ts`) for that
line. It hangs from the avatar: 11px below it, or above it when there is
more room there, aligned with the line's side and kept 8px inside the
screen, its pin pointing at the avatar. It follows the avatar as the page
scrolls or redraws, and closes once the avatar has gone under the sticky
header or off the screen. In it:
- the models, then 「沿用」 and 「上传模型」. 「沿用」 restores inheritance. It is
  marked as selected when the line has no model of its own, and names the
  model it carries on, for example 「沿用 · 立绘0」. When the line has its own
  model, that model's tile is marked instead. Either way, it is the only
  place that shows where the line's model comes from;
- under them, the model's 表情 and 动作 as emoji, eight to a row, each
  starting with ◌ 「默认」 and shown only when the model has such choices
  (pictures and chibis have no 「动作」). An emoji's name shows in a tip on
  hover or keyboard focus. Clicking saves; in stage mode hovering also
  previews on the portrait;
- 「部分模型不可用」 when the line's own model is not in this browser;
- the model's compatibility notes, and 「删除此模型」 for an uploaded model.

There is no hint line, no section heading and no bulk apply (2026-12-28).

**Model inheritance.** In a new collection, each character starts with the
default chosen on their character card. Selecting a model on a line changes
that character's appearance from that line onward, up to their next explicit
model choice. Other speakers and annotations do not interrupt inheritance.
「沿用」 clears the line's override and restores inheritance.

**No model caption in text mode.** The avatar shows no model name, source or
tooltip, on hover or otherwise. Avatar hover only changes the cursor to show it
can be clicked. Keep the line height and text position unchanged. See the
[model resolution rules](READER_DATA_V2.md#relationships) for how a line's
model is chosen.

#### Selecting lines

Only dialogue lines can be selected. All selection methods skip 「注记」 (annotations),
so 「＋台词集」 never includes them. Users can still write and edit annotations
in their own collections.

**Starting a selection:**
- **The ⋮⋮ handle:** hovering a line shows ⋮⋮ and ＋ in its outer margin. Clicking ⋮⋮ selects the line.
- **Cmd-click (Mac) or Ctrl-click (Windows)** on a line.
- **Esc** while editing a line.

**While anything is selected, the page is in selection mode:**
- Clicking a dialogue line adds or removes it.
- Shift-click selects every visible dialogue line between the last one clicked and this one.
- Nothing can be edited.
- Drag-selecting text inside a bubble still selects text for copying, never lines.

**Leaving:** 「完成」, Esc, or a click on empty space.

#### Selection bar

The bar is pinned to the bottom of the content area. It keeps the current bar and changes
three things: 「在台词集中编辑」 is removed, 「移除」 and 「完成」 are added.

```
✕  已选 N 句  全选 │ 台下  ＋台词集  移除 │ 复制 │ 完成
```

| Button | Action |
| --- | --- |
| ✕ (「取消选择」), 「完成」 | Clear the selection |
| 全选 | Selects every visible dialogue line |
| 台下 / 从台下移除 | Adds a copy of the selected lines to each speaker's off-stage list, or removes those copies, without leaving the reader. 「从台下移除」 shows when every selected line is already there ([off-stage lists](READER_DATA_V2.md#off-stage-lists-台下台词)). |
| ＋台词集 | Opens 「把 N 句加入到」. Choose an existing personal collection or 「＋ 新建台词集并加入」 to create one containing the selected lines. |
| 移除 | *New.* Removes the lines from this collection, with 「撤销」. Only in the user's own collections. |
| 复制 | Copies the lines, as now |

**Adding dialogue to a personal collection.** In both text and stage modes,
「＋台词集」 deep-copies both original and self-written dialogue into new
「自写」 lines. This applies to existing destinations and 「＋ 新建台词集并加入」.
Edits in the destination leave the source and other copies unchanged. The
same applies in reverse. See [copying dialogue](READER_DATA_V2.md#copying-dialogue-into-personal-collections).

After adding lines, keep the current collection and reading position. The toast
「已把 N 句加入「…」」 offers 「撤销」 and 「去编辑」. Only 「去编辑」 opens the
destination collection.

#### Reordering

In the user's own collections, drag a line by its ⋮⋮ handle. A line shows
where it will drop. The original collection cannot be reordered.

On touch screens:
- long press reveals the handle;
- dragging uses a touch-capable drag library;
- tapping text edits.

### 3.6 Stage mode (逐句模式)

Keep the current stage behaviour except for the changes described below.
See `renderStage()`, `stageSlot()`, `renderStageEnd()`, `avatar-ui/radial.ts`
and `avatar-ui/stage.ts` for the current implementation.

#### Content

Both the original and personal collections play in script order. Every dialogue
unit remains a playback step, including unassigned and unselected dialogue.

**Only annotations that stay outside folds under §3.5 get their own steps.**
For each run of annotations, check the nearest dialogue on either side. Both
must have a selected speaker and share the annotation's episode and section.
Each qualifying annotation appears in the centre and waits for its own click.

Use the current cast and the default folding rule. Expanding a fold manually
in text mode leaves the stage timeline unchanged. Foldable annotations remain
available in text mode and take no place in stage history, progress or
「上一句」 navigation. The following layout refers to qualifying annotations.

#### Layout

Give the portraits, timeline and dialogue box the available space. Keep the
title read-only during playback. Return to text mode for renaming, sorting,
sharing, export, deletion, cast selection, search and display settings.
Preserve the current cast and display settings across mode changes.

```text
← 角色后台    [Title or episode ▾]    [x / N]    上一句    记录    [文字 | 逐句]
────────────────────────────── Progress ──────────────────────────────
     Left slot                  Timeline                  Right slot

                              Dialogue box
```

1. **Compact header.** Show the personal collection title or the original
   episode selector, one step counter, navigation and playback controls as
   shown above. Disable 「上一句」 on the first step. Keep the thin progress
   bar (§3.4) directly below. Omit the description and editing hints.
2. **Middle:** three parts.
   - **Left slot:** the main character, always.
   - **Centre column between the character slots.** Dialogue and annotations
     share one timeline. Show up to five preceding steps in script order.
     - **Dialogue history** shows the speaker's name and aligns left for the
       main character or right for other speakers.
     - **Annotations (「注记」)** appear centred in lightly shaded, neutral
       rounded boxes without names or speaker colours. On an annotation step,
       show the current annotation below the history. Keep the next dialogue
       hidden until the reader clicks again.
     - **Fading** follows position in the timeline. Each advance moves the
       previous step into history exactly once. Older entries move up, become
       fainter and smaller, and blur slightly. Fade each annotation together
       with its background. Stepping back restores the earlier order and opacity.
   - **Right slot:** the other party. That is the most recent speaker other than the main character, up to this line, or else the next one. For a line with no site character, the right side shows only the text 「其他对白」, with no portrait.
3. **Dialogue box:** a fixed height (about 190 px on desktop, 210 px on small screens).
   - Use the speaker's colour. Anchor the nameplate to the top edge of the
     dialogue box, **upper left for the left speaker and upper right for the
     right speaker**, with equal insets. Keep the dialogue text left-aligned.
   - 「台下」 / 「从台下移除」 and 「＋台词集」 appear on hover, or on long press on touch.
   - Only the text scrolls.
   - Keep the keyboard-accessible advance button at the bottom. On a dialogue step it reads
     「点击对话框，继续下一句」. On an annotation step keep the same click
     target with 「点击继续」 and clear the dialogue, nameplate and line actions.
     On the final step of either kind, show 「结束本集」 or 「结束台词集」.
   - Show 「跳过」 (Skip) beside the advance button only on a **dialogue** step
     with no assigned speaker or with all speakers outside the selected cast.

**Shared canvas:** one canvas draws both characters (Live2D, PNGTuber or image). Character
slots may reach up into the header area and cover it visually. The header controls must
still receive clicks wherever no character interaction area lies over them; above all
the mode switch, which §3.1 requires to stay reachable.

#### Character slots

Keep both portraits visible as turns change. Align the visible feet to
the top of the dialogue box with a 3 px overlap behind the rim. Correct
for transparent padding in each model. Hold position and scale through
annotations and speaker changes. Place the vertical names at the outer edges
and the active nameplate 4% in from the speaker's side. See the
[portrait alignment guide](UI_IMPLEMENTATION_V2.md#anchor-portraits-to-the-dialogue-box).

- **Speaker.** Use full brightness, a glow and the 「发言中」 indicator.
  Show model and source details only inside the portrait picker (§3.5).
- **Listener.** Use 63% brightness and 70% saturation at full opacity.
  Keep facial expressions and idle motions readable against the background.
  Keep the name visible and remove the glow and speaking indicator. Transition
  smoothly as turns change. The speaker should be obvious from the contrast
  between the two portraits alone.
- **Annotation.** Keep the current pair in place. Neither character has
  speaking emphasis while the annotation is active.
- **Exceptions.** Leave a slot empty if there is no character for it or its
  character is in the floating window. For dialogue with no site character,
  keep the main character in the listening state and show 「其他对白」 on the right
  without assigning the line to a portrait.

#### Advancing

Clicking the dialogue box or its advance control moves forward exactly one
step. On an annotation step, clicking the centred annotation also advances.
「上一句」 moves back one step, including onto an annotation. Other controls
handle their own clicks. Suppress advancement after scrolling or dragging
inside the text and while text is selected.

The text scrolls back to the top on every new line.

**Manual skip** (*changed*). Pressing 「跳过」 jumps once to the next dialogue line spoken by
the main character or any selected dialogue character. For a shared line, one
selected speaker is enough. If no such line remains, show the end screen for
the current episode or personal collection. Skipping leaves the cast and
playback order intact. Normal playback then resumes one step at a time.

#### Changing the model, expression or motion

These controls exist only on the speaking character.

- **Opening:** hovering the speaking portrait for 380 ms with a mouse, or clicking it, opens the inner ring above the portrait. Keep the original portrait in place as the live preview.
- **Inner ring:** the models, then 「沿用」 (marked the same way as in the picker of §3.5) and 「管理模型」 (⚙, opens the full picker of §3.5). 「沿用」 and 「管理模型」 stay at the end; the models scroll when there are more than fit.
- **Outer ring:** the expressions of the line's model from the moment the ring opens, each row starting with ◌ 「默认」; hovering or choosing another model shows its options instead. With both, expressions take the upper arc and motions the lower.
- **Scrolling:** a row longer than its arc shows ‹ and › at its ends. Each click, wheel step or trackpad swipe moves it one item (at most one step every 155ms), wrapping round. The choice in use starts in view. Items move without animation.
- Hovering previews on the portrait. Clicking a model saves it and keeps the ring open for the second choice. Clicking an expression or motion saves it with the model.
- Leaving both the character and the rings closes them and restores the saved look.

#### Floating window

Dragging a portrait out of its slot detaches that character into the floating window.
While floating, the slot shows nothing for that character ([floating window](FLOATING.md)).
On the [character page](CHARACTER_PAGE_V2.md#character-groups-easter-egg),
drop a character or group on the lantern to float it. Dragging elsewhere
moves figures around the scene; put down next to another, a character meets it.

#### End of playback

Advancing past the final dialogue opens the end screen.

- Show 「第 N 集结束」 (original) or 「台词集结束」.
- Keep trailing annotations under 「片尾注记」 on the end screen, with no extra clicks.
- 「上一句」 returns to the final dialogue. Keep 「记录」.
- For the original, show 「下一集」 or 「已到最后一集」.

A collection with no dialogue shows 「本段没有对白。」.

#### Entering and leaving

**Entering stage mode** (*changed*) starts at, in this order:
1. the first selected line, in reading order;
2. else the line being edited;
3. else, as now, the first line visible in text mode.

If the starting point is a non-foldable annotation, start there and wait
for a click. For a foldable annotation, start at the next dialogue or show
the end screen if no dialogue follows.
Entering clears the selection and ends editing.

**Leaving stage mode** (the mode switch or 「记录」) returns to text mode with the content
area centred on the current dialogue or annotation. From the end screen, return to the
final step. *Changed:*
- the line is not highlighted (the current site briefly flashes it);
- it stays visible even if the speaker is unticked.

### 3.7 States worth checking

1. In the user's own collection, click a self-written line, type, press Enter and type again. A new line from the other party appears below, and stage mode plays it.
2. Switch a line to 「注记」. It moves to the centre at once and loses its speaker. Switch it back: it gets a speaker on the right.
3. Turn 「原文」 off. Lines show and edit only Chinese. Turning 「翻译」 off as well is refused with 「至少显示一种语言」.
4. Click ⋮⋮ on a line, then Shift-click another. Only visible dialogue lines in the range are selected, and clicking text no longer edits. A click on empty space clears the selection.
5. Select a line, switch to 逐句, advance three lines, switch back. The content area is centred on the third line after the selected one, with no highlight.
6. Repeat with that line's speaker unticked. The line still shows when you return.
7. In both collection types, select 桂 and 高杉. Play an unassigned line,
   then a line by an unselected speaker, then a line by 高杉. The first line
   shows 「其他对白」 on the right. Normal advance visits all three lines.
   「跳过」 on either of the first two lands on 高杉, where the button disappears.
   Repeat with no selected speaker ahead and verify that skipping ends playback.
8. Scroll in text mode and verify that the mode switch stays visible. Enter
   stage mode. Only the compact header and progress bar remain above the
   stage. Return to text mode and verify that the full toolbar reappears
   with the same cast and display settings.
9. The original collection allows notes and model changes, but no text editing, ＋, 移除 or dragging.
10. Add a line with 「台下」 in text or stage mode. The current collection stays open.
    Return home and open the speaker's card to find the line under 「台下台词」.
11. Select three lines and choose 「＋台词集」 → 「＋ 新建台词集并加入」.
    The reader stays in place. Choose 「去编辑」 to open the new collection
    with those three lines.
12. Give 桂 a default model A. In a new collection, let 桂 speak, then 高杉,
    then 桂 again. Set B on 桂's first line. His next line inherits B and
    高杉 is unaffected. Set C on the second 桂 line, then change the first
    back to A. The second stays C until 「沿用」 restores A.
13. Select 桂 and 高杉. In one section, read 桂's line, 「（远处传来烟花声）」,
    then 高杉's reply. In stage mode, one click from 桂 shows only the centred
    annotation as the active step. Wait and verify that 高杉's reply stays
    hidden. Click again to reveal it. The annotation moves into history and
    fades. 「上一句」 returns to the annotation.
14. With 桂 on the left and 高杉 on the right, advance from 桂 through
    an annotation to 高杉. Both portraits stay visible at the same size and
    position. Speaking emphasis moves from 桂 to neither character, then to
    高杉. The dialogue nameplate moves from upper left to upper right, with
    no nameplate during the annotation. Step back to verify the reverse.
    Hide both names, glow and speaking indicators for a visual check. The
    active speaker should still be obvious in both directions, including
    when one portrait has a much darker palette than the other.
15. Place two annotations between 桂 and 高杉 in the same section. With
    both selected, each annotation takes one click. Deselect 高杉 and manually
    expand the fold in text mode. In stage mode, advance from 桂 directly to
    高杉. Neither annotation adds a step. 「上一句」 returns to 桂.
16. Add an original line from episode 17 to personal collection A. Edit its
    text, translation and speaker. The source in 「原作台词」 stays read-only
    and unchanged. Copy the edited line to B and change its note and expression.
    Reload both collections. A retains its settings, B retains the edited
    dialogue and its own settings, and both retain the episode and timestamp.
17. Add a private note and a script annotation. With Aa 「备注」 on, verify
    that the share link and single-collection file include the annotation
    and contain no private note text. Repeat with 「备注」 off. Restore a
    full backup and verify that both the annotation and note survive.
18. Open a personal collection with 桂 and 高杉. Untick 高杉, recheck the
    same row, then untick it again. Reopen the picker. Only 桂 remains.
    The editor offers 桂 and 「?」. Existing 高杉 lines keep their author.
    Add 高杉 again from home. Check that the original collection still
    offers other visible characters.
19. With enough characters for overflow, drag the initials, picker rows
    and speaker chips to their last items. Verify no cast, viewpoint or
    speaker changes on release. Click an item to confirm it still works.

## 4. Decided against

- **Autoplay is deferred for v2.** Dialogue and playable annotations wait
  for the reader to advance. The stage has no 「自动」 button or timer.

- **A separate star for saving a single line.** Select the line and use
  「＋台词集」 in the existing selection bar.
- **An extra filter for character interactions.** Keep the existing character
  selection, episode distribution and search.
- **A separate model default for personal collections, or bulk apply (「应用到本集」, 「应用到整个台词集」).**
  To use one model throughout, choose it on the character's first line and
  leave later lines on 「沿用」.
- **A writing box fixed at the bottom of the page.** Lines are added at the line.
- **Selection checkboxes or circles next to every line.**
- **Separate reading and editing modes.** Text mode does both.
- **Highlighting the line on return from stage mode.**

## 5. Not yet designed

- **Phone model picker.** Check the bottom sheet with the keyboard open.
  Use the [phone toolbar](ui-v2/edit-phone.jpg) for the line controls.
