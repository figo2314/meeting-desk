import React from 'react'
import {Count,useRail} from './Motion.jsx'
import {ChevronLeft,ChevronRight,House,MessageSquare,SquarePen,Radio,Target,CalendarDays,MonitorPlay,MonitorStop} from 'lucide-react'
import {Button,Status,useLocale} from './ui.jsx'
import {latestUpdate,dateLabel,publishedOn,byDate} from './model.js'

export function LiveBanner({live,joined,board,follow,present,transmitting}){
  const {tr}=useLocale()
  const item=board.issues.find(t=>t.id===live.issue)
  if(!item)return null
  return <div className="liveStrip">
    <div className="liveOwner"><Radio size={17}/><strong>{live.mine?tr('Hosting','主持中'):joined?tr('Following','正在跟隨'):tr('Live meeting','會議進行中')}</strong>
      {!live.mine&&<span> · {live.host}</span>}</div>
    <div className="liveTopic" aria-live="polite">#{item.no}　{item.title}</div>
    {live.mine?<Button icon={MonitorStop} disabled={transmitting} onClick={()=>present('end')}>{tr('End hosting','結束主持')}</Button>:
      <Button kind={joined?'':'primary'} onClick={()=>follow(joined?'':live.id)}>{joined?tr('Stop following','停止跟隨'):tr('Follow','跟隨')}</Button>}
  </div>
}

export function LiveItem({item,agenda,home,select,tab,switchTab,open,manager,busy,viewer,live,present,transmitting,joined,EventBody,Events}){
  const {tr,lang}=useLocale()
  const latest=latestUpdate(item)
  const index=agenda.indexOf(item.id)
  const rail=useRail(tab,item.id)
  const replies=item.events.filter(e=>e.type==='reply')
  const updates=item.events.filter(e=>e.type==='update')
  const all=tab==='timeline'
  const events=(all?item.events:tab==='replies'?replies:updates).slice().sort(byDate)
  const dates=value=>dateLabel(value,lang,true)
  const moving=busy||transmitting
  return <main className="itemDesk" data-live={joined||live?.mine||undefined}>
    <div className="itemNav">
      <Button icon={House} aria-label={tr('Home','首頁')} onClick={home} disabled={moving}>{tr('Home','首頁')}</Button>
      <div className="stepControls">
        <Button disabled={index<=0||moving} icon={ChevronLeft} onClick={()=>select(agenda[index-1])}>{tr('Previous','上一項')}</Button>
        <span className="stepIndex"><Count value={index+1}/> / {agenda.length}
          <i className="agendaTrack" aria-hidden="true"><i style={{transform:'scaleX('+((index+1)/agenda.length)+')'}}/></i>
        </span>
        <Button disabled={index<0||index>=agenda.length-1||moving} onClick={()=>select(agenda[index+1])}>{tr('Next','下一項')}<ChevronRight size={16}/></Button>
      </div>
      {manager&&!live&&<Button icon={MonitorPlay} disabled={moving} onClick={()=>present('start',item.id,agenda)}>{tr('Start hosting','開始主持')}</Button>}
      {joined&&<small>{tr('Browsing pauses following.','自行切換會暫停跟隨。')}</small>}
    </div>
    <article key={item.id} className="panel focusedItem">
      <div className="focusHead">
        <div>
          <h1><span>#{item.no}</span> {item.title}</h1>
          <div className="focusMeta"><Status status={item.status}/>
            <span>{item.group}</span>
            {publishedOn(item)&&<span>{tr('Published ','發布 ')}{dates(publishedOn(item))}</span>}
            {item.due&&<span><CalendarDays size={15}/>{tr('Due ','期限 ')}{dates(item.due)}</span>}
          </div>
        </div>
        {!viewer&&<div className="actions">
          <Button disabled={moving} kind={manager?'':'primary'} icon={MessageSquare} onClick={()=>open('reply',item)}>{tr('Reply','回覆')}</Button>
          {manager&&<Button disabled={moving} kind="primary" icon={SquarePen} onClick={()=>open('edit',item)}>{tr('Update','更新進度')}</Button>}
        </div>}
      </div>
      <div className="focusBody">
        <section className="focusProgress" aria-live="polite">
          <div className="rowBetween"><h2>{tr('Latest update','最新進度')}</h2>{latest&&<time dateTime={latest.date}>{dates(latest.date)}</time>}</div>
          <EventBody event={latest}/>
          {latest?.by&&<small>{latest.by}</small>}
          {item.action&&<div className="next"><strong><Target size={17}/>{tr('Next action','下一步行動')}</strong><p className="multiline">{item.action}</p></div>}
        </section>
        <section className="focusActivity">
          <div ref={rail} className="detailTabs">
            <button aria-pressed={all} onClick={()=>switchTab('timeline')}>{tr('Timeline','時間線')}</button>
            <button aria-pressed={tab==='replies'} onClick={()=>switchTab('replies')}>{tr('Replies','回覆')}<span><Count value={replies.length}/></span></button>
            <button aria-pressed={tab==='updates'} onClick={()=>switchTab('updates')}>{tr('Updates','進度')}<span><Count value={updates.length}/></span></button>
          </div>
          <div aria-live="polite" aria-relevant="additions text"><Events list={events} {...{tab,item,open,busy,manager}} shared/></div>
        </section>
      </div>
    </article>
  </main>
}
