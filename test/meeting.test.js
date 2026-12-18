import {test} from 'node:test'
import assert from 'node:assert/strict'
import {sample} from '../src/sample.js'
import {readBoard,applyMeeting,filterReplies,appendReplies,replyFor,saveBoard,loadBoard,
  latestUpdate,addUpdate,listEntries,supplier,updateText,publishedOn,today,isDate} from '../src/model.js'
import {exampleNotes,parseAI,splitNotes,aiPrompt} from '../src/notes.js'

test('a blank backup starts with item 1',()=>{
  const board=readBoard(JSON.stringify({kind:sample.kind,issues:[],meetings:[]}))
  assert.match(aiPrompt(board.issues,'Ready','2026-12-01'),/"no":null/)
  assert.equal(splitNotes(board.issues,'Ready')[0].issue,'new')
  const first=addUpdate(board,null,{date:'2026-12-01',title:'Trial',text:'Ready',group:'General'})
  assert.equal(first.no,1)
  assert.equal(first.title,'Trial')
})

test('date fields reject impossible and partial dates',()=>{
  for(const day of ['','0000-01-01','2026-02-29','2026-04-31','2026-13-01','2026-1','17/12/2026'])assert.equal(isDate(day),false)
  for(const day of ['2024-02-29','2026-12-17'])assert.equal(isDate(day),true)
})
test('JSON backups retain image references and reject invalid image IDs',()=>{
  const data=structuredClone(sample),e=data.issues[0].events[0]
  e.text=''
  e.images=['a'.repeat(64),'b'.repeat(64)]
  assert.deepEqual(readBoard(JSON.stringify(data)).issues[0].events[0].images,e.images)
  for(const ids of [[],['../test'],['a'.repeat(64),'a'.repeat(64)]]){
    e.images=ids
    assert.throws(()=>readBoard(JSON.stringify(data)))
  }
})

test('restore and refuse invalid or ambiguous data',()=>{
  const old=JSON.stringify(sample)
  const board=readBoard(old)
  assert.deepEqual(board,sample)
  board.issues[1].id=board.issues[0].id
  assert.throws(()=>readBoard(JSON.stringify(board)))
  assert.throws(()=>readBoard('{"kind":"meeting-desk/1","issues":[]}'))
})
test('notes are drafts only until approved and never overwrite past history',()=>{
  const original=structuredClone(sample)
  const rows=splitNotes(sample.issues,exampleNotes)
  assert.deepEqual(rows.map(d=>d.issue),['sample-101','sample-102','sample-103'])
  assert.deepEqual(sample,original)
  const next=applyMeeting(sample,'Review','2026-12-16',rows)
  assert.equal(next.meetings.length,4)
  assert.equal(next.issues[0].events[0].action,'Book the weekend trial')
  assert.equal(next.issues[0].events[0].meeting,next.meetings[0].id)
  assert.equal(next.issues[2].due,sample.issues[2].due)
  assert.deepEqual(next.issues[0].events.slice(1),sample.issues[0].events)
  assert.deepEqual(readBoard(JSON.stringify(next)),next)
  assert.deepEqual(sample,original)
})
test('AI input: unknown numbers and invalid dates rejected, no status inferred',()=>{
  const rows=parseAI(sample.issues,JSON.stringify([{no:101,text:'Confirmed',owner:'Ops',action:'Check',status:'unclear'},{no:null,title:'Extra',text:'New follow-up'}]))
  const result=applyMeeting(sample,'Test','2026-12-16',rows)
  assert.equal(result.issues[0].no,113)
  assert.equal(result.issues[1].status,'In progress')
  assert.equal(result.issues[1].owner,sample.issues[0].owner)
  assert.ok(!('owner' in rows[0]))
  assert.doesNotMatch(aiPrompt(sample.issues,'','2026-12-16'),/owner/i)
  assert.throws(()=>parseAI(sample.issues,'[{"no":911,"text":"Unknown"}]'))
  assert.throws(()=>parseAI(sample.issues,'[{"no":101,"text":"A","due":"2026-02-31"}]'))
  assert.throws(()=>parseAI(sample.issues,'not JSON'))
  assert.equal(splitNotes(sample.issues,'#999 Unknown')[0].issue,'new')
})
test('batch accepts valid replies once and refuses incorrect identity and oversized text',()=>{
  const r=replyFor(sample.issues[0],'Review','收到')
  const data=[r,r,{...r,no:102},{...r,text:'A'.repeat(3001)}].map(x=>JSON.stringify(x))
  const {added,duplicate,invalid}=filterReplies(sample,[],data)
  assert.deepEqual([added.length,duplicate,invalid],[1,1,2])
  const next=appendReplies(sample,added)
  assert.equal(next.issues[0].events[0].text,'收到')
  assert.deepEqual(next.issues[0].events.slice(1),sample.issues[0].events)
  assert.deepEqual(readBoard(JSON.stringify(next)),next)
  assert.throws(()=>appendReplies(next,added))
})
test('workspace saved, refreshed and guarded against a stale tab',()=>{
  const store=new Map()
  Object.defineProperty(globalThis,'localStorage',{value:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},configurable:true})
  const next=applyMeeting(sample,'Review','2026-12-16',splitNotes(sample.issues,'#101 記錄測試'))
  saveBoard(next,sample)
  assert.deepEqual(loadBoard().board,next)
  assert.throws(()=>saveBoard(sample,sample),/stale/)
})
test('new and legacy notes, workspaces and manual items need no assignment',()=>{
  const legacy=structuredClone(sample)
  legacy.issues[0].owner='Former team'
  delete legacy.issues[1].owner
  legacy.meetings[0].title='Project / Vendor updates'
  const b=readBoard(JSON.stringify(legacy))
  assert.equal(b.issues[0].owner,'Former team')
  assert.equal(supplier(b),'Vendor')
  const item=addUpdate(b,null,{title:'Test',date:'2026-12-20',text:'New item',group:'General'})
  assert.equal(item.no,113)
  assert.equal(publishedOn(item),today())
  assert.equal(item.owner,'Vendor')
  assert.equal(item.status,'Pending')
  assert.equal(latestUpdate(item).text,'New item')
  const notes=splitNotes(b.issues,'項目 #101 測試 | 核對\n#102 Update | Old team | Follow up')
  assert.deepEqual(notes.map(r=>r.action),['核對','Follow up'])
  assert.deepEqual(notes.map(r=>r.issue),['sample-101','sample-102'])
  const next=applyMeeting(b,'Review','2026-12-20',notes)
  assert.equal(next.issues[0].owner,'Former team')
  assert.deepEqual(readBoard(JSON.stringify(next)),next)
})
test('replies and older dates do not replace a formal update, status, action or deadline',()=>{
  const t=sample.issues[0]
  const note={issue:t.id,date:'2026-12-01',title:'Different',group:'A&A',text:'Earlier',status:'Done',due:'2026-12-02',action:'Historical'}
  const old=applyMeeting(sample,'Earlier meeting',note.date,[note]).issues[0]
  const manual=addUpdate(sample,t,note)
  const r=replyFor(t,'Contact','Acknowledged')
  const reply=appendReplies(sample,[{...r,date:'2026-12-31'}]).issues[0]
  for(const updated of [old,manual,reply]){
    assert.deepEqual({...updated,events:updated.events.slice(1)},t)
    assert.equal(latestUpdate(updated),t.events[0])
  }
  const first=addUpdate(sample,t,{...note,date:t.events[0].date})
  assert.equal(first.status,'Done')
  assert.equal(latestUpdate(first).text,'Earlier')
  assert.equal(latestUpdate({events:[reply.events[0]]}),null)
})
test('sorting respects date then number, missing entries last, no mutation',()=>{
  const rows=[sample.issues[1],sample.issues[5],sample.issues[0],{no:10,events:[]}]
  const numbers=order=>listEntries(rows,order).map(({t})=>t.no)
  assert.deepEqual(numbers('newest'),[101,102,106,10])
  assert.deepEqual(numbers('oldest'),[106,101,102,10])
  assert.deepEqual(numbers('number'),[10,101,102,106])
  assert.equal(rows[0].no,102)
})
test('separate original worksheet annotations from dated progress only in the summary',()=>{
  const text='Result\n\nA second paragraph\n\nVendor action\nTest\n\nOriginal item #5  /  Open date 2026-01-10\n\n[Undated Excel note, row 4]\nDone'
  const e={text,by:'Pending Items / 11',type:'update'}
  const item={events:[e]}
  assert.equal(publishedOn(item),'2026-01-10')
  assert.equal(publishedOn({events:[{...e,type:'reply'}]}),'')
  assert.equal(publishedOn({...item,published:'2026-10-20'}),'2026-10-20')
  assert.equal(updateText(e),'Result\n\nA second paragraph')
  assert.equal(updateText({...e,by:'Update'}),text)
  assert.equal(updateText({...e,type:'reply'}),text)
  assert.equal(updateText({...e,text:')\n\n[Undated Excel note, row 4]\nDone'}),'')
  assert.equal(e.text,text)
})
