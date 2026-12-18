import type { Ref, Read, tx } from '../trace.js'

type Item<T> = T extends ReadonlyArray<infer V> ? V : NonNullable<T>
export interface BindOptions<T> {
  /** 用业务主键比较对象。选项的 .item 属性可放对象，value 默认按字符串读取。 */
  by?: (item: Item<T>) => unknown
  trim?: boolean
  /** 空输入映射到 null。number 和 range 控件默认启用。 */
  number?: boolean
  /** 在 change 或失焦时提交文本。 */
  lazy?: boolean
  /** 文本停止输入后等待的毫秒数，失焦时立即提交。 */
  debounce?: number
  /** 开启撤销并设置本次事务的名称。 */
  tx?: string
  /** 指向 createTrace() 返回的 tx，默认使用全局 tx。 */
  transaction?: typeof tx
}
export function bind<T extends object, K extends keyof T>(
  target: T | Read<T>, key: K, options?: BindOptions<T[K]>
): Ref<HTMLElement>
/** 只在输入法合成或延迟提交期间为 true。 */
export function isEditing(element: Element): boolean
