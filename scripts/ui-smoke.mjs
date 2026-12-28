import { chromium } from 'playwright-core'
import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import activate, { deactivate } from '../dist/worker.mjs'
const executablePath = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find((p) => p && existsSync(p))
if (!executablePath) throw Error('Set CHROME_PATH to Chrome or Edge')
const routes = {},
  calls = [],
  errors = []
const spaces = [
  {
    id: 'demo',
    name: 'preview',
    branch: 'preview',
    hostId: 'local',
    project: 'studio',
    projectId: 'p',
    kind: 'worktree',
  },
]
activate({
  host: {
    async call(method, p) {
      switch (method) {
        case 'workspace.list':
          return { workspaces: spaces }
        case 'workspace.readContext':
          return { workspaceId: 'demo' }
        case 'agents.list':
          return {
            agents: [
              { terminalId: '1', agent: 'Codex', state: 'working', title: null },
              { terminalId: '2', agent: 'Claude Code', state: 'waiting', title: null },
            ],
          }
        case 'agent.launch':
          calls.push(p)
          return { terminalId: 'T' }
        default:
          throw Error(method)
      }
    },
  },
  panels: { handle: (n, f) => (routes[n] = f), post: () => {} },
})
const browser = await chromium.launch({ executablePath, headless: true })
try {
  await mkdir('artifacts', { recursive: true })
  for (const width of [360, 260, 420]) {
    await routes['board.clear']({})
    const page = await browser.newPage({
      viewport: { width, height: 740 },
      colorScheme: width === 420 ? 'light' : 'dark',
    })
    page.setDefaultTimeout(10000)
    page.on('pageerror', (e) => errors.push(String(e)))
    await page.exposeFunction('hostRequest', (n, i) => {
      assert(!n.startsWith('desk.'))
      return routes[n](i)
    })
    await page.addInitScript(() => {
      window.orca = { plugin: { request: window.hostRequest, on: () => ({ dispose() {} }) } }
    })
    await page.goto(pathToFileURL(resolve('dist/panel.html')).href)
    const click = (name) => page.getByRole('button', { name, exact: true }).click()
    const fits = async () =>
      assert(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        'horizontal overflow ' + width,
      )
    await page.getByText('工作中', { exact: true }).waitFor()
    await fits()
    await page
      .locator('textarea')
      .first()
      .fill('修复小窗口下导出按钮被裁切的问题，补充宽度为 320 px 的回归测试。')
    await page.getByLabel('套用清单').selectOption('0')
    await page.screenshot({ path: 'artifacts/dispatch-' + width + '.png', fullPage: true })
    await click('预览派发')
    await click('确认派发')
    await page.getByText(/已交给 Orca/).waitFor()
    await click('桌面')
    await fits()
    await page.getByRole('button', { name: /沿用本分支/ }).click()
    await page
      .locator('textarea')
      .first()
      .fill('把预览窗口缩到 320 px。检查导出按钮是否完整可见，记录结果，不要提交表单。')
    await page.screenshot({ path: 'artifacts/desktop-' + width + '.png', fullPage: true })
    await click('实际操作')
    await click('预览桌面任务')
    await fits()
    const confirm = page.getByRole('button', { name: '确认派发' })
    assert(await confirm.isDisabled())
    await page.getByRole('checkbox').check()
    assert(await confirm.isEnabled())
    await click('返回')
    await click('手动记录')
    await page.getByLabel('套用清单').selectOption('0')
    await page.locator('textarea').first().fill('窄屏下仍有截断，焦点清晰。')
    await click('预览记录')
    await click('保存记录')
    await page.getByLabel('检查点 1').selectOption('fail')
    await page.getByText('发现问题', { exact: true }).waitFor()
    await page.getByLabel('检查点 2').selectOption('pass')
    await page.getByLabel('检查点 3').selectOption('skip')
    await page.screenshot({ path: 'artifacts/review-' + width + '.png', fullPage: true })
    await click('编辑后交给 Agent')
    assert.match(await page.locator('textarea').first().inputValue(), /不通过/)
    await click('回执')
    await fits()
    await page.close()
  }
  assert.equal(calls.length, 3)
  assert.deepEqual(errors, [])
  console.log('UI OK · 260 / 360 / 420 px · dark + light · 3 dispatches, no desktop calls')
} finally {
  await browser.close()
  await deactivate()
}
