const BASE = 'https://api.wabee.chat/v1'
const TIMEOUT_MS = 60_000

class WabeeError extends Error {
  constructor(message, status) {
    super(message)
    this.name = 'WabeeError'
    if (status) this.statusCode = status
  }
}

/** One value inside a path. "." and ".." would be read as folders, whatever they're encoded as. */
const part = (value) => {
  const text = String(value ?? '').trim()
  if (!text || /^\.{1,2}$/.test(text)) throw new WabeeError(text ? `"${text}" isn't a valid ID` : 'A phone number, ID or tag is empty')
  return encodeURIComponent(text)
}

/** What talks to Wabee with one key: request(method, path, { query, body, headers }) gives the answer or throws Wabee's own words. */
function client(apiKey, base = BASE) {
  return async function request(method, path, { query = {}, body, headers = {} } = {}) {
    if (!apiKey) throw new WabeeError('The Wabee account has no API key. Open it and paste one.')
    const url = new URL(base + path)
    for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v))
    let response
    let text
    try {
      response = await fetch(url, {
        method,
        headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      text = await response.text()
    } catch (e) {
      if (e.name === 'TimeoutError') throw new WabeeError(`Wabee didn't answer within ${TIMEOUT_MS / 1000} seconds`)
      throw new WabeeError(`Couldn't reach Wabee: ${e.cause?.code || e.cause?.message || e.message}`)
    }
    let data
    try {
      data = JSON.parse(text)
    } catch {
      data = undefined
    }
    if (!response.ok) throw new WabeeError((typeof data?.error === 'string' && data.error) || `Wabee answered with status ${response.status}`, response.status)
    if (data === undefined) throw new WabeeError('Wabee’s answer couldn’t be read', response.status)
    return data
  }
}

/** Every page of a list, up to `limit` rows. */
async function pages(request, path, key, query, limit) {
  const rows = []
  let after
  do {
    const page = await request('GET', path, { query: { ...query, limit: Math.min(100, limit - rows.length), after } })
    rows.push(...(page[key] || []))
    after = page.next
  } while (after && rows.length < limit)
  return rows
}

module.exports = { client, pages, part, WabeeError }
