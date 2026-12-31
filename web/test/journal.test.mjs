import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

test('only explicitly marked journal entries render Markdown', async t => {
  const vite = await createServer({
    server: { middlewareMode: true, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  })
  t.after(() => vite.close())
  const { Journal } = await vite.ssrLoadModule('/src/pages/trip/Journal.tsx')
  const { TripCtx } = await vite.ssrLoadModule('/src/pages/trip/ctx.ts')
  const body = '# Train\n\n**literal**\n<tag> & _words_'
  function render(fields, canEdit = false) {
    const journal = [{ id: 1, date: '2026-01-02', body, ...fields }]
    return renderToStaticMarkup(h(TripCtx.Provider, { value: { canEdit, trip: {}, ov: { journal } } }, h(Journal)))
  }
  for (const fields of [{}, { markdown: false }]) {
    const html = render(fields)
    assert.ok(html.includes('<div class="j-body"># Train\n\n**literal**\n&lt;tag&gt; &amp; _words_</div>'))
    assert.doesNotMatch(html, /<strong>|<h1>/)
  }
  const html = render({ markdown: true })
  assert.match(html, /<h1>Train<\/h1>/)
  assert.match(html, /<strong>literal<\/strong>/)
  assert.doesNotMatch(html, /<tag>|aria-label="Edit /)
  const editable = render({ title: 'Morning', user_name: 'Alex' }, true)
  assert.match(editable, /aria-label="Edit Morning by Alex"/)
})
