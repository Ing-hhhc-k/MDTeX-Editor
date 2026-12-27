const {fileAction}=require('./file-menu.cjs')
const {_electron,expect}=require('@playwright/test')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const path=require('node:path')

async function main(){
  await fs.mkdir('test-results',{recursive:true})
  const root=await fs.mkdtemp(path.resolve('test-results/v056-'))
  const imageDir=path.join(root,'existing-assets'),image=path.join(imageDir,'image.png')
  const first=path.join(root,'long.md'),second=path.join(root,'short.md')
  const original='# Start\n\n[Example](https://example.com/note)\n\n![Local](existing-assets/image.png)\n\n'+Array.from({length:100},(_,i)=>`Test paragraph ${i} with token ${i}.`).join('\n\n')
  await fs.mkdir(imageDir)
  const imageBytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6v1sAAAAASUVORK5CYII=','base64')
  await fs.writeFile(image,imageBytes)
  await fs.writeFile(first,original)
  await fs.writeFile(second,'# Short document')
  const env={...process.env,MDTEX_TEST:'1'}
  delete env.ELECTRON_RUN_AS_NODE
  const packaged=process.env.MDTEX_PACKAGED_TEST
  const app=await _electron.launch({executablePath:packaged?path.resolve('MDTeX.exe'):undefined,args:packaged?[]:['.'],env,timeout:60000})
  try{
    const page=await app.firstWindow(),errors=[]
    page.on('pageerror',error=>errors.push(error.message))
    await page.waitForSelector('.prose')
    await app.evaluate(({BrowserWindow,dialog,shell})=>{
      const window=BrowserWindow.getAllWindows()[0];window.show();window.focus()
      globalThis.openedLinks=[]
      shell.openExternal=async url=>{globalThis.openedLinks.push(url)}
      dialog.showMessageBox=async options=>{throw Error('Unexpected prompt: '+options.title)}
    })
    const button=name=>page.getByRole('button',{name,exact:true})
    const mode=async name=>{
      const control=button(name)
      if(!await control.evaluate(el=>el.classList.contains('selected')))await control.click()
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
    }
    const open=async file=>{
      await app.evaluate(({dialog},file)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[file]})},file)
      await fileAction(page,'打开md文档')
      await expect(page.getByRole('tab',{name:new RegExp(path.basename(file))})).toHaveAttribute('aria-selected','true')
    }
    const activate=async name=>{
      const tab=page.getByRole('tab',{name:new RegExp(name)})
      await tab.click();await expect(tab).toHaveAttribute('aria-selected','true')
    }
    const source=page.getByRole('textbox',{name:'Markdown 源码'})
    const guideTitle='欢迎使用 MDTeX.md'
    await expect(page.locator('.prose h1')).toHaveText('欢迎使用 MDTeX')
    await expect(page.locator('.prose h2')).toContainText(['打开、编辑和保存','图片和打包','检查更新和迁移数据'])
    await mode('源码')
    const guideText=await source.inputValue()
    for(const shortcut of ['Control+s','Control+Shift+s']){
      await source.fill('# User edits to the guide')
      await page.keyboard.press(shortcut)
      await expect(page.getByRole('dialog',{name:'欢迎教程无法更改'})).toBeVisible()
      await expect(source).toHaveValue(guideText)
      await button('知道了').click()
    }
    await button('关闭标签 '+guideTitle).click()
    await expect(page.getByRole('tab',{name:/欢迎使用 MDTeX\.md/})).toHaveCount(0)
    const openGuide=page.locator('.sidebar-footer').getByRole('button',{name:'欢迎使用 MDTeX',exact:true})
    await openGuide.click()
    await expect(page.locator('.prose h1')).toHaveText('欢迎使用 MDTeX')
    await openGuide.click()
    await expect(page.getByRole('tab',{name:/欢迎使用 MDTeX\.md/})).toHaveCount(1)
    await open(first)
    await page.getByRole('link',{name:'Example'}).click({modifiers:['Control']})
    await mode('阅读')
    await page.getByRole('link',{name:'Example'}).click({modifiers:['Control']})
    await expect.poll(()=>app.evaluate(()=>globalThis.openedLinks)).toEqual(['https://example.com/note','https://example.com/note'])
    await page.getByRole('img',{name:'Local'}).click()
    await expect(page.locator('.image-address')).not.toBeVisible()
    await mode('编辑')
    await page.getByRole('img',{name:'Local'}).click()
    const address=page.locator('.local-image img + .image-address')
    await expect(address).toHaveText(image)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await page.getByRole('img',{name:'Local'}).click()
    await expect(address).toHaveCount(0)
    const pane=page.locator('.render-pane')
    const select=()=>page.evaluate(()=>{
      const editor=document.querySelector('.prose').editor
      const text=editor.state.doc.textContent
      if(!text.includes('token 55'))throw Error('Expected a long document')
      let start
      editor.state.doc.descendants((node,pos)=>{if(node.isText&&node.text.includes('token 55'))start=pos+node.text.indexOf('token 55')})
      editor.commands.setTextSelection({from:start,to:start+8});editor.view.focus()
    })
    await select()
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
    const top=await pane.evaluate(el=>{el.scrollTo({top:2300,behavior:'instant'});return el.scrollTop})
    await open(second)
    await expect.poll(()=>pane.evaluate(el=>el.scrollTop)).toBeLessThan(12)
    await activate('long.md')
    // Compare within one line after the image is back in the layout.
    await expect(page.getByRole('img',{name:'Local'})).toBeAttached()
    await expect.poll(async()=>Math.abs(await pane.evaluate(el=>el.scrollTop)-top)).toBeLessThan(24)
    await button('行内代码 Ctrl+E').click()
    await expect(page.locator('.prose p code')).toHaveText('token 55')
    await mode('源码')
    await expect(source).toHaveValue(/`token 55`/)
    await source.evaluate(el=>{const start=el.value.indexOf('token 60');el.focus();el.setSelectionRange(start,start+8);el.scrollTop=1400})
    const sourceTop=await source.evaluate(el=>el.scrollTop)
    await activate('short.md')
    await expect(button('编辑')).toHaveClass(/selected/)
    await activate('long.md')
    await expect(button('源码')).toHaveClass(/selected/)
    await expect.poll(async()=>Math.abs(await source.evaluate(el=>el.scrollTop)-sourceTop)).toBeLessThan(3)
    assert.equal(await source.evaluate(el=>el.value.slice(el.selectionStart,el.selectionEnd)),'token 60')
    await source.focus()
    await page.keyboard.press('Control+e')
    await expect(source).toHaveValue(/`token 60`/)
    await button('保存 Ctrl+S').click()
    await expect.poll(()=>fs.readFile(first,'utf8')).toMatch(/`token 60`/)
    assert.match(await fs.readFile(first,'utf8'),/existing-assets\/image\.png/)
    await assert.rejects(fs.stat(path.join(root,'picture')),{code:'ENOENT'})
    await assert.rejects(fs.stat(path.join(root,'long')),{code:'ENOENT'})
    await app.evaluate(({dialog},file)=>{dialog.showSaveDialog=async()=>({canceled:false,filePath:file})},path.join(root,'export.md'))
    await button('另存为 Ctrl+Shift+S').click()
    await button('另存为 Markdown').click()
    await expect(page.getByRole('tab',{name:/export.md/})).toHaveAttribute('aria-selected','true')
    assert.match(await fs.readFile(path.join(root,'export','export.md'),'utf8'),/picture\//)
    assert.deepEqual(await fs.readFile(image),imageBytes)
    assert.deepEqual(errors,[])
    console.log('PASS: first-run guide, protected save and Save As, sidebar reopening, inline image paths, Ctrl+click links, tab restoration, inline code, in-place save and Save As bundle')
  }finally{
    await app.evaluate(({BrowserWindow,app})=>{for(const window of BrowserWindow.getAllWindows())window.destroy();app.quit()}).catch(()=>{})
    await app.close().catch(()=>{})
  }
}
main().catch(error=>{console.error(error);process.exitCode=1})
