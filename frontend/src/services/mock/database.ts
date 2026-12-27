import { scenarios, type Db, type MockConfig } from '../../types/domain/models'
import { ServiceError, type DatabaseInfo } from '../contracts/service'
import { seed } from './seed'
import { validateDb } from './validate'

const key = 'tnci.mock.database'
const version = 1
const defaults: MockConfig = { latencyMs: 0, scenario: 'normal' }
interface Snapshot {
  version: number
  data: Db
  config: MockConfig
}
const listeners = new Set<() => void>()
let revision = 0
let loadedSeed: Promise<Db> | undefined
let volatile: Snapshot | undefined

export function validateConfig(config: MockConfig) {
  if (
    !config ||
    !Number.isInteger(config.latencyMs) ||
    config.latencyMs < 0 ||
    config.latencyMs > 5000 ||
    !scenarios.includes(config.scenario)
  ) {
    throw new ServiceError('validation')
  }
}
function announce() {
  revision++
  for (const listener of listeners) listener()
}
if (typeof window !== 'undefined')
  window.addEventListener('storage', (event) => {
    if (event.key === key || event.key === null) announce()
  })
export const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
export const getRevision = () => revision
function serializedSize(value: string) {
  return value.length * 2
}
async function seeded(): Promise<Snapshot> {
  loadedSeed ??= seed()
    .then((data) => {
      validateDb(data)
      return data
    })
    .catch(() => {
      loadedSeed = undefined
      throw new ServiceError('internal')
    })
  return {
    version,
    data: structuredClone(await loadedSeed),
    config: { ...defaults },
  }
}
function write(snapshot: Snapshot) {
  try {
    localStorage.setItem(key, JSON.stringify(snapshot))
  } catch {
    throw new ServiceError('unavailable')
  }
  volatile = undefined
  announce()
}

async function load(): Promise<{
  snapshot: Snapshot
  recovery: boolean
  writable: boolean
}> {
  let raw: string | null
  try {
    raw = localStorage.getItem(key)
  } catch {
    return {
      snapshot: (volatile ??= await seeded()),
      recovery: false,
      writable: false,
    }
  }
  if (raw === null) {
    const starter = await seeded()
    try {
      write(starter)
    } catch {
      return {
        snapshot: (volatile ??= starter),
        recovery: false,
        writable: false,
      }
    }
    return { snapshot: starter, recovery: false, writable: true }
  }
  try {
    const parsed: Snapshot = JSON.parse(raw)
    if (parsed.version !== version) throw new ServiceError('recovery')
    validateDb(parsed.data)
    validateConfig(parsed.config)
    return { snapshot: parsed, recovery: false, writable: true }
  } catch {
    // Keep the original bytes for recovery. Reads use the deterministic seed until confirmed replacement.
    return { snapshot: await seeded(), recovery: true, writable: true }
  }
}

async function exclusive<T>(action: () => Promise<T>): Promise<T> {
  return typeof navigator !== 'undefined' && navigator.locks
    ? navigator.locks.request(key, action)
    : action()
}

export async function read<T>(
  fn: (db: Db, config: MockConfig) => T,
  strict = false,
): Promise<T> {
  return exclusive(async () => {
    const { snapshot, recovery, writable } = await load()
    if (strict && (recovery || !writable))
      throw new ServiceError(recovery ? 'recovery' : 'unavailable')
    return structuredClone(fn(snapshot.data, snapshot.config))
  })
}

export async function transact<T>(
  change: (db: Db, config: MockConfig) => T,
): Promise<T> {
  return exclusive(async () => {
    const { snapshot, recovery, writable } = await load()
    if (recovery) throw new ServiceError('recovery')
    if (!writable) throw new ServiceError('unavailable')
    const result = change(snapshot.data, snapshot.config)
    validateDb(snapshot.data)
    validateConfig(snapshot.config)
    write(snapshot)
    return structuredClone(result)
  })
}
export async function databaseInfo(): Promise<DatabaseInfo> {
  return exclusive(async () => {
    const { snapshot, recovery, writable } = await load()
    let bytes = 0
    try {
      const raw = localStorage.getItem(key)
      if (raw !== null) bytes = serializedSize(key) + serializedSize(raw)
    } catch {
      /* Storage access can be blocked by browser policy. */
    }
    const counts = Object.fromEntries(
      Object.entries(snapshot.data).map(([name, rows]) => [name, rows.length]),
    ) as DatabaseInfo['counts']
    return {
      version,
      source: 'mock',
      bytes,
      recovery,
      writable,
      counts,
      config: snapshot.config,
    }
  })
}
export async function reset(
  action: 'empty' | 'seed',
  confirmed: true,
  authorize: (db: Db) => void,
): Promise<void> {
  if (confirmed !== true || (action !== 'empty' && action !== 'seed'))
    throw new ServiceError('bad_request')
  return exclusive(async () => {
    const current = await load()
    if (current.recovery || !current.writable)
      throw new ServiceError(current.recovery ? 'recovery' : 'unavailable')
    const snapshot = await seeded()
    authorize(current.snapshot.data)
    if (action === 'empty') {
      for (const table of Object.keys(snapshot.data) as (keyof Db)[]) {
        if (
          table !== 'officers' &&
          table !== 'system' &&
          Array.isArray(snapshot.data[table])
        ) {
          snapshot.data[table].length = 0
        }
      }
    }
    validateDb(snapshot.data)
    write(snapshot)
  })
}
