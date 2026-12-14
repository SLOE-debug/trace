import type { Stop } from '../trace.js'

export interface Route {
  path: string
  hash: string
  query: Record<string, string | string[] | undefined>
}

/** 改写 route 时同步到当前 URL。replace 为 true 时替换当前浏览记录。 */
export function router(options?: { replace?: boolean, name?: string }): { route: Route, dispose: Stop }
