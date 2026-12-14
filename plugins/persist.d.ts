import type { Stop } from '../trace.js'

export interface Persistence {
  readonly ready: Promise<void>
  flush(): Promise<void>
  dispose: Stop
}

export interface PersistenceOptions<T> {
  /** 默认使用 localStorage，设为 true 使用 IndexedDB。 */
  indexed?: boolean
  fields?: readonly Extract<keyof T, string>[]
  onError?: (error: unknown) => void
}

/** 自动读写同源、同名、可序列化的 JSON 文档，一次保存整份选定字段。 */
export function persist<T extends object>(state: T, key: string, options?: PersistenceOptions<T>): Persistence
