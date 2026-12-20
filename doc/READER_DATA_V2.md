# Reader data v2: characters, models, lines and collections

**Status: draft.** Nothing here is implemented yet. It records the decisions so far,
before the frontend redesign. The frontend discussion may add fields; update this
document when it does.

v2 makes **characters** the centre of the site. The site ships built-in characters
(高杉 and 桂 first, more Gintama characters later), and users can create their own.
The character page is the home page: users choose who is on stage, and create and manage characters there.

Current (v1) code: `app/src/types.ts`, `app/src/store.ts`,
`app/src/avatar/appearance.ts`, `app/src/avatar/library.ts`,
`app/src/avatar/repository.ts`.

## Decisions

| Topic | Decision |
| --- | --- |
| Character identity | A random ID fixed at creation. Never a hash of the content, never the name. |
| Character origin | `builtin` or `user` only. An imported character is a user character. |
| Built-in changes | The site publishes the default. The browser stores only the user's changes and applies them on top. *Reset to default* removes them. |
| Removing a built-in | Hide it. It cannot be deleted, because the site publishes it again on every load. |
| Deleting a user character | Hard delete, after a confirmation that lists what is affected. No deletion markers: all data lives in one browser, so there is no other copy to keep in step. |
| Required fields | Only `name`. Everything else has a default or can be added later. |
| `collection.emotions` | Removed. It is left over from the old four-emotion avatar and nothing reads it. |
| Annotations | User lines can be annotations too. Annotations never have speakers or appearances. |
| Chibi | Every character has a chibi drawn by the site's code: Elizabeth in a costume for built-ins, a stick figure for user characters. It is the default look until another model is chosen, and it cannot be deleted. |
| Cast | Stored as the characters chosen (`main` and an ordered `others`), not as the ones left out. New characters start backstage. |

## IDs

| Thing | Format | Created by |
| --- | --- | --- |
| Built-in character | `gintama:takasugi`, `gintama:katsura` | Written by hand in the site catalog; never changed |
| User character | `ch_<uuid>` | `newId("ch")` |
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
type CharacterId = string   // "gintama:takasugi" | "ch_<uuid>"
type ModelId = string       // "site:katsura:portrait" | "<uuid>" | "chibi"
type LineId = string        // original uuid | "U_<uuid>"
```

### Character

```ts
interface Character {
  id: CharacterId
  origin: "builtin" | "user"
  name: string                    // required; the displayed name
  aliases: string[]               // matching only, never displayed: "沖田", "ヅラ", "高杉(たかすぎ)"
  color: string                   // "#7c5cff"; assigned from a palette, avoiding colours in use
  defaultModelId: ModelId         // one of this character's own models, or "chibi" (the default)
  chibi?: {                       // how the chibi is drawn; missing: a stick figure
    base: "elizabeth" | "stick"
    outfit?: string               // Elizabeth's costume, such as "katsura"; unknown or missing: plain Elizabeth
  }
  voice?: { blip?: string; pitch?: number }
  description?: string            // one line, shown on the selection card
  tags?: string[]                 // "银魂", "OC", "AU"
  credit?: { artist?: string; source?: string; license?: string }
  forkedFrom?: CharacterId        // set by "Duplicate" and by "keep both" on import
  createdAt: string               // ISO 8601
  updatedAt: string
  revision: number                // compared when a shared copy is imported again
}
```

The character page shows each character as its default model, which is the chibi
until the user picks another. There is no separate icon field.

### Chibi

The chibi is a model with no file: the site's code draws it as SVG. It implements the
same `AvatarInstance` interface as image, PNGTuber and Live2D models, so the stage, the
reader and the floating window treat it like any other model. Its expressions and
motions are fixed by the code and listed through `choices()`, like a real model's.

- Its `ModelId` is `"chibi"` for every character. It never appears without a character ID (`defaultModelId`, the keys of `avatars.defaults` and `avatars.lines`), so the shared ID is never ambiguous.
- It is not stored as a `Model` record, has no row in IndexedDB, and cannot be deleted.
- The stick figure's scarf uses `Character.color`. Elizabeth's sash uses it too.
- Built-ins get `chibi` from the site catalog. User characters are created with `{ base: "stick" }`. Users cannot change a chibi in v2.

### Built-in override

```ts
interface CharacterOverride {
  id: CharacterId                 // a built-in ID
  color?: string
  defaultModelId?: ModelId
  voice?: { blip?: string; pitch?: number }
}
```

Shown character = site catalog entry, with the override's fields replacing the
catalog's. Users who want to change anything else use *Duplicate*, which creates a
user character with `forkedFrom`.

### Model

```ts
interface Model {
  id: ModelId
  characterId: CharacterId        // belongs to exactly one character
  name: string
  kind: "image" | "pngtuber" | "live2d"
  states: { id: string; label: string; emoji: string }[]   // expressions
  motions: { id: string; label: string; emoji: string }[]
  source: "site" | "local"
  fileHash?: string               // new: SHA-256 of the imported file
  thumbnail?: Blob
}
```

Site models stay in `app/public/avatars/catalog.json`, without the `default` flag
(`Character.defaultModelId` replaces it). Local model files stay in IndexedDB.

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

// Written by the user
interface CustomLine {
  id: LineId                      // "U_<uuid>"
  kind: "dialogue" | "annotation" // new; default "dialogue"
  speakerIds: CharacterId[]       // was `speaker: string`; always [] for an annotation
  ja: string
  zh: string
  source: "original" | "manga" | "fan" | "other"
}
```

`speakerIds` is an array because a line can have no speaker (unassigned), one speaker,
or several (the subtitles contain `２人` "both", and lines by 桂 and 高杉 together).

**Annotations.** A line with `kind: "annotation"` is a non-spoken entry: a sound effect,
narration or a stage direction, for example `（足音）` (footsteps). Original and user
lines can both be annotations.

- An annotation always has `speakerIds: []` and never appears in `collection.avatars`, so deleting a character never touches it.
- User annotations can be edited; original ones are read-only.
- An annotation (注记) is not a note (备注). An annotation is part of the script, which everyone who opens the collection sees. A note is the user's private comment on a line, stored in `collection.notes`.

### Collection

```ts
interface Collection {
  id: string
  type: "orig" | "pool" | "user"
  name: string
  character?: CharacterId                 // pool collections only
  lines?: LineId[]                        // reading order
  notes: Record<LineId, string>           // the user's private notes (备注)
  display: { ja: boolean; zh: boolean; note: boolean }
  avatars: {
    defaults: Record<CharacterId, ModelId>
    lines: Record<LineId, Record<CharacterId, {
      modelId?: ModelId
      stateByModel: Record<ModelId, string | null>
      motionByModel?: Record<ModelId, string | null>
    }>>
  }
}
```

`avatars.lines` has two levels because one line can have several speakers, and each
needs its own look. This is unchanged from v1 (`CollectionAvatars` in
`appearance.ts`), apart from the character IDs.

### Everything saved in localStorage

```ts
interface ReaderData {                  // key "whosayswhat.reader.v2"
  version: 2
  userCharacters: Character[]           // user characters only
  userLines: CustomLine[]               // was `customLines`
  builtinOverrides: CharacterOverride[]
  hiddenBuiltins: CharacterId[]         // built-ins removed from the character page
  collections: Collection[]
  settings: {
    main: CharacterId | null            // 主视角; null when no one is on stage
    others: CharacterId[]               // 对话角色, in the order the cast strip shows them
  }
  locations: Record<LineId, number>     // original line → episode; a fetch hint
}
```

`ReaderData` holds only what exists nowhere else. Built-in characters and original
lines are fetched from the site on every load. They are too large to copy (about 80 MB
of episode files, against about 5 MB of localStorage), and a copy would miss later
site updates. At run time the two sources are merged:

```text
all characters = site catalog (with builtinOverrides applied) + userCharacters
find a line    = original lines (Map by uuid), then userLines
```

**The cast (今天上场)** is `main` plus `others`. The cast strip on the character page and
the people panel in the reader edit these same two fields.

- `main` speaks from the left, in text mode and on stage. Everyone else speaks from the right.
- A character in neither field is backstage. In the reader its lines are filtered as `hidden` characters' lines are today.
- A new character, user or built-in, starts backstage. A built-in that the site adds later does not join anyone's cast by itself.
- When `main` leaves the stage, the first of `others` takes its place. With no one on stage `main` is `null`, and 开演 is disabled.

Characters and user lines sit at the top level, not inside a collection, because
several collections can refer to the same one. A collection only lists IDs.

## Relationships

```text
Character ──1:N──► Model            (model.characterId)
   └─ defaultModelId ─────────────► one of its own models, or "chibi"

Line ──N:M──► Character             (speakerIds[]; empty for annotations and unassigned dialogue)

Collection ──ordered IDs──► Line
   ├─ avatars.defaults   character → model
   └─ avatars.lines      line → character → model, state and motion
```

A line never stores a model. The look depends on the collection, so the same line can
use different models in different collections.

### Choosing the model for a line (`resolveAppearances` in `appearance.ts`)

The first match wins:

1. this line: `avatars.lines[line][character].modelId`
2. the character's previous line in this collection
3. the collection: `avatars.defaults[character]`
4. the character: `defaultModelId` (built-in override first, then the catalog). This replaces the catalog's `default: true` flag.
5. the chibi

If a default model is deleted, `defaultModelId` falls back to `"chibi"`.

## Storage

| Where | What |
| --- | --- |
| Site `data/views/web/characters.json` | Built-in characters; gains `id`, `aliases`, `color`, `defaultModelId`, `chibi` |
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

**Sharing.** Export files and share links include the definition of every user
character that the exported collections use. They do not include model files. The
receiver sees the character's name, colour and chibi until they import a model.

**Legacy store.** The IndexedDB table `appearances` is written only by the standalone
`avatar-preview.html` (`avatar/controller.ts`). The reader copies it into collections
once (`migrateAppearances`, guarded by `avatarMigration`) and then ignores it. v2 leaves
it alone. When the preview page is next changed, move it to collection data or a
clearly separate test store, then delete the table and the migration.

## Creating and deleting

**Creating a user character.**
- Give it `id = newId("ch")`, `origin = "user"`, a palette `color`, timestamps and `revision = 1`.
- Create its pool collection (台下台词).
- Set `chibi = { base: "stick" }` and `defaultModelId = "chibi"`.
- A model the user adds becomes `defaultModelId`; they can switch back to the chibi.

**Deleting a user character (hard delete).** The confirmation dialog shows the counts.
Before deleting, the user chooses to delete the lines, move them to another character,
or leave them unassigned. Then:

- delete its models: IndexedDB records and files;
- delete its pool collection;
- remove its entries from every collection's `avatars.defaults` and `avatars.lines`;
- remove its ID from `speakerIds` in user lines, or delete those lines, as chosen;
- remove it from `settings.others`; if it was `settings.main`, the first of `others` takes its place, or `null`;
- remove it from `userCharacters`.

**Hiding a built-in.** Add its ID to `hiddenBuiltins`, and take it off the cast as above. Nothing else changes.

**Importing a shared character.**

| Case | Action |
| --- | --- |
| Same ID, newer `revision` | Offer *update*, *keep mine* or *keep both* |
| *Keep both* | Create a new ID, set `forkedFrom`, and point the imported lines at the new ID |
| Different ID, same name | Allowed. The card tells them apart by portrait, colour and tags. |

## Migration from v1

This runs once in the browser, when `version === 1` is found under
`whosayswhat.reader.v1`.

1. Map each name ID to its new ID (`"桂"` → `gintama:katsura`, `"高杉"` → `gintama:takasugi`, …) everywhere:
   - `collection.character`;
   - the keys of `avatars.defaults` and `avatars.lines[*]`;
   - `settings.main` and `settings.hidden`;
   - `Model.characterId` for local models in IndexedDB.
2. Rename `customLines` to `userLines`. Convert `speaker` to `speakerIds: [id]`, and add `kind: "dialogue"`.
3. Remove `collection.emotions`.
4. Replace `settings.hidden` with `settings.others`: every built-in character except `main` and the hidden ones, in catalog order. This keeps the same people on stage.
5. Add empty `userCharacters`, `builtinOverrides` and `hiddenBuiltins`.
6. Save under `whosayswhat.reader.v2` with `version: 2`. Keep the v1 key until the v2 save succeeds.

**Import.** Backups and share links in the v1 format must still import. Run the same
migration on them, and drop `emotions` instead of rejecting it.

**Pipeline.** The dataset keeps storing speaker names (`speakers: ["桂"]`). The site
catalog's `aliases` map them to IDs. The pipeline does not need to know about
character IDs.

## Later (not in v2)

- **Undo for character deletion.** Planned for the next iteration; v2 relies on the confirmation dialog.
- **Names per language (`names: { ja, zh, en }`) and furigana `reading`.** The nameplate always shows `name`. Spellings such as 沖田 go in `aliases`, so the subtitles still match. Add these as optional fields if nameplates need to follow the displayed language.
- **Emotion labels per character (`笑`, `怒`) that each model maps to its own expressions.** Only needed once script import exists.
- **Chinese text for original annotations.** The dataset has no translations for them.

## Open questions

- Frontend: the create flow and the character page may need more fields. Add them here.
- Frontend: how users add an original annotation to a collection. Today there is no control for it.
- Do user characters appear in the original-episode reader (for example as alternative speakers), or only in collections?
