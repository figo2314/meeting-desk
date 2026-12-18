import React,{useRef,useState} from 'react'
import {ArrowUpFromLine,Check,FileUp,HardDriveDownload,Inbox,Printer,Trash2} from 'lucide-react'
import {Avatar,Button,Dialog,IconButton,Message,useLocale} from './ui.jsx'
import {appendReplies,byDate,dateLabel,download,filterReplies,isDemo,readBoard,today} from './model.js'

export function FileDesk({board,save,close}){
  const {tr}=useLocale()
  const [restore,preview]=useState(null)
  const [error,warn]=useState('')
  const input=useRef(null)
  const backup=()=>download('Meeting-Desk-'+today()+'.json',board)
  async function read(e){
    warn('')
    const file=e.currentTarget.files[0]
    e.currentTarget.value=''
    if(!file) return
    try{
      if(file.size>5000000)throw new Error()
      preview(readBoard(await file.text()))
    }catch{warn(tr('Invalid workspace file. To import a reply, go to Replies.','工作區檔案無效。如需匯入回覆檔，請到「回覆」。'))}
  }
  return <Dialog title={tr('Workspace files','工作區檔案')} close={close}>
    <div className="body stack">
      <h3>{isDemo(board)?tr('Demo workspace','試用工作區'):tr('Local workspace','本機工作區')} / {board.issues.length} {tr('items','項')} / {board.meetings.length} {tr('meetings','次會議')}</h3>
      <p className="hint">{isDemo(board)&&tr('The initial examples are fictional. ','初始範例為虛構資料。')}{tr('Your edits stay in this browser, without server sync. Download a backup before changing devices or clearing site data.','修改只保存在此瀏覽器，不同步到伺服器。更換裝置或清除網站資料前請先備份。')}</p>
      <Button icon={HardDriveDownload} onClick={backup}>{tr('Download workspace','下載工作區備份')} (.json)</Button>
      <input ref={input} hidden type="file" accept=".json,application/json" onChange={read}/>
      <Button icon={FileUp} onClick={()=>input.current.click()}>{tr('Open workspace file','開啟工作區檔案')}</Button>
      <Button icon={Printer} onClick={()=>{close();setTimeout(()=>window.print(),100)}}>{tr('Print current view / PDF','列印目前畫面 / PDF')}</Button>
      {restore&&<div className="draft stack">
        <strong>{restore.issues.length} {tr('items','項目')} / {restore.meetings.length} {tr('meetings','次會議')}</strong>
        <p>{tr('This will replace your local workspace. Save a backup first.','這將取代本機工作區。建議先下載備份。')}</p>
        <div className="actions"><Button onClick={()=>preview(null)}>{tr('Cancel','取消')}</Button>
          <Button kind="danger" onClick={()=>{if(!save(restore,restore.issues[0]?.id,'restore'))warn(tr('Cannot save. Check the file size and local storage.','無法儲存，請核對檔案大小和本機儲存空間。'))}}>{tr('Replace local copy','取代本機版本')}</Button></div>
      </div>}
      <Message error>{error}</Message>
    </div>
  </Dialog>
}
export function Replies({board,save,go}){
  const {tr,lang}=useLocale()
  const [pending,set]=useState([])
  const [info,show]=useState('')
  const [error,warn]=useState('')
  const input=useRef(null)
  const replies=board.issues.flatMap(t=>t.events.filter(e=>e.type==='reply').map(e=>({...e,issue:t.id,no:t.no,title:t.title}))).sort(byDate)
  async function read(e){
    const files=Array.from(e.currentTarget.files)
    e.currentTarget.value=''
    if(!files.length)return
    warn('');show('')
    if(files.length>60){warn(tr('Choose up to 60 files at a time.','每次最多選擇 60 個檔案。'));return}
    const raws=await Promise.all(files.map(f=>f.size<40000?f.text().catch(()=>''):'' ))
    const result=filterReplies(board,pending,raws)
    set([...pending,...result.added])
    show(tr('Added for review: ','待核對 ')+result.added.length+tr('  /  Duplicates skipped: ','  /  略過重複 ')+result.duplicate)
    if(result.invalid)warn(result.invalid+tr(' file(s) could not be matched. Use a reply file for this workspace.',' 個檔案無法配對。請選擇此工作區的回覆檔。'))
  }
  const line=(r,draft=false)=><article className="replyLine" key={r.id}>
    <Avatar name={r.by}/><div className="replyBody">
      <div className="rowBetween"><b>{r.by}</b><time>{dateLabel(r.date,lang,true)}</time></div>
      <button type="button" disabled={draft} className="issueLink" onClick={()=>go(r.issue)}>#{r.no} {r.title}</button>
      <p className="multiline">{r.text}</p></div>
    {draft&&<IconButton icon={Trash2} label={tr('Skip','略過')} onClick={()=>{set(pending.filter(p=>p.id!==r.id));show('')}}/>}
  </article>
  return <section className="narrow">
    <div className="pageTitle"><h1>{tr('Replies','回覆')}</h1>
      <Button kind="primary" icon={ArrowUpFromLine} onClick={()=>input.current.click()}>{tr('Import replies','匯入回覆')}</Button>
      <input type="file" aria-label="Reply files" ref={input} accept=".json,application/json" multiple hidden onChange={read}/>
    </div>
    <Message>{info}</Message><Message error>{error}</Message>
    {!!pending.length&&<section className="panel groupPanel">
      <div className="panelHeading"><h2>{tr('For review','待核對')} ({pending.length})</h2>
        <Button icon={Check} kind="primary" onClick={()=>{
          if(save(appendReplies(board,pending),undefined,'inbox')){set([]);show('');warn('')}
          else warn(tr('Unable to save. Reload to check for conflicting edits.','無法儲存，請重新整理以核對是否有其他修改。'))
        }}>{tr('Accept replies','確認匯入')}</Button></div>
      {pending.map(r=>line(r,true))}</section>}
    <section className="panel groupPanel">
      <div className="panelHeading"><h2>{tr('Saved replies','已儲存的回覆')} ({replies.length})</h2></div>
      {replies.length?replies.map(r=>line(r)):<div className="empty"><Inbox size={34}/><h3>{tr('No replies yet','暫時沒有回覆')}</h3>
        <p>{tr('Reply on an item or import the JSON files shared by your team.','可到項目中回覆，或匯入同事交給你的 JSON 回覆檔。')}</p></div>}
    </section>
  </section>
}
