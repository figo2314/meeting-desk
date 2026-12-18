import {Polish} from './Polish.jsx'
import {useDraft,DraftLabel} from './Drafts.jsx'
import {DateField} from './DateField.jsx'
import {Pictures,useUploads} from './Photos.jsx'
import React,{useState,useRef} from 'react'
import {Check,Download,MessageSquare,Paperclip} from 'lucide-react'
import {Button,Dialog,Field,Message,Select,UpdateContext,useLocale} from './ui.jsx'
import {addUpdate,appendReplies,download,groups,isEarlier,replyFor,states,today} from './model.js'

export function IssueEditor({board,item,save,close,commit,reply,busy}){
  const {tr,label}=useLocale()
  const [dirty,setDirty]=useState(false)
  const [error,setError]=useState('')
  const images=useUploads(busy)
  const create=!item
  const [date,setDate]=useState(today)
  const form=useRef(null)
  const [message,setMessage]=useState(reply?.text??'')
  const [saved,restore]=useState(null)
  const key=commit&&!reply?(create?'new':'item-'+item.id):''
  const draft=useDraft(key,v=>{restore(v);setMessage(v.text??'');setDate(v.date||'');setDirty(true)})
  function remember(patch={}){
    setDirty(true)
    if(!key||!form.current)return
    const value={}
    for(const name of ['title','text','date','group','action','status','due'])value[name]=form.current.elements.namedItem(name)?.value||''
    draft.change({...value,...patch})
  }
  const earlier=isEarlier(item,date)
  function submit(e){
    e.preventDefault()
    const data=Object.fromEntries([...new FormData(e.currentTarget)].map(([k,v])=>[k,v.trim()]))
    if(images.working||busy||draft.locked||draft.state==='conflict')return
    if(!data.title||!data.text&&!images.has)return setError(tr('Add a title and an update or image.','請填寫項目名稱及進度或附加圖片。'))
    if(commit)return commit('item',{...data,...images.body,issue:item?.id||'new',reply:reply?.id},null,key?draft.clear:null)
    const current=addUpdate(board,item,data)
    const issues=create?[current,...board.issues]:board.issues.map(t=>t.id===item.id?current:t)
    if(!save({...board,issues},current.id))setError(tr('Could not save. Check storage or reload after exporting your work.','無法儲存，請核對儲存空間，或匯出後重新整理。'))
  }
  return <Dialog draft={key?draft:null} className="composeDialog" dirty={dirty||images.has||images.working} title={create?tr('New item','新增項目'):tr('Update item','更新項目')+' #'+item.no} close={close}>
    {draft.locked?<div className="body"><DraftLabel draft={draft}/></div>:<form ref={form} onSubmit={submit} onPaste={images.paste} onChange={e=>{if(e.target.type!=='file')remember()}}>
      <div className="body formGrid">
        <Field wide label={tr('Item title','項目名稱')}><input autoFocus={create} required readOnly={earlier} name="title" defaultValue={saved?.title??item?.title} maxLength={140}/></Field>
        <UpdateContext item={item} date={date}/>
        {reply&&<div className="context wide"><strong>{tr('Reply from ','回覆來自 ')}{reply.by}</strong><p className="multiline">{reply.text}</p><Pictures event={reply} item={item}/></div>}
        <Field wide label={tr('New update','本次進度')}><textarea autoFocus={!create} value={message} onChange={e=>setMessage(e.target.value)} rows={3} name="text" maxLength={3000} required={!images.has} placeholder={tr('What changed?','這次有甚麼進展？')}/></Field>
        {commit&&<Polish text={message} disabled={busy||draft.state==='conflict'} apply={v=>{setMessage(v);remember({text:v})}}/>}
        {images.picker}
        <DateField label={tr('Update date','更新日期')} required name="date" value={date} onChange={v=>{remember({date:v});setDate(v)}}/>
        <Field label={tr('Status','狀態')}><Select disabled={earlier} name="status" defaultValue={saved?.status??item?.status}>{states.map(s=><option key={s} value={s}>{label(s)}</option>)}</Select></Field>
        <Field wide label={tr('Next action','下一步行動')}><input disabled={earlier} name="action" maxLength={600} defaultValue={saved?.action??item?.action}/></Field>
        <Field label={tr('Category','類別')}><Select disabled={earlier} name="group" defaultValue={saved?.group??item?.group}>{groups.map(g=><option key={g} value={g}>{g==='General'?tr('General','一般'):g}</option>)}</Select></Field>
        <DateField label={tr('Due date','期限')} disabled={earlier} name="due" value={saved?.due??item?.due} onChange={due=>remember({due})}/>
        {key&&<div className="formSaving"><DraftLabel draft={draft}/>{images.has&&<small>{tr('Images upload when saved','儲存時才上傳圖片')}</small>}</div>}
        <Message error>{error}</Message>
      </div>
      <div className="foot"><Button type="submit" disabled={busy||images.working||draft.state==='conflict'} kind="primary" icon={Check}>{busy?tr('Saving…','儲存中…'):reply?tr('Confirm & save update','確認並儲存進度'):commit?tr('Save update','儲存進度'):tr('Save to this browser','儲存到此瀏覽器')}</Button></div>
    </form>}
  </Dialog>
}
export function ReplyForm({board,item,save,close}){
  const {tr}=useLocale()
  const [by,author]=useState('')
  const [text,body]=useState('')
  const [message,show]=useState('')
  const [error,warn]=useState('')
  const [packet,pack]=useState(null)
  const valid=by.trim() && text.trim()
  const record=()=>packet||replyFor(item,by,text)
  function submit(e) {
    e.preventDefault()
    if(!valid) return
    const next=appendReplies(board,[record()])
    if(!save(next,item.id,'replies'))warn(tr('Unable to save in this browser. Export the reply file instead.','無法在此瀏覽器保存，請另存回覆檔。'))
  }
  async function exportFile(saveAs=false){
    const r=record()
    pack(r)
    const suggestedName='Reply-'+r.no+'-'+r.id.slice(0,10)+'.json'
    if(saveAs){
      try{
        const handle=await window.showSaveFilePicker({suggestedName,types:[{description:'Meeting reply',accept:{'application/json':['.json']}}]})
        const stream=await handle.createWritable()
        await stream.write(JSON.stringify(r,null,2))
        await stream.close()
        show(tr('Reply file saved. The organizer can import it from that folder.','已另存回覆檔。整理人可從該資料夾匯入。'))
      }catch(e){if(e.name!=='AbortError') warn(tr('Could not write there. Try downloading the file.','無法寫入，請改用下載。'))}
    }else{
      download(suggestedName,r)
      show(tr('Download requested. Send the JSON file to the organizer for import.','已要求下載。請將 JSON 檔交給整理人匯入。'))
    }
  }
  function reset(){pack(null);show('');warn('')}
  return <Dialog dirty={Boolean((text||by)&&!message)} title={tr('Reply to','回覆')+' #'+item.no} close={close}>
    <form onSubmit={submit}><div className="body stack">
      <h3>{item.title}</h3>
      <UpdateContext item={item}/>
      <Field label={tr('Your name or team','你的姓名或團隊')}><input name="by" autoFocus maxLength={60} required value={by} onChange={e=>{author(e.target.value);reset()}}/></Field>
      <Field label={tr('Reply or note','回覆或備註')}><textarea name="reply" rows={5} maxLength={3000} required value={text} onChange={e=>{body(e.target.value);reset()}}/></Field>
      <p className="hint">{tr('Local replies stay in this browser. Share a reply file with the organizer to include it on another device.','本機回覆只留在此瀏覽器。要讓整理人在另一裝置收到回覆，請把回覆檔交給對方。')}</p>
      <div className="actions"><Button icon={Download} disabled={!valid} onClick={()=>exportFile()}>{tr('Download reply','下載回覆檔')}</Button>
        {window.showSaveFilePicker&&<Button icon={Paperclip} disabled={!valid} onClick={()=>exportFile(true)}>{tr('Save as…','另存到資料夾…')}</Button>}
      </div>
      <Message>{message}</Message><Message error>{error}</Message>
    </div>
    <div className="foot"><Button type="submit" kind="primary" icon={MessageSquare} disabled={!valid}>{tr('Save reply locally','在本機儲存回覆')}</Button></div></form>
  </Dialog>
}
