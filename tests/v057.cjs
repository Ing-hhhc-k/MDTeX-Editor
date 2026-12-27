const {_electron,expect}=require('@playwright/test')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const path=require('node:path')
const {selectTheme}=require('./file-menu.cjs')

async function main(){
  await fs.mkdir('test-results',{recursive:true})
  const dir=await fs.mkdtemp(path.resolve('test-results/v057-'))
  const env={...process.env,MDTEX_TEST:'1'}
  delete env.ELECTRON_RUN_AS_NODE
  const packed=process.env.MDTEX_PACKAGED_TEST
  const app=await _electron.launch({executablePath:packed?path.resolve('MDTeX.exe'):undefined,args:packed?[]:['.'],env,timeout:60000})
  try{
    const page=await app.firstWindow(),errors=[]
    page.on('pageerror',error=>errors.push(error.message))
    await page.waitForSelector('.prose')
    await app.evaluate(({BrowserWindow,dialog})=>{
      const win=BrowserWindow.getAllWindows()[0];win.show();win.focus();dialog.showMessageBoxSync=()=>1
    })
    const button=name=>page.getByRole('button',{name,exact:true})
    const source=page.getByRole('textbox',{name:'Markdown 源码'})
    const diagram=page.locator('.mermaid-preview img')
    const mode=async name=>{
      if(!await button(name).evaluate(el=>el.classList.contains('selected')))await button(name).click()
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
    }
    await expect(page.locator('.app-header')).toHaveCount(0)
    await expect(page.locator('.tab-strip .tab-brand')).toHaveText(/MDTeX/)
    await expect(page.locator('.tab-strip [role=tab]')).toHaveCount(1)
    await expect(page.locator('.sidebar .current-document')).toHaveCount(0)
    await expect(page.getByRole('button',{name:'新建文档',exact:true})).toBeVisible()
    await expect(page.locator('.document-bar .document-actions + .view-switch')).toBeVisible()
    await expect(button('功能')).toHaveCount(0)
    for(const name of ['打开文件夹','打开md文档','打包 ZIP'])await expect(button(name)).toBeVisible()
    const checkUpdate=page.getByRole('button',{name:/^(检查更新|发现新版本)$/})
    await expect(checkUpdate).toBeVisible()
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(820,650))
    await expect.poll(()=>page.locator('.document-bar').evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true)
    await expect(button('分屏')).toBeInViewport()
    await expect(button('打开md文档')).toBeInViewport()
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(1380,920))
    await selectTheme(page,'light')
    for(const name of ['保存 Ctrl+S','另存为 Ctrl+Shift+S']){
      await expect(button(name)).toHaveCSS('background-color','rgba(0, 0, 0, 0)')
      await expect(button(name)).toHaveCSS('color','rgb(114, 114, 114)')
    }
    await expect(page.locator('.format-bar')).toHaveCSS('background-color','rgb(255, 255, 255)')
    await selectTheme(page,'dark')
    await expect(page.locator('html')).toHaveAttribute('data-theme','dark')
    await page.locator('.render-pane').evaluate(pane=>pane.scrollTo({top:100,behavior:'instant'}))
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
    await expect(button('打开md文档')).toBeVisible()
    await page.screenshot({path:path.join(dir,'toolbar.png')})
    await page.keyboard.press('Escape')
    await expect(diagram).toBeVisible({timeout:15000})
    await button('新建文档').click()
    const graph='```mermaid\nflowchart LR\n A[Diagram Start] --> B[Diagram End]\n```'
    const inlinePng='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6v1sAAAAASUVORK5CYII='
    const markdown=['# PDF sample title','This draft is not saved as Markdown.',graph,'Inline formula $x^2$.','| Key | Value |\n| --- | --- |\n| Item | Table value |',`![Sample image](data:image/png;base64,${inlinePng})`,'```text\nA multiline code sample\nSecond line\n```',...Array.from({length:90},(_,i)=>`Body paragraph ${i}.`),'End of PDF sample.'].join('\n\n')
    await mode('源码');await source.fill(markdown)
    await mode('编辑');await expect(diagram).toHaveCount(1)
    await expect.poll(()=>diagram.evaluate(el=>el.naturalWidth)).toBeGreaterThan(10)
    const graphCode=page.locator('.mermaid-block code')
    await expect(graphCode).toBeHidden()
    const metrics=await diagram.evaluate(el=>{
      const preview=el.closest('.mermaid-preview'),prose=el.closest('.prose')
      const svg=new DOMParser().parseFromString(decodeURIComponent(el.src.split(',')[1]),'image/svg+xml').documentElement
      return {
        actual:parseFloat(getComputedStyle(el).width),
        expected:svg.viewBox.baseVal.width*parseFloat(getComputedStyle(prose).fontSize)/16,
        diagramWidth:el.getBoundingClientRect().width,
        blockWidth:preview.getBoundingClientRect().width,
      }
    })
    assert.ok(Math.abs(metrics.actual-metrics.expected)<1,JSON.stringify(metrics))
    assert.ok(metrics.diagramWidth<metrics.blockWidth-24)
    await diagram.click();await expect(graphCode).toBeVisible();await expect(graphCode).toContainText('flowchart LR')
    assert.ok(await graphCode.evaluate(el=>el.getBoundingClientRect().top>el.closest('.mermaid-block').querySelector('img').getBoundingClientRect().bottom))
    await diagram.click();await expect(graphCode).toBeHidden()
    await mode('阅读');await expect(diagram).toBeVisible();await expect(graphCode).toBeHidden()
    await diagram.click();await expect(graphCode).toBeVisible()
    await diagram.click();await expect(graphCode).toBeHidden()
    await mode('源码');await source.fill(markdown)
    const output=path.join(dir,'layout.pdf')
    await app.evaluate(({dialog},file)=>{
      dialog.showSaveDialog=async (_window,options)=>{
        if(options.filters[0].extensions[0]!=='pdf')throw Error('Expected the PDF save dialog')
        return {canceled:false,filePath:file}
      }
    },output)
    await button('另存为 Ctrl+Shift+S').click()
    await button('另存为 PDF').click()
    await expect(page.locator('.toast')).toContainText('已另存为 PDF',{timeout:20000})
    const pdf=await fs.readFile(output)
    assert.match(pdf.toString('latin1',0,8),/^%PDF-/)
    assert.ok((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length>=2,'Expected more than one page')
    assert.ok(pdf.length>20000,'Expected document content in the PDF')
    await expect(source).toHaveValue(markdown)
    await expect(button('源码')).toHaveClass(/selected/)
    const wideGraph='```mermaid\nflowchart LR\n'+Array.from({length:16},(_,i)=>`N${i}[Diagram item ${i}]`).join(' --> ')+'\n```'
    await source.fill(wideGraph);await mode('编辑')
    await expect.poll(()=>diagram.evaluate(el=>{
      const pane=el.closest('.mermaid-preview')
      return pane.scrollWidth>pane.clientWidth
    })).toBe(true)
    await expect(graphCode).toBeHidden()
    await mode('源码')
    await source.fill('```mermaid\nthis is not a diagram\n```');await mode('编辑')
    await expect(page.locator('.mermaid-message')).toContainText('请检查代码')
    await expect(graphCode).toBeVisible()
    await expect(graphCode).toContainText('this is not a diagram')
    assert.deepEqual(errors,[])
    console.log('PASS: inline document actions in wide and narrow windows, theme, offline Mermaid and A4 PDF export')
  }finally{
    await app.evaluate(({BrowserWindow,app})=>{for(const win of BrowserWindow.getAllWindows())win.destroy();app.quit()}).catch(()=>{})
    await app.close().catch(()=>{})
  }
}

main().catch(error=>{console.error(error);process.exitCode=1})
