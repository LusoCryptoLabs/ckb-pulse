// The content security policy of the pages. A script runs only when it is a file of this site or one of the scripts
// written into the pages by the code here, which say so with `ours`. Text from outside is never one of them.
import crypto from 'node:crypto'

const known = new Set()
const INLINE = /<script(?![^>]*\ssrc=)(?![^>]*\stype="application\/(?:ld\+)?json")[^>]*>([\s\S]*?)<\/script>/g
// a browser reads the line ends as \n before it hashes
const sha = (js) => `'sha256-${crypto.createHash('sha256').update(js.replace(/\r\n?/g, '\n')).digest('base64')}'`
/** Marks the inline scripts of this piece of page as ours, and gives the piece back. */
export function ours(html) {
  for (const [, js] of html.matchAll(INLINE)) { const h = sha(js); known.delete(h); known.add(h); if (known.size > 2000) known.delete(known.values().next().value) }
  return html
}
/** `wallets`: the account page talks to nodes and wallet services, and shows their icons. */
export function policy(html, { wallets = false } = {}) {
  const scripts = [...new Set([...html.matchAll(INLINE)].map((m) => sha(m[1])))].filter((h) => known.has(h))
  return [
    "default-src 'none'", ["script-src 'self'", ...scripts].join(' '), "style-src 'self' 'unsafe-inline'", "font-src 'self'", "worker-src 'self'", "manifest-src 'self'",
    `img-src 'self' data: ${wallets ? 'https:' : 'https://avatars.githubusercontent.com'}`, `connect-src 'self'${wallets ? ' https: wss:' : ''}`,
    `frame-src ${wallets ? "'none'" : "'self'"}`, "form-action 'self'", "base-uri 'none'", "object-src 'none'", ...(wallets ? ["frame-ancestors 'none'"] : []),
  ].join('; ')
}
