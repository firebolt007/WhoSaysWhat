# Frontend design v2

**Status: draft.** This document specifies the v2 website for whoever builds it. The
reader page is designed below. The landing page and a second page are still to be
designed (§5).

UI labels are given in 「」 exactly as they appear on the site.

## 0. Sources

| Source | Role |
| --- | --- |
| This document | The design. It changes the current site where it says so. |
| The current site's code (`app/src/`) | **Everything this document does not specify keeps the current behaviour, labels included.** Code references below point to it. |
| Prototype canvas: https://claude.ai/artifact/3Hot6DcHpiJRgDpHpK3Foq | Visual reference for the reader page's layout and editing. Its code is throwaway. Where its wording differs from the current site and this document does not change it, the site's wording stands. |
| `doc/READER_DATA_V2.md` | Data: characters, models, lines, collections |
| `doc/FRONTEND_UI_MAP.md`, `doc/AVATARS.md`, `doc/FLOATING.md` | The current site's UI, avatars and floating window in more detail |

**Visual style:** unchanged.
- Paper `#f2f1ec`, ink `#202322`, red accent `#d94932`.
- Each character's own colour for avatars, name plates and line bars.
- Noto Sans JP for text, DM Mono for small captions.

## 1. Site structure

| Page | Status |
| --- | --- |
| Landing page: choose or create a character | To be designed (§5) |
| Second page | To be designed (§5) |
| **Reader page:** read, edit and stage a collection | §3 |

The separate collection editor page (「我的台词集」) is merged into the reader page.

**Top nav:** the brand 「銀魂台詞」 and the caption `WHO SAYS WHAT / 銀魂`. The brand leads to the landing page. The nav links 「阅读」 and 「我的台词集 N」 are removed.

## 2. Global rules

These are unchanged from the current site (`overlay.ts`, `main.ts`) unless marked *new*.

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

The page itself never scrolls. Only the content area scrolls. Everything above it stays on
screen, so the 「文字 / 逐句」 mode switch is always reachable.

```
┌ Top nav ─────────────────────────────────────────────────────────┐  fixed
├ 我的台词集 · 保存在这个浏览器里                      导入 · 导出全部 ┤  fixed
├ [Title] ▾ ＋                 [people ▾] 🔍 Aa │ [文字 | 逐句]       ┤  fixed
├ N 句 · description    按原作排序  分享  ⋯                          ┤  fixed
├ Progress bar (§3.4)                                              ┤  fixed
├──────────────────────────────────────────────────────────────────┤
│ Content area: text mode (§3.5) or stage mode (§3.6)              │  scrolls
│                      [selection bar, pinned to its bottom]       │
└──────────────────────────────────────────────────────────────────┘
```

At narrow widths the header rows wrap, and text mode becomes a single column. Lines keep
their left or right alignment.

### 3.2 Collection header

This merges the reader header with the editor's title area (`renderReader()`,
`renderEditor()`).

**Backup row:** taken from the editor.
- Left, small grey text: 「我的台词集 · 保存在这个浏览器里」.
- Right, plain text buttons: 「导入」 and 「导出全部」.
  - 「导入」 opens the file picker and then the confirmation 「导入 N 个台词集。原作备注将合并，同名用户台词集以副本导入。」
  - 「导出全部」 downloads `whosayswhat-backup.json`.

**Title row:**
- **The title.** For the user's own collections it is an in-place text field: Enter confirms, and an empty name becomes 「未命名台词集」. The original and off-stage collections show a plain title.
- **「▾」 (「切换台词集」)** opens the collection menu, in groups:
  - 原作;
  - 台下台词: only non-empty ones, as in the current reader;
  - 我的台词集.

  Each item shows its line count; the last item is 「＋ 新建台词集」. Choosing a collection does three things:
  - clears the selection;
  - ends editing;
  - shows the collection from its start.
- **「＋」 (「新建台词集」)** creates 「未命名台词集」, switches to it, and selects the title text for typing.

**Subtitle row:** 「N 句 · description」, as on the current editor.

| Collection | Description |
| --- | --- |
| Original | 「原作台词：可修改备注、模型与状态 · 当前第 N 集」 |
| Off-stage | 「台下台词：为浮窗的 Q 版人物准备的台词」 |
| User's own | 「拖动排序，点文字直接编辑」 |

Plain text buttons follow the description:
- **「按原作排序」** (not for the original collection): re-sorts by time, keeping each self-written line after the original line before it. It can be undone.
- **「分享」:** the share-link panel.
- **「⋯」:** a menu with 「导出这个台词集」, and 「删除台词集」 for the user's own collections only.

### 3.3 Toolbar

Unchanged from the current reader.

- **People:** overlapping avatars of the main and ticked characters, plus 「▾」. They open the people panel:
  - **「主视角」 · 「显示在左边」:** pick one. Picking a character that was unticked ticks it again.
  - **「对话角色」 · 「展开显示，可多选；其他对话折叠保留」:** tick or untick each other character.
  - The panel edits the same cast as the character page's 今天上场 strip: `settings.main` and `settings.others` in `READER_DATA_V2.md`.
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

Unchanged (`renderProgress()`).

- **Original collection:** the episode bar.
  - Bar height is the ticked characters' line count, with the caption 「柱高 = 所选角色的已标注台词量」.
  - Then 「上一集」, the episode dropdown 「第 N 集 · S01E17」, and 「下一集」.
- **Other collections:** the line bar, one cell per dialogue line in the speaker's colour.
  - In text mode the visible lines are bright, with the caption 「正在看第 a–b 条对话 / 共 N 条对话」.
  - In stage mode the current line is bright, with the caption 「第 x / N 条对话」.
- **Original collection in stage mode:** a thin line bar is added under the episode bar.
- **Clicking a cell** goes to that line.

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
  - name;
  - 「推测」 or 「自写」 tag;
  - source info, shown on hover: 「第 N 集 · scene · time」 for original lines, the source label for self-written ones.
- **Bubble:**
  - Japanese with ruby, Chinese and note, according to Aa;
  - shared translations are shown once, labelled 「以上台词共享本组翻译」;
  - low-confidence translations are tagged 「翻译对齐可疑」.
- **Folding** applies to every collection:
  - The main character's and ticked characters' lines are shown.
  - Other dialogue and unassigned dialogue fold into 「其他对话 · N 句 · M 条注记」, with the hint 「悬停预览 · 点击展开」. Hovering previews it; clicking expands it in place (「点击收起」 folds it again).
  - An annotation is shown on its own only between two shown dialogue lines. Otherwise it joins the fold, and a fold of annotations alone reads 「字幕注记 · N 条」.
- **Annotations:** a centred grey box with no avatar, speaker, note or model.
- **Dragging an avatar** out of its area opens the floating window (`doc/FLOATING.md`).

#### What changes

| Current site | v2 |
| --- | --- |
| Clicking a bubble selects the line | Clicking a line starts editing it (see *Editing*). Selection moves to the handle, modifier-click and Esc (see *Selecting lines*). |
| Clicking an avatar enters stage mode at that line | Clicking an avatar opens the model picker for that line. To stage from a line, select it or edit it, then switch modes (§3.6). |
| The model button 「选择模型状态」 appears in the name row on hover | Removed. The avatar is the model control, with a caption under it. |
| The editor is a separate page, with form-style rows | Editing happens in place in text mode, in the reading layout. |
| Lines that are being edited, or that text mode returns to from stage mode, can be folded away | These two lines are never folded, even if their speaker is unticked. |

#### Editing

- **What can be edited:**
  - in the user's own and off-stage collections, the text of self-written lines and annotations;
  - in every collection, the note of every line.
- **Original text and speakers can never be edited.**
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

A new line is inserted just below. Its defaults:
- **type:** dialogue;
- **speaker:** the other party to the previous dialogue line;
  - if the previous speaker is the main character, the most recent other speaker (or else the first ticked character);
  - otherwise, the main character.

There is no fixed writing box at the bottom.

#### Line toolbar

The toolbar sits under the line being edited.

**Self-written dialogue:**

```
[ 台词 | 注记 ]  │  (桂) 桂  (高) 高杉  …  (?) 未标注  │  来源 ▾  │  移出
```

- **「台词 | 注记」** is a square segmented switch for the line type, visually distinct from the speakers.
  - 「注记」 turns the line into an annotation straight away: it moves to the centre and loses its speaker.
  - 「台词」 gives it a speaker again, by the default rule above.
- **Speakers** are round chips with each character's coloured initial: every character in the catalog, plus a dashed 「?」 for 未标注. Choosing one immediately moves the line to that side and colour.
- **「来源 ▾」:** 原创, 漫画, 同人 or 其他, as in the current editor.
- **「移出」** removes the line from this collection. It can be undone.

**Other cases:**

| Line | Toolbar |
| --- | --- |
| Self-written annotation | 「台词 | 注记」 and 「移出」 |
| Original line in the user's own collection | The hint 「原作台词：原文和人物不能改」 and 「移出」 |
| Original collection | The hint only |

#### Notes

- The note sits under the text, after a dashed divider, in the note colour.
- It is shown when Aa 「备注」 is on and the line has a note, or while the line is being edited.
- **Inherited notes:** an original line with no note of its own here shows the original collection's note in grey italics, with the tooltip 「继承自原作的备注，修改后只影响这个台词集」. Editing it makes it this collection's own note.

#### Avatar and model

Clicking the avatar opens the current model picker (`avatar-ui/picker.ts`) for that line:
- sections 「模型」, 「状态 / 表情」 and 「动作」;
- hovering previews, clicking saves; the hint reads 「悬停预览，点击保存；默认恢复模型设置。」;
- 「沿用」, which restores inheritance;
- 「上传模型」;
- 「应用到本集」, plus 「应用到整部原作」 or 「应用到整个台词集」;
- 「删除此模型」.

Under the avatar, a caption shows the result as model · source. The source is one of
「本句设置」, 「沿用上一句」, 「台词集默认」 or 「网站默认」. A character with no other model
shows its chibi (Q 版), sourced 「网站默认」.

How a line's model is chosen is defined in `doc/READER_DATA_V2.md`.

#### Selecting lines

Only dialogue lines can be selected.

**Starting a selection:**
- **The ⋮⋮ handle:** hovering a line shows ⋮⋮ and ＋ in its outer margin. Clicking ⋮⋮ selects the line.
- **Cmd-click (Mac) or Ctrl-click (Windows)** on a line.
- **Esc** while editing a line.

**While anything is selected, the page is in selection mode:**
- Clicking a line adds or removes it.
- Shift-click selects every shown line between the last one clicked and this one.
- Nothing can be edited.
- Drag-selecting text inside a bubble still selects text for copying, never lines.

**Leaving:** 「完成」, Esc, or a click on empty space.

#### Selection bar

The bar is pinned to the bottom of the content area. It keeps the current bar and changes
three things: 「在台词集中编辑」 is removed, 「移出」 and 「完成」 are added.

```
✕  已选 N 句  全选 │ 台下  ＋台词集  移出 │ 复制 │ 完成
```

| Button | Action |
| --- | --- |
| ✕ (「取消选择」), 「完成」 | Clear the selection |
| 全选 | Selects every line currently shown |
| 台下 / 移出台下 | Toggles the lines in their speakers' off-stage collections, as now |
| ＋台词集 | Opens the card 「把 N 句加入到」 with the collections and a way to create a new one, as now. The toast 「已把 N 句加入「…」」 offers 「撤销」 and 「去编辑」. |
| 移出 | *New.* Removes the lines from this collection, with 「撤销」. Only in the user's own and off-stage collections. |
| 复制 | Copies the lines, as now |

#### Reordering

In the user's own and off-stage collections, drag a line by its ⋮⋮ handle. A line shows
where it will drop. The original collection cannot be reordered.

On touch screens:
- long press reveals the handle;
- dragging uses a touch-capable drag library;
- tapping text edits.

### 3.6 Stage mode (逐句模式)

Stage mode works as on the current site (`renderStage()`, `stageSlot()`,
`renderStageEnd()`, `avatar-ui/radial.ts`, `avatar-ui/stage.ts`). It is restated here in
full because the builder must keep it exactly.

#### Content

Stage mode plays **every dialogue line of the collection**, including lines of unticked
characters and unassigned lines. Folding does not apply.

#### Layout

From top to bottom:

1. **Top row:** 「{section}　·　第 N 条对话」, then 「上一句」 (disabled on the first line) and 「记录」.
2. **Middle:** three parts.
   - **Left slot:** the main character, always.
   - **History** in the middle: up to five earlier lines. The main character's lean left, others' lean right. Older lines are fainter, smaller and slightly blurred.
   - **Right slot:** the other party. That is the most recent speaker other than the main character, up to this line, or else the next one. For an unassigned line, the right side shows only the text 「未标注对白」, with no portrait.
3. **Context area:** a fixed-height area above the dialogue box. It holds the annotations that come before the current line.
4. **Dialogue box:** a fixed height (about 190 px on desktop, 210 px on small screens).
   - It has the speaker's colour, and the name plate on the speaker's side.
   - 「台下」 / 「移出台下」 and 「＋台词集」 appear on hover, or on long press on touch.
   - Only the text scrolls.
   - At the bottom sits a real button: 「点击对话框，继续下一句」, which becomes 「结束本集」 or 「结束台词集」 on the last line.
   - Next to it, for a line with no catalog speaker: 「跳过未标注对白」. It jumps to the next line that has one, or ends playback.

**Shared canvas:** one canvas draws both characters (Live2D, PNGTuber or image). Character
slots may reach up into the header area and cover it visually. The header controls must
still receive clicks wherever no character interaction area lies over them; above all
the mode switch, which §3.1 requires to stay reachable.

#### Character slots

- **The speaking side** shows:
  - the portrait;
  - a name capsule with 「发言中」 and a glow under the character;
  - the model caption (model · source, as in §3.5).
- **The non-speaking side is left empty.** Its name, caption and interaction area are hidden and its drawing stops. Its model stays loaded and its space is kept, so it returns instantly when that character speaks.
- **Slots never move or grow when speaking.** Models are scaled to fit the slot and aligned to its bottom.

#### Advancing

Clicking the dialogue box advances. It does not advance:
- when the click is on a button;
- after scrolling or dragging inside the text;
- while text is selected.

The text scrolls back to the top on every new line.

#### Changing the model, expression or motion

These controls exist only on the speaking character.

- **Opening:** hovering the speaking portrait for 380 ms with a mouse, or clicking it, opens the radial picker.
- **Inner ring:** models, with 「沿用」, 「管理模型」 (⚙, opens the full picker of §3.5), and 「更多模型」 when there are many.
- **Outer rings:** expressions and motions of the model being explored, each with 「默认」 and 「更多表情」 or 「更多动作」.
- Hovering previews; clicking saves.
- Leaving both the character and the rings closes them and restores the saved look.

#### Floating window

Dragging a portrait out of its slot detaches that character into the floating window.
While floating, the slot shows nothing for that character (`doc/FLOATING.md`).

#### End of playback

Advancing past the last line shows the end screen:
- the title 「第 N 集结束」 (original) or 「台词集结束」;
- closing annotations under 「片尾注记」;
- 「上一句」 (back to the last line) and 「记录」;
- in the original collection, 「下一集」, or 「已到最后一集」.

A collection with no dialogue shows 「本段没有对白。」.

#### Entering and leaving

**Entering stage mode** (*changed*) starts at, in this order:
1. the first selected line, in reading order;
2. else the line being edited;
3. else, as now, the first line visible in text mode.

If the starting point is an annotation, playback starts at the next dialogue line.
Entering clears the selection and ends editing.

**Leaving stage mode** (the mode switch or 「记录」) returns to text mode with the content
area scrolled so the current line is in the middle. After the end screen, it returns to the
last line. *Changed:*
- the line is not highlighted (the current site briefly flashes it);
- it stays visible even if its speaker is unticked.

### 3.7 States worth checking

1. In the user's own collection, click a self-written line, type, press Enter and type again. A new line from the other party appears below, and stage mode plays it.
2. Switch a line to 「注记」. It moves to the centre at once and loses its speaker. Switch it back: it gets a speaker on the right.
3. Turn 「原文」 off. Lines show and edit only Chinese. Turning 「翻译」 off as well is refused with 「至少显示一种语言」.
4. Click ⋮⋮ on a line, then Shift-click another. Every shown line between them is selected, and clicking text no longer edits. A click on empty space clears the selection.
5. Select a line, switch to 逐句, advance three lines, switch back. The content area is centred on the third line after the selected one, with no highlight.
6. Repeat with that line's speaker unticked. The line still shows when you return.
7. While playing, an unassigned line shows 「未标注对白」 on the right and 「跳过未标注对白」 in the box. The non-speaking side is empty.
8. While scrolling the text, the header and mode switch never leave the screen.
9. The original collection allows notes and model changes, but no text editing, ＋, 移出 or dragging.

## 4. Decided against

- **A writing box fixed at the bottom of the page.** Lines are added at the line.
- **Selection checkboxes or circles next to every line.**
- **Separate reading and editing modes.** Text mode does both.
- **Highlighting the line on return from stage mode.**

## 5. Not yet designed

- **Landing page:** choose a character, or create one. Built-in characters (高杉 and 桂 first) and user characters, as in `doc/READER_DATA_V2.md`.
- **Second page:** to be designed.
- **Where a collection's default model per character is set.** The current editor's strip 「人物头像」 has no place on the reader page yet.
- **Whether annotations can be selected,** and so added to other collections.
- **The phone layout** of the line toolbar and the model picker.
