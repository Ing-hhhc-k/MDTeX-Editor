async function fileAction(page,name) {
  await page.locator('.document-actions').getByRole('button',{name,exact:true}).click()
}

async function selectTheme(page,value) {
  await page.getByRole('combobox',{name:'主题'}).selectOption(value)
}

module.exports={fileAction,selectTheme}
