const { client, pages } = require('../lib/api.js')

const named = (path, key, label = (x) => x.name, value = (x) => x.id) => async (request) =>
  (await request('GET', path))[key].map((x) => ({ value: value(x), label: label(x) }))

/** The lists the editor picks from. */
const LISTS = {
  numbers: named('/numbers', 'numbers', (n) => (n.label || n.name ? `${n.phone} (${n.label || n.name})` : n.phone)),
  templates: async (request) =>
    (await request('GET', '/templates')).templates.map((t) => ({ value: `${t.name}:${t.language}`, label: `${t.name} (${t.language})`, body: t.body, fields: t.fields })),
  forms: named('/forms', 'forms'),
  tags: named('/tags', 'tags', undefined, (t) => t.name),
  segments: named('/segments', 'segments'),
  sequences: named('/sequences', 'sequences'),
  fields: named('/fields', 'fields', (f) => f.label, (f) => f.key),
  team: async (request) => (await request('GET', '/team')).team.filter((p) => p.email).map((p) => ({ value: p.email, label: p.name ? `${p.name} (${p.email})` : p.email })),
  campaigns: async (request) => (await pages(request, '/campaigns', 'campaigns', {}, 200)).map((c) => ({ value: c.id, label: `${c.name} (${c.status})` })),
}

module.exports = function (RED) {
  // Only for our own tests: another address for the API, set in Node-RED's settings file.
  const connect = (key) => client(key, RED.settings.wabeeApiUrl)

  function WabeeAccount(config) {
    RED.nodes.createNode(this, config)
    this.publicUrl = String(config.publicUrl || '').trim().replace(/\/+$/, '')
    this.apiKey = String(this.credentials?.apiKey || '').trim()
    this.request = connect(this.apiKey)
  }
  RED.nodes.registerType('wabee-account', WabeeAccount, { credentials: { apiKey: { type: 'password' } } })

  RED.httpAdmin.get('/wabee/lists/:list', RED.auth.needsPermission('wabee.read'), async (req, res) => {
    const account = RED.nodes.getNode(String(req.query.account || ''))
    const load = Object.hasOwn(LISTS, req.params.list) && LISTS[req.params.list]
    if (!load) return res.status(404).json({ error: 'No such list' })
    if (account?.type !== 'wabee-account') return res.status(409).json({ error: 'Click Deploy once, then the lists from Wabee can load.' })
    try {
      res.json(await load(account.request))
    } catch (e) {
      res.status(502).json({ error: e.message })
    }
  })

  /** "Check the key": the one just typed in, or the saved one. */
  RED.httpAdmin.post('/wabee/check', RED.auth.needsPermission('wabee.write'), async (req, res) => {
    const account = RED.nodes.getNode(String(req.body?.account || ''))
    const key = String(req.body?.key || '').trim() || (account?.type === 'wabee-account' ? account.apiKey : '')
    try {
      const { workspace } = await connect(key)('GET', '/account')
      res.json({ workspace: workspace.name })
    } catch (e) {
      res.status(502).json({ error: e.message })
    }
  })
}
