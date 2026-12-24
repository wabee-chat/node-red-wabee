const { actions, isShown } = require('../resources/actions.js')
const { pages, part, WabeeError } = require('./api.js')

const isEmpty = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length) || (typeof v === 'object' && !(v instanceof Date) && !Object.keys(v).length)
const filled = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => !isEmpty(v)))
const list = (v) => (Array.isArray(v) ? v : String(v ?? '').split(',')).map((x) => String(x).trim()).filter(Boolean)
const object = (v, label) => {
  if (isEmpty(v)) return {}
  if (typeof v !== 'object' || Array.isArray(v)) throw new WabeeError(`"${label}" must be an object`)
  return v
}

/** "order_shipped", "order_shipped:en", or the template's ID. */
const templateOf = (id) => {
  const text = String(id).trim()
  if (/^\d+$/.test(text)) return { id: text }
  const [name, language] = text.split(':')
  return filled({ name, language })
}
/** The editor's boxes are called variables__1, header, buttons__0…: put back where the API expects them. */
const templateValues = (values) => {
  const out = {}
  for (const [key, value] of Object.entries(object(values, 'Its values'))) {
    const [group, name] = key.split(/__(.*)/s)
    if (name === undefined) out[group] = value
    else if (!isEmpty(value)) out[group] = { ...out[group], [name]: value }
  }
  return filled(out)
}
const template = (v) => ({ ...templateValues(v.templateValues), ...templateOf(v.template) })

const optIn = (v) => {
  if (isEmpty(v)) return undefined
  const text = String(v).toLowerCase()
  if (['true', 'yes', 'opted_in'].includes(text)) return true
  if (['false', 'no', 'opted_out'].includes(text)) return false
  throw new WabeeError('"Opt-in" must be true or false')
}
const time = (v) => {
  if (isEmpty(v)) return undefined
  const at = new Date(typeof v === 'number' || /^\d{12,}$/.test(v) ? Number(v) : v)
  if (Number.isNaN(at.getTime())) throw new WabeeError(`"Send at" isn't a time Node-RED understands: ${v}`)
  return at.toISOString()
}
const count = (v, usual) => {
  if (isEmpty(v)) return usual
  const n = Number(v)
  if (!Number.isInteger(n) || n < 1) throw new WabeeError('"How many" must be a whole number, 1 or more')
  return n
}
const truthy = (v) => v === true || v === 'true'

const once = (v) => ({ headers: isEmpty(v.idempotencyKey) ? {} : { 'Idempotency-Key': String(v.idempotencyKey) } })
const send = (content) => (request, v) => request('POST', '/messages', { body: { to: String(v.phone), ...content(v), ...filled({ from: v.from }) }, ...once(v) })
const chat = (change) => (request, v) => request('POST', `/chats/${part(v.phone)}`, { body: { ...change(v), ...filled({ number: v.number }) } })

/** What each action sends to Wabee; what it returns becomes msg.payload. */
const run = {
  sendTemplate: send((v) => ({ template: template(v), ...filled({ name: v.name }) })),
  sendText: send((v) => ({ text: String(v.text) })),
  sendFile: send((v) => ({ media: filled({ url: v.url, type: v.fileType, caption: v.caption, filename: v.filename }) })),
  sendButtons: send((v) => ({ text: String(v.text), buttons: rows(v.buttons, 'Buttons').map((b) => b.title) })),
  sendList: send((v) => ({ text: String(v.text), list: filled({ button: v.button, rows: rows(v.rows, 'Choices') }) })),
  sendForm: send((v) => ({ form: filled({ id: v.form, button: v.button }), ...filled({ text: v.text }) })),
  getMessage: async (request, v) => (await request('GET', `/messages/${part(v.messageId)}`)).message,

  saveContact: async (request, v) => {
    const yes = optIn(v.optIn)
    const body = { phone: String(v.phone), ...filled({ name: v.name, email: v.email, tags: list(v.tags), removeTags: list(v.removeTags), attributes: object(v.attributes, 'Custom fields') }), ...(yes === undefined ? {} : { optIn: yes }) }
    const answer = await request('POST', '/contacts', { body })
    return { ...answer.contact, created: answer.created }
  },
  getContact: async (request, v) => (await request('GET', `/contacts/${part(v.phone)}`)).contact,
  searchContacts: (request, v) => {
    const by = v.searchBy === 'all' ? {} : { [v.searchBy]: v[v.searchBy] }
    return pages(request, '/contacts', 'contacts', { ...by, sort: truthy(v.newestFirst) ? 'newest' : undefined }, count(v.limit, 50))
  },
  removeTag: async (request, v) => (await request('DELETE', `/contacts/${part(v.phone)}/tags/${part(v.tag)}`)).contact,
  deleteContact: (request, v) => request('DELETE', `/contacts/${part(v.phone)}`),

  getChat: async (request, v) => (await request('GET', `/contacts/${part(v.phone)}/messages`, { query: { number: v.number, limit: Math.min(100, count(v.limit, 20)) } })).messages,
  assignChat: chat((v) => ({ assignTo: String(v.assignTo) })),
  unassignChat: chat(() => ({ assignTo: null })),
  closeChat: chat(() => ({ status: 'closed' })),
  reopenChat: chat(() => ({ status: 'open' })),

  startCampaign: async (request, v) => {
    const audience = filled({ tags: v.audience === 'tags' ? list(v.tags) : undefined, segmentId: v.audience === 'segment' ? String(v.segment) : undefined, excludeTags: list(v.excludeTags), includeUnknownOptIn: truthy(v.includeUnknown) || undefined })
    // Wabee reads "no tags" as "everyone", which is never what an empty value meant.
    if (v.audience === 'tags' && !audience.tags) throw new WabeeError('"Tags" is empty')
    const body = { name: String(v.name), template: template(v), audience, ...filled({ sendAt: time(v.sendAt), from: v.from }) }
    return (await request('POST', '/campaigns', { body, ...once(v) })).campaign
  },
  getCampaign: async (request, v) => (await request('GET', `/campaigns/${part(v.campaign)}`)).campaign,
  listCampaigns: (request, v) => pages(request, '/campaigns', 'campaigns', {}, count(v.limit, 50)),
  cancelCampaign: async (request, v) => (await request('POST', `/campaigns/${part(v.campaign)}/cancel`)).campaign,

  addToSequence: (request, v) => request('POST', `/sequences/${part(v.sequence)}/enroll`, { body: { phone: String(v.phone) } }),
  removeFromSequence: (request, v) => request('DELETE', `/sequences/${part(v.sequence)}/enrollments/${part(v.phone)}`),
}

/** Choices as the editor makes them, or a plain list of texts from a message. */
function rows(value, label) {
  if (!Array.isArray(value)) throw new WabeeError(`"${label}" must be a list`)
  return value.map((r) => (typeof r === 'object' && r ? filled(r) : { title: String(r ?? '') })).filter((r) => !isEmpty(r.title))
}

/** Does one action. `values` holds each box's value, already worked out for this message. */
async function perform(name, values, request) {
  const action = actions[name]
  if (!action) throw new WabeeError('Choose what to do first')
  // A choice comes from the editor, never from a message, so what it hides stays out.
  const chosen = Object.fromEntries(Object.entries(values).map(([k, value]) => [k, { value }]))
  const shown = action.fields.filter((f) => isShown(action, chosen, f))
  for (const f of shown) {
    const value = values[f.key]
    if (f.required && (isEmpty(value) || (typeof value === 'string' && !value.trim()))) throw new WabeeError(`"${f.label}" is empty`)
    if (f.kind === 'text' && f.key !== 'sendAt' && typeof value === 'object' && value !== null) throw new WabeeError(`"${f.label}" must be a text, not ${Array.isArray(value) ? 'a list' : 'an object'}`)
  }
  return await run[name](request, Object.fromEntries(shown.map((f) => [f.key, values[f.key]])))
}

module.exports = { perform }
