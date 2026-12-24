const { actions, valueOf, isShown } = require('../resources/actions.js')

/** Works out what every box of a node holds for this message: { phone: '+1…', text: 'Hi' }. */
async function evaluate(RED, node, name, fields, msg) {
  const one = (box) => {
    if (!box || ['pick', 'select', 'switch', 'boxes', 'rows'].includes(box.type)) return box?.value
    // An empty box is empty in every type. Without this, an empty number would be 0 and empty JSON an error.
    if (box.value === '' || box.value === undefined) return undefined
    return new Promise((resolve, reject) =>
      RED.util.evaluateNodeProperty(box.value, box.type, node, msg, (err, value) => (err ? reject(err) : resolve(value))))
  }
  const each = async (boxes) => Object.fromEntries(await Promise.all(Object.entries(boxes || {}).map(async ([k, box]) => [k, await one(box)])))

  const action = actions[name]
  const out = {}
  for (const f of action?.fields ?? []) {
    if (!isShown(action, fields, f)) continue
    const box = valueOf(fields, f)
    if (box.type === 'boxes') out[f.key] = await dropEmpty(each(box.boxes))
    else if (box.type === 'rows') out[f.key] = await Promise.all((box.rows || []).map(each))
    else out[f.key] = await one(box)
  }
  return out
}

const dropEmpty = async (values) => Object.fromEntries(Object.entries(await values).filter(([, v]) => v !== undefined && v !== null && v !== ''))

module.exports = { evaluate }
