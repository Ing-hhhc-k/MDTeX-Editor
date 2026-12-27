const { _electron, expect } = require('@playwright/test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')

async function main() {
  await fs.mkdir('test-results', { recursive: true })
  const dir = await fs.mkdtemp(path.resolve('test-results/v059-'))
  const names = ['研究笔记.md', 'Results.MD', '实验过程与分析——用于检查窗口缩小时是否可以完整显示长文件名.md', '4.md', '5.md', '6.md']
  const files = names.map(name => path.join(dir, name))
  await Promise.all(files.map((file, index) => fs.writeFile(file, '# Chapter ' + index)))
  const env = { ...process.env, MDTEX_TEST: '1' }
  delete env.ELECTRON_RUN_AS_NODE
  const packed = process.env.MDTEX_PACKAGED_TEST
  const app = await _electron.launch({
    executablePath: packed ? path.resolve('MDTeX.exe') : undefined,
    args: packed ? [] : ['.'], env, timeout: 60000,
  })
  try {
    const page = await app.firstWindow()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.waitForSelector('.prose')
    await app.evaluate(({ BrowserWindow, dialog }) => {
      const win = BrowserWindow.getAllWindows()[0]
      win.show()
      win.focus()
      dialog.showMessageBoxSync = () => 1
      dialog.showOpenDialog = async (_win, options) => {
        if (!options.properties.includes('multiSelections')) throw Error('Multiple selection disabled')
        return { canceled: !global.selectedPaths, filePaths: global.selectedPaths || [] }
      }
    })
    const selectFiles = paths => app.evaluate((_, value) => { global.selectedPaths = value }, paths)
    const button = name => page.getByRole('button', { name, exact: true })
    const tabs = page.getByRole('tab')
    const source = page.getByRole('textbox', { name: 'Markdown 源码' })
    await selectFiles([...files, files[0], path.join(dir, 'missing.md'), path.join(dir, 'skip.txt')])
    await button('打开md文档').click()
    await expect(tabs).toHaveCount(files.length + 1)
    await expect(page.locator('.toast')).toContainText('2 个文档打开失败')
    await expect(page.locator('.prose h1')).toHaveText('Chapter 0')
    await button('源码').click()
    await source.fill('Edited unsaved')
    await selectFiles([files[1], files[0]])
    await page.keyboard.press('Control+o')
    await expect(source).toHaveValue('# Chapter 1')
    await expect(tabs).toHaveCount(files.length + 1)
    await tabs.nth(1).click()
    await expect(source).toHaveValue('Edited unsaved')
    await selectFiles(null)
    await button('打开md文档').click()
    await expect(source).toHaveValue('Edited unsaved')
    await button('编辑').click()
    await tabs.nth(3).click()
    await expect(page.locator('.prose h1')).toHaveText('Chapter 2')
    await expect(page.locator('.format-bar button').first()).toHaveAttribute('aria-label', '撤销 Ctrl+Z')
    await expect(page.locator('.format-bar button').nth(1)).toHaveAttribute('aria-label', '重做 Ctrl+Shift+Z')
    await expect(page.locator('.format-bar > .theme-select:last-child')).toBeVisible()

    for (const width of [1380, 1152, 960, 820]) {
      await app.evaluate(({ BrowserWindow }, w) => BrowserWindow.getAllWindows()[0].setSize(w, 680), width)
      await page.waitForFunction(w => Math.abs(window.outerWidth - w) <= 2, width)
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      const problems = await page.evaluate(() => {
        const issues = []
        const list = document.querySelector('.document-tabs')
        const tabs = [...list.querySelectorAll('.document-tab')]
        if (new Set(tabs.map(tab => tab.offsetTop)).size !== 1 || list.scrollHeight > list.clientHeight) issues.push('multiple tab rows')
        const label = list.querySelector('[aria-selected=true] span')
        if (label.scrollWidth <= label.clientWidth || getComputedStyle(label).textOverflow !== 'ellipsis') issues.push('long filename')
        for (const bar of document.querySelectorAll('.document-bar, .format-bar')) {
          const bounds = bar.getBoundingClientRect()
          if (bar.scrollWidth > bar.clientWidth || bar.scrollHeight > bar.clientHeight) issues.push(bar.className + ' overflow')
          for (const item of bar.querySelectorAll('button, select')) {
            const rect = item.getBoundingClientRect()
            if (!rect.width || rect.left < bounds.left - 1 || rect.right > bounds.right + 1 ||
                rect.top < bounds.top - 1 || rect.bottom > bounds.bottom + 1) issues.push(item.title || item.textContent)
          }
        }
        return issues
      })
      assert.deepEqual(problems, [], 'Clipping at ' + width + ': ' + problems.join(', '))
      if (width === 820 || width === 1380) await page.screenshot({ path: path.join(dir, width + '.png') })
    }
    await expect(tabs.nth(3)).toHaveAttribute('title', files[2])
    const list = page.getByRole('tablist')
    await list.hover()
    await page.mouse.wheel(0, 500)
    await expect.poll(() => list.evaluate(el => el.scrollLeft)).toBeGreaterThan(0)
    await tabs.last().click()
    await expect(page.locator('.prose h1')).toHaveText('Chapter 5')
    await selectFiles([files[0]])
    await button('打开md文档').click()
    await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true')
    await expect(tabs.nth(1)).toBeInViewport({ ratio: 1 })
    assert.equal(await fs.readFile(files[0], 'utf8'), '# Chapter 0')
    assert.deepEqual(errors, [])
    console.log('PASS: multi-open, Ctrl+O, per-file errors, existing unsaved tabs, cancellation and responsive controls', dir)
  } finally {
    await app.evaluate(({ BrowserWindow, app }) => {
      BrowserWindow.getAllWindows().forEach(win => win.destroy())
      app.quit()
    }).catch(() => {})
    await app.close().catch(() => {})
  }
}

main().catch(error => { console.error(error); process.exitCode = 1 })
