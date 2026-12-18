import {PendingMinutes} from './Minutes.jsx'
import {useRail} from './Motion.jsx'
import {reportRows,whenHosted} from './minutes.js'
import {agenda as agendaEntries} from './review.js'
import {excel,pdf,records} from './reports.js'
import {Pictures} from './Photos.jsx'
import React,{useState} from 'react'
import {BookOpen,CalendarDays,ChevronRight,ClipboardList,Download,Printer,Sparkles,FileSpreadsheet,FileText} from 'lucide-react'
import {Button,CopyButton,Status,Message,useLocale} from './ui.jsx'
import {byDate,dateLabel,download,listEntries,sheetRow,today,updateText} from './model.js'

export function History({previewing,startReview,board,open,go,manager,viewer}){
  const {tr,lang,label}=useLocale()
  const meetings=board.meetings.slice().sort(byDate)
  const [id,select]=useState(board.meetings[0]?.id||'agenda')
  const rail=useRail(id)
  const agenda=id==='agenda'
  const meeting=meetings.find(m=>m.id===id)
  const [manual,copy]=useState('')
  const title=agenda?tr('Next agenda','下次議程'):meeting.title
  const date=agenda?'':dateLabel(meeting.date,lang,true)
  const hosted=!!meeting?.minutes
  const rows=agenda?agendaEntries(board.issues):hosted?reportRows(board,meeting):
    board.issues.flatMap(t=>t.events.filter(e=>e.meeting===id).map(e=>({t,e}))).sort((a,b)=>a.t.no-b.t.no)
  const [pending,wait]=useState(false)
  const [error,warn]=useState('')
  async function exportFile(mode){
    if(pending||viewer)return
    wait(true);warn('')
    try{
      const input={title,date:meeting?.date||today(),lines:records(rows,agenda,lang,hosted?s=>s:label),lang:hosted?'en':lang}
      const file=mode==='pdf'?await pdf(input):excel(input)
      download((agenda?'Agenda-':'Minutes-')+input.date+'.'+mode,file)
    }catch{warn(tr('Unable to export. Try Print or Copy.','無法匯出，請嘗試列印或複製。'))}
    finally{wait(false)}
  }
  const updated=e=>hosted?'Meeting '+meeting.date:(agenda?tr('Last updated ','最後更新 '):tr('Meeting update ','當次進度 '))+dateLabel(e?.date,lang,true)
  const body=e=>(agenda?updateText(e):e?.text)||(e?.images?.length?tr('Image attached','附有圖片'):tr('No update text recorded','未記錄進度內容'))
  const itemName=(t,e)=>(!agenda&&e?.itemTitle)||t.title
  const deadline=(t,e)=>agenda?t.due:e?.due
  const text=[title,hosted?meeting.date+' · '+whenHosted(meeting)+' · '+meeting.host:date,...rows.map(({t,e})=>[
    '#'+t.no+' '+itemName(t,e)+(t.group==='A&A'?'  (A&A)':''),
    [updated(e),hosted?e.status:label(agenda?t.status:e.status),!agenda&&sheetRow(e)?e.by:''].filter(Boolean).join('  /  '),
    body(e),
    (agenda?t.action:e.action)&&(hosted?'Next action — ':tr('Next action — ','下一步行動　'))+(agenda?t.action:e.action),
    deadline(t,e)&&(hosted?'Due ':tr('Due ','期限 '))+deadline(t,e)
  ].filter(Boolean).join('\n'))].filter(Boolean).join('\n\n')
  function choose(value){select(value);copy('')}
  return <main>
    <div className="pageTitle"><h1>{tr('Meetings','會議紀錄')}</h1>{manager&&<div className="actions"><Button icon={Sparkles} onClick={()=>open('meeting')}>{tr('New meeting','新增會議')}</Button>{startReview&&<Button kind="primary" icon={ClipboardList} onClick={startReview}>{tr('Meeting mode','會議模式')}</Button>}</div>}</div>
    <div className="meetingColumns">
      <aside className="panel meetingList" ref={rail}>
        {manager&&startReview&&<PendingMinutes open={open} paused={previewing} count={meetings.length}/>}

        <button aria-pressed={agenda} onClick={()=>choose('agenda')}><ClipboardList size={18}/>{tr('Next agenda','下次議程')}</button>
        {meetings.map(m=><button key={m.id} aria-pressed={id===m.id} onClick={()=>choose(m.id)}><CalendarDays size={18}/><span>{m.title}<small>{dateLabel(m.date,lang,true)}{m.minutes?' · '+m.started.slice(11,16):''}</small></span></button>)}
      </aside>
      <section className="panel groupPanel">
        <div className="panelHeading"><div key={id}><h2>{title}</h2>{date&&<time>{date}{hosted?' · '+whenHosted(meeting)+' · '+meeting.host:''}</time>}</div>
          {!viewer&&<div className="actions"><CopyButton value={text} onFail={copy}>{tr('Copy','複製')}</CopyButton>
            <Button icon={Download} onClick={()=>download('Meeting-'+(meeting?.date||today())+'.txt',text,'text/plain')}>TXT</Button>
            <Button icon={FileSpreadsheet} disabled={pending} onClick={()=>exportFile('xlsx')}>Excel</Button>
            <Button icon={FileText} disabled={pending} onClick={()=>exportFile('pdf')}>{pending?tr('Preparing…','準備中…'):'PDF'}</Button>
            <Button icon={Printer} onClick={()=>window.print()}>{tr('Print','列印')}</Button>
          </div>}
        </div>
        <Message error>{error}</Message>
        {manual&&<textarea autoFocus value={manual} readOnly onFocus={e=>e.target.select()}/>}
        {rows.map(({t,e,lines})=><article className="minutes" key={agenda?t.id:e.id}>
          <button className="issueLink" onClick={()=>go(t.id)}>#{t.no} {itemName(t,e)}<ChevronRight size={16}/></button>
          <div className="actions"><b>{updated(e)}</b>
            {!agenda&&sheetRow(e)&&<span>{e.by}</span>}
            {t.group==='A&A'&&<span className="aa">A&amp;A</span>}
            {agenda?<Status status={t.status}/>:e.status&&<Status status={e.status}/>}
            {deadline(t,e)&&<time>{tr('Due ','期限 ')}{dateLabel(deadline(t,e),lang,true)}</time>}</div>
          {lines?lines.map(line=><div className="reportLine" key={line.id}>
            <strong>{line.label}</strong><p className="multiline">{line.text}</p>
            <Pictures event={line.source} item={t}/>
          </div>):<><p className="multiline">{body(e)}</p><Pictures event={e} item={t}/></>}
          {(agenda?t.action:e?.action)&&<p className="nextLine"><strong>{tr('Next action','下一步行動')}</strong> {agenda?t.action:e.action}</p>}
        </article>)}
        {!rows.length&&<div className="empty"><BookOpen/>{tr('No items to discuss','沒有待議項目')}</div>}
      </section>
    </div>
  </main>
}
