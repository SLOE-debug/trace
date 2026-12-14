import { isolate, store } from '../trace.js'

// Keep only local text edits. Unedited fields always read the current source.
export function form(source, {
  fields = isolate(() => Object.keys(source)), format = {}, rules = {}, name
} = {}) {
  const base = key => Object.hasOwn(format, key)
    ? format[key](source[key]) : String(source[key] ?? '')
  const draft = store({
    edits: Object.create(null),
    get dirty() {
      return Object.keys(this.edits).some(key => this.edits[key] !== base(key))
    },
    get errors() {
      const errors = Object.create(null)
      for (const [key, validate] of Object.entries(rules)) {
        const message = validate(read(key), read)
        if (message) errors[key] = message
      }
      return Object.freeze(errors)
    },
    get valid() { return !Object.keys(this.errors).length }
  }, name)

  function read(key) { return draft.edits[key] ?? base(key) }
  function edit(key, text) {
    if (base(key) === text) delete draft.edits[key]
    else draft.edits[key] = text
  }
  function reset() { draft.edits = Object.create(null) }
  function changes(all = false) {
    const entries = fields.map(key => [key, read(key)])
    return Object.fromEntries(all ? entries : entries.filter(([key, text]) => text !== base(key)))
  }
  return { draft, read, edit, reset, changes }
}
