# Art direction v2

Start the [local prototype server](../prototype/README.md) and open the
[daylight veranda](http://127.0.0.1:8765/). Choose a cast and a collection
on the curtain. Press 「开始！」 to enter the [reader](#reader) in text mode.
The [five-name cast](http://127.0.0.1:8765/?cast=k,t,s,o,a) shows how the
curtain holds its shape as the list grows.

The [character page](CHARACTER_PAGE_V2.md), [reader](FRONTEND_DESIGN_V2.md)
and [data](READER_DATA_V2.md) specifications govern behaviour. This guide
covers drawing, typography, colour and placement.

For control placement, responsive dimensions and interaction states, see the
[UI implementation guide](UI_IMPLEMENTATION_V2.md).

## Visual language

Look across a sunlit wooden floor, through paper screens, towards a lake.
The curtain carries the title and the choices. The door carries the roster.
The characters have room to move below both. Let the eye find the title,
the cast and 「开始！」 before it starts exploring the landscape.

### What the references contribute

| Reference | What to look at | How to draw it here |
| --- | --- | --- |
| [Hiroshige, horizontal mist](https://otakinen-museum.note.jp/n/n67ee10dc4ebd?hl=en) | A roofline can disappear and still read as one roof. | Draw a continuous pine behind the left post. Let the paper mute the branch. Keep the lake open between the banks. |
| [Ikko Tanaka, wave poster](https://www.itsnicethat.com/articles/ikko-tanaka) | Each crest repeats the same curve and change in value. | Repeat one shallow sag across the two curtain panels. Follow it with a single pale seam. |
| [Tom Pigeon, Harbour](https://design-milk.com/minimalist-prints-from-tom-pigeon/) | A small dark bar anchors much larger light shapes. The gaps have clear widths. | Put the deepest wood tone under the beam and at the feet of the screens. Leave a strip of light between the shore and sill. |
| [Malika Favre, Kuoni](https://www.creativeboom.com/work/bold-and-beautiful-vintage-inspired-travel-illustrations-for-kuoni-france-by-malika-favre/) | A curved rail, straight deck seams and unoutlined mountain planes distinguish depth. | Give the floor straight seams, the pine tapered curves and the distant peak a single sunlit face. The sky can stay empty. |
| [Utamaro, Girls Entertained by Performers](https://www.metmuseum.org/art/collection/search/37312) | The screen entering at the lower left anchors the foreground. | Let the short leaf run beyond the left edge. Angle the longer leaf towards the open centre. |
| [Utamaro, Mother and her Children](https://www.metmuseum.org/art/collection/search/857956) | A high painted screen and a low desk have distinct silhouettes. | Balance the taller painted surface with a low table. Leave the space between the legs open. |
| [Clifton Karhu, Tomiyo Garden](https://myhanga.com/artworks/clifton-karhu-tomiyo-garden) | A cropped screen on one side and a low plane on the other leave a path into the garden. | Reverse the sides here. Bring the paper screen in from the left and set the smaller table farther back on the right. |
| [Irasutoya, 和室のイラスト](https://www.irasutoya.com/2013/11/blog-post_6575.html) | The floor seams and the open space beneath the table locate the furniture in a flat drawing. | Let the tabletop interrupt a short floor seam. Keep the legs clear of the corner sign. |

### Edges and curves

Draw the scene in editable SVG. Keep the view frontal, with a level beam
and sill. Only the receding floor seams converge. Choose an edge by what
it describes.

| Element | Construction | Weight in the current drawing |
| --- | --- | --- |
| Mountain, shore, lake and pools of light | Adjacent fills or a gap of paper | No outline |
| Timber | Straight filled strips with a narrow edge facing the light | 12 units for a post, 3 for the dark lip on the 1440 × 840 board |
| Paper lattice and roster dividers | One shared rule. Left and right screens reuse the same SVG panel. | 0.12% of board width, clamped to 1–1.75 CSS px |
| Board seams | Short runs that end before crossing the centre | 1.25 SVG units, with the foreground lines at 72% opacity |
| Lantern | A fine cord and outer contour, lighter curved ribs | 1.7 units outside, 1.2 inside at 65% opacity |
| Control icons | Open strokes with round caps and joins. Use solid shapes for the cast star and door triangle. | 1.8 units in a 24 × 24 icon |
| Pine | Broad tapered limbs, a few short forks and overlapping leaf shapes | 2 local units for the forks. Use the silhouette for detail. |

These measurements belong to their own coordinate systems. Check the
rendered result at phone size. A screen grid should still be legible when
a floor seam nearly disappears. Keep the strongest dark edges around faces,
words and actionable marks.

On the 840 × 248 curtain drawing each panel spans 402 units. Its hem drops
8 units at the centre, about 2% of the span. Repeat the curve 14 units
above it for the seam. Give the centre split a soft tip. Keep the side
folds narrow enough to leave the cloth behind the lettering even in tone.
Use the same restraint on the lamp. The round body and loose tassel are
enough to convey its material.

### Colour and light

| Role | Colour | Placement |
| --- | --- | --- |
| Ink | `#264b5b` | Title, names, controls and door lettering |
| Seal and action | `#bd5940` and `#9e3f29` | The seal is a small solid mark. Start uses the deeper ink for text and arrow. |
| Daylight | `#cee5eb` → `#faf6e9` → `#fffdf5` | One vertical sky wash. The middle stop sits at 62%. |
| Distance | `#6e89a6` → `#afc7d1` → `#dae5de` | Shade inside the main peak only. Its lit face is flat apricot `#f4cfac`. |
| Water and pine | `#b8d9d4`, `#416c72`, `#355864` | Lake, canopy and tapered branches |
| Curtain and paper | `#c6e2de` at 80%, `#fffdf2` at 72% | Transmit sky through cloth and the garden through the paper screens. |
| Wood and sunlit floor | `#ceb89d`, `#fffaee` | Posts and broad open floor |
| Shade | `#f8efdf`, `#d9e3df` | Warm side planes and cooler shadows at the door feet |
| Lantern | `#ffca91` | One warm landmark on the right |
| Reading surface | `#fffdf4` at 98% | Roster and character details over the scene |

Light enters from the opening, slightly left of centre. The lit face of
the peak, a pale edge on the sill and the broad opening between the floor
shadows carry the same light. Leave the sun itself out. Keep the large
gradients in the sky and mountain. Use flat, translucent shapes for cloth,
paper, timber and shade. Give a figure a short contact shadow and a softer,
slightly offset shadow. Keep the text free of shadows.

### Type

| Role | Face and weight | Spacing and scale |
| --- | --- | --- |
| 「銀魂台詞」 and 「万」 | Shippori Mincho 600, Japanese language tag | Title tracking 0.145 em. Title size 3.36% of board width on desktop and 7% on phones. |
| Cast, collection, Start, card name | Noto Sans SC 500 | 0.045 em tracking for actions. Set the card name at 21 px, or 18 px at viewport heights up to 700 px. |
| Utilities, roster and short labels | Noto Sans SC 400 | Keep labels compact. Increase the type relative to the drawing on narrow screens. |
| Reader dialogue | Shippori Mincho for Japanese, Noto Sans SC for Chinese | Use normal tracking for running text. Leave room for ruby and respect the reader’s size settings. |

Use Hiragino Mincho ProN or Songti SC for the title fallback and PingFang SC
or Microsoft YaHei for Chinese controls. Keep the title as live text. The
seal is the only tilted type. Use a short line icon beside an action with
the same visual weight as the strokes of its label.

## Character page

### Composition

- **Above.** Keep the top beam continuous. Hang one short curtain from it.
  On desktop the curtain occupies 55% of the width and about 26% of the
  height. Centre the title over both panels. Put 「今天上场」 and the cast
  on the left, the collection and 「开始！」 on the right. Leave import and
  export in the clear patch of sky beside the left post.
- **Through the opening.** A pine enters from the left. A single high peak
  sits right of centre, with a lower bank on either side. Keep the lamp
  clear of the ridge. Leave out birds, boats, houses and extra ornaments.
  The small gap under the landscape separates it from the veranda.
- **Below.** The open floor starts near 63% of the height. Keep roughly
  37% for the characters. Stagger feet in depth. Keep the tallest part of
  each resting full-body figure below the sliding door’s lower rail.
- **Folding screen.** A tall two-panel screen enters from the left.
  Let the long panel recede towards the centre. Fold two broad bands of
  shoreline with the translucent paper. Keep the timber frame opaque and
  slightly darker than the door lattice. Leave floor visible in front.
- **[Book of Answers](ANSWER_BOOK.md).** Lean a small indigo book against
  the long panel. Match the book's straight edges, flat fills, thin rules
  and short shadow to the timber and paper around it. Repeat the distant
  peak and a few strips of water at the foot of the left page. Reserve the
  right page for the slips, then the answer and its source.
- **Low table.** Place the table on the indoor floor by the right door.
  Keep the tabletop bare, with an apricot lit plane and a shaded front edge.
  Leave floor visible between the legs and in front of the table, all the
  way to the 「＋ 新角色」 sign. Keep the centre open to the lake.
- **Phone.** Use the 650 × 1040 composition on portrait screens up to
  660 CSS px wide or when the width-to-height ratio is 9:10 or narrower.
  Give the curtain 74% of the width. Stack the utilities, title, cast and
  action row. Shorten the slit to the hem and let the lantern emerge below
  the right edge. Preserve the floor depth and the scale of the faces.

### Controls in the illustration

Keep the right screen aligned with the left while browsing the roster.
The translucent handle stays between the rails even when the editor opens.
Extend the paper behind the editor to the full height of the viewport.
Keep the same ink, warm paper and fine dividers across both states.

| State | Visual treatment |
| --- | --- |
| Cast | Fix 「今天上场」 and ＋ at opposite ends. Scroll full names between them in one row with 0.85 em gaps. Put ★ on the first name. Keep the star and remove actions in the menu opened by a name. |
| New character | Stand 「＋ 新角色」 in the lower right on a short timber post and foot. Match the paper face, fine wood edge, ink and red accent of the door handle. Use the same teal hover treatment. |
| Roster | Align portrait, name and a separate cast action on one row. Give hovered rows a warm tint. Hold the heading and bottom controls steady as the rows scroll. |
| Character card | Keep back and close at the top and the cast action at the foot. Place identity, palette, models, lines and collection names on one sheet. Give the default model a colour border and each backstage toggle a separate check. |
| Scene interaction | Reveal a nameplate and its separate cast action on hover or focus. Keep Japanese speech above the smaller translation. Leave idle figures free of labels. |
| Floating target | During a drag, mark the lantern with a fine dashed ring. Use a small amber highlight and 「松开以悬浮」 on entry. Clear them on release or cancellation. |
| Groups | During a meeting, show the heart or, in group mode, the pink ♡ bubble above the two. Give the group card the blended character colour and reuse the individual card’s line controls. |
| Menus and dialogs | Use the same reading paper, ink and thin dividers. Anchor menus to the control. Keep focus rings visible. Pair colour with a label or symbol for selection and destructive actions. |

Let model tiles and 「出现在」 labels travel horizontally. Give 「台下台词」
the remaining height and scroll the lines vertically. In short landscape
views, put identity and models beside the lines. Keep collection names
below both columns. See [scrolling within controls](UI_IMPLEMENTATION_V2.md#scrolling-within-controls)
for mouse, touch and wheel behaviour.

See [half-body models](UI_IMPLEMENTATION_V2.md#half-body-models) for the
layer order. A half-framed animated model has no floor shadow. Keep its
lower edge behind the solid tabletop at both ends of its walk.

## Chibi poses

Draw both designs with Pixi Graphics. The standing frame is 200 × 240,
the seated frame 200 × 180 and the prone frame 320 × 120. Let neighbouring
shapes and the light from the upper left define the edges. Keep dark marks
for features such as eyes and mouths. Check each silhouette at the size
of the roster thumbnail and at about 100 px tall on the veranda.

**Elizabeth.** A compact, cool white bell of cloth has a domed top, a
gently curved hem, two little flippers and yellow webbed feet. An ivory
plane catches the light on the left. A pale blue-grey plane turns the
right flank away from it. Give the wide-set white eyes a thin blue-grey
rim, a dot pupil and three lashes. Two touching yellow and amber shapes
form a small oval bill.

The wig identifies the built-in character. Katsura has a smooth blue-black
crown with a single lighter sweep, an asymmetric fringe and two slender
locks tapering below the shoulders. Keep both pupils visible. Takasugi
has a purple crown with one upturned lock, tousled sides and a broken
lavender wave of light. Diagonal bangs fall over linen wraps on the
viewer's right. Leave the other eye visible. Other outfits use plain Elizabeth.

**User-created characters.** The head takes up about 44% of the height.
Frame a pale mochi face with a blue-black bob, a shallow curved fringe,
three outward tips at each cheek, two small sprouts on top and one quiet
blue highlight. Keep the eyes low with a small glint in each, soft apricot
cheeks and a tiny smile. Leave a short neck visible even at rest.

The plain, loose robe falls from a shallow neckline to the ankles. Round
sleeves reveal just the fingertips, and two small dark shoes peek out
under the hem. Keep the neck free of a hood or collar. The robe and both
sleeves share one gentle diagonal gradient. Use the character's chosen
colour for the midtone, warm the upper left towards ivory and deepen the
lower right towards blue ink. Small darker folds separate the sleeves.
The three sample colours share one standing pose.

- **Standing.** Anchor the feet to the contact shadow. Let the eyes and
  costume provide the strongest contrast.
- **Sitting.** Hug both knees to the chest, with the shoes or webbed feet
  peeking out below. Share the standing face and hair. Elizabeth gathers
  the white robe into two rounded knees and curls both flippers inward.
- **Lying.** Show the figure from the side, belly down, cheek or bill
  against the floor, feet sticking out behind. The one visible eye stays
  open at rest and closes for sleep. Leave a low, broad back for stacking.
- **Group.** Build 「趴趴叠叠乐」 from the members’ lying poses. Each upper
  figure rests on the back of the one below. Preserve individual colours,
  accessories and visible faces. Use the blended colour for group identity.
  Keep a floating pair or trio together and leave room for the model picker.

Draw each part in code. Keep face offsets, limb positions, stack spacing
and timing easy to adjust. Use a small settling motion, breathing or an
occasional blink. Leave the scene quiet while the reader is choosing a cast.

## Reader

Open [湖畔 · original collection](http://127.0.0.1:8765/#reader)
for the episode histogram, or [祭りの夜 · personal collection](http://127.0.0.1:8765/?book=1#reader)
for inline editing and a playable annotation on the second step. Switch between
「文字」 and 「演绎」 in the header. 「角色后台」 takes the sample collection and
cast back to the curtain. The prototype keeps edits only for the current
visit. See the [reader specification](FRONTEND_DESIGN_V2.md#3-reader-page)
for the full product behaviour.

### Text mode

Hang the title and seal on a small version of the home curtain. Keep a single
pale sky wash behind the navigation, collection title, controls and histogram.
A narrow wood rule separates the fixed header from the scrolling page.
Keep the centre of the paper clear. At the outer edges the pine and peak
appear faintly, fading before the text columns.

Set Japanese in Shippori Mincho 500 at 19 px on desktop and 17 px on phones.
Set the accompanying Chinese translation in Noto Sans SC at 14 and 13 px
respectively. Keep the text on open paper with a single 2 px speaker-coloured
edge. Give the line a full outline as it enters edit or selection mode.

- Stack character-coloured bars by line count. Mark the current episode
  with a thin marker and a diamond. Preserve a name or initial wherever
  colour identifies a character.
- In the cast picker, align checkboxes and names on the left and stars on
  the right. Mark the main character with a filled star and 「主视角」.
  Scroll initials horizontally beside the fixed arrow and picker rows
  vertically below the heading. In personal collections use just the current
  cast for the picker and speaker chips. Keep 「?」 for unassigned dialogue.
- Align dialogue to a fine centre rule. Carry speaker colour into the
  avatar rim and the edge nearest the words. Give ruby its own clearance.
  Keep translations slightly smaller when both languages are visible.
- Centre script annotations on neutral paper. Put private notes in warm
  brown below a dashed divider. Use a dashed edge for collapsed context.
- Reveal handles and sources when needed. In the editor, use a small type
  switch and single-character colour chips. Outline the selected speaker.
  Scroll chips horizontally. Put 「移除」 after the source dropdown as a
  separate action. Keep the selection bar at the bottom.
- On phones, retain left and right alignment in a single column. Test a
  wrapped toolbar and bottom-sheet model picker before settling the layout.

### Stage mode

Open the same pine and lake to the full width of the stage. Bring the
wooden floor back under the portraits and soften the scenery behind the
timeline. Keep the compact header above a thin progress line. Put the current
dialogue on warm paper with a short nameplate in the speaker’s colour.

Keep the main portrait on the left. Rest both figures on the top edge of
the dialogue box. Allow the visible feet to overlap the rim by 3 px behind
the paper, compensating for transparent margins in each model. Keep the
vertical character labels at the outer edges. Hold position and size steady.
Both figures stay opaque. Give the speaker a warm highlight and dim the
listener to 63% brightness and 70% saturation.

Place the active nameplate 4% in from the speaker’s side of the rim.
Keep the words left-aligned. Reserve the middle for the current annotation
and up to five preceding steps. On phones, move history above the faces.

Only annotations outside the default folds get a step. Centre each on a
neutral patch without a speaker name. Dim both portraits and clear the dialogue
box except for the advance control. Wait for a click. Fade the annotation and
its background together as they move into history. Keep older dialogue aligned
to the side of its speaker.

Place two open arcs above the portrait. The inner arc selects a model and
includes 「沿用」 and management. The outer arc shows expressions with solid
outlines and motions with dashed outlines. Turn the arcs inward when height
is limited. Preview changes on the visible portrait.

## Review checklist

1. Check the curtain, lantern and resting figures at 1280, 768, 390 and
   320 px. Try fallback fonts. Drag the cast to its last name and check the
   gap before ＋ and the clearance around the slit.
2. Open the roster, then the [full-height card](ui-v2/card.jpg). Check
   the handle against the rails. Repeat in [landscape](ui-v2/card-landscape.jpg).
   Scroll each list separately and check the fixed actions stay visible.
3. Compare the [original](ui-v2/people.jpg) and [personal](ui-v2/people-personal.jpg)
   cast pickers. Check the last speaker chip and the dashed 「?」 on a phone.
4. Advance the [stage sample](http://127.0.0.1:8765/?book=1#stage) through
   the annotation and reply. Check foot contact, the nameplate switching
   sides and clearance above both faces when the picker opens.

## Drawing and control files

- Home uses the [veranda](../prototype/palette/veranda.svg),
  [folding screen](ui-v2/answer-book/screen.svg), [low table](../app/src/home/scenery/zataku.svg),
  [curtain](../app/src/home/scenery/noren.svg) (first snow, from
  [the seasons prototype](../prototype/noren/seasons.html), with its lift)
  and [figures](../prototype/palette/figures.svg).
  See the [home layout](../prototype/index.html), [screen styles](../prototype/palette/shoji.css),
  [controls](../prototype/controls/controls.css) and [interactions](../prototype/controls/controls.js).
- The [reader](../prototype/controls/reader/page.html) uses the same
  [lake](../prototype/controls/reader/lake.svg) in both modes and adds
  [floorboards](../prototype/controls/reader/boards.svg) on stage.
  See [reader styles](../prototype/controls/reader/daylight.css) and
  [playback and editing](../prototype/controls/reader/reader.js).
