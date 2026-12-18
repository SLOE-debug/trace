export const rotate = (rows, i) => rows.slice(i % rows.length).concat(rows.slice(0, i % rows.length))
export const engines = ['trace', 'native', 'vue', 'pinia']
export const variants = group => ['list', 'large'].includes(group) ? engines : engines.filter(id => id !== 'native')

// Every 3 or 4 rounds each engine starts once. A complete block covers all 6 or 24 permutations.
function permute(items) {
  if (!items.length) return [[]]
  return items.flatMap(id => permute(items.filter(v => v !== id)).map(rest => [id, ...rest]))
}
export function order(round, index, group) {
  const [first, ...rest] = variants(group)
  const permutations = permute(rest), turn = round + index
  const variant = Math.floor(turn / (rest.length + 1)) % permutations.length
  return rotate([first, ...permutations[variant]], turn)
}
