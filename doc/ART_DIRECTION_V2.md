# Art direction v2

**Working visual reference** — [风入帘 · daylight veranda](http://127.0.0.1:8765/palette/daylight.html?shoji#curtain).
Run the [prototype server](../prototype/README.md) and choose 「缘侧 · 风入帘」.
The board compares the earlier room, the translucent screens and the complete
curtain and sliding door. Its review controls sit outside the illustration.

Use this board for the character page. The earlier violet veranda and dark
Start button are historical studies. Press 「开始」 on the curtain to enter
the [daylight reader](#reader) in text mode. Both pages are design prototypes.

The [character page](CHARACTER_PAGE_V2.md), [reader](FRONTEND_DESIGN_V2.md)
and [data](READER_DATA_V2.md) specifications govern behaviour. This guide
covers drawing, typography, colour and placement.

For control placement, responsive dimensions and interaction states, see the
[UI implementation guide](UI_IMPLEMENTATION_V2.md).

## Visual language

Look across a sunlit wooden floor, through paper screens, towards a lake.
The curtain carries the title and the choices. The door carries the roster.
The characters have room to move below both. Let the eye find the title,
the cast and 「开始」 before it starts exploring the landscape.

### What the references contribute

| Reference | What to look at | How to draw it here |
| --- | --- | --- |
| [Hiroshige, horizontal mist](https://otakinen-museum.note.jp/n/n67ee10dc4ebd?hl=en) | A roofline can disappear and still read as one roof. | Draw a continuous pine behind the left post. Let the paper mute the branch. Keep the lake open between the banks. |
| [Ikko Tanaka, wave poster](https://www.itsnicethat.com/articles/ikko-tanaka) | Each crest repeats the same curve and change in value. | Repeat one shallow sag across the two curtain panels. Follow it with a single pale seam. |
| [Tom Pigeon, Harbour](https://design-milk.com/minimalist-prints-from-tom-pigeon/) | A small dark bar anchors much larger light shapes. The gaps have clear widths. | Put the deepest wood tone under the beam and at the feet of the screens. Leave a strip of light between the shore and sill. |
| [Malika Favre, Kuoni](https://www.creativeboom.com/work/bold-and-beautiful-vintage-inspired-travel-illustrations-for-kuoni-france-by-malika-favre/) | A curved rail, straight deck seams and unoutlined mountain planes distinguish depth. | Give the floor straight seams, the pine tapered curves and the distant peak a single sunlit face. The sky can stay empty. |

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
| Cast, collection, Start, card name | Noto Sans SC 500 | 0.045 em tracking for actions. Make the card name about 1.5 times the list size. |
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
  on the left, the collection and 「开始」 on the right. Leave import and
  export in the clear patch of sky beside the left post.
- **Through the opening.** A pine enters from the left. A single high peak
  sits right of centre, with a lower bank on either side. Keep the lamp
  clear of the ridge. Leave out birds, boats, houses and extra ornaments.
  The small gap under the landscape separates it from the veranda.
- **Below.** The open floor starts near 63% of the height. Keep roughly
  37% for the characters. Stagger feet in depth. Keep the tallest part of
  every figure below the sliding door’s lower rail, including during drag.
- **Phone.** At 660 CSS px and below, switch to the 650 × 1040 composition.
  Give the curtain 74% of the width. Stack the utilities, title, cast and
  action row. Shorten the slit to the hem and let the lantern emerge below
  the right edge. Preserve the floor depth and the scale of the faces.

### Controls in the illustration

The right side of the illustration is one sliding screen. Its top and foot
stay on the same rails as the left screen. Keep the exposed strip translucent
and the contents nearly opaque. Hovering over the handle previews the roster.
A click or tap holds it open. Opening a card replaces the list inside that
same frame. Keep the back and close actions in the header. Slide horizontally
over 350 ms and use an immediate change with reduced motion.

| State | Visual treatment |
| --- | --- |
| Cast | Put the main character first with a filled star. Keep the add control beside the names. Preserve a clear gap at the curtain split. |
| Roster | Align portrait, name and separate cast action on one row. Use a fine rule between rows and a warm paper tint on hover. Keep the handle visible as the door moves. |
| Character card | Give the name and model priority. Keep 「上场」 and 「下场」 in a consistent place. Use a colour border for the default stage model and a separate check for backstage visibility. |
| Scene interaction | Reveal a nameplate and its separate cast action on hover or focus. Keep Japanese speech above the smaller translation. Leave idle figures free of labels. |
| Floating target | During a drag, mark the lantern with a fine dashed ring. Use a small amber highlight and 「松开以悬浮」 on entry. Clear them on release or cancellation. |
| Groups | Show the blended character colour and temporary edit entry during an encounter. Reuse the individual card’s model and line controls. |
| Menus and dialogs | Use the same reading paper, ink and thin dividers. Anchor menus to the control. Keep focus rings visible. Pair colour with a label or symbol for selection and destructive actions. |

The art board uses five sample figures to check spacing. It previews dragging,
the roster, a compact card and temporary cast choices. The full card editor,
collection flow, backstage visibility rules and floating interactions are
specified in the [character page design](CHARACTER_PAGE_V2.md). Use the
[earlier interactive study](http://127.0.0.1:8765/controls/) to inspect
those control layouts.

## Chibi poses

Keep the built-in characters in their costumed Elizabeth designs. Give
user-created characters a round head, a soft body, short capsule limbs and
a scarf in their own colour. Keep faces and costume details recognisable
at the smallest roster size.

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

Open [湖畔 · original collection](http://127.0.0.1:8765/controls/?shoji#reader)
for the episode histogram, or [祭りの夜 · personal collection](http://127.0.0.1:8765/controls/?shoji&book=1#reader)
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
- Align dialogue to a fine centre rule. Carry speaker colour into the
  avatar rim and the edge nearest the words. Give ruby its own clearance.
  Keep translations slightly smaller when both languages are visible.
- Centre script annotations on neutral paper. Put private notes in warm
  brown below a dashed divider. Use a dashed edge for collapsed context.
- Reveal handles and sources when needed. In the editor, use a small type
  switch and single-character colour chips. Outline the selected speaker.
  Put 「移除」 last in the source menu. Keep the selection bar at the bottom.
- On phones, retain left and right alignment in a single column. Test a
  wrapped toolbar and bottom-sheet model picker before settling the layout.

### Stage mode

Open the same pine and lake to the full width of the stage. Bring the
wooden floor back under the portraits and soften the scenery behind the
timeline. Keep the compact header above a thin progress line. Put the current
dialogue on warm paper with a short nameplate in the speaker’s colour.

Keep the main portrait on the left. Hold both positions and sizes steady.
Keep both portraits opaque so the mountain cannot show through a face.
The speaker has full brightness and a warm highlight. The listener drops
to 63% brightness and 70% saturation.

Anchor the speaker’s name at the corresponding end of the dialogue box with
equal insets. Keep the words left-aligned. Reserve the middle for the current
annotation and up to five preceding steps. On small screens, keep this area
clear of the faces.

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

1. Compare 「透光纸门」 with 「短帘与拉门」 at 1280, 768, 390 and 320 px.
   Check the curtain split, lantern clearance and full height of the figures.
2. Toggle 「只看明暗」. The words and faces should read before the lattice or
   floor seams. Toggle 「只看插画」 to check the silhouette and gaps by themselves.
3. Slide the roster open, open a card and return to the list. Check the two
   doors against the same horizontal rails. Try touch, keyboard and reduced motion.
4. Check the CJK fonts with and without the web fonts loaded. Keep the seal,
   title and action row clear of the slit and edges.
5. In the reader, try a short exchange and a line with ruby. Switch to
   「逐句」, check both rings above the speaker and advance through a centred
   annotation. Check that the faces stay clear and the feet stay on the boards.

The [reader stylesheet](../prototype/controls/reader/daylight.css) uses
[one lake illustration](../prototype/controls/reader/lake.svg) for both
modes and a [foreshortened floor](../prototype/controls/reader/boards.svg)
on stage.

Edit the [room and lattice](../prototype/palette/shoji.svg),
[curtain](../prototype/palette/noren.svg), [type and controls](../prototype/palette/shoji.css)
and [door interactions](../prototype/palette/shoji.js). The
[underlying landscape](../prototype/palette/quiet.svg) and
[shared light and colours](../prototype/palette/tone.svg) also serve earlier boards.
