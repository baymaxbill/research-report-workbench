import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { openStore } from '../lib/db.js'

test('report versions snapshot and restore while template is stored', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'invest-versions-'))
  const store = openStore(dir)
  try {
    const report = store.createReport({ title: '版本测试', content: '第一版', template: '行业初筛' })
    assert.equal(report.template, '行业初筛')
    store.updateReport(report.id, { content: '第二版' })
    const versions = store.listReportVersions(report.id)
    assert.equal(versions.length, 1)
    assert.equal(versions[0].content, '第一版')
    const restored = store.restoreReportVersion(report.id, versions[0].id)
    assert.equal(restored.content, '第一版')
  } finally {
    store.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
