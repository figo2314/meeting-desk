import {Polish} from './Polish.jsx'
import {useDraft,DraftLabel} from './Drafts.jsx'
import {Pictures,useUploads} from './Photos.jsx'
import React,{useState} from 'react'
import {Check,Download,LogOut,MessageSquare,MessagesSquare,Printer,Send,ShieldCheck} from 'lucide-react'
import {Button,Dialog,Field,Message,UpdateContext,useLocale} from './ui.jsx'
import {api,exitWorkspace} from './auth.js'
import {dateLabel,download,today,uid} from './model.js'

export function SharedFiles({board,manager,session,close}){
  const {tr}=useLocale()
  const viewer=session.role==='viewer'
  const [preparing,wait]=useState(false)
  const [error,warn]=useState('')
  const hasImages=board.issues.some(t=>t.events.some(e=>e.images?.length))
  async function archive(){
    wait(true);warn('')
    try{
      const zip=await api('archive')
      download('Meeting-Desk-'+today()+'.zip',zip)
    }catch{warn(tr('Backup failed. Please retry.','備份失敗，請重試。'))}
    finally{wait(false)}
  }
  return <Dialog title={tr('My access','我的權限')} close={close}>
    <div className="body stack">
      <h3>{viewer?tr('View only','唯讀'):session.username+' / '+session.team}</h3>
      <p>{viewer?tr('You can view items, replies and meeting history. Sign in with an account to reply.','可以查看項目、回覆和會議歷史。如需回覆請用帳號登入。'):manager?tr('You can confirm replies and publish progress.','你可以確認回覆並發布正式進度。'):tr('You can read all meeting records and reply to items. The lead team confirms and publishes progress.','你可以查看全部會議紀錄和留言，由 主辦方確認及發布正式進度。')}</p>
      <p className="hint">{board.issues.length} {tr('items','項目')} / {board.meetings.length} {tr('meetings','次會議')}</p>
      {manager&&hasImages&&<Button icon={Download} disabled={preparing} onClick={archive}>{preparing?tr('Preparing backup…','準備備份中…'):tr('Backup with images (.zip)','下載含圖片的備份 (.zip)')}</Button>}
      {manager&&<Button icon={Download} onClick={()=>download('Meeting-Desk-'+today()+'.json',board)}>{hasImages?tr('Records only (.json)','僅下載紀錄 (.json)'):tr('Download backup','下載工作區備份')}</Button>}
      <Message error>{error}</Message>
      {!viewer&&<Button icon={Printer} onClick={()=>{close();setTimeout(()=>window.print(),100)}}>{tr('Print current view / PDF','列印目前畫面 / PDF')}</Button>}
      <Button icon={LogOut} onClick={exitWorkspace}>{tr('Sign out','登出')}</Button>
    </div>
  </Dialog>
}
export function SharedReply({item,commit,busy,close,manager,session}){
  const {tr}=useLocale()
  const [id,identify]=useState(uid)
  const [text,body]=useState('')
  const images=useUploads(busy)
  const draft=useDraft('reply-'+item.id,v=>{
    if(typeof v.id==='string'&&typeof v.text==='string'&&!item.events.some(e=>e.id===v.id)){
      identify(v.id);body(v.text)
    }
  })
  const blocked=busy||images.working||draft.locked||draft.state==='conflict'
  return <Dialog draft={draft} className="composeDialog" dirty={Boolean(text)||images.has||images.working} title={tr('Reply to','回覆')+' #'+item.no} close={close}>
    <form onPaste={images.paste} onSubmit={e=>{e.preventDefault();if(!blocked)commit('reply',{issue:item.id,id,text,...images.body},'replies',draft.clear)}}>
      <div className="body stack">
        <h3>{item.title}</h3>
        <UpdateContext item={item}/>
        <p className="signedName">{tr('Replying as ','回覆身分 ')}<strong>{session.username} ({session.team})</strong></p>
        <Field label={tr('Reply or note','回覆或備註')}><textarea autoFocus rows={5} maxLength={3000} required={!images.has} value={text} disabled={draft.locked||busy} onChange={e=>{body(e.target.value);draft.change({id,text:e.target.value})}}/></Field>
        {!draft.locked&&<Polish text={text} disabled={blocked} apply={v=>{body(v);draft.change({id,text:v})}}/>}
        {images.picker}
        <div className="formSaving"><DraftLabel draft={draft}/>{images.has&&<small>{tr('Images upload when sent','送出時才上傳圖片')}</small>}</div>
        <p className="hint">{manager?tr('Everyone with access can read this note. It will not change progress.','兩方都能閱讀備註，正式進度維持不變。'):tr('Both teams can see your reply. It will be marked for review until the lead team confirms it.','雙方均可查看回覆，主辦方確認前會標示為待確認。')}</p>
      </div>
      <div className="foot"><Button type="submit" icon={Send} kind="primary" disabled={blocked||(!text.trim()&&!images.has)}>{busy?tr('Sending…','傳送中…'):tr('Send reply','送出回覆')}</Button></div>
    </form>
  </Dialog>
}
export function Review({reply,item,manager,open,busy}){
  const {tr,lang}=useLocale()
  if(reply.reviewed===undefined)return null
  const pending=reply.reviewed===''
  return <div className="actions review">
    <span className={'status '+(pending?'status0':'status2')}>{pending?tr('Awaiting review','待確認'):reply.origin==='manager'?tr('Lead note','主辦方備註'):tr('Confirmed ','已確認 ')+dateLabel(reply.reviewed,lang,true)}</span>
    {reply.reviewedBy&&<small>{reply.reviewedBy}</small>}
    {manager&&pending&&<>
      <Button disabled={busy} kind="link" icon={Check} onClick={()=>open('confirm',item,reply)}>{tr('Confirm only','僅確認')}</Button>
      <Button disabled={busy} kind="link" icon={ShieldCheck} onClick={()=>open('edit',item,reply)}>{tr('Review & update','確認並更新進度')}</Button>
    </>}
  </div>
}
export function Confirmation({item,reply,busy,commit,close}){
  const {tr}=useLocale()
  return <Dialog close={close} title={tr('Confirm reply','確認回覆')+' #'+item.no}>
    <div className="body stack"><h3>{item.title}</h3><strong>{reply.by}</strong>{reply.text&&<p className="multiline">{reply.text}</p>}<Pictures event={reply} item={item}/>
      <p className="hint">{tr('This marks the reply as reviewed and keeps the current progress unchanged.','只標示已確認，維持目前進度和狀態。')}</p></div>
    <div className="foot"><Button icon={Check} kind="primary" disabled={busy} onClick={()=>commit('confirm',{issue:item.id,reply:reply.id})}>{tr('Confirm reply','確認回覆')}</Button></div>
  </Dialog>
}
export function SharedInbox({board,go,manager,open,busy}){
  const {tr,lang}=useLocale()
  const rows=board.issues.flatMap(item=>item.events.filter(e=>e.type==='reply').map(reply=>({item,reply})))
    .sort((a,b)=>Number(b.reply.reviewed==='')-Number(a.reply.reviewed==='')||b.reply.date.localeCompare(a.reply.date))
  const count=rows.filter(r=>r.reply.reviewed==='').length
  return <main className="narrow"><div className="pageTitle"><h1>{tr('Replies','回覆')}</h1>
    <span className="status status0">{tr('Awaiting review','待確認')} {count}</span></div>
    <section className="panel">
      {rows.map(({item,reply})=><article className="minutes" key={reply.id}>
        <div className="rowBetween"><strong>{reply.by}</strong><time>{dateLabel(reply.date,lang,true)}</time></div>
        <button className="issueLink" onClick={()=>go(item.id,'replies')}>#{item.no} {item.title}</button>
        {reply.text&&<p className="multiline">{reply.text}</p>}<Pictures event={reply} item={item}/>
        <Review {...{item,reply,manager,open,busy}}/>
      </article>)}
      {!rows.length&&<div className="empty"><MessageSquare size={28}/><h3>{tr('No replies yet','暫時沒有回覆')}</h3>
        <p>{tr('Open an item and select Reply to add a note.','開啟項目後選擇「回覆」即可新增備註。')}</p></div>}
    </section>
  </main>
}
