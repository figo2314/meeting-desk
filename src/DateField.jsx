import React,{useId,useState,useRef} from 'react'
import {createPortal} from 'react-dom'
import {CalendarDays,ChevronLeft,ChevronRight} from 'lucide-react'
import {Button,Dialog,IconButton,useLocale} from './ui.jsx'
import {dateLabel,today,isDate} from './model.js'

const two=n=>String(n).padStart(2,'0')

function Calendar({label,value,choose,close,optional}){
  const {tr,lang}=useLocale()
  const now=today()
  const [month,setMonth]=useState(()=>(isDate(value)?value:now).slice(0,7))
  const first=new Date(month+'-01T12:00:00Z')
  const count=new Date(first).setUTCMonth(first.getUTCMonth()+1,0)
  const headings=tr(['Mo','Tu','We','Th','Fr','Sa','Su'],['一','二','三','四','五','六','日'])
  const skip=(first.getUTCDay()+6)%7
  function turn(n){
    first.setUTCMonth(first.getUTCMonth()+n)
    setMonth(first.toISOString().slice(0,7))
  }
  return createPortal(<Dialog title={label} close={close} className="dateDialog">
    <div className="dateSheet">
      <div className="rowBetween">
        <IconButton label={tr('Previous month','上個月')} icon={ChevronLeft} disabled={month==='0001-01'} onClick={()=>turn(-1)}/>
        <strong aria-live="polite">{first.toLocaleDateString(lang==='zh'?'zh-HK':'en-GB',{month:'long',year:'numeric',timeZone:'UTC'})}</strong>
        <IconButton label={tr('Next month','下個月')} icon={ChevronRight} disabled={month==='9999-12'} onClick={()=>turn(1)}/>
      </div>
      <div className="days">
        {headings.map(d=><span key={d}>{d}</span>)}
        {Array.from({length:skip},(_,i)=><i key={i}/>)}
        {Array.from({length:new Date(count).getUTCDate()},(_,i)=>{
          const date=month+'-'+two(i+1)
          return <button type="button" key={date} onClick={()=>choose(date)} aria-label={dateLabel(date,lang,true)}
            aria-pressed={date===value} aria-current={date===now?'date':undefined}>{i+1}</button>
        })}
      </div>
      <div className="rowBetween">
        <Button kind="link" onClick={()=>choose(now)}>{tr('Today','今天')}</Button>
        {optional&&<Button kind="link" onClick={()=>choose('')}>{tr('Clear date','清除日期')}</Button>}
      </div>
    </div>
  </Dialog>,document.body)
}

export function DateField({label,value='',onChange,name,disabled,required=false}){
  const {tr}=useLocale()
  const id=useId(),input=useRef(null)
  const [draft,edit]=useState(value)
  const [open,show]=useState(false)
  const invalid=draft!==''&&!isDate(draft)
  const [touched,touch]=useState(false)
  const hint=tr('Use a valid date in YYYY-MM-DD format.','請輸入有效日期，格式為年-月-日。')
  function change(next){
    const date=next.replaceAll('/','-')
    edit(date)
    input.current.setCustomValidity(date&&!isDate(date)?hint:'')
    onChange?.(isDate(date)?date:'')
  }
  function choose(next){
    change(next)
    show(false)
    input.current.focus()
  }
  return <div className="field dateField">
    <label htmlFor={id}>{label}</label>
    <div className="dateInput">
      <input ref={input} id={id} type="text" name={name} value={draft} autoComplete="off" maxLength={10}
        disabled={disabled} required={required} placeholder={tr('YYYY-MM-DD','年-月-日')}
        onChange={e=>change(e.target.value)} onBlur={()=>touch(true)} onInvalid={()=>touch(true)}
        aria-invalid={!!(touched&&invalid&&!disabled)} aria-describedby={touched&&invalid?id+'-help':undefined}/>
      <IconButton icon={CalendarDays} disabled={disabled} label={tr('Choose date for ','選擇日期 · ')+label} onClick={()=>show(true)}/>
    </div>
    {touched&&invalid&&!disabled&&<small className="error" id={id+'-help'}>{hint}</small>}
    {open&&<Calendar label={label} value={draft} choose={choose} close={()=>show(false)} optional={!required}/>}
  </div>
}
