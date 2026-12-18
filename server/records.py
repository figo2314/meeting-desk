"""Operations for the shared workspace. Only server-side code assigns roles and review dates."""
from datetime import date, datetime, timedelta, timezone
import re
import uuid

TZ = timezone(timedelta(hours=8))
STATES = ('Pending', 'In progress', 'Done')
CATEGORIES = ('General', 'A&A')


class Problem(Exception):
    def __init__(self, status=400, code='invalid'):
        self.status = status
        self.code = code


def check(ok, status=400, code='invalid'):
    if not ok:
        raise Problem(status, code)


def text(value, limit, optional=False):
    check(isinstance(value, str) and '\x00' not in value)
    value = value.strip()
    check((optional or value) and len(value.encode('utf-16-le')) <= limit * 2)
    return value


def day(s):
    check(isinstance(s, str) and re.fullmatch('[0-9]{4}-[0-9]{2}-[0-9]{2}', s))
    try:
        date.fromisoformat(s)
    except ValueError:
        raise Problem() from None
    return s


def identifier(s):
    check(isinstance(s, str) and re.fullmatch('[a-zA-Z0-9_-]{1,80}', s))
    return s


def image_ids(images):
    check(isinstance(images,list) and len(images)<=4)
    check(all(isinstance(key,str) and re.fullmatch('[0-9a-f]{64}',key) for key in images))
    check(len(set(images))==len(images))
    return images


def english(value, limit, optional=False):
    value=text(value,limit,optional)
    check(not re.search(r'[\u3400-\u9FFF]',value),400,'english')
    return value


def check_minutes(meeting, sources):
    rows=meeting['minutes']
    check(isinstance(rows,list) and 0<len(rows)<=len(sources))
    text(meeting['host'],60)
    for key in ('started','ended'):
        check(isinstance(meeting[key],str) and len(meeting[key])<=32)
        datetime.fromisoformat(meeting[key])
    english(meeting['title'],140)
    seen=set()
    for row in rows:
        issue=identifier(row['issue'])
        check(issue in sources and issue not in seen)
        seen.add(issue)
        english(row['itemTitle'],140)
        english(row['action'],600,True)
        check(row['status'] in STATES)
        if row['due']:
            day(row['due'])
        entries=row['entries']
        check(isinstance(entries,list) and 0<len(entries)<=len(sources[issue]))
        used=set()
        for entry in entries:
            origin=identifier(entry['id'])
            check(origin in sources[issue] and origin not in used)
            used.add(origin)
            english(entry['text'],3000)


def valid_board(b):
    check(b['kind'] == 'meeting-desk/1' and isinstance(b['issues'], list) and len(b['issues']) <= 1000
          and isinstance(b['meetings'], list) and len(b['meetings']) <= 2000)
    meetings, items, numbers, events = set(), set(), set(), set()
    for m in b['meetings']:
        check(identifier(m['id']) not in meetings)
        meetings.add(m['id'])
        day(m['date'])
        text(m['title'], 140)
    for t in b['issues']:
        check(identifier(t['id']) not in items and type(t['no']) is int and 0 < t['no'] < 10000000 and t['no'] not in numbers)
        items.add(t['id'])
        numbers.add(t['no'])
        text(t['title'], 140)
        if 'published' in t:
            day(t['published'])
        text(t['action'], 600, True)
        if t['due']:
            day(t['due'])
        check(t['group'] in CATEGORIES and t['status'] in STATES and 0 < len(t['events']) <= 2000)
        for e in t['events']:
            check(identifier(e['id']) not in events)
            events.add(e['id'])
            day(e['date'])
            text(e['text'], 3000, bool(image_ids(e.get('images',[]))))
            text(e['by'], 60)
            if e['type'] == 'reply':
                if e.get('reviewed'):
                    day(e['reviewed'])
            else:
                check(e['type'] == 'update' and (not e['meeting'] or e['meeting'] in meetings))
                text(e['action'], 600, True)
                if e.get('due'):
                    day(e['due'])
                if e.get('previousDue'):
                    day(e['previousDue'])
                if e.get('itemTitle'):
                    text(e['itemTitle'],140)
                check(e['status'] in ('', *STATES))
    reports=[m for m in b['meetings'] if 'minutes' in m]
    if reports:
        sources={item['id']:{e['id'] for e in item['events']} for item in b['issues']}
        for meeting in reports:
            check_minutes(meeting,sources)
    return b


def find_item(board, item_id):
    item = next((t for t in board['issues'] if t['id'] == identifier(item_id)), None)
    check(item, 404, 'missing')
    return item


def find_reply(item, reply_id):
    reply = next((e for e in item['events'] if e['type'] == 'reply' and e['id'] == identifier(reply_id)), None)
    check(reply, 404, 'missing')
    return reply


def update(board, row, when, author, meeting='', images=None):
    check(isinstance(row, dict))
    create = row.get('issue') == 'new'
    if create:
        item = dict(id=str(uuid.uuid4()), no=max((t['no'] for t in board['issues']), default=0)+1,
                    title=text(row.get('title'), 140), published=datetime.now(TZ).date().isoformat(), owner='—', status='Pending',
                    group='General', action='', due='', events=[])
        board['issues'].insert(0, item)
    else:
        item = find_item(board, row.get('issue'))
    current = max((e['date'] for e in item['events'] if e['type'] == 'update'), default='')
    earlier = when < current
    action = text(row.get('action', ''), 600, True)
    status = row.get('status', '') or ('' if earlier else item['status'])
    check(status in ('', *STATES))
    event = dict(id=str(uuid.uuid4()), type='update', meeting=meeting, date=when, text=text(row.get('text'), 3000, bool(images)),
                 action=action, by=author, status=status)
    if images:
        event['images']=images
    item['events'].insert(0, event)
    if not earlier:
        old_due=item['due']
        if not meeting:
            check(row.get('group') in CATEGORIES)
            item.update(title=text(row.get('title'), 140), group=row['group'])
        item['action'] = action or (item['action'] if meeting and not row.get('base') else '')
        item['due'] = day(row['due']) if row.get('due') else (item['due'] if meeting and not row.get('base') else '')
        item['status'] = status
        event['due']=item['due']
        if old_due!=item['due']:
            event['previousDue']=old_due
        if meeting:
            event['action']=item['action']
    if meeting:
        event['itemTitle']=item['title']
    return item


def apply(state, role, route, body, author, images=None):
    check(isinstance(body, dict))
    check(role in ('manager', 'supplier'), 401, 'denied')
    check(role == 'manager' or route == 'reply', 403, 'forbidden')
    board = state['board']
    today = datetime.now(TZ).date().isoformat()
    if route == 'reply':
        check(set(body) == {'id', 'issue', 'text'})
        item = find_item(board, body['issue'])
        reply_id = identifier(body['id'])
        check(re.fullmatch(r'[0-9a-f-]{36}', reply_id))
        note = text(body['text'], 3000, bool(images))
        prior = next((e for e in item['events'] if e['id'] == reply_id), None)
        if prior:
            check(prior['type'] == 'reply' and prior['text'] == note and prior['by'] == author
                  and prior.get('images',[]) == (images or []), 409, 'conflict')
            return None
        item['events'].insert(0, dict(id=reply_id, type='reply', date=today, by=author, text=note,
                                      reviewed=today if role == 'manager' else '', origin=role))
        if images:
            item['events'][0]['images']=images
        return item['id']
    if route == 'confirm':
        item = find_item(board, body.get('issue'))
        reply = find_reply(item, body.get('reply'))
        if reply.get('reviewed'):
            return None
        reply.update(reviewed=today,reviewedBy=author)
        return item['id']
    check(route in ('item', 'meeting'), 404, 'missing')
    # Comments and acknowledgments never invalidate a drafted update.
    check(type(body.get('version')) is int and body['version'] == state['version'], 409, 'conflict')
    when = day(body.get('date'))
    if route == 'item':
        item = update(board, body, when, author, images=images)
        if body.get('reply'):
            reply = find_reply(item, body['reply'])
            check(reply.get('reviewed') == '', 409, 'conflict')
            reply.update(reviewed=today,reviewedBy=author)
        result = item['id']
    else:
        rows = body.get('rows')
        review='review' in body
        check(isinstance(rows,list) and 1<=len(rows)<=(100 if review else 40))
        mid=identifier(body['review']) if review else str(uuid.uuid4())
        check(not any(m['id']==mid for m in board['meetings']),409,'conflict')
        meeting=dict(id=mid,title=text(body.get('title'),140),date=when)
        if review:
            check(re.fullmatch(r'[a-f0-9-]{36}',mid))
            seen=set()
            for row in rows:
                item=find_item(board,row['issue'])
                check(item['id'] not in seen)
                seen.add(item['id'])
                waiting=[e['id'] for e in item['events'] if e['type']=='reply' and e.get('reviewed')=='']
                check(row.get('base')==item['events'][0]['id'] and row.get('waiting')==waiting,409,'conflict')
                check(all(e['date']<=when for e in item['events'] if e['type']=='update'),409,'conflict')
                ack=row.get('ack',[])
                check(isinstance(ack,list) and len(set(ack))==len(ack) and set(ack)<=set(waiting))
                for rid in ack:
                    find_reply(item,rid).update(reviewed=today,reviewedBy=author)
        else:
            check(all('base' not in row and 'ack' not in row for row in rows))
        board['meetings'].insert(0, meeting)
        for row in rows:
            update(board, row, when, author, meeting['id'])
        result = meeting['id']
    state['version'] += 1
    return result
