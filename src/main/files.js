import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

// Write beside the file, then swap it in, so a crash cannot leave half a file.
export function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(`${path}.tmp`, JSON.stringify(value, null, 2), { mode: 0o600 })
  renameSync(`${path}.tmp`, path)
}

// Returns null when there is no file. An unreadable file is moved aside, never
// overwritten, and its new path is reported through onDamaged.
export function readJson(path, check, onDamaged) {
  if (!existsSync(path)) return null
  try {
    return check(JSON.parse(readFileSync(path, 'utf8')))
  } catch {
    const aside = path.replace(/\.json$/, `.damaged-${Date.now()}.json`)
    renameSync(path, aside)
    onDamaged?.(aside)
    return null
  }
}
