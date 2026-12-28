import { type Job, type Verdict, verdictLabels } from './model.ts'

export function checklist(raw: unknown): string[] {
  if (raw === undefined) return []
  if (
    !Array.isArray(raw) ||
    raw.some((x) => typeof x !== 'string' || /[\r\n\0]/.test(x) || x.length > 140)
  )
    throw Error('每个检查点限一行，最多 140 字。')
  const items = [...new Set(raw.map((x) => x.trim()).filter(Boolean))]
  if (items.length > 6) throw Error('最多填写 6 个检查点。')
  return items
}
export function attach(text: string, checks: string[]) {
  return checks.length
    ? [text, '', '验收清单：', ...checks.map((c, i) => i + 1 + '. ' + c)].join('\n')
    : text
}
export function markable(j: Job) {
  return (
    j.evidence &&
    !j.active &&
    !j.stale &&
    !j.returned &&
    j.mode !== 'dry' &&
    ['manual', 'done', 'failed', 'stopped'].includes(j.phase)
  )
}
export function verdict(j: Job) {
  if (j.stale) return '分支已变化'
  if (j.mode === 'dry') return '仅规划 · 未验收'
  if (!j.evidence || !j.checks.length) return '无验收结论'
  if (j.verdicts.includes('fail')) return '发现问题'
  if (j.verdicts.includes('pending')) return '待人工核对'
  return j.verdicts.every((v) => v === 'pass') ? '人工核对通过' : '未全部验证'
}
export function report(j: Job) {
  return [verdict(j), ...j.checks.map((s, i) => '[' + verdictLabels[j.verdicts[i]] + '] ' + s)].join(
    '\n',
  )
}
export function applyMark(j: Job, index: number, value: Verdict) {
  if (
    !markable(j) ||
    !Number.isInteger(index) ||
    index < 0 ||
    index >= j.checks.length ||
    typeof value !== 'string' ||
    !Object.hasOwn(verdictLabels, value)
  )
    throw Error('该检查点不可修改。')
  j.verdicts[index] = value
}
