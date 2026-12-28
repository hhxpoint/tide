export function payload(result: any) {
  if (result?.isError) throw Error('桌面引擎拒绝了请求。请检查托盘中的 MCP 开关、当前任务和模型配置。')
  let data = result?.structuredContent
  if (!data) {
    try {
      data = JSON.parse(result.content.find((b: any) => b.type === 'text').text)
    } catch {
      throw Error('无法解析 MCP 回执。')
    }
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error('无效的 MCP 回执。')
  return data as Record<string, unknown>
}
