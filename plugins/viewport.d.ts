export interface WindowOptions {
  virtual?: boolean
  height?: number
  overscan?: number
  onSize?: (visible: number) => void
}
export interface Viewport {
  attach(tbody: HTMLTableSectionElement): void
  reset(): void
  dispose(): void
  project<T>(rows: readonly T[]): readonly T[]
}
export function viewport(options: WindowOptions, invalidate: () => void): Viewport
