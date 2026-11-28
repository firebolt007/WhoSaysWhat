import tempfile
import unittest
from pathlib import Path

from scripts.legacy.build_subtitle_dataset_v2 import (
    ChineseEvent,
    align_dialogue,
    apply_speaker_overrides,
    build_episode,
    discover_chinese,
    discover_japanese,
    estimate_offset,
    estimate_timing_model,
    load_corpus_config,
    load_speaker_overrides,
    marker_type,
    parse_ass,
    parse_srt,
    select_chinese_dialogue,
)


class ParserTests(unittest.TestCase):
    def test_corpus_mapping_is_not_positional_and_handles_parts(self) -> None:
        config = """{
  "schema_version": 1,
  "reference_seasons": [
    {"season": 1, "overall_start": 1, "overall_end": 2}
  ],
  "chinese_source_rules": [
    {"directory": "[SUB]S1", "name_contains": "[001-002]", "combined_parts": [1, 2]},
    {"directory": "[SUB]S2", "numbering": "local_offset", "local_offset": 201, "overall_start": 202, "overall_end": 265},
    {"directory": "[SUB]S3", "numbering": "local_offset", "local_offset": 265, "overall_start": 266, "overall_end": 316, "allowed_stated_mismatches": [{"local": 34, "stated": 294}]},
    {"directory": "[SUB]S4", "name_contains": "Part2", "numbering": "local_offset", "local_offset": 328, "overall_start": 329, "overall_end": 341}
  ]
}"""
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            japanese_dir = root / "ja"
            chinese_dir = root / "zh"
            japanese_dir.mkdir()
            (japanese_dir / "銀魂.S01E02.test.ja[cc].srt").write_text("", encoding="utf-8")
            for relative in (
                "[SUB]S1/[Gintama][001-002].chs.ass",
                "[SUB]S2/[Gintama S2][12(213)].chs.ass",
                "[SUB]S3/[Gintama S3][34(294)].chs.ass",
                "[SUB]S4/[Gintama S4 Part2][01(329)].chs.ass",
            ):
                path = chinese_dir / relative
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text("", encoding="utf-8")
            config_path = root / "corpus_config.json"
            config_path.write_text(config, encoding="utf-8")
            corpus = load_corpus_config(config_path)
            japanese = discover_japanese(japanese_dir, corpus)
            chinese = discover_chinese(chinese_dir, corpus)

        self.assertEqual([2], sorted(japanese))
        self.assertEqual({1, 2, 213, 299, 329}, set(chinese))
        self.assertEqual(1, chinese[1].combined_part)
        self.assertEqual(2, chinese[2].combined_part)
        self.assertEqual(299, next(key for key, source in chinese.items() if "34(294)" in source.path.name))

    def test_known_sound_marker_is_not_a_speaker(self) -> None:
        self.assertEqual("annotation", marker_type("げっぷ"))
        source = """1
00:00:01,000 --> 00:00:02,000
（げっぷ）
"""
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "sample.srt"
            path.write_text(source, encoding="utf-8")
            cues = parse_srt(path)

        self.assertEqual("sound_effect", cues[0].kind)
        self.assertIsNone(cues[0].lines[0].character)

    def test_episode_9_unmarked_response_is_not_inherited(self) -> None:
        root = Path(__file__).resolve().parent
        cues = parse_srt(
            root
            / "gintama_cc"
            / "銀魂.S01E09.喧嘩はグーでやるべし.WEBRip.Netflix.ja[cc].srt"
        )
        response = next(cue for cue in cues if cue.source_index == "5")

        self.assertEqual("ケツ毛ごと愛します", response.lines[0].text)
        self.assertIsNone(response.lines[0].character)
        self.assertIsNone(response.lines[0].marker)

    def test_episode_304_cold_open_regression(self) -> None:
        root = Path(__file__).resolve().parent
        corpus = load_corpus_config(root / "corpus_config.json")
        japanese = discover_japanese(root / "gintama_cc", corpus)
        chinese = discover_chinese(root / "gintama_subt", corpus)
        data = build_episode(304, japanese[304], chinese[304])
        first = next(
            segment
            for segment in data["segments"]
            if segment["alignment"]["status"] == "aligned"
        )

        self.assertEqual(690, data["metadata"]["timing_anchors"][0]["offset_ms"])
        japanese_text = "\n".join(
            line["text"]
            for cue in first["japanese"]
            for line in cue["lines"]
        )
        self.assertIn("とっておきの忍術は…", japanese_text)
        self.assertEqual("最适合你们特大号菊花的压轴忍术", first["chinese"][0]["text"])

    def test_speaker_overrides_accept_provenance_fields(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "speaker_overrides.jsonl"
            path.write_text(
                '{"line_id":"E0009-JP0005-L01","character":"妙","method":"manual"}\n',
                encoding="utf-8",
            )
            overrides = load_speaker_overrides(path)

        self.assertEqual({"E0009-JP0005-L01": "妙"}, overrides)

    def test_srt_speakers_continuations_and_nested_reading(self) -> None:
        source = """1
00:00:01,000 --> 00:00:03,000
{\\an8}（新八(しんぱち)）最初の行
続きの行

2
00:00:04,000 --> 00:00:06,000
（近藤）質問
（妙）返事

3
00:00:07,000 --> 00:00:08,000
続きの返事

4
00:00:09,000 --> 00:00:10,000
（ドアの閉まる音）

5
00:00:11,000 --> 00:00:12,000
まだ妙の発言

6
00:00:13,000 --> 00:00:14,000
（銃声）

7
00:00:15,000 --> 00:00:16,000
その後も妙の発言
"""
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "sample.srt"
            path.write_text(source, encoding="utf-8")
            cues = parse_srt(path)

        self.assertEqual(7, len(cues))
        self.assertEqual("新八", cues[0].lines[0].character)
        self.assertEqual("最初の行\n続きの行", cues[0].lines[0].text)
        self.assertEqual(["近藤", "妙"], [line.character for line in cues[1].lines])
        self.assertIsNone(cues[2].lines[0].character)
        self.assertEqual("sound_effect", cues[3].kind)
        self.assertIsNone(cues[4].lines[0].character)
        self.assertEqual("sound_effect", cues[5].kind)
        self.assertIsNone(cues[6].lines[0].character)

        apply_speaker_overrides(
            9, cues, {"E0009-JP0003-L01": "妙"}
        )
        self.assertEqual("妙", cues[2].lines[0].character)
        self.assertIsNone(cues[4].lines[0].character)

    def test_embedded_japanese_ass_style_is_excluded(self) -> None:
        events = [
            ChineseEvent("ZH0001", 0, 1000, "dialogue", "Default", "", "中文台词", "中文台词"),
            ChineseEvent(
                "ZH0002",
                0,
                1000,
                "dialogue",
                "Default1",
                "",
                "これは日本語の字幕です" * 10,
                "これは日本語の字幕です" * 10,
            ),
        ]
        selected, excluded, secondary, decorative_count = select_chinese_dialogue(events)
        self.assertEqual(["Default1"], excluded)
        self.assertEqual([], secondary)
        self.assertEqual(0, decorative_count)
        self.assertEqual(["ZH0001"], [event.id for event in selected])

    def test_decorative_ass_styles_are_not_dialogue(self) -> None:
        events = [
            ChineseEvent("ZH0001", 90_000, 95_000, "dialogue", "Title", "", "铁之街", "铁之街"),
            ChineseEvent(
                "ZH0002", 128_050, 129_790, "dialogue", "*Default", "", "现在开始清扫", "现在开始清扫"
            ),
        ]
        selected, japanese, secondary, decorative_count = select_chinese_dialogue(events)
        self.assertEqual([], japanese)
        self.assertEqual(["Title"], secondary)
        self.assertEqual(0, decorative_count)
        self.assertEqual(["ZH0002"], [event.id for event in selected])

    def test_positioned_default_block_before_transcript_is_excluded(self) -> None:
        events = [
            ChineseEvent("ZH0001", 700, 53_730, "dialogue", "Default", "", "马上开始", "马上开始"),
            ChineseEvent("ZH0002", 1_445_280, 1_446_660, "dialogue", "Default", "", "马上开始", "马上开始"),
            ChineseEvent("ZH0003", 8_210, 11_930, "dialogue", "Default", "", "第一句", "第一句"),
            ChineseEvent("ZH0004", 12_130, 16_370, "dialogue", "Default", "", "第二句", "第二句"),
            ChineseEvent("ZH0005", 47_530, 49_720, "dialogue", "Default", "", "第三句", "第三句"),
        ]
        selected, _, _, decorative_count = select_chinese_dialogue(events)
        self.assertEqual(["ZH0003", "ZH0004", "ZH0005"], [event.id for event in selected])
        self.assertEqual(2, decorative_count)

    def test_ass_uses_format_and_preserves_commas_in_text(self) -> None:
        source = """[Script Info]
Title: Test
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:00.50,0:00:02.00,Default,NTP,0,0,0,,你好,世界\\N第二行
Dialogue: 0,0:00:03.00,0:00:04.00,OP,NTP,0,0,0,,歌词
"""
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "sample.ass"
            path.write_text(source, encoding="utf-8")
            events = parse_ass(path)

        self.assertEqual("你好,世界\n第二行", events[0].text)
        self.assertEqual("dialogue", events[0].kind)
        self.assertEqual("song", events[1].kind)

    def test_utf16_ass_is_detected(self) -> None:
        source = """[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:08:58.00,0:09:00.00,Default,NTP,0,0,0,,中文台词
"""
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "sample.ass"
            path.write_bytes(source.encode("utf-16"))
            events = parse_ass(path)

        self.assertEqual(1, len(events))
        self.assertEqual(538_000, events[0].start_ms)
        self.assertEqual("中文台词", events[0].text)

    def test_offset_and_one_to_many_alignment(self) -> None:
        srt = """1
00:00:01,000 --> 00:00:04,000
（銀時）長い台詞

2
00:00:05,000 --> 00:00:06,000
（新八）返事
"""
        ass = """[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:00.50,0:00:02.00,Default,NTP,0,0,0,,很长的
Dialogue: 0,0:00:02.00,0:00:03.50,Default,NTP,0,0,0,,一句话
Dialogue: 0,0:00:04.50,0:00:05.50,Default,NTP,0,0,0,,回答
"""
        with tempfile.TemporaryDirectory() as directory:
            srt_path = Path(directory) / "sample.srt"
            ass_path = Path(directory) / "sample.ass"
            srt_path.write_text(srt, encoding="utf-8")
            ass_path.write_text(ass, encoding="utf-8")
            japanese = parse_srt(srt_path)
            chinese = parse_ass(ass_path)

        offset = estimate_offset(japanese, chinese)
        aligned = align_dialogue(japanese, chinese, offset)
        matched = [item for item in aligned if item.japanese and item.chinese]
        self.assertLessEqual(abs(offset + 500), 100)
        self.assertEqual(2, len(matched))
        self.assertEqual(2, len(matched[0].chinese))

    def test_piecewise_timing_discontinuity(self) -> None:
        japanese_source = """1
00:00:07,500 --> 00:00:09,000
一

2
00:00:12,000 --> 00:00:14,000
二

3
00:00:47,000 --> 00:00:49,000
三

4
00:00:58,000 --> 00:01:00,000
四

5
00:01:03,000 --> 00:01:05,000
五

6
00:01:10,000 --> 00:01:12,000
六
"""
        chinese_source = """[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:08.00,0:00:09.50,Default,NTP,0,0,0,,一
Dialogue: 0,0:00:12.50,0:00:14.50,Default,NTP,0,0,0,,二
Dialogue: 0,0:00:47.50,0:00:49.50,Default,NTP,0,0,0,,三
Dialogue: 0,0:01:08.00,0:01:10.00,Default,NTP,0,0,0,,四
Dialogue: 0,0:01:13.00,0:01:15.00,Default,NTP,0,0,0,,五
Dialogue: 0,0:01:20.00,0:01:22.00,Default,NTP,0,0,0,,六
"""
        with tempfile.TemporaryDirectory() as directory:
            srt_path = Path(directory) / "sample.srt"
            ass_path = Path(directory) / "sample.ass"
            srt_path.write_text(japanese_source, encoding="utf-8")
            ass_path.write_text(chinese_source, encoding="utf-8")
            japanese = parse_srt(srt_path)
            chinese = parse_ass(ass_path)

        timing = estimate_timing_model(japanese, chinese)
        self.assertLess(abs(timing.offset_at(10_000) - 500), 150)
        self.assertLess(abs(timing.offset_at(70_000) - 10_000), 150)

    def test_untranslated_cries_are_not_merged_into_next_dialogue(self) -> None:
        srt = """1
00:00:04,000 --> 00:00:05,000
（群衆）うわあ！

2
00:00:06,000 --> 00:00:08,200
（群衆）うおお！

3
00:00:08,600 --> 00:00:10,200
（たま）清掃モードに移行します
"""
        ass = """[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:08.05,0:00:09.79,*Default,NTP,0,0,0,,现在转为清扫模式
"""
        with tempfile.TemporaryDirectory() as directory:
            srt_path = Path(directory) / "sample.srt"
            ass_path = Path(directory) / "sample.ass"
            srt_path.write_text(srt, encoding="utf-8")
            ass_path.write_text(ass, encoding="utf-8")
            japanese = parse_srt(srt_path)
            chinese = parse_ass(ass_path)

        aligned = align_dialogue(japanese, chinese, -500)
        matched = [item for item in aligned if item.japanese and item.chinese]
        unmatched = [item for item in aligned if item.japanese and not item.chinese]
        self.assertEqual([["JP0003"]], [[cue.id for cue in item.japanese] for item in matched])
        self.assertEqual(2, sum(len(item.japanese) for item in unmatched))

    def test_barely_overlapping_grunt_is_not_absorbed(self) -> None:
        srt = """1
00:00:10,000 --> 00:00:12,000
（銀時）質問だ

2
00:00:12,100 --> 00:00:14,000
答えだ

3
00:00:14,300 --> 00:00:15,700
（銀時）くっ！
"""
        ass = """[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:10.00,0:00:14.40,*Default,NTP,0,0,0,,问题和回答
"""
        with tempfile.TemporaryDirectory() as directory:
            srt_path = Path(directory) / "sample.srt"
            ass_path = Path(directory) / "sample.ass"
            srt_path.write_text(srt, encoding="utf-8")
            ass_path.write_text(ass, encoding="utf-8")
            japanese = parse_srt(srt_path)
            chinese = parse_ass(ass_path)

        aligned = align_dialogue(japanese, chinese, 0)
        matched = next(item for item in aligned if item.japanese and item.chinese)
        self.assertEqual(["JP0001", "JP0002"], [cue.id for cue in matched.japanese])
        self.assertTrue(
            any(
                [cue.id for cue in item.japanese] == ["JP0003"] and not item.chinese
                for item in aligned
            )
        )


if __name__ == "__main__":
    unittest.main()
