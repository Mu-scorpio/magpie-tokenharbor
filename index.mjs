const id = 'tokenharbor-pass'
const origin = 'https://tokenharbor.ai'
const api = origin + '/v1'

async function read(path, auth) {
  if (auth?.type !== 'api' || !auth.key) throw Error('请填写 Token Harbor API Key')
  const res = await fetch(origin + path, {
    headers: { Authorization: 'Bearer ' + auth.key },
    redirect: 'error', signal: AbortSignal.timeout(15000)
  }).catch(() => { throw Error('Token Harbor 连接失败或超时') })
  if (!res.ok) throw Error('Token Harbor HTTP ' + res.status +
    (res.status === 401 ? '，请检查 API Key' : res.status === 403 ? '，请检查邮箱验证状态' : ''))
  return res.json().catch(() => { throw Error('Token Harbor 返回格式异常') })
}

function allowance(data) {
  const windows = []
  function add(name, used, unavailable = false) {
    if (!Number.isFinite(used) || used < 0 || used > 100) throw Error('额度百分比无效')
    const w = { name, used, span: 604800, aside: true }
    if (!unavailable && Number.isFinite(Date.parse(data.reset_at))) w.resetsAt = data.reset_at
    windows.push(w)
  }
  if (data.on_plan) add(data.plan_name || 'Pass', data.plan_used_pct)
  const status = data.free_unavailable ? '（不可用）' : data.models_enabled === false ? '（未启用）' : ''
  add('免费模型' + status, data.used_pct, data.free_unavailable)
  return { plan: data.on_plan ? data.plan_name || 'Pass' : 'Free', windows }
}

export const TokenHarborAuthPlugin = async () => ({
  async config(cfg) {
    cfg.provider ??= {}
    cfg.provider[id] ??= { name: 'Token Harbor Pass', npm: '@ai-sdk/openai-compatible', api, models: {
      'deepseek-v4.1-flash:free': { name: 'DeepSeek V4.1 Flash (Free)', tool_call: true }
    } }
  },
  auth: {
    provider: id,
    methods: [{ type: 'api', label: 'Token Harbor API Key' }],
    async loader(getAuth) {
      const auth = await getAuth()
      if (auth?.type !== 'api' || !auth.key) return {}
      return {
        baseURL: api, apiKey: auth.key,
        async fetch(input, init) {
          const req = new Request(input, init)
          const url = new URL(req.url)
          if (url.origin !== origin || !url.pathname.startsWith('/v1/')) throw Error('仅允许 Token Harbor API')
          req.headers.set('Authorization', 'Bearer ' + auth.key)
          return fetch(req, { redirect: 'error' })
        }
      }
    },
    async usage(getAuth) {
      try { return allowance(await read('/api/cli/free-tier', await getAuth())) }
      catch (err) { return { windows: [], error: err.message } }
    }
  },
  provider: {
    id,
    async models(provider, { auth, local } = {}) {
      if (local || !auth?.key) return provider.models
      const { data } = await read('/v1/models', auth)
      return Object.fromEntries(data.filter(m => m.id).map(m => {
        const model = { api: { id: m.id, url: api, npm: '@ai-sdk/openai-compatible' }, id: m.id, name: m.label || m.id, tool_call: !!m.tool_call }
        if (m.context_length) model.limit = { context: m.context_length }
        if (m.reasoning?.efforts?.length) model.reasoning = true
        return [m.id, model]
      }))
    }
  }
})
