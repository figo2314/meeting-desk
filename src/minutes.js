// Reports own the approved English wording. Original activity stays in the item's timeline.
export const needsEnglish=s=>/[\u3400-\u9fff]/.test(s)
export const sourceType=e=>e.type==='update'?'Update':'Reply'
export const whenHosted=m=>m.started.slice(11,16)+' – '+(m.ended.slice(0,10)===m.date?'':m.ended.slice(0,10)+' ')+m.ended.slice(11,16)
export function reportRows(board,meeting){
  const items=new Map(board.issues.map(t=>[t.id,t]))
  return meeting.minutes.map(row=>{
    const t=items.get(row.issue)
    const events=new Map(t.events.map(e=>[e.id,e]))
    const lines=row.entries.map(({id,text})=>{
      const source=events.get(id)
      return {id,text,source,label:sourceType(source)+' · '+source.by}
    })
    const text=lines.map(x=>x.label+'\n'+x.text).join('\n\n')
    return {t,e:{...row,id:row.issue,date:meeting.date,text,by:meeting.host},lines}
  })
}
export function noteFields(doc){
  return doc.minutes.flatMap((row,i)=>{
    const values=[{key:'title-'+i,i,field:'itemTitle',value:row.itemTitle,max:140}]
    row.entries.forEach((e,j)=>values.push({key:e.id,i,j,field:'text',value:e.text,max:3000}))
    values.push({key:'action-'+i,i,field:'action',value:row.action,max:600})
    return values
  })
}
export function canPublish(doc){
  return !!doc?.title.trim()&&!needsEnglish(doc.title)&&doc.minutes.length>0&&noteFields(doc).every(f=>
    (f.field==='action'||f.value.trim())&&f.value.length<=f.max&&!needsEnglish(f.value))
}
export function editReport(doc,field,value){
  const minutes=doc.minutes.slice()
  const row={...minutes[field.i]}
  if(field.field==='text'){
    row.entries=row.entries.slice()
    row.entries[field.j]={...row.entries[field.j],text:value}
  }else row[field.field]=value
  minutes[field.i]=row
  return {...doc,minutes}
}
