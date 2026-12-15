import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { openStore } from '../lib/db.js'
import { createApi } from '../lib/api.js'

test('deleteSource cleans assets and report citations; report export works', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'invest-maint-'))
  const store = openStore(dir)
  const source = store.createSource({ kind: 'file', title: '测试', fileName: 'x.pdf', text: '正文', blocks: [{ id: 'b1', heading: false, text: '正文' }], pageCount: 1 })
  store.replaceDraftCards(source.id, [
    { board: '行业逻辑与框架', title: '卡1', thesis: '论点', points: [], gaps: [], evidence: [{ blockId: 'b1', quote: '正文' }] },
  ])
  const card = store.listCards({ sourceId: source.id })[0]
  const asset = store.createAsset({ sourceId: source.id, kind: 'figure', title: '图', caption: '', sourceNote: '', page: 1, imagePath: '' })
  store.saveAssetImage(asset.id, Buffer.from('fake'))
  const report = store.createReport({
    title: '测试报告',
    content: '# 测试报告\n正文',
    citations: [
      { cardId: card.id, title: '卡1' },
      { cardId: 'doc:' + source.id, title: '文档' },
      { cardId: 'other', title: '其他' },
    ],
  })
  const server = http.createServer(createApi(store))
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = 'http://127.0.0.1:' + server.address().port + '/invest/api'
  try {
    const exported = await fetch(base + '/reports/' + report.id + '/export')
    assert.equal(exported.status, 200)
    assert.match(exported.headers.get('content-type'), /text\/markdown/)
    assert.match(await exported.text(), /测试报告/)

    store.deleteSource(source.id)
    assert.equal(store.getSource(source.id), null)
    assert.equal(store.listCards({ sourceId: source.id }).length, 0)
    assert.equal(store.listAssets({ sourceId: source.id }).length, 0)
    assert.ok(!store.getAssetImage(asset.id))
    const saved = store.getReport(report.id)
    assert.deepEqual(saved.citations.map((item) => item.cardId), ['other'])

    const renamed = store.renameProject('新项目名')
    assert.equal(renamed.name, '新项目名')
  } finally {
    await new Promise((resolve) => server.close(resolve))
    store.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('report export to MOKI writes markdown and manifest', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'invest-moki-r-'))
  const store = openStore(path.join(dir, 'app'))
  const mokiDir = path.join(dir, 'moki')
  const exportDir = path.join(dir, 'out')
  fs.mkdirSync(mokiDir, { recursive: true })
  fs.mkdirSync(exportDir, { recursive: true })
  const db = new DatabaseSync(path.join(mokiDir, 'library.sqlite'))
  db.exec('CREATE TABLE resource_library_items (id TEXT PRIMARY KEY, parent_id TEXT, kind TEXT NOT NULL, name TEXT NOT NULL, target TEXT, tags_json TEXT, sort_order INTEGER, updated_at TEXT)')
  db.prepare('INSERT INTO resource_library_items (id,kind,name,target) VALUES (?,?,?,?)').run('f1', 'local_folder', '报告输出', exportDir)
  db.close()
  process.env.MOKI_LIBRARY_DB = path.join(mokiDir, 'library.sqlite')
  const report = store.createReport({ title: 'MOKI 报告', content: '# MOKI 报告\n正文', citations: [] })
  const server = http.createServer(createApi(store))
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = 'http://127.0.0.1:' + server.address().port + '/invest/api'
  try {
    const res = await fetch(base + '/reports/' + report.id + '/export-moki', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ folderId: 'f1' }),
    })
    const body = await res.json()
    assert.equal(res.status, 200)
    assert.ok(body.files.includes('报告.md'))
    assert.match(fs.readFileSync(path.join(body.path, '报告.md'), 'utf8'), /MOKI 报告/)
  } finally {
    await new Promise((resolve) => server.close(resolve))
    delete process.env.MOKI_LIBRARY_DB
    store.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
