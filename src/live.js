// Live-only responses always contain the complete current agenda. Reuse only
// the snapshot that accompanied the request, never an unrelated newer board.
export function mergeLive(base,update){
  const live=update.live
  if(!base?.live||!live||base.live.id!==live.id||base.live.mine!==live.mine||
     base.live.host!==live.host||base.revision!==update.revision||base.version!==update.version||
     !Number.isSafeInteger(update.liveRevision)||update.liveRevision<=base.liveRevision||
     update.cursor!==update.revision+'.'+update.liveRevision||
     !Array.isArray(live.agenda)||!live.agenda.includes(live.issue))return null
  const ids=new Set(base.board.issues.map(t=>t.id))
  if(!live.agenda.every(id=>ids.delete(id)))return null
  return {...base,live,liveRevision:update.liveRevision,cursor:update.cursor,selected:null,finished:null}
}

export function isCurrent(previous,next){
  return !!next&&next.revision>=previous.revision&&next.liveRevision>=previous.liveRevision
}
