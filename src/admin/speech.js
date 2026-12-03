// Turns Donna's written answer into something that sounds like talking. Some voices read symbols aloud
// ("dot", "dash", "asterisk"), so formatting is removed and every pause becomes ordinary punctuation.
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

function line(raw) {
  return raw
    .replace(/^\s{0,3}#{1,6}\s+/, '').replace(/^\s*>+\s?/, '')
    .replace(/^\s*(?:[-*+•]|\d{1,2}[.)])\s+/, '') // bullet and list numbers
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, title, shown) => shown || title)
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+|www\.\S+/g, 'a link')
    .replace(/\b(20\d\d)-(\d\d)-(\d\d)\b/g, (all, y, m, d) => (MONTHS[m - 1] ? `${MONTHS[m - 1]} ${Number(d)}` : all))
    .replace(/\p{Extended_Pictographic}|️/gu, '')
    .replace(/\s*(?:→|->|=>)\s*/g, ' to ')
    .replace(/\s*&\s*/g, ' and ')
    .replace(/(\p{L})\s*\/\s*(\p{L})/gu, '$1 or $2')
    .replace(/\s+[-–—]+\s+|\s*[—|]\s*/g, ', ')
    .replace(/\s*[([{]\s*/g, ', ').replace(/\s*[)\]}]/g, ',')
    .replace(/[*_~`#<>\\^"“”«»]/g, '')
    .replace(/\.{2,}|…/g, '.')
    // Tidy the pauses left behind, so no mark is ever on its own or doubled.
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/[,;:]+(?=[,.;:!?])/g, '')
    .replace(/([.!?])[,;:]+/g, '$1')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,.;:!?-]+|[\s,;:-]+$/g, '')
}

export function speakable(text) {
  return String(text)
    .replace(/```[\s\S]*?```/g, ' ')
    .split('\n')
    .filter((l) => !/^[\s|:*_=-]*$/.test(l)) // blank lines, rules and table dividers
    .map(line)
    .filter((l) => /[\p{L}\p{N}]/u.test(l))
    .map((l) => (/[.!?]$/.test(l) ? l : `${l}.`))
    .join(' ')
}

// Splits at real sentence ends only (not inside 3.5 or example.com), then groups sentences so
// there are no gaps between short ones. Browsers cut off very long pieces.
export function chunks(spoken, size = 220) {
  const out = []
  for (const sentence of spoken.split(/(?<=[.!?])\s+(?=[\p{Lu}\p{N}])/u)) {
    if (out.length && out.at(-1).length + sentence.length < size) out[out.length - 1] += ` ${sentence}`
    else out.push(sentence)
  }
  return out.filter(Boolean)
}
