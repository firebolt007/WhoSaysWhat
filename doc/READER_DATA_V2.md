# Reader data v2: characters, models, lines and collections

**Status: draft.** Nothing here is implemented yet. It records the decisions so far,
before the frontend redesign. The frontend discussion may add fields; update this
document when it does.

v2 makes **characters** the centre of the site. The site ships built-in characters
(高杉 and 桂 first, more Gintama characters later), and users can create their own.
The character page is the home page: users choose who is on stage, and create and manage characters there.

Current code (v1, never published, so v2 needs no migration): `app/src/types.ts`, `app/src/store.ts`,
`app/src/avatar/appearance.ts`, `app/src/avatar/library.ts`,
`app/src/avatar/repository.ts`.

## Decisions

| Topic | Decision |
| --- | --- |
| Character identity | A random ID fixed at creation. Never a hash of the content, never the name. |
| Character origin | `builtin` or `user` only. An imported character is a user character. |
| Built-in changes | The site publishes the default. The browser stores only the user's changes (colour, default model, voice) and applies them on top. There is no reset: the user changes a field back by hand. The name is read-only. |
| Removing a built-in | Hide it. It cannot be deleted, because the site publishes it again on every load. |
| Deleting a user character | Hard delete, after a confirmation that lists what is affected. No deletion markers: all data lives in one browser, so there is no other copy to keep in step. |
| Required fields | Only `name`. Everything else has a default or can be added later. |
| Annotations | User lines can be annotations too. Annotations never have speakers or appearances. |
| Chibi | Every character has a chibi drawn by the site's code: Elizabeth in a costume for built-ins, a figure in a long robe for user characters. It is the default look until another model is chosen, and it cannot be deleted. |
| Cast | Stored as the characters chosen (`main` and an ordered `others`), not as the ones left out. New characters start backstage. |
| User characters and the original | A user character can be in the cast while the original collection is open, but never speaks in it: original lines and their speakers are read-only. Its lines live only in personal collections and its off-stage list. |

## IDs

| Thing | Format | Created by |
| --- | --- | --- |
| Built-in character | `gintama:takasugi`, `gintama:katsura` | Written by hand in the site catalog; never changed |
| User character | `ch_<uuid>` | `newId("ch")` |
| Discovered group | `group_<uuid>` | `newId("group")` on first discovery |
| Site model | `site:katsura:portrait` | Site catalog (as now) |
| Chibi | `chibi`, reserved; always read with a character ID | Fixed |
| Local model | `<uuid>` | `crypto.randomUUID()` in `library.ts` (as now) |
| Original line | the line `uuid` from the dataset | Pipeline registry `curation/entry_ids/` (as now) |
| Custom line | `U_<uuid>` | `newId("U")` (as now) |
| Collection | `c_<uuid>` | `newId("c")` (as now) |

`newId` is in `app/src/store.ts`. Built-in IDs use `:` and user IDs use `_`, so the two
can never collide.

A hash is used for content, not identity. `Model.fileHash` (SHA-256) detects a model
file that has already been imported.

## Types

```ts
type CharacterId = string & { readonly __brand: "CharacterId" }  // "gintama:takasugi" | "ch_<uuid>"
type GroupId = string & { readonly __brand: "GroupId" }          // "group_<uuid>"; never a speaker, a cast member or a character
type ModelId = string       // "site:katsura:portrait" | "<uuid>" | "chibi"
type LineId = string        // original uuid | "U_<uuid>"
```

`CharacterId` and `GroupId` are branded, so the compiler rejects a group where
a character is expected, and the reverse. Plain `string` aliases would not:
TypeScript treats them as the same type. Only the functions that parse stored
data, the catalog and `newId` produce these IDs.

### Character

```ts
interface Character {
  id: CharacterId
  origin: "builtin" | "user"
  name: string                    // required; the displayed name
  aliases: string[]               // matching only, never displayed: "桂小太郎", "ヅラ", "高杉(たかすぎ)"
  color: string                   // "#7c5cff"; assigned from a palette, avoiding colours in use
  defaultModelId: ModelId         // one of this character's own models, or "chibi" (the default)
  noBaseModelIds?: ModelId[]      // images whose backstage base is off, omitted when empty
  chibi?: {                       // how the chibi is drawn; missing: a rounded figure with a scarf
    base: "elizabeth" | "stick"
    outfit?: string               // Elizabeth's costume, such as "katsura"; unknown or missing: plain Elizabeth
  }
  voice?: { blip?: string; pitch?: number }
  description?: string            // one line, shown on the selection card
  tags?: string[]                 // "银魂", "OC", "AU"
  credit?: { artist?: string; source?: string; license?: string }
  createdAt: string               // ISO 8601
  updatedAt: string
}
```

A character starts with the chibi as the default model. Temporary backstage
outfits leave this default unchanged. There is no separate icon field.

### Chibi

The chibi is a model with no file: the site's code draws it with Pixi `Graphics`
(`app/src/chibi/`), from a table of adjustable sizes and offsets. It implements the
same `AvatarInstance` interface as image, PNGTuber and Live2D models, so the stage, the
reader and the floating window treat it like any other model. Its expressions and
motions are fixed by the code and listed through `choices()`, like a real model's.

- Its `ModelId` is `"chibi"` for every character and group. It never appears without its owner's ID (`defaultModelId` and the keys of `avatars.lines`), so the shared ID is never ambiguous.
- In memory each chibi has its own ID, `chibi:<look>:<owner>`, where the look covers the design and the owner's colour. The avatar library builds it when it reads `"chibi"` with an owner, and saving turns it back into `"chibi"`. One ID therefore always means one picture, and a colour change redraws every canvas and thumbnail.
- Page elements (thumbnails, the card's tile) show a picture exported from a small hidden Pixi renderer, cached per look and never saved.
- It is not stored as a `Model` record, has no row in IndexedDB, and cannot be deleted.
- The user-made chibi's robe gradient uses `Character.color`. Elizabeth does not
  use it: her costume (`outfit`) is a wig in the character's own hair
  colour (ART_DIRECTION_V2 "Chibi poses").
- Built-ins get `chibi` from the site catalog. User characters are created with `{ base: "stick" }`. Keep the existing `"stick"` identifier for the rounded design. V2 supports tuning the artwork in code only.
- The [group chibi](ART_DIRECTION_V2.md#chibi-poses) is built from the
  members' generated SVGs in the `lying` pose. Reuse their existing identities
  and outfits. A pose is a rendering choice, so composing the stack leaves
  individual model selections unchanged and requires no uploaded file.
- A group's `"chibi"` is that group chibi. It is computed from the members'
  `chibi` and `color` every time, so the group stores no `chibi` field.
- The `chibi` fields may change once the art is final. The current
  `base` / `outfit` pair assumes hand-drawn designs. A chibi built from
  geometric parts may need named parts or parameters instead.

### Backstage visibility and groups

`settings.showGintama` is the site-wide
[Gintama content switch](CHARACTER_PAGE_V2.md#gintama-content-switch-属性开启--属性关闭)
(missing: on). Turning it off leaves `hiddenBuiltins`, `settings.main`,
`settings.others` and `settings.collectionId` unchanged; apply it when
showing characters and collections. Screens read the cast through
`shownCast` (built-ins left out, the first one left standing in for a
hidden main) and the selection through `shownCollectionId` (none for the
original); changes go to the saved settings. Data saved with the earlier,
backstage-only `showGintamaGuests` keeps its value. Who is on the veranda
follows the cast alone (everyone off it appears); there is no random guest
draw. Which model a figure shows is never saved: its chibi, until its switch
button changes it for the visit. The card's backstage check marks and their
`backstageModelIds` were removed on 2026-12-26; data saved before drops the
field when it loads, and a built-in override left with nothing goes.

Keep discovered groups in the browser. Identify a group by its set of
distinct, stable member IDs, independent of names, position or drag order.
A group has two or three members, and there is at most one group per set.
Give it a stable ID for its own models and off-stage lines. The group ID
is a `GroupId`, never a `CharacterId`, so code that expects a character cannot
receive a group. It can own model records and a pool collection, the only
places that accept either type.
A group's pool line names one member as its `speakerIds`: the member who
says it during the group's meetings. The group ID is never a speaker.
「台下」 never adds to a group's pool. A member with no line in the group's
pool says one of its own, read in place and never copied. Derive the
group colour from the members' current colours without a manual override.
Only the heart shown during two characters' meeting creates a group
(2026-12-26), two members for now; it gets its own off-stage list at once.
Its name is not stored: the members' names joined with "x". The roster
lists every group under 「小组」. Once a combined figure exists, changing a
member's model (its switch button, or a model clicked on its card) ends its
meeting; until then a switch leaves the meeting running. Keep the saved
group ID, models and lines. Only explicit confirmed deletion removes the group.
Keep meeting state in memory only. See
[character groups](CHARACTER_PAGE_V2.md#character-groups-easter-egg).

### Built-in override

```ts
interface CharacterOverride {
  id: CharacterId                 // a built-in ID
  color?: string
  defaultModelId?: ModelId
  noBaseModelIds?: ModelId[]      // same as for a user character
  voice?: { blip?: string; pitch?: number }
}
```

Shown character = site catalog entry, with the override's fields replacing the
catalog's. Everything else, including the name, stays as the site publishes it.
There is no *Duplicate* and no *Reset to default*. A user who wants a different
version of a built-in creates their own character.

### Model

```ts
interface Model {
  id: ModelId
  ownerId: CharacterId | GroupId  // belongs to exactly one character or group
  name: string
  kind: "image" | "pngtuber" | "live2d"
  states: { id: string; label: string; emoji: string }[]   // expressions
  motions: { id: string; label: string; emoji: string }[]
  source: "site" | "local"
  framing?: "full" | "half"      // backstage placement of this model
  bottomEdge?: { centerX: number; width: number; bottomY: number } | null
  fileHash?: string               // new: SHA-256 of the imported file
  thumbnail?: Blob
}
```

Site models stay in `app/public/avatars/catalog.json`, without the `default` flag
(`Character.defaultModelId` replaces it). Local model files stay in IndexedDB.

Images use full-body placement. Store the centre, width and bottom of the
visible lower edge as fractions of the first frame, measured from its top
left. A transparent frame has a null edge. Site images are measured on demand.

For Live2D and PNGTuber use [the framing classifier](../app/src/avatar/framing.ts) on a frame
of the default pose. A continuous opaque run at least 35% of the drawn
width in the bottom 3% of the frame indicates a half body. Alpha values
above 32 count as opaque. Padding below the drawing can affect the result.
Store the result per local model. Resolve missing framing on demand for
site and older models. The code-drawn chibi always uses full-body placement.
See [backstage placement](CHARACTER_PAGE_V2.md#half-body-models).

### Lines

```ts
// Read-only, from data/views/web/episodes/NNNN/lines.jsonl
interface OriginalLine {
  uuid: LineId
  kind: "dialogue" | "annotation"
  episode: number
  start_ms: number
  end_ms: number
  ja: string
  zh: string
  speakerIds: CharacterId[]       // the dataset stores names; resolved through aliases at load time
}

// Editable dialogue and annotations, including copies of original dialogue
interface CustomLine {
  id: LineId                      // "U_<uuid>"
  kind: "dialogue" | "annotation" // new; default "dialogue"
  speakerIds: CharacterId[]       // always [] for an annotation
  ja: string
  zh: string
  source: "custom" | "anime" | "manga" | "fan" | "other"   // "custom" = 「原创」, written by the user; v1 called it "original"
  origin?: { uuid: LineId; episode: number; start_ms: number; end_ms: number }
  copiedFrom?: LineId             // new; the line this copy was made from, original or custom
}
```

`speakerIds` is an array because a line can have no speaker (unassigned), one speaker,
or several (the subtitles contain `２人` "both", and lines by 桂 and 高杉 together).

**Annotations.** A line with `kind: "annotation"` is a non-spoken entry: a sound effect,
narration or a stage direction, for example `（足音）` (footsteps). Original and user
lines can both be annotations.

- An annotation always has `speakerIds: []` and never appears in `collection.avatars`, so deleting a character never touches it.
- Users can write and edit their own annotations. Original annotations are read-only.
- Reader selections skip annotations. Only dialogue can be added to another collection through 「＋台词集」.
- An annotation (注记) is not a note (备注). An annotation is part of the script, which everyone who opens the collection sees. A note is the user's private comment on a line, stored in `collection.notes`.

### Collection

```ts
interface Collection {
  id: string                              // "orig" for the original; newId("c") for every other collection
  type: "orig" | "pool" | "user"
  name: string
  owner?: CharacterId | GroupId           // pool collections only; how a pool is found
  lines?: LineId[]                        // reading order
  notes: Record<LineId, string>           // the user's private notes (备注)
  display: { ja: boolean; zh: boolean; note: boolean }
  avatars: {
    lines: Record<LineId, Record<CharacterId, {
      modelId?: ModelId
      stateByModel: Record<ModelId, string | null>
      motionByModel?: Record<ModelId, string | null>
    }>>
  }
}
```

`avatars.lines` has two levels because one line can have several speakers, and each
needs its own look. This is the shape of the current `CollectionAvatars` in
`appearance.ts`, without `defaults`.

For an image, `stateByModel` holds one of its owner's psychological states
(`app/src/image/states.ts`), saved per model like any expression: it does not
follow the character to another picture. An image offers no motions, so it writes
no `motionByModel`; entries saved for images by older versions are ignored.

A pool is found by `type: "pool"` and its `owner`, never by building its ID.
Creating a character or discovering a group creates its pool. On load, create
a missing pool and merge any duplicate pools for one owner into the first.

### Everything saved in localStorage

```ts
interface ReaderData {                  // key "whosayswhat.reader.v2"
  version: 2
  userCharacters: Character[]           // user characters only
  groups: {                             // discovered backstage
    id: GroupId
    memberIds: CharacterId[]
    defaultModelId: ModelId             // "chibi" (the group chibi) or one of the group's own models
  }[]
  userLines: CustomLine[]
  builtinOverrides: CharacterOverride[]
  hiddenBuiltins: CharacterId[]         // built-ins removed from the character page
  collections: Collection[]
  settings: {
    showGintama: boolean                // 属性开启 / 属性关闭, site-wide; default true
    backstageLanguages?: { ja: boolean; zh: boolean } // Aa on the character page, both on by default
    main: CharacterId | null            // 主视角, always chosen by hand; null when the cast is empty
    others: CharacterId[]               // 对话角色 chosen by hand, in the order the cast strip shows them
    collectionId: string                // the collection selected on the character page; default "orig"
    castDismissed: CharacterId[]        // members the user removed; cleared when the collection changes
  }
  locations: Record<LineId, number>     // original line → episode; a fetch hint
}
```

`ReaderData` holds personal data, including individual editable copies.
Built-in characters and the original corpus are fetched from the site on every load. They are too large to copy (about 80 MB
of episode files, against about 5 MB of localStorage), and a copy would miss later
site updates. At run time the two sources are merged:

```text
all characters = site catalog (with builtinOverrides applied) + userCharacters
find a line    = original lines (Map by uuid), then userLines
```

**The cast (今天上场)** is `main`, then `others`, then the members added by the
selected collection. Only the characters chosen by hand are stored. The added
members are worked out again whenever the cast or the collection changes:

```text
added = speakers of settings.collectionId, in order of first appearance,
        that are not main, not in others, not in castDismissed and not hidden built-ins
        (none for the original collection, and none while main is null)
```

The cast strip on the character page and the people panel in the reader edit
the same fields.

- `main` speaks from the left, in text mode and on stage. Everyone else speaks from the right.
- A character outside the cast is backstage. In the reader its lines are filtered as `hidden` characters' lines are today.
- A new character, user or built-in, starts backstage. A built-in that the site adds later does not join anyone's cast by itself.
- When `main` leaves the stage, the first of `others` takes its place. With no one chosen by hand `main` is `null`, and 「开始！」 is disabled.
- Starring or moving an added member makes it chosen by hand: it is written into `main` or `others`.
- Removing an added member puts it in `castDismissed`. Choosing it again takes it out and writes it into `others`.
- Removing a member chosen by hand also puts it in `castDismissed`, so the selected collection does not add it straight back.
- Selecting a different collection clears `castDismissed`. `main` and `others` stay unchanged.
- If `collectionId` names a collection that no longer exists, it becomes `"orig"`.

Characters and user lines live at the top level. Collections store ordered
line IDs. Characters can appear in many collections. Each personal collection
and each off-stage list owns its own copy of any self-written line.

**One owner per line.** Every `U_` ID is listed in exactly one collection's
`lines`. Adding a line to another collection always makes a copy (「＋台词集」,
「台下」), and import gives fresh IDs to the lines of every imported collection.
Nothing else stores a `U_` ID except that collection's own `notes` and
`avatars.lines`, and `copiedFrom` on later copies, which may point at a line that
no longer exists.

So removing a line from its collection deletes it: drop the ID from `lines`,
the `CustomLine` from `userLines`, and the line's entries in that collection's
`notes` and `avatars.lines`. This covers 「移除」, 「从台下移除」, × in the
character card, an empty line removed automatically, and deleting a collection
or a pool. 「撤销」 keeps the removed records in memory until the toast closes
and puts them back.

### Copying dialogue into personal collections

For each dialogue line added via 「＋台词集」, create an independent `CustomLine`
with a fresh `newId("U")` and `copiedFrom` set to the source line's ID. Store
it in `userLines` and append its new ID to the destination in reading order.
Both new and existing personal collections follow the same rule.

- **From the original.** Copy Japanese text, Chinese translation and speaker
  IDs, including fields hidden by Aa. Set `kind` to `"dialogue"` and `source`
  to `"anime"` (「动画原作」). `"custom"` means 「原创」.
  Preserve the dataset UUID, episode and timing in `origin` for attribution
  and sorting. The copy uses its own text and speaker array. Future dataset
  updates leave it unchanged.
- **From a personal collection.** Deep-copy the current editable content,
  including the speaker array, source and any origin metadata.
- **Line settings.** For the copied line, copy any saved note and deep-copy
  its explicit `avatars.lines` entries under the new ID, including expression
  and motion maps. Character IDs and model IDs still point to the same
  characters and assets. Resolve inherited looks in the destination's order.
- **Undo.** Revert the addition and its new records together. Preserve the
  source lines and their settings.

### Off-stage lists (台下台词)

Each character's pool collection owns its lines, the same way a personal
collection does. It holds only `U_` IDs, and every line in it can be edited in
the character card.

- **「台下」** in the reader copies each selected dialogue line into the pool of
  every speaker. Use the copy rule above for the text, speakers, `source`,
  `origin` and `copiedFrom`. Leave notes and model settings behind: the card
  shows neither. A line with no speaker has no pool to go to.
- **Already in the list** means the speaker's pool holds a line whose
  `copiedFrom` is the selected line's ID. 「从台下移除」 appears when every
  selected line is already in the list of every speaker. It deletes those copies.
- **Lines written in the card** get `kind: "dialogue"`, `speakerIds: [the character]`
  and `source: "custom"` (「原创」). × in the card deletes the line.
- Editing a copy leaves its source unchanged, and editing the source leaves the
  copy unchanged.

## Relationships

```text
Character or group ──1:N──► Model  (model.ownerId)
   └─ defaultModelId ─────────────► one of its own models, or "chibi"

Line ──N:M──► Character             (speakerIds[]; empty for annotations and unassigned dialogue)

Collection ──ordered IDs──► Line
   └─ avatars.lines      line → character → model, state and motion
```

A line never stores a model. The look depends on the collection, so the same line can
use different models in different collections.

### Choosing the model for a line (`resolveAppearances` in `appearance.ts`)

The first match wins:

1. this line: `avatars.lines[line][character].modelId`
2. the last valid model explicitly chosen for this same character earlier in the collection
3. the character: `defaultModelId` (built-in override first, then the catalog). This replaces the catalog's `default: true` flag.
4. the chibi

Collections have no default model of their own. Model changes in the reader
belong to individual lines. Resolve inheritance in reading order for each
speaker, even when playback starts in the middle.

If a default model is deleted, `defaultModelId` falls back to `"chibi"`.
Remove deleted pictures from `noBaseModelIds`. A new picture starts with its base enabled.

## Storage

| Where | What |
| --- | --- |
| Site `app/public/characters.json` | The site catalog: built-in characters with `id`, `name`, `aliases`, `color`, `defaultModelId`, `chibi`. Written by hand. |
| Pipeline `data/views/web/characters.json` | Line statistics per speaker name (unchanged). Joined to the site catalog by `name` and `aliases` on load. A name in neither is not a character. |
| Site `app/public/avatars/catalog.json` | Built-in models; loses `default` |
| Site `data/views/web/episodes/` | Original lines (unchanged) |
| localStorage `whosayswhat.reader.v2` | `ReaderData` |
| IndexedDB `whosayswhat.avatar` | `models` (records) and `packages` (files), unchanged |

localStorage holds text only, about 5 MB per site. IndexedDB holds records and files,
with far more room. Both are per browser, and both are lost when the user clears the
site's data. Safari may also clear them after a long period without a visit. Keep
encouraging **导出全部**, and call `navigator.storage.persist()`.

Long scripts may eventually exceed localStorage. Moving `ReaderData` into IndexedDB is a
possible later step.

### Sharing and backup

| Action | Script dialogue and annotations (注记) | Private notes (备注) |
| --- | --- | --- |
| 「分享」 link or 「导出这个台词集」 file | Included | Excluded by default |
| 「导出全部」 full backup | Included | All notes preserved |

Build the shared payload from a copy. Set `notes` to an empty object on
every collection in that payload, including any original collection included
for reference. This excludes copied notes and inherited notes regardless of
`display.note`. Leave local data untouched. Full backups keep all `notes` maps.

Export files and share links carry the editable text and origin
metadata of copied dialogue even when the source was a dataset line. Include the definition of every user
character that the exported collections use. They do not include model files. The
receiver sees the character's name, colour and chibi until they import a model.

**The `appearances` table.** The IndexedDB table `appearances` is written only by the
standalone `avatar-preview.html` (`avatar/controller.ts`). v2 does not copy it into
collections: drop `migrateAppearances` and `avatarMigration`. Move the preview page to a
clearly separate test store, then delete the table.

## Creating and deleting

**Creating a user character.**
- Give it `id = newId("ch")`, `origin = "user"`, a palette `color` and timestamps.
- Create its pool collection (台下台词).
- Set `chibi = { base: "stick" }` and `defaultModelId = "chibi"`.
- A model the user adds becomes `defaultModelId`; they can switch back to the chibi.

**Deleting a user character (hard delete).** The confirmation dialog shows the counts.
Before deleting, the user chooses to delete the lines, move them to another character,
or leave them unassigned. Then:

- delete its models: IndexedDB records and files;
- delete its pool collection;
- remove its entries from every collection's `avatars.lines`;
- remove its ID from `speakerIds` in user lines, or delete those lines, as chosen;
- remove it from `settings.others` and `settings.castDismissed`; if it was `settings.main`, the first of `others` takes its place, or `null`;
- delete every group it belongs to, as in *Deleting a group* below; the confirmation lists those groups;
- remove it from `userCharacters`.

**Deleting a group.** A group ID never appears in `speakerIds` or in
`avatars.lines`, so nothing outside the group refers to it. The confirmation
counts the group's models and pool lines and offers no choice about affected
lines. Then delete its models (IndexedDB records and files), its pool
collection and the pool's lines, remove its record from `groups`, and clear
any active group display and editor entry. Preserve each member's character
record, models, lines and other groups. Cancel leaves the group intact.

**Hiding a built-in.** Add its ID to `hiddenBuiltins`, and take it off the cast as above. Showing it again removes the ID; it returns backstage, not to the cast. Its groups are kept but stay inactive: they never meet in the scene until the built-in is shown again. Nothing else changes.

## Import

Only files in the v2 format import. v1 was never published, so there is no
v1 format to read and nothing to migrate.

When importing a collection, give every self-written line in it a fresh
`newId("U")`, and rewrite the collection's `lines`, `notes` and `avatars.lines`
keys to match. Each collection then still owns its lines. Preserve the
existing collections' IDs and edits.

Importing characters is not designed yet. Until it is, add an imported user
character only when its ID is missing here, backstage and outside the cast.
Never change a character that already exists.

**Pipeline.** The dataset keeps storing speaker names (`speakers: ["桂"]`). The site
catalog's `aliases` map them to IDs. The pipeline does not need to know about
character IDs.

## Later (not in v2)

- **Importing shared characters.** What to do when an imported character has the same ID as one already here, or the same name with a different ID. Possible fields: `revision` to tell which copy is newer, and `forkedFrom` for a copy kept beside the original.
- **Undo for character deletion.** Planned for the next iteration; v2 relies on the confirmation dialog.
- **Names per language (`names: { ja, zh, en }`) and furigana `reading`.** The nameplate always shows `name`. Spellings such as 桂小太郎 go in `aliases`, so the subtitles still match. Add these as optional fields if nameplates need to follow the displayed language.
- **Emotion labels per character (`笑`, `怒`) that each model maps to its own expressions.** Only needed once script import exists.
- **Chinese text for original annotations.** The dataset has no translations for them.

## Open questions

- Frontend: the create flow and the character page may need more fields. Add them here.
