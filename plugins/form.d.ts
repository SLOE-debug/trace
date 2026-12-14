export interface Form<K extends string> {
  readonly draft: {
    readonly dirty: boolean
    readonly valid: boolean
    readonly errors: Readonly<Partial<Record<K, string>>>
    readonly edits: Partial<Record<K, string>>
  }
  read(key: K): string
  edit(key: K, value: string): void
  reset(): void
  changes(all: true): Record<K, string>
  changes(all?: boolean): Partial<Record<K, string>>
}

export interface FormOptions<T, K extends Extract<keyof T, string>> {
  name?: string
  fields?: readonly K[]
  format?: { [P in NoInfer<K>]?: (value: T[P]) => string }
  rules?: Partial<Record<NoInfer<K>, (text: string, read: Form<NoInfer<K>>['read']) => string | void>>
}

/** 文本草稿。未修改的字段自动跟随原对象，changes(true) 返回全部字段。 */
export function form<T extends object, K extends Extract<keyof T, string> = Extract<keyof T, string>>(
  source: T,
  options?: FormOptions<T, K>
): Form<K>
