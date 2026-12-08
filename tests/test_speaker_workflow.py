"""Assigned labels, publication switches and speaker-dependent pairing together."""

import io
import json
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

from subtitle_dataset.alignment import assign_translation_lines
from subtitle_dataset.cli import parse_args, run, save_dataset_manifest
from subtitle_dataset.export import export_web_dataset
from subtitle_dataset.identities import EntryRegistry
from subtitle_dataset.io import envelope, file_digest, read_jsonl, write_json, write_jsonl
from subtitle_dataset.models import Cue, Label, Line, Track
from subtitle_dataset.speakers import include_override_labels, load_speaker_labels, speaker_decisions, speaker_label_progress, subtitle_utterances
from subtitle_dataset.translation_overrides import apply_translation_overrides
from subtitle_dataset.validate import validate


class SpeakerWorkflowTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(); self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name); self.output = self.root / "dataset"; self.web = self.root / "web"
        self.curation = self.root / "curation"; self.curation.mkdir()
        self.labels = self.curation / "speaker_labels.json"; self.overrides = self.curation / "speaker_overrides.jsonl"
        self.characters = self.curation / "characters.json"; self.rules = self.curation / "manual_rules.json"
        self.ids = self.curation / "entry_ids"; self.corpus = self.root / "corpus.json"
        self.a, self.b = "E0009:ja-cc:0001:L01", "E0009:ja-cc:0001:L02"
        self.z = ["E0009:zh-fansub:000001", "E0009:zh-fansub:000002"]
        self.reference = Track("ja-cc", "ja", "reference", "srt", "ja_cc", (
            Cue("E0009:ja-cc:0001", 1000, 3000, (Line(self.a,"一","（A）一",Label("A","speaker",("A",))), Line(self.b,"二","二")), "dialogue"),))
        self.target = Track("zh-fansub", "zh", "target", "ass", "zh_fansub", tuple(
            Cue(key,start,end,(Line(key+":L01",text,text),),"dialogue") for key,start,end,text in
            zip(self.z,(1000,1950),(1900,3000),("甲","乙"))))
        self.label_rows = [{"label":"A","type":"speaker","speakers":["Alice"]},
                           {"label":"B(alias)","type":"speaker","speakers":["Bob"]}]
        write_json(self.labels,{"schema_version":1,"labels":self.label_rows}); write_jsonl(self.overrides,[])
        write_json(self.characters,{"schema_version":1,"characters":[]})
        write_json(self.rules,{"schema_version":1,"episodes":{}})
        write_json(self.corpus,{"schema_version":1,"reference_seasons":[{"season":1,"overall_start":9,"overall_end":9}],"chinese_source_rules":[]})
        decisions=speaker_decisions(self.reference,{}, {r['label']:r for r in self.label_rows})
        alignment={"schema":"alignment/3","schema_version":3,"reference_track":"ja-cc","target_track":"zh-fansub",
            "timing":{"schema":"synchronization/1","engine":{"name":"alass"},"direction":"target_to_reference","timeline":"reference_ms",
                      "corrected_times":{c.id:[c.start_ms,c.end_ms] for c in self.target.cues}},
            "links":[{"id":"fixture","reference":[self.reference.cues[0].id],"target":self.z,"status":"aligned","confidence":.9,"cost":0,
                      "line_assignments":assign_translation_lines(self.reference.cues,self.target.cues)}]}
        episode=self.output/'episodes/0009'; fingerprint='fixture'
        for name,value in {
            'tracks/ja-cc.json':envelope('track',fingerprint,track=self.reference.to_dict(),selection=None),
            'tracks/zh-fansub.json':envelope('track',fingerprint,track=self.target.to_dict(),selection={'dialogue_cue_ids':self.z}),
            'speakers.json':envelope('speakers',fingerprint,decisions=decisions),
            'utterances.json':envelope('utterances',fingerprint,utterances=subtitle_utterances(self.reference,decisions)),
            'align/ja-cc__zh-fansub.json':alignment,
        }.items():write_json(episode/name,value)
        summary=envelope('episode',fingerprint,episode=9,netflix_episode='S01E09',reference_track='ja-cc',target_tracks=['zh-fansub'],parse_issues=[],
            inputs={'code_sha256':'original','speaker_labels':{'A':self.label_rows[0]},'overrides':{}},
            counts={'spoken_lines':2,'resolved_speaker_lines':1,'unresolved_speaker_lines':1,'aligned':1},
            artifacts={str(p.relative_to(episode)):file_digest(p) for p in episode.rglob('*.json')})
        write_json(episode/'episode.json',summary);save_dataset_manifest(self.output)
        with EntryRegistry(self.ids) as registry:export_web_dataset(self.output,self.web,registry,{'characters':[]})

    def command(self,name):
        options=[name,'--output',str(self.output),'--web-output',str(self.web),'--manual-rules',str(self.rules),'--corpus-config',str(self.corpus)]
        if name=='update':options+=['--speaker_labels',str(self.labels),'--speaker_overrides',str(self.overrides),'--update-log',str(self.root/'history.jsonl')]
        with patch('subtitle_dataset.pipeline.synchronize_target',side_effect=AssertionError('ALASS must not run')),redirect_stdout(io.StringIO()):
            self.assertEqual(0,run(parse_args(options)))
        validate(self.output,self.web,self.ids)

    def rows(self):return read_jsonl(self.web/'episodes/0009/lines.jsonl')

    def test_override_only_alias_resolves_and_pairing_tracks_review_changes(self):
        original=self.rows();track=(self.output/'episodes/0009/tracks/ja-cc.json').read_bytes()
        before=json.loads((self.output/'episodes/0009/align/ja-cc__zh-fansub.json').read_text())['timing']
        write_jsonl(self.overrides,[{'line_id':self.b,'speakers':['B(alias)']}]);self.command('update')
        rows=self.rows();self.assertEqual(['Bob'],rows[1]['speakers']);self.assertEqual(['B(alias)'],rows[1]['speaker_labels'])
        self.assertEqual([[key] for key in self.z],[r['translations']['zh']['cue_ids'] for r in rows])
        snapshot=json.loads((self.output/'episodes/0009/episode.json').read_text())['inputs']
        self.assertIn('B(alias)',snapshot['speaker_labels'])
        self.assertEqual(['Alice','Bob'],[r['name'] for r in json.loads(self.characters.read_text())['characters']])
        labels=load_speaker_labels(self.labels);labels['B(alias)']['speakers']=['Alice']
        write_json(self.labels,{'schema_version':1,'labels':list(labels.values())});self.command('update')
        self.assertTrue(all(r['translations']['zh']['scope']=='alignment_group' for r in self.rows()))
        write_jsonl(self.overrides,[{'line_id':self.b,'speakers':['New label']}]);self.command('update')
        labels=load_speaker_labels(self.labels);self.assertIsNone(labels['New label']['type']);self.assertEqual([],labels['New label']['speakers'])
        self.assertEqual({'inline':0,'standalone':0,'override':1},labels['New label']['occurrences'])
        self.assertEqual(1,speaker_label_progress(labels)['unreviewed_labels']);self.assertEqual([],self.rows()[1]['speakers'])
        self.assertEqual(['New label'],self.rows()[1]['speaker_labels'])
        stable=self.labels.read_bytes();self.command('update');self.assertEqual(stable,self.labels.read_bytes())
        self.assertEqual(track,(self.output/'episodes/0009/tracks/ja-cc.json').read_bytes())
        self.assertEqual(before,json.loads((self.output/'episodes/0009/align/ja-cc__zh-fansub.json').read_text())['timing'])
        self.assertEqual([r['uuid'] for r in original],[r['uuid'] for r in self.rows()])

    def test_website_off_filters_catalog_and_index_only_and_rejects_bad_values(self):
        write_jsonl(self.overrides,[{'line_id':self.b,'speakers':['B(alias)']}]);self.command('update')
        before={p:p.read_bytes() for p in self.output.rglob('*.json')};rows=self.rows()
        reading=(self.web/'frontend/episodes/0009/reading.json').read_bytes()
        chars=json.loads(self.characters.read_text());chars['characters'][0]['website']='off';write_json(self.characters,chars)
        self.command('export')
        self.assertEqual(before,{p:p.read_bytes() for p in before});self.assertEqual(rows,self.rows())
        self.assertEqual(reading,(self.web/'frontend/episodes/0009/reading.json').read_bytes())
        self.assertEqual(['Bob'],[r['name'] for r in json.loads((self.web/'characters.json').read_text())['characters']])
        self.assertEqual({'Bob'},{r['character'] for r in read_jsonl(self.web/'character_index.jsonl')})
        self.command('update');self.assertEqual('off',json.loads(self.characters.read_text())['characters'][0]['website'])
        web_before={p:p.read_bytes() for p in self.web.rglob('*') if p.is_file()}
        chars['characters'][0]['website']='invalid';write_json(self.characters,chars)
        with self.assertRaisesRegex(ValueError,'website must be on or off'):self.command('export')
        self.assertEqual(web_before,{p:p.read_bytes() for p in web_before})

    def test_manual_translation_survives_speaker_dependent_refinement(self):
        write_jsonl(self.overrides,[{'line_id':self.b,'speakers':['B(alias)']}]);self.command('update')
        episode=self.output/'episodes/0009';path=episode/'align/ja-cc__zh-fansub.json'
        alignment=json.loads(path.read_text());rule={self.a:{'uuid':self.rows()[0]['uuid'],'expected_text':'一','ch_cue_ids':[self.z[1]]}}
        alignment=apply_translation_overrides(alignment,self.reference,self.target,rule,{self.a,self.b});write_json(path,alignment)
        summary=json.loads((episode/'episode.json').read_text());summary['inputs']['translation_overrides']=rule
        summary['artifacts'][str(path.relative_to(episode))]=file_digest(path);write_json(episode/'episode.json',summary);save_dataset_manifest(self.output)
        self.command('export')
        labels=load_speaker_labels(self.labels);labels['B(alias)']['speakers']=['Alice'];write_json(self.labels,{'schema_version':1,'labels':list(labels.values())})
        self.command('update');self.assertEqual([self.z[1]],self.rows()[0]['translations']['zh']['cue_ids'])
        self.assertEqual('manual',self.rows()[0]['translations']['zh']['method'])

    def test_equal_counts_require_resolved_distinct_speakers_but_timing_does_not(self):
        for identities in ({},{self.a:['Alice'],self.b:['Alice']},{self.a:['Alice'],self.b:[]}):
            self.assertEqual('shared',assign_translation_lines(self.reference.cues,self.target.cues,speakers=identities)[0]['method'])
        refs=tuple(Cue(f'j{i}',c.start_ms,c.end_ms,(Line(f'j{i}:L01','x','x'),),'dialogue') for i,c in enumerate(self.target.cues))
        self.assertEqual(['timing','timing'],[a['method'] for a in assign_translation_lines(refs,self.target.cues)])

    def test_validator_rejects_stale_ordered_pairing_after_identity_changes(self):
        write_jsonl(self.overrides,[{'line_id':self.b,'speakers':['B(alias)']}]);self.command('update')
        episode=self.output/'episodes/0009';path=episode/'align/ja-cc__zh-fansub.json'
        ordered=json.loads(path.read_text())['links'][0]['line_assignments']
        labels=load_speaker_labels(self.labels);labels['B(alias)']['speakers']=['Alice']
        write_json(self.labels,{'schema_version':1,'labels':list(labels.values())});self.command('update')
        alignment=json.loads(path.read_text());alignment['links'][0]['line_assignments']=ordered;write_json(path,alignment)
        summary=json.loads((episode/'episode.json').read_text());summary['artifacts'][str(path.relative_to(episode))]=file_digest(path)
        write_json(episode/'episode.json',summary);save_dataset_manifest(self.output)
        with EntryRegistry(self.ids) as registry:export_web_dataset(self.output,self.web,registry,json.loads(self.characters.read_text()))
        with self.assertRaisesRegex(ValueError,'ordered pairing requires different resolved speakers'):
            validate(self.output,self.web,self.ids)

    def test_selector_only_includes_enabled_registry_names_but_dialogue_keeps_markers(self):
        write_jsonl(self.overrides,[{'line_id':self.b,'speakers':['A','银时']}]);self.command('update')
        row=self.rows()[1]
        self.assertEqual(['Alice'],row['speakers'])
        self.assertEqual(['银时'],row['unresolved_speaker_labels'])
        self.assertEqual(['Alice','银时'],row['display_speakers'])
        refs=read_jsonl(self.web/'character_index.jsonl')
        self.assertEqual({'Alice'},{r['character'] for r in refs if r['line_id']==self.b})
        options=json.loads((self.web/'speaker_index.json').read_text())['options']
        self.assertEqual({'Alice'},{r['text'] for r in options})
        self.assertIn(self.b,{r['line_id'] for r in read_jsonl(self.web/'speaker_review.jsonl')})
        chars=json.loads(self.characters.read_text());next(r for r in chars['characters'] if r['name']=='Alice')['website']='off';write_json(self.characters,chars)
        self.command('export')
        self.assertEqual([],[r['text'] for r in json.loads((self.web/'speaker_index.json').read_text())['options']])
        self.assertEqual(['Alice','银时'],self.rows()[1]['display_speakers'])

    def test_canonical_and_unreviewed_same_text_group_without_promoting_identity(self):
        write_jsonl(self.overrides,[{'line_id':self.b,'speakers':['Alice']}]);self.command('update')
        rows=self.rows();self.assertEqual([],rows[1]['speakers']);self.assertEqual(['Alice'],rows[1]['display_speakers'])
        view=json.loads((self.web/'frontend/episodes/0009/reading.json').read_text())
        self.assertEqual([{'kind':'dialogue','members':[r['uuid'] for r in rows]}],view['items'])

    def test_override_collection_preserves_reviews_and_counts_each_line_once(self):
        labels={'桂':{'label':'桂','type':'speaker','speakers':['桂'],'occurrences':{'inline':2,'standalone':3}}}
        rules={'line1':{'speakers':['桂・New','New']}}
        result=include_override_labels(labels,rules)
        self.assertEqual({'inline':2,'standalone':3,'override':1},result['桂']['occurrences'])
        self.assertEqual(['桂'],result['桂']['speakers']);self.assertEqual(1,result['New']['occurrences']['override'])
        self.assertEqual(result,include_override_labels(result,rules));self.assertNotIn('override',labels['桂']['occurrences'])
