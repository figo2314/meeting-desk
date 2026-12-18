import {uid} from './model.js'

// The server accepts one inference at a time. A cancelled job cannot publish a late result.
export function createQueue(send) {
  let active
  const queue=[]
  async function run(){
    if(active)return
    while(queue.length){
      const task=queue.shift()
      if(task.stopped)continue
      active=task
      task.change({phase:'working'})
      try{
        const result=await send(task.input)
        if(!task.stopped)task.change({phase:'ready',text:result.text})
      }catch(e){
        if(!task.stopped)task.change({phase:'error',busy:e.code==='ai_busy'})
        if(e.code==='ai_busy'){
          for(const waiting of queue.splice(0))if(!waiting.stopped)waiting.change({phase:'error',busy:true})
        }
      }finally{active=null}
    }
  }
  return function schedule(text,change){
    const input={mode:'rewrite',job:uid(),notes:text}
    const task={input,change}
    queue.push(task)
    if(active)change({phase:'queued'})
    run()
    return ()=>{
      if(task.stopped)return
      task.stopped=true
      if(active===task)send({mode:'cancel',job:input.job}).catch(()=>{})
    }
  }
}
