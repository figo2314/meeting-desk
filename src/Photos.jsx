import React,{useEffect,useLayoutEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {Camera,ChevronLeft,ChevronRight,ImageOff,ImagePlus,Images,LoaderCircle,X,ZoomIn,ZoomOut} from 'lucide-react'
import {Button,Dialog,IconButton,Message,useLocale} from './ui.jsx'
import {api,remote} from './auth.js'
import {dateLabel} from './model.js'

const limit=4
const imagePrefix='data:image/jpeg;base64,'

async function encodeImage(file){
  if(!file.size||file.size>15*1024*1024)throw Error('size')
  const bytes=new Uint8Array(await file.slice(0,12).arrayBuffer())
  const match=(i,chars)=>String.fromCharCode(...bytes.slice(i,i+chars.length))===chars
  if(!(bytes[0]===255&&bytes[1]===216&&bytes[2]===255||bytes[0]===137&&match(1,'PNG')||match(0,'RIFF')&&match(8,'WEBP')))throw Error('format')
  const bitmap=await createImageBitmap(file,{imageOrientation:'from-image'})
  const canvas=document.createElement('canvas')
  try{
    let scale=Math.min(1,2048/Math.max(bitmap.width,bitmap.height))
    for(let attempt=0;attempt<4;attempt++){
      canvas.width=Math.max(1,Math.round(bitmap.width*scale))
      canvas.height=Math.max(1,Math.round(bitmap.height*scale))
      const ctx=canvas.getContext('2d')
      ctx.fillStyle='#fff'
      ctx.fillRect(0,0,canvas.width,canvas.height)
      ctx.imageSmoothingQuality='high'
      ctx.drawImage(bitmap,0,0,canvas.width,canvas.height)
      const result=canvas.toDataURL('image/jpeg',attempt===0 ? .92 : .86)
      if(!result.startsWith(imagePrefix))throw Error('format')
      if(result.length<1398000)return result.slice(imagePrefix.length)
      scale*=.8
    }
    throw Error('size')
  }finally{bitmap.close();canvas.width=canvas.height=0}
}

export function useUploads(busy){
  const {tr}=useLocale()
  const [photos,set]=useState([])
  const [working,process]=useState(false)
  const [warning,warn]=useState('')
  const [over,drag]=useState(false)
  const choosing=useRef(false)
  const input=useRef(null),camera=useRef(null)
  const locked=working||busy
  async function add(files){
    if(!files.length||choosing.current||busy)return
    warn('')
    if(photos.length+files.length>limit)return warn(tr('Attach up to 4 images at a time.','每次最多可附加 4 張圖片。'))
    choosing.current=true
    process(true)
    try{
      const next=[...photos]
      for(const file of files){
        const data=await encodeImage(file)
        if(next.includes(data))warn(tr('Duplicate image skipped.','已略過重複圖片。'))
        else next.push(data)
      }
      set(next)
    }catch(e){
      warn(e.message==='size'?tr('Choose an image up to 15 MB.','請選擇 15 MB 以內的圖片。'):tr('Could not read the image. Choose a JPG, PNG or WebP file.','無法讀取圖片，請選擇 JPG、PNG 或 WebP 檔案。'))
    }finally{choosing.current=false;process(false)}
  }
  function paste(e){
    if(e.clipboardData.files.length){e.preventDefault();add([...e.clipboardData.files])}
  }
  const picker=remote?<div className={'photoPicker wide'+(over?' over':'')}
    onDragOver={e=>{e.preventDefault();drag(true)}} onDragLeave={()=>drag(false)}
    onDrop={e=>{e.preventDefault();drag(false);add([...e.dataTransfer.files])}}>
    <input ref={input} type="file" multiple hidden accept="image/jpeg,image/png,image/webp" disabled={locked}
      onChange={e=>{const files=[...e.target.files];e.target.value='';add(files)}}/>
    <input ref={camera} type="file" hidden capture="environment" accept="image/*" disabled={locked}
      onChange={e=>{const files=[...e.target.files];e.target.value='';add(files)}}/>
    <div className="photoTools">
      <Button kind="link" icon={working?LoaderCircle:ImagePlus} disabled={locked||photos.length>=limit} onClick={()=>input.current.click()}>
        {working?tr('Preparing…','處理中…'):tr('Add images','加入圖片')}
      </Button>
      <Button kind="link" className="cameraPick" icon={Camera} disabled={locked||photos.length>=limit} onClick={()=>camera.current.click()}>{tr('Take photo','拍照')}</Button>
      <span className="hint">{tr('Drop or paste · 4 max · 15 MB each','可拖放或貼上 · 最多 4 張 · 每張 15 MB')}</span>
    </div>
    {photos.length>0&&<div className="draftPhotos">{photos.map((image,i)=><span key={i}>
      <img alt={tr('Selected image ','已選圖片 ')+(i+1)} src={imagePrefix+image} onLoad={e=>e.currentTarget.classList.add('decoded')}/>
      <IconButton icon={X} disabled={locked} label={tr('Remove image ','移除圖片 ')+(i+1)} onClick={()=>{set(photos.filter((_,j)=>i!==j));warn('')}}/>
    </span>)}</div>}
    <Message error>{warning}</Message>
  </div>:null
  return {working,picker,paste:remote?paste:undefined,has:!!photos.length,body:photos.length?{photos}:{}}
}

// Image bytes require the same signed-in browser and session as the board.
function PrivateImage({id,full=false,alt}){
  const {tr}=useLocale()
  const node=useRef(null)
  const [url,show]=useState('')
  const [failed,fail]=useState(false)
  const [retry,again]=useState(0)
  useEffect(()=>{
    let href='',gone=false,observer
    async function fetchImage(){
      observer?.disconnect()
      try{
        const blob=await api((full?'images/':'thumbs/')+id)
        if(gone)return
        href=URL.createObjectURL(blob)
        show(href)
      }catch{if(!gone)fail(true)}
    }
    if(full||!window.IntersectionObserver)fetchImage()
    else{
      observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting))fetchImage()},{rootMargin:'120px'})
      observer.observe(node.current)
    }
    return ()=>{gone=true;observer?.disconnect();if(href)URL.revokeObjectURL(href)}
  },[id,full,retry])
  if(failed&&full)return <Button icon={ImageOff} onClick={()=>{fail(false);again(n=>n+1)}}>{tr('Retry image','重新載入圖片')}</Button>
  return <span className="imageFrame" ref={node}>{url&&!failed?<img alt={alt} src={url} onLoad={e=>e.currentTarget.classList.add('decoded')} onError={()=>fail(true)}/>:failed?<ImageOff size={16}/>:<LoaderCircle size={16} className="spinner" aria-label={tr('Loading image','載入圖片')}/>}</span>
}

function Gallery({images,start,close,title}){
  const {tr,lang}=useLocale()
  const [i,select]=useState(start)
  const [zoom,toggle]=useState(false)
  const stage=useRef(null)
  const image=images[i]
  useLayoutEffect(()=>{
    const el=stage.current
    el.scrollLeft=(el.scrollWidth-el.clientWidth)/2
    el.scrollTop=(el.scrollHeight-el.clientHeight)/2
  },[zoom,i])
  function move(n){
    select(old=>Math.max(0,Math.min(images.length-1,old+n)))
    toggle(false)
  }
  useEffect(()=>{
    const key=e=>{
      if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();move(e.key==='ArrowLeft'?-1:1)}
    }
    window.addEventListener('keydown',key)
    return ()=>window.removeEventListener('keydown',key)
  },[images.length])
  return createPortal(<Dialog title={title||tr('Images','圖片')} close={close} className="imageDialog">
    <div key={i} ref={stage} className={'imageStage'+(zoom?' zoom':'')}>
      <PrivateImage id={image.id} full alt={tr('Image ','圖片 ')+(i+1)}/>
    </div>
    <div className="imageNavigation">
      <div><strong>{image.type==='reply'?tr('Reply','回覆'):tr('Update','進度')}</strong>
        <small>{dateLabel(image.date,lang,true)} · {image.by}</small></div>
      <IconButton label={zoom?tr('Fit image','適合視窗'):tr('Zoom in','放大')} icon={zoom?ZoomOut:ZoomIn} onClick={()=>toggle(!zoom)}/>
      <IconButton label={tr('Previous image','上一張')} icon={ChevronLeft} disabled={!i} onClick={()=>move(-1)}/>
      <span aria-live="polite">{i+1} / {images.length}</span>
      <IconButton label={tr('Next image','下一張')} icon={ChevronRight} disabled={i===images.length-1} onClick={()=>move(1)}/>
    </div>
  </Dialog>,document.body)
}

export function Pictures({event,item,summary=false}){
  const {tr}=useLocale()
  const [index,view]=useState(null)
  if(!remote)return null
  const images=(summary?item.events:[event]).flatMap(e=>(e?.images||[]).map(id=>({id,date:e.date,by:e.by,type:e.type})))
  if(!images.length)return null
  const title=item?'#'+item.no+' '+item.title:tr('Images','圖片')
  return <>
    {summary?<button type="button" className="photoBadge" aria-haspopup="dialog" onClick={()=>view(0)}
      aria-label={tr('View images for #','查看圖片 #')+item.no+' ('+images.length+')'}>
      <PrivateImage id={images[0].id} key={images[0].id} alt=""/>
      <Images size={14}/>{images.length}
    </button>:<div className="photoStrip">
      {images.map((image,i)=><button type="button" key={image.id} aria-haspopup="dialog"
        aria-label={tr('Open image ','打開圖片 ')+(i+1)} onClick={()=>view(i)}>
        <PrivateImage id={image.id} alt=""/>
      </button>)}
    </div>}
    {index!==null&&<Gallery images={images} start={index} title={title} close={()=>view(null)}/>}
  </>
}
