// public/wallet.js and public/account.js from web/: what a browser needs to connect a wallet. Run by the Dockerfile,
// and by hand with `npm run build` to try the account page.
import { build } from 'esbuild'
import fs from 'node:fs'
const at = (p) => new URL('../' + p, import.meta.url)
await build({ entryPoints: [at('web/wallet.mjs')].map((u) => u.pathname.replace(/^\/([A-Za-z]:)/, '$1')), outfile: at('public/wallet.js').pathname.replace(/^\/([A-Za-z]:)/, '$1'), bundle: true, minify: true, format: 'esm', target: 'es2022', platform: 'browser', loader: { '.svg': 'dataurl' }, legalComments: 'none' })
fs.copyFileSync(at('web/account.js'), at('public/account.js'))
console.log('public/wallet.js', fs.statSync(at('public/wallet.js')).size)
