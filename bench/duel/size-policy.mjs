// The public KB label uses 1,024 bytes per unit. Enforce the limit on exact bytes.
export const coreBudget = 5 * 1024
export const budgetLabel = coreBudget / 1024 + ' KiB'

export function coreSize(bytes) {
  const remaining = coreBudget - bytes
  return {
    label: (bytes / 1024).toFixed(1) + ' KB',
    fits: remaining >= 0,
    margin: (remaining >= 0 ? '剩余 ' : '超出 ') + Math.abs(remaining).toLocaleString('en-US') + ' B'
  }
}
