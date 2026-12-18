import React,{Component,createRef,useLayoutEffect,useRef} from 'react'

// Only decorative effects run here. Data and input controls always switch immediately.
const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
const running=new Set()
reduced?.addEventListener?.('change',()=>{
  if(reduced.matches)for(const animation of running)animation.cancel()
})
const allowed=()=>!reduced?.matches&&!document.hidden&&!!Element.prototype.animate
const ease='cubic-bezier(.16,1,.3,1)'
function play(el,frames,duration=240,delay=0){
  if(!el||!allowed())return
  const a=el.animate(frames,{duration,easing:ease,delay,fill:'backwards'})
  running.add(a)
  a.finished.then(()=>running.delete(a),()=>running.delete(a))
  return a
}
function visible(r){
  return r?.width>0&&r.height>0&&r.bottom>0&&r.top<innerHeight&&r.left<innerWidth&&r.right>0
}

// The marker belongs to the active button, so it stays aligned on resize and scroll.
export function useRail(value,context){
  const root=useRef(null),previous=useRef(null)
  useLayoutEffect(()=>{
    const button=root.current?.querySelector('[aria-current],[aria-pressed=true]')
    const old=previous.current
    previous.current=button
    if(!button||!old?.isConnected||old===button||!allowed())return
    const from=old.getBoundingClientRect(),to=button.getBoundingClientRect()
    if(!visible(from)||!visible(to)||Math.abs(from.y-to.y)>260)return
    button.style.setProperty('--slide',`translate(${from.x-to.x}px,${from.y-to.y}px) scaleX(${from.width/to.width})`)
    button.setAttribute('data-slide','')
    return ()=>{button.removeAttribute('data-slide');button.style.removeProperty('--slide')}
  },[value,context])
  return root
}

export function Count({value}){
  const ref=useRef(null),last=useRef(value)
  useLayoutEffect(()=>{
    if(value===last.current)return
    const y=value>last.current?8:-8
    last.current=value
    const a=play(ref.current,[{transform:'translateY('+y+'px)',opacity:.45},{transform:'none',opacity:1}],165)
    return ()=>a?.cancel()
  },[value])
  return <b className="changingNumber" ref={ref}>{value}</b>
}

export function Ring({value,total}){
  return <svg className="progressRing" viewBox="0 0 32 32" width="30" height="30" fill="none" aria-hidden="true">
    <circle cx="16" cy="16" r="13"/>
    <circle cx="16" cy="16" r="13" pathLength="1" strokeDasharray="1"
      strokeDashoffset={1-value/Math.max(1,total)} transform="rotate(-90 16 16)"/>
    {total>0&&value===total&&<path d="m10 16 4 4 8-9" pathLength="1"/>}
  </svg>
}

// Fly a number or a check only. Never copy a row, form, AI draft or photo into the page.
function fly(from,to,label){
  if(!visible(from)||!visible(to)||!allowed())return
  const x=from.left+from.width/2,y=from.top+from.height/2
  const dx=to.left+to.width/2-x,dy=to.top+to.height/2-y
  const badge=document.createElement('i')
  badge.className='travelBadge'
  badge.setAttribute('aria-hidden','true')
  badge.textContent=label
  badge.style.left=x+'px'
  badge.style.top=y+'px'
  document.body.append(badge)
  const a=play(badge,[{transform:'translate(-50%,-50%) scale(.8)',opacity:.85},
    {transform:`translate(-50%,-50%) translate(${dx*.5}px,${dy*.5-18}px)`,opacity:1,offset:.5},
    {transform:`translate(-50%,-50%) translate(${dx}px,${dy}px) scale(.56)`,opacity:0}],350)
  const clear=()=>badge.remove()
  if(a)a.finished.then(clear,clear)
  else clear()
  return a
}

export function confirmFlight(button){
  if(!allowed())return
  return fly(button?.getBoundingClientRect(),document.querySelector('.minuteSwitch svg')?.getBoundingClientRect(),'✓')
}

function positions(root){
  const found=new Map()
  for(const row of root.querySelectorAll('[data-row]')){
    const rect=row.getBoundingClientRect()
    if(visible(rect))found.set(row.dataset.row,{row,rect,done:row.dataset.done})
    if(rect.top>innerHeight)break
  }
  return found
}

// React takes this snapshot before changing the DOM. Measure only on real data,
// selection or filter changes. Never run a scroll handler or a frame loop.
export class ItemScene extends Component{
  root=createRef()
  getSnapshotBeforeUpdate(prev){
    const {item,board,filters}=this.props
    // A live move already rolls the position and advances the meter. Keep the text still.
    if(item&&prev.item&&(this.props.synced||item.id===prev.item.id))return null
    const root=this.root.current
    if(!allowed()||document.querySelector('dialog[open]'))return null
    if(item?.id!==prev.item?.id){
      if(item&&prev.item)return {direction:this.props.index>=prev.index?1:-1}
      const no=item?.no||prev.item?.no
      const selector=prev.item?'.focusHead h1 span':'[data-row="'+no+'"] .issueNo'
      return {no,from:root.querySelector(selector)?.getBoundingClientRect()}
    }
    if(filters.search!==prev.filters.search||board===prev.board&&filters===prev.filters)return null
    return {old:positions(root)}
  }
  componentDidUpdate(prev,state,snapshot){
    if(!snapshot)return
    const root=this.root.current
    const {no,from,direction,old}=snapshot
    this.flight?.cancel()
    if(direction){
      const from={opacity:.72,transform:'translateX('+direction*13+'px)'}
      const to={opacity:1,transform:'none'}
      play(root.querySelector('.focusHead h1'),[from,to],160)
    }else if(no!=null){
      const target=this.props.item?'.focusHead h1 span':'[data-row="'+no+'"] .issueNo'
      this.flight=fly(from,root.querySelector(target)?.getBoundingClientRect(),'#'+no)
    }else if(old){
      const next=positions(root)
      const completed=prev.board!==this.props.board&&this.props.board.issues.find(t=>
        t.status==='Done'&&old.get(String(t.no))?.done==='false')
      if(completed)this.flight=fly(old.get(String(completed.no)).rect,root.querySelector('.progressRing')?.getBoundingClientRect(),'✓')
      let delay=0
      for(const [key,{row,rect}] of next){
        const previous=old.get(key)
        if(!previous){
          play(row,[{opacity:.45,transform:'translateY(7px)'},{opacity:1,transform:'none'}],215,delay)
          delay=Math.min(90,delay+25)
        }else{
          const dy=previous.rect.top-rect.top
          if(Math.abs(dy)>1)play(row,[{transform:'translateY('+dy+'px)'},{transform:'none'}],285)
        }
      }
    }
  }
  componentWillUnmount(){this.flight?.cancel()}
  render(){return <div className="itemScene" ref={this.root}>{this.props.children}</div>}
}
