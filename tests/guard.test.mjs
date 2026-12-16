import test from 'node:test'
import assert from 'node:assert/strict'
import { apply } from '../plugins/yunfan-write-guard/index.js'

test('只读联调时拦截写入，保留查询',async () => {
  let guard, check, calls = 0
  apply({tools:{guard: fn => {guard=fn}}, on:(event,fn) => {if(event==='tools/pre-execute')check=fn}})
  for (const action of ['submit_application','withdraw_application']) {
    const exec = {name:'mcp__yunfan_oa__'+action,args:{confirmed:true}}
    assert.equal((await check(exec,()=>calls++)).kind,'deny')
    assert.ok(guard(exec))
  }
  assert.equal(calls,0)
  await check({name:'mcp__yunfan_oa__whoami'},()=>calls++)
  assert.equal(calls,1)
})
