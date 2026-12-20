# Art direction v2

The [character page](CHARACTER_PAGE_V2.md) and [reader](FRONTEND_DESIGN_V2.md)
share characters and dialogue. Their layouts and interactions are described
in the page documents. The character page lighting and deep grey-violet
primary action are approved. The control studies below are visual
proposals for both pages.

## Shared priorities

Keep the interface simple. Give dialogue and characters visual priority.
Use short labels for actions and reveal secondary details on demand.
Avoid repeating instructions on every line.

## Character page

### Composition and lighting

Keep the veranda composition from [E](../prototype/project/StyleE-Hanga.dc.html).
Look out from a warm wooden interior past the eaves and paper screens to
a garden, a pine and distant mountains. Use [B](../prototype/project/StyleB-Geometric.dc.html)
for the simple geometric silhouettes, broad colour shapes and soft gradients.
Keep texture light. Place the pine beside the left screen and leave open sky
around the lantern and setting sun. Omit the pagoda, stone lantern, birds
and cloud bands in this composition.

Use blue-violet skylight throughout the scene. The paper screen casts a
broad patch of amber light across the floor on the left. The lantern warms
the beam above it and the boards below. Let the cool light from the garden
reach across the same boards from the right. Echo the grey-violet of the
mountains in the shaded wood. Keep the screen lattice and board seams faint
enough for the light to read across them.

Keep the scene quiet. The lantern barely sways and soft shadows follow the
characters. Give the figures the rounded, playful quality
of [A](../prototype/project/StyleA-Picturebook.dc.html). Keep outlines light
and avoid persistent instructions.

### Controls and typography

Open the [interactive character control study](http://127.0.0.1:8765/controls/)
with the [local prototype server](../prototype/README.md). It opens on the veranda
with the roster and nameplates tucked away. The [earlier comparison board](../prototype/project/StyleEB-Controls.dc.html)
preserves the B and E variants for reference. The switch is only for design review.

Use B’s small corner radii, thin borders, flat diamond swatches and outlined
play icons. Set controls in Noto Sans SC, headings in Noto Serif SC and
Japanese dialogue on the character page in Shippori Mincho.

| Element | Colour |
| --- | --- |
| Navigation | Fade from grey-violet `#605b7c` to the eaves’ `#45405c`. |
| 「今天上场」 strip | Follow the floor lighting from warm white `#faf0e4` on the left through `#f6edef` to pale violet `#edeaf6` on the right. |
| Character card and roster | Fade from pale violet `#edeaf6` at the top through `#f7f3f5` to warm ivory `#fbf1e7` at the bottom. Use `#403b56` for text. |
| Menus and dialogs | Use a shorter gradient from `#f3eff8` to `#fcf5ee`, with the same ink and thin dividers. |
| 「开始！」 | Use deep grey-violet `#514b73` with warm white text `#fffaf4`. |
| Default model | Use the character’s colour for the lower border and 「默认」 badge. |
| Logo seal | Reserve the vermilion accent `#b24b3b` for the seal. |

### Character control study (proposed)

**Surfaces.** Align the right edge of the card and roster with the cast
strip. Use opaque fills so that the eaves and floorboards cannot show
through the text. Echo the cool sky and warm boards in the gradient.
Give the card header a faint wash of the character’s colour. The small
mountain and sunset motif in the header is an optional visual trial.
Keep the rest of the panel free of decoration.

**Hierarchy.** Use 2–3 px corners on small controls and 4–6 px corners on
panels. Use a single fine divider between sections. Reserve shadows for
floating surfaces. Use the same line icons throughout, with a visible
keyboard focus ring, a light hover tint and muted disabled controls.

| Control | Visual treatment |
| --- | --- |
| Cast and collection | Highlight the main character with a filled star and 「主视角」. The collection menu marks the selection with a check and separates the create action with a rule. |
| Scene | Show the nameplate and its separate ＋ or − action on hover or keyboard focus. Use warm white and pale violet for speech bubbles, nameplates and the new-character sign. Keep Japanese above the smaller translation. |
| Lantern | Show the same fine dashed ring while dragging a character or a combined group. When the pointer enters the target, use a soft amber glow and the hint 「松开以悬浮」. Remove both on release or cancellation. |
| Roster | Use a small left-pointing triangle at the right edge. Highlight the row reached from a nameplate with a tint and a thin band in the character’s colour. Pair portraits and names with the same cast controls. Put 「显示银魂人物」 at the bottom. An active group gets a temporary row with a blended tint and an edit icon. |
| Character card | Outline the chosen diamond. Separate model selection from removal and use a dashed tile for adding a model. Keep the play action, editable text and delete action on one row. Show 「出现在」 as quiet read-only text labels. |
| Group editor | Reuse the model and line controls. Show the blended colour and omit the swatches and collection labels. |
| Menus and dialogs | Anchor choice menus to their triggers. Centre creation and confirmation dialogs over a dimmed scene. Put the primary action on the right and use a muted brick red for destructive confirmation. |

The study uses temporary sample data. Model types use stand-ins. Pairs
and trios use draggable chibi stacks. The study opens the reader
in text mode. File imports are previews. Reloading restores the samples. The
[character page specification](CHARACTER_PAGE_V2.md) describes the product behaviour.

## Chibi poses

Built-in characters keep their costumed Elizabeth designs. User characters
have a large round head, a small soft body, short limbs and a scarf in their
own colour. Keep faces, costumes and accessories recognisable in both poses.

- **Standing** is the ordinary individual pose.
- **Lying** is a belly-down pose with the face towards the viewer, hands
  resting in front and short feet peeking out behind. The body is low and round.

**Default group model (「趴趴叠叠乐」).** Stack the members in their lying
poses like plush toys. Each upper member rests on the back of the one below.
Leave each face visible and preserve individual colours and accessories.
Use the blended group colour for the group identity. A slight squash and
rebound helps the stack settle. Keep idle motion subtle, with occasional
blinks, small foot movements and gentle breathing.

**Floating group.** Keep the pair or trio together in one floating window.
Scale the whole stack to fit, keeping every face visible and leaving the
same clearance for the model picker as for a single character.

Draw the poses as SVG in code. Keep proportions, face and limb placement,
accessory offsets, stack spacing and motion timing easy to adjust by hand.

**Group chibis.** Every group has a chibi, generated from its members'
chibis. It inherits their colours and costumes, so no group needs drawing
by hand. It is the group's default look until the group has models of its own.

**Construction.** Use a round head, a soft rounded body, capsule limbs and
a costume or accessory in the character’s colour. Reposition and rotate the
same parts for the lying pose. Assemble those poses to form a group.
The exact shapes and proportions are still open.

## Reader

### Reader control study (proposed)

Open [the reader study](http://127.0.0.1:8765/controls/#reader) or choose a
collection on the veranda and press 「开始！」. The [Hybrid board](../prototype/project/Hybrid.dc.html)
preserves the earlier paper `#f2f1ec`, ink `#202322`, red `#d94932`, Noto Sans JP
and DM Mono treatment. The new study keeps
its reading order and uses the character page’s ink, primary action, seal,
line icons and typefaces. See the [reader specification](FRONTEND_DESIGN_V2.md#3-reader-page)
for behaviour.

**Text mode.** Keep the navigation grey-violet. Use a warm-to-cool wash
behind the title, cast, search, Aa and mode switch. A fine divider separates
these controls from the episode distribution or collection progress.
Stack the selected characters’ colours from the baseline up, in proportion
to their line counts. A fine marker behind the bar and a diamond below it
identify the current episode.
Keep the background close to white. A faint silhouette of the garden sits
at the outer edges of the page, away from the words.

- In 「选择人物」, use one compact list with the checkbox and name on the
  left and a star on the right. Fill each checked box with the character's
  colour. Show 「主视角」 beside the filled star only. Use a single divider
  below the title. On phones, open the same list in a bottom sheet.
- Arrange dialogue around a fine centre rule. Match each small diamond,
  avatar rim and outer edge of the speech bubble to the speaker. Leave
  enough room above Japanese text for ruby. Set translations slightly
  smaller unless they are the only language shown.
- Centre script annotations on neutral grey. Private notes use warm brown
  ink below a dashed divider. Use a dashed outline for collapsed context.
- Reveal handles and sources on demand. When editing, extend the speaker’s
  colour around the text. Place the square type switch and small coloured
  speaker circles below. Show one initial per circle and outline the selected
  one. The source menu opens beside its trigger and marks the current source
  with a check. Place 「移除」 last. Keep the selection bar at the bottom.
- On phones, keep the left and right alignment in a single column. Place
  the mode switch beside the title. Wrap the line toolbar beneath its line
  and open the model picker in a bottom sheet.

**Stage mode.** Use the garden at dusk, with a pale sun and layers of
blue-violet hills. Keep the header compact. Reserve the middle for the
last five steps and the current annotation. On small screens, move that
timeline above the portraits. Keep each portrait in place as turns change.
Light the speaker, dim the listener and dim both during an annotation.

Anchor the speaker’s name to the corresponding end of the dialogue box.
Keep the words left-aligned on warm paper. During an annotation, clear
the box and darken it to match the stage, keeping the advance control.
The annotation stays centred until the next click. It then fades together
with its neutral background as it moves into history.


**Portrait controls.** Place two open arcs above the speaker. Leave the
portrait visible and preview changes directly on it. Start with the inner
arc of model thumbnails, 「沿用」 and model management. Exploring a model
reveals the outer arc of available expressions and motions. Use solid
outlines for expressions and dashed outlines for motions. In a short
window, turn the arcs towards the middle to keep the face clear.
