export type Stop = () => void
export type Read<T> = () => T
export type Key<T> = (item: T, index: number) => unknown
export type Ref<E extends Element> = (node: E) => void | Stop

declare const view: unique symbol
export interface Template { readonly [view]: 'html' }
export interface Projection { readonly [view]: 'projection' }
export type Child = Template | Projection | string | number | bigint | boolean | null | undefined
export type Binding = Child | object | ((event: Event) => unknown)

export interface Patch {
  readonly path: string
  readonly oldVal: unknown
  readonly newVal: unknown
}
export interface TraceRecord {
  readonly id: number
  readonly type: 'tx' | 'write' | 'undo' | 'redo' | 'rollback'
  readonly origin: string | undefined
  readonly label: string
  readonly timestamp: number
  readonly patches: readonly Patch[]
}
export interface Statistics {
  readonly subscriptions: number
  readonly ms: number
}
export interface History {
  /** 撤销和重做的总容量，默认 100。设成 0 仍支持异常回滚。 */
  limit: number
  readonly canUndo: boolean
  readonly canRedo: boolean
  readonly undoCount: number
  readonly redoCount: number
  readonly nextRedo: TraceRecord | undefined
  readonly entries: readonly TraceRecord[]
}
export interface TraceContext {
  store: typeof store
  tx: typeof tx
  undo: typeof undo
  redo: typeof redo
  getStores: typeof getStores
  readonly history: History
}

/** 独立的状态登记表、同步事务和撤销栈。origin 用于区分追踪来源。 */
export function createTrace(origin?: string): TraceContext
/** 保留原始嵌套类型和只读 getter。只代理普通对象和数组。同一个原始对象经不同 store 读写时共享通知。 */
export function store<T extends object>(initial: T, name?: string): T
/** 比较不同入口背后的原始对象。直接写入原始对象不会触发响应式更新。 */
export function raw<T>(value: T): T
/** 只接受同步工作。网络请求请用 plugins/sync.js。 */
export function tx<T>(label: string, fn: () => T & (T extends PromiseLike<unknown> ? never : unknown)): T
export const history: History
export function undo(): boolean
export function redo(): boolean
export function getStores(): Readonly<Record<string, unknown>>
export function subscriptions(): number
export function onTrace(cb: (record: TraceRecord, stats: Statistics) => void): Stop
/** 立即运行。回调可返回在重跑前和卸载时调用的清理函数。 */
export function effect(fn: () => void | Stop): Stop
export function selector<T>(read: Read<T>): (value: T) => boolean
/** 动态值请传箭头函数。ref 使用元素类型，事件使用对应的事件类型。 */
export function html(parts: TemplateStringsArray, ...values: Binding[]): Template
/** 键必须唯一。数组可能有空洞或重复值时，可使用 (_, i) => i 进行槽位复用。 */
export function each<T>(list: Read<Iterable<T>>, key: Key<T>, render: (item: T) => Template | Element): Projection
export function boundary(render: Read<Child>, fallback: (error: unknown) => Child): Projection
export function mount(container: Element | DocumentFragment, viewFn: Read<Child>): Stop

/** 注册一个清理动作。返回值可提前执行清理。 */
export function own(cleanup: Stop): Stop
/** 脱离当前追踪和清理作用域执行。内部新建的订阅须自行停止。 */
export function isolate<T>(fn: Read<T>): T
/** 供视口等插件使用。source 是独立的内部对象，不能与状态对象复用。 */
export function track(source: object, key?: PropertyKey): void
export function notify(source: object, key?: PropertyKey): void
