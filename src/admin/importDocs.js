// Turns a file into a doc (text and table blocks). Everything is read in the browser; the file itself is not
// uploaded. The Word, Excel and PDF readers are only downloaded when one of those files is imported.
const MAX_MB = 10
const MAX_ROWS = 1000
const MAX_COLS = 30
const MAX_BYTES = 900000 // the database refuses docs much over this

export const IMPORT_TYPES = '.html,.htm,.docx,.xlsx,.csv,.pdf,.txt,.md'

const uid = () => crypto.randomUUID()
const textBlock = (text) => ({ id: uid(), type: 'text', text })

// The first row names the columns. Empty rows and columns at the end are dropped.
export function tableBlock(rows, notes) {
  let grid = rows.map((r) => r.map((v) => (v instanceof Date ? v.toISOString().slice(0, 10) : v == null ? '' : String(v).trim())))
  grid = grid.filter((r) => r.some(Boolean))
  if (!grid.length) return null
  let width = Math.max(...grid.map((r) => r.reduce((last, v, i) => (v ? i + 1 : last), 0)))
  if (width > MAX_COLS) { width = MAX_COLS; notes.add(`Only the first ${MAX_COLS} columns were imported.`) }
  if (grid.length > MAX_ROWS + 1) { grid = grid.slice(0, MAX_ROWS + 1); notes.add(`Only the first ${MAX_ROWS} rows were imported.`) }
  const full = grid.map((r) => Array.from({ length: width }, (_, i) => r[i] || ''))
  return { id: uid(), type: 'table', columns: full[0].map((c, i) => c || `Column ${i + 1}`), rows: full.slice(1) }
}

// Reads the words and tables out of HTML. Nothing in it is run or loaded: DOMParser only builds a tree.
export function htmlBlocks(html, notes) {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  doc.querySelectorAll('script,style,noscript,template,svg,iframe,head').forEach((n) => n.remove())
  const blocks = []
  let text = ''
  const flush = () => {
    const clean = text.replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim()
    if (clean) blocks.push(textBlock(clean))
    text = ''
  }
  const cell = (c) => c.textContent.replace(/\s+/g, ' ').trim()
  const walk = (node) => {
    if (node.nodeType === 3) { text += node.textContent.replace(/\s+/g, ' '); return }
    if (node.nodeType !== 1) return
    const tag = node.tagName.toLowerCase()
    if (tag === 'table') {
      const table = tableBlock([...node.rows].map((r) => [...r.cells].map(cell)), notes)
      if (table) { flush(); blocks.push(table) }
      return
    }
    if (tag === 'br') { text += '\n'; return }
    const heading = /^h[1-6]$/.test(tag)
    const block = heading || /^(p|div|section|article|header|footer|ul|ol|blockquote|pre|figure|main|nav|aside|dl|dt|dd|hr)$/.test(tag)
    if (heading) text += '\n\n'
    else if (block) text += '\n'
    if (tag === 'li') text += '\n- '
    if (tag === 'pre') text += node.textContent
    else node.childNodes.forEach(walk)
    if (tag === 'a' && /^https?:/i.test(node.getAttribute('href') || '') && !node.textContent.includes(node.getAttribute('href'))) text += ` (${node.getAttribute('href')})`
    if (heading || tag === 'p') text += '\n\n'
    else if (block) text += '\n'
  }
  walk(doc.body)
  flush()
  return blocks
}

export function parseCsv(source) {
  const input = source.replace(/^﻿/, '')
  const first = input.split('\n')[0]
  const sep = first.split(';').length > first.split(',').length ? ';' : first.includes('\t') && !first.includes(',') ? '\t' : ','
  const rows = [[]]
  let value = ''
  let quoted = false
  for (let i = 0; i < input.length; i++) {
    const c = input[i]
    if (quoted) {
      if (c !== '"') value += c
      else if (input[i + 1] === '"') { value += '"'; i++ } else quoted = false
    } else if (c === '"' && !value) quoted = true
    else if (c === sep) { rows.at(-1).push(value); value = '' }
    else if (c === '\n') { rows.at(-1).push(value.replace(/\r$/, '')); value = ''; rows.push([]) }
    else value += c
  }
  rows.at(-1).push(value.replace(/\r$/, ''))
  return rows
}

async function pdfBlocks(buffer, notes) {
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')])
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  const task = pdfjs.getDocument({ data: new Uint8Array(buffer) })
  const blocks = []
  try {
    const pdf = await task.promise
    if (pdf.numPages > 200) notes.add('Only the first 200 pages were imported.')
    for (let n = 1; n <= Math.min(pdf.numPages, 200); n++) {
      const { items } = await (await pdf.getPage(n)).getTextContent()
      const text = items.map((i) => (i.str ?? '') + (i.hasEOL ? '\n' : '')).join('').replace(/[ \t]+\n/g, '\n').trim()
      if (text) blocks.push(textBlock(text))
    }
  } finally { await task.destroy() }
  if (!blocks.length) throw new Error('This PDF has no readable text. It is probably a scan or pictures.')
  notes.add('PDFs are imported as text: check that tables and layout read correctly.')
  return blocks
}

// Keeps a very large file within what one doc can hold.
export function fit(blocks, notes) {
  const out = []
  let used = 0
  const size = (b) => new TextEncoder().encode(JSON.stringify(b)).length
  for (const block of blocks) {
    let next = block
    if (used + size(next) > MAX_BYTES) {
      const room = MAX_BYTES - used
      if (next.type === 'table') {
        let rows = next.rows
        while (rows.length && size({ ...next, rows }) > room) rows = rows.slice(0, Math.floor(rows.length * 0.8))
        next = rows.length ? { ...next, rows } : null
      } else next = room > 2000 ? { ...next, text: next.text.slice(0, Math.floor(room / 4)) } : null
      notes.add('The file is too big for one doc, so the end was left out.')
      if (next) out.push(next)
      break
    }
    used += size(next)
    out.push(next)
  }
  return out
}

export async function importFile(file) {
  const ext = file.name.split('.').pop().toLowerCase()
  if (ext === 'doc') throw new Error('Old .doc files cannot be read. Open it in Word or Google Docs and save it as .docx.')
  if (ext === 'xls') throw new Error('Old .xls files cannot be read. Open it in Excel or Google Sheets and save it as .xlsx.')
  if (!IMPORT_TYPES.split(',').includes(`.${ext}`)) throw new Error('This type is not supported. Use HTML, Word (.docx), Excel (.xlsx), CSV, PDF or text.')
  if (file.size > MAX_MB * 1048576) throw new Error(`The file is larger than ${MAX_MB} MB.`)

  const notes = new Set()
  let blocks
  if (ext === 'html' || ext === 'htm') blocks = htmlBlocks(await file.text(), notes)
  else if (ext === 'docx') {
    const mammoth = (await import('mammoth')).default
    blocks = htmlBlocks((await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() })).value, notes)
    notes.add('Pictures and styling from Word are not imported.')
  } else if (ext === 'xlsx') {
    const readXlsx = (await import('read-excel-file/browser')).default
    const sheets = await readXlsx(file)
    blocks = sheets.flatMap(({ sheet, data }) => {
      const table = tableBlock(data, notes)
      return table ? [...(sheets.length > 1 ? [textBlock(sheet)] : []), table] : []
    })
  } else if (ext === 'csv') blocks = [tableBlock(parseCsv(await file.text()), notes)].filter(Boolean)
  else if (ext === 'pdf') blocks = await pdfBlocks(await file.arrayBuffer(), notes)
  else blocks = [textBlock((await file.text()).trim())].filter((b) => b.text)

  if (!blocks.length) throw new Error('Nothing readable was found in this file.')
  return { title: file.name.replace(/\.[^.]+$/, '').slice(0, 200) || 'Imported file', blocks: fit(blocks, notes), notes: [...notes] }
}
