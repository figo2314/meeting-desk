import {latestUpdate,byDate,updateText,today,uid,isDate,states} from './model.js'

export const pendingReplies=t=>t.events.filter(e=>e.type==='reply'&&e.reviewed==='')
export const daysBetween=(start,end)=>isDate(start)&&isDate(end)?Math.round((Date.parse(end)-Date.parse(start))/86400000):null
export function flags(t,now=today()){
  const e=latestUpdate(t)
  const open=t.status!=='Done'
  const unread=pendingReplies(t)
  const lastReply=t.events.find(r=>r.type==='reply'&&r.origin==='supplier')
  const late=open?Math.max(0,daysBetween(t.due,now)||0):0
  const age=open?daysBetween(e?.date,now):null
  return {review:unread.length>0,overdue:late>0,stale:age>=14,late,age,
    count:unread.length,activity:unread[0]?.date||lastReply?.date||'',newest:unread[0]}
}
export function ranked(issues,now=today()){
  return issues.map(t=>({t,f:flags(t,now)})).sort(({t:a,f:x},{t:b,f:y})=>
    Number(y.review)-Number(x.review)||(x.review?y.activity.localeCompare(x.activity):0)||
    y.late-x.late||Number(y.stale)-Number(x.stale)||(x.stale?y.age-x.age:0)||
    (latestUpdate(b)?.date||'').localeCompare(latestUpdate(a)?.date||'')||a.no-b.no)
}
export const agenda=(issues,now)=>ranked(issues,now).filter(({t})=>t.status!=='Done').map(({t})=>({t,e:latestUpdate(t)}))
export const source=t=>({base:t.events[0].id,waiting:pendingReplies(t).map(r=>r.id)})
export function outdated(t,row){
  if(!row)return false
  const {base,waiting}=source(t)
  return row.base!==base||JSON.stringify(row.waiting)!==JSON.stringify(waiting)
}
export function fresh(t){
  const info=source(t)
  return {...info,ack:[...info.waiting],text:pendingReplies(t).map(r=>r.text).filter(Boolean).join('\n').slice(0,3000),
    notes:'',action:t.action,status:t.status,due:t.due,confirmed:false}
}
export const newReview=()=>({id:uid(),title:'Team follow-up',date:today(),rows:{},current:''})
export function checkedRows(session,issues) {
  return issues.flatMap(t=>{
    const r=session.rows[t.id]
    if(!r?.confirmed)return []
    const {text,action,due,status,base,ack,waiting}=r
    if(outdated(t,r)||!text.trim()||!states.includes(status)||(due&&!isDate(due))||session.date<latestUpdate(t)?.date)
      throw new Error('changed')
    return [{issue:t.id,text:text.trim(),action:action.trim(),due,status,base,ack,waiting}]
  })
}
export function timeline(t){
  return t.events.slice().sort(byDate).map(e=>({...e,summary:updateText(e)}))
}
