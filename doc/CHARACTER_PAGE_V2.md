# Character page design v2

**Status — Design draft, pending implementation.** The character page (「角色后台」)
is the home page. Users choose a cast, choose or create a collection, then press
「开始！」 to open that collection in the reader's text mode.

This document records the decisions from the character page review. Use the
[interactive prototype](../prototype/project/Characters.dc.html) for layout and
interactions that remain unchanged. The Chinese labels below match the interface.
The final art direction is still open.

## 1. Home page and reader

```text
銀魂台詞    角色后台
─────────────────────────────────────────────────────────
今天上场    ★ 桂 主视角 ×    高杉 ☆ ×     [ 原作台词 ▾ ]  开始！

                Backstage scene                 ◀ Roster

                                      ＋ 新角色
```

- **Home** owns the collection picker and 「＋ 新建台词集」 (New collection).
  The picker replaces the prototype's collection count. It shows the selected
  title and sits immediately to the left of 「开始！」 (Start).
- **Start** is the only reader entry in the home page header. Remove 「阅读页 →」.
  Start always opens text mode, even after the last visit ended in stage mode.
  Users can switch to stage mode in the reader.
- **Reader** keeps the back link to 「角色后台」 and inline renaming for personal
  collections. Remove the collection dropdown and adjacent new-collection button
  from its title row. To switch collections, return home.

| Visit | Main character | Other cast members | Collection |
| --- | --- | --- | --- |
| First visit | 桂 | 高杉 | 「原作台词」 (Original) |
| Return from the reader or reopen the site | Restore the last main character | Restore the last cast | Restore the last selection |

Selections persist in this browser. The reader's people panel and the home page
share the same cast. Returning home preserves the distinction between manual
and automatic cast members described below.

## 2. Cast and collection picker

### Choosing characters

「今天上场」 (Today's cast) shows the main character first, marked with a star
and 「主视角」. The main character speaks on the left in the reader. The other
characters appear in order and speak on the right.

- The first character added to an empty cast becomes the main character.
- Use the star on another cast member to make them the main character.
  The previous main character stays in the cast.
- Use × to remove a cast member. If the main character leaves, the first
  remaining member takes their place. Disable Start when the cast is empty.

### Choosing a collection

The picker groups 「原作台词」 and 「我的台词集」 (My collections), followed by
「＋ 新建台词集」. Mark the current selection. Keep the new-collection action
available even when no existing collection matches the chosen characters.
「台下台词」 (off-stage lines) stay out of this picker.

1. **Filter by the manual cast.** Include every collection featuring **at least
   one** manually chosen character. A collection can include other characters.
2. **Select a personal collection.** Keep the manual cast and main character.
   Add any missing speakers from the collection automatically, once each.
3. **Switch collections.** Discard the previous automatic additions and compute
   them again for the new selection. The manual cast remains in place.
4. **Select the original.** Keep only the manual cast. The original currently
   features 桂 and 高杉. This exception still applies as more characters join
   the original.

For example, with 桂 as main and 高杉 also chosen manually, both 「高杉语录」
and 「阿星的江户日记」 qualify. A collection featuring only 冲田 does not.

| Selection | Manual cast | Automatic additions | Cast shown |
| --- | --- | --- | --- |
| 「阿星的江户日记」 featuring 阿星 and 桂 | ★ 桂, 高杉 | 阿星 | ★ 桂, 高杉, 阿星 |
| Switch to 「高杉语录」 | ★ 桂, 高杉 | None | ★ 桂, 高杉 |
| Select 「原作台词」 with only 桂 chosen manually | ★ 桂 | None | ★ 桂 |

## 3. Backstage scene

All cast members appear in the scene. Fill remaining places at random from
the other visible characters when entering the page. Keep those guests stable
during the visit. The scene capacity will be set after the artwork is chosen.
The right-hand roster provides access to every available character, including
those outside the current scene.

Keep the prototype's character-coloured glow under cast members and the star
beside the main character's name. Other characters continue their normal activities.

| Target | Action |
| --- | --- |
| Character body | Trigger a random interaction such as a model change, an off-stage line, or a supported expression or motion. Cast membership stays unchanged. |
| Nameplate | Open that character's card. |
| Separate button beside the nameplate | Add the character to the cast or remove them. |
| Character in the right-hand roster | Open their card, even when they are outside the scene. |

Update the prototype's body-click hints and accessible labels to match these targets.

### Random model changes

Characters walk, idle, sleep, speak and hop as in the prototype. They can also
occasionally change appearance **during the visit**. Each character can use
their own chibi and all their available models. If only the chibi is available,
keep it. Avoid frequent model loads.

Pause random changes for the character whose card is open. Resume them when
the card closes. Both spontaneous and body-click changes are temporary. They
leave the saved stage default and collection or line settings untouched.

## 4. Character card

Keep the prototype's right-hand panel. Bring the selected character into view
beside it and let nearby characters move clear. Keep the name, origin, local
storage notice and colour palette at the top.

### Models

Click a model tile once to show it on the character immediately **and** save it
as that character's stage default. Highlight the default tile with a border.
There is no separate model star. The cast star still controls the main character.

Keep the chibi available permanently. The add control supports images or frame
sequences, PNGTuber and Live2D. If the saved default is deleted, fall back to
the chibi. Existing collection and line overrides retain their usual precedence.

### Off-stage lines and appearances

- **「台下台词」** keeps the prototype's full scrollable list. Edit Japanese and
  Chinese inline, press Enter to insert the next line, use ＋ to add a line,
  and use × to remove one. Play makes the character say that line in the scene.
  With an empty list the character says 「……」.
- **「出现在」** (Appears in) lists collection names as **read-only labels**.
  Clicking a label does nothing. Only the top picker selects a collection.

### Character management

Follow the [v2 data draft](READER_DATA_V2.md#creating-and-deleting) for model
ownership, reset, hiding and deletion. Built-ins can be reset or hidden.
Before deleting a user character, show the affected collections and line counts.
Let the user delete the affected lines, reassign them or leave them unassigned.

## 5. Creating a character

Keep the existing 「＋ 新角色」 flow. The dialog requires a non-blank name and
offers a scarf colour with a preselected swatch. On creation, the character
drops into the scene as a stick figure and their card opens. They start outside
the cast with an empty off-stage collection. Models can be added later.

## 6. Handoff to the other v2 drafts

- [Frontend design](FRONTEND_DESIGN_V2.md) still describes an undecided landing
  page and a reader title dropdown. Section 1 above records the revised two-page
  navigation and ownership of collection selection.
- [Reader data](READER_DATA_V2.md) currently stores the cast as `main` and
  `others`. Restoring the selection also requires the selected collection ID
  and enough information to distinguish manual choices from automatic additions.
  The backstage appearance may differ from `defaultModelId` during a visit.

**Still open for implementation review**

- What happens to the selected collection if a manual cast change removes its last match?
- How should a manually removed or promoted automatic cast member behave on the next switch?
- How should an empty new collection remain selectable before its first speaker is added?
