import DOMPurify from 'dompurify'
import { marked } from 'marked'

// Donna's text is shown as formatting only: no images or other things that could load from elsewhere.
export const renderMarkdown = (md) => DOMPurify.sanitize(marked.parse(md), { ALLOWED_TAGS: ['p', 'br', 'strong', 'em', 'del', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'code', 'pre', 'blockquote', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'hr'], ALLOWED_ATTR: [] })

export const PROSE = 'leading-relaxed [&_h1]:text-xl [&_h1]:font-bold [&_h2]:text-lg [&_h2]:font-bold [&_h3]:mt-4 [&_h3]:font-bold [&_li]:ml-5 [&_ol]:list-decimal [&_p+p]:mt-3 [&_td]:border [&_td]:border-white/15 [&_td]:px-3 [&_td]:py-1.5 [&_th]:border [&_th]:border-white/15 [&_th]:px-3 [&_th]:py-1.5 [&_ul]:list-disc'
