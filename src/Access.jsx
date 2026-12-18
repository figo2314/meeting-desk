import {useRail} from './Motion.jsx'
import React,{useEffect,useState} from 'react'
import {ArrowRight,Check,Download,Eye,KeyRound,Languages,MessagesSquare,Plus} from 'lucide-react'
import {Button,CopyButton,Dialog,Field,Message,useLocale} from './ui.jsx'
import {api,remote,request,restore,restoring} from './auth.js'
import {download} from './model.js'

function explain(e,tr){
  return ({
    invite:tr('Invalid or disabled invitation code.','邀請碼無效或已停用。'),
    team:tr('Choose the organization assigned to this code. View-only codes cannot register accounts.','請選擇邀請碼對應的單位，純唯讀碼不能註冊。'),
    username:tr('Use 2–30 letters, numbers or . _ @ - for your username.','使用者名稱可用 2 至 30 個中英文字、數字或 . _ @ -。'),
    password:tr('Use 8–128 characters. Your password cannot be all spaces.','請輸入 8 至 128 個字元，密碼不能全是空格。'),
    taken:tr('Username unavailable. Choose another.','這個使用者名稱無法使用，請另選一個。'),
    credentials:tr('Sign-in failed. Check your details or contact the organizer.','登入失敗，請核對帳號密碼或聯絡整理人。'),
    setup:tr('This link is inactive. Sign in or enter an invitation code.','舊連結已停用，請登入或輸入邀請碼。'),
    expired:tr('Session ended. Sign in again or enter your invitation code.','此次登入已結束，請重新登入或輸入邀請碼。'),
    busy:tr('Too many attempts. Try again in a minute.','嘗試次數過多，請一分鐘後再試。'),
    forbidden:tr('Only the organizer can do this.','只有整理人可執行此操作。')
  })[e.code]||tr('Request failed. Check the connection and try again.','操作未完成，請檢查連線再試。')
}

function Credentials({creating}){
  const {tr}=useLocale()
  return <>
    <Field label={tr('Username','使用者名稱')}><input name="username" autoComplete="username" required minLength={2} maxLength={30} autoCapitalize="none" spellCheck={false}/></Field>
    <Field label={tr('Password','密碼')}><input type="password" name="password" required autoComplete={creating?'new-password':'current-password'} minLength={creating?8:1} maxLength={128}/></Field>
    {creating&&<p className="hint passHint">{tr('At least 8 characters.','至少 8 個字元。')}</p>}
  </>
}
function Teams({view=false}){
  const {tr}=useLocale()
  return <fieldset className="teams"><legend>{tr(view?'Invite type':'Team',view?'邀請類型':'所屬團隊')}</legend>
    <div>{(view?['LEAD','PARTNER','VIEW']:['LEAD','PARTNER']).map(name=><label key={name}>
      <input type="radio" name="team" value={name} required defaultChecked={view&&name==='PARTNER'}/>
      {name==='VIEW'?tr('View only','純唯讀'):name==='LEAD'?tr('Lead team','主辦方'):tr('Partner','協作方')}
    </label>)}</div>
  </fieldset>
}

export function Gateway({App,toggle}){
  const {tr}=useLocale()
  const [first,enter]=useState(null)
  const [mode,change]=useState('login')
  const rail=useRail(mode)
  const [error,warn]=useState('')
  const [waiting,busy]=useState(remote&&restoring)
  const [failure,failed]=useState('')
  const creating=mode==='register'
  async function authenticate(route,data){
    if(route&&waiting)return
    failed(route||'');warn('');busy(true)
    try{
      if(route)await api(route,data)
      const result=route?await request('board'):await restore()
      enter(result)
    }catch(e){warn(explain(e,tr))}
    finally{busy(false)}
  }
  useEffect(()=>{
    if(!remote)return
    const expired=()=>{enter(null);failed('');warn(explain({code:'expired'},tr))}
    window.addEventListener('desk-expired',expired)
    if(restoring)authenticate()
    return ()=>window.removeEventListener('desk-expired',expired)
  },[])
  if(!remote||first)return <App toggle={toggle} session={first}/>
  const headings={login:tr('Sign in','登入'),register:tr('Register','註冊')}
  const submit=route=>e=>{e.preventDefault();authenticate(route,Object.fromEntries(new FormData(e.currentTarget)))}
  const invitation=<Field label={tr('Invitation code','邀請碼')}><input name="code" type="password" required spellCheck={false} autoComplete="one-time-code" maxLength={80} placeholder={tr('Enter your code','請輸入邀請碼')}/></Field>
  return <main className="entry authEntry">
    <div className="entryTop"><span className="brand"><span><MessagesSquare size={22}/></span>Meeting Desk</span>
      <button className="language" onClick={toggle}><Languages size={16}/>{tr('中文','English')}</button></div>
    <section className="panel stack">
      <h1>{tr('Meeting workspace','會議工作區')}</h1>
      <div className="authModes" ref={rail}>{['login','register'].map(key=>
        <button key={key} disabled={waiting} type="button" aria-pressed={mode===key} onClick={()=>{change(key);warn('')}}>{headings[key]}</button>)}</div>
      {waiting?<p role="status">{tr('Connecting…','連線中…')}</p>:<React.Fragment key={mode}>
        <form className="stack" onSubmit={submit(mode)}>
          {creating&&<>{invitation}<Teams/></>}
          <Credentials creating={creating}/>
          <Message error>{failure!=='view'&&error}</Message>
          <Button type="submit" icon={ArrowRight} kind="primary">{creating?tr('Create account','建立帳號'):tr('Sign in to workspace','登入工作區')}</Button>
        </form>
        {!creating&&<form className="guestAccess" onSubmit={submit('view')}>
          <div className="guestDivider">{tr('Or view without an account','免註冊唯讀')}</div>
          <div className="guestControls">
            {invitation}
            <Button type="submit" icon={Eye}>{tr('View only','唯讀查看')}</Button>
          </div>
          <Message error>{failure==='view'&&error}</Message>
        </form>}
      </React.Fragment>}
    </section>
  </main>
}

export function Admin({session,close}){
  const {tr,lang}=useLocale()
  const [mode,tab]=useState('invite')
  const [info,set]=useState(null)
  const [error,warn]=useState('')
  const [busy,wait]=useState(false)
  const [code,show]=useState('')
  const [confirm,ask]=useState(null)
  const [manual,fallback]=useState(false)
  async function run(route,body){
    wait(true);warn('')
    try{
      const result=await api(route,body)
      if(route==='claim'){location.reload();return}
      if(result.code)show(result.code)
      set({users:result.users,invites:result.invites})
      ask(null)
    }catch(e){warn(explain(e,tr))}
    finally{wait(false)}
  }
  useEffect(()=>{run('members')},[])
  const names={invite:tr('Invitations','邀請碼'),users:tr('Accounts','帳號'),claim:tr('My sign-in','我的登入設定')}
  const state={active:tr('Active','有效'),revoked:tr('Disabled','已停用')}
  const submit=route=>e=>{e.preventDefault();if(!busy)run(route,Object.fromEntries(new FormData(e.currentTarget)))}
  return <Dialog large title={tr('Access management','權限管理')} close={()=>{if(!busy)close()}} dirty={!!code}>
    <div className="body stack accessPanel">
      <div className="authModes">{(session.bootstrap?['invite','users','claim']:['invite','users']).map(key=>
        <button key={key} disabled={busy||!!code} aria-pressed={mode===key} onClick={()=>{tab(key);ask(null);warn('')}}>{names[key]}</button>)}</div>
      <Message error>{error}</Message>
      {confirm?<section className="stack">
        <h3>{confirm.title}</h3><p>{confirm.message}</p>
        <div className="actions"><Button disabled={busy} onClick={()=>ask(null)}>{tr('Cancel','取消')}</Button>
          <Button disabled={busy} kind="primary" onClick={()=>run(confirm.route,confirm.body)}>{tr('Confirm','確認')}</Button></div>
      </section>:mode==='claim'?<form className="stack" onSubmit={submit('claim')}>
        <p>{tr('Create your lead team organizer account. This disables the original organizer link and file. Keep your username and password safe.','建立你的主辦方管理員帳號。完成後原有管理連結和檔案會停用，請妥善保存帳號及密碼。')}</p>
        <Credentials creating/>
        <Button disabled={busy} kind="primary" type="submit" icon={KeyRound}>{tr('Set up organizer sign-in','建立整理人登入帳號')}</Button>
      </form>:mode==='invite'?<>
        {code?<div className="context stack">
          <h3>{tr('Save this code now','請現在保存邀請碼')}</h3>
          <p>{tr('It stays valid until disabled. The full code is shown only once.','停用前可一直重複使用。完整邀請碼只會顯示這一次。')}</p>
          <input readOnly value={code} aria-label={tr('New invitation code','新邀請碼')} onFocus={e=>e.target.select()}/>
          <div className="actions">
            <CopyButton value={code} onFail={()=>fallback(true)}>{tr('Copy code','複製邀請碼')}</CopyButton>
            <Button icon={Download} onClick={()=>download('Invitation-'+info.invites[0].team+'.txt',code,'text/plain')}>{tr('Save code','儲存邀請碼')}</Button>
            <Button icon={Check} kind="primary" onClick={()=>{show('');fallback(false)}}>{tr('Done','完成')}</Button>
          </div>
          {manual&&<p>{tr('Select the code above and copy it manually.','請選取上面的邀請碼手動複製。')}</p>}
        </div>:<form className="stack" onSubmit={submit('invite')}>
          <Teams view/>
          <p className="hint">{tr('Leads publish and confirm. Partners can reply. All codes allow view-only access and stay reusable until disabled.','主辦方可確認及發布，協作方可留言。所有邀請碼都可唯讀，停用前不限次數、不會過期。')}</p>
          <Field label={tr('Label (optional)','用途標記（選填）')}><input name="label" maxLength={60} placeholder={tr('Team or meeting','團隊或會議名稱')}/></Field>
          <Button icon={Plus} type="submit" kind="primary" disabled={busy}>{tr('Create invitation code','建立邀請碼')}</Button>
        </form>}
        <h3>{tr('Invitation codes','邀請碼清單')} ({info?.invites.length??0})</h3>
        {info?.invites.map(i=><div key={i.id} className="accessLine">
          <div><strong>{i.team==='VIEW'?tr('View only','純唯讀'):i.team==='LEAD'?tr('Lead team','主辦方'):tr('Partner','協作方')}{i.label?' / '+i.label:''}</strong>
            <small>{state[i.state]}　{new Date(i.created*1000).toLocaleDateString(lang==='zh'?'zh-HK':'en-GB')}{i.team!=='VIEW'&&'　'+i.registered+tr(i.registered===1?' account':' accounts',' 個帳號')}</small></div>
          {i.state==='active'&&<Button disabled={busy||!!code} kind="link" onClick={()=>ask({route:'revoke',body:{id:i.id},title:tr('Disable invitation?','停用這個邀請碼？'),message:tr('This blocks new registrations and ends view-only access. Existing accounts remain active.','停用後不能再註冊或唯讀，已註冊帳號仍可登入。')})}>{tr('Disable','停用')}</Button>}
        </div>)}
      </>:<>
        <p className="hint">{tr('Disabling an account also ends its sessions.','停用帳號後，該帳號的登入也會失效。')}</p>
        {info?.users.length===0&&<p>{tr('No registered accounts yet.','暫時沒有註冊帳號。')}</p>}
        {info?.users.map(u=><div key={u.name} className="accessLine">
          <div><strong>{u.name}</strong><small>{u.team}　{u.admin?tr('Organizer','整理人'):u.active?tr('Active','有效'):tr('Disabled','已停用')}</small></div>
          {!u.admin&&<Button disabled={busy} kind="link" onClick={()=>ask({route:'member',body:{username:u.name,active:!u.active},title:(u.active?tr('Disable ','停用 '):tr('Enable ','啟用 '))+u.name+'?',message:u.active?tr('This user will be signed out.','此帳號會被登出。'):tr('This user can sign in again.','此帳號可以再次登入。')})}>{u.active?tr('Disable','停用'):tr('Enable','啟用')}</Button>}
        </div>)}
      </>}
    </div>
  </Dialog>
}
