"""Public IDs survive rebuilds and source corrections cannot silently steal IDs."""

import json
import tempfile
import unittest
from pathlib import Path
from uuid import uuid4

from subtitle_dataset.cli import save_dataset_manifest
from subtitle_dataset.export import export_web_dataset
from subtitle_dataset.identities import EntryRegistry, canonical_uuid
from subtitle_dataset.io import file_digest, read_jsonl, write_json, write_jsonl
from subtitle_dataset.models import Cue, Label, Line, Track
from subtitle_dataset.speakers import speaker_decisions, subtitle_utterances
from subtitle_dataset.validate import validate


def row(index, text="test"):
    return {"id": f"E0009:ja-cc:{index:04d}:L01", "episode": 9,
            "track_id": "ja-cc", "cue_id": f"E0009:ja-cc:{index:04d}",
            "start_ms": index * 1000, "end_ms": index * 1000 + 500,
            "text": text, "speakers": ["妙"] if index == 1 else []}


class PublicIdentityTests(unittest.TestCase):
    def test_persistence_across_rebuild_and_non_text_corrections(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "entry_ids"
            original = [row(1), row(2)]
            with EntryRegistry(path) as registry:
                first = registry.assign(9, original)
            changed = [{**item, "speakers": ["銀時"], "start_ms": 9999, "translations": {}} for item in original]
            with EntryRegistry(path) as registry:
                rebuilt = registry.assign(9, changed)
            self.assertEqual([item["uuid"] for item in first], [item["uuid"] for item in rebuilt])
            self.assertTrue(all(canonical_uuid(item["uuid"]) for item in rebuilt))
            self.assertTrue(all("uuid" not in item for item in original))

    def test_new_and_retired_entries_do_not_reuse_uuids(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)
            with EntryRegistry(path) as registry:
                first = registry.assign(9, [row(1), row(2)])
                remaining = registry.assign(9, [row(1)])
                added = registry.assign(9, [row(1), row(3)])
            self.assertEqual(first[0]["uuid"], remaining[0]["uuid"])
            self.assertNotIn(added[1]["uuid"], {item["uuid"] for item in first})
            records = read_jsonl(path / "0009.jsonl")
            self.assertTrue(any(record["uuid"] == first[1]["uuid"] and record["line_id"] is None for record in records))

    def test_changed_text_or_renumbering_requires_explicit_reconciliation(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)
            with EntryRegistry(path) as registry:
                first = registry.assign(9, [row(1, "original")])
                with self.assertRaisesRegex(ValueError, "text changed"):
                    registry.assign(9, [row(1, "different")])
                with self.assertRaisesRegex(ValueError, "source IDs changed"):
                    registry.assign(9, [row(5, "original")])
            records = read_jsonl(path / "0009.jsonl")
            records[0]["line_id"] = row(5)["id"]
            write_jsonl(path / "0009.jsonl", records)
            with EntryRegistry(path) as registry:
                rebound = registry.assign(9, [row(5, "original")])
            self.assertEqual(first[0]["uuid"], rebound[0]["uuid"])

    def test_duplicate_uuid_across_episodes_is_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)
            public_id = str(uuid4())
            for episode in (9, 10):
                write_jsonl(path / f"{episode:04d}.jsonl", [{"uuid": public_id, "line_id": f"E{episode:04d}:ja-cc:0001:L01", "text": "test"}])
            with self.assertRaisesRegex(ValueError, "duplicate public UUID"):
                with EntryRegistry(path):
                    pass

    def test_publication_is_repeatable_and_missing_registry_is_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            output, web, ids = root / "dataset", root / "web", root / "entry_ids"
            episode_dir = output / "episodes/0009"
            track = Track("ja-cc", "ja", "reference", "srt", "ja_cc", (
                Cue("E0009:ja-cc:0001", 1000, 2000, (
                    Line(row(1)["id"], "test", "（妙）test", Label("妙", "speaker", ("妙",))),
                    Line(row(2)["id"], "test", "test"),
                ), "dialogue"),
            ))
            labels = {"妙": {"type": "speaker", "speakers": ["妙"]}}
            decisions = speaker_decisions(track, {}, labels)
            artifacts = {"tracks/ja-cc.json": {"track": track.to_dict(), "selection": None},
                         "speakers.json": {"decisions": decisions},
                         "utterances.json": {"utterances": subtitle_utterances(track, decisions)}}
            for name, value in artifacts.items():
                write_json(episode_dir / name, value)
            summary = {"schema": "episode/3", "episode": 9, "netflix_episode": "S01E09", "reference_track": "ja-cc",
                       "target_tracks": [], "inputs": {"speaker_labels": labels}, "parse_issues": [],
                       "input_fingerprint": "test", "counts": {"spoken_lines": 2},
                       "artifacts": {name: file_digest(episode_dir / name) for name in artifacts}}
            write_json(episode_dir / "episode.json", summary)
            with EntryRegistry(ids) as registry:
                registry.check_published(web, [])
                save_dataset_manifest(output)
                export_web_dataset(output, web, registry, {"characters": []})
                lines_path = web / "episodes/0009/lines.jsonl"
                first = lines_path.read_bytes()
                manifest = json.loads((web / "manifest.json").read_text())
                registry.check_published(web, manifest["episodes"])
                export_web_dataset(output, web, registry, {"characters": []})
                self.assertEqual(first, lines_path.read_bytes())
            manifest = json.loads((web / "manifest.json").read_text())
            self.assertEqual(2, manifest["counts"]["public_entries"])
            lookup = {item["id"]: item["uuid"] for item in read_jsonl(lines_path)}
            for name in ("character_index.jsonl", "speaker_review.jsonl"):
                self.assertTrue(all(item["uuid"] == lookup[item["line_id"]] for item in read_jsonl(web / name)))
            self.assertEqual(2, validate(output, web, ids)["spoken_lines"])
            self.assertFalse((episode_dir / "lines.jsonl").exists())
            self.assertFalse((web / "export").exists())
            with EntryRegistry(root / "lost_registry") as registry:
                with self.assertRaisesRegex(ValueError, "registry was lost"):
                    registry.check_published(web, manifest["episodes"])
                with self.assertRaisesRegex(ValueError, "registry was lost"):
                    registry.check_published(web, [])


if __name__ == "__main__":
    unittest.main()
