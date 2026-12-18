import React,{useEffect,useRef,useState} from 'react'
import {Cloud,CloudOff,RefreshCw} from 'lucide-react'
import {api} from './auth.js'
import {Button,useLocale} from './ui.jsx'

// A single writer per open form. A stale tab cannot overwrite another tab's draft.
export function useDraft(key,restore){
  const [state,show]=useState(key?'loading':'idle')
  const q=useRef({rev:'',loaded:false,pending:undefined,timer:0,conflict:false,mounted:false})
  const queue=q.current
  const signal=s=>{if(queue.mounted)show(s)}
  async function load(){
    if(!key)return
    signal('loading')
    try{
      const draft=await api('drafts/'+key)
      if(!queue.mounted)return
      queue.rev=draft.rev
      queue.loaded=true
      queue.conflict=false
      if(draft.value)restore(draft.value)
      signal(draft.value?'restored':'idle')
    }catch{signal('unavailable')}
  }
  async function flush(){
    clearTimeout(queue.timer)
    if(!key)return true
    if(!queue.loaded||queue.conflict)return false
    if(queue.running)return queue.running
    if(queue.pending===undefined)return true
    queue.running=(async()=>{
      signal('saving')
      while(queue.pending!==undefined){
        const value=queue.pending
        queue.pending=undefined
        try{
          const result=await api('drafts/'+key,{value,rev:queue.rev})
          queue.rev=result.rev
        }catch(e){
          if(queue.pending===undefined)queue.pending=value
          queue.conflict=e.code==='draft_conflict'
          signal(queue.conflict?'conflict':'failed')
          return false
        }
      }
      signal('saved')
      return true
    })()
    try{return await queue.running}finally{queue.running=null}
  }
  function change(value){
    if(!key||!queue.loaded||queue.conflict)return
    queue.pending=value
    signal('saving')
    clearTimeout(queue.timer)
    queue.timer=setTimeout(flush,550)
  }
  useEffect(()=>{
    queue.mounted=true
    load()
    const visibility=()=>{if(document.hidden)flush()}
    function leave(e){if(queue.running||queue.pending!==undefined){e.preventDefault();e.returnValue=''}}
    window.addEventListener('beforeunload',leave)
    document.addEventListener('visibilitychange',visibility)
    return ()=>{
      window.removeEventListener('beforeunload',leave)
      document.removeEventListener('visibilitychange',visibility)
      queue.mounted=false
      if(queue.pending!==undefined)flush()
    }
  },[])
  return {state,change,flush,rev:()=>queue.rev,load,locked:['loading','unavailable'].includes(state),
    clear:async()=>{change(null);return flush()}}
}
export function DraftLabel({draft}){
  const {tr}=useLocale()
  const messages={
    idle:tr('Private draft','私人草稿'),loading:tr('Loading draft…','載入草稿中…'),restored:tr('Draft restored','已恢復草稿'),
    saving:tr('Saving draft…','正在儲存草稿…'),saved:tr('Draft saved','已儲存草稿'),
    failed:tr('Draft not saved. Keep this page open.','草稿尚未儲存，請保留此頁。'),
    conflict:tr('Draft changed in another tab. Copy your edits before reopening.','其他分頁已更新草稿。請先複製修改，再重新開啟。'),
    unavailable:tr('Could not load draft.','無法載入草稿。')
  }
  const error=['failed','conflict','unavailable'].includes(draft.state)
  const Icon=error?CloudOff:Cloud
  return <div className={'draftLabel'+(error?' error':'')} data-state={draft.state} role="status"><Icon size={15}/>{messages[draft.state]}
    {(draft.state==='failed'||draft.state==='unavailable')&&<Button kind="link" icon={RefreshCw} onClick={draft.locked?draft.load:draft.flush}>{tr('Retry','重試')}</Button>}</div>
}
