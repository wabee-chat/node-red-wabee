const { createHmac, timingSafeEqual } = require('crypto')
const { part } = require('../lib/api.js')

const MAX_BODY = 1024 * 1024
const RETRY_MS = [10_000, 30_000, 60_000, 300_000]

const same = (a, b) => a.length === b.length && a.every((x) => b.includes(x))

/** The request's body as text. Node-RED doesn't read it for us, but a middleware in someone's settings file might have. */
function readBody(req) {
  if (req.body !== undefined && req._body) return Promise.resolve(Buffer.isBuffer(req.body) || typeof req.body === 'string' ? String(req.body) : JSON.stringify(req.body))
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (c) => {
      size += c.length
      if (size > MAX_BODY) reject(new Error('Too large'))
      else chunks.push(c)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

module.exports = function (RED) {
  /** The running triggers, by the ID in their address. */
  const running = new Map()
  /** What this Node-RED last registered in Wabee for each of them, to clean up after a change of key or address. */
  const registered = new Map()
  /** Changes to one trigger's webhook happen one after the other, also across a deploy. */
  const queues = new Map()
  const inTurn = (key, work) => {
    const next = (queues.get(key) || Promise.resolve()).then(work, work)
    queues.set(key, next)
    const clean = () => queues.get(key) === next && queues.delete(key)
    next.then(clean, clean)
    return next
  }

  const forget = async ({ url, request }) => {
    try {
      await request('DELETE', '/webhooks', { query: { url } })
    } catch (e) {
      // Someone already deleted it in Wabee: that's what was wanted.
      if (e.statusCode !== 404) throw e
    }
  }

  /** Makes sure Wabee has exactly one webhook for this address, with these events. One that's right already stays. */
  async function register(node) {
    const { key, url, events, account } = node.wabee
    const before = registered.get(key)
    if (before && (before.url !== url || before.apiKey !== account.apiKey)) {
      registered.delete(key)
      await forget(before).catch((e) => node.warn(`The old webhook is still in Wabee: ${e.message}`))
    }
    const { webhooks } = await account.request('GET', '/webhooks')
    let kept = false
    for (const hook of webhooks.filter((w) => w.url === url)) {
      if (!kept && hook.enabled && same(hook.events, events)) kept = true
      else await account.request('DELETE', `/webhooks/${part(hook.id)}`)
    }
    if (!kept) await account.request('POST', '/webhooks', { body: { url, events, name: `Node-RED: ${node.name || 'Wabee trigger'}`.slice(0, 80) } })
    registered.set(key, { url, apiKey: account.apiKey, request: account.request })
  }

  function WabeeTrigger(config) {
    RED.nodes.createNode(this, config)
    const account = RED.nodes.getNode(config.account)
    const events = (config.events || []).filter(Boolean)
    // Inside a subflow, Node-RED gives nodes a new ID at every start. These two together stay the same.
    const key = String(this._alias ? `${this.z}-${this._alias}` : this.id).replace(/[^\w.-]/g, '')
    let closed = false
    let timer

    const problem = (text, status) => {
      this.status({ fill: 'red', shape: 'ring', text: status || text })
      this.error(text)
    }

    this.on('close', async (removed, done) => {
      closed = true
      clearTimeout(timer)
      if (running.get(key) === this) running.delete(key)
      this.status({})
      try {
        if (removed) {
          await inTurn(key, async () => {
            const hook = registered.get(key)
            registered.delete(key)
            if (hook) await forget(hook)
          })
        }
      } catch (e) {
        this.warn(`The webhook is still in Wabee: ${e.message}`)
      }
      done()
    })

    if (!account?.apiKey) return problem('Choose a Wabee account with an API key', 'no account')
    if (!events.length) return problem('Tick at least one event', 'no events')
    if (RED.settings.httpNodeRoot === false) return problem('This Node-RED takes no requests from outside: httpNodeRoot is false in its settings', 'httpNodeRoot is off')
    if (!/^https:\/\/[^/]/.test(account.publicUrl)) return problem('Wabee needs this Node-RED’s public https:// address. Fill it in in the Wabee account.', 'no public address')

    // Only someone with the API key can make this code, and it's the same after a restart, so nothing has to be stored.
    const token = createHmac('sha256', account.apiKey).update(`node-red trigger ${key}`).digest('hex').slice(0, 40)
    const root = String(RED.settings.httpNodeRoot || '/').replace(/^\/*/, '/').replace(/\/+$/, '')
    this.wabee = { key, token, events, account, url: `${account.publicUrl}${root}/wabee/${key}/${token}` }
    running.set(key, this)

    this.onEvent = (event) => {
      if (event.event === 'webhook.test') return this.status({ fill: 'green', shape: 'dot', text: 'test event arrived' })
      if (!events.includes(event.event)) return
      const data = event.data || {}
      if (event.event === 'message.status' && !(config.statuses || []).includes(data.status)) return
      this.send({
        topic: event.event,
        payload: data,
        phone: data.phone ?? data.contactId,
        event: { id: event.id, name: event.event, at: event.at, workspaceId: event.workspaceId },
      })
    }

    const start = async (attempt) => {
      this.status({ fill: 'yellow', shape: 'ring', text: 'connecting…' })
      try {
        await inTurn(key, () => (closed ? undefined : register(this)))
        if (!closed) this.status({ fill: 'green', shape: 'dot', text: 'listening' })
      } catch (e) {
        if (closed) return
        problem(e.message, String(e.message).slice(0, 60))
        // A wrong key or plan stays wrong. Anything else can pass.
        if (e.statusCode && e.statusCode < 500 && e.statusCode !== 429) return
        timer = setTimeout(() => start(attempt + 1), RETRY_MS[Math.min(attempt, RETRY_MS.length - 1)])
      }
    }
    start(0)
  }
  RED.nodes.registerType('wabee-trigger', WabeeTrigger)

  if (RED.settings.httpNodeRoot === false) return
  RED.httpNode.post('/wabee/:key/:token', async (req, res) => {
    const node = running.get(req.params.key)
    const given = Buffer.from(String(req.params.token))
    const wanted = Buffer.from(node?.wabee.token || '')
    if (!node || given.length !== wanted.length || !timingSafeEqual(given, wanted)) return res.sendStatus(404)
    let event
    try {
      event = JSON.parse(await readBody(req))
    } catch (e) {
      return res.sendStatus(e.message === 'Too large' ? 413 : 400)
    }
    // Wabee only wants to know it arrived. The flow can take as long as it likes.
    res.sendStatus(200)
    node.onEvent(event || {})
  })
}
