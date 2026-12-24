const { perform } = require('../lib/run.js')
const { evaluate } = require('../lib/values.js')

module.exports = function (RED) {
  function Wabee(config) {
    RED.nodes.createNode(this, config)
    const account = RED.nodes.getNode(config.account)
    let busy = 0

    this.on('input', async (msg, send, done) => {
      try {
        if (!account) throw new Error('Choose a Wabee account first')
        const values = await evaluate(RED, this, config.action, config.fields, msg)
        busy += 1
        this.status({ fill: 'blue', shape: 'dot', text: 'working…' })
        try {
          msg.payload = await perform(config.action, values, account.request)
        } finally {
          busy -= 1
        }
        if (!busy) this.status({})
        send(msg)
        done()
      } catch (e) {
        this.status({ fill: 'red', shape: 'ring', text: String(e.message).slice(0, 60) })
        // For a Catch node: 429 means "wait and try again", 404 "there's no such contact".
        if (e.statusCode) msg.statusCode = e.statusCode
        // As text, so the Catch node gets just the words and not the kind of error in front.
        done(e.message)
      }
    })
    this.on('close', () => this.status({}))
  }
  RED.nodes.registerType('wabee', Wabee)
}
