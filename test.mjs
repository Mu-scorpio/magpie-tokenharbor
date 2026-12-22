import test from 'node:test'
import assert from 'node:assert/strict'
import { TokenHarborAuthPlugin } from './index.mjs'
const plugin = await TokenHarborAuthPlugin()
const auth = async () => ({ type: 'api', key: 'test' })
function usage(data, status = 200) {
  globalThis.fetch = async () => Response.json(data, {status})
  return plugin.auth.usage(auth)
}
test('两项额度独立，重置时间相同', async () => {
  const reset_at = '2026-12-25T17:34:02Z'
  const r = await usage({on_plan:true,plan_name:'Agent Pass',plan_used_pct:0,used_pct:63,reset_at})
  assert.deepEqual(r.windows.map(w => [w.used,w.resetsAt,w.aside]),[[0,reset_at,true],[63,reset_at,true]])
})
test('无套餐、尚未激活', async () => {
  const r = await usage({on_plan:false,used_pct:0,reset_at:null})
  assert.equal(r.windows.length,1)
  assert.equal(r.windows[0].resetsAt,undefined)
})
test('免费额度不可用时不承诺重置', async () => {
  const r = await usage({used_pct:100,free_unavailable:true,reset_at:'2026-12-25T17:34:02Z'})
  assert.equal(r.windows[0].resetsAt,undefined)
})
test('鉴权错误或缺失数据不伪造用量', async () => {
  assert.match((await usage({},401)).error,/401/)
  assert.ok((await usage({})).error)
})
test('拒绝跨站发送密钥',async () => {
  const loader = await plugin.auth.loader(auth)
  await assert.rejects(loader.fetch('https://example.org/v1/models'))
})
