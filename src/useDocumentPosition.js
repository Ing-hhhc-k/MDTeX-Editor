import { useLayoutEffect, useRef } from 'react'

function scrollPosition(element) {
  return {top:element?.scrollTop||0,left:element?.scrollLeft||0}
}

export default function useDocumentPosition({active,editor,richRef,sourceRef,lastPane}) {
  const positions=useRef(new Map())

  function remember(id,mode) {
    const previous=positions.current.get(id),pane=richRef.current,input=sourceRef.current
    positions.current.set(id,{
      mode,
      lastPane:lastPane.current,
      rich:mode==='source'?previous?.rich:scrollPosition(pane),
      bookmark:editor.state.selection.getBookmark(),
      source:input?{...scrollPosition(input),start:input.selectionStart,end:input.selectionEnd,direction:input.selectionDirection}:previous?.source,
    })
  }

  useLayoutEffect(()=>{
    if(!editor)return
    const saved=positions.current.get(active),pane=richRef.current,input=sourceRef.current
    const rich=saved?.rich||{top:0,left:0}
    lastPane.current=saved?.lastPane||(input?'source':'rich')
    if(saved?.bookmark){
      const limit=editor.state.doc.content.size
      const mapping={map:pos=>Math.min(pos,limit),mapResult:pos=>({pos:Math.min(pos,limit),deleted:pos>=limit})}
      const selection=saved.bookmark.map(mapping).resolve(editor.state.doc)
      editor.view.dispatch(editor.state.tr.setSelection(selection))
    }
    if(input){
      const {start=0,end=0,direction='none',top=0,left=0}=saved?.source||{}
      input.setSelectionRange(start,end,direction)
      input.scrollTop=top
      input.scrollLeft=left
    }
    const restore=()=>pane?.scrollTo({...rich,behavior:'instant'})
    restore()
    if(!pane)return

    // Images can increase the height after a tab's Markdown has rendered.
    // Restore again once the layout settles, unless the user has started scrolling.
    const events=['wheel','pointerdown','keydown']
    let timeout
    const resize=new ResizeObserver(()=>{
      restore()
      const waiting=editor.view.dom.querySelector('[data-image-loading]')||[...editor.view.dom.querySelectorAll('img')].some(img=>!img.complete)
      if(!waiting)stop()
    })
    function stop(){
      resize.disconnect()
      clearTimeout(timeout)
      for(const event of events)pane.removeEventListener(event,stop)
    }
    resize.observe(editor.view.dom)
    for(const event of events)pane.addEventListener(event,stop)
    timeout=setTimeout(stop,2500)
    return stop
  },[active,editor,richRef,sourceRef,lastPane])

  return {remember,modeFor:id=>positions.current.get(id)?.mode}
}
