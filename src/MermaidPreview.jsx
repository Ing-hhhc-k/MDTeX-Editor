import React, {useEffect,useState} from 'react'

let renderer
const diagramFontSize=16
function loadRenderer(){
  renderer??=import('mermaid').then(({default:mermaid})=>{
    mermaid.initialize({
      startOnLoad:false,
      securityLevel:'strict',
      htmlLabels:false,
      suppressErrorRendering:true,
      fontFamily:'Segoe UI, Microsoft YaHei, sans-serif',
      themeVariables:{fontSize:`${diagramFontSize}px`},
    })
    return mermaid
  }).catch(error=>{renderer=undefined;throw error})
  return renderer
}

export default function MermaidPreview({source,sourceVisible,onToggleSource}){
  const [result,setResult]=useState(null)
  useEffect(()=>{
    if(!source.trim())return
    let cancelled=false
    const timer=setTimeout(async()=>{
      try{
        const mermaid=await loadRenderer()
        if(cancelled)return
        const {svg}=await mermaid.render('mdtex-diagram-'+crypto.randomUUID(),source)
        if(cancelled)return
        const image=new DOMParser().parseFromString(svg,'image/svg+xml').documentElement
        const width=image.viewBox?.baseVal.width
        setResult({source,width:width?`${width/diagramFontSize}em`:undefined,image:'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg)})
      }catch{
        if(!cancelled)setResult({source,error:true})
      }
    },160)
    return()=>{cancelled=true;clearTimeout(timer)}
  },[source])

  const rendered=result?.source===source?result:null
  if(!source.trim())return <p className="mermaid-message" contentEditable={false}>输入 Mermaid 代码即可预览。</p>
  if(rendered?.error)return <p className="mermaid-message" contentEditable={false}>Mermaid 图表无法渲染，请检查代码。</p>
  if(!rendered)return <p className="mermaid-message" data-mermaid-pending contentEditable={false}>正在渲染 Mermaid 图表…</p>
  const action=sourceVisible?'收起 Mermaid 源码':'展开 Mermaid 源码'
  return <div className="mermaid-preview" contentEditable={false}>
    <button type="button" className="mermaid-toggle" aria-label={action} aria-expanded={sourceVisible} title={action} onMouseDown={event=>event.preventDefault()} onClick={onToggleSource}>
      <img alt="Mermaid 图表" src={rendered.image} style={{width:rendered.width}}/>
    </button>
  </div>
}
