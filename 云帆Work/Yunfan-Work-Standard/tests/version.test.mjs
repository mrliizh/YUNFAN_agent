import test from 'node:test'
import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { execFileSync, spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'
import { routes } from '../plugins/yunfan-brand/index.js'

const root = fileURLToPath(new URL('../../', import.meta.url))
const launch = 'Yunfan-Work-Standard/Start.command'
const entries = [launch, '启动云帆Work.command', '检查云帆Work.command']
const read = name => readFileSync(join(root, name), 'utf8')
const version = read('VERSION').trim()
const report = (dir, path) => execFileSync(join(dir, path), ['--version'], {
  cwd: tmpdir(), encoding: 'utf8', env: { PATH: '/usr/bin:/bin', YUNFAN_VERSION: '0.0.0' }
}).trim()

test('两个本机入口和宿主使用同一份 VERSION，不依赖当前目录或课堂配置', () => {
  assert.match(version, /^\d+\.\d+\.\d+(\+dev|-rc\.\d+)?$/)
  for (const file of entries) {
    assert.doesNotMatch(read(file), /^\s*echo .*云帆 ?Work[- ]\d+\.\d+/m)
    if (file === launch || process.platform === 'darwin') assert.equal(report(root, file), version)
  }
})

test('升级只改 VERSION 即可，缺失或非法版本在读取账号前终止', t => {
  const dir = mkdtempSync(join(tmpdir(), 'yf-version-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  mkdirSync(join(dir, 'Yunfan-Work-Standard'))
  for (const f of entries) copyFileSync(join(root, f), join(dir, f))
  const file = join(dir, 'VERSION')
  for (const bad of [null, 'v3.0', '03.0.0', '3.0.0\nEXTRA', '3.0.0-rc.01']) {
    if (bad !== null) writeFileSync(file, bad)
    const result = spawnSync(join(dir, launch), ['--version'], { encoding: 'utf8' })
    assert.equal(result.status, 1)
    assert.match(result.stderr, /VERSION/)
  }
  for (const v of ['3.0.0-rc.1', '3.0.0']) {
    writeFileSync(file, v + '\n')
    for (const f of entries) {
      if (f === launch || process.platform === 'darwin') assert.equal(report(dir, f), v)
    }
  }
})

// 模拟宿主的模块加载器，使用实际的配置路由和前端组件，不访问外部服务。
async function display(t, value) {
  const original = process.env.YUNFAN_VERSION
  t.after(() => {
    if (original === undefined) delete process.env.YUNFAN_VERSION
    else process.env.YUNFAN_VERSION = original
  })
  process.env.YUNFAN_VERSION = value
  const route = routes({}).find(r => r.path === '/api/yunfan/config')
  let view
  const calls = []
  const document = { title: '', createElement: () => ({ setAttribute(k, v) { this[k] = v }, getAttribute(k) { return this[k] } }) }
  const react = {
    Component: class { setState(update) { Object.assign(this.state, update) } },
    createElement: (type, props, ...children) => ({ type, props, children })
  }
  const loader = { load({ factory }) { view = factory(() => react) } }
  const source = read('Yunfan-Work-Standard/plugins/yunfan-brand/client.js')
  runInNewContext(source.replace('return module.exports;', 'return { Header, configReady, updateTitle };'), {
    window: { __ModuleLoader__: loader }, document, fetch: async path => {
      calls.push(path)
      return route.fetch({ url: path })
    }
  })
  const Label = view.Header().children[1].type
  const early = new Label()
  early.componentDidMount()
  await view.configReady
  const expected = value ? '云帆 Work · ' + value : '云帆 Work'
  assert.equal(document.title, expected)
  document.title = '宿主标题'
  view.updateTitle()
  assert.equal(document.title, expected)
  for (const label of [early, new Label()]) assert.equal(label.render()?.children[0] ?? '', value)
  early.componentWillUnmount()
  assert.deepEqual(calls, ['/api/yunfan/config'])
}
test('网页标题和页头同步显示项目版本', t => display(t, version))
test('模拟 3.0.0 版本无需改前端', t => display(t, '3.0.0'))
test('缺少版本信息时不显示过期版本', t => display(t, ''))
