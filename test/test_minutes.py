from copy import deepcopy
from unittest import TestCase
from unittest.mock import patch

import test_shared
from app import Workspace


class MinutesTests(TestCase):
    def setUp(self):
        self.site=test_shared.Tests()
        self.addCleanup(self.site.doCleanups)
        self.site.setUp()
        self.call=self.site.call

    def start(self):
        return self.call('manager','present',dict(action='start',issue='one'))['live']['id']

    def end(self,mid):
        return self.call('manager','present',dict(action='end',id=mid))

    def test_scope_grouping_confirm_and_reopen(self):
        prior=test_shared.note()
        self.call('supplier','reply',prior)
        mid=self.start()
        self.call('manager','confirm',dict(issue='one',reply=prior['id']))
        first=test_shared.note()
        self.call('supplier','reply',first)
        self.call('supplier','reply',first)
        self.call('manager','item',test_shared.change(date='2026-09-01',text='Supplementary note'))
        extra=self.call('manager','item',test_shared.change(issue='new',title='Second',version=2))
        state=self.end(mid)
        self.assertIsNone(state['live'])
        self.assertEqual(state['finished'],mid)
        self.assertEqual(state['revision'],extra['revision'])
        self.assertEqual(self.call('supplier')['board']['meetings'],[])
        self.call('supplier','reply',dict(test_shared.note(),text='Outside session'))
        before=self.call()
        key='drafts/minutes-'+mid
        draft=self.call('manager',key)
        doc=draft['value']
        self.assertEqual(len(doc['minutes']),2)
        row=doc['minutes'][0]
        self.assertEqual([e['text'] for e in row['entries']],[first['text'],'Supplementary note'])
        self.assertEqual(row['entries'][0]['id'],first['id'])
        self.assertEqual(len(self.call('manager','minutes')),1)
        changed=deepcopy(draft)
        changed['value']['minutes'][0]['entries'][0]['id']=prior['id']
        self.call('manager',key,changed,400)
        doc['title']='Follow-up on site testing'
        row['entries'][0]['text']='Checked in person.'
        send=dict(confirmed=True,id=mid,rev=draft['rev'])
        new=self.call('manager',key,draft)
        self.call('manager','minutes',send,409)
        send['rev']=new['rev']
        self.call('manager','minutes',dict(send,confirmed=False),400)
        after=self.call('manager','minutes',send)
        self.assertEqual(before['board']['issues'],after['board']['issues'])
        self.assertEqual(before['version'],after['version'])
        self.assertEqual(before['revision']+1,after['revision'])
        self.assertEqual(self.call('supplier')['board']['meetings'],[doc])
        self.call('manager','minutes',send,409)
        self.assertEqual(self.call('manager','minutes'),[])
        self.assertEqual(Workspace(self.site.root,self.site.seed).state['board'],after['board'])
        next_id=self.start()
        self.assertIsNone(self.end(next_id)['finished'])
        self.assertEqual(len(self.call()['board']['meetings']),1)

    def test_private_drafts_english_gate_and_identical_day_sessions(self):
        code=self.call('manager','invite',dict(team='LEAD'))['code']
        self.site.enter('lead','register',dict(team='LEAD',username='Staff2',password=self.site.passphrase,code=code))
        self.site.enter('view','view',dict(code=code))
        ids=[]
        for message in ('已完成測試','Another reply.'):
            mid=self.start()
            ids.append(mid)
            self.call('supplier','reply',dict(test_shared.note(),text=message))
            self.end(mid)
        self.assertEqual(len(self.call('manager','minutes')),2)
        self.assertEqual(self.call('lead','minutes'),[])
        key='drafts/minutes-'+ids[0]
        draft=self.call('manager',key)
        doc=draft['value']
        self.assertEqual(len(doc['minutes']),1)
        self.assertEqual([e['text'] for e in doc['minutes'][0]['entries']],['已完成測試'])
        finish=dict(id=ids[0],confirmed=True,rev=draft['rev'])
        self.assertEqual(self.call('manager','minutes',finish,400)['error'],'english')
        for role,code in [('anonymous',401),('lead',404),('supplier',403),('view',403)]:
            self.call(role,key,status=code)
            self.call(role,'minutes',finish,code)
        self.assertFalse(self.call('supplier')['board']['meetings'])
        doc['minutes'][0]['entries'][0]['text']='Testing is complete.'
        finish.update(self.call('manager',key,draft))
        old=self.call()['board']['issues']
        self.call('manager','minutes',finish)
        self.assertEqual(old,self.call()['board']['issues'])
        self.assertEqual(self.call('manager','minutes')[0]['id'],ids[1])

    def test_empty_confirm_only_photos_and_failed_private_write(self):
        message=test_shared.note()
        self.call('supplier','reply',message)
        mid=self.start()
        self.call('manager','confirm',dict(issue='one',reply=message['id']))
        self.assertIsNone(self.end(mid)['finished'])
        self.assertEqual(self.call('manager','minutes'),[])
        mid=self.start()
        self.call('supplier','reply',dict(test_shared.note(),text='',photos=[test_shared.photo()]))
        with patch.object(self.site.app.workspace.drafts,'write',side_effect=OSError()):
            self.call('manager','present',dict(action='end',id=mid),503)
        self.assertEqual(self.call()['live']['id'],mid)
        self.end(mid)
        doc=self.call('manager','drafts/minutes-'+mid)['value']
        self.assertEqual(doc['minutes'][0]['entries'][0]['text'],'Photo attached.')
