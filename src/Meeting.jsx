import {Polish} from './Polish.jsx'
import {DraftLabel,useDraft} from './Drafts.jsx'
import {DateField} from './DateField.jsx'
import React,{useState,useEffect,useRef} from 'react'
import {ArrowLeft,Check,ClipboardList,FilePenLine,Plus,Sparkles,Trash2} from 'lucide-react'
import {Button,CopyButton,Dialog,Field,IconButton,Message,Select,UpdateContext,useLocale} from './ui.jsx'
import {applyMeeting,isEarlier,supplier,states,today,uid} from './model.js'
import {aiPrompt,available,exampleNotes,parseAI,runLocalAI,splitNotes} from './notes.js'

export function Meeting({board,save,close,commit,busy:saving}){
  const {tr,label}=useLocale()
  const issues=board.issues.slice().sort((a,b)=>Number(a.status==='Done')-Number(b.status==='Done')||a.no-b.no)
  const vendor=supplier(board)
  const example=issues.length?'#'+issues[0].no:''
  const [date,setDate]=useState(today)
  const [title,setTitle]=useState(vendor?vendor+tr(' follow-up meeting',' 跟進會議'):tr('Weekly coordination meeting','每週協調會議'))
  const [notes,change]=useState('')
  const [aiText,paste]=useState('')
  const [showPrompt,expand]=useState(false)
  const [rows,review]=useState([])
  const [err,warn]=useState('')
  const [manualCopy,select]=useState('')
  const [local,enable]=useState(false)
  const [pending,busy]=useState(false)
  const [quick,fast]=useState(false)
  const [backConfirm,askBack]=useState(false)
  const draft=useDraft(commit?'notes':'',v=>{
    if(typeof v.title==='string'&&typeof v.date==='string'&&typeof v.notes==='string'){
      setTitle(v.title);setDate(v.date);change(v.notes)
      if(Array.isArray(v.rows))review(v.rows)
    }
  })
  useEffect(()=>{
    if(commit&&!draft.locked&&(notes||rows.length||draft.state==='saved'||draft.state==='saving')){
      draft.change({title,date,notes,rows})
    }
  },[title,date,notes,rows])
  const controller=useRef(null)
  const modalTop=useRef(null)
  const prompt=(!commit||showPrompt)?aiPrompt(issues,notes,date):''
  const reviewing=rows.length>0
  useEffect(()=>{ modalTop.current?.closest('dialog')?.scrollTo(0,0) },[reviewing])
  const blank=()=>({key:uid(),issue:'',title:'',text:'',action:'',status:'',due:''})
  useEffect(()=>{
    if(!commit||showPrompt)available().then(enable)
    return ()=>controller.current?.abort()
  },[showPrompt])
  async function prepare(mode){
    warn('')
    fast(mode==='quick')
    if(!modalTop.current.reportValidity())return
    if(mode!=='ai'&&pending){controller.current?.abort();busy(false)}
    if(mode==='manual'){review([blank()]);return}
    try{
      let result
      if(mode==='ai'){
        busy(true)
        controller.current=new AbortController()
        const request=controller.current
        const timeout=setTimeout(()=>request.abort(),20000)
        try{
          result=await runLocalAI(issues,prompt,request.signal)
          if(request.signal.aborted||controller.current!==request)return
        }finally{clearTimeout(timeout)}
      }else result=['split','quick'].includes(mode)?splitNotes(issues,notes):parseAI(issues,aiText)
      review(result.map(r=>({...r,key:uid()})))
    }catch{
      if(mode==='ai'&&controller.current?.signal.aborted)return warn(tr('Browser AI stopped. Your original notes are unchanged.','瀏覽器 AI 已停止，原文已保留。'))
      warn(['split','quick'].includes(mode)?tr('Use 1–40 nonempty lines, with an update on each.','請填寫 1 至 40 行，每行附上進度。'):tr('Unable to read the results. Check the JSON, item numbers and dates, or split your notes by line.','未能讀取結果，請核對 JSON、項目編號和日期，或改用逐行整理。'))
    }finally{busy(false)}
  }
  function edit(key,patch){review(rows.map(r=>r.key===key?{...r,...patch}:r))}
  function submit(e){
    e.preventDefault()
    if(!reviewing || backConfirm || e.nativeEvent.submitter?.name!=='approve') return
    try {
      if(commit)return commit('meeting',{title,date,rows},'meetings',draft.clear)
      const next=applyMeeting(board,title,date,rows)
      if(!save(next,undefined,'meetings'))warn(tr('Could not save. Check your browser storage.','無法儲存，請檢查瀏覽器儲存空間。'))
    }catch{warn(tr('Check the meeting title, item, update and dates.','請核對會議名稱、項目、進度及日期。'))}
  }
  if(draft.locked)return <Dialog title={tr('New meeting','新增會議')} close={close}><div className="body"><DraftLabel draft={draft}/></div></Dialog>
  return <Dialog draft={commit?draft:null} large dirty={Boolean(notes||aiText||reviewing)} close={close} title={reviewing?tr('Review updates','確認會議更新'):tr('New meeting','新增會議')}>
    <form ref={modalTop} onSubmit={submit}>
    <div className="body stack">
      {commit&&<DraftLabel draft={draft}/>}
      <div className="meetingMeta">
        <Field label={tr('Meeting title','會議名稱')}><input maxLength={140} required value={title} onChange={e=>setTitle(e.target.value)}/></Field>
        <DateField label={tr('Meeting date','會議日期')} required value={date} onChange={setDate}/>
      </div>
      {!reviewing?<><div>
        <div className="rowBetween formTitle"><label htmlFor="notes">{tr('Meeting notes','會議筆記')}</label>
          {!notes && issues.some(t=>t.id==='sample-101') && <Button kind="link" icon={FilePenLine} onClick={()=>change(exampleNotes)}>{tr('Try example','載入範例')}</Button>}</div>
        <textarea autoFocus id="notes" rows={6} maxLength={24000} value={notes} placeholder={tr('One update per line, e.g. '+example+' Updated drawings received | Check revision number','每行一筆，例如 '+example+' 已收到修訂圖紙 | 核對版號')} onChange={e=>{if(pending)controller.current?.abort();change(e.target.value);select('')}}/>
        <p className="hint">{issues.length?tr('Start with the item number. Add an optional next action after |.','開頭填入項目編號，下一步行動可寫在 | 之後。'):tr('Enter one new item per line. Add a title in the review step.','每行填入一個新項目，確認時再填寫標題。')}</p>
      </div>
      <div className="aiBox">
        <div className="rowBetween"><strong><Sparkles size={17}/>{tr('AI assistance','AI 協助整理')}</strong>
          {(commit||local)&&<Button kind="link" onClick={()=>expand(!showPrompt)}>{showPrompt?tr('Hide','收起'):tr('Use another AI','使用其他 AI')}</Button>}
        </div>
        {commit&&<div className="quickNotes">
          <Button icon={Sparkles} disabled={!notes.trim()} onClick={()=>prepare('quick')}>{tr('Draft with AI','用 AI 整理')}</Button>
          <p className="hint">{tr('Review each line now. English suggestions appear below your text.','立即核對每行原文，英文建議會顯示在下方。')}</p>
        </div>}
        {(!commit||showPrompt)&&(local?<Button icon={Sparkles} disabled={!notes.trim()||pending} onClick={()=>prepare('ai')}>{pending?tr('Drafting…','整理中…'):tr('Draft with browser AI (English)','用瀏覽器 AI 整理英文筆記')}</Button>:
          <p className="hint">{tr('On-device AI is unavailable. Copy the prompt to your approved AI and paste its JSON response below.','此瀏覽器未提供本機 AI。可複製提示詞給獲准使用的 AI，再貼回 JSON 結果。')}</p>)}
        {pending&&<Button kind="link" onClick={()=>{controller.current?.abort();busy(false)}}>{tr('Cancel','取消')}</Button>}
        {((!local&&!commit)||showPrompt)&&<>
          <div className="actions"><CopyButton value={notes.trim()?prompt:''} onFail={select}>{tr('Copy AI prompt','複製 AI 提示詞')}</CopyButton>
          <Button kind="link" onClick={()=>select(manualCopy?'':prompt)}>{manualCopy?tr('Close prompt','關閉提示詞'):tr('Preview prompt','預覽提示詞')}</Button></div>
          {manualCopy&&<textarea readOnly rows={5} value={prompt} onFocus={e=>e.target.select()} aria-label="AI prompt"/>}
          <textarea aria-label="AI JSON" rows={2} maxLength={80000} value={aiText} onChange={e=>paste(e.target.value)} placeholder={tr('Paste AI response (JSON)','貼上 AI 回傳的 JSON')}/>
          {aiText.trim()&&<Button disabled={pending} icon={Sparkles} onClick={()=>prepare('paste')}>{tr('Review AI draft','核對 AI 草稿')}</Button>}
        </>}
      </div></>:<>
        {notes&&<details><summary>{tr('Original notes','原始筆記')}</summary><p className="multiline">{notes}</p></details>}
        <p className="hint">{tr('Check every proposed update. Empty fields keep existing values. Only approved updates are saved.','逐項核對。未填欄位沿用原值。只會保存確認後的更新。')}</p>
        {rows.map((row,i)=>{
          const t=issues.find(t=>t.id===row.issue)
          const earlier=isEarlier(t,date)
          const set=name=>e=>edit(row.key,{[name]:e.target.value})
          return <div key={row.key} className="draft formGrid">
            <div className="rowBetween wide"><strong>{tr('Update ','更新 ')}{i+1}</strong>
              {rows.length>1&&<IconButton icon={Trash2} label={tr('Remove draft','移除此草稿')} onClick={()=>review(rows.filter(x=>x!==row))}/>}</div>
            <Field wide label={tr('Item','項目')}><Select required value={row.issue} onChange={set('issue')}>
              <option value="" disabled>{tr('Choose an item','選擇項目')}</option>
              <option value="new">{tr('Create a new item','建立新項目')}</option>
              {issues.map(t=><option key={t.id} value={t.id}>#{t.no} {t.title}</option>)}
            </Select></Field>
            {row.issue==='new'&&<Field wide label={tr('New item title','新項目名稱')}><input required maxLength={140} value={row.title} onChange={set('title')}/></Field>}
            <UpdateContext item={t} date={date}/>
            <Field wide label={tr('Meeting update','本次進度')}><textarea rows={2} maxLength={3000} required value={row.text} onChange={set('text')}/></Field>

            {commit&&<Polish text={row.text} instant={quick} automatic={false} disabled={saving} apply={text=>edit(row.key,{text})}/>}
            <Field wide label={earlier?tr('Action at that meeting','當時的下一步'):tr('Next action','下一步行動')}><input maxLength={600} value={row.action} placeholder={earlier?'':t?.action} onChange={set('action')}/></Field>
            <Field label={tr('Status','狀態')}><Select value={row.status} onChange={set('status')}><option value="">{earlier?tr('Not recorded','未記錄'):label(t?.status||'Pending')+' ('+tr('default','預設')+')'}</option>{states.map(s=><option key={s} value={s}>{label(s)}</option>)}</Select></Field>
            <DateField label={tr('Due date','期限')+(t?.due?' ('+t.due+')':'')} disabled={earlier} value={row.due} onChange={due=>edit(row.key,{due})}/>
          </div>
        })}
        <Button icon={Plus} disabled={rows.length>=40} onClick={()=>review([...rows,blank()])}>{tr('Add update','新增進度')}</Button>
      </>}
      <Message error>{err}</Message>
    </div>
    <div className="foot" key={reviewing?'review':'input'}>
      {reviewing?backConfirm?<><span>{tr('Discard draft edits?','放棄草稿修改？')}</span><Button onClick={()=>askBack(false)}>{tr('Cancel','取消')}</Button>
        <Button kind="danger" onClick={()=>{review([]);warn('');askBack(false)}}>{tr('Discard','放棄')}</Button></>:
      <><Button icon={ArrowLeft} onClick={()=>askBack(true)}>{tr('Back','上一步')}</Button>
      <Button type="submit" name="approve" disabled={saving||draft.state==='conflict'} kind="primary" icon={Check}>{tr('Approve & save','確認並儲存')} ({rows.length})</Button></>:
      <><Button kind="ghost" icon={Plus} onClick={()=>prepare('manual')}>{tr('Manual entry','手動記錄')}</Button>
      <Button icon={ClipboardList} kind="primary" disabled={!notes.trim()} onClick={()=>prepare('split')}>{tr('Split by line','逐行整理')}</Button></>}
    </div>
    </form>
  </Dialog>
}
