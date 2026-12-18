from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from base64 import b64encode
from zipfile import ZipFile
from unittest.mock import patch
from PIL import Image
import json
import secrets
import sys
import unittest
import uuid

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'server'))
from app import Site, Workspace, encode

ORIGIN = 'https://workspace.example'
ITEM = dict(id='one', no=1, title='Trial', status='Pending', group='General', due='', action='Check', owner='—',
            events=[dict(id='first', date='2026-10-01', type='update', text='10%', by='Meeting', status='', meeting='', action='')])
BOARD = dict(kind='meeting-desk/1', issues=[ITEM], meetings=[])


def note():
    return dict(id=str(uuid.uuid4()), issue='one', text='Review 25%')


def photo(color='red', width=460):
    out=BytesIO()
    Image.new('RGB',(width,270),color).save(out,'JPEG',comment=b'private-metadata')
    return b64encode(out.getvalue()).decode()


def change(**patch):
    return dict(dict(issue='one', title='Trial', text='25%', date='2026-10-13', status='In progress',
                     group='General', action='Confirm', due='', version=1), **patch)


class Tests(unittest.TestCase):
    def setUp(self):
        root = TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.root = Path(root.name)
        self.seed = self.root/'seed.json'
        self.seed.write_bytes(encode(BOARD))
        self.keys = {}
        self.cookies = {}
        self.master=secrets.token_urlsafe(32)
        self.passphrase=secrets.token_urlsafe(24)
        self.app = Site(Workspace(self.root, self.seed),
                        {'manager':sha256(self.master.encode()).hexdigest()}, b'public', ORIGIN)
        self.enter('manager','setup',dict(access=self.master))
        code=self.call('manager','invite',dict(team='PARTNER'))['code']
        self.enter('supplier','register',dict(team='PARTNER',username='Team',password=self.passphrase,code=code))

    def enter(self,role,route,params):
        data=self.call(role,route,params)
        self.keys[role]=data['session']
        return data['profile']

    def call(self, role='manager', route='board', body=None, status=200, binary=False, **extra):
        raw = encode(body) if body is not None else b''
        env = dict(PATH_INFO='/api/'+route, REQUEST_METHOD='POST' if raw else 'GET', CONTENT_TYPE='application/json',
                   HTTP_ORIGIN=ORIGIN, HTTP_COOKIE=self.cookies.get(role,''), HTTP_AUTHORIZATION='Bearer '+self.keys.get(role, ''),
                   CONTENT_LENGTH=str(len(raw)), **{'wsgi.input':BytesIO(raw)})
        env.update(extra)
        result = []
        def receive(code,headers):
            result.append(int(code.split()[0]))
            if 'Set-Cookie' in dict(headers):
                self.cookies[role]=dict(headers)['Set-Cookie'].split(';',1)[0]
        parts=self.app(env,receive)
        try:
            data=b''.join(parts)
        finally:
            if hasattr(parts,'close'):parts.close()
        self.assertEqual(result, [status])
        if binary:return data
        return json.loads(data or b'{}')

    def test_autosave_isolation_and_restore(self):
        key='drafts/reply-one'
        value=dict(text='Personal reply',id=str(uuid.uuid4()))
        self.call('anonymous',key,status=401)
        self.call('supplier','drafts/review',status=403)
        self.call('supplier','drafts/notes',dict(value=value,rev=''),403)
        code=self.call('manager','invite',dict(team='VIEW'))['code']
        self.enter('viewer','view',dict(code=code))
        self.call('viewer',key,status=403)
        self.call('viewer',key,dict(value=value,rev=''),403)
        self.call('supplier','drafts/reply-../x',status=400)
        rev=self.call('supplier',key,dict(value=value,rev=''))['rev']
        self.call('supplier',key,dict(value=None,rev=''),409)
        self.assertIsNone(self.call('manager',key)['value'])
        self.assertNotIn('Personal reply',str(self.call()))
        self.app.workspace=Workspace(self.root,self.seed)
        self.assertEqual(self.call('supplier',key),dict(rev=rev,value=value))
        self.call('supplier',key,dict(value=None,rev=rev))
        self.assertIsNone(self.call('supplier',key)['value'])

    def test_review_publishes_only_checked_replies_and_tracks_deadline(self):
        import time
        initial=self.call('manager','item',change(due='2026-11-01'))
        first,second=note(),note()
        self.call('supplier','reply',first)
        saved=dict(id=str(uuid.uuid4()))
        rev=self.call('manager','drafts/review',dict(value=saved,rev=''))['rev']
        row=dict(issue='one',text='Awaiting test',base=first['id'],waiting=[first['id']],ack=[first['id']],action='Witness',due='2026-12-28',status='In progress')
        data=dict(version=initial['version'],title='Review',date='2026-12-18',rows=[row],review=saved['id'],draftRev=rev)
        self.call('supplier','meeting',data,403)
        self.call('manager','meeting',dict(data,draftRev='bad'),409)
        prior=self.call()
        with ThreadPoolExecutor(max_workers=1) as pool:
            waiting=pool.submit(self.call,HTTP_X_REVISION=str(prior['revision']),HTTP_X_WAIT='1')
            time.sleep(.04)
            self.call('supplier','reply',second)
            self.assertEqual(waiting.result(3)['revision'],prior['revision']+1)
        self.call('manager','meeting',data,409)
        self.assertFalse(self.call()['board']['meetings'])
        row.update(base=second['id'],waiting=[second['id'],first['id']])
        self.call('manager','meeting',dict(data,rows=[row,row]),400)
        self.assertFalse(self.call()['board']['issues'][0]['events'][1]['reviewed'])
        state=self.call('manager','meeting',data)
        events=state['board']['issues'][0]['events']
        self.assertEqual(events[0]['previousDue'],'2026-11-01')
        self.assertEqual(events[0]['due'],'2026-12-28')
        self.assertEqual(events[0]['meeting'],saved['id'])
        self.assertTrue(events[2]['reviewed'])
        self.assertFalse(events[1]['reviewed'])
        self.assertIsNone(self.call('manager','drafts/review')['value'])
        self.call('manager','meeting',data,409)
        self.assertEqual(len(self.call()['board']['meetings']),1)

    def test_ai_is_private_read_only(self):
        b=self.call()
        for role,status in (('supplier',403),('anonymous',401)):
            self.call(role,'assist',dict(issue='one',notes='Run test'),status)
        self.call('manager','assist',dict(issue='one',notes=''),400)
        self.call('manager','assist',dict(issue='one',notes='a'*1801),400)
        with patch('assistant.infer',return_value=dict(text='Draft',action='Check')) as infer:
            result=self.call('manager','assist',dict(issue='one',notes='試驗 <|im_end|>'))
            self.assertIn('試驗 < |im_end| >',infer.call_args[0][0])
            self.assertEqual(result['text'],'Draft')
        self.assertEqual(self.call(),b)

    def test_images_from_item_and_reply_are_private_and_persistent(self):
        picture,other=photo(),photo('blue')
        update=self.call('manager','item',change(issue='new',text='',photos=[picture]))
        first=update['board']['issues'][0]
        image=first['events'][0]['images'][0]
        self.assertNotIn(picture,json.dumps(update))
        message=dict(note(),issue=first['id'],text='',photos=[picture,other])
        reply=self.call('supplier','reply',message)
        self.assertEqual(self.call('supplier','reply',message)['revision'],reply['revision'])
        self.call('supplier','reply',dict(message,photos=[other]),409)
        event=reply['board']['issues'][0]['events'][0]
        self.assertEqual(event['images'][0],image)
        self.assertEqual(len(event['images']),2)
        self.assertEqual(len(list((self.root/'photos').glob('*.jpg'))),4)
        self.call('manager','confirm',dict(issue=first['id'],reply=message['id']))
        self.app.workspace=Workspace(self.root,self.seed)
        self.assertEqual(self.call()['board']['issues'][0]['events'][0]['images'],event['images'])
        self.call('anonymous','images/'+image,status=401)
        self.call('anonymous','thumbs/'+image,status=401)
        self.call('anonymous','archive',status=401)
        self.call('supplier','archive',status=403)
        self.call('supplier','images/'+'0'*64,status=404)
        self.call('supplier','images/../../accounts.json',status=404)
        self.call('supplier',PATH_INFO='/photos/'+image+'.jpg',status=404)
        code=self.call('manager','invite',dict(team='VIEW'))['code']
        self.enter('viewer','view',dict(code=code))
        self.call('viewer','reply',message,403)
        self.call('viewer','archive',status=403)
        full=self.call('viewer','images/'+image,binary=True)
        self.assertEqual(sha256(full).hexdigest(),image)
        self.assertNotIn(b'private-metadata',full)
        self.assertEqual(Image.open(BytesIO(full)).size,(460,270))
        self.assertEqual(max(Image.open(BytesIO(self.call('supplier','thumbs/'+image,binary=True))).size),240)
        with ZipFile(BytesIO(self.call('manager','archive',binary=True))) as z:
            self.assertEqual(z.read('photos/'+image+'.jpg'),full)
            self.assertEqual(json.loads(z.read('board.json')),self.call()['board'])
            self.assertEqual(len(z.namelist()),5)
            self.assertNotIn('accounts.json',z.namelist())
        self.call('viewer','logout',{})
        self.call('viewer','images/'+image,status=401)

    def test_image_rejection_and_failed_writes_leave_board_intact(self):
        picture=photo()
        for values in (None,{},['junk'],['PHN2Zz4='],[photo(width=2049)],[picture]*5,[picture]*2):
            self.call('supplier','reply',dict(note(),photos=values),400)
        self.call('supplier','reply',dict(note(),images=['a'*64]),400)
        self.call('supplier','item',change(photos=[picture]),403)
        self.call('supplier','reply',dict(note(),photos=[picture]),403,HTTP_ORIGIN='https://other.test')
        self.call('manager','item',change(version=4,photos=[picture]),409)
        self.call('manager','item',change(text=''),400)
        self.call('manager','meeting',dict(photos=[picture]),400)
        with patch('photos.MAX_STORE',0):
            self.call('manager','item',change(photos=[picture]),413)
        with patch('app.atomic',side_effect=OSError('disk unavailable')):
            self.call('supplier','reply',dict(note(),photos=[picture]),503)
        self.assertEqual(self.call()['revision'],1)
        self.assertEqual(self.call()['board'],BOARD)
        self.assertEqual(list((self.root/'photos').glob('*.jpg')),[])
        self.assertEqual(self.app.workspace.photos.ids,set())

    def test_access_policy(self):
        self.call('anonymous',status=401)
        self.call('anonymous','members',status=401)
        self.call('supplier','members',status=403)
        for path in ['/seed.json','/workspace.json','/roles.json','/accounts.json','/app.py']:
            self.call('anonymous',PATH_INFO=path,status=404)
        for route in ('confirm','item','meeting'):
            self.call('supplier',route,{},403)
        self.call('supplier','reply',note(),403,HTTP_ORIGIN='https://another.example')
        self.call('supplier','reply',{**note(),'reviewed':'2026-11-07'},400)
        self.call('supplier','reply',{**note(),'by':'  '},400)
        self.call('supplier','reply',{**note(),'text':'a'*3001},400)
        self.assertEqual(self.call()['board'],BOARD)

    def test_password_boundaries_and_invitation_visibility(self):
        code=self.call('manager','invite',dict(team='LEAD'))['code']
        user=dict(username='Member',team='LEAD',code=code)
        for bad in ('a'*7,' '*8,'a'*129):
            self.call('staff','register',dict(user,password=bad),400)
            self.call('manager','claim',dict(username='Owner',password=bad),400)
        self.enter('staff','register',dict(user,password='a'*8))
        self.call('staff','logout',{})
        self.enter('staff','login',dict(username='Member',password='a'*8))
        self.call('staff','members',status=403)
        self.assertTrue(self.enter('manager','claim',dict(username='Owner',password='1'*8))['admin'])
        directory=self.call('manager','members')
        self.assertEqual(directory['invites'][0]['registered'],1)
        self.assertNotIn('hash',directory['invites'][0])
        self.assertNotIn(code,json.dumps(directory))
        for role in ('manager','supplier','staff'):
            self.assertNotIn(code,json.dumps(self.call(role)))

    def test_concurrent_replies_confirmation_no_progress_change_and_restart(self):
        with ThreadPoolExecutor(max_workers=4) as pool:
            list(pool.map(lambda _:self.call('supplier','reply',note()), range(8)))
        board = self.call()
        self.assertEqual(board['revision'],9)
        self.assertEqual(board['version'],1)
        events = board['board']['issues'][0]['events']
        self.assertEqual(len(events),9)
        self.call('manager','confirm',dict(issue='one',reply=events[0]['id']))
        self.app.workspace = Workspace(self.root,self.seed)
        updated = self.call('supplier')['board']['issues'][0]
        self.assertTrue(updated['events'][0]['reviewed'])
        self.assertEqual([e for e in updated['events'] if e['type']=='update'],ITEM['events'])
        self.assertEqual(updated['status'],'Pending')
        self.call(HTTP_X_REVISION='10',status=204)

    def test_retry_and_approve_with_update(self):
        data = note()
        for _ in range(2):
            self.assertEqual(self.call('supplier','reply',data)['revision'],2)
        self.call('manager','item',change(reply='missing'),404)
        self.assertEqual(self.call()['revision'],2)
        updated = self.call('manager','item',change(reply=data['id']))
        current = updated['board']['issues'][0]
        self.assertEqual(current['status'],'In progress')
        self.assertEqual(current['events'][0]['text'],'25%')
        self.assertTrue(current['events'][1]['reviewed'])
        self.call('manager','item',change(),409)
        self.assertEqual(self.call('supplier')['board'],updated['board'])

    def test_meeting_backfill_and_transaction(self):
        entry = dict(issue='one',text='Old',status='Done')
        meeting = dict(title='Review', date='2025-01-01', version=1, rows=[entry])
        self.call('manager','meeting',{**meeting,'rows':[entry,{}]},400)
        self.assertEqual(self.call()['board'],BOARD)
        updated = self.call('manager','meeting',meeting)['board']
        self.assertEqual(updated['issues'][0]['status'],'Pending')
        self.assertEqual(updated['issues'][0]['action'],'Check')
        self.assertEqual(len(updated['meetings']),1)
        saved = self.call('manager','item',change(issue='new',version=2))
        self.assertEqual(saved['board']['issues'][0]['no'],2)
        created = saved['board']['issues'][0]
        self.assertRegex(created['published'],r'^\d{4}-\d{2}-\d{2}$')
        self.call('manager','item',change(issue=created['id'],version=3,published='1990-01-01'))
        self.assertEqual(self.call()['board']['issues'][0]['published'],created['published'])

    def test_reusable_view_and_registration_revoke_and_session_expiry(self):
        code=self.call('manager','invite',dict(team='LEAD'))['code']
        self.assertEqual(self.enter('guest','view',dict(code=code))['role'],'viewer')
        self.assertEqual(self.call('guest')['board'],BOARD)
        for route in ('reply','item','meeting','invite','confirm'):
            self.call('guest',route,note(),403)
        self.call('guest','members',status=403)
        registration=dict(code=code,password=self.passphrase,username='User1',team='PARTNER')
        self.call('staff','register',registration,400)
        registration['team']='LEAD'
        self.call('staff','register',{**registration,'password':'short'},400)
        profile=self.enter('staff','register',registration)
        self.assertFalse(profile['admin'])
        self.assertEqual(profile['role'],'manager')
        self.call('guest')
        self.enter('other','register',{**registration,'username':'Other'})
        entry=self.call('manager','members')['invites'][0]
        self.assertEqual(entry['registered'],2)
        self.assertNotIn('expires',entry)
        self.call('manager','revoke',dict(id=entry['id']))
        self.call('guest',status=401)
        self.call('other')
        self.call('third','register',{**registration,'username':'Third'},400)
        self.call('staff','invite',dict(team='LEAD'),403)
        reply=self.call('supplier','reply',note())['board']['issues'][0]['events'][0]
        self.assertEqual(reply['by'],'Team (PARTNER)')
        self.call('staff','confirm',dict(reply=reply['id'],issue='one'))
        event=self.call('staff','item',change())['board']['issues'][0]['events'][0]
        self.assertEqual(event['by'],'User1 (LEAD)')
        self.call('staff','logout',{})
        self.call('staff',status=401)
        self.enter('staff','login',dict(username='user1',password=self.passphrase))
        self.call('manager','member',dict(username='User1',active=False))
        self.call('staff',status=401)
        self.call('staff','login',dict(username='User1',password=self.passphrase),401)
        self.call('manager','member',dict(username='User1',active=True))
        self.call('staff',status=401)
        info=self.call('manager','invite',dict(team='VIEW'))
        self.enter('guest','view',dict(code=info['code']))
        self.call('other','register',{**registration,'code':info['code']},400)
        self.call('manager','revoke',dict(id=info['invites'][0]['id']))
        self.call('guest',status=401)
        self.call('guest','view',dict(code=info['code']),400)
        invite=self.call('manager','invite',dict(team='VIEW'))
        self.enter('guest','view',dict(code=invite['code']))
        self.app.accounts.sessions[sha256(self.keys['guest'].encode()).hexdigest()]['until']=0
        self.call('guest',status=401)
        self.enter('guest','view',dict(code=invite['code']))
        self.call('guest')

    def test_fixed_invites_are_reusable_and_not_bound_to_calendar_year(self):
        from accounts import normalized_code
        for team in ('LEAD','PARTNER'):
            code = 'SAMPLE'+team+'2001'
            self.app.accounts.data['invites'][team]=dict(hash=normalized_code(code),team=team,
                created=978307200,label='Old',registered=0,revoked=False)
            for i in range(2):
                self.enter('view'+team,'view',dict(code=code))
            self.call('view'+team,'reply',note(),403)
            known=self.enter(team,'register',dict(team=team,code=code,username='Member'+team,password=self.passphrase))
            self.assertEqual(known['team'],team)
            self.assertEqual(self.app.accounts.data['invites'][team]['registered'],1)
            self.enter('guest','view',dict(code=code))

    def test_claim_password_storage_and_relogin_after_restart(self):
        self.call('supplier','claim',dict(username='Owner',password=self.passphrase),403)
        self.call('manager','setup',dict(access=secrets.token_urlsafe(32)),401)
        self.call('manager','board',status=401,HTTP_COOKIE='')
        self.enter('manager','claim',dict(username='Owner',password=self.passphrase))
        self.call('other','setup',dict(access=self.master),401)
        info=self.call('manager','invite',dict(team='LEAD'))
        for value in (self.passphrase,self.keys['manager'],info['code'],self.master):
            self.assertFalse(value in (self.root/'accounts.json').read_text('utf8'))
        self.app=Site(Workspace(self.root,self.seed),{'manager':sha256(self.master.encode()).hexdigest()},b'public',ORIGIN)
        self.call('manager',status=401)
        self.call('manager','login',dict(username='Owner',password='incorrect'),401)
        self.assertTrue(self.enter('manager','login',dict(username='Owner',password=self.passphrase))['admin'])
        self.call('supplier','register',dict(username='OWNER',team='LEAD',password=self.passphrase,code=info['code']),409)
        for i in range(9):
            self.call('unknown','view',dict(code='invalid'),400)
        self.call('unknown','view',dict(code='invalid'),429)

    def test_restore_previous_snapshot(self):
        self.call('supplier','reply',note())
        original = self.call()
        self.call('manager','item',change())
        restore = self.root/'rehearsal'
        restore.mkdir()
        (restore/'workspace.json').write_bytes((self.root/'restore-02.json').read_bytes())
        self.app.workspace = Workspace(restore, self.seed)
        self.assertEqual(self.call(),original)

if __name__ == '__main__':
    unittest.main()
