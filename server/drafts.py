"""Personal drafts live outside the shared board, its revision stream and all user exports."""
from hashlib import sha256
import json
import re
from uuid import uuid4
from records import check, find_item, text, TZ
from datetime import datetime

LIMIT = 750000


class Drafts:
    def __init__(self,folder,write,encode):
        self.folder=folder/'drafts'
        self.write=write
        self.encode=encode

    def reports(self,who):
        check(who['role']=='manager',403,'forbidden')
        owner=(who['role'],who['username'].casefold(),bool(who.get('bootstrap')))
        return self.folder/'minutes'/sha256(self.encode(owner)).hexdigest()

    def pending(self,who,board):
        saved={m['id'] for m in board['meetings']}
        drafts=[]
        for p in self.reports(who).glob('*.json'):
            if p.stem in saved:
                continue
            doc=json.loads(p.read_bytes())['value']
            drafts.append(dict(id=p.stem,title=doc['title'],date=doc['date'],started=doc['started'],count=len(doc['minutes'])))
        return sorted(drafts,key=lambda m:m['started'],reverse=True)

    def finish(self,who,live,board):
        # Item events are append-only. Compare identities, never the editable business date.
        rows=[]
        for item in sorted(board['issues'],key=lambda t:t['no']):
            added=[e for e in reversed(item['events']) if e['id'] not in live['before']]
            if not added:
                continue
            updates=[e for e in added if e['type']=='update']
            entries=[dict(id=e['id'],text=e['text'] or ('Photo attached.' if len(e.get('images',[]))==1
                     else str(len(e.get('images',[])))+' photos attached.')) for e in added]
            rows.append(dict(issue=item['id'],itemTitle=item['title'],status=item['status'],due=item['due'],
                             action=updates[-1]['action'] if updates else '',entries=entries))
        if not rows:
            return None
        now=datetime.now(TZ).isoformat(timespec='seconds')
        mid=live['id']
        doc=dict(id=mid,title='Team meeting minutes',date=live['started'][:10],
                 started=live['started'],ended=now,host=live['host'],minutes=rows)
        folder=self.reports(who)
        folder.mkdir(mode=0o700,parents=True,exist_ok=True)
        self.write(folder/(mid+'.json'),self.encode(dict(rev=uuid4().hex,value=doc)))
        return mid

    def report(self,who,mid,board):
        check(isinstance(mid,str) and re.fullmatch('[0-9a-f-]{36}',mid))
        path=self.reports(who)/(mid+'.json')
        check(not any(m['id']==mid for m in board['meetings']),409,'already_saved')
        check(path.is_file(),404,'missing')
        return path

    def path(self,who,key,board):
        check(who['role']=='manager' or (who['role']=='supplier' and key.startswith('reply-')),403,'forbidden')
        if key.startswith('minutes-'):
            return self.report(who,key[8:],board)
        if key not in ('review','new','notes'):
            m=re.fullmatch(r'(reply|item)-([a-zA-Z0-9_-]{1,80})',key)
            check(m)
            find_item(board,m[2])
        parts=(who['role'],who['username'].casefold(),bool(who.get('bootstrap')),key)
        return self.folder/(sha256(self.encode(parts)).hexdigest()+'.json')

    def read(self,who,key,board):
        p=self.path(who,key,board)
        row=json.loads(p.read_bytes()) if p.is_file() else dict(rev='',value=None)
        if key=='review' and row['value'] and any(m['id']==row['value'].get('id') for m in board['meetings']):
            row['value']=None
        return row

    def save(self,who,key,board,data):
        path=self.path(who,key,board)
        current=self.read(who,key,board)
        check(isinstance(data,dict) and 'value' in data)
        check(data.get('rev')==current['rev'],409,'draft_conflict')
        val=data['value']
        check(val is None or isinstance(val,dict))
        if key=='review' and val is not None:
            check(isinstance(val.get('id'),str) and re.fullmatch(r'[0-9a-f-]{36}',val['id']))
            check(not any(m['id']==val['id'] for m in board['meetings']),409,'draft_conflict')
        if key.startswith('minutes-'):
            # Only text is editable. Keep source IDs, dates and the status snapshot server-owned.
            doc=current['value']
            check(val and val.get('id')==doc['id'] and isinstance(val.get('minutes'),list))
            doc['title']=text(val.get('title'),140,True)
            check(len(val['minutes'])==len(doc['minutes']))
            for old,new in zip(doc['minutes'],val['minutes']):
                check(new['issue']==old['issue'] and isinstance(new['entries'],list) and len(new['entries'])==len(old['entries']))
                old['itemTitle']=text(new.get('itemTitle'),140,True)
                old['action']=text(new.get('action'),600,True)
                for a,b in zip(old['entries'],new['entries']):
                    check(a['id']==b['id'])
                    a['text']=text(b.get('text'),3000,True)
            val=doc
        next_row=dict(rev=uuid4().hex,value=val)
        raw=self.encode(next_row)
        check(len(raw)<=(LIMIT if key=='review' or key.startswith('minutes-') else 135000 if key=='notes' else 26000),413,'too_large')
        self.folder.mkdir(mode=0o700,exist_ok=True)
        self.write(path,raw)
        return dict(rev=next_row['rev'])
