# Who Says What · UI implementation guide v2

Build the **daylight veranda** across two pages. On the character page, choose
the cast, choose or create a collection and press 「开始！」. The reader always
opens in 「文字」. Switch to 「逐句」 for playback. Return via 「角色后台」
with the same cast, viewpoint and collection.

[Shared styles](#shared-styles) · [Scrolling](#scrolling-within-controls) · [Character page](#character-page) ·
[Text reader](#text-reader) · [Stage reader](#stage-reader) ·
[Implementation checks](#implementation-checks)

| Character page | Text reader | Stage reader |
| --- | --- | --- |
| ![Curtain, door and open floor](ui-v2/home-phone.jpg) | ![Text with the episode bar and opposed dialogue](ui-v2/text-phone.jpg) | ![Portraits above a fixed dialogue panel](ui-v2/stage-phone.jpg) |

**How to use this guide.** The images capture the current prototype. Follow
[Art direction v2](ART_DIRECTION_V2.md) for illustration and materials.
For production behaviour and wording, follow the [character page](CHARACTER_PAGE_V2.md),
[reader](FRONTEND_DESIGN_V2.md) and [data](READER_DATA_V2.md) specifications.
Keep existing app behaviour where the specs leave it unchanged.

Measurements are in CSS pixels. Home is shown at 1440 × 840, the reader
at 1280 × 832 and the phone views at 390 × 844. Detail images show the
control at its rendered size. Use these as responsive checkpoints.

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
| Cast, collection, Start | UI 500, tracking .045em | About 21, 21, 23 at 1440 board width | About 17, 17, 18 at 390 board width |
| Roster and card name | UI 400 and 500 | 1.35cqw list, 21px name | 4cqw list, 21px name, 18px at ≤700px height |
| Reader controls and title | UI 400–500 | 14 controls, 24 title | 13–14 controls, 18 title, 17 at ≤430 |
| Japanese dialogue | Mincho 500, line height 1.72 | 19 text, 23 stage | 17 text, 18 stage |
| Chinese translation | UI 400, line height 1.7 | 14 text, 16 stage | 13 text, 14 stage |

In `style.css`, "Type roles" holds every text size:

- `--text-*` tokens give a whole font (weight, size, line height, face)
  for the text roles: brand, collection title, dialogue, translation (and
  translation alone), note, their stage sizes, the speaker name, the name
  plate, the episode heading and the card name. Phone sizes are set in the
  same place, so reading and editing a line always match.
- `--size-*` tokens are the UI steps for controls and labels: tiny 10,
  micro 11, meta 12, label 13, control 14, section 15, body 16, heading 18.
  The component keeps its weight and face. A phone rule steps down to the
  next token rather than naming a size.

Rules use a token instead of a number. Left as they are: the home scene,
which scales with its drawing (`cqw`, and `em` inside the door); the stage
history's shrinking rows (`em`); ruby; the subtitle's fluid `clamp()`;
initials inside avatar circles and the 「Aa」 glyph; the card's Japanese
line (16px Mincho); and the older `.ja`, `.zh` and `.editable-title`
fallbacks that the reader overrides.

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

### Scrolling within controls

Give each growing list its own scroll area. Its surrounding labels and
actions stay in place. Keep the page and the card still while the list moves.

| Axis | Home | Reader |
| --- | --- | --- |
| Horizontal | Name slips under 「与彼相会」, model tiles, collection labels in 「出现在」 | Initials beside ▾ and speaker chips under the edited line |
| Vertical | Cast management menu, collection dropdown, right-hand roster, 「台下台词」 | Rows in 「选择人物」 |

- **Layout.** Use a single non-wrapping row with a shrinkable viewport
  (`min-width: 0`) and non-shrinking items. Give vertical lists
  `min-height: 0` and `overflow-y: auto` inside a bounded column. Keep
  focus indicators visible. Preserve full names, gaps and tap targets.
- **Mouse.** Attach `v-drag-scroll` to horizontal rows and
  `v-drag-scroll:y` to vertical lists. When content overflows, capture
  the primary mouse pointer inside the scroll area. A movement of at least
  5px along its axis starts scrolling. Apply the inverse pointer displacement
  to the starting scroll offset. Show the grabbing cursor and suppress the
  click on release. A click below that distance still activates the control.
- **Wheel, trackpad and touch.** Preserve native swipes and horizontal
  wheel movement. Over a horizontal strip, convert a plain vertical wheel
  delta to horizontal travel while the strip can move. Leave modifier
  gestures and native scrollbars available.
- **Editing.** Preserve horizontal text selection inside line inputs and
  any existing selection. Vertical dragging can scroll the line list.
  Keep keyboard focus and the newly inserted line visible. A drag must
  never choose a speaker, open a menu, change a model or delete a line.

The shared directive lives in `prototype/controls/controls.js`. It applies
only to the ten list controls above. Scene movement, line reordering,
stage detaching and text selection retain their own gestures.

## Character page

![Desktop home with the title and choices on the curtain and a sliding screen on the right](ui-v2/home.jpg)

### Place the controls

Size the scene to `100dvh` so the sign stays in view on short screens.
Set the scene container to `container-type: size`. One `cqw` is 1% of its
width and one `cqh` is 1% of its height. Measure top offsets from the scene.
Draw the landscape and veranda first, then half bodies. Sort indoor
furniture and floor figures together by foot line. Layer the book button,
curtain controls and sliding door above the scene.
The sizes below are SVG coordinate systems. Use the portrait composition
on portrait screens up to 660 px wide or at a width-to-height ratio of
9:10 or narrower. Keep the wide composition on landscape phones.

| Element | Wide board · 1440 × 840 | Portrait board · 650 × 1040 |
| --- | --- | --- |
| Curtain | Left 22.5%, top 2.1%, width 55%, height 26.3%. The first-snow design (`home/scenery/noren.svg`, from `prototype/noren/seasons.html`), drawn inline so each panel can move | Left 13%, same top, width 74%, height 33.7%, with the shorter slit |
| Utilities | At left 10.9%: 「导入」 and 「导出全部」 on one row, 「属性开启」 and Aa on the next | Centre at top 5% |
| Titles | 「与彼相会」 and 「如是我闻」, the same size and height, each centred on its panel at 15.8% of the curtain's height | To be designed |
| Choices | Over the curtain, each half centred on its panel. Left: the cast's name slips and ＋ from 28.5% of the curtain's height, 60% tall. Right: the collection on the snow bank drawn on the panel (28.5%, 34.2% tall, 75.8% of the half wide), 「开始」 below at 63.9% | To be designed |
| Right door | Top 2.143%, height 62.143%, width 27.7cqw, expose 5.7cqw | Same rails, width 66cqw, expose 9.5cqw |
| 「＋ 新角色」 | Lower right on the floor, clear of the low table | Same corner, with room for the sign below the figures |
| [「答案之书」](ANSWER_BOOK.md#layout-and-timing) | Lean against the screen, centred at 13.62% from the left and 9.5% above the floor edge | Centre at 20% from the left, 11% above the floor edge |
| Activity area | Reserve the lower 37% for figures | Keep the same depth and stagger the feet |

Up to 940px in the wide composition, stack utilities beside the left post.
Leave space around the curtain split and 「开始」. Truncate a long collection
title before its chevron.

### Choose a cast and collection

1. **Cast.** Keep 「与彼相会」 and ＋ fixed. Hang a name slip for each
   cast member in cast order (`home/name-slip.ts`): a paper slip tinted from
   the character's colour, the name set vertically, an × at its top right
   corner. A click on a slip sends that character off stage. A long cast
   scrolls sideways by drag or wheel. ＋ opens the roster. Grey 「开始」 when
   the roster is empty.
2. **Collection.** List the visible original and every personal collection.
   Selecting the original clears the roster. Selecting a personal collection
   fills it once with its visible speakers. The reader owns viewpoint selection.
3. **Start.** Set 「开始」 between two brush strokes; grey it while it
   cannot start. It lifts the curtain ([Curtain lift](#curtain-lift)) and
   opens the chosen collection in text mode. Keep import, backup and the
   browser storage reminder available before any choice.

Show every character as a backstage figure except cast members, hidden
characters and anyone currently floating. 「属性开启 /
属性关闭」 sits beside import and export and applies to the whole site
(CHARACTER_PAGE_V2.md §1).

### Curtain lift

「开始」 lifts the curtain into the reader (`home/lift.ts`, from
`prototype/noren/seasons.html`); 「← 角色后台」 and the brand bring it down.

| Time | Opening, 1080ms | Returning, 810ms |
| --- | --- | --- |
| Start | The reading data starts loading. The cloth lifts from the slit outwards; the outer edges follow. The slips swing and shorten with the hem; the titles, collection and 「开始」 ride the cloth and fade. The backstage figures fade by 30% of the time. | Home renders under the reader with the curtain lifted. |
| 37%–95% | Once the data is in, home waits in a cover over the page while the reader renders under it, then the two cross-fade; the reader rises 2% as it comes in. A slow load holds the lifted curtain until the data arrives. | The reader fades in the cover while the curtain comes down. |
| End | The cover goes; the curtain is put back at rest for the next visit. | The controls are back at rest and 「开始」 has focus. |

- **One at a time.** A click on 「开始」 or 「角色后台」 while the curtain moves
  does nothing. The cover takes the pointer, so nothing under it is pressed.
- **Failure.** A load that fails still opens the reader, with its error and
  「重试」.
- **Reduced motion.** The curtain stays still; the pages cross-fade in 140ms.
- **Other ways in and out.** The browser's back and forward buttons, a
  deleted collection and a reload change page without the lift.

### Sliding roster and character card

| Roster within the door rails | Full-height character card |
| --- | --- |
| ![Roster with separate membership actions and a fixed footer](ui-v2/roster.jpg) | ![Character editor with model row, line list, collection labels and footer](ui-v2/card.jpg) |

- **Door.** Keep the vertical 「人物」 handle visible. Hover for 160ms to
  preview. Allow travel into the list. Leaving dismisses the preview. Click
  or tap to pin. Reverse the triangle and switch to light ink on dark teal
  when open. Slide horizontally over 350ms with
  `cubic-bezier(.22,.75,.22,1)`. Skip the transition for reduced motion.
- **Roster.** Keep the exposed strip translucent and the content nearly
  opaque. The header occupies 15% of the door. Scroll the roster vertically
  between it and the fixed 「新角色」 control. Separate
  the portrait and name from the right-aligned ＋ or −. Tint hovered rows
  `#f8f2e5`. Put 「已隐藏 N」 at the end when applicable.
- **Card.** Opening a character replaces the list with one right-aligned
  editor from the top to the bottom of the viewport. The handle stays on
  the original rails. Use `100dvh` with safe-area padding. Panel width is
  `min(87cqw, clamp(340px, 27cqw, 430px))` plus the exposed door strip.
  Back returns to the list and × closes the door.
- **Fixed controls.** Use a `clamp(44px, 7dvh, 66px)` header. Keep the
  portrait, name, origin, storage notice and colour controls together. Pin
  hide or delete and 「上场 / 下场」 in the footer. Changing membership
  keeps the card open.
- **Variable content.** Keep all sections visible together. Scroll the
  model tiles horizontally. A tile sets the stage default and a separate
  lower-right check controls backstage use. Give remaining height to
  「台下台词」, with its heading and ＋ above the vertical list. Keep
  「出现在」 fixed beside a horizontal strip of read-only collection labels.
- **Short screens.** At ≤700px high, place the portrait beside the name.
  At ≤490px high and ≥530px wide, use the [landscape card](ui-v2/card-landscape.jpg).
  Put identity, palette and models on the left, lines on the right and
  collection labels below both. Keep the header and footer visible.

### Scene targets

Use one button for the 「＋ 新角色」 sign and its short wooden stand.
Keep at least 44 px of target height. Match the handle’s paper, wood
edge and dark teal hover state. Use an accent plus and visible keyboard
focus. Keep the sign in place with or without the table. Hide it while
the door is open. Use the same [creation dialog](CHARACTER_PAGE_V2.md#5-creating-a-character)
as the roster footer.

Hover or focus reveals a nameplate, a separate cast button and, with two
or more models, a switch button (⇄, an icon alone with its name in its
label). The name opens the roster at that row; the switch changes to the
character's next model. The body triggers a temporary interaction.
Scale backstage figures to 112% of their base drawing size. Anchor full-body
figures at the feet. The lower rail marks the back edge of the floor.
During a drag, suppress the body click and mark the lantern with a dashed
ring. Show amber and 「松开以悬浮」 on entry. Clear feedback on release
or cancellation. The lantern accepts individuals and groups.

Groups: the heart shown during a meeting creates a pair (trios later);
the roster's 「小组」 lists the groups, each opening a group card
([character groups](CHARACTER_PAGE_V2.md#character-groups-easter-egg)).
Leave it unexplained in the UI. Use the blended member colour; stacked
lying poses for the combined figure, later. The group card reuses the
card's line controls.

### Half-body models

The [approved room layout](ANSWER_BOOK.md#the-book-on-the-floor) replaces
the earlier foreground screen in the home screenshots. Keep the
[screen](ui-v2/answer-book/screen.svg) and
[table](../app/src/home/scenery/zataku.svg) in the room even when all
models are full-body. Static pictures use the floor with or without a base.
Assign half-framed Live2D and PNGTuber models to the table in visit order.
All dimensions below are percentages of the room.

| Piece | Left × top, wide | Width × height, wide | Left × top, portrait | Width × height, portrait |
| --- | --- | --- | --- | --- |
| Folding screen | −4.4 × 62.8 | 34 × 27 | −6 × 67 | 49 × 20.5 |
| Low table | 74.6 × 74.8 | 21.6 × 8 | 64 × 74.8 | 33.7 × 7.2 |

- Use the active model's [framing](READER_DATA_V2.md#model) to choose the
  movement area. Draw cropped animated models behind the tabletop. Order
  floor figures and furniture by ground contact. See the
  [walking and depth checks](ANSWER_BOOK.md#furniture-and-walking) for
  the screen's sloping base. Let pointer events pass through the screen
  and table.
- **Screen.** Keep both paper panels translucent and the single hinge
  and frame solid. Leave the book's position clear when choosing where
  figures come to rest. Give the book its own button and hit area.
- **Table.** Keep the portrait within 10.5–87% of the table width.
  Align the cut 18% down the table artwork, inside the solid top. Leave
  the space between the legs clear. Keep the table in the rear on every
  screen size, with a strip of empty floor before the sign.
- **Portrait size.** After scaling,
  fit each portrait within 12.54% of the room width and 17.47% of its height
  on desktop, or 23.07% and 15.68% in portrait. Use the shorter height
  limit on screens up to 370 px tall. For shared positions, cap each
  portrait at 90% of its share of the available width. Preserve aspect
  ratio and keep the size constant while dragging.
- In portrait, move the default full-body positions clear of the hinge,
  the screen tip and the table legs. Preserve manually placed figures.
- Keep horizontal drags within the assigned area. The pointer can still
  target the lantern or another figure.
- Switch the model and its placement in the same frame. Preserve the floor
  position and furniture offset separately. Pause idle movement on hover,
  focus, speech, card editing and reduced motion.

## Text reader

![Original collection with fixed header, histogram, central rule and open paper](ui-v2/text.jpg)

### Fixed header

Use a `100dvh` shell. Keep navigation, collection tools and progress fixed
above one scrolling paper area. A 5px timber strip caps the pale sky wash.
A hairline closes it. At 1280 × 832 the navigation and original collection
header measure 56px and 118px. At 390 × 844 they measure 45px and 104px
beneath a 4px strip. Allow height for wrapping metadata.

| Area | Left | Right |
| --- | --- | --- |
| Navigation | Small curtain brand and 「← 角色后台」, both return home | `WHO SAYS WHAT / 銀魂` on wide screens |
| Collection | Title, editable inline for personal collections | Coloured initials ▾, search, Aa, divider, 「文字 / 逐句」 |
| Metadata | Count and description | 「按原作排序」 for personal collections, 「分享」 and ⋯ beside the description |
| Progress | Episode histogram and caption, or personal line range and cells | Previous episode, selector and next episode for the original |

On phones, move the collection actions to navigation and keep the mode
labels visible. The collection title has no collection switcher.

### Toolbar and progress

- **People.** Scroll all cast initials in a single row beside a fixed ▾.
  Use 25px circles in up to 115px, 21px on phones and up to 49px of strip
  width at ≤430px. Click to open 「选择人物」. Use a 244px desktop popover
  with a fixed heading and vertically scrolling rows, 40px high on desktop
  and 46px on phones. Put checkbox and name left, star right.
  - [Original collection](ui-v2/people.jpg) lists the main character, then
    the rest of the cast, then other available individuals.
  - [Personal collection](ui-v2/people-personal.jpg) lists only the current
    cast, including speakers added automatically by that collection.
  - Keep the main checked with ★ and 「主视角」. Freeze row membership and
    order while open so a checkbox can be toggled back. Update the cast
    immediately. Rebuild the list on reopening. Add anyone outside a
    personal collection's current cast from home.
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
source dropdown and the accent text action 「移除」. Offer only the current
cast in 「今天上场」 order, followed by dashed 「?」 for unassigned dialogue.
Keep the chips in one horizontal scroll area. The adjacent toolbar controls
can wrap. Changing cast membership leaves existing line assignments intact.
An annotation retains only the type switch and 「移除」. Original dialogue allows notes and model changes. Keep its
words read-only and omit insertion, removal and reorder controls.

Click an avatar to open its model picker: the models, 「沿用」 and
「上传模型」, then the model's expressions and motions as emoji, each row
only when the model has such choices, the emoji's name in a tip on hover
or focus. Size it from the prototype (`prototype/pickers/`): 270px wide
(310px on phones), 10px padding, 60px model tiles with 32px thumbnails,
eight 32px emoji to a row (36px on phones). Mark the selection with a
light tint of the character's colour and a thin outline. Hang it 11px
from the avatar and keep it there as the page scrolls or redraws
(`ui/overlay.ts` `followAnchor`). Save on click. 「沿用」 restores the last
choice for this character, falling back to the character's default. The selection bar provides count,
「全选」, 「台下 / 从台下移除」, 「＋台词集」, personal 「移除」, 「复制」
and 「完成」. Copying to another collection creates independent editable
lines and preserves the current reading position.

**Responsive sizing.** Start with side insets of
`max(4vw, (100vw - 1260px) / 2)`. Use 3vw at ≤1050px, 14px at ≤700px
and 10px at ≤360px. Step avatars from 54px to 46px and then 41px at the
first two breakpoints. On phones keep the mode labels visible and omit
their icons. Use the [phone toolbar](ui-v2/edit-phone.jpg) as the current
reference. Keep the source menu anchored to its trigger. The bottom-sheet
model picker still needs review with the on-screen keyboard open.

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
| Portraits | 74% of player height, feet at panel rim | 39% of player height, same baseline |
| Dialogue panel | `clamp(170px, 23dvh, 204px)`, about 191px at the captured size | `min(210px, 32dvh)` |
| Nameplate | 17px, inset 4% from the active side | 15px, same proportional inset |

At heights ≤500px use a 36dvh dialogue panel and restore the three desktop
columns. Keep the mode switch and advance action reachable.

### Anchor portraits to the dialogue box

- Use the top of the panel as both actors' baseline. Place the visible
  feet 3px behind the rim. Correct transparent padding per model. The sample
  SVG ends at y=114 in a 120-unit view box, so shift it down by 5% of its
  fitted drawing height before applying the overlap.
- Layer scenery, actors, panel and nameplate in that order. Leave floor
  visible beside the figures. Put the small vertical actor labels at the
  outer edges of their slots. Keep the active nameplate on the rim.
- Hold positions and scale through speaker changes and annotations. Anchor
  the picker to the portrait. Clicking or dragging an actor never advances
  the script. Check clearance with wide costumes and cropped portraits.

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
| Unselected or unassigned dialogue | Keep the step. Offer 「跳过」 to the next selected speaker. For dialogue with no site character show 「其他对白」 in the right slot. |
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
the preview. Size them from the prototype (`prototype/pickers/radial.ts`):

| Part | Wide | Phone (≤700px) |
| --- | --- | --- |
| Inner arc | Radius 112px (the outer less 52px), 40px targets 46px apart, over 144° | 37px targets |
| Outer arc | Radius 164px, 34px targets 39px apart, over 148°, or 68° each for expressions above and motions below | 32px targets |
| ‹ › | 29px, filled, the chevron along the arc | 27px |

The inner arc holds the models, then 「沿用」 and 「管理模型」, which stay at
its end. Choosing a model keeps the picker open. The outer arc shows the
line's model's solid expression and dashed motion controls as soon as the
arcs open. A row that does not fit scrolls one item a step by ‹ ›, the
wheel or a trackpad (one step per 155ms), wrapping round, with the choice
in use in view; items move without animation. Outline the selection in
the character colour. Leaving both areas restores the saved appearance.
Shrink the arcs to the window; on phones keep them above the dialogue box.

## Implementation checks

Run the following from the repository root with the prototype available.

```sh
python3 -m http.server 8765 --bind 127.0.0.1 -d prototype
```

| Reference | Visual source under `prototype/` | App integration under `app/src/` |
| --- | --- | --- |
| [Curtain and door](http://127.0.0.1:8765/) | `index.html`, `palette/{veranda,byobu,zataku,figures,noren}.svg`, `palette/shoji.css`, `controls/controls.{js,css}` | [Home](../app/src/home/index.ts), [roster](../app/src/home/roster.ts), [card](../app/src/home/card.ts), [scene](../app/src/home/scene.ts) |
| [Episode 17](http://127.0.0.1:8765/#reader) | `controls/reader/page.html`, `reader.css`, `daylight.css`, `lake.svg` | [Header](../app/src/reader/header.ts), [text](../app/src/reader/text.ts), [shared styles](../app/src/style.css) |
| [Personal collection](http://127.0.0.1:8765/?book=1#reader) | `controls/reader/reader.js`, `boards.svg` and the same reader styles | [Editing](../app/src/reader/edit.ts), [selection](../app/src/reader/selection.ts), [stage](../app/src/reader/stage.ts), [arcs](../app/src/avatar-ui/radial.ts) |

The prototype shares one in-memory session across both pages. Reloading
resets sample edits. The app persists browser data as specified in
[Reader data v2](READER_DATA_V2.md).

- [ ] At 1280, 768, 390 and 320px, inspect the curtain slit, Start arrow,
      lantern, door rails and full figure silhouettes. Check fallback fonts.
- [ ] Preview, pin and dismiss the roster. Open a card, change cast, go back
      and verify keyboard focus. Repeat on touch and with reduced motion.
- [ ] Drag the [five-name cast](http://127.0.0.1:8765/?cast=k,t,s,o,a)
      from first to last. Check the label and ＋ stay fixed. Test each axis
      with long lists and verify release never activates the underlying item.
- [ ] Create a character from the floor sign and check its card opens.
      Check the roster action opens the same dialog. Verify the sign
      stays clear of the table and remains reachable on a phone.
- [ ] Open the book, select several slips and check that one speaker
      answers. Follow a source link and return to the original cast.
- [ ] Drag each half body to both ends of its tabletop slot and into the aisle.
      Check the cut stays hidden. Switch to a full body, return to the
      half body and resize. Check the floor shadow appears only on the floor.
- [ ] Compare both people pickers. In 「祭りの夜」, deselect 高杉 and reopen.
      Only 桂 remains in the picker. The editor offers 桂 and 「?」.
- [ ] Try empty and long casts, a long collection name, ruby, Chinese alone,
      the wrapped editor and bottom selection bar. Check the last line.
- [ ] Switch speakers and step through the second step of the
      [stage sample](http://127.0.0.1:8765/?book=1#stage) in both directions. Check the nameplate, portrait contrast,
      history, step count and both arcs in portrait and landscape.
- [ ] Verify that returning home preserves the cast and collection and that
      Start opens text mode again.
