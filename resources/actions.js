/**
 * What the Wabee node can do, and the boxes each action has. The editor draws its form from this and the runtime checks
 * the values against it, so it's loaded in both places.
 *
 * A box is a `kind`:
 *   text    one value: typed in, or taken from msg, flow, global, an environment variable or an expression
 *   pick    the same, or picked from a list: `list` is loaded from Wabee, `options` is fixed; `multiple` picks several
 *   select  a fixed choice that decides which other boxes show (`when`)
 *   boxes   an object: one box for each value a template needs, or for each custom field (`from`)
 *   rows    a list of `columns`, up to `max`
 *   switch  yes or no
 */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make()
  else root.WabeeActions = make()
})(typeof self === 'undefined' ? this : self, function () {
  const phone = { key: 'phone', label: 'Phone', kind: 'text', type: 'msg', value: 'phone', required: true, help: 'With the country code, such as +1 415 555 0123.' }
  const from = { key: 'from', label: 'Send from', kind: 'pick', list: 'numbers', help: 'Which of your WhatsApp numbers sends it. Empty: Wabee chooses.' }
  const number = { key: 'number', label: 'Your number', kind: 'pick', list: 'numbers', help: 'Only if you have several WhatsApp numbers with their own chats.' }
  const once = { key: 'idempotencyKey', label: 'Send once key', kind: 'text', help: 'Optional. A second request with the same key within a day isn’t sent again. An order number works well.' }
  const text = (help) => ({ key: 'text', label: 'Text', kind: 'text', type: 'msg', value: 'payload', required: true, help })
  const template = { key: 'template', label: 'Template', kind: 'pick', list: 'templates', required: true, help: 'An approved template. From a message: its name, or name:language, such as order_shipped:en.' }
  const templateValues = { key: 'templateValues', label: 'Its values', kind: 'boxes', from: 'template', help: 'As an object: { "variables": { "1": "Emma" }, "header": "…", "headerMediaUrl": "https://…", "buttons": { "0": "…" } }' }
  const campaign = { key: 'campaign', label: 'Campaign', kind: 'pick', list: 'campaigns', required: true }
  const sequence = { key: 'sequence', label: 'Sequence', kind: 'pick', list: 'sequences', required: true }
  const tag = { key: 'tag', label: 'Tag', kind: 'pick', list: 'tags', required: true }
  const limit = (value) => ({ key: 'limit', label: 'How many', kind: 'text', type: 'num', value, help: 'At most this many.' })

  const IN_24_HOURS = 'WhatsApp only delivers this within 24 hours of the customer’s last message. After that, send a template.'

  const actions = {
    sendTemplate: { group: 'Messages', label: 'Send a template', note: 'Works at any time, also when the customer hasn’t written to you.', fields: [phone, template, templateValues, { key: 'name', label: 'Name', kind: 'text', help: 'Saved with the contact if this phone number is new.' }, from, once] },
    sendText: { group: 'Messages', label: 'Send a text', note: IN_24_HOURS, fields: [phone, text('Up to 4,096 characters.'), from, once] },
    sendFile: {
      group: 'Messages', label: 'Send a file', note: IN_24_HOURS,
      fields: [phone, { key: 'url', label: 'Link', kind: 'text', required: true, help: 'A public link to the picture, video, sound or document.' },
        { key: 'fileType', label: 'Type', kind: 'pick', options: [['', 'work it out from the link'], ['image', 'picture'], ['video', 'video'], ['audio', 'sound'], ['document', 'document']] },
        { key: 'caption', label: 'Caption', kind: 'text' }, { key: 'filename', label: 'File name', kind: 'text', help: 'What the customer sees. Only for documents.' }, from, once],
    },
    sendButtons: { group: 'Messages', label: 'Send buttons', note: IN_24_HOURS, fields: [phone, text('Up to 1,024 characters.'), { key: 'buttons', label: 'Buttons', kind: 'rows', max: 3, required: true, columns: [['title', 'Button, up to 20 characters']], help: 'As a list: ["Yes", "No"]' }, from, once] },
    sendList: {
      group: 'Messages', label: 'Send a list to choose from', note: IN_24_HOURS,
      fields: [phone, text('Up to 1,024 characters.'), { key: 'rows', label: 'Choices', kind: 'rows', max: 10, required: true, columns: [['title', 'Choice, up to 24 characters'], ['description', 'Small text under it (optional)']], help: 'As a list: [{ "title": "9:00", "description": "30 minutes" }]' },
        { key: 'button', label: 'Button', kind: 'text', help: 'The button that opens the list. Up to 20 characters.' }, from, once],
    },
    sendForm: { group: 'Messages', label: 'Send a WhatsApp form', note: IN_24_HOURS, fields: [phone, { key: 'form', label: 'Form', kind: 'pick', list: 'forms', required: true }, { key: 'text', label: 'Text', kind: 'text', help: 'Shown above the button.' }, { key: 'button', label: 'Button', kind: 'text', help: 'The button that opens the form. Up to 20 characters.' }, from, once] },
    getMessage: { group: 'Messages', label: 'Get a message’s status', fields: [{ key: 'messageId', label: 'Message ID', kind: 'text', type: 'msg', value: 'payload.id', required: true, help: 'From the answer of any “Send” action.' }] },

    saveContact: {
      group: 'Contacts', label: 'Create or update a contact', note: 'Boxes you leave empty change nothing.',
      fields: [phone, { key: 'name', label: 'Name', kind: 'text' }, { key: 'email', label: 'Email', kind: 'text' },
        { key: 'tags', label: 'Add tags', kind: 'pick', list: 'tags', multiple: true, help: 'Typed in: separate them with commas. New tags are made for you.' },
        { key: 'removeTags', label: 'Remove tags', kind: 'pick', list: 'tags', multiple: true },
        { key: 'optIn', label: 'Opt-in', kind: 'pick', options: [['', 'leave as it is'], ['true', 'opted in'], ['false', 'opted out']], help: 'Only say “opted in” if the person agreed to hear from you.' },
        { key: 'attributes', label: 'Custom fields', kind: 'boxes', from: 'fields', help: 'As an object: { "city": "Austin" }' }],
    },
    getContact: { group: 'Contacts', label: 'Get a contact', fields: [phone] },
    searchContacts: {
      group: 'Contacts', label: 'Find contacts',
      fields: [{ key: 'searchBy', label: 'Search by', kind: 'select', value: 'all', options: [['all', 'nothing: list them all'], ['tag', 'tag'], ['email', 'email'], ['name', 'name']] },
        { ...tag, when: ['searchBy', 'tag'] }, { key: 'email', label: 'Email', kind: 'text', required: true, when: ['searchBy', 'email'], help: 'The whole address.' }, { key: 'name', label: 'Name', kind: 'text', required: true, when: ['searchBy', 'name'], help: 'How the name starts.' },
        limit('50'), { key: 'newestFirst', label: 'Newest first', kind: 'switch', when: ['searchBy', 'all', 'tag'] }],
    },
    removeTag: { group: 'Contacts', label: 'Remove a tag from a contact', fields: [phone, tag] },
    deleteContact: { group: 'Contacts', label: 'Delete a contact', note: 'This can’t be undone.', fields: [phone] },

    getChat: { group: 'Chats', label: 'Get a chat’s latest messages', fields: [phone, limit('20'), number] },
    assignChat: { group: 'Chats', label: 'Assign a chat', fields: [phone, { key: 'assignTo', label: 'To', kind: 'pick', list: 'team', required: true, help: 'From a message: the person’s email address in Wabee.' }, number] },
    unassignChat: { group: 'Chats', label: 'Unassign a chat', fields: [phone, number] },
    closeChat: { group: 'Chats', label: 'Close a chat', note: 'It opens again when the customer writes.', fields: [phone, number] },
    reopenChat: { group: 'Chats', label: 'Reopen a chat', fields: [phone, number] },

    startCampaign: {
      group: 'Campaigns', label: 'Start a campaign', note: 'People who opted out never get it.',
      fields: [{ key: 'name', label: 'Name', kind: 'text', required: true, help: 'For your team. Customers don’t see it.' },
        { key: 'audience', label: 'Send to', kind: 'select', value: 'tags', options: [['tags', 'contacts with a tag'], ['segment', 'a segment'], ['everyone', 'everyone']] },
        { key: 'tags', label: 'Tags', kind: 'pick', list: 'tags', multiple: true, required: true, when: ['audience', 'tags'] }, { key: 'segment', label: 'Segment', kind: 'pick', list: 'segments', required: true, when: ['audience', 'segment'] },
        template, templateValues,
        { key: 'sendAt', label: 'Send at', kind: 'text', help: 'Such as 2027-01-15T09:00:00Z, up to 25 days ahead. Empty: now.' },
        { key: 'excludeTags', label: 'Leave out tags', kind: 'pick', list: 'tags', multiple: true },
        { key: 'includeUnknown', label: 'Also send to people who never said yes or no', kind: 'switch' }, from, once],
    },
    getCampaign: { group: 'Campaigns', label: 'Get a campaign’s results', fields: [campaign] },
    listCampaigns: { group: 'Campaigns', label: 'List campaigns', fields: [limit('50')] },
    cancelCampaign: { group: 'Campaigns', label: 'Cancel a campaign', note: 'Messages already sent stay sent.', fields: [campaign] },

    addToSequence: { group: 'Sequences', label: 'Add a contact to a sequence', fields: [phone, sequence] },
    removeFromSequence: { group: 'Sequences', label: 'Remove a contact from a sequence', fields: [phone, sequence] },
  }

  const events = [
    ['message.received', 'New message received'], ['message.status', 'Message status changed'], ['form.submitted', 'WhatsApp form submitted'],
    ['chat.needs_reply', 'Chat needs a reply'], ['chat.assigned', 'Chat assigned'], ['chat.closed', 'Chat closed'],
    ['contact.created', 'New contact'], ['contact.opted_out', 'Contact opted out'], ['contact.opted_in', 'Contact opted back in'],
    ['link.clicked', 'Tracked link clicked'], ['campaign.finished', 'Campaign finished'], ['sequence.finished', 'Sequence finished'], ['template.status', 'Template status changed'],
  ]

  /** What a box holds until someone changes it. */
  const initial = (f) => ({
    type: f.type || { pick: 'pick', boxes: 'boxes', rows: 'rows', select: 'select', switch: 'switch' }[f.kind] || 'str',
    value: f.value || (f.kind === 'switch' ? false : ''),
  })
  const valueOf = (fields, f) => (fields && fields[f.key]) || initial(f)
  /** Whether the box shows, which depends on the choice made in another one. */
  const isShown = (action, fields, f) => {
    if (!f.when) return true
    const other = action.fields.find((x) => x.key === f.when[0])
    return f.when.slice(1).includes(valueOf(fields, other).value)
  }
  /** The labels of required boxes with nothing in them. */
  const missing = (name, fields) => {
    const action = actions[name]
    if (!action) return ['Action']
    return action.fields.filter((f) => {
      if (!f.required || !isShown(action, fields, f)) return false
      const v = valueOf(fields, f)
      return v.type === 'rows' ? !(v.rows || []).some((r) => r.title && r.title.value) : v.value === '' || v.value === undefined || v.value === null
    }).map((f) => f.label)
  }

  return { actions, events, initial, valueOf, isShown, missing }
})
