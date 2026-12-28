import { payload } from './payload.ts'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { spawn } from 'node:child_process'

// The unsigned v0.3.3 installer is checked independently. Pin its entry point too.
const digest = 'f3010856feb101850453b41d1c9b9fecb366b08e31476244b3ee9409088e00dc'
export async function executable() {
  if (process.platform !== 'win32') throw Error('桌面验收需要 Windows x64。')
  const path = join(
    process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'),
    'openSkydive',
    'openskydive.exe',
  )
  const hash = createHash('sha256')
  try {
    for await (const data of createReadStream(path)) hash.update(data)
  } catch {
    throw Error('未找到 openSkydive，请按说明为当前用户安装 0.3.3。')
  }
  if (hash.digest('hex') !== digest)
    throw Error('openSkydive 版本或哈希已变化，已阻止启动。请核对兼容版本。')
  return path
}
export async function openApp() {
  const path = await executable()
  await new Promise<void>((resolve, reject) => {
    const child = spawn(path, [], { shell: false, windowsHide: true, detached: true, stdio: 'ignore' })
    child.once('error', reject).once('spawn', () => {
      child.unref()
      resolve()
    })
  })
}
export async function connect() {
  const command = await executable()
  const transport = new StdioClientTransport({
    command,
    args: ['--mcp', '--tools', 'handoff'],
    stderr: 'ignore',
  })
  return connectHandoff(transport)
}
// The packaged worker always supplies the pinned transport. Tests exercise the same SDK path over stdio.
export async function connectHandoff(transport: StdioClientTransport) {
  const client = new Client({ name: 'tide', version: '0.2.0' })
  const close = () => client.close().catch(() => {})
  try {
    await client.connect(transport, { timeout: 50000 })
    const names = (await client.listTools({}, { timeout: 13000 })).tools.map((t) => t.name)
    if (
      !names.includes('task_status') ||
      !names.includes('run_task') ||
      names.some((n) => !['run_task', 'task_status', 'stop', 'set_mode'].includes(n))
    )
      throw Error('协议版本不兼容')
    return {
      names,
      close,
      status: async () =>
        payload(
          await client.callTool({ name: 'task_status', arguments: {} }, undefined, { timeout: 15000 }),
        ),
      run: async (text: string, mode: string) => {
        if (!['dry', 'guide', 'act'].includes(mode)) throw Error('未知桌面模式')
        return payload(
          await client.callTool({ name: 'run_task', arguments: { text, mode, wait: true } }, undefined, {
            timeout: 640000,
          }),
        )
      },
    }
  } catch {
    await close()
    throw Error('MCP 初始化失败。请检查 openSkydive 0.3.3 和随附 Python 运行时。')
  }
}
