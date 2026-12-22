# Who Says What · UI implementation guide v2

Build the **daylight veranda** across two pages. On the character page, choose
the cast, choose or create a collection and press 「开始！」. The reader always
opens in 「文字」. Switch to 「逐句」 for playback. Return via 「角色后台」
with the same cast, viewpoint and collection.

[Shared styles](#shared-styles) · [Character page](#character-page) ·
[Text reader](#text-reader) · [Stage reader](#stage-reader) ·
[Implementation checks](#implementation-checks)

| Character page | Text reader | Stage reader |
| --- | --- | --- |
| ![Curtain, door and open floor](ui-v2/home-phone.jpg) | ![Text with the episode bar and opposed dialogue](ui-v2/text-phone.jpg) | ![Portraits above a fixed dialogue panel](ui-v2/stage-phone.jpg) |

**How to use this guide.** The images capture the current prototype. Follow
[Art direction v2](ART_DIRECTION_V2.md) for illustration and materials.
For production behaviour and wording, follow the [character page](CHARACTER_PAGE_V2.md),
[reader](FRONTEND_DESIGN_V2.md) and [data](READER_DATA_V2.md) specifications.
The differences that affect layout are called out below. Keep existing app
behaviour where the specs leave it unchanged.

Measurements are in CSS pixels unless marked otherwise. The home captures
show the artwork alone, cropped to its container. Reader captures use the
full viewport. The phone examples use a 390 × 844 viewport. Dimensions are
checkpoints for responsive layouts, never a reason to clip translated text.

## Shared styles

### Composition and drawing

Use the same horizon, tapered pine on the left and single lit peak right of
centre. Home frames the view with screens. Text mode fades it into the outer
paper margins. Stage opens it behind the actors. Keep the centre clear for
the task in each view.

- Build the scenery from editable SVG layers. Keep labels and controls in
  the DOM. Decorative layers ignore pointer events and assistive technology.
- Keep the beam, posts and sill straight. Only the floor seams converge.
  Separate distant planes with adjacent fills and strips of light. Reserve
  the darkest edges for text, faces and actions.
- Light enters slightly left of centre. Use a single sky wash and shade
  inside the peak. Keep its apricot face, wood, cloth and floor shadows flat.
  Omit the sun. Place a short contact shadow and softer offset shadow under
  each figure. Keep text free of shadows.
- Reuse the same screen panel on both sides. Match the lattice and roster
  dividers with `clamp(1px, .12cqw, 1.75px)`. Keep the curtain hem shallow,
  dropping 8 units over each 402-unit panel, with one seam 14 units above.

### Colour tokens

These names map the two prototype stylesheets to one set of roles. Apply
transparency to the surface fill so the lettering stays opaque.

```css
:root {
  --ink: #264b5b;
  --muted: #546c72;
  --primary: #39646a;
  --seal: #bd5940;
  --accent: #9e3f29;
  --focus: #a95037;
  --wood: #ceb89d;
  --curtain: rgb(198 226 222 / 80%);
  --screen: rgb(255 253 242 / 72%);
  --roster: rgb(255 253 244 / 98%);
  --paper: #fffdf5;
  --float: #fffdf7;
  --veil: #e6f1ed;
  --edge: #d9dacf;
  --sky: linear-gradient(#cee5eb, #faf6e9 62%, #fffdf5);
  --ui: "Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif;
  --jp: "Shippori Mincho", "Hiragino Mincho ProN", "Songti SC", serif;
}
```

Use ink for labels and muted ink for metadata. Reserve the seal red for
「万」 and small position marks. Use the darker accent for Start, advance and
removal, always with an explicit verb or symbol. Supply the speaker colour
per character to the initial, avatar rim, line edge, progress segment and
nameplate. Choose contrasting text for each custom colour. Keep a name,
initial or accessible label wherever colour identifies someone.

### Typography

| Role | Face and weight | Desktop | Phone |
| --- | --- | --- | --- |
| 「銀魂台詞」 with 「万」 | Japanese Mincho 600, title tracking .145em | 3.36cqw at home, 21px in reader | 7cqw at home, 16px in reader |
| Cast, collection, Start | UI 500, tracking .045em | About 21, 21, 23 at 1440 board width | About 16, 16, 17 at 367 board width |
| Roster and card name | UI 400 and 500 | 1.35cqw list, name 1.52 times list | 4cqw list, same name ratio |
| Reader controls and title | UI 400–500 | 14 controls, 24 title | 13–14 controls, 18 title, 17 at ≤430 |
| Japanese dialogue | Mincho 500, line height 1.72 | 19 text, 23 stage | 17 text, 18 stage |
| Chinese translation | UI 400, line height 1.7 | 14 text, 16 stage | 13 text, 14 stage |

Set `lang="ja"` on Japanese copy and `lang="zh-Hans"` on Chinese. Tilt
only the seal. Use normal tracking for running text. Allow room for ruby
at .53em. When only Chinese is visible, promote it to body size.

### Control states

| Control | Resting appearance | Feedback |
| --- | --- | --- |
| Text or icon action | Transparent surface, short label, 24 × 24 icon grid with 1.8-unit round strokes | Home hover warms the ink. Reader hover uses a faint teal wash. Press adds a thin inset edge. |
| Disclosure | Label and small chevron. Preserve the chevron when the label truncates. | Tint the open trigger and expose `aria-expanded`. Use a solid triangle on the door. |
| 「文字 / 逐句」 | Two adjacent actions with 2px corners | Active fill `#c7e2dd`, ink `#234d55`, 2px inset bottom edge `#66918f` and `aria-pressed`. |
| Type switch | Square segments on pale grey-green | Active segment uses solid primary and light text. |
| Person or model | Circles for avatars and initials, rectangular model tiles | Selected item gets an outline. Use the filled star only for viewpoint. Backstage visibility has its own check. |
| Menu or dialog | Warm raised paper, fine dividers, 2–3px corners | Anchor menus to their triggers. Reserve soft elevation for floating surfaces. Keep destructive actions last and labelled. |

Give keyboard focus a 2px solid focus ring with 1–3px offset. Use native
buttons and disabled states. Expand hit areas around small icons without
overlapping adjacent actions. Give icon buttons and initials full accessible
names. Keep hover actions reachable via keyboard and touch.

In the reader, open one overlay at a time. Escape closes it and restores
trigger focus. An outside click dismisses it without activating the control
below. Reveal hover tools on a 450ms long press and hide them after 3.5s.
Place undo toasts bottom centre, clear of the selection bar.

## Character page

![Desktop home with the title and choices on the curtain and a sliding screen on the right](ui-v2/home.jpg)

### Place the controls

Set the scene container to `container-type: inline-size`. One `cqw` is 1%
of its width. Measure vertical percentages from the top of the artwork.
Layer the landscape, veranda and figures, curtain, live controls, then door.
Exclude the board title, comparison switches and review toggles from the app.

| Element | Wide board · 1440 × 840 | Phone board · 650 × 1040 at ≤660px |
| --- | --- | --- |
| Curtain | Left 22.5%, top 2.1%, width 55%, height 26.3% | Left 13%, same top, width 74%, height 33.7% |
| Utilities | 「导入」 and 「导出全部」 together at left 10.9% | Centre at top 5.6% |
| Title | Centred at top 7.1% | Centred at top 10.5% |
| Choices | Centred strip at top 18%, width 50%. Cast left, collection and Start right, equal halves. | Top 19.2%, width 70%. Cast above the collection and Start row. |
| Right door | Top 2.143%, height 62.143%, width 27.7cqw, expose 5.7cqw | Same rails, width 66cqw, expose 9.5cqw |
| Activity area | Reserve the lower 37% for figures | Keep the same depth and stagger the feet |

At 661–940px, stack the utilities beside the left post and widen the choices
to 53%. Keep the curtain split clear. Let long names truncate before the
add button or Start arrow. Keep the complete names available in the roster.

### Choose a cast and collection

1. **Cast.** Show 「今天上场」, main character first with ★ and 「主视角」,
   other names in order and a trailing ＋ opening the roster. A star changes
   viewpoint. × removes a member. Promote the first remaining member when
   the main leaves. With no cast, show 「还没有人上场」 and disable Start
   at 45% opacity.
2. **Collection.** Use a borderless name and down chevron. Group
   「原作台词」 and 「我的台词集」, mark the selection and end with
   「＋ 新建台词集」. Match any manual member and retain empty collections
   and the current choice. Personal collections add missing speakers
   automatically. Recompute those additions on each switch. The original
   keeps the manual cast. Leave 「台下台词」 in the character card.
3. **Start.** Pair accent text with a long thin right arrow. Open the chosen
   collection in text mode. Keep import, backup and the browser storage
   reminder available before any choice.

**Prototype difference.** The board uses a sample selector, compact cast,
「开始」 and five spacing figures. Use 「开始！」 in the product. Show only
eligible backstage figures with checked models. Exclude cast members,
hidden characters and anyone currently floating. 「显示银魂人物」 affects
the scene alone.

### Sliding roster and character card

| Roster | Compact card |
| --- | --- |
| ![Portrait, name and separate membership action](ui-v2/roster.jpg) | ![Back and close above the portrait, cast action below](ui-v2/card.jpg) |

- Keep the vertical 「人物」 handle visible. Hover for 160ms to preview.
  Allow travel into the list. Leaving dismisses the preview. Click or tap
  to pin. Reverse the triangle and switch to light ink on dark teal when
  open. Slide horizontally over 350ms with `cubic-bezier(.22,.75,.22,1)`.
  Skip the transition for reduced motion.
- Keep the exposed strip translucent and the content nearly opaque. The
  header takes 15% of the door. At 1440 board width, rows are about 89px
  high. Separate the portrait/name target from the right-aligned ＋ or −.
  Warm the hovered row to `#f8f2e5`. Scroll the list inside the rails.
- Replace the list in place with the card. Back returns to the list and ×
  closes the door. Keep 「上场 / 下场」 in a stable footer, 19% of the
  compact example. Changing membership keeps the card open.
- **Full editor.** The capture shows the compact preview. In the product,
  use a scrolling middle for identity, local storage notice, palette, model
  tiles, 「台下台词」 and read-only 「出现在」 labels. Tile click sets the
  stage default. A lower-right check independently toggles backstage use.
  Keep character creation and 「已隐藏 N」 in the roster when applicable.

### Scene targets

Hover or focus reveals a nameplate and a separate cast button. The name
opens the roster at that row. The body triggers a temporary interaction.
Keep resting figures inside the floor area with heads below the lower rail.
During a drag, suppress the body click and mark the lantern with a dashed
ring. Show amber and 「松开以悬浮」 on entry. Clear feedback on release
or cancellation. The lantern accepts individuals and groups.

A deliberate overlap creates a pair or trio. Later encounters reveal the
existing group's edit entry, including natural meetings. Keep this gesture
undocumented in the UI. Use the blended member colour and stacked lying
poses. Reuse the card's model and line controls.

## Text reader

![Original collection with fixed header, histogram, central rule and open paper](ui-v2/text.jpg)

### Fixed header

Use a `100dvh` shell. Keep navigation, collection tools and progress fixed
above one scrolling paper area. A 5px timber strip caps the pale sky wash.
A hairline closes it. At 1280 × 832, navigation occupies 56px and the
original collection header 103px. At 390 × 844 these measure 45px and
95px beneath a 4px strip. Allow more height when metadata wraps.

| Row | Left | Right |
| --- | --- | --- |
| Navigation | Small curtain brand and 「← 角色后台」, both return home | Collection actions in the sample |
| Collection | Title and line count. Rename personal collections inline. | Coloured initials ▾, search, Aa, divider, 「文字 / 逐句」 |
| Progress | Episode controls in the sample | Histogram and caption, or personal line cells |

**Reconciling the two references.** The screenshot compresses the subtitle
and moves actions up. For the product, retain the brand caption
`WHO SAYS WHAT / 銀魂` and the count and description from
[reader §§3.2–3.4](FRONTEND_DESIGN_V2.md#3-reader-page). Place 「按原作排序」
(personal only), 「分享」 and ⋯ once alongside that description. The spec
puts episode controls after the histogram. Preserve that order in the app.
The collection title has no collection switcher.

### Toolbar and progress

- **[People picker](ui-v2/people.jpg).** Use 25px initials and a 244px
  popover. In each 40px row, put the checkbox and name left, star right.
  The main stays checked with ★ and 「主视角」. Change selection in place.
  Reorder only on reopening. On phones use 21px initials and 46px rows.
  At ≤430px show two initials and the remaining count.
- **Search and Aa.** Open 「搜索台词」 as a modal. Group results by episode.
  Aa toggles 「原文」「翻译」「备注」 per collection. Keep at least one
  language visible. Only visible language fields can be edited.
- **Original.** Stack selected speakers' annotated line counts by episode,
  scaled to the largest total. Use a 37px plot, 31px on phones. Draw a
  thin current marker with a red diamond below the bars. Preserve
  「柱高 = 所选角色的已标注台词量」 and previous, episode and next controls.
- **Personal.** Draw one coloured cell per dialogue, brighten visible cells
  and show the visible range. Clicking a cell scrolls to the line.

### Paper and editing

Centre a sheet up to `min(1020px, 94vw)` wide. Leave 24px before the chapter
heading. Above 900px, use two columns with a fine centre rule and small
diamonds. Put the main character on the left and other speakers on the
right. Mirror avatar, name and a 2px speaker-coloured edge beside the words.
At ≤900px use one column and keep the opposing alignment.

| State | Layout and controls |
| --- | --- |
| Reading | Open paper, round avatar, name and optional tag above the dialogue. Reveal source and margin tools on demand. |
| Folded context | Dashed control with counts. Hover previews, click expands in place. Use 「轻触展开」 on touch. |
| Script annotation | Centre 「注记」 on neutral `#edf0e9` with no speaker or avatar. |
| Private note | Set 「备注」 in warm brown under a dashed divider. Omit it from sharing and single-collection exports. |
| Editing | Outline the whole text area. Put the toolbar below the fields, ＋ and ⋮⋮ in the outer margin, dashed insert circle below. |
| Selected | Outline selected dialogue and pin the action bar below the scroll area. Reserve space for the last line. Disable editing during selection. |

![Inline editor with type switch, speaker chips, source, removal and insert control](ui-v2/edit.jpg)

For personal dialogue, order the toolbar as shown. Use a 36px type switch,
23px single-character discs with a separate selection ring, a fine-bordered
source dropdown and the accent text action 「移除」. List cast first, then
other available individuals and a dashed 「?」. When crowded keep cast and
current speakers visible and offer 「…」. An annotation retains only type
and removal. Original dialogue allows notes and model changes. Keep its
words read-only and omit insertion, removal and reorder controls.

Click an avatar to open 「模型」「状态 / 表情」「动作」. Preview on hover
and save on click. 「沿用」 restores the last choice for this character,
falling back to the character's default. The selection bar provides count,
「全选」, 「台下 / 从台下移除」, 「＋台词集」, personal 「移除」, 「复制」
and 「完成」. Copying to another collection creates independent editable
lines and preserves the current reading position.

**Responsive sizing.** Start with side insets of
`max(4vw, (100vw - 1260px) / 2)`. Use 3vw at ≤1050px, 14px at ≤700px
and 10px at ≤360px. Step avatars from 54px to 46px and then 41px at the
first two breakpoints. On phones keep the mode labels visible and omit
their icons. The [wrapped phone toolbar](ui-v2/edit-phone.jpg) and a
bottom sheet for model selection are provisional. Keep the source menu
anchored to its trigger. Test with the on-screen keyboard open.

## Stage reader

![Current stage with fixed portraits and the active nameplate on the dialogue rim](ui-v2/stage.jpg)

### Layout

Replace the text header with 「角色后台」, read-only collection title or
episode picker, one step counter, 「上一句」, 「记录」 and 「文字 / 逐句」.
Disable back-step at the beginning. Keep the 7px progress strip immediately
below. On phones use two rows, keeping Home and the mode switch on top.

| Region | Desktop | Phone |
| --- | --- | --- |
| Portraits and timeline | 31% left, 38% history, 31% right | 47% / 6% / 47% with history above the faces |
| Current prototype portraits | Height 74% of player area, bottom 13% | Height 39%, bottom 11% |
| Dialogue panel | `clamp(170px, 23dvh, 204px)`, about 191px at the captured size | `min(210px, 32dvh)` |
| Nameplate | 17px, inset 4% from the active side | 15px, same proportional inset |

At heights ≤500px use a 36dvh dialogue panel and restore the three desktop
columns. Keep the mode switch and advance action reachable.

### Proposed refinement · anchor portraits to the dialogue box

The captures show a strip of floor and labels between the feet and the
dialogue panel. For a closer connection, try using the panel's top edge as
the baseline for both portraits. This is a layout proposal for review.

- Put the actor area and dialogue panel in consecutive grid rows with zero
  gap. Align the **visible feet** to the row boundary, compensating for
  transparent model padding. Let the panel rim cover the lowest 2–4px.
- Layer scenery, actors, panel, then nameplate. Keep a little visible floor
  beside each actor. Move the small actor labels to the outside of each
  silhouette so they no longer occupy a row below the feet.
- Keep both actors at the same scale and position through speaker changes
  and annotations. Anchor the model picker to the portrait. Scope advance
  clicks to the panel so choosing or dragging a portrait never advances.
- Check wide costumes, cropped portraits and phone landscape. Keep the
  nameplate clear of faces and readable when it changes sides.

### Playback controls and states

Use warm paper with a 3px speaker-coloured top edge. Hang the nameplate
over the active end. Keep the dialogue left-aligned for both speakers.
Scroll only the words. Keep advance at bottom right. Reveal 「台下」 and
「＋台词集」 on hover or long press.

| State | What changes |
| --- | --- |
| Speaking | Main stays left. Other party stays right. Give the speaker full brightness, a warm highlight and 「发言中」. Set the listener to `brightness(.63) saturate(.7)` at full opacity. |
| [History](ui-v2/history.jpg) | Show up to five preceding steps. Align dialogue by speaker. Older entries rise, shrink, soften and fade. Soften the lake behind them. |
| [Playable annotation](ui-v2/annotation.jpg) | Centre an unnamed neutral patch. Dim both actors. Clear the plate, words and line actions. Keep 「点击继续」. Wait for a click and fade the whole patch into history. |
| Unselected or unassigned dialogue | Keep the step. Offer 「跳过」 to the next selected speaker. For unassigned dialogue show 「未标注对白」 in the right slot. |
| Last step | Change advance to 「结束本集」 or 「结束台词集」. Keep trailing annotations under 「片尾注记」 on the end screen. |

Count every dialogue plus only annotations outside the default folds.
For each annotation run, both surrounding dialogues must have selected
speakers in the same episode and section as the run. Manual expansion
leaves playback unchanged. Give each qualifying annotation a neutral cell,
one click and one place in history. Restore it on 「上一句」.

Enter at the first selected line, otherwise the edited line, otherwise
the first visible line. Return via 「记录」 or 「文字」 centred on the
current step. Suppress advance after scrolling, dragging or selecting text.

### Model and expression arcs

![Two open arcs above the live speaking portrait](ui-v2/arcs.jpg)

Open above the speaker on click or 380ms hover. Keep the actor visible as
the preview. Use 40px circular targets, 37px on phones. The inner arc
(radius 96px) holds models, 「沿用」 and management. Choosing a model
keeps the picker open. The outer arc (149px) adds solid expression and
dashed motion controls. Outline the selection in the character colour.
Leaving both areas restores the saved appearance. Turn the arcs inward
when overhead space is short and scale to fit below 245px of player height.

## Implementation checks

Run the following from the repository root with the prototype available.

```sh
python3 -m http.server 8765 --bind 127.0.0.1 -d prototype
```

| Reference | Visual source under `prototype/` | App integration under `app/src/` |
| --- | --- | --- |
| [Curtain and door](http://127.0.0.1:8765/palette/daylight.html?shoji#curtain) | `palette/daylight.html`, `shoji.css`, `shoji.js`, `shoji.svg`, `noren.svg`, `quiet.svg`, `tone.svg` | [Home](../app/src/home/index.ts), [roster](../app/src/home/roster.ts), [card](../app/src/home/card.ts), [scene](../app/src/home/scene.ts) |
| [Episode 17](http://127.0.0.1:8765/controls/?shoji#reader) | `controls/reader/page.html`, `reader.css`, `daylight.css`, `lake.svg` | [Header](../app/src/reader/header.ts), [text](../app/src/reader/text.ts), [shared styles](../app/src/style.css) |
| [Personal collection](http://127.0.0.1:8765/controls/?shoji&book=1#reader) | `controls/reader/reader.js`, `boards.svg` and the same reader styles | [Editing](../app/src/reader/edit.ts), [selection](../app/src/reader/selection.ts), [stage](../app/src/reader/stage.ts), [arcs](../app/src/avatar-ui/radial.ts) |

The sample resets edits on navigation. Use real browser state in the app.

- [ ] At 1280, 768, 390 and 320px, inspect the curtain slit, Start arrow,
      lantern, door rails and full figure silhouettes. Check fallback fonts.
- [ ] Preview, pin and dismiss the roster. Open a card, change cast, go back
      and verify keyboard focus. Repeat on touch and with reduced motion.
- [ ] Try empty and long casts, a long collection name, ruby, Chinese alone,
      the wrapped editor and bottom selection bar. Check the last line.
- [ ] Switch speakers and step through the second step of the personal
      sample in both directions. Check the nameplate, portrait contrast,
      history, step count and both arcs in portrait and landscape.
- [ ] Verify that returning home preserves the cast and collection and that
      Start opens text mode again.
