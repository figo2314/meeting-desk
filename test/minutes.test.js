import {test} from 'node:test'
import assert from 'node:assert/strict'
import {sample} from '../src/sample.js'
import {readBoard} from '../src/model.js'
import {records} from '../src/reports.js'
import {reportRows,noteFields,canPublish,editReport} from '../src/minutes.js'

const board=structuredClone(sample)
const t=board.issues[0],update=t.events[0]
const reply={id:'reply-a',date:'2026-12-18',text:'原文',type:'reply',by:'Site (PARTNER)',origin:'supplier',reviewed:''}
t.events.unshift(reply)
const doc={id:'a1',title:'Meeting minutes',date:'2026-12-18',host:'Sample',started:'2026-12-18T09:00:00+08:00',ended:'2026-12-18T10:00:00+08:00',
  minutes:[{issue:t.id,itemTitle:t.title,status:t.status,due:t.due,action:'Verify photos',entries:[{id:update.id,text:'Test completed.'},{id:reply.id,text:reply.text}]}]}
board.meetings.unshift(doc)

test('review changes the English draft only and preserves original replies',()=>{
  const fields=noteFields(doc)
  const f=fields.find(i=>i.key===reply.id)
  assert.equal(canPublish(doc),false)
  const next=editReport(doc,f,'Photos outstanding.')
  assert.equal(canPublish(next),true)
  assert.equal(doc.minutes[0].entries[1].text,'原文')
  assert.equal(canPublish(editReport(next,f,'')),false)
  const rows=reportRows(board,next)
  assert.equal(rows.length,1)
  assert.equal(rows[0].lines[1].source.text,'原文')
  const data=records(rows,false,'en',s=>s)
  assert.match(data[0].progress,/Update .*Test completed\..*Reply .*PARTNER.*Photos outstanding\./s)
  assert.equal(data[0].action,'Verify photos')
})

test('backups preserve hosted minutes and reject orphaned sources',()=>{
  const snapshot=structuredClone(board)
  snapshot.meetings[0].minutes[0].entries[1].text='Photos outstanding.'
  const restored=readBoard(JSON.stringify(snapshot))
  assert.deepEqual(restored.meetings[0],snapshot.meetings[0])
  snapshot.meetings[0].minutes[0].entries[1].id='missing'
  assert.throws(()=>readBoard(JSON.stringify(snapshot)))
})
