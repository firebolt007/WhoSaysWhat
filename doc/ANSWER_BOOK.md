# The Book of Answers · 答案之书

**Approved prototype. Production implementation is pending.** Open the book
on the backstage floor, choose one or more characters and think of a question.
One character answers with one of their lines. The question stays in the
reader's head. The app never asks for it, records it or uses it to pick a line.

![The small indigo book leans against the translucent screen on the left of the veranda.](ui-v2/answer-book/room.jpg)

## The book on the floor

Keep the entrance in the illustration. The closed book is a button labelled
「答案之书」. It leans against the long panel of the folding screen. On hover
or keyboard focus, it lifts slightly and straightens. The screen itself
has no action. The curtain and 「开始！」 stay unchanged.

- The taller screen sits farther back. Its opaque timber frame surrounds
  translucent paper with two bands of shoreline. Figures passing behind it
  show through the paper. Apply the [shared furniture rules](#furniture-and-walking)
  to the screen and table.
- Leave a small area around the book clear of automatic resting positions.
  A figure can walk through the area. Keep the button reachable by touch,
  pointer and keyboard, including when the veranda has no figures.
- The solid tabletop on the right hides the lower edge of half-framed
  Live2D and PNGTuber models. Divide its available width among them. Static
  pictures stay on the floor with or without a marshmallow base. See
  [placement and sizing](UI_IMPLEMENTATION_V2.md#half-body-models).

The [screen](ui-v2/answer-book/screen.svg), [cover](ui-v2/answer-book/cover.svg)
and [page illustration](ui-v2/answer-book/landscape.svg) are the approved
editable drawings. The cover's vertical title is live text. The local
preview can be run with `node prototype/answer-book/serve.mjs` at
[127.0.0.1:4196](http://127.0.0.1:4196/) when the Git-ignored prototype
directory is available. The reference images here stand on their own.

### Furniture and walking

**Open issue in the prototype.** A character can cross the screen and
its feet can appear below the wooden rail. The [room code](../app/src/figures/room.ts)
currently uses the bottom of the entire SVG as one depth for the piece.
The screen's lower frame slopes from the hinge at (114, 238) to the far
end at (469, 189) in a 480 × 252 drawing. The shadow extends below it.
At the far end of an 840 px high wide scene the two depths differ by
about 57 px. The [movement code](../app/src/figures/machine.ts) checks
the destination and then walks straight towards it.

**Proposed first implementation step.** Give each piece a ground contact
shape in room coordinates. Use the same geometry for placing, walking
and drawing figures. Keep the existing area where figures should avoid
resting separate from the smaller area occupied on the floor.

- Use the two lower frame segments for the screen and the base on the
  floor for the table. Exclude painted shadows. Allow clearance for the
  feet or marshmallow base, even at the hinge and panel ends.
- A figure may pass behind a piece or in front of it. Change sides only
  around an open end. Check each segment of a walk, including movement
  towards an open card. If there is no space behind a piece, use the
  front route or choose another reachable point.
- Keep a carried figure above the scene. When dropped, settle it on the
  nearest clear ground. Recheck positions and destinations after a resize
  or a model switch. Preserve the separate tabletop slots for half bodies.
- Check the hinge, both ends and the middle of the screen on desktop and
  phone. A figure behind it remains visible through the paper without feet,
  base or contact shadow extending below the rail. A figure in front draws
  over the frame. The open space between the table legs stays visible.

## One opening, one answer

![Two selected name slips with red threads, check marks and the 翻书 action.](ui-v2/answer-book/selection.jpg)

| Moment | Left page | Right page |
| --- | --- | --- |
| Open | 「答案之书」 above 「此刻，」 and 「想听谁的回答？」 | 「选签 · 可多选」 above the name slips. 「翻书」 starts disabled. |
| Choose | Keep the question visible. | Toggle each slip independently. A selected slip lifts and gains a check mark and a red edge. With two or more selected, show 「随机一人作答」. Enable 「翻书」 whenever at least one is selected. |
| Think | Show the selected name for one slip or 「静候回音」 for several. | After 「翻书」, reveal 「请在心里」 then 「默念一个问题。」. Lock the selection and start the draw while the prompt is visible. |
| Turn | The last turning page reveals the speaker. | Turn a random two to five leaves from right to left around the spine. Reveal the text after the final leaf settles. |
| Read | Show the speaker's name above the landscape. | Show one answer with its source in smaller type below. The book fades away after reading time. |

There is no redraw control. Opening the book again starts with an empty
selection. Keep the close button available throughout. Escape and a click
on the backdrop also dismiss the book. Restore focus to the cover on
dismissal. A source click instead hands focus to the reader. A late draw or
animation must never reopen a closed book or replace a newer answer.

### Who can answer

Use the visible character list in roster order. Include characters who are
on stage, floating, or have no model on the veranda. Respect hidden
characters and 「属性关闭」. Offer a slip when the character has a possible
source. Checking eligibility should not fetch episodes.

- 高杉 and 桂 can answer from the original or their own 「台下台词」.
  User characters can answer from any personal collection containing their
  solo dialogue, or from their own 「台下台词」.
- Draw a **speaker first**, with equal probability among the selected
  characters regardless of line counts. Use the same
  [quote rules as speech bubbles](CHARACTER_PAGE_V2.md#off-stage-lines-and-appearances)
  for that speaker, including the one-line buffer, filters and recent history.
  If that speaker has no usable answer, try another selected speaker at
  random without replacement. Stop at the first successful draw.
- If there are no eligible characters, show 「此页留白」 and
  「还没有可回答的角色。」 in place of the picker. If every selected
  character fails to produce a line, show 「无言」 and 「这一页，暂时留白。」
  without a source or link.

### Text, attribution and navigation

Use the [backstage Aa setting](CHARACTER_PAGE_V2.md#backstage-languages).
With both languages enabled, place Japanese above the smaller Chinese
translation. Use the available text if the requested language is missing.
Long answers scroll inside the page. Keep the source reachable.

| Source drawn | Small text below the answer | Reader action |
| --- | --- | --- |
| Original | Episode and start time, e.g. 「第 1 集 · 19:37」 | Open the episode at the quoted reading group. |
| Personal collection | Current collection name | Open that collection at the quoted line. |
| Off-stage list | List name. For a built-in character's copy with stored original attribution, show the episode and time from `origin`. | Plain text only, including copies. |

For a linked source, make the label and ↗ one button. Use the same
temporary visit as a [speech-bubble link](FRONTEND_DESIGN_V2.md#1-site-structure).
Open text mode, centre and highlight the line, make the speaker the main
character and allow the collection to add its usual members. Returning
restores the previous backstage selection and episode. Edits still save.
`copiedFrom` helps detect repeats and never supplies a navigation target.

| Original answer on desktop | Personal collection on a phone |
| --- | --- |
| ![Bilingual answer with the episode, start time and reader link.](ui-v2/answer-book/original.jpg) | ![Chinese-only answer with the collection name and reader link.](ui-v2/answer-book/collection-phone.jpg) |

## Layout and timing

Use the site's ink, warm paper, indigo binding and red accents. Keep edges
straight, shadows short and flat, and the inset rules thin. Use the system
Kai or Song faces for the prompt. Lay out vertical names in each character's
colour on pale slips tied with red thread. Preserve the two-page spread on
phones. Scroll excess slips horizontally and keep 「翻书」 in place.

| Prototype measurement | Wide | Portrait |
| --- | --- | --- |
| Cover centre x and bottom gap | 13.62% and 9.5% | 20% and 11% |
| Cover height | `clamp(62px, 11.6dvh, min(12vw, 128px))` | `clamp(63px, 10dvh, 18vw)` |
| Open width | `min(86vw, 790px, 125dvh)` | `93vw` |
| Open height | `min(68dvh, 480px, 55vw)` | `min(58dvh, 94vw, 480px)` |

The cover uses a 114 × 154 view box and leans 7° to the left. On landscape
screens up to 490 px tall, use a spread of `min(82vw, 130dvh)` by `80dvh`
and move the close control beside the book.

- Allow at least 3.9 seconds for the question prompt. Wait for the quote
  to resolve before turning. Each leaf takes 820 ms, with a 215 ms stagger.
- Start reading time when the answer appears. Use the longer of 8.5 seconds
  and 3.5 seconds plus 185 ms per displayed character. Then fade the book
  and backdrop over 2.4 seconds.
- Pause while the source is hovered or focused and while the tab is hidden.
  Allow 3.5 seconds after pointer interaction or scrolling before resuming.
  With reduced motion, skip the page turns and use a brief 180 ms fade.

## Implementation steps

1. **Room, movement and artwork.** Define the ground geometry in
   `figures/room.ts`, check routes in `figures/machine.ts` and apply the same
   front and back decisions in `home/scene.ts`. Bring in the approved screen,
   assign half-body slots to the table and reserve space for the cover.
   Update `figures.spec.ts` and `home.spec.ts` for route clearance, both
   layouts, shared table slots and static images.
2. **Quote selection.** In `quotes.ts`, reuse the collection index, character
   index and pool lookup for eligibility. Draw through the existing
   `QuoteLibrary` instance. Test equal speaker weighting, fallback, missing
   sources and shared recent history in `quotes.spec.ts`. Check that a draw
   for an off-veranda character survives ordinary home redraws.
3. **Book and picker.** Mount the cover from `home/index.ts`. Give
   `home/answer-book.ts` the required actions through `HomeContext`, with
   `main.ts` providing access to the existing quote and reader actions.
   Implement the dialog, scrolling slips, keyboard selection and empty state.
4. **Reveal and reader handoff.** Add the prompt, overlapping leaves, timed
   dismissal and cancellation. Reuse `backstageLanguages`, `lineLanguages`,
   `joinBreaks`, `time` and `openQuote`. Resolve source labels separately
   from link eligibility. Keep book state local to one opening.
5. **Browser verification.** Cover single and multiple selections, a speaker
   already on stage, both language toggles, all three source types, closing
   during loading or turning, automatic dismissal and reduced motion.
   Verify the highlighted line and restored selection after browser Back and
   「← 角色后台」. Compare desktop, portrait and short landscape layouts with
   the reference images. Run the relevant Playwright tests and type checking.
