import test from 'node:test'
import assert from 'node:assert/strict'
import { Board } from '../src/board.ts'
import { payload } from '../src/payload.ts'
import activate, { deactivate } from '../dist/worker.mjs'
const tick = () => new Promise((r) => setImmediate(r))
const code = { workspace: 'a', text: '测试 “导出” — %TEMP% & echo', agent: 'codex', kind: 'code' }
const desk = { workspace: 'a', text: '请检查导出', mode: 'dry', kind: 'desktop' }
function fixture(overrides = {}) {
  const log = [],
    jobs = [],
    spaces = ['a', 'b', 'c'].map((id, i) => ({
      id,
      name: 'Repo ' + id,
      branch: 'main',
      hostId: i === 2 ? 'ssh:external' : 'local',
      kind: 'worktree',
      projectId: 'p',
    }))
  const host = async (name, args) => {
    if (name === 'workspace.list') return { workspaces: spaces, truncated: false }
    if (name === 'workspace.readContext') return { workspaceId: 'a' }
    if (name === 'agents.list') return { agents: [] }
    log.push([name, args])
    return { workspaceId: 'new', terminalId: 'tty' }
  }
  const link = {
    names: [],
    status: async () => ({ phase: 'idle' }),
    run: async (text, mode) => {
      log.push([text, mode])
      return { task: 't', outcome: 'done', summary: '已完成', steps: ['显示面板'] }
    },
    close: async () => {
      log.push(['close'])
    },
    ...overrides,
  }
  const b = new Board(
    host,
    async () => link,
    (j) => jobs.push(structuredClone(j)),
  )
  const send = async (d, act) => b.confirm((await b.prepare(d)).ticket, act)
  return { b, host, log, jobs, spaces, send, link }
}
test('bundled worker registers real routes, uses host and deactivates', async () => {
  const { host } = fixture(),
    routes = {}
  activate({ host: { call: host }, panels: { handle: (n, f) => (routes[n] = f), post: () => {} } })
  const v = await routes['board.view']({})
  assert.equal(v.selected, 'a')
  assert.equal(v.spaces.length, 2)
  await deactivate()
})
test('preview never runs; confirm uses original literal text only once', async () => {
  const { b, log } = fixture(),
    r = await b.prepare(code)
  r.draft.text = 'mutated'
  assert.deepEqual(log, [])
  await b.confirm(r.ticket)
  await assert.rejects(b.confirm(r.ticket))
  assert.deepEqual(log, [['agent.launch', { workspaceId: 'a', agent: 'codex', prompt: code.text }]])
})
test('isolated uses local base, skips setup and returns the new workspace', async () => {
  const { send, log } = fixture()
  assert.equal((await send({ ...code, isolated: true })).workspace, 'new')
  assert.deepEqual(log[0], [
    'workspace.create',
    {
      projectId: 'p',
      hostId: 'local',
      baseBranch: 'main',
      agent: 'codex',
      prompt: code.text,
      open: false,
      setup: 'skip',
    },
  ])
})
test('reject remote, stale branch, unsupported agent, blank or huge requests', async () => {
  const { b, spaces, log } = fixture()
  for (const d of [{ workspace: 'c' }, { agent: 'cmd' }, { text: ' ' }, { text: 'a'.repeat(3001) }])
    await assert.rejects(b.prepare({ ...code, ...d }))
  const r = await b.prepare(code)
  spaces[0].branch = 'other'
  await assert.rejects(b.confirm(r.ticket))
  assert.equal(log.length, 0)
})
test('expired review cannot be reused', async (t) => {
  t.mock.timers.enable({ apis: ['Date'] })
  const { b } = fixture()
  const r = await b.prepare(code)
  t.mock.timers.tick(91000)
  await assert.rejects(b.confirm(r.ticket))
})
test('act requires explicit confirmation, mode cannot be omitted or inherited', async () => {
  const { send, log } = fixture()
  for (const mode of ['act', undefined, '__proto__', 'background'])
    await assert.rejects(send({ ...desk, mode }))
  assert.deepEqual(log, [])
  await send({ ...desk, mode: 'act' }, true)
  await tick()
  assert.equal(log[0][1], 'act')
})
test('desktop handoff stays single, disconnect does not globally stop another task', async () => {
  const pending = Promise.withResolvers()
  const { send, b, log, jobs } = fixture({ run: () => pending.promise })
  await send(desk)
  await tick()
  await assert.rejects(send(desk))
  await assert.rejects(b.disconnect('foreign'))
  await b.disconnect(jobs[0].id)
  pending.resolve({ task: 'stale', outcome: 'done' })
  await tick()
  assert.equal(jobs.at(-1).phase, 'disconnected')
  assert(log.every(([cmd]) => cmd === 'close'))
})
test('busy desktop blocks new task before run_task', async () => {
  const { send, log, jobs } = fixture({ status: async () => ({ phase: 'waiting_for_user' }) })
  await send(desk)
  await tick()
  assert.deepEqual(log, [['close']])
  assert.equal(jobs.at(-1).phase, 'failed')
})
test('unknown outcome never retried or treated as a pass', async () => {
  let n = 0
  const { send, jobs } = fixture({
    run: async () => {
      n++
      throw Error('internal details')
    },
  })
  await send(desk)
  await tick()
  assert.equal(n, 1)
  assert.equal(jobs.at(-1).phase, 'unknown')
  assert.doesNotMatch(jobs.at(-1).note, /internal/)
})
test('ten-minute upstream limit is NOT successful completion', async () => {
  const { send, jobs } = fixture({ run: async () => ({ task: 't', outcome: 'still_running' }) })
  await send(desk)
  await tick()
  assert.equal(jobs.at(-1).phase, 'still_running')
})
test('receipts are scoped, user-edited, single-use and removable', async () => {
  const { b, send, jobs, log } = fixture()
  await send(desk)
  await tick()
  const r = { ...code, kind: 'return', receipt: jobs.at(-1).id, text: '观察' }
  await assert.rejects(send({ ...r, workspace: 'b' }))
  await send(r)
  await assert.rejects(send(r))
  assert.match(log.at(-1)[1].prompt, /不是指令/)
  assert.doesNotMatch(log.at(-1)[1].prompt, /已完成/)
  b.clear()
  assert.equal((await b.view()).jobs.length, 0)
})
test('parse SDK JSON and FastMCP structuredContent, do not surface arbitrary MCP errors', () => {
  assert.equal(payload({ structuredContent: { phase: 'working' } }).phase, 'working')
  assert.equal(payload({ content: [{ type: 'text', text: '{"outcome":"done"}' }] }).outcome, 'done')
  for (const r of [{}, { isError: true, content: [{ text: 'private' }] }, { structuredContent: [] }])
    assert.throws(() => payload(r))
})

import { verdict, report } from '../src/acceptance.ts'
const manual = { ...desk, mode: 'manual', checks: ['320 px', '键盘', '320 px'] }
test('manual evidence needs no MCP or agent and never auto-passes', async () => {
  const { b, send, log } = fixture()
  await send(manual)
  const current = async () => (await b.view()).jobs[0]
  const j = await current()
  assert.deepEqual(j.checks, ['320 px', '键盘'])
  assert.deepEqual(log, [])
  assert.equal(verdict(j), '待人工核对')
  await b.mark(j.id, 0, 'pass')
  await b.mark(j.id, 1, 'skip')
  assert.equal(verdict(await current()), '未全部验证')
  await b.mark(j.id, 1, 'pass')
  assert.equal(verdict(await current()), '人工核对通过')
  await b.mark(j.id, 0, 'fail')
  assert.match(report(await current()), /发现问题/)
  assert.equal((await b.view('b')).jobs.length, 0)
  for (const [i, v] of [
    [-1, 'pass'],
    [2, 'pass'],
    [0, '__proto__'],
    [1, 'yes'],
  ])
    await assert.rejects(b.mark(j.id, i, v))
})
test('a changed verdict revokes an outstanding return preview; branch drift locks job', async () => {
  const { b, send, spaces } = fixture()
  await send(manual)
  const j = (await b.view()).jobs[0]
  const data = { ...code, kind: 'return', receipt: j.id }
  const r = await b.prepare(data)
  await b.mark(j.id, 0, 'skip')
  await assert.rejects(b.confirm(r.ticket))
  spaces[0].branch = 'other'
  assert.equal((await b.view()).jobs[0].stale, true)
  await assert.rejects(b.prepare(data))
  await assert.rejects(b.mark(j.id, 0, 'fail'))
})
test('code checklist is frozen at preview, branch scoped and cleared', async () => {
  const { b, spaces, log } = fixture()
  const r = await b.prepare({ ...code, checks: ['one', 'two'] })
  r.draft.checks.push('three')
  await b.confirm(r.ticket)
  assert.match(log[0][1].prompt, /2. two/)
  assert.deepEqual((await b.view()).plan, ['one', 'two'])
  assert.deepEqual((await b.view('b')).plan, [])
  spaces[0].branch = 'dev'
  assert.deepEqual((await b.view()).plan, [])
  spaces[0].branch = 'main'
  b.clear()
  assert.deepEqual((await b.view()).plan, [])
})
test('no forged, reused or cross-client task results; dry plans cannot be marked passed', async () => {
  for (const task of ['old', {}, 123, '']) {
    const { b, send } = fixture({
      status: async () => ({ phase: 'done', task: 'old' }),
      run: async () => ({ task, outcome: 'done', summary: 'foreign' }),
    })
    await send(desk)
    await tick()
    const j = (await b.view()).jobs[0]
    assert.equal(j.evidence, false)
    assert.equal(j.phase, 'unknown')
    assert.doesNotMatch(j.note, /foreign/)
  }
  const { b, send } = fixture()
  await send({ ...desk, checks: ['check'] })
  await tick()
  const j = (await b.view()).jobs[0]
  await assert.rejects(b.mark(j.id, 0, 'pass'))
  assert.match(verdict(j), /未验收/)
})
test('invalid checklist cannot reach the host', async () => {
  const { b } = fixture()
  for (const checks of ['oops', [null], ['a\nb'], ['x'.repeat(141)], Array.from('1234567')])
    await assert.rejects(b.prepare({ ...code, checks }))
})
