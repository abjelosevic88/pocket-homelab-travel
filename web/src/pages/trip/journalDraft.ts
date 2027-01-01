import type { JournalEntry } from '../../lib/types'

// Keep ordinary prose readable in the editor. Escape inline syntax, block
// markers and GFM autolinks before adding our own Markdown hard breaks.
function literalLine(line: string): string {
  // A nonbreaking space keeps blank lines without starting a new paragraph.
  if (!line) return '\u00a0'
  return line
    .replace(/[\\`*_~[\]<>|]/g, '\\$&')
    .replace(/&(?=#|[a-zA-Z][a-zA-Z0-9]*;)/g, '\\&')
    .replace(/^(\s*\d{1,9})([.)])(?=\s|$)/, '$1\\$2')
    .replace(/^(\s*)([#=+\-])/, '$1\\$2')
    .replace(/(https?):(?=\/\/)/gi, '$1\\:')
    .replace(/(www)\./gi, '$1\\.')
    .replace(/@/g, '\\@')
    // Avoid indented code blocks and whitespace stripped at line boundaries.
    .replace(/\t/g, '&#9;')
    .replace(/^ | $/g, '&#32;')
}

// Only the draft changes. The original remains plain text until Save succeeds.
export function journalDraft(entry: JournalEntry) {
  const body = entry.markdown || !entry.body
    ? entry.body
    : entry.body.split(/\r\n?|\n/).map(literalLine).join('  \n')
  return { ...entry, body, markdown: true }
}
