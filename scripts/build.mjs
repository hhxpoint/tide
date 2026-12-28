import { build } from 'esbuild'
import { mkdir, readFile, writeFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
await mkdir('dist', { recursive: true })
const common = {
  bundle: true,
  minify: true,
  metafile: true,
  legalComments: 'inline',
  charset: 'utf8',
  logLevel: 'warning',
}
const worker = await build({
  ...common,
  entryPoints: ['src/worker.ts'],
  platform: 'node',
  format: 'esm',
  target: 'node22',
  outfile: 'dist/worker.mjs',
  banner: {
    js: 'import {createRequire as __tideRequire} from "node:module";const require=__tideRequire(import.meta.url);',
  },
})
const panel = await build({
  ...common,
  entryPoints: ['src/panel.tsx'],
  jsx: 'automatic',
  platform: 'browser',
  format: 'iife',
  target: 'chrome124',
  write: false,
  define: { 'process.env.NODE_ENV': '"production"' },
})
const css = await readFile('src/panel.css', 'utf8')
const html =
  '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Tide</title><style>' +
  css +
  '</style></head><body><div id="root"></div><script>' +
  panel.outputFiles[0].text.replace(/<\/script/gi, '<\\/script') +
  '</script></body></html>\n'
await writeFile('dist/panel.html', html)
const packages = new Set()
for (const bundle of [panel, worker])
  for (const p of Object.keys(bundle.metafile.inputs)) {
    const root = p.match(/^.*node_modules\/(?:@[^/]+\/)?[^/]+/)
    if (root) packages.add(root[0])
  }
let notes = 'Third-party software included in dist/\n'
for (const root of [...packages].sort()) {
  const p = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
  const file = (await readdir(root)).find((f) => /^licen[cs]e(?:\.(md|txt))?$/i.test(f))
  if (!file) throw Error('No license: ' + root)
  notes +=
    '\n--------- ' +
    p.name +
    ' ' +
    p.version +
    ' (' +
    p.license +
    ') ---------\n' +
    (await readFile(join(root, file), 'utf8')).trim() +
    '\n'
}
await writeFile('THIRD_PARTY_NOTICES.txt', notes.replaceAll('\r\n', '\n'))
console.log('Bundled panel, worker and ' + packages.size + ' dependency notices.')
