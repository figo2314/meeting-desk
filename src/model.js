import { sample } from './sample.js'

export const states = ['Pending','In progress','Done']
export const groups = ['General','A&A']
export const key = 'meetingdesk/1/' + (globalThis.location?.pathname ?? 'local')
export const uid = () => crypto.randomUUID()
export const today = () => {
  const d = new Date()
  return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10)
}
export const byDate = (a,b) => b.date.localeCompare(a.date)
// New entries are prepended. On the same date the most recently saved update wins.
export function latestUpdate(item) {
  return item.events.reduce((last,e)=>e.type==='update'&&(!last||e.date>last.date)?e:last,null)
}
export const isEarlier=(item,date)=>Boolean(item&&date&&date<(latestUpdate(item)?.date||''))
export function listEntries(issues,order='newest') {
  return issues.map(t=>({t,e:latestUpdate(t)})).sort((a,b)=>{
    if(order==='number')return a.t.no-b.t.no
    if(!a.e||!b.e)return Number(!!b.e)-Number(!!a.e)||a.t.no-b.t.no
    return (order==='oldest'?-1:1)*byDate(a.e,b.e)||a.t.no-b.t.no
  })
}
// Use the imported series title only when it identifies a single supplier.
export function supplier(board) {
  const names=board.meetings.map(m=>m.title.match(/^.+? \/ (.{1,60}) updates$/i)?.[1].trim()).filter(Boolean)
  return new Set(names).size===1?names[0]:''
}
export const isDemo=board=>board.issues.some(t=>t.id.startsWith('sample-'))
export const sheetRow=e=>e?.type==='update'&&/^(?:Pending|Done|A&A) Items \/ \d+$/.test(e.by)
export function publishedOn(item) {
  if(item.published)return item.published
  // Use the source opening date, even when a dated note predates the formal item.
  for(const e of item.events){
    if(!sheetRow(e))continue
    const date=e.text.match(/^Original item #\d+  \/  Open date (\d{4}-\d{2}-\d{2})\s*$/m)?.[1]
    if(date){
      try{return validDate(date)}catch{continue}
    }
  }
  return ''
}
export function updateText(e) {
  if(!e)return ''
  if(!sheetRow(e))return e.text
  // Import annotations, source actions and undated notes remain in the original record.
  const text=e.text.split(/\r?\n\r?\n(?=Original item #\d+  \/  Open date |\[Undated Excel note, row \d+\]|[^\n]{1,60} action\r?\n)/,1)[0].trim()
  return /[\p{L}\p{N}]/u.test(text)?text:''
}
// Reuse only the four display formats, never cache item values.
const dateFormats=[]
export function dateLabel(date,lang,year=false){
  if(!date)return '—'
  const key=(lang==='zh'?2:0)+(year?1:0)
  const format=dateFormats[key]??=new Intl.DateTimeFormat(lang==='zh'?'zh-HK':'en-GB',
    {day:'numeric',month:'short',year:year?'numeric':undefined})
  const value=new Date(date+'T12:00:00')
  return Number.isNaN(+value)?'Invalid Date':format.format(value)
}
function requireValue(condition) {
  if (!condition) throw new Error('Invalid meeting record')
}
function field(value,max=140,optional=false) {
  requireValue(typeof value==='string' && value.length<=max && (optional||value.trim()))
  return value.trim()
}
export function isDate(date) {
  if(typeof date!=='string'||!/^\d{4}-\d\d-\d\d$/.test(date)||date.startsWith('0000'))return false
  const d=new Date(date+'T12:00:00Z')
  return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===date
}
function validDate(date) {
  requireValue(isDate(date))
  return date
}
function id(s) {
  requireValue(/^[a-zA-Z0-9_-]{1,80}$/.test(field(s,80)))
  return s
}
function status(s) {
  requireValue(states.includes(s))
  return s
}
function unique(array) {
  requireValue(new Set(array).size===array.length)
}
function no(n) {
  requireValue(Number.isSafeInteger(n)&&n>0&&n<10000000)
  return n
}
function common(e) {
  const images=e.images??[]
  requireValue(Array.isArray(images)&&images.length<=4&&images.every(k=>typeof k==='string'&&/^[0-9a-f]{64}$/.test(k)))
  unique(images)
  return {id:id(e.id),date:validDate(e.date),text:field(e.text,3000,images.length>0),by:field(e.by,60),...(images.length?{images}:{})}
}
export function readBoard(raw) {
  const obj = JSON.parse(raw)
  requireValue(obj.kind===sample.kind && Array.isArray(obj.issues) && Array.isArray(obj.meetings))
  requireValue(obj.issues.length<=1000 && obj.meetings.length<=2000)
  const meetings = obj.meetings.map(m=>({id:id(m.id),date:validDate(m.date),title:field(m.title)}))
  const ids = new Set(meetings.map(m=>m.id))
  requireValue(ids.size===meetings.length)
  const issues = obj.issues.map(t=>{
    requireValue(groups.includes(t.group)&&Array.isArray(t.events)&&t.events.length>0&&t.events.length<=2000)
    const events = t.events.map(e=>{
      const data=common(e)
      if(e.type==='reply') {
        const review=e.reviewed===undefined?{}:{reviewed:e.reviewed===''?'':validDate(e.reviewed),origin:e.origin==='manager'?'manager':'supplier',...(e.reviewedBy?{reviewedBy:field(e.reviewedBy,60)}:{})}
        return {...data,type:'reply',...review}
      }
      requireValue(e.type==='update'&&(!e.meeting||ids.has(e.meeting)))
      return {...data,type:'update',meeting:e.meeting||'',action:field(e.action,600,true),status:e.status===''?'':status(e.status),
        ...(e.due!==undefined?{due:e.due?validDate(e.due):''}:{}),
        ...(e.previousDue!==undefined?{previousDue:e.previousDue?validDate(e.previousDue):''}:{}),
        ...(e.itemTitle?{itemTitle:field(e.itemTitle)}:{})}
    })
    // Retain the legacy field for lossless backups and old workspace readers.
    return {id:id(t.id),no:no(t.no),title:field(t.title),...(t.published?{published:validDate(t.published)}:{}),owner:field(t.owner??'',60,true)||'—',action:field(t.action,600,true),
      status:status(t.status),group:t.group,due:t.due===''?'':validDate(t.due), events}
  })
  unique(issues.map(t=>t.id))
  unique(issues.map(t=>t.no))
  unique(issues.flatMap(t=>t.events.map(e=>e.id)))
  const sources=new Map(issues.map(t=>[t.id,new Set(t.events.map(e=>e.id))]))
  obj.meetings.forEach((m,i)=>{
    if(m.minutes===undefined)return
    requireValue(Array.isArray(m.minutes)&&m.minutes.length>0&&m.minutes.length<=issues.length)
    for(const stamp of [m.started,m.ended])requireValue(typeof stamp==='string'&&stamp.length<=32&&Number.isFinite(Date.parse(stamp)))
    const minutes=m.minutes.map(r=>{
      const set=sources.get(r.issue)
      requireValue(set&&Array.isArray(r.entries)&&r.entries.length&&r.entries.length<=set.size)
      const entries=r.entries.map(e=>{
        requireValue(set.has(e.id))
        return {id:e.id,text:field(e.text,3000)}
      })
      unique(entries.map(e=>e.id))
      return {issue:r.issue,itemTitle:field(r.itemTitle),status:status(r.status),due:r.due?validDate(r.due):'',
        action:field(r.action,600,true),entries}
    })
    unique(minutes.map(r=>r.issue))
    Object.assign(meetings[i],{minutes,host:field(m.host,60),started:m.started,ended:m.ended})
  })
  return {kind:sample.kind,issues,meetings}
}
export function loadBoard() {
  try {
    const prior=localStorage.getItem(key)
    return {board:prior?readBoard(prior):sample,ok:true}
  } catch {
    return {board:sample,ok:false}
  }
}
export function saveBoard(next,previous) {
  const raw=JSON.stringify(next)
  readBoard(raw)
  requireValue(new Blob([raw]).size<=4000000)
  const existing=localStorage.getItem(key)
  if(existing && JSON.stringify(readBoard(existing))!==JSON.stringify(readBoard(JSON.stringify(previous)))) throw new Error('stale')
  localStorage.setItem(key,raw)
}
export function replyFor(issue,by,text) {
  return {kind:'meeting-reply/1',issue:issue.id,no:issue.no,title:issue.title,id:uid(),date:today(),by:by.trim(),text:text.trim()}
}
export function readReply(raw,board) {
  const r=JSON.parse(raw)
  requireValue(r.kind==='meeting-reply/1')
  const item=board.issues.find(t=>t.id===id(r.issue) && t.no===no(r.no))
  if(!item) throw new Error('missing')
  return {...common(r),kind:r.kind,issue:item.id,no:item.no,title:item.title}
}
export function filterReplies(board,pending,raws) {
  const ids=new Set([...board.issues.flatMap(t=>t.events.map(e=>e.id)),...pending.map(r=>r.id)])
  const added=[]
  let duplicate=0, invalid=0
  for(const raw of raws){
    try{
      const r=readReply(raw,board)
      if(ids.has(r.id)) { duplicate++; continue }
      ids.add(r.id)
      added.push(r)
    }catch{ invalid++ }
  }
  return {added,duplicate,invalid}
}
export function appendReplies(board,list) {
  const batch=filterReplies(board,[],list.map(r=>JSON.stringify(r)))
  requireValue(batch.added.length===list.length && list.length>0)
  return {...board,issues:board.issues.map(t=>({
    ...t, events:[...batch.added.filter(r=>r.issue===t.id).map(r=>({...common(r),type:'reply'})),...t.events]
  }))}
}
export function addUpdate(board,item,row,meeting='') {
  const {date,text}=row
  const base=item||{id:uid(),no:Math.max(0,...board.issues.map(t=>t.no))+1,published:today(),owner:supplier(board)||'—',
    title:field(row.title),status:'Pending',action:'',due:'',group:'General',events:[]}
  const earlier=isEarlier(base,date)
  const action=field(row.action??'',600,true)
  const nextStatus=row.status?status(row.status):earlier?'':base.status
  const event={id:uid(),type:'update',meeting,by:meeting?'Meeting':'Update',date:validDate(date),
    text:field(text,3000),action,status:nextStatus}
  const events=[event,...base.events]
  if(earlier)return {...base,events}
  const due=row.due?validDate(row.due):''
  if(meeting)return {...base,events,status:nextStatus,action:action||base.action,due:due||base.due}
  requireValue(groups.includes(row.group))
  return {...base,events,status:nextStatus,action,due,title:field(row.title),group:row.group}
}
export function applyMeeting(board,title,date,rows) {
  const meeting={id:uid(),title:field(title),date:validDate(date)}
  requireValue(rows.length>0)
  const issues=board.issues.slice()
  for(const r of rows){
    const i=issues.findIndex(t=>t.id===r.issue)
    const create=r.issue==='new'
    requireValue(create || i>=0)
    const issue=addUpdate({...board,issues},issues[i],{...r,date},meeting.id)
    if(create) issues.unshift(issue)
    else issues[i]=issue
  }
  return {...board,issues,meetings:[meeting,...board.meetings]}
}
export function download(name,value,format='application/json'){
  const blob=value instanceof Blob?value:new Blob([typeof value==='string'?value:JSON.stringify(value,null,2)],{type:format+';charset=utf-8'})
  const href=URL.createObjectURL(blob)
  const a=document.createElement('a')
  a.href=href; a.download=name; a.click()
  setTimeout(()=>URL.revokeObjectURL(href),30000)
}
