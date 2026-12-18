import {LiveItem} from './LiveItem.jsx'
import {Count,ItemScene,Ring,useRail} from './Motion.jsx'
import {Pictures} from './Photos.jsx'
import React from 'react'
import {flags,ranked} from './review.js'
import {Reason} from './ReviewDesk.jsx'
import {Review} from './Shared.jsx'
import {MonitorPlay,ArrowDownUp,Clock3,Inbox,ClipboardList,CalendarDays,ChevronLeft,ChevronRight,CornerDownRight,History,ListFilter,MessageSquare,MessagesSquare,Plus,Search,Sparkles,Target} from 'lucide-react'
import {Button,Dialog,IconButton,Select,Status,useLocale} from './ui.jsx'
import {byDate,latestUpdate,dateLabel,groups,listEntries,publishedOn,sheetRow,supplier,updateText} from './model.js'

function EventBody({event}){
  const {tr}=useLocale()
  const text=updateText(event)
  return <>
    {(text||!event?.images?.length)&&<p className="multiline">{text||tr('No update text recorded','未記錄進度內容')}</p>}
    <Pictures event={event}/>
    {event&&text!==event.text&&<details className="sourceNotes">
      <summary>{tr('Original entry and notes','原始紀錄與備註')}</summary>
      <p className="multiline">{event.text}</p>
    </details>}
  </>
}

function Events({list,tab,item,manager,open,busy,shared}){
  const {tr,lang}=useLocale()
  return (
    <div className="timeline" key={tab}>
      {list.map(e=><div className="event" key={e.id}>
        <div className="eventMeta">{tab==='timeline'&&<strong>{e.type==='reply'?tr('Reply','回覆'):tr('Progress','進度')}</strong>}<time dateTime={e.date}>{dateLabel(e.date,lang,true)}</time>
          {e.status&&<Status status={e.status}/>}
          {(e.type==='reply'||sheetRow(e)||e.by?.endsWith(' (LEAD)'))&&<span>{e.by}</span>}</div>
        <EventBody event={e}/>
        {e.type==='reply'&&<Review {...{item,open,busy}} manager={shared&&manager} reply={e}/>}
        {e.type==='update'&&e.previousDue!==undefined&&<p className="dueHistory"><CalendarDays size={14}/>
          {e.previousDue&&e.due&&e.due>e.previousDue?tr('Extended','延期'):tr('Due date','期限')} · {dateLabel(e.previousDue,lang,true)} → {dateLabel(e.due,lang,true)}</p>}
        {e.action&&<p className="then"><CornerDownRight size={13}/>{e.action}</p>}
      </div>)}
      {!list.length&&<div className="empty compact"><MessagesSquare size={22}/>{tab==='replies'?tr('No replies yet','暫無回覆'):tr('No earlier updates','暫無過往進度')}</div>}
    </div>
  )
}

function Detail({rows,index,select,edit,respond,tab,switchTab,back,manager,open,busy,shared,viewer}){
  const {tr,lang}=useLocale()
  const {t:item,e:latest}=rows[index]
  const replies=item.events.filter(e=>e.type==='reply')
  const earlier=item.events.filter(e=>e.type==='update'&&e!==latest)
  const list=(tab==='timeline'?item.events.slice():tab==='replies'?replies:earlier).sort(byDate)
  return <Dialog large title={tr('Item #','項目 #')+item.no} close={back}>
    <div className="detailTop">
      <div className="actions"><Status status={item.status}/>
        {item.group==='A&A'&&<span className="aa">A&amp;A</span>}
        {publishedOn(item)&&<time dateTime={publishedOn(item)}>{tr('Published ','發布日期 ')}{dateLabel(publishedOn(item),lang,true)}</time>}
        {item.due&&<time dateTime={item.due}><CalendarDays size={14}/>{tr('Due ','期限 ')}{dateLabel(item.due,lang,true)}</time>}
      </div>
      <h2>{item.title}</h2>
      {tab!=='timeline'&&<div className="context latest">
        <div className="rowBetween"><strong>{tr('Latest update','最後進度')}</strong>
          {latest&&<time dateTime={latest.date}>{dateLabel(latest.date,lang,true)}</time>}
        </div>
        <EventBody event={latest}/>
        {(sheetRow(latest)||latest?.by?.endsWith(' (LEAD)'))&&<small>{latest.by}</small>}
      </div>}
      {item.action&&<div className="next"><strong><Target size={16}/>{tr('Next action','下一步行動')}</strong>
        <p className="multiline">{item.action}</p></div>}
    </div>
    <div className="detailTabs">
      {shared&&<button aria-pressed={tab==='timeline'} onClick={()=>switchTab('timeline')}><Clock3 size={15}/>{tr('Timeline','時間線')}</button>}
      <button aria-pressed={tab==='updates'} onClick={()=>switchTab('updates')}><History size={16}/>{tr('Earlier updates','過往進度')}<span>{earlier.length}</span></button>
      <button aria-pressed={tab==='replies'} onClick={()=>switchTab('replies')}><MessageSquare size={15}/>{tr('Replies','回覆')}<span>{replies.length}</span></button>
    </div>
    <Events {...{list,tab,item,manager,open,busy,shared}}/>
    <div className="foot detailFooter">
      <div className="browse">
        <IconButton disabled={index===0} icon={ChevronLeft} label={tr('Previous item','上一項')} onClick={()=>select(rows[index-1].t.id)}/>
        <span>{index+1} / {rows.length}</span>
        <IconButton disabled={index===rows.length-1} icon={ChevronRight} label={tr('Next item','下一項')} onClick={()=>select(rows[index+1].t.id)}/>
      </div>
      {!viewer&&<Button kind={manager?'':'primary'} icon={MessageSquare} onClick={respond}>{tr('Reply','回覆')}</Button>}
      {manager&&<Button kind="primary" icon={Plus} onClick={edit}>{tr('Add update','新增進度')}</Button>}
    </div>
  </Dialog>
}

export function Tracker({sequence,live,present,transmitting,joined,home,startReview,board,current,select,tab,switchTab,open,full,back,filters,change,manager,shared,busy,viewer}){
  const {lang,tr,label}=useLocale()
  const {state,search,order,group,focus}=filters
  const segments=useRail(state,full)
  if(shared&&full){
    const selected=board.issues.find(t=>t.id===current)
    if(selected){
      const agenda=(joined||live?.mine)&&live?.issue===current?live.agenda:
        sequence.includes(current)?sequence:board.issues.slice().sort((a,b)=>a.no-b.no).map(t=>t.id)
      return <ItemScene item={selected} index={agenda.indexOf(current)} synced={joined||live?.mine} {...{board,filters}}>
        <LiveItem item={selected} {...{agenda,home,select,tab,switchTab,open,manager,busy,viewer,live,present,transmitting,joined,Events,EventBody}}/>
      </ItemScene>
    }
  }
  const update=patch=>change({...filters,...patch})
  const vendor=supplier(board)
  const total=board.issues.length
  const done=board.issues.filter(t=>t.status==='Done').length
  const q=search.trim().toLowerCase()
  const priority=shared?ranked(board.issues):[]
  const quick=[
    ['review',Inbox,tr('Awaiting review','待主辦方確認')],
    ['overdue',CalendarDays,tr('Overdue','已逾期')],
    ['stale',Clock3,tr('No update · 14d+','14 天未更新')]
  ]
  const issues=board.issues.filter(t=>{
    if(focus&&!flags(t)[focus])return false
    if(group&&t.group!==group)return false
    if(!q)return true
    if(/^#\d+$/.test(q))return t.no===Number(q.slice(1))
    return ['#'+t.no,t.title,t.action,t.group,publishedOn(t),t.status,label(t.status),...t.events.flatMap(e=>[e.text,e.date,e.action,e.type==='reply'?e.by:''])].join(' ').toLowerCase().includes(q)
  })
  const closed=issues.filter(t=>t.status==='Done').length
  const options=[['Open',tr('Pending','待跟進'),issues.length-closed],['Done',label('Done'),closed],['All',tr('All','全部'),issues.length]]
  const visible=issues.filter(t=>state==='All'||(state==='Open'?t.status!=='Done':t.status==='Done'))
  const rows=order==='priority'?ranked(visible).map(({t})=>({t,e:latestUpdate(t)})):listEntries(visible,order)
  const index=rows.findIndex(({t})=>t.id===current)
  const item=rows[index]?.t
  const orderIds=q&&rows.length===1?board.issues.slice().sort((a,b)=>a.no-b.no).map(t=>t.id):rows.map(r=>r.t.id)
  return <ItemScene {...{board,filters}}><main>
    <div className="pageTitle">
      <div className="pageHeading">
        <h1>{vendor&&vendor+' '}{tr('Pending List','待辦清單')}</h1>
        <div className="progressGroup" title={tr('Overall completion','完成比例')}>
          <Ring value={done} total={total}/>
          <span><Count value={done}/>/{total} {tr('complete','已完成')}</span>
        </div>
      </div>
      {manager?<div className="actions">
        <Button icon={Plus} onClick={()=>open('new')}>{tr('New item','新增項目')}</Button>
        {shared?<><Button icon={ClipboardList} onClick={startReview}>{tr('Prepare minutes','準備會議紀錄')}</Button>
        {!live&&<Button kind="primary" icon={MonitorPlay} disabled={!rows.length||transmitting} onClick={()=>present('start',rows[0].t.id,orderIds)}>{tr('Start hosting','開始主持')}</Button>}</>:<Button icon={Sparkles} kind="primary" onClick={()=>open('meeting')}>{tr('New meeting','新增會議')}</Button>}
      </div>:<p className="hint">{viewer?tr('View only. Open an item to see its history.','唯讀模式。點開項目查看歷史紀錄。'):tr('Open an item to reply or leave a note.','點開項目即可回覆或備註。')}</p>}
    </div>
    {shared&&<div className="priorityBar">
      {quick.map(([id,Icon,name])=><button key={id} type="button" aria-pressed={focus===id} onClick={()=>update({focus:focus===id?'':id,state:focus===id?'Open':'All',group:'',search:''})}>
        <Icon size={15}/>{name}<strong>{priority.filter(x=>x.f[id]).length}</strong>
      </button>)}
      {focus&&<Button kind="link" onClick={()=>update({focus:'',state:'Open'})}>{tr('Clear','清除')}</Button>}
    </div>}
    <section className="panel register">
      <div className="listControls">
        <div className="segments" ref={segments}>{options.map(([key,text,count])=>
          <button type="button" key={key} aria-pressed={state===key} onClick={()=>update({state:key})}>{text}<span><Count value={count}/></span></button>)}</div>
        <div className="filters">
          <div className="searchbox"><Search size={17}/><input type="search" placeholder={tr('Search items or updates…','搜尋編號、項目或進度…')} aria-label={tr('Search items or updates','搜尋項目或進度')} value={search} onChange={e=>update({search:e.target.value})}/></div>
          <Select icon={ListFilter} value={group} onChange={e=>update({group:e.target.value})} aria-label={tr('Filter by category','依類別篩選')}>
            <option value="">{tr('All categories','所有類別')}</option>{groups.map(g=><option key={g} value={g}>{g==='General'?tr('General','一般'):g}</option>)}
          </Select>
          <Select icon={ArrowDownUp} value={order} onChange={e=>update({order:e.target.value})} aria-label={tr('Sort items','排列項目')}>
            {shared&&<option value="priority">{tr('Priority','優先次序')}</option>}
            <option value="newest">{tr('Newest first','最新優先')}</option>
            <option value="oldest">{tr('Oldest first','最舊優先')}</option>
            <option value="number">{tr('Item number','按編號')}</option>
          </Select>
        </div>
      </div>
      <div className="listHead issueGrid" aria-hidden="true"><span>#</span><span>{tr('Item','項目')}</span><span>{tr('Latest update','最後進度')}</span><span>{tr('Dates','日期')}</span><span>{tr('Status','狀態')}</span></div>
      <div className="issueList">
        {rows.map(({t,e})=>{
          const n=t.events.filter(entry=>entry.type==='reply').length
          const f=flags(t)
          const text=updateText(e)
          const published=publishedOn(t)
          const photos=shared&&t.events.some(entry=>entry.images?.length)
          return <div key={t.id} className="issueRow issueGrid" data-row={t.no} data-done={t.status==='Done'}>
            <span className="issueNo">#{t.no}</span>
            <span className="issueText"><button className="issueLauncher" type="button" aria-label={'#'+t.no+' '+t.title} aria-haspopup={shared?undefined:'dialog'} aria-expanded={full&&current===t.id} onClick={()=>select(t.id,orderIds)}><strong>{t.title}</strong></button>
              {(t.group==='A&A'||n>0||photos||shared&&(f.overdue||f.stale||f.review))&&<span className="rowMeta">
                {t.group==='A&A'&&<span className="aa">A&amp;A</span>}
                {shared&&<Reason f={f}/>}
                {!!n&&!f.review&&<span><MessageSquare size={12}/>{n}</span>}
                {photos&&<Pictures item={t} summary/>}
              </span>}
            </span>
            <div className="summaryColumn"><span className={'summaryText'+(text?'':' missing')}>{text||(e?.images?.length?tr('Image attached','附有圖片'):tr('No update text recorded','未記錄進度內容'))}</span>
              {shared&&f.newest&&<span className="replySnippet">{tr('Reply · ','回覆 · ')}{dateLabel(f.newest.date,lang,true)}　{f.newest.text||tr('Image attached','附有圖片')}</span>}</div>
            <span className="datePair">
              <span>{tr('Published','發布日期')}</span><time dateTime={published||undefined}>{dateLabel(published,lang,true)}</time>
              <span>{tr('Last updated','最後更新')}</span><time dateTime={e?.date}>{dateLabel(e?.date,lang,true)}</time>
            </span>
            <Status status={t.status}/><ChevronRight size={16} className="chevron"/>
          </div>
        })}
        {!total?<div className="empty"><ClipboardList size={30}/><h3>{tr('No items yet','尚無項目')}</h3>
          {manager&&<Button icon={Plus} onClick={()=>open('new')}>{tr('Add the first item','新增第一個項目')}</Button>}</div>:
          !rows.length&&<div className="empty"><Search size={30}/><h3>{tr('No matching items','找不到相符項目')}</h3>
            <Button onClick={()=>update({state:'All',search:'',group:'',focus:''})}>{tr('Clear filters','清除篩選')}</Button></div>}
      </div>
    </section>
    {full&&item&&<Detail key={item.id} {...{rows,index,select,tab,switchTab,back,manager,open,busy,shared,viewer}}
      edit={()=>open('edit',item)} respond={()=>open('reply',item)}/>}
  </main></ItemScene>
}
