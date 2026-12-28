export const agents = ['codex', 'claude', 'gemini', 'opencode'] as const
export const modes = { manual: '手动记录', dry: '仅规划', guide: '逐步引导', act: '实际操作' } as const
export type Mode = keyof typeof modes
export type Workspace = {
  id: string
  projectId?: string
  hostId: string | null
  name: string
  project?: string
  branch: string | null
  kind: string
}
export type Agent = {
  terminalId: string | null
  agent: string | null
  state: string
  title?: string | null
}
export type Draft = {
  kind: 'code' | 'desktop' | 'return'
  workspace: string
  text: string
  agent?: string
  isolated?: boolean
  mode?: Mode
  receipt?: string
  checks?: string[]
}
export type Job = {
  id: string
  workspace: string
  mode: Mode
  phase: string
  started: number
  steps: string[]
  note: string
  active: boolean
  returned?: boolean
  branch: string | null
  projectId?: string
  checks: string[]
  verdicts: Verdict[]
  evidence: boolean
  stale?: boolean
}
export const verdictLabels = { pending: '待检查', pass: '通过', fail: '不通过', skip: '未测' } as const
export type Verdict = keyof typeof verdictLabels
export type View = {
  plan?: string[]
  spaces: Workspace[]
  selected: string
  roster: Agent[]
  jobs: Job[]
  busy: boolean
  truncated: boolean
}
export type Review = { ticket: string; draft: Draft; target: string }
export const phaseNames: Record<string, string> = {
  starting: '连接中',
  working: '执行中',
  waiting_for_user: '等待你确认',
  paused: '已暂停',
  done: '已结束',
  manual: '人工记录',
  failed: '未完成',
  stopped: '已停止',
  lost: '连接中断',
  still_running: '请转到浮层',
  unknown: '需核对',
  disconnected: '已断开',
}
