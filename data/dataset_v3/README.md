# Subtitle dataset v3

The schema, file layout, commands, provenance rules, and migration notes are
documented in [SCHEMA_V3.md](../SCHEMA_V3.md).

Build:

```bash
python3 build_subtitle_dataset.py --all --schema-version 3 --jobs 4
```

Validate against v2:

```bash
python3 -m subtitle_dataset.validate dataset_v3 --v2 dataset
```

Frontend data: `export/lines.jsonl`. Character lookup: `character_index.jsonl`.
Corrections belong in `../curation/speaker_overrides.jsonl`.
