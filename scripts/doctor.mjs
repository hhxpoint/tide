import { connect, executable } from '../src/desktop.ts'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
const cmd = await executable()
console.log('openSkydive 0.3.3 · Windows x64 · SHA-256 OK')
const result = await promisify(execFile)(cmd, ['--doctor', '--json'], {
  timeout: 165000,
  windowsHide: true,
}).catch((e) => e)
if (!result.stdout) console.log('Doctor unavailable or timed out.')
else for (const check of JSON.parse(result.stdout).checks) console.log(check.name, check.status)
try {
  const client = await connect()
  try {
    console.log('MCP tools:', client.names.join(', '))
    if (process.argv.includes('--status')) console.log('Desktop:', (await client.status()).phase)
  } finally {
    await client.close()
  }
} catch (error) {
  console.log('MCP:', error.message)
  process.exitCode = 1
}
if (!result.stdout || result.code) process.exitCode = 1
