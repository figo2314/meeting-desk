import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mergeLive,isCurrent} from '../src/live.js'

const base={revision:7,version:2,cursor:'7.1',liveRevision:1,role:'viewer',
  live:{id:'meeting',host:'LEAD',mine:false,issue:'a',agenda:['a','b']},
  board:{issues:[{id:'a'},{id:'b'}]}}
const move={kind:'live',version:2,revision:7,cursor:'7.4',liveRevision:4,
  live:{...base.live,issue:'b',agenda:['b','a']}}

test('late moves cannot undo a newer snapshot or change the local role',()=>{
  const next=mergeLive(base,{...move,role:'manager',board:{}})
  assert.equal(next.board,base.board)
  assert.deepEqual(next.live,move.live)
  assert.equal(next.role,'viewer')
  assert.equal(base.live.issue,'a')
  assert.ok(isCurrent(base,next))
  assert.ok(!isCurrent(next,base))
  assert.ok(!isCurrent({...base,revision:8},next))
  assert.ok(!isCurrent(base,null))
})

test('lost base, invalid agenda, different meeting or revision require a fresh read',()=>{
  for(const change of [{version:3},{cursor:'7.9'},{revision:8,cursor:'8.4'},{liveRevision:1,cursor:'7.1'}]){
    assert.equal(mergeLive(base,{...move,...change}),null)
  }
  for(const change of [{id:'other'},{mine:true},{host:'other'},{issue:'c'},{agenda:['a']},
    {agenda:['b','b']},{agenda:['c','b']}]){
    assert.equal(mergeLive(base,{...move,live:{...move.live,...change}}),null)
  }
  assert.equal(mergeLive(null,move),null)
  assert.equal(mergeLive({...base,live:null},move),null)
})
