import assert from 'node:assert/strict'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { ListToolsRequestSchema, CallToolRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import { fileURLToPath } from 'node:url'
import { connectHandoff } from '../src/desktop.ts'
const arg = process.argv[2]
if (arg) {
  const server = new Server({ name: 'test-peer', version: '1' }, { capabilities: { tools: {} } })
  const names = ['run_task', 'task_status', 'stop', 'set_mode']
  if (arg === 'unsafe') names.push('act')
  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: names.map((name) => ({ name, inputSchema: { type: 'object' } })),
  }))
  server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
    if (params.name === 'task_status')
      return { content: [{ type: 'text', text: JSON.stringify({ phase: 'idle' }) }] }
    assert.equal(params.name, 'run_task')
    assert.deepEqual(params.arguments, { mode: 'dry', wait: true, text: '导出 & 回归' })
    return { structuredContent: { task: 'demo', outcome: 'done', steps: ['只规划'] }, content: [] }
  })
  await server.connect(new StdioServerTransport())
} else {
  const spawn = (flag) =>
    connectHandoff(
      new StdioClientTransport({
        command: process.execPath,
        args: ['--experimental-strip-types', fileURLToPath(import.meta.url), flag],
        stderr: 'ignore',
      }),
    )
  await assert.rejects(spawn('unsafe'), /MCP/)
  const c = await spawn('safe')
  try {
    assert.equal((await c.status()).phase, 'idle')
    await assert.rejects(c.run('no', 'manual'))
    assert.equal((await c.run('导出 & 回归', 'dry')).task, 'demo')
  } finally {
    await c.close()
  }
  console.log(
    'MCP stdio OK: deny drive tools, preserve literal task and mode, handle both response shapes.',
  )
}
