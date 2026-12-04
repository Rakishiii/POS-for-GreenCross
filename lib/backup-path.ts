import path from 'path'

export function getBackupDir() {
  if (process.env.BACKUP_DIR) {
    return path.resolve(process.env.BACKUP_DIR)
  }

  if (process.env.VERCEL || process.env.NETLIFY) {
    return path.join('/tmp', 'pharmacy-pos-backups')
  }

  return path.join(process.cwd(), 'backups')
}
