"""Single-process account store. Invite secrets and session identifiers are never saved in plaintext."""
from collections import deque
from copy import deepcopy
from hashlib import sha256, scrypt
import hmac
from http.cookies import CookieError, SimpleCookie
import json
import re
import secrets
import threading
import time
import unicodedata
import uuid

from records import check, Problem, text

TEAMS = ('LEAD', 'PARTNER')
ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
SESSION_TIME = 12 * 3600
VIEW_TIME = 2 * 3600
TOKEN = r'[A-Za-z0-9_-]{43}'


def digest(value):
    return sha256(value.encode('utf-8')).hexdigest()


def password_hash(password, salt):
    return scrypt(password.encode(), salt=bytes.fromhex(salt), n=32768, r=8, p=3, dklen=32, maxmem=64*1024*1024).hex()


def valid_password(value):
    check(isinstance(value, str) and 8 <= len(value) <= 128 and value.strip(), 400, 'password')
    return value


def name_of(value):
    check(isinstance(value, str), 400, 'username')
    name = unicodedata.normalize('NFKC', value).strip()
    check(re.fullmatch(r'[\w][\w.@-]{1,29}', name) and len(name.encode('utf-16-le')) <= 80, 400, 'username')
    return name


def normalized_code(value):
    check(isinstance(value, str) and len(value) <= 80, 400, 'invite')
    code = re.sub(r'[\s-]', '', value).upper()
    check(re.fullmatch('[A-Z0-9]{10,40}', code), 400, 'invite')
    return digest(code)


def usable(invite):
    return invite and not invite['revoked']


class Accounts:
    def __init__(self, directory, organizer_hash, persist, secure):
        self.path = directory/'accounts.json'
        self.marker = directory/'accounts-initialized'
        self.organizer_hash = organizer_hash
        self.persist = persist
        self.secure = secure
        self.cookie = '__Host-MeetingDesk' if secure else 'MeetingDeskTest'
        self.lock = threading.RLock()
        self.sessions = {}
        self.trials = {}
        self.window = deque()
        self.fake_salt = secrets.token_hex(16)
        if not self.path.exists():
            check(not self.marker.exists())
            persist(self.path, dict(schema=1, users={}, invites={}))
        self.data = json.loads(self.path.read_bytes())
        check(self.data['schema'] == 1 and isinstance(self.data['users'], dict) and isinstance(self.data['invites'], dict))
        if not self.marker.exists():
            persist(self.marker, {'schema':1})

    def save(self, data):
        self.persist(self.path, data)
        self.data = data

    def has_admin(self):
        return any(u['admin'] for u in self.data['users'].values())

    def info(self, record, now):
        if record['kind'] == 'view':
            invite = self.data['invites'].get(record['id'])
            check(usable(invite), 401, 'expired')
            return dict(role='viewer', team='', username='', admin=False, bootstrap=False)
        if record['kind'] == 'setup':
            check(not self.has_admin(), 401, 'expired')
            return dict(role='manager', team='LEAD', username='Organizer', admin=True, bootstrap=True)
        user = self.data['users'].get(record['id'])
        check(user and user['active'], 401, 'expired')
        return dict(role='manager' if user['team']=='LEAD' else 'supplier', team=user['team'],
                    username=user['name'], admin=user['admin'], bootstrap=False)

    def browser(self, env):
        jar = SimpleCookie()
        try:
            jar.load(env.get('HTTP_COOKIE', ''))
        except CookieError:
            return ''
        value = jar[self.cookie].value if self.cookie in jar else ''
        return value if re.fullmatch(TOKEN, value) else ''

    def issue(self, env, kind, key):
        now = int(time.time())
        self.sessions = {k:s for k,s in self.sessions.items() if s['until'] > now}
        check(len(self.sessions) < 3000, 429, 'busy')
        browser = self.browser(env) or secrets.token_urlsafe(32)
        token = secrets.token_urlsafe(32)
        session = dict(kind=kind, id=key, browser=digest(browser),
                       until=now+(VIEW_TIME if kind=='view' else SESSION_TIME))
        who = self.info(session, now)
        self.sessions[digest(token)] = session
        env['meeting.cookie'] = self.cookie+'='+browser+'; Path=/; HttpOnly; SameSite=Strict'+('; Secure' if self.secure else '')
        return {'session':token, 'profile':who}

    def authorize(self, env):
        auth = env.get('HTTP_AUTHORIZATION', '')
        check(re.fullmatch('Bearer '+TOKEN, auth), 401, 'denied')
        key = digest(auth[7:])
        with self.lock:
            now = int(time.time())
            session = self.sessions.get(key)
            check(session and session['until'] > now and hmac.compare_digest(session['browser'], digest(self.browser(env))), 401, 'expired')
            return key, self.info(session, now)

    def limit(self, group):
        now = time.monotonic()
        while self.window and self.window[0] < now - 60:
            self.window.popleft()
        check(len(self.window)<80, 429, 'busy')
        self.window.append(now)
        self.trials={k:v for k,v in self.trials.items() if v[1]>now}
        count, expires = self.trials.get(group,(0,now+60))
        check(count<10, 429, 'busy')
        self.trials[group]=(count+1,expires)

    def new_user(self, data, body, team, admin=False):
        name = name_of(body.get('username'))
        key = name.casefold()
        check(key not in data['users'] and key not in ('organizer','administrator','admin','system','partner','lead'), 409,'taken')
        salt = secrets.token_hex(16)
        hashed = password_hash(valid_password(body.get('password')), salt)
        data['users'][key]=dict(name=name, team=team, admin=admin, active=True, created=int(time.time()),
                                salt=salt, scheme='scrypt-15-8-3', password=hashed)
        return key

    def login(self, env, route, body):
        check(isinstance(body,dict))
        with self.lock:
            if route=='setup':
                self.limit('setup')
                value = body.get('access')
                check(not self.has_admin() and isinstance(value,str) and re.fullmatch(TOKEN,value)
                      and hmac.compare_digest(self.organizer_hash,digest(value)), 401, 'setup')
                self.trials.pop('setup',None)
                return self.issue(env,'setup','')
            if route=='login':
                name = name_of(body.get('username')).casefold()
                self.limit('login/'+name)
                password = body.get('password')
                check(isinstance(password,str) and 0<len(password)<=128,401,'credentials')
                user = self.data['users'].get(name)
                attempt = password_hash(password, user['salt'] if user else self.fake_salt)
                check(user and hmac.compare_digest(user['password'],attempt) and user['active'], 401, 'credentials')
                self.trials.pop('login/'+name,None)
                return self.issue(env,'user',name)
            check(route in ('register','view'))
            self.limit('invite')
            code = normalized_code(body.get('code'))
            found = next((i for i,t in self.data['invites'].items() if hmac.compare_digest(t['hash'],code)), None)
            invite = self.data['invites'].get(found)
            check(usable(invite),400,'invite')
            if route=='view':
                self.trials.pop('invite',None)
                return self.issue(env,'view',found)
            team = body.get('team')
            check(team in TEAMS and team==invite['team'],400,'team')
            data = deepcopy(self.data)
            key = self.new_user(data,body,team)
            data['invites'][found]['registered'] += 1
            data['users'][key]['invite']=found
            self.save(data)
            self.trials.pop('invite',None)
            return self.issue(env,'user',key)

    def directory(self):
        return dict(users=[{k:u[k] for k in ('name','team','admin','active','created')} for u in self.data['users'].values()],
                    invites=[dict(id=i,team=t['team'],label=t['label'],created=t['created'],registered=t['registered'],
                                  state='revoked' if t['revoked'] else 'active')
                             for i,t in reversed(list(self.data['invites'].items()))])

    def manage(self, env, route, body):
        with self.lock:
            token, who = self.authorize(env)
            if route=='logout':
                self.sessions.pop(token,None)
                return {'ok':True}
            check(who['admin'],403,'forbidden')
            if route=='members':
                return self.directory()
            check(isinstance(body,dict))
            data=deepcopy(self.data)
            if route=='claim':
                check(who['bootstrap'] and not self.has_admin(),403,'forbidden')
                user=self.new_user(data,body,'LEAD',True)
                self.save(data)
                self.sessions={k:s for k,s in self.sessions.items() if s['kind']!='setup'}
                return self.issue(env,'user',user)
            if route=='invite':
                team=body.get('team')
                check(team in (*TEAMS,'VIEW'))
                label=text(body.get('label',''),60,True)
                value=''.join(secrets.choice(ALPHABET) for _ in range(20))
                key=str(uuid.uuid4())
                data['invites'][key]=dict(hash=digest(value),team=team,label=label,
                                           created=int(time.time()),revoked=False,registered=0)
                self.save(data)
                return {**self.directory(),'code':'-'.join(value[i:i+5] for i in range(0,20,5))}
            if route=='revoke':
                invite=data['invites'].get(body.get('id'))
                check(usable(invite),400,'invite')
                invite['revoked']=True
            elif route=='member':
                key=name_of(body.get('username')).casefold()
                user=data['users'].get(key)
                check(user and not user['admin'] and type(body.get('active')) is bool)
                user['active']=body['active']
                self.sessions={k:s for k,s in self.sessions.items() if s['kind']!='user' or s['id']!=key}
            else:
                raise Problem(404,'missing')
            self.save(data)
            return self.directory()
