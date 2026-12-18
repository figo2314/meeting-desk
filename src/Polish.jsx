import React,{useEffect,useRef,useState} from 'react'
import {Check,LoaderCircle,Sparkles,Undo2} from 'lucide-react'
import {Button,useLocale} from './ui.jsx'
import {api} from './auth.js'
import {createQueue} from './rewrites.js'

const queue=createQueue(body=>api('assist',body))

// Mark the revised wording between unchanged word boundaries, never the input.
function Revision({before,after}){
  if(before===after)return after
  const a=before.split(/(\s+)/),b=after.split(/(\s+)/)
  let start=0,end=0
  while(start<b.length&&a[start]===b[start])start++
  while(end<Math.min(a.length,b.length)-start&&a.at(-1-end)===b.at(-1-end))end++
  return <>{b.slice(0,start).join('')}<mark>{b.slice(start,b.length-end).join('')}</mark>{b.slice(b.length-end).join('')}</>
}

// Suggested text is UI-only. Only Apply writes to the parent form and its private draft.
export function Polish({text,apply,disabled=false,instant=false,automatic=true}){
  const {tr}=useLocale()
  const [result,set]=useState({phase:'idle'})
  const [seconds,tick]=useState(0)
  const last=useRef(null)
  const stop=useRef(null)
  const applied=useRef(null)
  const value=text.trim()
  const valid=!!value&&value.length<=1800
  function cancel(){
    stop.current?.()
    stop.current=null
  }
  function dismiss(){
    cancel()
    set({phase:'idle'})
  }
  function start(){
    cancel()
    if(!valid||disabled)return
    stop.current=queue(value,r=>set({...r,source:text}))
  }
  useEffect(()=>{
    const first=last.current===null
    last.current=text
    cancel()
    if(applied.current!==null&&text===applied.current){
      applied.current=null
      return
    }
    set({phase:'idle'})
    if(!valid||disabled||(first&&!instant)||(!first&&!automatic))return
    const delay=first?0:1150
    set({phase:'waiting'})
    const timer=setTimeout(start,delay)
    stop.current=()=>clearTimeout(timer)
    return cancel
  },[text])
  useEffect(()=>cancel,[])
  const phase=result.phase
  const running=['waiting','working','queued'].includes(phase)
  useEffect(()=>{
    tick(0)
    if(phase!=='working')return
    const timer=setInterval(()=>tick(n=>n+1),1000)
    return ()=>clearInterval(timer)
  },[phase])
  function replace(next,undo=false){
    cancel()
    applied.current=next
    set(undo?{phase:'idle'}:{phase:'used',before:text})
    apply(next)
  }
  return <div className="polisher wide" data-state={phase}>
    <div className="polishTools">
      <div className="polishSettings">
        <Sparkles size={16}/>
        <span>{tr('English preview','英文預覽')}</span>
      </div>
      {running?<><small role="status">{phase==='working'?<><LoaderCircle size={14}/>{tr('Polishing','潤飾中')} · {seconds}s</>:phase==='queued'?tr('Queued','等候中'):tr('Auto polish','自動潤飾')}</small>
        <Button kind="link" onClick={dismiss}>{tr('Cancel','取消')}</Button></>:
        phase==='used'?<Button kind="link" icon={Undo2} disabled={disabled} onClick={()=>replace(result.before,true)}>{tr('Undo','復原')}</Button>:
        <Button kind="link" disabled={!valid||disabled} onClick={start}>{phase==='error'?tr('Retry','重試'):tr('Polish with AI','AI 英文潤飾')}</Button>}
    </div>
    {value.length>1800&&<small>{tr('AI supports up to 1,800 characters. You can still save the original.','AI 支援 1,800 字內，仍可儲存原文。')}</small>}
    {phase==='error'&&<small role="status">{result.busy?tr('AI is busy. Retry shortly or use your text.','AI 忙碌中，可稍後重試或直接用原文。'):tr('Suggestion unavailable. Keep editing or retry.','暫時無法取得建議，可繼續編輯或重試。')}</small>}
    {phase==='ready'&&result.source===text&&<div className="suggestion" role="status">
      <p className="multiline"><Revision before={value} after={result.text}/></p>
        <div className="actions">
          {result.text===value?<small>{tr('No change needed.','英文原文無須修改。')}</small>:<Button kind="primary" icon={Check} disabled={disabled} onClick={()=>replace(result.text)}>{tr('Apply','套用')}</Button>}
          <Button kind="link" onClick={dismiss}>{tr('Dismiss','略過')}</Button>
          <small>{tr('Only changes your draft.','只會修改草稿。')}</small>
        </div>
    </div>}
  </div>
}
