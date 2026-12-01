import { useState } from 'react'
import { Icon } from './ui'

const isSecret = (name) => /pass|secret|pin\b|token|key\b/i.test(name)
const linkFor = (v) => (/^https?:\/\/\S+$/i.test(v) ? v : /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? `mailto:${v}` : null)

// A cell shows links and hides secrets until it is being edited.
function Cell({ value, secret, label, onChange, onPaste }) {
  const [editing, setEditing] = useState(false)
  const [shown, setShown] = useState(false)
  const [copied, setCopied] = useState(false)
  const link = !secret && linkFor(value)

  async function copy() {
    try { await navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1200) } catch { /* clipboard blocked */ }
  }

  if (editing) {
    return <input autoFocus value={value} aria-label={label} autoComplete="off" spellCheck={false}
      onChange={(e) => onChange(e.target.value)} onPaste={onPaste} onBlur={() => setEditing(false)}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === 'Escape') && e.currentTarget.blur()}
      className="w-full min-w-40 bg-white/10 px-3 py-2.5 outline-none" />
  }
  return (
    <div className="flex min-w-40 items-center gap-2 px-3 py-2.5">
      {link
        ? <a href={link} target="_blank" rel="noreferrer noopener" className="min-w-0 break-all text-sky underline underline-offset-2">{value}</a>
        : null}
      <button type="button" onClick={() => setEditing(true)} aria-label={`Edit ${label}`}
        className={`min-h-6 flex-1 text-left ${link ? 'min-w-6 text-snow/30' : 'min-w-0 break-words'}`}>
        {link ? '✎' : value ? (secret && !shown ? '••••••••' : value) : <span className="text-snow/20">–</span>}
      </button>
      {secret && value && (
        <>
          <button type="button" onClick={() => setShown(!shown)} className="text-xs text-snow/45 hover:text-snow">{shown ? 'Hide' : 'Show'}</button>
          <button type="button" onClick={copy} className="text-xs text-snow/45 hover:text-snow">{copied ? 'Copied' : 'Copy'}</button>
        </>
      )}
    </div>
  )
}

export default function DocTable({ block, onChange }) {
  const { columns, rows } = block
  const set = (next) => onChange({ ...block, ...next })
  const setCell = (r, c, v) => set({ rows: rows.map((row, i) => (i === r ? row.map((x, j) => (j === c ? v : x)) : row)) })

  // Pasting from a spreadsheet or another table fills the cells to the right and below.
  function paste(e, r, c) {
    const text = e.clipboardData.getData('text/plain')
    if (!/[\t\n]/.test(text.trim())) return
    e.preventDefault()
    const data = text.replace(/\r/g, '').replace(/\n+$/, '').split('\n').map((l) => l.split('\t'))
    const width = Math.max(columns.length, c + Math.max(...data.map((l) => l.length)))
    const nextColumns = Array.from({ length: width }, (_, i) => columns[i] ?? `Column ${i + 1}`)
    const nextRows = Array.from({ length: Math.max(rows.length, r + data.length) }, (_, i) =>
      Array.from({ length: width }, (_, j) => data[i - r]?.[j - c] ?? rows[i]?.[j] ?? ''))
    e.target.blur()
    set({ columns: nextColumns, rows: nextRows })
  }

  const removeColumn = (c) => {
    if (rows.some((r) => r[c]) && !window.confirm(`Delete the "${columns[c]}" column and its contents?`)) return
    set({ columns: columns.filter((_, i) => i !== c), rows: rows.map((r) => r.filter((_, i) => i !== c)) })
  }
  const removeRow = (r) => {
    if (rows[r].some(Boolean) && !window.confirm('Delete this row?')) return
    set({ rows: rows.filter((_, i) => i !== r) })
  }

  return (
    <div>
      <div className="overflow-x-auto rounded-xl border border-white/12">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="bg-white/[0.05]">
              {columns.map((name, c) => (
                <th key={c} className="border-b border-r border-white/12 p-0">
                  <div className="flex items-center">
                    <input value={name} onChange={(e) => set({ columns: columns.map((x, i) => (i === c ? e.target.value : x)) })} aria-label={`Column ${c + 1} name`}
                      className="w-full min-w-32 bg-transparent px-3 py-2.5 text-center font-semibold outline-none focus:bg-white/10" />
                    {columns.length > 1 && <button type="button" onClick={() => removeColumn(c)} aria-label={`Delete column ${name}`} className="px-2 text-snow/25 hover:text-pink"><Icon name="x" className="h-3.5 w-3.5" /></button>}
                  </div>
                </th>
              ))}
              <th className="w-10 border-b border-white/12" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row, r) => (
              <tr key={r} className="hover:bg-white/[0.03]">
                {columns.map((name, c) => (
                  <td key={`${r}-${c}-${columns.length}`} className="border-b border-r border-white/12 p-0 align-middle">
                    <Cell value={row[c] || ''} secret={isSecret(name)} label={`${name}, row ${r + 1}`} onChange={(v) => setCell(r, c, v)} onPaste={(e) => paste(e, r, c)} />
                  </td>
                ))}
                <td className="border-b border-white/12 text-center">
                  <button type="button" onClick={() => removeRow(r)} aria-label={`Delete row ${r + 1}`} className="p-2 text-snow/25 hover:text-pink"><Icon name="trash" className="h-4 w-4" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-2 flex gap-4 text-xs font-semibold text-snow/55">
        <button type="button" onClick={() => set({ rows: [...rows, columns.map(() => '')] })} className="hover:text-snow">+ Add row</button>
        <button type="button" onClick={() => set({ columns: [...columns, `Column ${columns.length + 1}`], rows: rows.map((r) => [...r, '']) })} className="hover:text-snow">+ Add column</button>
      </div>
    </div>
  )
}
