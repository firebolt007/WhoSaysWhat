"""Display identities preserve reviewed names and unresolved labels independently."""

import unittest
from subtitle_dataset.export import display_speakers, reading_items, web_lines
from subtitle_dataset.models import Cue, Label, Line, Track
from subtitle_dataset.pipeline import refine_alignment
from subtitle_dataset.speakers import speaker_decisions, speaker_is_resolved


class SpeakerFallbackTests(unittest.TestCase):
    def test_partial_joint_resolution_preserves_known_member_and_tracks_unknown(self):
        line=Line('j:L01','台詞','（桂・银时）台詞',Label('桂・银时','speaker',('桂','银时')))
        track=Track('ja','ja','reference','srt','ja_cc',(Cue('j',1000,2000,(line,),'dialogue'),))
        labels={'桂':{'type':'speaker','speakers':['桂']},'银时':{'type':None,'speakers':[]}}
        decisions=speaker_decisions(track,{},labels)
        self.assertEqual(['桂'],decisions[0]['speakers'])
        self.assertEqual(['银时'],decisions[0]['unresolved_speaker_labels'])
        self.assertFalse(speaker_is_resolved(decisions[0]))
        row=web_lines(61,track,(),[],decisions)[0]
        self.assertEqual(['桂','银时'],row['display_speakers'])
        labels['银时']={'type':'speaker','speakers':['銀時']}
        resolved=speaker_decisions(track,{},labels)[0]
        self.assertEqual(['桂','銀時'],resolved['speakers'])
        self.assertNotIn('unresolved_speaker_labels',resolved)
        self.assertTrue(speaker_is_resolved(resolved))

    def grouped(self,left,right):
        rows=[]
        for i,identity in enumerate((left,right)):
            rows.append({'id':str(i),'uuid':f'uuid-{i}','kind':'dialogue','start_ms':i*1000,
                         'speakers':identity[0],'unresolved_speaker_labels':identity[1],
                         'translations':{'zh':{'scope':'alignment_group','shared_with':[str(1-i)],
                                               'alignment_id':'same','track_id':'zh','cue_ids':['c']}}})
        return reading_items(rows,['0','1'])

    def test_same_unresolved_label_and_canonical_label_text_can_group(self):
        self.assertEqual(1,len(self.grouped(([],['少年']),([],['少年']))))
        self.assertEqual(1,len(self.grouped((['桂'],[]),([],['桂']))))
        self.assertEqual(2,len(self.grouped(([],['少年']),([],['浪人']))))
        self.assertEqual(2,len(self.grouped(([],[]),([],[]))))

    def test_grouping_compares_full_identity_set_and_ignores_member_order(self):
        self.assertEqual(2,len(self.grouped((['桂'],['银时']),(['桂'],[]))))
        self.assertEqual(1,len(self.grouped((['桂'],['银时']),(['桂'],['银时']))))
        self.assertEqual(1,len(self.grouped(([],['A','B']),([],['B','A']))))

    def test_annotation_labels_never_become_display_speakers(self):
        self.assertEqual([],display_speakers({'kind':'annotation','speakers':[],'unresolved_speaker_labels':['足音']}))

    def test_partial_identity_does_not_enable_ordered_timing_fallback(self):
        ref=Track('ja','ja','reference','srt',None,(Cue('j',1000,3000,(Line('j:1','一','一'),Line('j:2','二','二')),'dialogue'),))
        zh=Track('zh','zh','target','srt',None,(Cue('c1',1000,1900,(Line('c1:L01','甲','甲'),),'dialogue'),Cue('c2',2000,3000,(Line('c2:L01','乙','乙'),),'dialogue')))
        artifact={'timing':{'corrected_times':{'c1':[1000,1900],'c2':[2000,3000]}},
                  'links':[{'reference':['j'],'target':['c1','c2'],'line_assignments':[]}]}
        decisions=[{'line_id':'j:1','speakers':['桂'],'unresolved_speaker_labels':['银时'],'source':'override'},
                   {'line_id':'j:2','speakers':['高杉'],'source':'label_registry'}]
        fixed=refine_alignment(artifact,ref,zh,decisions)
        self.assertEqual('shared',fixed['links'][0]['line_assignments'][0]['method'])
