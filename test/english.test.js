import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createQueue} from '../src/rewrites.js'
import {aiPrompt,splitNotes} from '../src/notes.js'
import {sample} from '../src/sample.js'

test('numbered notes resolve immediately and do not need unrelated titles',()=>{
  const items=sample.issues
  const original='#101 The installation will take 3 weeks. | Check at site'
  const [draft]=splitNotes(items,original)
  assert.equal(draft.issue,items[0].id)
  assert.equal(draft.text,'The installation will take 3 weeks.')
  assert.equal(draft.action,'Check at site')
  assert.equal(draft.due,'')
  const prompt=aiPrompt(items,original,'2026-12-18')
  assert.ok(prompt.includes(items[0].title))
  assert.ok(!prompt.includes(items[1].title))
  assert.ok(aiPrompt(items,'No number','2026-12-18').includes(items[1].title))
})

test('discard late previews, queue one request at a time and keep source separate',async()=>{
  let unblock
  const calls=[],shown=[]
  const queue=createQueue(input=>{
    calls.push(input)
    if(input.mode==='cancel')return Promise.resolve({})
    return new Promise(resolve=>unblock=resolve)
  })
  const cancel=queue('測試',result=>shown.push(result))
  queue('New notes',result=>shown.push(result))
  assert.equal(calls.length,1)
  assert.equal(calls[0].notes,'測試')
  assert.deepEqual(Object.keys(calls[0]).sort(),['job','mode','notes'])
  assert.equal(shown[1].phase,'queued')
  cancel()
  assert.equal(calls[1].mode,'cancel')
  assert.equal(calls[1].job,calls[0].job)
  unblock({text:'Old'})
  await new Promise(r=>setImmediate(r))
  assert.equal(calls[2].notes,'New notes')
  unblock({text:'Edited'})
  await new Promise(r=>setImmediate(r))
  assert.deepEqual(shown.filter(s=>s.phase==='ready'),[{phase:'ready',text:'Edited'}])
})
