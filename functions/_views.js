// Generative UI: Donna can answer with a view written in OpenUI Lang. The component list comes from the same
// file the page draws with, and what she writes is parsed here before it is sent on.
import { createLibrary, defineComponent, createParser } from '@openuidev/lang-core'
import { donnaLibrary } from '../src/admin/views/schema.js'

// Made on first use: the library creates a random id, which Cloudflare does not allow while code is loading.
let made
const library = () => (made ||= donnaLibrary({ defineComponent, createLibrary }))

export const viewRules = () => `When an answer is about progress, numbers, comparisons, several tasks, a schedule or a history, also call show_view with a view, and keep your written answer to a few sentences that do not repeat it. Skip the view for simple replies. Use only figures that come from the data. A view only shows information; to create or change anything use the proposal tools.
The code for show_view is written in OpenUI Lang:
${library().prompt({ preamble: 'The root is always Report.', toolCalls: false, bindings: false, editMode: false, inlineMode: false })}`

export const VIEW_TOOL = {
  type: 'function',
  function: {
    name: 'show_view',
    description: 'Show the person a visual view of the answer.',
    parameters: { type: 'object', additionalProperties: false, required: ['code'], properties: { code: { type: 'string', description: 'OpenUI Lang, starting with root = Report(...)' } } },
  },
}

// Keeps only views that actually draw something.
export function readViews(calls) {
  return (calls || []).filter((c) => c.function?.name === VIEW_TOOL.function.name).map((c) => {
    try {
      const code = String(JSON.parse(c.function.arguments).code || '').replace(/^```[\w-]*\n?|```$/g, '').trim()
      if (!code || code.length > 20000) return null
      const result = createParser(library().toJSONSchema(), library().root).parse(code)
      if (result.meta.errors.length) console.error('view', result.meta.errors.slice(0, 3).map((e) => e.message))
      return result.root?.typeName === 'Report' && result.root.props.children?.length ? code : null
    } catch (error) {
      console.error('view', error)
      return null
    }
  }).filter(Boolean).slice(0, 2)
}
