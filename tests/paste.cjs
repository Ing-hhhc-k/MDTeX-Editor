const { _electron } = require('@playwright/test')
const assert = require('node:assert/strict')
const path = require('node:path')

async function main() {
  const env = { ...process.env, MDTEX_TEST: '1' }
  delete env.ELECTRON_RUN_AS_NODE
  const packaged = process.env.MDTEX_PACKAGED_TEST
  const app = await _electron.launch({
    executablePath: packaged ? path.resolve('MDTeX.exe') : undefined,
    args: packaged ? [] : ['.'], env, timeout: 60000,
  })
  try {
    const page = await app.firstWindow()
    const prose = page.locator('.prose')
    await prose.waitFor()
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].show())
    await page.getByRole('button', { name: '新建文档', exact: true }).click()
    async function paste({ text, html, destination = '前缀后缀', selection = 3 }) {
      return prose.evaluate((el, { text, html, destination, selection }) => {
        const editor = el.editor
        editor.commands.setContent(destination, { contentType: 'markdown' })
        editor.commands.setTextSelection(selection)
        const data = new DataTransfer()
        data.setData('text/plain', text)
        if (html) data.setData('text/html', html)
        el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
        return { html: editor.getHTML(), markdown: editor.getMarkdown(), text: editor.state.doc.textContent }
      }, { text, html, destination, selection })
    }

    for (const text of ['复制内容', '\r\n \r\n复制内容\r\n\t\r\n', '\r复制内容\r', '\n复制内容\n']) {
      assert.equal((await paste({ text })).markdown, '前缀复制内容后缀')
    }
    assert.equal((await paste({ text: '  内容  ' })).text, '前缀  内容  后缀')
    assert.equal((await paste({ text: '\n复制内容\n', destination: '前缀替换后缀', selection: { from: 3, to: 5 } })).markdown, '前缀复制内容后缀')

    for (const html of [
      '<p><br></p><p><strong>复制内容</strong></p><p>&nbsp;</p>',
      '<br class="Apple-interchange-newline"><b>复制内容</b><br class="Apple-interchange-newline">',
    ]) {
      assert.equal((await paste({ text: '复制内容', html })).markdown, '前缀**复制内容**后缀')
    }
    const internalCopy = await prose.evaluate(el => {
      const editor = el.editor
      editor.commands.setContent({ type: 'doc', content: [
        { type: 'paragraph' },
        { type: 'paragraph', content: [{ type: 'text', text: '本应用复制', marks: [{ type: 'italic' }] }] },
        { type: 'paragraph' },
      ] })
      editor.commands.setTextSelection({ from: 1, to: editor.state.doc.content.size - 1 })
      const { dom, text } = editor.view.serializeForClipboard(editor.state.selection.content())
      return { html: dom.innerHTML, text }
    })
    assert.equal((await paste(internalCopy)).html, '<p>前缀<em>本应用复制</em>后缀</p>')

    assert.equal((await paste({ text: '\n第一段\n\n第二段\n' })).markdown, '前缀第一段\n\n第二段后缀')
    assert.equal((await paste({ text: '复制内容', html: '<p></p><p>第一行<br>第二行</p><p></p><p><em>第三段</em></p><p></p>' })).html,
      '<p>前缀第一行<br>第二行</p><p></p><p><em>第三段</em>后缀</p>')
    const code = '\n\n  1. 第一行\n\n  第二行\n\n'
    assert.equal((await paste({ text: code, destination: '```text\n起始\n```', selection: 3 })).text, '起始' + code)
    console.log('PASS: inline paste, copied formatting, internal paragraph breaks and verbatim code')
  } finally {
    await app.evaluate(({ BrowserWindow, app }) => { BrowserWindow.getAllWindows().forEach(win => win.destroy()); app.quit() }).catch(() => {})
    await app.close().catch(() => {})
  }
}

main().catch(error => { console.error(error); process.exitCode = 1 })
