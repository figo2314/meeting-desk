import {test} from 'node:test'
import assert from 'node:assert/strict'
import {dateLabel} from '../src/model.js'

test('date formatting stays identical for both meeting languages and year settings',()=>{
  for(const date of ['2024-02-29','2026-12-18','2027-01-01',''])for(const lang of ['zh','en'])for(const year of [true,false]){
    const expected=date?new Date(date+'T12:00:00').toLocaleDateString(lang==='zh'?'zh-HK':'en-GB',
      {day:'numeric',month:'short',year:year?'numeric':undefined}):'—'
    assert.equal(dateLabel(date,lang,year),expected)
  }
})
