import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

export default function MarkdownArticle({ body, preview }: { body: string; preview?: boolean }) {
  return <article className="trip-markdown" onClick={e => {
    // Keep links independent of the clickable journal summaries on Home.
    if ((e.target as Element).closest('a')) e.stopPropagation()
  }}>
    <Markdown remarkPlugins={[remarkGfm]} skipHtml disallowedElements={['img']}
      components={{
        // GFM's second autolink pass can relink escaped text. Only links
        // parsed from the original source have a source position.
        a: ({ node, children, ...props }) => !node?.position && /^(https?:|mailto:)/i.test(props.href ?? '')
          ? <>{children}</> : <a {...props} target={preview ? '_blank' : undefined}
            rel={preview ? 'noopener noreferrer' : undefined}>{children}</a>,
      }}
      remarkRehypeOptions={{ handlers: {
        // Preserve horizontal whitespace while keeping Markdown soft breaks
        // as spaces and emitting exactly one line break per hard break.
        // Returning a list keeps the renderer from trimming indentation after a break.
        text: (_, node) => [{ type: 'text', value: node.value.replace(/\n/g, ' ') }],
        break: () => ({ type: 'element', tagName: 'br', properties: {}, children: [] }),
      } }}>{body}</Markdown>
  </article>
}
