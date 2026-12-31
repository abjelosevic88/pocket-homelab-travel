import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createElement as h } from 'react'
import { renderToReadableStream, renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

// Capture the portal boundary to exercise the real editor without a browser.
const modalStub = 'virtual:journal-modal'
const vite = await createServer({
  plugins: [{
    name: 'journal-modal-test', enforce: 'pre',
    resolveId(id, importer) {
      if (importer?.endsWith('/WritingEditor.tsx') && id === '../../components/ui') return modalStub
    },
    load(id) {
      if (id === modalStub) return `
        export const messages = []
        export function useToast() { return { toast: message => messages.push(message) } }
        export let modal
        export function Modal(props) { modal = props; return props.children }
        export function Confirm() { throw Error('Unexpected confirmation') }
      `
    },
  }],
  server: { middlewareMode: true, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
})
after(() => vite.close())
const { Journal, JournalModal } = await vite.ssrLoadModule('/src/pages/trip/Journal.tsx')
const { TripCtx } = await vite.ssrLoadModule('/src/pages/trip/ctx.ts')
const { journalDraft } = await vite.ssrLoadModule('/src/pages/trip/journalDraft.ts')
const { default: Article } = await vite.ssrLoadModule('/src/pages/trip/MarkdownArticle.tsx')
const { WritingEditor } = await vite.ssrLoadModule('/src/pages/trip/WritingEditor.tsx')

test('only explicitly marked journal entries render Markdown', async () => {
  const body = '# Train\n\n**literal**\n<tag> & _words_'
  async function render(fields, canEdit = false) {
    const journal = [fields].flat().map((entry, id) => ({ id, date: '2026-01-02', body, ...entry }))
    const stream = await renderToReadableStream(h(TripCtx.Provider, { value: { canEdit, trip: {}, ov: { journal } } }, h(Journal)))
    await stream.allReady
    return new Response(stream).text()
  }
  for (const fields of [{}, { markdown: false }]) {
    const html = await render(fields)
    assert.ok(html.includes('<div class="j-body"># Train\n\n**literal**\n&lt;tag&gt; &amp; _words_</div>'))
    assert.doesNotMatch(html, /<strong>|<h1>/)
  }
  const html = await render({ markdown: true })
  assert.match(html, /<h1>Train<\/h1>/)
  assert.match(html, /<strong>literal<\/strong>/)
  assert.doesNotMatch(html, /<tag>|aria-label="Edit /)
  const editable = await render([{ title: 'Morning', user_name: 'Alex' }, { title: 'Evening', user_name: 'Sam' }], true)
  const cards = editable.split('<section class="card ').slice(1)
  assert.equal(cards.length, 2)
  for (const [i, label] of ['Edit Morning by Alex', 'Edit Evening by Sam'].entries()) {
    const [header, content] = cards[i].split('class="card-body')
    assert.ok(header.includes('class="card-head"') && header.includes(`aria-label="${label}"`))
    assert.doesNotMatch(content, /aria-label="Edit /)
  }
})

test('opening a draft leaves legacy data untouched and a saved draft is never converted twice', () => {
  const body = '**literal**\r\nsecond line'
  for (const format of [{}, { markdown: false }]) {
    const original = Object.freeze({ id: 7, title: 'Old', mood: '😊', body, ...format })
    const draft = journalDraft(original)
    assert.deepEqual(draft, { ...original, markdown: true, body: '\\*\\*literal\\*\\*  \nsecond line' })
    draft.body += '\n\n**new formatting**'
    assert.equal(original.body, body)
    assert.notEqual(journalDraft(original).body, draft.body)
    assert.deepEqual(journalDraft(draft), draft)
  }
  assert.equal(journalDraft({ body: '' }).body, '')
  assert.equal(journalDraft({ body: 'Café by the sea.' }).body, 'Café by the sea.')
})

// Compare the actual GFM output with React rendering literal lines. Unexpected
// headings, links, HTML, emphasis or code blocks will fail the same check.
const samples = {
  blocks: '# Heading\nTitle\n===\n---\n> quote\n+ item\n- [x] done\n1. first\n2) second',
  code: '    indented\n\tmore\n```js\n`code`\n```\n~~~\n~text~',
  inline: '**bold** _words_ ~~gone~~ [a](url) ![img](url) [^1]\n[^1]: footnote',
  table: '| Food | Price |\n| --- | ---: |\n| café | $5 |',
  html: '<script>alert(1)</script>\n<!-- secret -->\n<br> &copy; &frac12; &sup2; &#32; &#x41; &amp;',
  links: 'https://example.org/a?x=1&y=2 www.example.org alex@example.org <https://example.org>',
  spacing: '\n  a   b  \r\n    c\td\r\n\n\n\tend  \n',
  escapes: 'C:\\travel\\_files\\\n\\*stars\\* \\[brackets\\] \\#tag',
  unicode: '東京 · e\u0301 · 🥾\nمرحبا بالعالم\n**Zürich**',
}
for (const [name, body] of Object.entries(samples)) {
  test('legacy text renders literally after conversion: ' + name, () => {
    const draft = journalDraft({ body, markdown: false })
    const html = renderToStaticMarkup(h(Article, { body: draft.body }))
    const lines = body.split(/\r\n?|\n/).map(line => renderToStaticMarkup(line || '\u00a0'))
    assert.equal(html, '<article class="trip-markdown"><p>' + lines.join('<br/>') + '</p></article>')
  })
}

test('new Markdown still supports formatting, explicit links and automatic links', () => {
  const body = '**bold** [link](https://example.org) https://example.org/path\n\n- [x] done'
  const html = renderToStaticMarkup(h(Article, { body }))
  assert.match(html, /<strong>bold<\/strong>/)
  assert.match(html, /href="https:\/\/example.org"/)
  assert.match(html, /href="https:\/\/example.org\/path"/)
  assert.match(html, /type="checkbox"/)
})

test('cancel keeps plain text, save writes the converted draft once', async t => {
  const { api } = await vite.ssrLoadModule('/src/lib/api.ts')
  const put = t.mock.method(api, 'put', async () => {})
  const item = Object.freeze({ id: 9, date: '2026-01-02', title: 'Trip', body: '#1\n**stars**', mood: '', markdown: false })
  const onClose = t.mock.fn()
  const onSaved = t.mock.fn()
  const open = () => renderToStaticMarkup(h(JournalModal, { item, trip: { id: 2 }, onClose, onSaved }))
  const html = open()
  assert.match(html, /<textarea/)
  assert.doesNotMatch(html, /type="checkbox"/)
  const stub = await vite.ssrLoadModule(modalStub)
  stub.messages.length = 0
  stub.modal.onClose()
  assert.equal(onClose.mock.callCount(), 1)
  assert.equal(put.mock.callCount(), 0)
  assert.deepEqual(stub.messages, [])
  assert.equal(open(), html)
  await stub.modal.children.props.onSubmit({ preventDefault() {} })
  assert.equal(put.mock.callCount(), 1)
  assert.deepEqual(put.mock.calls[0].arguments, [
    '/api/v1/trips/2/journal/9', { ...item, markdown: true, body: '\\#1  \n\\*\\*stars\\*\\*' },
  ])
  assert.equal(onSaved.mock.callCount(), 1)
  assert.deepEqual(stub.messages, ['Saved'])
})

test('the shared editor confirms a note only after a successful save', async () => {
  const stub = await vite.ssrLoadModule(modalStub)
  stub.messages.length = 0
  const submit = save => {
    renderToStaticMarkup(h(WritingEditor, { title: 'Edit note', body: 'Draft', saveLabel: 'Save note', save }))
    return stub.modal.children.props.onSubmit({ preventDefault() {} })
  }
  await submit(async () => { throw Error('Conflict') })
  assert.deepEqual(stub.messages, [])
  const pending = submit(async () => {})
  assert.deepEqual(stub.messages, [])
  await pending
  assert.deepEqual(stub.messages, ['Saved'])
})

test('only the editor for an existing editable note offers Delete', async () => {
  const { Notes, NoteEditor } = await vite.ssrLoadModule('/src/pages/trip/Notes.tsx')
  const stub = await vite.ssrLoadModule(modalStub)
  const note = { id: 5, title: 'Packing', body: 'Boots', revision: 1 }
  for (const canEdit of [true, false]) {
    const value = { canEdit, trip: { id: 1 }, ov: { notes: [note] } }
    const page = renderToStaticMarkup(h(TripCtx.Provider, { value }, h(Notes)))
    assert.doesNotMatch(page, /Delete/)
    for (const id of [0, note.id]) {
      renderToStaticMarkup(h(NoteEditor, { initial: { ...note, id }, canSave: canEdit, onDelete() {} }))
      const footer = renderToStaticMarkup(stub.modal.footer)
      assert.equal(footer.includes('>Delete</button>'), canEdit && id !== 0)
    }
  }
})

test('preview links open separately without changing read mode', () => {
  const body = '[Map](https://example.org/map) https://example.org/trail'
  const preview = renderToStaticMarkup(h(Article, { body, preview: true }))
  assert.equal(preview.match(/target="_blank" rel="noopener noreferrer"/g)?.length, 2)
  assert.doesNotMatch(renderToStaticMarkup(h(Article, { body })), /target="_blank"/)
})
