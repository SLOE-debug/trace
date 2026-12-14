/** 立即写入字段。请求失败只撤回仍属于本次请求的改动。 */
export function sync<T extends object, K extends keyof T, R extends void | Partial<Pick<T, K>>>(
  target: T,
  patch: Pick<NoInfer<T>, K>,
  send: (patch: Readonly<Pick<T, K>>, signal: AbortSignal) => R | PromiseLike<R>,
  options?: { signal?: AbortSignal }
): Promise<Awaited<R>>
