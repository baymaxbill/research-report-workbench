import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { openStore } from '../lib/db.js'
import { createBackup, listBackups, requestRestore } from '../lib/backup.js'

test('projects isolate data and search returns active project results', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'invest-project-'))
  const store = openStore(dir)
  try {
    const project = store.createProject({ name: '第二项目' })
    store.setActiveProject(project.id)
    const source = store.createSource({ kind: 'paste', title: '项目二资料', text: '独有的关键词 alpha', blocks: [{ id: 'b1', heading: false, text: '独有的关键词 alpha' }] })
    assert.equal(store.listSources().length, 1)
    assert.equal(store.listSources()[0].projectId, project.id)
    const result = store.search('alpha')
    assert.equal(result.sources.length, 1)
    assert.equal(result.sources[0].id, source.id)
    const memory = store.retrieveProjectContext('alpha')
    assert.ok(memory.length >= 1)
    const report = store.createReport({ title: '项目二报告', content: 'alpha 报告', citations: [] })
    store.setActiveProject('p_liquid')
    assert.equal(store.listSources().length, 0)
    assert.equal(store.listReports().length, 0)
    assert.equal(store.getReport(report.id).title, '项目二报告')
    store.setActiveProject(project.id)
    assert.equal(store.listSources().length, 1)
    assert.equal(store.listReports().length, 1)
  } finally {
    store.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('backup creates a restorable snapshot and restore is scheduled', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'invest-backup-'))
  const store = openStore(dir)
  try {
    store.createSource({ kind: 'paste', title: '备份资料', text: 'backup', blocks: [{ id: 'b1', heading: false, text: 'backup' }] })
    const backup = createBackup(dir, 'unit')
    assert.ok(backup.name)
    assert.equal(listBackups(dir)[0].name, backup.name)
    const pending = requestRestore(dir, backup.name)
    assert.equal(pending.pending, true)
    assert.equal(fs.existsSync(path.join(dir, 'pending-restore.json')), true)
  } finally {
    store.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
