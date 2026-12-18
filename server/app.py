"""Waitress runs one process on loopback. One mutex covers every read/modify/replace."""
from collections import deque
from copy import deepcopy
from http import HTTPStatus
from pathlib import Path
from tempfile import NamedTemporaryFile
from threading import RLock, BoundedSemaphore, Condition
from wsgiref.util import FileWrapper
from time import monotonic
from uuid import uuid4
from datetime import datetime
import json
import os
import re
import sys
import zlib

from records import Problem, apply, check, valid_board, find_item, TZ
from accounts import Accounts
from drafts import Drafts, LIMIT
from assistant import Assistant

MAX_SIZE = 4_000_000
ROOT = Path(__file__).resolve().parent
if (ROOT / 'vendor').is_dir():
    sys.path.insert(0, str(ROOT / 'vendor'))
from photos import Photos, prepare, MAX_POST


def encode(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':'), allow_nan=False).encode()


def accepts_gzip(header):
    """Prefer gzip on a tie. An explicit coding overrides the wildcard."""
    weights = {}
    for field in header.lower().split(','):
        name, _, params = field.strip().partition(';')
        name = name.strip()
        if name not in ('gzip', 'x-gzip', 'identity', '*'):
            continue
        if name == 'x-gzip':
            name = 'gzip'
        if not params:
            weights[name] = 1
        else:
            match = re.fullmatch(r'\s*q\s*=\s*(0(?:\.\d{0,3})?|1(?:\.0{0,3})?)\s*', params)
            weights[name] = float(match[1]) if match else 0
    compressed = weights.get('gzip', weights.get('*', 0))
    identity = weights.get('identity', 0 if weights.get('*') == 0 else 1)
    check(compressed or identity, 406, 'encoding')
    return compressed > 0 and compressed >= weights.get('identity', 0)


def identity_chunks(page):
    # Bound temporary output for clients that do not accept gzip.
    stream = zlib.decompressobj(31)
    view = memoryview(page)
    for offset in range(0, len(view), 8192):
        part = view[offset:offset+8192]
        while part:
            chunk = stream.decompress(part, 32768)
            if chunk:
                yield chunk
            part = stream.unconsumed_tail
    if not stream.eof:
        raise ValueError('incomplete page')


def atomic(path, data):
    with NamedTemporaryFile(dir=path.parent, delete=False) as out:
        tmp = Path(out.name)
        try:
            out.write(data)
            out.flush()
            os.fsync(out.fileno())
        except Exception:
            out.close()
            tmp.unlink(missing_ok=True)
            raise
    try:
        os.replace(tmp, path)
        if os.name == 'posix':
            fd = os.open(path.parent, os.O_DIRECTORY)
            try:
                os.fsync(fd)
            finally:
                os.close(fd)
    finally:
        tmp.unlink(missing_ok=True)


class Workspace:
    def __init__(self, directory, seed):
        self.directory = Path(directory)
        self.path = self.directory / 'workspace.json'
        self.lock = RLock()
        self.changed = Condition(self.lock)
        self.drafts = Drafts(self.directory,atomic,encode)
        self.live = None
        self.live_revision = 0
        self.recent = deque()
        marker = self.directory / 'initialized'
        if not self.path.exists():
            check(not marker.exists() and not any(self.directory.glob('restore-*.json')))
            initial = dict(revision=1, version=1, board=valid_board(json.loads(Path(seed).read_bytes())))
            atomic(self.path, encode(initial))
        self.state = json.loads(self.path.read_bytes())
        valid_board(self.state['board'])
        check(0 < self.state['version'] <= self.state['revision'])
        if not marker.exists():
            atomic(marker, b'1')
        self.photos = Photos(self.directory,self.state['board'],atomic)

    # The shared screen is ephemeral. It never changes the board, edit version or snapshots.
    # These helpers run under workspace.lock, including when waking long-poll listeners.
    def clear_live(self):
        self.live=None
        self.live_revision+=1
        self.changed.notify_all()

    def cursor(self):
        if self.live and self.live['until']<=monotonic():
            self.clear_live()
        suffix='.'+str(self.live_revision) if self.live_revision else ''
        return str(self.state['revision'])+suffix

    def present(self, who, data, session):
        check(session and who['role']=='manager',403,'forbidden')
        check(isinstance(data,dict))
        action=data.get('action')
        check(action in ('start','move','end'))
        if action=='start':
            check(not self.live,409,'hosting')
        else:
            check(self.live and self.live['id']==data.get('id'),409,'ended')
            check(self.live['owner']==session,403,'forbidden')
            if action=='end':
                draft=self.drafts.finish(who,self.live,self.state['board'])
                self.clear_live()
                return draft
        board=self.state['board']
        item=find_item(board,data.get('issue'))
        ids=[t['id'] for t in sorted(board['issues'],key=lambda t:t['no'])]
        agenda=data.get('agenda',ids)
        check(isinstance(agenda,list) and 0<len(agenda)<=len(ids)
              and all(isinstance(i,str) for i in agenda) and len(set(agenda))==len(agenda)
              and set(agenda).issubset(ids) and item['id'] in agenda)
        if action=='start':
            self.live=dict(id=str(uuid4()),host=who['username'],owner=session,
                           started=datetime.now(TZ).isoformat(timespec='seconds'),
                           before={e['id'] for t in board['issues'] for e in t['events']})
        self.live.update(issue=item['id'],agenda=agenda,until=monotonic()+90)
        self.live_revision+=1
        self.changed.notify_all()

    def execute(self, who, route, data, since='', session=None, live_id=''):
        role = who['role']
        check(role=='manager' or route=='board' or (role=='supplier' and route=='reply'),403,'forbidden')
        with self.lock:
            selected = None
            finished=None
            cursor=self.cursor()
            if route == 'board':
                if self.live and self.live['owner']==session:
                    self.live['until']=monotonic()+90
                if since == cursor:
                    return 204, b''
            elif route=='present':
                finished=self.present(who,data,session)
            else:
                now = monotonic()
                while self.recent and self.recent[0] < now - 60:
                    self.recent.popleft()
                if role == 'supplier':
                    check(len(self.recent) < 30, 429, 'busy')
                check(isinstance(data,dict) and 'images' not in data)
                check('photos' not in data or route in ('item','reply'))
                payload=dict(data)
                files=prepare(payload.pop('photos',[]))
                if route=='meeting' and 'review' in payload:
                    saved=self.drafts.read(who,'review',self.state['board'])
                    check(saved['rev']==payload.get('draftRev') and saved['value']
                          and saved['value'].get('id')==payload['review'],409,'draft_conflict')
                next_state = deepcopy(self.state)
                if route=='minutes':
                    check(payload.get('confirmed') is True)
                    mid=payload.get('id')
                    self.drafts.report(who,mid,self.state['board'])
                    pending=self.drafts.read(who,'minutes-'+mid,self.state['board'])
                    check(payload.get('rev')==pending['rev'],409,'draft_conflict')
                    next_state['board']['meetings'].insert(0,pending['value'])
                    selected=mid
                else:
                    selected = apply(next_state,role,route,payload,who['username']+' ('+who['team']+')',list(files))
                if selected is not None:
                    next_state['revision'] += 1
                    valid_board(next_state['board'])
                    raw = encode(next_state)
                    limit = MAX_SIZE - 300000 if role == 'supplier' else MAX_SIZE
                    check(len(raw) <= limit, 413, 'capacity')
                    slot = self.state['revision'] % 20
                    with self.photos.store(files):
                        atomic(self.directory / ('restore-%02d.json' % slot), encode(self.state))
                        atomic(self.path, raw)
                    self.state = next_state
                    self.changed.notify_all()
                    if role == 'supplier':
                        self.recent.append(now)
            cursor=self.cursor()
            live=None
            if self.live:
                live=dict(id=self.live['id'],issue=self.live['issue'],host=self.live['host'],agenda=self.live['agenda'],
                          mine=self.live['owner']==session)
                # Only a client already holding this board and hosting session can
                # reuse its snapshot. Send the whole live state even after missed moves.
                if (live_id == live['id'] and
                        (route == 'board' or (route == 'present' and data['action'] == 'move'))):
                    base, _, seq = since.partition('.')
                    if (base == str(self.state['revision']) and re.fullmatch('[1-9][0-9]{0,15}',seq)
                            and int(seq) < self.live_revision):
                        return 200, encode(dict(kind='live',revision=self.state['revision'],
                                                version=self.state['version'],cursor=cursor,
                                                live=live,liveRevision=self.live_revision))
            return 200, encode(dict(**self.state, **who, selected=selected, cursor=cursor,
                                    live=live,liveRevision=self.live_revision,finished=finished))


class Site:
    def __init__(self, workspace, roles, page, origin):
        self.workspace = workspace
        self.page = page
        self.gzip_page = page.startswith(b'\x1f\x8b')
        self.origin = origin
        self.large_request=BoundedSemaphore(1)
        self.backup=BoundedSemaphore(1)
        self.streams=BoundedSemaphore(5)
        self.assistant=Assistant()
        self.accounts = Accounts(workspace.directory, roles['manager'], lambda path,v:atomic(path,encode(v)),
                                 origin.startswith('https://'))

    def route(self, env):
        method, path = env['REQUEST_METHOD'], env['PATH_INFO']
        check(not env.get('QUERY_STRING'), 404, 'missing')
        if method in ('GET', 'HEAD'):
            if path == '/':
                return 200, self.page
            if path == '/health':
                return 200, b'{"ok":true}'
        public = ('login','register','view','setup')
        admin = ('logout','claim','members','invite','revoke','member')
        photo=re.fullmatch(r'/api/(images|thumbs)/([0-9a-f]{64})',path)
        if photo:
            self.accounts.authorize(env)
            check(method=='GET',405,'method')
            return 200,self.workspace.photos.read(photo[2],photo[1]=='thumbs')
        if path=='/api/archive':
            _,who=self.accounts.authorize(env)
            check(who['role']=='manager',403,'forbidden')
            check(method=='GET',405,'method')
            check(self.backup.acquire(blocking=False),429,'busy')
            try:
                board=self.workspace.state['board']
                return 200,self.workspace.photos.archive(board,encode(board))
            finally:
                self.backup.release()
        route = path.removeprefix('/api/')
        if path.startswith('/api/drafts/'):
            _,who=self.accounts.authorize(env)
            key=route[7:]
            check(method in ('GET','POST'),405,'method')
            if method=='GET':
                with self.workspace.lock:
                    return 200,encode(self.workspace.drafts.read(who,key,self.workspace.state['board']))
            route='drafts'
        check(path.startswith('/api/') and route in (*public,*admin,'drafts','assist','present','minutes','board','reply','confirm','item','meeting'),404,'missing')
        if route not in public:
            session, who = self.accounts.authorize(env)
        if route == 'board':
            check(method == 'GET',405,'method')
            since=env.get('HTTP_X_REVISION','')
            # Leave workers free for writers, exports and AI even with many open browsers.
            if since and env.get('HTTP_X_WAIT')=='1' and self.streams.acquire(blocking=False):
                try:
                    with self.workspace.changed:
                        self.workspace.changed.wait_for(lambda: self.workspace.cursor()!=since,timeout=13)
                    session,who=self.accounts.authorize(env)
                finally:
                    self.streams.release()
            return self.workspace.execute(who,route,None,since,session,live_id=env.get('HTTP_X_LIVE_ID',''))
        if route=='minutes' and method=='GET':
            with self.workspace.lock:
                return 200,encode(self.workspace.drafts.pending(who,self.workspace.state['board']))
        if route == 'members':
            check(method == 'GET',405,'method')
            return 200,encode(self.accounts.manage(env,route,None))
        check(method == 'POST', 405, 'method')
        if route not in (*public,'logout'):
            check(who['role']=='manager' or (who['role']=='supplier' and route in ('reply','drafts','assist')),403,'forbidden')
        check(env.get('HTTP_ORIGIN') == self.origin, 403, 'origin')
        check(env.get('CONTENT_TYPE', '').split(';')[0].lower() == 'application/json', 415, 'format')
        size = int(env.get('CONTENT_LENGTH') or 0)
        cap = 8192 if route in (*public,*admin) else MAX_POST if route in ('reply','item') else 260000
        if route=='drafts':
            check(path.startswith('/api/drafts/'))
            cap=LIMIT+1024
        if route=='assist':
            cap=12000
        check(0 < size <= cap, 413, 'too_large')
        large=size>260000
        if large:
            check(self.large_request.acquire(blocking=False),429,'upload_busy')
        try:
            raw = env['wsgi.input'].read(size)
            # Large posts only carry flat item fields and base64. Bound JSON object growth before parsing.
            if large:
                check(sum(raw.count(c) for c in (b'[',b'{',b','))<8192,400,'invalid')
            data = json.loads(raw.decode('utf-8'))
            del raw
            return self.post(env,route,data,public,admin)
        finally:
            if large:
                self.large_request.release()

    def post(self,env,route,data,public,admin):
        if route=='assist':
            _,who=self.accounts.authorize(env)
            response=self.assistant.draft(self.workspace.state['board'],who,data)
            self.accounts.authorize(env)
            return 200,encode(response)
        if route in public:
            return 200,encode(self.accounts.login(env,route,data))
        if route in admin:
            if route=='logout':
                session,_=self.accounts.authorize(env)
                with self.workspace.lock:
                    if self.workspace.live and self.workspace.live['owner']==session:
                        self.workspace.clear_live()
            return 200,encode(self.accounts.manage(env,route,data))
        # Serialize authorization with revocation for writes.
        with self.accounts.lock:
            session,who=self.accounts.authorize(env)
            if route=='drafts':
                key=env['PATH_INFO'][len('/api/drafts/'):]
                with self.workspace.lock:
                    return 200,encode(self.workspace.drafts.save(who,key,self.workspace.state['board'],data))
            return self.workspace.execute(who,route,data,env.get('HTTP_X_REVISION',''),
                                          session,env.get('HTTP_X_LIVE_ID',''))

    def __call__(self, env, start_response):
        compressed = False
        try:
            code, data = self.route(env)
            if code == 200 and env['PATH_INFO'] == '/' and self.gzip_page:
                compressed = accepts_gzip(env.get('HTTP_ACCEPT_ENCODING',''))
        except Problem as e:
            code, data = e.status, encode({'error': e.code})
        except (ValueError, TypeError, KeyError, RecursionError, OverflowError):
            code, data = 400, b'{"error":"invalid"}'
        except Exception as e:
            print('Workspace request failed:', type(e).__name__, file=sys.stderr, flush=True)
            code, data = 503, b'{"error":"unavailable"}'
        path=env['PATH_INFO']
        archive=code==200 and path=='/api/archive'
        mime=('text/html' if path=='/' and code==200 else 'application/json')+'; charset=utf-8'
        if code==200 and path.startswith(('/api/thumbs/','/api/images/')):
            mime='image/jpeg'
        if archive:
            mime='application/zip'
        headers = [('Content-Type',mime),
                   ('Cache-Control', 'no-store'), ('Referrer-Policy','no-referrer'),
                   ('Content-Security-Policy', "frame-ancestors 'none'"), ('X-Frame-Options','DENY'),
                   ('X-Content-Type-Options','nosniff')]
        if code==200 and 'meeting.cookie' in env:
            headers.append(('Set-Cookie',env['meeting.cookie']))
        page = path=='/' and self.gzip_page
        if page:
            headers.append(('Vary','Accept-Encoding'))
        if page and code==200:
            if compressed:
                headers.append(('Content-Encoding','gzip'))
            # gzip trailer stores the uncompressed length for this single-member file.
            size = len(data) if compressed else int.from_bytes(data[-4:],'little')
            headers.append(('Content-Length',str(size)))
        elif archive:
            headers.append(('Content-Disposition','attachment; filename="Meeting-Desk.zip"'))
            headers.append(('Content-Length',str(os.fstat(data.fileno()).st_size)))
        elif code != 204:
            headers.append(('Content-Length',str(len(data))))
        start_response(str(code)+' '+HTTPStatus(code).phrase, headers)
        if archive:
            return env.get('wsgi.file_wrapper', FileWrapper)(data,65536)
        if page and code==200 and not compressed and env['REQUEST_METHOD']!='HEAD':
            return identity_chunks(data)
        return [b'' if env['REQUEST_METHOD'] == 'HEAD' else data]
