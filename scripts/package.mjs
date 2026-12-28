import { copyFile, mkdir } from 'node:fs/promises'
const dest = 'artifacts/Tide'
await mkdir(dest + '/plugin/dist', { recursive: true })
for (const file of [
  'orca-plugin.json',
  'dist/worker.mjs',
  'dist/panel.html',
  'LICENSE',
  'THIRD_PARTY_NOTICES.txt',
])
  await copyFile(file, dest + '/plugin/' + file)
for (const file of ['README.md', 'Install.cmd', 'Install.ps1', 'LICENSE'])
  await copyFile(file, dest + '/' + file)
await copyFile('artifacts/Tide.exe', dest + '/Tide.exe')
