import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

function backupRoot(dataDir) {
  return path.join(dataDir, 'backups')
}

function validName(name) {
  return /^[a-zA-Z0-9._-]+$/.test(name) && !name.includes('..')
}

export function listBackups(dataDir) {
  const root = backupRoot(dataDir)
  if (!fs.existsSync(root)) return []
  return fs
    .readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && validName(entry.name))
    .map((entry) => {
      const dir = path.join(root, entry.name)
      const stat = fs.statSync(dir)
      const hasDb = fs.existsSync(path.join(dir, 'invest.db'))
      const hasFiles = fs.existsSync(path.join(dir, 'files'))
      return { name: entry.name, createdAt: stat.mtime.toISOString(), hasDb, hasFiles }
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export function createBackup(dataDir, name) {
  const root = backupRoot(dataDir)
  fs.mkdirSync(root, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-') + (name ? '-' + String(name).replace(/[^a-zA-Z0-9._-]/g, '') : '')
  const dir = path.join(root, stamp)
  fs.mkdirSync(dir, { recursive: true })
  const source = path.join(dataDir, 'invest.db')
  if (!fs.existsSync(source)) throw new Error('找不到研读台数据库')
  const db = new DatabaseSync(source)
  try {
    const target = path.join(dir, 'invest.db').replaceAll("'", "''")
    db.exec(`VACUUM INTO '${target}'`)
  } finally {
    db.close()
  }
  const files = path.join(dataDir, 'files')
  if (fs.existsSync(files)) fs.cpSync(files, path.join(dir, 'files'), { recursive: true })
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ name: stamp, createdAt: new Date().toISOString() }, null, 2))
  return { name: stamp, path: dir, files: fs.existsSync(path.join(dir, 'files')) }
}

export function requestRestore(dataDir, name) {
  if (!validName(name)) throw new Error('备份名称无效')
  const dir = path.join(backupRoot(dataDir), name)
  if (!fs.existsSync(path.join(dir, 'invest.db'))) throw new Error('备份不存在或缺少数据库')
  fs.writeFileSync(path.join(dataDir, 'pending-restore.json'), JSON.stringify({ name, requestedAt: new Date().toISOString() }, null, 2))
  return { name, pending: true, message: '已标记恢复，请完全重启 DSH 后生效' }
}

export function applyPendingRestore(dataDir) {
  const pendingFile = path.join(dataDir, 'pending-restore.json')
  if (!fs.existsSync(pendingFile)) return null
  try {
    const pending = JSON.parse(fs.readFileSync(pendingFile, 'utf8'))
    const dir = path.join(backupRoot(dataDir), String(pending.name || ''))
    const dbFile = path.join(dir, 'invest.db')
    if (!validName(String(pending.name || '')) || !fs.existsSync(dbFile)) {
      fs.renameSync(pendingFile, pendingFile + '.invalid')
      return null
    }
    for (const suffix of ['', '-wal', '-shm']) {
      try {
        fs.unlinkSync(path.join(dataDir, 'invest.db' + suffix))
      } catch {
        /* absent */
      }
    }
    fs.copyFileSync(dbFile, path.join(dataDir, 'invest.db'))
    const filesBackup = path.join(dir, 'files')
    if (fs.existsSync(filesBackup)) {
      fs.rmSync(path.join(dataDir, 'files'), { recursive: true, force: true })
      fs.cpSync(filesBackup, path.join(dataDir, 'files'), { recursive: true })
    }
    fs.renameSync(pendingFile, path.join(dataDir, 'restore-applied-' + Date.now() + '.json'))
    return pending.name
  } catch (error) {
    fs.renameSync(pendingFile, pendingFile + '.failed')
    return null
  }
}
