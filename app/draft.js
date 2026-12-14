import { form } from '../plugins/form.js'
import { fields } from './tickets.js'

function tags(text) {
  return [...new Set(text.split(/[,，、]/).map(part => part.trim()).filter(Boolean))]
}

export function createDraft(item) {
  const editor = form(item, {
    fields, name: 'draft',
    format: { tags: list => list.join('，') },
    rules: {
      title: text => text.trim() ? '' : '请填写工单标题。',
      hours: text => {
        const hours = Number(text)
        return hours > 0 && hours <= 999 && Number.isInteger(hours * 2)
          ? '' : '工时须在 0.5 到 999 小时之间，按半小时填写。'
      }
    }
  })

  function changes() {
    const result = editor.changes(!item.id)
    for (const key of Object.keys(result)) {
      const text = result[key].trim()
      result[key] = key === 'tags' ? tags(text) : key === 'hours' ? Number(text) : text
    }
    return result
  }
  return { ...editor, changes }
}
