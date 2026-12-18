import type { Key, Read, Projection, Template } from '../trace.js'
import type { WindowOptions, Viewport } from './viewport.js'
export interface RowWindow extends Pick<Viewport, 'attach' | 'reset'> {
  rows<T>(list: Read<readonly T[]>, key: Key<T>, render: (item: T) => Template | Element): Projection
}
export function rowWindow(options?: WindowOptions): RowWindow
