import React,{useEffect,useRef,useState} from 'react'
import Image from '@tiptap/extension-image'
import {NodeViewWrapper,ReactNodeViewRenderer} from '@tiptap/react'
function LocalImageView({node,editor}) {
  const [src,setSrc]=useState(''),[error,setError]=useState('')
  const [location,setLocation]=useState(null)
  const request=useRef(0)
  useEffect(()=>{
    let cancelled=false
    const update=async()=>{
      request.current++
      setLocation(null)
      const context=window.mdtexImageContext||{}
      try{
        const url=window.desktop?await window.desktop.previewImage({...context,src:node.attrs.src}):node.attrs.src
        if(!cancelled){setSrc(url);setError('')}
      }catch(e){if(!cancelled){setError('图片无法读取：'+e.message);setSrc('')}}
    }
    update();window.addEventListener('mdtex-image-context',update)
    return()=>{cancelled=true;request.current++;window.removeEventListener('mdtex-image-context',update)}
  },[node.attrs.src])
  async function showLocation(event){
    if(!editor.isEditable||event.ctrlKey||event.metaKey)return
    const id=++request.current
    if(location){setLocation(null);return}
    const reference=node.attrs.src
    try{
      const info=window.desktop?await window.desktop.imageLocation({...window.mdtexImageContext,src:reference})
        : /^data:/i.test(reference)?{kind:'embedded'}:{address:reference}
      if(id===request.current)setLocation(info)
    }catch{
      if(id===request.current)setLocation({address:reference})
    }
  }
  return <NodeViewWrapper className="local-image" contentEditable={false}>
    {src?<img src={src} alt={node.attrs.alt||''} title={node.attrs.title||(editor.isEditable?'点击查看图片地址':undefined)} onClick={showLocation}/>
      :<span className="image-error" data-image-loading={!error||undefined} onClick={showLocation}>{error||'正在加载图片…'}</span>}
    {location&&<div className="image-address" aria-label="图片存储地址">
      {location.kind==='embedded'?'图片尚未保存，保存文档后会写入 picture 文件夹。':location.address}
    </div>}
  </NodeViewWrapper>
}
export const LocalImage=Image.extend({addNodeView:()=>ReactNodeViewRenderer(LocalImageView)}).configure({allowBase64:true})
