const PREFIX = 'quietly_v2_'


/** Read JSON without destroying malformed data. */
export function readStored(key, fallback) {
  try {
    const raw = localStorage.getItem(PREFIX + key)
    if (raw === null) return { value: fallback, source: 'default' }
    return { value: JSON.parse(raw), source: 'storage' }
  } catch (error) {
    console.warn(`[QUIETLY] Could not read ${key}:`, error)
    return { value: fallback, source: 'error', error }
  }
}


/** Writes are explicit and namespaced; storage errors are surfaced to callers. */
export function writeStored(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value))
    return { ok: true }
  } catch (error) {
    console.error(`[QUIETLY] Could not save ${key}:`, error)
    return { ok: false, error }
  }
}

export function removeStored(key) {
  try {
    localStorage.removeItem(PREFIX + key)
    return { ok: true }
  } catch (error) {
    console.error(`[QUIETLY] Could not remove ${key}:`, error)
    return { ok: false, error }
  }
}

export function storageStatus() {
  try {
    const probe = PREFIX + '__probe__'
    localStorage.setItem(probe, '1')
    localStorage.removeItem(probe)
    return { available: true }
  } catch (error) {
    return { available: false, error }
  }
}

/** Everything Quietly keeps on this device, as one backup object (sounds you added yourself are not included). */
export function exportBackup() {
  const data = {}
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (key && key.startsWith(PREFIX) && key !== PREFIX + '__probe__') data[key.slice(PREFIX.length)] = localStorage.getItem(key)
  }
  return { app: 'quietly', version: 2, exportedAt: new Date().toISOString(), data }
}

/** Checks a backup without touching anything. Returns its entries, or null if it does not look like a Quietly backup. */
export function checkBackup(backup) {
  try {
    if (!backup || backup.app !== 'quietly' || !backup.data || typeof backup.data !== 'object' || Array.isArray(backup.data)) return null
    const entries = Object.entries(backup.data)
    if (entries.length === 0 || entries.length > 200) return null
    for (const [key, value] of entries) {
      if (!/^[a-z0-9-]{1,60}$/i.test(key) || typeof value !== 'string' || value.length > 2000000) return null
    }
    return entries
  } catch { return null }
}

/** Replaces this device's Quietly data with a backup. Writes nothing unless the backup passes the check. */
export function importBackup(backup) {
  const entries = checkBackup(backup)
  if (!entries) return { ok: false }
  try {
    const old = []
    for (let i = 0; i < localStorage.length; i++) { const key = localStorage.key(i); if (key && key.startsWith(PREFIX)) old.push(key) }
    old.forEach(key => localStorage.removeItem(key))
    entries.forEach(([key, value]) => localStorage.setItem(PREFIX + key, value))
    return { ok: true, count: entries.length }
  } catch (error) {
    console.error('[QUIETLY] Could not restore backup:', error)
    return { ok: false }
  }
}
