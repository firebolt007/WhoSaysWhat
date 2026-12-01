"""Subtitle formatting must not hide labels or erase ordinary parentheses."""

import unittest

from subtitle_dataset.conventions import interpret_ja_cc, leading_marker
from subtitle_dataset.models import Cue, Line


def cue(*rows):
    return Cue("cue", 1000, 2000, tuple(
        Line(f"line:{index}", text, text) for index, text in enumerate(rows, 1)
    ))


class JapaneseFormattingTests(unittest.TestCase):
    def test_font_wrapped_standalone_label_preserves_evidence_without_inheritance(self):
        original = cue('<font color="japanese">（長谷川）', 'くすぶり続けた俺の人生</font>')
        interpreted = interpret_ja_cc((original,))[0]
        self.assertEqual("dialogue", interpreted.kind)
        self.assertEqual("annotation", interpreted.lines[0].label.type)
        self.assertEqual((), interpreted.lines[0].label.names)
        self.assertEqual("", interpreted.lines[0].text)
        self.assertEqual("くすぶり続けた俺の人生", interpreted.lines[1].text)
        self.assertIsNone(interpreted.lines[1].label)
        self.assertEqual(original.lines[0].raw, interpreted.lines[0].raw)
        self.assertIn('<font color="japanese">', original.lines[0].raw)

    def test_music_prefix_does_not_hide_speaker_or_lose_song_classification(self):
        original = cue("♪（神楽）フン フン フン")
        interpreted = interpret_ja_cc((original,))[0]
        self.assertEqual(("神楽",), interpreted.lines[0].label.names)
        self.assertEqual("フン フン フン", interpreted.lines[0].text)
        self.assertEqual("song", interpreted.kind)
        self.assertEqual(original.lines[0].raw, interpreted.lines[0].raw)
        self.assertEqual(("神楽", ""), leading_marker("♪ （神楽）"))

    def test_music_standalone_marker_is_annotation_and_does_not_carry_over(self):
        interpreted = interpret_ja_cc((cue("♪（加藤）", "サンバ・カトケン・サンバ！"),))[0]
        self.assertEqual("song", interpreted.kind)
        self.assertEqual("annotation", interpreted.lines[0].label.type)
        self.assertIsNone(interpreted.lines[1].label)
        self.assertEqual("annotation", interpret_ja_cc((cue("（拍手）"),))[0].kind)

    def test_inline_name_with_sound_word_is_speaker_and_wrap_can_continue(self):
        original = cue("（阿音）こんにちは", "続き")
        interpreted = interpret_ja_cc((original,))[0]
        self.assertEqual(("阿音",), interpreted.lines[0].label.names)
        self.assertEqual("こんにちは\n続き", interpreted.lines[0].text)
        self.assertEqual("\n".join(line.raw for line in original.lines), interpreted.lines[0].raw)

    def test_parentheses_inside_dialogue_are_not_speaker_labels(self):
        for text in ("いやらしい命令（拒否不可）を―", "志村(しむら)新八", "♪ 友情（ダイナマイト）"):
            with self.subTest(text=text):
                interpreted = interpret_ja_cc((cue(text),))[0]
                self.assertIsNone(interpreted.lines[0].label)
                self.assertEqual(text, interpreted.lines[0].text)


if __name__ == "__main__":
    unittest.main()
