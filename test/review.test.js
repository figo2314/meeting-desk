import {test} from 'node:test'
import assert from 'node:assert/strict'
import {strFromU8,unzipSync} from 'fflate'
import {ranked,flags,agenda,fresh,checkedRows,daysBetween,outdated,timeline} from '../src/review.js'
import {excel,packPages,records} from '../src/reports.js'
import {sample} from '../src/sample.js'
import {readBoard} from '../src/model.js'

const date='2026-12-18'
const [a,b,c]=sample.issues
const msg={type:'reply',id:'reply1',text:'Recheck',reviewed:'',origin:'supplier',date,by:'QA'}
const open={...a,events:[msg,...a.events]}
test('Prioritize pending reviews, late deadlines, and old records without changing historical status',()=>{
  const old={...c,due:'',events:[{...c.events[0],date:'2026-12-04'}]}
  const done={...b,status:'Done'}
  assert.equal(daysBetween(old.events[0].date,date),14)
  assert.equal(flags(old,date).stale,true)
  assert.equal(flags(done,date).overdue,false)
  assert.equal(flags(done,date).stale,false)
  assert.deepEqual(ranked([c,open,old,b],date).map(r=>r.t),[open,b,old,c])
  assert.deepEqual(agenda([done,open],date).map(r=>r.t),[open])
  assert.equal(timeline(open)[0].id,'reply1')
})
test('only confirmed rows publish, changed replies or progress require re-review',()=>{
  const review={date,rows:{[open.id]:{...fresh(open),confirmed:true,notes:'private note'},[b.id]:fresh(b)}}
  const [entry]=checkedRows(review,[b,open])
  assert.equal(checkedRows(review,[b,open]).length,1)
  assert.equal(entry.text,'Recheck')
  assert.deepEqual(entry.ack,[msg.id])
  assert.ok(!('notes' in entry))
  assert.ok(outdated({...open,events:[{...msg,reviewed:date},...a.events]},review.rows[open.id]))
  assert.throws(()=>checkedRows(review,[{...open,events:[{...msg,id:'r2'},...open.events]}]))
})
test('Retain historical title, deadlines and inert spreadsheet text',async()=>{
  const data=structuredClone(sample)
  const event=data.issues[0].events[0]
  Object.assign(event,{itemTitle:'ABC 系統',due:date,previousDue:'2026-12-15',text:'=3+7 & <example>'})
  const t=readBoard(JSON.stringify(data)).issues[0]
  assert.equal(t.events[0].previousDue,'2026-12-15')
  const lines=records([{t,e:t.events[0]}],false,'en',x=>x)
  assert.equal(lines[0].title,'ABC 系統')
  assert.equal(lines[0].due,date)
  const file=excel({title:'Minutes',date,lines,lang:'en'})
  const archive=unzipSync(new Uint8Array(await file.arrayBuffer()))
  const sheet=strFromU8(archive['xl/worksheets/sheet1.xml'])
  assert.match(sheet,/ABC 系統/)
  assert.ok(sheet.includes('=3+7 &amp; &lt;example&gt;'))
  assert.ok(!sheet.includes('<f>'))
  assert.ok(sheet.includes('state="frozen"'))
  assert.ok(sheet.includes('autoFilter ref="A2:I3"'))
})
test('PDF page count and cross-reference offsets',async()=>{
  const pdf=await packPages([Uint8Array.of(255,10,0),Uint8Array.of(88,33)]).arrayBuffer()
  const raw=Buffer.from(pdf).toString('latin1')
  assert.equal(raw.slice(0,5),'%PDF-')
  assert.ok(raw.includes('/Count 2'))
  const pos=Number(raw.split('startxref')[1].trim().split('\n')[0])
  assert.equal(raw.slice(pos,pos+4),'xref')
  raw.slice(pos).split('\n').slice(3,11).forEach((row,i)=>assert.ok(raw.slice(Number(row.slice(0,10))).startsWith((i+1)+' 0 obj')))
})
