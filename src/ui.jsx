import React, {createContext,useContext,useEffect,useRef,useState} from 'react'
import {Check, CheckCircle2, CircleDashed, CircleDot, ChevronDown, X, Copy} from 'lucide-react'
import {dateLabel,isEarlier,latestUpdate,states,updateText} from './model.js'

export const Locale=createContext('en')
export const Sync=createContext({})
export const useLocale=()=>{
  const lang=useContext(Locale)
  const tr=(en,zh)=>lang==='zh'?zh:en
  const label=(s)=>({Pending:tr('Pending','待跟進'),'In progress':tr('In progress','進行中'),Done:tr('Done','已完成')})[s]||s
  return {lang,tr,label}
}
export function Button({children,icon:Icon,kind='',className='',...props}) {
  return <button type="button" className={['btn',kind,className].join(' ')} {...props}>{Icon&&<Icon size={16}/>}{children}</button>
}
export function IconButton({icon:Icon,label,...props}) {
  return <button type="button" className="iconBtn" aria-label={label} title={label} {...props}><Icon size={18}/></button>
}
export function Status({status}) {
  const {label}=useLocale()
  const i=states.indexOf(status)
  const Icon=[CircleDashed,CircleDot,CheckCircle2][i]
  return <span className={'status status'+i}><Icon size={13}/>{label(status)}</span>
}
export function Avatar({name}) {
  const n = name==='ELV'?1:name==='Operations'?2:name==='Controls'?0:name.charCodeAt(0)%4
  return <span aria-hidden="true" className={'avatar a'+n}>{name==='ELV'?'EL':name.trim().split(/\s+/).length>1?name.trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase():name.slice(0,2).toUpperCase()}</span>
}
export function Select({children,icon:Icon,...props}){
  return <div className={'picker'+(Icon?' iconSelect':'')}>{Icon&&<Icon size={16}/>}<select {...props}>{children}</select><ChevronDown size={14}/></div>
}
export function Field({label,children,wide}) {
  return <label className={'field'+(wide?' wide':'')}><span>{label}</span>{children}</label>
}
export function UpdateContext({item,date}){
  const {tr,lang}=useLocale()
  if(!item)return null
  const event=latestUpdate(item)
  return <div className="wide context">
    <div className="rowBetween"><strong>{tr('Latest update','最後進度')}</strong>
      {event&&<time dateTime={event.date}>{dateLabel(event.date,lang,true)}</time>}</div>
    <p>{updateText(event)||(event?.images?.length?tr('Image attached','附有圖片'):tr('No update text recorded','未記錄進度內容'))}</p>
    {isEarlier(item,date)&&<p className="earlier" role="status">{tr('Earlier date. This entry will be added to history only. The current status, next action and due date will stay the same.','這是補登紀錄，只會加入歷史，現有狀態、下一步及期限維持不變。')}</p>}
  </div>
}
export function Dialog({title,close,children,large=false,dirty=false,className='',draft}){
  const {tr}=useLocale()
  const {busy,error,pendingScreen}=useContext(Sync)
  const ref=useRef(null)
  const [confirm,ask]=useState(false)
  useEffect(()=>{
    const el=ref.current
    el.showModal()
    return ()=>el.close()
  },[])
  function exit(){if(busy)return;if(dirty)ask(true);else close()}
  return <dialog ref={ref} aria-label={title} className={(large?'large ':'')+className} onCancel={e=>{e.preventDefault();e.stopPropagation();if(confirm)ask(false);else exit()}}>
    <div className="modalHead"><h2>{title}</h2><IconButton icon={X} label={tr('Close','關閉')} onClick={exit}/></div>
    {pendingScreen&&<div className="syncError"><Message>{pendingScreen}</Message></div>}
    {error&&<div className="syncError"><Message error>{error}</Message></div>}
    {confirm&&<div className="confirm"><strong>{tr('Discard unsaved changes?','放棄尚未儲存的內容？')}</strong>
      <Button onClick={()=>ask(false)}>{tr('Keep editing','繼續編輯')}</Button>
      {draft&&<Button onClick={async()=>{if(await draft.flush())close();else ask(false)}}>{tr('Keep text draft','保留文字草稿')}</Button>}
      <Button kind="danger" onClick={async()=>{if(!draft||draft.state==='conflict'||await draft.clear())close();else ask(false)}}>{tr('Discard','放棄')}</Button></div>}
    <div className="dialogContent" hidden={confirm}>{children}</div>
  </dialog>
}
export function Message({children,error=false}) {
  return children?<p className={error?'error':'info'} role={error?'alert':'status'}>{children}</p>:null
}
export function CopyButton({value,children,onFail,kind=''}){
  const [copied,set]=useState(false)
  const {tr}=useLocale()
  useEffect(()=>{if(copied){const timer=setTimeout(()=>set(false),2500);return ()=>clearTimeout(timer)}},[copied])
  return <Button disabled={!value} kind={kind} className={copied?'copied':''} icon={copied?Check:Copy} onClick={async()=>{
    try{await navigator.clipboard.writeText(value);set(true)}
    catch{onFail?.(value)}
  }}>{copied?tr('Copied','已複製'):children}</Button>
}
