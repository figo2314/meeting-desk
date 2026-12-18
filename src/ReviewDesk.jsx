import React,{useState,useRef,useContext} from 'react'
import {confirmFlight,useRail,Count} from './Motion.jsx'
import {ArrowLeft,ArrowRight,CalendarDays,Check,CheckCheck,ChevronDown,ClipboardList,Clock3,FileCheck2,FileText,LoaderCircle,MessageSquare,RotateCcw,Sparkles,X} from 'lucide-react'
import {Button,Field,IconButton,Message,Select,Status,Sync,useLocale} from './ui.jsx'
import {useDraft,DraftLabel} from './Drafts.jsx'
import {DateField} from './DateField.jsx'
import {Pictures} from './Photos.jsx'
import {api} from './auth.js'
import {byDate,dateLabel,latestUpdate,publishedOn,states,updateText,isDate} from './model.js'
import {checkedRows,fresh,newReview,outdated,pendingReplies,ranked,source} from './review.js'

export function Reason({f}){
  const {tr}=useLocale()
  if(f.review)return <span className="reason newReply"><MessageSquare size={13}/>{tr(f.count===1?'New reply':f.count+' replies',f.count+' 則待確認')}</span>
  if(f.overdue)return <span className="reason late"><Clock3 size={13}/>{tr(f.late+'d overdue','逾期 '+f.late+' 天')}</span>
  if(f.stale)return <span className="reason"><Clock3 size={13}/>{tr(f.age+'d since update',f.age+' 天未更新')}</span>
  return null
}

function Evidence({item,row,edit}){
  const {lang,tr}=useLocale()
  const latest=latestUpdate(item)
  const pending=pendingReplies(item)
  const other=item.events.slice().sort(byDate).find(e=>e.type==='reply'&&e.origin==='supplier'&&e.reviewed)
  return <div className="evidence">
    <div className="evidenceLine"><div className="actions"><strong>{tr('Last lead update','主辦方上次更新')}</strong><time>{dateLabel(latest?.date,lang,true)}</time></div>
      <p className="multiline">{updateText(latest)||tr(latest?.images?.length?'Image attached':'No recorded progress',latest?.images?.length?'附有圖片':'尚無進度')}</p>
      <Pictures event={latest} item={item}/>
      {item.action&&<p className="previousAction">{tr('Next action · ','下一步 · ')}{item.action}</p>}
    </div>
    {(pending.length?pending:other?[other]:[]).map(r=><div key={r.id} className="evidenceLine replyEvidence">
      <div className="rowBetween"><div className="actions"><strong>{r.by}</strong><time>{dateLabel(r.date,lang,true)}</time></div>
        {!r.reviewed?<label className="includeReply"><input type="checkbox" checked={row.ack.includes(r.id)} onChange={e=>edit({ack:e.target.checked?[...row.ack,r.id]:row.ack.filter(id=>id!==r.id)})}/>{tr('Confirm with minutes','發布時確認')}</label>:<small>{tr('Previously confirmed','已確認')}</small>}</div>
      {r.text&&<p className="multiline">{r.text}</p>}<Pictures event={r} item={item}/>
    </div>)}
    {!pending.length&&!other&&<div className="evidenceLine replyEvidence"><span className="hint">{tr('No partner replies yet','尚無協作方回覆')}</span></div>}
  </div>
}

function Assistant({item,row,edit,locked}){
  const {tr}=useLocale()
  const [working,set]=useState(false)
  const [result,suggest]=useState(null)
  const [error,warn]=useState('')
  const [expanded,expand]=useState(!!row.notes)
  const haveText=pendingReplies(item).some(e=>e.text.trim())
  async function run(){
    if(working||locked)return
    if(!haveText&&!row.notes.trim()){expand(true);warn(tr('Enter your discussion notes first.','請先輸入討論筆記。'));return}
    set(true);warn('');suggest(null)
    try{
      const response=await api('assist',{issue:item.id,notes:row.notes})
      suggest(response)
    }catch(e){
      warn(e.code==='ai_busy'?tr('Another draft is in progress. Try again shortly.','正在整理另一份草稿，請稍後再試。'):
        e.code==='shorten'||e.code==='no_notes'?tr('Enter a shorter summary in meeting notes.','請輸入較短的會議筆記。'):
        tr('AI could not prepare a draft. You can retry or edit the update directly.','AI 未能產生草稿，可以重試或直接編寫進度。'))
    }finally{set(false)}
  }
  return <div className="assistantBar">
    <div className="rowBetween">
      <Button icon={FileText} className="toggleNotes" kind="link" aria-expanded={expanded} onClick={()=>expand(!expanded)}>{tr('Discussion notes','討論筆記')}<ChevronDown size={14}/></Button>
      <Button icon={working?LoaderCircle:Sparkles} disabled={working||locked} className="askDesk" onClick={run}>{working?tr('Drafting…','整理中…'):tr('Draft with AI','用 AI 整理')}</Button>
    </div>
    {expanded&&<Field label={tr('Private notes · English or Chinese','私人筆記 · 中英文皆可')}><textarea maxLength={1800} disabled={working} rows={3} placeholder={tr('What did you agree on?','這次會議作了甚麼決定？')} value={row.notes} onChange={e=>{edit({notes:e.target.value});suggest(null);warn('')}}/></Field>}
    {(expanded||working)&&<small>{tr('AI runs on this VPS. Uses notes or the latest pending reply with recent progress. Text only.','AI 在本機 VPS 運行，參考近期進度及筆記或最新待確認回覆。只讀文字。')}</small>}
    <Message error>{error}</Message>
    {result&&<div className="proposal">
      <strong><Sparkles size={15}/>{tr('AI draft · check against the source','AI 草稿 · 請核對原文')}</strong>
      <p>{result.text}</p>
      {result.action&&<p>{tr('Next action · ','下一步 · ')}{result.action}</p>}
      <div className="actions"><Button kind="primary" disabled={locked} onClick={()=>{edit({text:result.text,action:result.action||row.action});suggest(null)}}>{tr('Use draft','採用草稿')}</Button><Button onClick={()=>suggest(null)}>{tr('Dismiss','略過')}</Button></div>
    </div>}
  </div>
}

function restoreReview(value){
  if(!value?.id||!value.rows||typeof value.title!=='string'||typeof value.date!=='string')return newReview()
  return {...value,rows:Object.fromEntries(Object.entries(value.rows).filter(([,r])=>r&&Array.isArray(r.ack)&&Array.isArray(r.waiting)&&states.includes(r.status)&&['date','notes','action','text','due','base'].slice(1).every(k=>typeof r[k]==='string')))}
}

export function ReviewDesk({board,commit,leave,busy,refresh}){
  const {tr,lang,label}=useLocale()
  const [data,update]=useState(newReview)
  const [minutes,show]=useState(false)
  const [warning,warn]=useState('')
  const [posting,lock]=useState(false)
  const {error}=useContext(Sync)
  const draft=useDraft('review',v=>update(restoreReview(v)))
  const form=useRef(null)
  const stage=useRef(null)
  const locked=posting||busy
  const entries=ranked(board.issues).filter(({t,f})=>t.status!=='Done'||f.review||data.rows[t.id])
  const items=entries.map(({t})=>t)
  const item=items.find(t=>t.id===data.current)||items.find(t=>!data.rows[t.id]?.confirmed)||items[0]
  const approved=items.filter(t=>data.rows[t.id]?.confirmed)
  const rail=useRail(minutes?null:item?.id,draft.locked)
  const row=item&&(data.rows[item.id]||fresh(item))
  const dirty=t=>outdated(t,data.rows[t.id])||data.date<latestUpdate(t)?.date
  const blocked=approved.some(dirty)
  const already=board.meetings.some(m=>m.id===data.id)
  function change(patch){
    if(locked)return
    const next={...data,...patch}
    update(next);draft.change(next);warn('')
  }
  function jump(id){
    change({current:id})
    show(false)
    if(stage.current&&stage.current.getBoundingClientRect().top<0)stage.current.scrollIntoView({block:'start'})
  }
  function edit(patch){
    const selected={...row,confirmed:false,...patch}
    change({current:item.id,rows:{...data.rows,[item.id]:selected}})
  }
  function advance(confirm){
    if(locked)return
    if(confirm&&(!form.current.reportValidity()||dirty(item)))return
    if(confirm&&!row.text.trim()){warn(tr('Enter a meeting update.','請填寫會議進度。'));return}
    const index=items.indexOf(item)
    const next=items.slice(index+1).concat(items.slice(0,index)).find(t=>!data.rows[t.id]?.confirmed)
    const rows=confirm?{...data.rows,[item.id]:{...row,confirmed:true}}:data.rows
    const finish=!next||row.confirmed
    if(confirm&&!row.confirmed)confirmFlight(form.current.querySelector('[type=submit]'))
    change({rows,current:finish?item.id:next.id})
    show(finish)
    if(stage.current?.getBoundingClientRect().top<0)stage.current.scrollIntoView({block:'start'})
  }
  function unconfirm(t){
    change({rows:{...data.rows,[t.id]:{...data.rows[t.id],confirmed:false}}})
  }
  async function publish(){
    if(locked||blocked||!approved.length||!isDate(data.date)||!data.title.trim())return
    lock(true);warn('')
    try{
      const rows=checkedRows(data,items)
      if(!await draft.flush())return
      const ok=await commit('meeting',{review:data.id,draftRev:draft.rev(),title:data.title,date:data.date,rows},'meetings')
      if(!ok)await refresh()
    }catch{warn(tr('Check the dates and new replies before publishing.','請核對日期及最新回覆再發布。'))}
    finally{lock(false)}
  }
  if(draft.locked)return <div className="panel body"><DraftLabel draft={draft}/></div>
  if(already)return <div className="panel body stack">{tr('These minutes have already been published.','這份會議紀錄已發布。')}<Button onClick={leave}>{tr('Back to items','返回清單')}</Button></div>
  const reviewWarning=tr('Check new activity or the meeting date before publishing.','發布前請核對最新動態或會議日期。')
  const minutesLabel=<span>{tr('Minutes','會議紀錄')} (<Count value={approved.length}/>)</span>
  return <main className="reviewDesk">
    <div className="pageTitle">
      <div className="pageHeading"><IconButton icon={ArrowLeft} label={tr('Back to items','返回清單')} disabled={locked} onClick={leave}/><h1>{tr('Meeting mode','會議模式')}</h1></div>
      <DraftLabel draft={draft}/>
    </div>
    <div className="panel deskSplit">
      <aside className="agendaRail">
        <div className="agendaHead">
          <div><h2>{tr('Meeting agenda','會議議程')}</h2><time>{dateLabel(data.date,lang,true)}</time></div>
          <Button className="minuteSwitch" icon={minutes?ClipboardList:FileCheck2} disabled={locked} onClick={()=>{show(!minutes);warn('')}}>{minutes?tr('Review items','逐項核對'):minutesLabel}</Button>
          <div className="reviewMeter"><div style={{transform:'scaleX('+approved.length/Math.max(1,items.length)+')'}}/></div>
          <small>{tr(approved.length+' of '+items.length+' confirmed','已確認 '+approved.length+' / '+items.length+' 項')}</small>
        </div>
        <div className="agendaButtons" ref={rail}>
          {entries.map(({t,f})=>{
            const ok=data.rows[t.id]?.confirmed
            return <button key={t.id} disabled={locked} className="agendaEntry" aria-current={!minutes&&item===t?'step':undefined} onClick={()=>jump(t.id)}>
              <span className="rowBetween"><span>#{t.no}</span>
              {dirty(t)?<span className="reason late">{tr('Check changes','核對變更')}</span>:ok?<span className="reason newReply"><Check size={14}/>{tr('Confirmed','已確認')}</span>:<Reason f={f}/>}</span>
              <strong>{t.title}</strong>
            </button>})}
        </div>
        {items.length>0&&<div className="agendaPicker"><Select aria-label={tr('Agenda item','議程項目')} disabled={locked} value={minutes?'':item.id} onChange={e=>jump(e.target.value)}>
          {minutes&&<option value="" disabled>{tr('Choose an item','選擇項目')}</option>}
          {items.map(t=><option key={t.id} value={t.id}>{data.rows[t.id]?.confirmed?'✓ ':''}#{t.no} {t.title}</option>)}
        </Select></div>}
      </aside>
      <section ref={stage} className="deskStage">
        <Message error>{warning||error}</Message>
        {minutes?<div className="minutesReview">
          <h2>{tr('Review minutes','核對會議紀錄')}</h2>
          <div className="meetingFields">
            <Field label={tr('Meeting title','會議名稱')}><input required disabled={locked} maxLength={140} value={data.title} onChange={e=>change({title:e.target.value})}/></Field>
            <DateField required disabled={locked} label={tr('Meeting date','會議日期')} value={data.date} onChange={date=>change({date})}/>
          </div>
          <p className="hint">{tr('Only confirmed updates and checked replies will be published. Private notes stay out of the minutes.','只發布已確認的進度並確認已勾選的回覆。私人筆記不會加入紀錄。')}</p>
          {approved.map(t=>{
            const r=data.rows[t.id]
            return <article className="reviewRecord" key={t.id}>
              <div className="rowBetween"><h3>#{t.no} {t.title}</h3><Status status={r.status}/></div>
              {dirty(t)&&<Message error>{reviewWarning}</Message>}
              <p className="multiline">{r.text}</p>
              {r.action&&<p>{tr('Next action · ','下一步 · ')}{r.action}</p>}
              <div className="rowBetween"><small>{r.due?tr('Due ','期限 ')+dateLabel(r.due,lang,true):tr('No due date','無期限')}{r.ack.length>0?' · '+tr('Replies to confirm ','將確認回覆 ')+r.ack.length:''}</small>
                <div className="actions"><Button kind="link" disabled={locked} onClick={()=>jump(t.id)}>{tr('Edit','編輯')}</Button><IconButton icon={X} disabled={locked} onClick={()=>unconfirm(t)} label={tr('Remove from minutes #','移出會議紀錄 #')+t.no}/></div>
              </div>
            </article>})}
          {!approved.length&&<div className="empty compact">{tr('No confirmed items yet.','尚未確認任何項目。')}</div>}
          <div className="deskActions"><Button disabled={locked||!items.length} onClick={()=>jump((items.find(t=>!data.rows[t.id]?.confirmed)||item).id)}>{tr('Continue review','繼續核對')}</Button>
            <Button kind="primary" icon={CheckCheck} disabled={locked||!data.title.trim()||!isDate(data.date)||!approved.length||blocked||draft.state==='conflict'} onClick={publish}>{locked?tr('Publishing…','發布中…'):tr('Publish minutes','發布會議紀錄')}</Button>
          </div>
          <Message error>{blocked?reviewWarning:warning||error}</Message>
        </div>:!item?<div className="empty">{tr('No open items','目前沒有待跟進項目')}</div>:
        <form key={item.id} onSubmit={e=>{e.preventDefault();advance(true)}} ref={form}>
          <div className="rowBetween deskTitle"><h2><span>#{item.no}</span> {item.title}</h2>
            <Select value={row.status} aria-label={tr('Status','狀態')} onChange={e=>edit({status:e.target.value})}>{states.map(s=><option key={s} value={s}>{label(s)}</option>)}</Select>
          </div>
          <div className="agendaDates">
            <span>{tr('Published ','發布日期 ')}{dateLabel(publishedOn(item),lang,true)}</span>
            <span>{tr('Last updated ','最後更新 ')}{dateLabel(latestUpdate(item)?.date,lang,true)}</span>
            {item.due&&<span>{tr('Due ','期限 ')}{dateLabel(item.due,lang,true)}</span>}
          </div>
          <Evidence item={item} row={row} edit={edit}/>
          {outdated(item,row)&&<div className="recheck"><p>{tr('This item changed. Review the new information and revise your draft.','此項目有變更，請核對新資料及草稿。')}</p><Button icon={RotateCcw} onClick={()=>edit({...source(item),ack:row.ack.filter(id=>source(item).waiting.includes(id))})}>{tr('Reviewed changes','已核對變更')}</Button></div>}
          {data.date<latestUpdate(item)?.date&&<Message error>{tr('Choose a later date in Minutes. Use New meeting for a historical entry.','請在會議紀錄選擇較後的日期。補登舊進度請用新增會議。')}</Message>}
          <Assistant key={item.id+'-'+item.events[0].id} {...{item,row,edit}} locked={dirty(item)}/>
          <div className="meetingFields">
            <Field wide label={tr('Meeting update','本次進度')}><textarea required rows={3} maxLength={3000} value={row.text} onChange={e=>edit({text:e.target.value})} placeholder={tr('Record what was agreed…','記下本次議定事項…')}/></Field>
            <Field label={tr('Next action','下一步行動')}><input maxLength={600} value={row.action} onChange={e=>edit({action:e.target.value})}/></Field>
            <DateField label={tr('Due date','期限')} value={row.due} onChange={due=>edit({due})}/>
          </div>
          <div className="deskActions"><small>{tr('Private until published','發布前僅自己可見')}</small>
            <Button kind="ghost" onClick={()=>advance(false)}>{row.confirmed?tr('Minutes','會議紀錄'):tr('Skip','跳過')}</Button>
            <Button type="submit" kind="primary" disabled={dirty(item)}>{row.confirmed||approved.length===items.length-1?tr('Confirm & review','確認並核對'):tr('Confirm & next','確認並下一項')}<ArrowRight size={16}/></Button>
          </div>
        </form>}
      </section>
    </div>
  </main>
}
