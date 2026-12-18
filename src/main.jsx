import React,{useEffect,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {CalendarDays,CheckCircle2,Cloud,FolderOpen,RefreshCw,HardDrive,Inbox,Languages,LayoutList,Users,MessagesSquare} from 'lucide-react'
import {Locale,Sync,IconButton,Message,useLocale} from './ui.jsx'
import {isDemo,key,loadBoard,saveBoard} from './model.js'
import {Tracker} from './Tracker.jsx'
import {Meeting} from './Meeting.jsx'
import {Minutes} from './Minutes.jsx'
import './minutes.css'
import {History} from './History.jsx'
import {ReplyForm,IssueEditor} from './Editor.jsx'
import {FileDesk,Replies} from './Transfer.jsx'
import {Confirmation,SharedFiles,SharedInbox,SharedReply} from './Shared.jsx'
import {Admin,Gateway} from './Access.jsx'
import {remote,request} from './auth.js'
import {isCurrent} from './live.js'
import {useRail} from './Motion.jsx'
import {LiveBanner} from './LiveItem.jsx'
import {ReviewDesk} from './ReviewDesk.jsx'
import './style.css'
import './panels.css'
import './shared.css'
import './attachments.css'
import './review.css'
import './live.css'
import './motion.css'

const initial=remote?null:loadBoard()
const startFilters={state:'Open',search:'',group:'',order:remote?'priority':'newest',focus:''}
function fallbackLanguage(){try{return localStorage.getItem(key+'/lang')==='zh'?'zh':'en'}catch{return 'en'}}
function Root(){
  const [lang,set]=useState(fallbackLanguage)
  function toggle(){
    const to=lang==='en'?'zh':'en'
    set(to)
    try{localStorage.setItem(key+'/lang',to)}catch{}
  }
  useEffect(()=>{document.documentElement.lang=lang==='en'?'en':'zh-Hant'},[lang])
  return <Locale.Provider value={lang}><Gateway App={App} toggle={toggle}/></Locale.Provider>
}
function App({toggle,session}){
  const {tr}=useLocale()
  // Gateway renders the shared app only after authentication. Use the same
  // build flag so the shared bundle can omit the offline file-transfer UI.
  const shared=remote
  const manager=!shared||session.role==='manager'
  const viewer=session?.role==='viewer'
  const badge=viewer?tr('View only','唯讀'):session?.admin?tr('Organizer','整理人'):session?.team
  const [{board,live},replace]=useState(session||initial)
  const snapshot=useRef(session)
  const [busy,saving]=useState(false)
  const writing=useRef(false)
  const editing=useRef(false)
  const refreshing=useRef(false)
  const [offline,disconnected]=useState(false)
  const [syncError,problem]=useState('')
  const [page,navigate]=useState('issues')
  const rail=useRail(page)
  const [filters,filter]=useState({...startFilters,state:board.issues.some(t=>t.status!=='Done')?'Open':'All'})
  const [current,mark]=useState(null)
  const [sequence,orderItems]=useState([])
  const [following,follow]=useState('')
  const [transmitting,transmit]=useState(false)
  const joined=Boolean(live&&following===live.id)
  const [full,show]=useState(false)
  const [tab,switchTab]=useState('updates')
  const [modal,dialog]=useState(null)
  const [toast,notify]=useState('')
  const [stale,conflict]=useState(false)
  const toastTimer=useRef(null)
  useEffect(()=>{
    if(shared)return ()=>clearTimeout(toastTimer.current)
    const check=e=>{if(e.key===key)conflict(true)}
    window.addEventListener('storage',check)
    return ()=>{window.removeEventListener('storage',check); clearTimeout(toastTimer.current)}
  },[])
  function flash(message,success=true){
    clearTimeout(toastTimer.current)
    notify({message,success})
    toastTimer.current=setTimeout(()=>notify(''),2500)
  }
  function receive(next){
    if(!isCurrent(snapshot.current,next))return
    snapshot.current=next
    replace(next)
  }
  async function refresh(manual=false){
    if(!shared||editing.current||writing.current||refreshing.current||document.hidden&&!manual)return
    refreshing.current=true
    try{
      const next=await request('board',null,snapshot.current)
      if(!editing.current&&!writing.current)receive(next)
      disconnected(false)
      if(manual)flash(tr('Up to date','已同步'))
    }catch{disconnected(true)}
    finally{refreshing.current=false}
  }
  useEffect(()=>{
    if(!shared)return
    let active=true,timer,polling=false
    async function watch(){
      clearTimeout(timer)
      if(!active||polling||document.hidden)return
      if(editing.current||writing.current){timer=setTimeout(watch,1000);return}
      polling=true
      const began=Date.now()
      let delay=180
      try{
        const next=await request('board',null,snapshot.current,true)
        if(!active)return
        if(!editing.current&&!writing.current)receive(next)
        disconnected(false)
        if(!next&&Date.now()-began<1000)delay=2100
      }catch{if(active)disconnected(true);delay=6000}
      finally{
        polling=false
        if(active)timer=setTimeout(watch,delay)
      }
    }
    watch()
    document.addEventListener('visibilitychange',watch)
    window.addEventListener('online',watch)
    return ()=>{active=false;clearTimeout(timer);document.removeEventListener('visibilitychange',watch);window.removeEventListener('online',watch)}
  },[shared])
  async function commit(route,body,target,after){
    if(!shared||writing.current)return
    if(route==='item'&&modal?.item){
      const latest=t=>t?.events.find(e=>e.type==='update')?.id
      const now=snapshot.current.board.issues.find(t=>t.id===modal.item.id)
      if(!now||latest(now)!==latest(modal.item)){
        problem(tr('This item changed. Keep your text draft and reopen the update to review it.','這個項目已有新進度，請保留文字草稿，重開後核對。'))
        return false
      }
    }
    writing.current=true
    saving(true)
    problem('')
    try{
      const data=['item','meeting'].includes(route)?{...body,version:snapshot.current.version}:body
      const result=await request(route,data)
      receive(result)
      disconnected(false)
      if(after)await after()
      close()
      if(target==='meetings')pageTo('meetings')
      else if(route!=='confirm'){
        const id=result.selected||body.issue
        if(page==='issues'&&full&&current===id){
          switchTab('timeline')
        }else{
          if(page!=='issues')pageTo('issues')
          reveal(result.board,id,target)
        }
      }
      flash(route==='minutes'?tr('Minutes saved to Meetings','會議紀錄已儲存'):route==='meeting'?tr('Meeting minutes published','會議紀錄已發布'):tr('Saved to shared workspace','已儲存到共用工作區'))
      return true
    }catch(e){
      const errors={
        '401':tr('Session expired. Please sign in again.','此次登入已結束，請重新登入。'),
        '403':tr('You do not have permission.','你沒有這項權限。'),
        '400':tr('Check your entries and date.','請核對輸入內容及日期。'),
        '409':tr('Progress changed elsewhere. Copy your draft, close it and refresh before retrying.','其他頁面已更新進度。請先複製草稿，關閉後重新整理再核對。'),
        '413':tr('Storage or request limit reached. Contact the organizer.','已達儲存或單次提交上限，請聯絡整理人。'),
        '429':tr('Too many replies. Try again in a minute.','回覆太頻繁，請一分鐘後重試。')
      }
      const photoErrors={
        image:tr('Check the images and try again. Use up to 4 different images.','請檢查圖片後重試，每次最多 4 張不同的圖片。'),
        photo_capacity:tr('Image storage is full. Contact the organizer.','圖片儲存空間已滿，請聯絡整理人。'),
        upload_busy:tr('Another upload is in progress. Try again shortly.','其他圖片正在上傳，請稍後再試。')
      }
      if(route==='minutes'){
        const messages={
          already_saved:tr('These minutes are already in Meetings. Close this draft and refresh.','這份紀錄已存入 Meetings，請關閉草稿並重新整理。'),
          draft_conflict:tr('This draft changed in another tab. Reopen it before confirming.','其他分頁已修改這份草稿，請重開後核對。'),
          english:tr('Check the remaining Chinese text before confirming.','請先核對尚未翻譯的中文。')
        }
        problem(messages[e.code]||errors[e.message]||tr('Save not confirmed. Reopen Meetings to check.','未能確認是否存妥，請重開會議頁核對。'))
        return false
      }
      if(body.review&&e.message==='409'){
        problem(e.code==='draft_conflict'?tr('Another tab saved a newer draft. Reopen meeting mode to check it.','另一頁面已儲存較新的草稿，請重開會議模式核對。'):tr('The agenda has changed. Check new replies or updated items, then publish again.','議程有變動。請核對新回覆或最新進度再發布。'))
        return false
      }
      problem(photoErrors[e.code]||errors[e.message]||tr('Save not confirmed. Keep your draft and check your connection.','尚未確認儲存結果，請保留草稿並檢查連線。'))
    }finally{writing.current=false;saving(false)}
  }
  function pageTo(name){
    if(name!==page)problem('')
    follow('');navigate(name);show(false);switchTab('updates');window.scrollTo(0,0)
  }
  function pick(id,order){
    if(order)orderItems(order)
    mark(id);switchTab(shared?'timeline':'updates')
    show(true)
    if(shared)window.scrollTo(0,0)
  }
  async function present(action,issue,order){
    if(!shared||!manager||writing.current||transmitting)return
    transmit(true);problem('')
    try{
      const ids=order||sequence
      const agenda=ids.includes(issue)?ids:undefined
      const next=await request('present',{action,issue,id:live?.id,agenda},action==='move'?snapshot.current:null)
      receive(next)
      disconnected(false)
      if(action!=='end'){
        const latest=snapshot.current.live
        if(latest?.mine&&latest.id===next.live?.id)pick(latest.issue,latest.agenda)
      }else if(next.finished){
        pageTo('meetings')
        open('minutes',next.finished)
      }else flash(tr('Hosting ended. No new replies or updates.','主持已結束，本次沒有新增回覆或進度。'))
    }catch(e){
      await refresh()
      if(action==='end'){
        flash(snapshot.current.live?.mine?tr('Could not finish. Retry End hosting.','尚未結束主持，請重試。'):tr('Check Meetings for your draft.','請到會議頁查看草稿。'),false)
        return
      }
      problem(e.code==='hosting'?tr('Someone else is hosting. Choose Follow to join.','其他人正在主持，可按跟隨加入。'):
        tr('Could not change the shared screen. Check the live item and retry.','未能切換共用畫面，請核對主持項目後再試。'))
    }finally{transmit(false)}
  }
  function select(id,order){
    follow('')
    if(live?.mine)return present('move',id,order)
    pick(id,order)
  }
  useEffect(()=>{
    if(!following)return
    if(!live||live.id!==following){follow('');return}
    if(modal||busy)return
    if(page!=='issues'||!full||current!==live.issue){
      navigate('issues');pick(live.issue,live.agenda)
    }
  },[live?.id,live?.issue,following,modal,busy,current,page,full])
  const resume=joined&&modal&&live.issue!==current&&board.issues.find(t=>t.id===live.issue)
  const pendingScreen=resume?tr('Host moved to #','主持人已切到 #')+resume.no+tr('. Finish editing to follow.','，完成編輯後會自動跟上。'):''
  function home(){pageTo('issues')}
  function go(id,to='updates'){
    pageTo('issues');filter({...startFilters,state:'All'});select(id,[]);switchTab(to)
  }
  function open(kind,item,reply){
    if(viewer&&kind!=='files'||!manager&&!['files','reply'].includes(kind)||kind==='admin'&&!session?.admin)return
    editing.current=!['edit','reply','confirm'].includes(kind)
    problem('')
    dialog({kind,item,reply})
  }
  function close(){editing.current=false;problem('');dialog(null)}
  function reveal(next,id,target){
    const chosen=next.issues.find(t=>t.id===id)
    if(!chosen)return
    const state=filters.state==='All'?'All':chosen.status==='Done'?'Done':'Open'
    filter({...filters,state,focus:'',search:'',group:filters.group===chosen.group?filters.group:''})
    orderItems([]);mark(id);show(true);switchTab(target==='replies'?'replies':'updates')
  }
  function save(next,id,target){
    try{
      if(shared||!initial.ok||stale) return false
      saveBoard(next,board)
    }catch(e){ if(e.message==='stale')conflict(true);return false }
    replace({board:next})
    close()
    if(target==='meetings')pageTo('meetings')
    else if(target==='restore'){pageTo('issues');mark(null);filter({...startFilters,state:next.issues.some(t=>t.status!=='Done')?'Open':'All'})}
    else if(id)reveal(next,id,target)
    flash(tr('Saved in this browser','已儲存在此瀏覽器'))
    return true
  }
  function startReview(){
    if(shared&&manager){close();pageTo('review')}
  }
  const tabs=[['issues',LayoutList,tr('Items','清單')],['meetings',CalendarDays,tr('Meetings','會議')],['inbox',Inbox,tr('Replies','回覆')]]
  const props={board,save,close,session,busy,manager,commit:shared?commit:null}
  const awaiting=shared?board.issues.reduce((n,t)=>n+t.events.filter(e=>e.type==='reply'&&e.reviewed==='').length,0):0
  return <Sync.Provider value={{busy,error:syncError,pendingScreen}}>
    <header><div className="shell nav">
      <button className="brand" onClick={()=>pageTo('issues')}><span><MessagesSquare size={22} strokeWidth={2.1}/></span>Meeting Desk</button>
      <nav ref={rail}>{tabs.map(([value,Icon,name])=><button key={value} aria-current={page===value?'page':undefined} onClick={()=>pageTo(value)}><Icon size={17}/>{name}{value==='inbox'&&awaiting>0&&<span className="count">{awaiting}</span>}</button>)}</nav>
      <div className="tools">
        {session?.admin&&<button className="manageAccess" onClick={()=>open('admin')} aria-label={tr('Manage access','權限管理')}><Users size={16}/><span>{tr('Access','權限管理')}</span></button>}
        {shared?<><button className="cloud" aria-label={badge} title={tr('My access and sign out','我的權限及登出')} onClick={()=>open('files')}><Cloud size={16}/>{badge}</button>
        <IconButton label={tr('Refresh shared list','重新整理共用清單')} icon={RefreshCw} onClick={()=>refresh(true)}/></>:
        <button className="local" onClick={()=>open('files')}><HardDrive size={15}/>{isDemo(board)?tr('Local demo','本機試用'):tr('Local workspace','本機工作區')}</button>}
        <button className="language" onClick={toggle} aria-label={tr('中文','English')}><Languages size={16}/>{tr('中文','EN')}</button>
        {!shared&&<IconButton icon={FolderOpen} label={tr('Workspace files','工作區檔案')} onClick={()=>open('files')}/>}
      </div>
    </div></header>
    <div className="shell content">
      {shared&&!modal&&page==='issues'&&<Message error>{syncError}</Message>}
      {live&&<LiveBanner {...{live,joined,board,follow,present}} transmitting={busy||transmitting}/>}
      {offline&&<Message error>{tr('Connection lost. Showing the last received copy. Refresh or sign in again.','未能同步，顯示上次收到的資料。請重新整理或重新登入。')}</Message>}
      {!shared&&!initial.ok&&<Message error>{tr('Browser storage is unavailable or unreadable. Saving is paused to protect existing data.','瀏覽器無法讀取本機資料，為保護原有紀錄已暫停儲存。')}</Message>}
      {stale&&<Message error>{tr('This workspace changed in another tab. Copy any drafts, then reload before saving.','其他分頁已更新工作區，請先複製草稿再重新載入。')}</Message>}
      {page==='review'&&shared&&manager&&<ReviewDesk {...{board,busy,commit,refresh}} leave={()=>pageTo('issues')}/>}
      {page==='issues'&&<Tracker startReview={startReview} {...{board,current,sequence,select,tab,switchTab,open,full,filters,manager,shared,busy,viewer,live,present,transmitting,joined,home}} change={f=>{filter(f);switchTab('updates');show(false)}} back={()=>show(false)}/>}
      {page==='meetings'&&<History previewing={modal?.kind==='minutes'} startReview={shared?startReview:null} key={board.meetings.length} {...{board,go,open,manager,viewer}}/>}
      {page==='inbox'&&(shared?<SharedInbox {...{board,go,open,manager,busy}}/>:<Replies {...{board,save,go}}/>)}
    </div>
    {modal?.kind==='admin'&&session?.admin&&<Admin session={session} close={close}/>}
    {modal?.kind==='minutes'&&shared&&manager&&<Minutes id={modal.item} {...props}/>}
    {modal?.kind==='meeting'&&<Meeting {...props}/>}
    {['edit','new'].includes(modal?.kind)&&<IssueEditor {...props} item={modal.item} reply={modal.reply}/>}
    {modal?.kind==='confirm'&&<Confirmation {...props} item={modal.item} reply={modal.reply}/>}
    {modal?.kind==='reply'&&(shared?<SharedReply {...props} item={modal.item}/>:<ReplyForm {...props} item={modal.item}/>)}
    {modal?.kind==='files'&&(shared?<SharedFiles {...props}/>:<FileDesk {...props}/>)}
    <div className={'toast'+(toast?' visible':'')} role="status">{toast?.success&&<CheckCircle2 size={17}/>}{toast?.message}</div>
  </Sync.Provider>
}
createRoot(document.getElementById('root')).render(<Root/>)
