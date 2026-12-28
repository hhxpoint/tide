import { Board } from './board.ts'
import { connect, openApp } from './desktop.ts'
import { phaseNames } from './model.ts'

type Orca = {
  host: { call: (method: string, args: Record<string, unknown>) => Promise<any> }
  panels: {
    handle: (name: string, method: (input: any) => Promise<unknown>) => unknown
    post: (name: string, data: unknown) => unknown
  }
}
let board: Board | undefined
export default function activate(orca: Orca) {
  const b = new Board(
    (m, p) => orca.host.call(m, p),
    connect,
    (job) => {
      void orca.host
        .call('statusBar.update', {
          id: 'desk',
          text: '潮汐 · ' + phaseNames[job.phase],
          tone: job.active || job.evidence ? 'accent' : 'warning',
        })
        .catch(() => {})
      orca.panels.post('desk.changed', { id: job.id })
    },
  )
  board = b
  const routes: Record<string, (data: any) => Promise<unknown>> = {
    'board.view': (input) => b.view(input?.workspace),
    'board.prepare': (input) => b.prepare(input),
    'board.confirm': (input) => b.confirm(input?.ticket, input?.act),
    'board.mark': async (input) => {
      await b.mark(input?.id, input?.index, input?.value)
      return true
    },
    'desk.disconnect': async (input) => {
      await b.disconnect(input?.id)
      return true
    },
    'desk.probe': () => b.probe(),
    'desk.open': async () => {
      await openApp()
      return true
    },
    'board.clear': async () => {
      b.clear()
      return true
    },
  }
  for (const [name, handle] of Object.entries(routes)) orca.panels.handle(name, handle)
}
export async function deactivate() {
  await board?.dispose()
  board = undefined
}
