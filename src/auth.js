import {mergeLive} from './live.js'

export const remote=import.meta.env.MODE==='shared'
const oldAccess='meetingdesk/access/1'
const current='meetingdesk/session/2'
let ticket='',setup=''
export const setupKey=value=>/^#access=([a-zA-Z0-9_-]{43})$/.exec(value)?.[1]||''
if(remote){
  if(location.hash){
    setup=setupKey(location.hash)
    history.replaceState(null,'',location.pathname)
  }
  try{
    if(!setup)ticket=sessionStorage.getItem(current)||''
    if(!setup&&!ticket)setup=sessionStorage.getItem(oldAccess)||''
    sessionStorage.removeItem(oldAccess)
  }catch{}
  window.addEventListener('hashchange',()=>location.reload())
}
export const restoring=Boolean(ticket||setup)
function remember(value){
  ticket=value
  try{if(ticket)sessionStorage.setItem(current,ticket);else sessionStorage.removeItem(current)}catch{}
}
export async function api(route,body,base,wait=false){
  const headers={}
  if(ticket)headers.Authorization='Bearer '+ticket
  if(body)headers['Content-Type']='application/json'
  if(wait)headers['X-Wait']='1'
  if(base){
    headers['X-Revision']=String(base.cursor||base.revision)
    if(base.live)headers['X-Live-Id']=base.live.id
  }
  const controller=new AbortController()
  const timer=setTimeout(()=>controller.abort(),route==='archive'?240000:route==='assist'?(body?.mode==='rewrite'?37000:95000):body?.photos?.length?120000:30000)
  try{
    const result=await fetch('/api/'+route,{method:body?'POST':'GET',headers,cache:'no-store',credentials:'same-origin',
      redirect:'error',signal:controller.signal,body:body?JSON.stringify(body):undefined})
    if(result.status===204)return null
    if(result.ok&&['image/jpeg','application/zip'].includes(result.headers.get('Content-Type')))return await result.blob()
    const data=await result.json()
    if(!result.ok){
      if(result.status===401&&ticket&&!['login','setup'].includes(route)){
        remember('')
        window.dispatchEvent(new Event('desk-expired'))
      }
      throw Object.assign(new Error(String(result.status)),{code:data.error})
    }
    if(data.session)remember(data.session)
    return data
  }finally{clearTimeout(timer)}
}
export async function request(route,body,base,wait=false){
  const state=await api(route,body,base,wait)
  if(state===null)return null
  if(state.kind==='live'&&base){
    // A missing or inconsistent base needs a full read, never a replay of a write.
    return mergeLive(base,state)||request('board')
  }
  if(!['manager','supplier','viewer'].includes(state.role)||!Array.isArray(state.board?.issues)||!Array.isArray(state.board?.meetings))throw new Error('invalid')
  return state
}
export async function restore(){
  if(setup){
    await api('setup',{access:setup})
    setup=''
  }
  return request('board')
}
export async function exitWorkspace(){
  try{if(ticket)await api('logout',{})}catch{}
  remember('')
  history.replaceState(null,'',location.pathname)
  location.reload()
}
