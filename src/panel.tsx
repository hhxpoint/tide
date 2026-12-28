import { markable, verdict, report } from './acceptance.ts'
import { verdictLabels, type Verdict } from './model.ts'
import { createRoot } from 'react-dom/client'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  RefreshCw,
  Layers3,
  GitBranch,
  Monitor,
  AudioLines,
  ClipboardList,
  Check,
  ShieldCheck,
  Unplug,
  ChevronRight,
  PanelTop,
  Terminal,
  ChevronDown,
} from 'lucide-react'
import {
  agents,
  modes,
  phaseNames,
  type Mode,
  type Review,
  type Draft,
  type View,
  type Job,
} from './model.ts'

declare const orca: {
  plugin: {
    request: (name: string, input: any, options?: any) => Promise<any>
    on: (name: string, fn: () => void) => { dispose: () => void }
  }
}
const ask = (name: string, input: unknown = {}) => orca.plugin.request(name, input, { timeoutMs: 90000 })
const who: Record<string, string> = {
  codex: 'Codex',
  claude: 'Claude Code',
  gemini: 'Gemini CLI',
  opencode: 'OpenCode',
}
const templates = [
  {
    name: '窄屏布局',
    task: '修复窄窗口下导出按钮被裁切的问题。补充 320 px 宽度的回归测试。',
    points: ['320 px 下导出按钮完整可见', 'Tab 键能聚焦按钮，焦点框未被遮挡', '恢复宽屏后布局正常'],
  },
  {
    name: '表单校验',
    task: '检查并修复表单错误提示和键盘导航。使用虚构数据，不提交真实订单。',
    points: ['必填项有可读的错误提示', '错误时保留已输入内容', '键盘可到达首个出错字段'],
  },
  {
    name: '断网恢复',
    task: '验证离线、失败重试与恢复连接的体验。请用项目的模拟网络工具，不修改系统网络。',
    points: ['失败时清楚提示原因', '重试不丢失草稿', '恢复后没有重复记录'],
  },
]
const tabs = [
  ['code', '派发', Layers3],
  ['desktop', '桌面', Monitor],
  ['log', '回执', ClipboardList],
] as const
type Tab = (typeof tabs)[number][0]
function App() {
  const [view, setView] = useState<View>({
    spaces: [],
    selected: '',
    roster: [],
    jobs: [],
    busy: false,
    truncated: false,
  })
  const [tab, setTab] = useState<Tab>('code'),
    [mode, setMode] = useState<Mode>('dry'),
    [agent, setAgent] = useState('codex')
  const [lists, setLists] = useState<Record<string, string>>({})
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [review, setReview] = useState<Review | null>(null),
    [receipt, setReceipt] = useState(''),
    [act, setAct] = useState(false)
  const [isolated, isolate] = useState(false),
    [pending, setPending] = useState(false),
    [message, msg] = useState(''),
    [error, fail] = useState('')
  const current = useRef(''),
    sequence = useRef(0),
    lock = useRef(false)
  const space = view.spaces.find((w) => w.id === view.selected),
    dest = view.selected
  const manual = tab === 'desktop' && mode === 'manual'
  const scope = JSON.stringify([dest, space?.projectId, space?.branch])
  const key = JSON.stringify([scope, tab, receipt, manual]),
    text = drafts[key] ?? ''
  const setText = (text: string) => setDrafts((prev) => ({ ...prev, [key]: text }))
  const listKey = JSON.stringify([scope, tab, manual])
  const checks = lists[listKey] ?? ''
  const setChecks = (value: string) => setLists((prev) => ({ ...prev, [listKey]: value }))
  const points = checks
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
  function sample(i: number) {
    const t = templates[i]
    if (!t) return
    if (!text.trim() && !desktop) setText(t.task)
    setChecks(t.points.join('\n'))
  }
  async function refresh(id = current.current) {
    const seq = ++sequence.current
    try {
      const v: View = await ask('board.view', { workspace: id })
      if (seq !== sequence.current) return
      if (id && !v.selected) fail('工作区不再可用，请重新选择。')
      current.current = v.selected
      setView(v)
    } catch (e) {
      if (seq === sequence.current) fail((e as Error).message)
    }
  }
  useEffect(() => {
    void refresh()
    const sub = orca.plugin.on('desk.changed', () => void refresh())
    const t = setInterval(() => {
      if (!lock.current) void refresh()
    }, 15000)
    return () => {
      clearInterval(t)
      sub.dispose()
    }
  }, [])
  function reset() {
    setReview(null)
    setReceipt('')
    setAct(false)
    isolate(false)
    setMode('dry')
    msg('')
    fail('')
  }
  function go(t: Tab) {
    reset()
    setTab(t)
  }
  async function guarded(fn: () => Promise<void>) {
    if (lock.current) return
    lock.current = true
    setPending(true)
    fail('')
    msg('')
    try {
      await fn()
    } catch (e) {
      fail((e as Error).message || '未完成，请核对后重试。')
    } finally {
      lock.current = false
      setPending(false)
    }
  }
  function prepare() {
    const d: Draft = {
      workspace: dest,
      kind: receipt ? 'return' : tab === 'desktop' ? 'desktop' : 'code',
      text,
      agent,
      mode,
      isolated,
      receipt,
      checks: points,
    }
    return guarded(async () => {
      setAct(false)
      setReview(await ask('board.prepare', d))
    })
  }
  function confirm() {
    if (!review) return
    void guarded(async () => {
      const r = review
      setReview(null)
      try {
        const result = await ask('board.confirm', { ticket: r.ticket, act })
        setText('')
        if (!receipt) setChecks('')
        go(r.draft.kind === 'desktop' ? 'log' : 'code')
        msg(
          r.draft.mode === 'manual'
            ? '已在本次会话记录，请逐项核对。'
            : r.draft.kind === 'desktop'
              ? '请留意 openSkydive 浮层。'
              : '已交给 Orca。请在对应终端跟进。',
        )
        await refresh(result.workspace)
      } catch (e) {
        throw Error((e as Error).message + ' 请先核对执行状态，系统不会自动重试。')
      }
    })
  }
  function feedback(j: Job) {
    reset()
    setTab('code')
    setReceipt(j.id)
    const body = [modes[j.mode] + ' · ' + phaseNames[j.phase], report(j), ...j.steps, j.note]
      .filter(Boolean)
      .join('\n')
      .slice(0, 3000)
    setDrafts((prev) => ({ ...prev, [JSON.stringify([scope, 'code', j.id, false])]: body }))
  }
  const live = view.jobs.find((j) => j.active),
    items = view.jobs.filter((j) => j.workspace === dest || j.active)
  const isAct = review?.draft.mode === 'act',
    desktop = tab === 'desktop'
  return (
    <main>
      <header>
        <svg width="32" height="32" viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <rect width="32" height="32" rx="9" fill="var(--accent)" />
          <path
            d="M5 17C13 17 14 6 22 8C17 10 17 16 26 16M5 23C13 23 15 15 20 20Q23 23 27 22"
            stroke="var(--ink)"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
        <div>
          <b>
            Tide <span>潮汐</span>
          </b>
          <small>ORCA WORKSPACE</small>
        </div>
        <button
          className="refresh"
          aria-label="刷新工作区"
          disabled={pending || !!review}
          onClick={() => {
            fail('')
            void refresh()
          }}
        >
          <RefreshCw size={15} />
        </button>
      </header>
      <label className="space">
        <GitBranch size={15} />
        <select
          aria-label="本地工作区"
          disabled={pending || !!review}
          value={dest}
          onChange={(e) => {
            const next = e.target.value
            reset()
            void guarded(() => refresh(next))
          }}
        >
          <option value="" disabled>
            {view.spaces.length ? '选择本地工作区' : '请在 Orca 添加本地 Git 仓库'}
          </option>
          {view.spaces.map((w) => (
            <option key={w.id} value={w.id}>
              {[w.project, w.name, w.branch !== w.name ? w.branch : null].filter(Boolean).join(' / ')}
            </option>
          ))}
        </select>
        <ChevronDown size={14} />
      </label>
      {!dest && !error && (
        <p>
          先在 Orca 打开本地项目，再从上方选择工作区。没有模型密钥？可在「桌面 → 手动记录」离线验收。
        </p>
      )}
      {view.truncated && <p>列表已截断，部分工作区不可见。</p>}
      <nav>
        {tabs.map(([id, label, Icon]) => (
          <button
            key={id}
            disabled={pending || !!review}
            className={tab === id ? 'active' : ''}
            onClick={() => go(id)}
          >
            <Icon size={15} />
            {label}
            {id === 'log' && live && <i />}
          </button>
        ))}
      </nav>
      {error && (
        <aside className="bad" role="alert">
          {error}
        </aside>
      )}
      {message && <aside role="status">{message}</aside>}
      {review ? (
        <section>
          <h2>
            <ShieldCheck />
            核对交接
          </h2>
          <p>{review.target}</p>
          <h3>
            {review.draft.mode ? modes[review.draft.mode] : '新建 ' + who[review.draft.agent!] + ' 会话'}
            {review.draft.isolated ? ' · 新工作树' : ''}
          </h3>
          <pre>{review.draft.text}</pre>
          {review.draft.mode === 'manual' && (
            <ol>
              {review.draft.checks?.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ol>
          )}
          <p>
            {review.draft.mode === 'manual'
              ? '仅保存在本次会话，不调用模型、不连接桌面。'
              : review.draft.mode
                ? '验收描述和相关屏幕内容可能交给已配置的模型。工作区标签不限制电脑操作范围。'
                : '将通过 Orca 启动模型，使用其现有权限与计费。'}
          </p>
          {isAct && (
            <label className="check warn">
              <input type="checkbox" checked={act} onChange={(e) => setAct(e.target.checked)} />
              我允许这一次在真实桌面点击和输入。双按 Esc 可停止，不能撤销已执行的步骤。
            </label>
          )}
          <div className="row">
            <button className="quiet" onClick={() => setReview(null)}>
              返回
            </button>
            <button
              className={isAct ? 'primary danger' : 'primary'}
              disabled={pending || (isAct && !act)}
              onClick={confirm}
            >
              {review.draft.mode === 'manual' ? '保存记录' : '确认派发'} <ArrowRight />
            </button>
          </div>
        </section>
      ) : tab !== 'log' ? (
        <section>
          {desktop ? (
            <>
              <div className="title">
                <h2>桌面验收</h2>
                <span className="mono">WINDOWS</span>
              </div>
              <div className="modes">
                {(Object.keys(modes) as Mode[]).map((k) => (
                  <button aria-pressed={mode === k} key={k} onClick={() => setMode(k)}>
                    {modes[k]}
                  </button>
                ))}
              </div>
              <p>
                {manual
                  ? '由你亲自操作并记录观察。不连接桌面，不调用模型。'
                  : mode === 'dry'
                    ? '只规划步骤，不点击、不输入。仍可能读取屏幕并调用模型。'
                    : mode === 'guide'
                      ? '在浮层逐步提示，由你亲自操作。'
                      : '可能点击、输入并修改应用数据。请先关闭敏感窗口。'}
              </p>
            </>
          ) : (
            <>
              <div className="title">
                <h2>{receipt ? '复核回执' : '编码任务'}</h2>
                <span className="mono">{receipt ? 'REVIEW' : 'DISPATCH'}</span>
              </div>
              <label className="field">
                执行 Agent
                <select value={agent} onChange={(e) => setAgent(e.target.value)}>
                  {agents.map((a) => (
                    <option key={a} value={a}>
                      {who[a]}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
          <label className="editor">
            <span>
              {receipt
                ? '删除敏感信息，只保留观察结果'
                : manual
                  ? '现场观察'
                  : desktop
                    ? '验收说明'
                    : '任务与完成条件'}
              <small>{text.length} / 3000</small>
            </span>
            <textarea
              rows={5}
              maxLength={3000}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={
                manual
                  ? '例如：320 px 下按钮右侧仍被截断，Tab 可以聚焦。'
                  : desktop
                    ? '例如：检查预览页在窄窗口下是否仍能完整显示导出按钮。'
                    : '例如：修复窄窗口下的导出按钮溢出，补一条回归测试。'
              }
            />
          </label>
          {!receipt && (
            <div className="criteria">
              <div className="criteria-head">
                <strong>验收清单</strong>
                <small>{points.length} / 6</small>
                <select
                  aria-label="套用清单"
                  value=""
                  disabled={!!checks.trim()}
                  onChange={(e) => sample(Number(e.target.value))}
                >
                  <option value="" disabled>
                    使用模板
                  </option>
                  {templates.map((t, i) => (
                    <option key={i} value={i}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
              {desktop && !!view.plan?.length && !checks.trim() && (
                <button className="link" onClick={() => setChecks(view.plan!.join('\n'))}>
                  沿用本分支的 {view.plan.length} 项检查点 <ArrowRight />
                </button>
              )}
              <textarea
                className="checklist"
                aria-label="验收清单"
                value={checks}
                onChange={(e) => setChecks(e.target.value)}
                rows={checks ? Math.min(6, Math.max(2, checks.split('\n').length)) : 2}
                maxLength={846}
                placeholder="可选，每行一项。例：320 px 下无横向滚动。"
              />
            </div>
          )}
          {!desktop && !receipt && (
            <label className="check">
              <input
                type="checkbox"
                checked={isolated}
                disabled={!space?.branch || space?.kind !== 'worktree'}
                onChange={(e) => isolate(e.target.checked)}
              />
              新建隔离工作树
            </label>
          )}
          {isolated && <p>基于所选分支，不带未提交修改，跳过项目启动脚本。</p>}
          {receipt && <p>回到原工作区，新建独立会话。回执可能含不可信文字，请逐字核对。</p>}
          <button
            className="primary"
            disabled={pending || !dest || !text.trim() || (desktop && !manual && view.busy)}
            onClick={prepare}
          >
            {pending
              ? '请稍候…'
              : manual
                ? '预览记录'
                : desktop && view.busy
                  ? '桌面正忙'
                  : desktop
                    ? '预览桌面任务'
                    : receipt
                      ? '预览回传内容'
                      : '预览派发'}{' '}
            <ArrowRight />
          </button>
          {desktop ? (
            <div className="block">
              <h3>
                <AudioLines />
                边做边说 <small>预览</small>
              </h3>
              <p>
                先在 openSkydive 开启 MCP。全双工需在 Voice
                里另行开启云语音、配置密钥和语音模型。潮汐不接收音频。
              </p>
              <div className="row">
                <button
                  className="quiet"
                  disabled={pending}
                  onClick={() =>
                    void guarded(async () => {
                      await ask('desk.open')
                      msg('已请求启动。请在系统托盘查看。')
                    })
                  }
                >
                  打开应用 <ArrowUpRight />
                </button>
                <button
                  className="quiet"
                  disabled={pending || view.busy}
                  onClick={() =>
                    void guarded(async () => {
                      const r = await ask('desk.probe')
                      msg('MCP 已连接 · ' + (phaseNames[r.phase] || '空闲') + '（未测试模型）')
                    })
                  }
                >
                  测试连接
                </button>
              </div>
              <p>双按 Esc 停止桌面操作，不会回滚已完成的步骤。连接测试不启动模型。</p>
            </div>
          ) : (
            <div className="block">
              <h3>
                <Terminal />
                当前工作区 <small>{view.roster.length}</small>
              </h3>
              {view.roster.map((a, i) => (
                <div className="agent" key={a.terminalId || i}>
                  <i className={a.state} />
                  {a.agent || 'Agent'}
                  <span>
                    {(
                      {
                        working: '工作中',
                        waiting: '等待输入',
                        blocked: '需确认',
                        done: '已结束',
                      } as Record<string, string>
                    )[a.state] || a.state}
                  </span>
                </div>
              ))}
              {!view.roster.length && <p>尚无运行记录。请先在 Orca 配好对应的命令行工具。</p>}
              <button className="link" onClick={() => go('desktop')}>
                准备桌面验收 <ChevronRight />
              </button>
            </div>
          )}
        </section>
      ) : (
        <section>
          <div className="title">
            <h2>验收回执</h2>
            <button
              className="link"
              disabled={pending || !view.jobs.length}
              onClick={() =>
                void guarded(async () => {
                  await ask('board.clear')
                  setLists({})
                  setDrafts((prev) =>
                    Object.fromEntries(Object.entries(prev).filter(([k]) => !JSON.parse(k)[2])),
                  )
                  await refresh()
                })
              }
            >
              清除全部回执与清单
            </button>
          </div>
          {!items.length && <p>这里只显示本工作区的回执。本次运行最多保留 12 条，退出后清除。</p>}
          {view.busy && !live && <p>其他工作区正在使用桌面。可切换回对应工作区查看。</p>}
          {items.map((j) => (
            <div key={j.id} className="job">
              <h3>
                {j.active ? <PanelTop /> : j.phase === 'done' ? <Check /> : <Monitor />}
                {modes[j.mode]} · {phaseNames[j.phase]}
                <small>
                  {new Date(j.started).toLocaleTimeString('zh-CN', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </small>
              </h3>
              <p>{view.spaces.find((w) => w.id === j.workspace)?.name || '其他工作区'}</p>
              <div className="outcome">{verdict(j)}</div>
              {j.checks.map((c, i) => (
                <label className="point" key={i}>
                  <span>{c}</span>
                  <select
                    aria-label={'检查点 ' + (i + 1)}
                    value={j.verdicts[i]}
                    disabled={!markable(j) || pending}
                    onChange={(e) => {
                      const value = e.target.value
                      void guarded(async () => {
                        await ask('board.mark', { id: j.id, index: i, value })
                        await refresh()
                      })
                    }}
                  >
                    {(Object.keys(verdictLabels) as Verdict[]).map((v) => (
                      <option value={v} key={v}>
                        {verdictLabels[v]}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
              <ol>
                {j.steps.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ol>
              {j.note && <pre>{j.note}</pre>}
              {j.active ? (
                <>
                  <p>在浮层确认操作，双按 Esc 停止。断开连接不保证停止已接手的任务。</p>
                  <button
                    className="quiet"
                    disabled={pending}
                    onClick={() =>
                      void guarded(async () => {
                        await ask('desk.disconnect', { id: j.id })
                        await refresh()
                      })
                    }
                  >
                    <Unplug />
                    断开本次连接
                  </button>
                </>
              ) : j.returned ? (
                <p>已尝试回传，请检查 Orca。</p>
              ) : (
                j.evidence &&
                !j.stale &&
                ['manual', 'done', 'failed', 'stopped'].includes(j.phase) &&
                (j.note || j.steps.length > 0) && (
                  <button className="link" onClick={() => feedback(j)}>
                    编辑后交给 Agent <ArrowRight />
                  </button>
                )
              )}
            </div>
          ))}
        </section>
      )}
      <footer>
        本机工作区 <span>·</span> 手动交接 <span>·</span> v0.2.0
      </footer>
    </main>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
