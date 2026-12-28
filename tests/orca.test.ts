import { test, assert, mockHost, mountWorker } from 'orca/testing'
import * as main from '../dist/worker.mjs'

test('the Orca worker receives a local workspace, previews and launches a single Agent', async () => {
  const host = mockHost({
    results: {
      'workspace.list': {
        workspaces: [
          {
            id: 'sample',
            kind: 'worktree',
            name: 'demo',
            project: 'studio',
            projectId: 'example',
            path: 'C:/demo',
            branch: 'main',
            hostId: 'local',
          },
        ],
        truncated: false,
      },
      'workspace.readContext': {
        workspaceId: 'sample',
        branch: 'main',
        displayName: 'demo',
        terminals: [],
      },
      'agents.list': { agents: [] },
      'agent.launch': { terminalId: 'terminal-one' },
    },
  })
  const worker = await mountWorker(main, { host })
  const view = await worker.request('board.view', {})
  assert.equal(view.selected, 'sample')
  const review = await worker.request('board.prepare', {
    kind: 'code',
    agent: 'codex',
    workspace: 'sample',
    text: 'dry fixture',
  })
  assert.deepEqual(await worker.request('board.confirm', { ticket: review.ticket }), {
    workspace: 'sample',
  })
  assert.deepEqual(worker.refusals, [])
  await worker.deactivate()
})
