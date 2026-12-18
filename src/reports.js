import {strToU8,zipSync} from 'fflate'
import {publishedOn,updateText} from './model.js'

export function records(rows,agenda,lang,label){
  return rows.map(({t,e})=>({
    no:'#'+t.no,title:(!agenda&&e?.itemTitle)||t.title,group:t.group,
    published:publishedOn(t),updated:e?.date||'',status:label(agenda?t.status:e?.status)||'',
    progress:(agenda?updateText(e):e?.text)||(e?.images?.length?(lang==='zh'?'附有圖片':'Image attached'):''),
    action:(agenda?t.action:e?.action)||'',due:(agenda?t.due:e?.due)||''
  }))
}
const xml=v=>String(v).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const type='application/vnd.openxmlformats-officedocument.spreadsheetml.'
const declaration='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
export function excel({title,date,lines,lang}){
  const archive={}
  const add=(p,s)=>{archive[p]=strToU8(declaration+s)}
  add('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+['workbook','worksheets/sheet1','styles'].map((n,i)=>'<Override PartName="/xl/'+n+'.xml" ContentType="'+type+['sheet.main','worksheet','styles'][i]+'+xml"/>').join('')+'</Types>')
  function relations(p,links){
    add(p,'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+links.map(([kind,path],i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+rel+'/'+kind+'" Target="'+path+'"/>').join('')+'</Relationships>')
  }
  relations('_rels/.rels',[['officeDocument','xl/workbook.xml']])
  relations('xl/_rels/workbook.xml.rels',[['worksheet','worksheets/sheet1.xml'],['styles','styles.xml']])
  add('xl/workbook.xml','<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><sheets><sheet name="Meeting Desk" sheetId="1" r:id="rId1"/></sheets></workbook>')
  const fills=['none','gray125','FF007769','FFEDF6F5','FFF5F8F9']
  const fonts=[['FF233A41',11],['FFFFFFFF',14],['FF005D54',11]]
  add('xl/styles.xml','<styleSheet xmlns="'+ns+'"><fonts count="3">'+fonts.map(([c,size],i)=>'<font>'+(i?'<b/>':'')+'<sz val="'+size+'"/><color rgb="'+c+'"/><name val="Calibri"/></font>').join('')+'</fonts><fills count="5">'+fills.map((v,i)=>'<fill><patternFill patternType="'+(i<2?v:'solid')+'">'+(i<2?'':'<fgColor rgb="'+v+'"/><bgColor indexed="64"/>')+'</patternFill></fill>').join('')+'</fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4">'+[[0,0],[1,2],[2,3],[0,4]].map(([font,fill])=>'<xf numFmtId="0" fontId="'+font+'" fillId="'+fill+'" borderId="0" xfId="0" applyFill="1" applyFont="1" applyAlignment="1"><alignment vertical="center" wrapText="1" indent="1"/></xf>').join('')+'</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>')
  const widths=[11,35,15,16,18,18,70,46,16]
  function row(n,cells,style,height){
    // Explicit inline text keeps user-supplied formula-like strings inert in Excel.
    return '<row r="'+n+'" ht="'+height+'" customHeight="1">'+cells.map((value,i)=>'<c r="'+String.fromCharCode(i+65)+n+'" t="inlineStr" s="'+style+'"><is><t xml:space="preserve">'+xml(value)+'</t></is></c>').join('')+'</row>'
  }
  const fields=lang==='zh'?['編號','項目','分類','發布日期','更新日期','狀態','進度','下一步','期限']:['No.','Item','Category','Published','Updated','Status','Progress','Next action','Due date']
  const content=lines.map((v,i)=>{
    const values=[v.no,v.title,v.group,v.published,v.updated,v.status,v.progress,v.action,v.due]
    const rows=Math.max(...values.map((text,j)=>text.split('\n').reduce((sum,l)=>sum+Math.max(1,Math.ceil(l.replace(/[^\x00-\x7f]/g,'xx').length/(widths[j]-4))),0)))
    return row(i+3,values,i%2?3:0,Math.min(408,Math.max(38,rows*17+13)))
  }).join('')
  add('xl/worksheets/sheet1.xml','<worksheet xmlns="'+ns+'"><sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane ySplit="2" topLeftCell="A3" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>'+widths.map((v,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+v+'" customWidth="1"/>').join('')+'</cols><sheetData>'+row(1,[[title,date].filter(Boolean).join('   /   ')],1,36)+row(2,fields,2,29)+content+'</sheetData><autoFilter ref="A2:I'+(lines.length+2)+'"/><mergeCells count="1"><mergeCell ref="A1:I1"/></mergeCells><pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>')
  return new Blob([zipSync(archive)],{type:type+'sheet'})
}

// Render in the browser so the local CJK fonts work with no external font requests.
export async function pdf({title,date,lines,lang}){
  const canvas=document.createElement('canvas')
  canvas.width=1190;canvas.height=1684
  const ctx=canvas.getContext('2d')
  ctx.scale(2,2)
  const pages=[]
  const green='#00766a',ink='#142d35',muted='#526b73'
  const tx=(en,zh)=>lang==='zh'?zh:en
  let y=0
  function font(size,bold){ctx.font=(bold?'600 ':'400 ')+size+'px "Segoe UI", "Microsoft JhengHei", sans-serif'}
  function text(value,x,line,size,color=ink,bold=false){font(size,bold);ctx.fillStyle=color;ctx.fillText(value,x,line)}
  function rule(at){ctx.fillStyle='#d8e3e5';ctx.fillRect(39,at,517,.65)}
  function page(){
    ctx.fillStyle='white';ctx.fillRect(0,0,595,842)
    ctx.fillStyle=green;ctx.fillRect(39,32,5,14)
    text('Meeting Desk',51,44,13,green,true)
    text('MEETING DESK',215,44,10,muted,true)
    if(date)text(date,476,44,10,muted)
    rule(60);rule(793)
    text('MEETING DESK',39,813,9,muted)
    text('Page '+(pages.length+1),506,813,9,muted)
    y=84
  }
  async function finish(){
    const bytes=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.94))
    if(!bytes)throw Error('pdf')
    pages.push(new Uint8Array(await bytes.arrayBuffer()))
  }
  async function block(value,size,colour,bold=false){
    font(size,bold)
    let line=''
    async function lineOut(){
      if(y>775){await finish();page()}
      text(line,39,y,size,colour,bold);y+=size*1.44;line=''
    }
    for(const token of value.replaceAll('\r','').split(/(\n|[ \t]+|[\u3000-\u9fff])/u)){
      if(!token)continue
      if(token==='\n'){await lineOut();continue}
      if(line&&ctx.measureText(line+token).width>511)await lineOut()
      if(!line&&!token.trim())continue
      if(ctx.measureText(token).width>511){
        for(const char of token){if(ctx.measureText(line+char).width>511)await lineOut();line+=char}
      }else line+=token
    }
    if(line)await lineOut()
  }
  page()
  await block(title,18,ink,true)
  y+=8
  for(const r of lines){
    if(y>690){await finish();page()}
    rule(y-10);y+=11
    await block(r.no+'   '+r.title,13,ink,true)
    await block([r.status,r.group,r.updated&&tx('Updated ','更新 ')+r.updated,r.due&&tx('Due ','期限 ')+r.due].filter(Boolean).join('   /   '),9.5,green,true)
    y+=6
    await block(r.progress||'—',11,ink)
    if(r.action){y+=4;await block(tx('Next action   ','下一步   ')+r.action,10.5,muted,true)}
    y+=21
  }
  await finish()
  canvas.width=canvas.height=0
  return packPages(pages)
}
export function packPages(pages){
  const chunks=[],offsets=[0]
  let length=0
  function put(v){const bytes=typeof v==='string'?strToU8(v):v;chunks.push(bytes);length+=bytes.length}
  function obj(id,header,stream){
    offsets[id]=length
    put(id+' 0 obj\n<< '+header+(stream?' /Length '+stream.length:'')+' >>\n')
    if(stream){put('stream\n');put(stream);put('\nendstream\n')}
    put('endobj\n')
  }
  put('%PDF-1.4\n')
  obj(1,'/Type /Catalog /Pages 2 0 R')
  obj(2,'/Type /Pages /Count '+pages.length+' /Kids ['+pages.map((_,i)=>(3+i*3)+' 0 R').join(' ')+']')
  pages.forEach((pic,i)=>{
    const id=3+3*i
    obj(id,'/Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im '+(id+1)+' 0 R >> >> /Contents '+(id+2)+' 0 R')
    obj(id+1,'/Type /XObject /Subtype /Image /Width 1190 /Height 1684 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode',pic)
    obj(id+2,'',strToU8('q 595 0 0 842 0 0 cm /Im Do Q'))
  })
  const start=length
  put('xref\n0 '+offsets.length+'\n0000000000 65535 f \n')
  for(const n of offsets.slice(1))put(String(n).padStart(10,'0')+' 00000 n \n')
  put('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n')
  return new Blob(chunks,{type:'application/pdf'})
}
