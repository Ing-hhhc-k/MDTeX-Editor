import { DOMParser, Fragment, Slice } from '@tiptap/pm/model'
import { findParentNodeClosestToPos } from '@tiptap/core'
import { normalizePastedTables } from './EditableTable'

export const hasClipboardTable = html => /<table\b/i.test(html)

export function clipboardTableMarkdown(html, editor) {
  const template = document.createElement('template')
  template.innerHTML = html
  if (!template.content.querySelector('table')) return ''
  const parsed = DOMParser.fromSchema(editor.schema).parse(template.content)
  const content = normalizePastedTables(parsed.content)
  return editor.markdown.serialize(parsed.copy(content).toJSON()).trim()
}

export function stripClipboardBlankLines(text) {
  const lines = text.split(/\r\n?|\n/)
  if (lines.length === 1) return text

  let start = 0
  let end = lines.length
  while (start < end && !lines[start].trim()) start++
  while (end > start && !lines[end - 1].trim()) end--
  if (start === end || (start === 0 && end === lines.length)) return text
  return lines.slice(start, end).join('\n')
}

function isBlankParagraph(node) {
  return node.type.name === 'paragraph' && !node.textContent.trim()
    && node.children.every(child => child.isText || child.type.name === 'hardBreak')
}

export const clipboardProps = {
  transformPastedText(text, _plain, view) {
    return view.state.selection.$from.parent.type.spec.code ? text : stripClipboardBlankLines(text)
  },
  transformPastedHTML(html) {
    // Chromium marks line breaks added for clipboard interchange.
    return html.replace(/<br\s+class=(?:"Apple-interchange-newline"|'Apple-interchange-newline')\s*\/?>/gi, '')
  },
  transformPasted(slice, _view, plain) {
    if (plain) return slice
    const nodes = slice.content.content
    let start = 0
    let end = nodes.length
    while (start < end && isBlankParagraph(nodes[start])) start++
    while (end > start && isBlankParagraph(nodes[end - 1])) end--
    if (start === end || (start === 0 && end === nodes.length)) return slice
    const content = Fragment.fromArray(nodes.slice(start, end))
    const open = Slice.maxOpen(content, false)
    return new Slice(content, Math.min(slice.openStart, open.openStart), Math.min(slice.openEnd, open.openEnd))
  },
  handlePaste(view, event, slice) {
    if (!hasClipboardTable(event.clipboardData?.getData('text/html') || '')) return false
    if (findParentNodeClosestToPos(view.state.selection.$from, node => node.type.name === 'table')) return false
    const content = normalizePastedTables(slice.content)
    if (content === slice.content) return false

    const replacement = new Slice(content, slice.openStart, slice.openEnd)
    const tr = view.state.tr.replaceSelection(replacement).scrollIntoView()
    view.dispatch(tr.setMeta('paste', true).setMeta('uiEvent', 'paste'))
    return true
  },
}
