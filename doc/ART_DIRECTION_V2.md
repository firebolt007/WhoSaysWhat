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
- **Indoor foreground.** An angled two-panel screen enters from the left.
  Use one hinge close to the viewer. Let the long, uninterrupted paper
  panel recede towards the centre. Fold the shore motif with the paper.
  Keep the timber frame slightly darker than the door lattice.
- **Low table.** Place the table farther back on the indoor floor by the
  right door. Its top sits above the highest corner of the foreground
  screen in the picture. Use the same portrait scale behind both pieces.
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
layer order and the [interactive preview](http://127.0.0.1:8765/?half=k,t).
A cropped portrait has no floor shadow. Keep its lower edge behind the
paper or solid tabletop at both ends of its walk.

## Chibi poses

Keep the built-in characters in their costumed Elizabeth designs, drawn
after full-length pictures of her (anime stills, fan art, two costumes)
and in the same manner. She is a plump white cloth robe worn over someone, after the cute fan
art most: one convex curve from the top to the hem's corner, a round arch
of a crown, sides that leave the circle still heading a little outward
and bulge gently to the widest points low near the hem (never in: a
vertical tangent at the shoulder followed by a flare is what makes a
waist), a short rounded base, and a hem that is one soft curve sagging in
the middle; big yellow webbed duck feet, turned a little out, flat on the
ground below it; two little flippers hanging behind the body at its sides, drooping a
little out like a resting bird's, so the body's own line passes in front
of them. Each joint of the outline keeps one tangent, so the curve has no
kinks. The user-made chibi's arms are out to the sides and relaxed, as chibi
artists draw a standing figure in a coat: each sleeve leaves the shoulder
heading well out (about 57° from vertical) and curves back towards
hanging (about 34° at the cuff), a loose tube in the coat's own colour
widening to a rounded cuff, with the hand below it out beside the coat.
Its only marks are its outer line, the cuff and an inner line that stops
short of the armpit; the top edge, inside the coat and the same colour,
vanishes, so there is no seam at the shoulder. Judge every change at the
size the figure is seen in the room (about 100 px tall): a change under
about 10 units of the 200 × 240 box is under 4 px there and goes
unnoticed. Light and
shade are flat planes: a deeper plane right of one vertical line, a pale
edge on the left. Round eyes set wide, with tiny dot pupils and three
short lashes each, no shine; a big bill like a lens just under them,
pointed at both ends and split by a line from tip to tip (the upper half
yellow with a pale glint, the lower half deeper), with a flat crescent of shadow under it. She wears no sash: a costume is
a wig on her crown, after pictures of each character, in one flat hair
colour with the same thin line and a pale sheen round the crown on the lit
side. Katsura's is long, straight blue-black hair: a fringe of soft points
just above the eyes and locks falling straight down both sides past the
shoulders, ending in two strand tips. Takasugi's is short, messy dark purple hair cut in sharp strands, after
his chibi and anime pictures: a smooth crown with two small soft locks lifting out of it, curved and
leaning with the hair's flow (no spikes), a few hair sections marked by
soft curves, side hair short by the face and longer towards the back, so
from the front its lower edge slopes down from the inner edge to the
outside, and a fringe of knife-like
strands, short
above one eye and long where they sweep over the other (his left), which a
linen bandage covers. The bandage wraps round her head under the hair,
coming out from under it diagonally over that eye, with wrap lines along
it; it lies on her face, under the bill and the hair, clipped to her
outline. Any other outfit is
plain Elizabeth. Give
user-created characters a storybook figure (after the two references in
[BACKSTAGE_BEHAVIOUR.md](BACKSTAGE_BEHAVIOUR.md) §2.4, with Monument
Valley's robe for the silhouette): a dark bob that follows the face's
shape, cut bluntly with rounded ends, with a blunt fringe and two loose
strands; a white mochi-shaped face (after chibi head guides: a circle with
more mass in the lower half, so the cheeks are full and the chin short and
soft) with a high forehead, dot eyes set low and wide (each with a small
shine), solid round cheeks beside them and a tiny smile; a short neck
joined to the chin without a line; a bell of a coat in their own colour
(after chibi dresses: loose and relaxed, a rounded collar, then one
convex curve down each side that leaves the collar at a soft slope for
the shoulder and falls nearly straight at the hem's corner, with no waist
and never dipping in, and a hem that rolls round from the corners into
one smile-shaped curve),
soft sleeves that swell towards the wrist and small round hands; short
dark legs tapering from the hem to the ankle, so the figure narrows under
the cone like a second, upside-down one, shorter than Monument Valley's.
The head is about 44% of the height (a chibi is two to three heads tall). The cues are the baby schema's (big round head,
high forehead, low wide-set eyes) and the restraint of Miffy, Molang and
Sumikko Gurashi (few features, soft round shapes, tiny limbs). Draw it in the scene's manner, with no gradients (those stay in the sky
and the mountain): flat fills, the character's colour lifted a tenth
towards white for cloth in daylight; a pale edge on the side facing the
opening (the left) and a deeper plane on the side away from it, both flat
shapes at low opacity with straight inner edges, like the furniture's; and
one thin, even outline in the ink `#264b5b` (2 units in the 200 × 240
box). The fringe's cut repeats the
curtain's shallow sag. Keep faces and costume details recognisable at the
smallest roster size.

- **Standing.** Anchor the feet to the contact shadow. Let the eyes and
  costume provide the strongest contrast.
- **Lying.** Turn the same parts into a low belly-down pose, facing the
  viewer with hands in front and short feet visible behind.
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
「文字」 and 「逐句」 in the header. 「角色后台」 takes the sample collection and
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
  [folding screen](../prototype/palette/byobu.svg), [low table](../prototype/palette/zataku.svg),
  [curtain](../prototype/palette/noren.svg)
  and [figures](../prototype/palette/figures.svg).
  See the [home layout](../prototype/index.html), [screen styles](../prototype/palette/shoji.css),
  [controls](../prototype/controls/controls.css) and [interactions](../prototype/controls/controls.js).
- The [reader](../prototype/controls/reader/page.html) uses the same
  [lake](../prototype/controls/reader/lake.svg) in both modes and adds
  [floorboards](../prototype/controls/reader/boards.svg) on stage.
  See [reader styles](../prototype/controls/reader/daylight.css) and
  [playback and editing](../prototype/controls/reader/reader.js).
