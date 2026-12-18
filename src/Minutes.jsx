import React,{useEffect,useRef,useState} from 'react'
import {CalendarDays,Check,Clock3,FilePenLine,LockKeyhole,RotateCcw} from 'lucide-react'
import {api} from './auth.js'
import {createQueue} from './rewrites.js'
import {useDraft,DraftLabel} from './Drafts.jsx'
import {Button,Dialog,Message,Status,useLocale} from './ui.jsx'
import {Pictures} from './Photos.jsx'
import {dateLabel} from './model.js'
import {editReport,canPublish,needsEnglish,noteFields,reportRows,whenHosted} from './minutes.js'

const schedule=createQueue(body=>api('assist',body))

// A translation replaces the proposed minutes only. Edits win over late AI responses.
function EnglishField({field,label,disabled,change,heading=false}){
  const {tr}=useLocale()
  const {value,max}=field
  const [status,set]=useState('idle')
  const stop=useRef(null)
  const needs=needsEnglish(value)
  const translating=['queued','working'].includes(status)
  function cancel(){stop.current?.();stop.current=null}
  function translate(){
    cancel()
    if(!needs||value.length>1800||disabled)return
    stop.current=schedule(value,r=>{
      if(r.phase==='ready'&&r.text.length<=max&&!needsEnglish(r.text)){
        set('idle')
        change(field,r.text)
      }else set(r.phase==='ready'?'error':r.phase)
    })
  }
  useEffect(()=>{translate();return cancel},[])
  return <div className={'reportField'+(needs?' untranslated':'')}>
    <label>
      <span>{label}</span>
      <textarea aria-label={label} className={heading?'reportHeading':''} rows={heading?1:Math.min(8,Math.max(2,Math.ceil(value.length/75)))}
        maxLength={max} value={value} disabled={disabled} onChange={e=>{cancel();set('idle');change(field,e.target.value)}}/>
    </label>
    {needs&&<div className="actions"><small role="status">{translating?tr('Preparing English…','英文整理中…'):
      tr('Enter English or retry the translation.','請改用英文或重試翻譯。')}</small>
      {translating?<Button kind="link" onClick={()=>{cancel();set('idle')}}>{tr('Cancel','取消')}</Button>:
        value.length<=1800&&<Button kind="link" icon={RotateCcw} onClick={translate}>{tr('Translate','翻譯')}</Button>}</div>}
  </div>
}

export function PendingMinutes({open,paused,count}){
  const {tr,lang}=useLocale()
  const [items,set]=useState([])
  const [error,warn]=useState(false)
  useEffect(()=>{
    if(paused)return
    let active=true
    api('minutes').then(list=>{if(active){set(list);warn(false)}}).catch(()=>{if(active)warn(true)})
    return ()=>{active=false}
  },[paused,count])
  if(error)return <Message error>{tr('Unable to load your private minutes. Reopen Meetings to retry.','未能載入私人會議草稿，請重開會議頁。')}</Message>
  if(!items.length)return null
  return <div className="pendingReports">
    <strong><LockKeyhole size={14}/>{tr('Your drafts','你的草稿')}</strong>
    {items.map(m=><button key={m.id} onClick={()=>open('minutes',m.id)}><FilePenLine size={17}/><span>{m.title||tr('Review minutes','核對會議紀錄')}
      <small>{dateLabel(m.date,lang,true)} · {m.started.slice(11,16)} · {m.count} {m.count===1?tr('item','項'):tr('items','項')}</small></span></button>)}
  </div>
}

export function Minutes({id,board,commit,close,busy}){
  const {tr,lang}=useLocale()
  const current=useRef(null)
  const [doc,show]=useState(null)
  const [saving,lock]=useState(false)
  const draft=useDraft('minutes-'+id,value=>{current.current=value;show(value)})
  const disabled=saving||busy||draft.state==='conflict'
  function write(next){
    current.current=next
    show(next)
    draft.change(next)
  }
  function change(field,value){
    write(editReport(current.current,field,value))
  }
  async function later(){
    if(saving||busy)return
    if(!doc||draft.state==='conflict'||await draft.flush())close()
  }
  async function publish(){
    if(disabled||!canPublish(current.current))return
    lock(true)
    try{
      if(await draft.flush())await commit('minutes',{confirmed:true,id,rev:draft.rev()},'meetings')
    }finally{lock(false)}
  }
  const title=tr('Review meeting minutes','核對會議紀錄')
  if(!doc)return <Dialog large title={title} close={later}><div className="body"><DraftLabel draft={draft}/></div></Dialog>
  const rows=reportRows(board,doc)
  const fields=noteFields(doc)
  const incomplete=fields.filter(f=>needsEnglish(f.value)).length
  const notes=rows.flatMap(r=>r.lines)
  const replies=notes.filter(n=>n.source.type==='reply').length
  const fieldMap=new Map(fields.map(f=>[f.key,f]))
  const input=(key,name,heading=false)=><EnglishField key={key} field={fieldMap.get(key)} label={name}
    heading={heading} disabled={disabled} change={change}/>
  return <Dialog large title={title} close={later} className="reportDialog">
    <div className="body">
      <div className="reportTop"><span><LockKeyhole size={14}/>{tr('Only you can see this draft','目前只有你能看到草稿')}</span><DraftLabel draft={draft}/></div>
      <label className="field"><span>{tr('Meeting title','會議名稱')}</span>
        <input required maxLength={140} disabled={disabled} value={doc.title} onChange={e=>write({...current.current,title:e.target.value})}/></label>
      <div className="reportStats">
        <span><CalendarDays size={15}/>{dateLabel(doc.date,lang,true)}</span>
        <span><Clock3 size={15}/>{whenHosted(doc)}</span>
        <span>{tr('Hosted by ','主持人 ')}{doc.host}</span>
      </div>
      <p className="reportTotals">{tr('Items','項目')} {rows.length}　·　{tr('Replies','回覆')} {replies}　·　{tr('Updates','進度')} {notes.length-replies}</p>
      {rows.map(({t,e,lines},i)=><section className="reportSection" key={t.id}>
        <div className="rowBetween"><h3>#{t.no}</h3><div className="actions"><Status status={e.status}/>
          {e.due&&<small>{tr('Due ','期限 ')}{dateLabel(e.due,lang,true)}</small>}</div></div>
        {input('title-'+i,tr('Item title','項目名稱'),true)}
        {lines.map(({id,label,source})=><div key={id}>
          {input(id,label)}
          <Pictures event={source} item={t}/>
        </div>)}
        {input('action-'+i,tr('Next action (optional)','下一步行動（選填）'))}
        <details className="reportOriginal"><summary>{tr('Compare with original activity','比對原有回覆及進度')} ({lines.length})</summary>
          {lines.map(({id,label,source})=><div key={id}><strong>{label} · {source.date}</strong>
            <p className="multiline">{source.text||tr('Image attached','附有圖片')}</p>
            {source.action&&<p className="multiline">{source.action}</p>}</div>)}
        </details>
      </section>)}
      <p className="hint">{tr('Saving adds one record to Meetings. Replies, status and item history stay unchanged.','儲存後會新增一份會議紀錄，保留原有回覆、狀態及項目歷史。')}</p>
    </div>
    <div className="foot">
      {!canPublish(doc)&&<small>{incomplete?tr('Fields awaiting English','待翻譯欄位')+' · '+incomplete:tr('Check titles and English text.','請核對標題及英文內容。')}</small>}
      <Button disabled={saving||busy} onClick={later}>{tr('Review later','稍後核對')}</Button>
      <Button icon={Check} disabled={disabled||!canPublish(doc)} kind="primary" onClick={publish}>
        {saving?tr('Saving…','儲存中…'):tr('Confirm & save to Meetings','確認並存入會議紀錄')}</Button>
    </div>
  </Dialog>
}
