/** The Wabee node's form in the editor, drawn from actions.js. `state` holds every box's value until Done is clicked. */
window.WabeeForm = (function () {
  const DYNAMIC = ['str', 'msg', 'flow', 'global', 'env', 'jsonata']
  const OBJECT = ['msg', 'json', 'jsonata', 'flow', 'global']
  const WIDTH = 'calc(100% - 110px)'

  return function form(parent, node, accountId) {
    // Read here and not above: older editors load the two files in any order.
    const { actions, initial, valueOf, isShown } = window.WabeeActions
    let action = node.action
    let account = accountId
    // A copy: until Done is clicked, nothing in the node may change.
    const state = $.extend(true, {}, node.fields)
    let lists = {}

    /** A list from Wabee, asked for once each time the form opens. */
    const load = (name) => {
      if (!lists[name]) {
        lists[name] = !account || account === '_ADD_'
          ? $.Deferred().reject('Choose an account to pick from your lists in Wabee.')
          : $.getJSON('wabee/lists/' + name, { account }).then((rows) => rows, (x) => (x.responseJSON && x.responseJSON.error) || 'The lists from Wabee couldn’t load.')
        lists[name].fail((text) => parent.find('.wabee-problem').text(text).show())
      }
      return lists[name]
    }

    const pickType = (f, rows, saved) => {
      const options = rows.map((r) => ({ value: r.value, label: r.label }))
      if (!f.options && !f.multiple) options.unshift({ value: '', label: f.required ? 'choose…' : '' })
      // What was picked earlier stays, also while the list loads or when it's gone from Wabee.
      const kept = f.multiple ? String(saved || '').split(',').filter(Boolean) : saved ? [saved] : []
      for (const value of kept) if (!options.some((o) => o.value === value)) options.push({ value, label: value })
      return { value: 'pick', label: 'pick', icon: 'fa fa-list-ul', showLabel: false, multiple: !!f.multiple, options }
    }

    /** One value: `types` are what it can be, `box` what it is now, `set` what to do when it changes. */
    const typed = (row, types, box, set, width) => {
      const input = $('<input>', { type: 'text' }).appendTo(row)
      input.typedInput({ types, default: box.type })
      input.typedInput('type', box.type)
      input.typedInput('value', box.value === undefined ? '' : String(box.value))
      input.typedInput('width', width || WIDTH)
      input.on('change', () => set({ type: input.typedInput('type'), value: input.typedInput('value') }))
      return input
    }

    const line = (label, required) => $('<div>', { class: 'form-row' }).append($('<label>').text(label + (required ? ' *' : '')))
    const small = (text) => $('<div>', { style: 'width:0; min-width:calc(100% - 114px); margin-left:104px; margin-top:2px; font-size:12px; opacity:.7' }).text(text)

    /** One box for each value a template needs, or for each custom field. */
    const drawBoxes = (f, box, area) => {
      area.empty()
      const say = (text) => area.empty().append(small(text))
      const draw = (rows) => {
        area.empty()
        const known = {}
        for (const r of rows) {
          known[r.key] = (box.boxes || {})[r.key] || { type: 'str', value: '' }
          const row = line(r.label).appendTo(area)
          typed(row, DYNAMIC, known[r.key], (v) => { known[r.key] = v })
        }
        // Boxes of a template picked before would be sent along with this one's.
        box.boxes = known
        state[f.key] = box
      }
      if (f.from === 'fields') {
        say('Loading your custom fields…')
        load('fields').done((rows) => (rows.length ? draw(rows.map((r) => ({ key: r.value, label: r.label }))) : say('You have no custom fields in Wabee yet.'))).fail(say)
        return
      }
      const picked = valueOf(state, { key: 'template', kind: 'pick' })
      if (picked.type !== 'pick') return say('This template comes from a message, so its values do too: choose msg or JSON on the left.')
      if (!picked.value) return say('Choose a template first.')
      say('Loading the template…')
      load('templates').done((rows) => {
        const t = rows.find((r) => r.value === picked.value)
        if (!t) return say('This template isn’t approved, or no longer in Wabee.')
        if (!(t.fields || []).length) {
          box.boxes = {}
          return say('This template has no values to fill in.')
        }
        draw(t.fields.map((x) => ({ key: x.key === null || x.key === undefined ? x.in : x.in + '__' + x.key, label: x.label })))
        if (t.body) area.prepend(small(t.body))
      }).fail(say)
    }

    const drawRows = (f, box, area) => {
      area.empty()
      const list = $('<ol>').appendTo($('<div>', { class: 'form-row', style: 'margin-left:104px' }).appendTo(area))
      const save = () => {
        box.rows = list.editableList('items').map(function () { return $(this).data('data').row }).get()
        list.closest('.red-ui-editableList').find('.red-ui-editableList-addButton').toggle(box.rows.length < f.max)
      }
      list.editableList({
        sortable: true,
        removable: true,
        height: 'auto',
        addItem: (container, _i, item) => {
          item.row = item.row || {}
          for (const [key, label] of f.columns) {
            item.row[key] = item.row[key] || { type: 'str', value: '' }
            const div = $('<div>', { style: 'margin:3px 0' }).appendTo(container)
            typed(div, DYNAMIC, item.row[key], (v) => { item.row[key] = v }, '100%')
            div.find('input').attr('placeholder', label)
          }
          setTimeout(save)
        },
        removeItem: () => setTimeout(save),
        sortItems: save,
      })
      for (const row of box.rows && box.rows.length ? box.rows : [{}]) list.editableList('addItem', { row })
      save()
    }

    const draw = () => {
      parent.empty()
      const a = actions[action]
      if (!a) return
      if (a.note) $('<div>', { class: 'form-tips', style: 'max-width:440px; margin-bottom:12px' }).text(a.note).appendTo(parent)
      $('<div>', { class: 'form-tips wabee-problem', style: 'max-width:440px; margin-bottom:12px; display:none' }).appendTo(parent)

      const redraw = []
      for (const f of a.fields) {
        const box = $.extend({}, valueOf(state, f))
        state[f.key] = box
        const part = $('<div>').appendTo(parent)
        const show = () => part.toggle(isShown(a, state, f))
        redraw.push(show)
        const row = line(f.kind === 'switch' ? '' : f.label, f.required).appendTo(part)

        if (f.kind === 'select') {
          const select = $('<select>', { style: 'width:' + WIDTH }).appendTo(row)
          for (const [value, label] of f.options) $('<option>', { value }).text(label).appendTo(select)
          select.val(box.value).on('change', () => {
            box.value = select.val()
            redraw.forEach((r) => r())
          })
        } else if (f.kind === 'switch') {
          const tick = $('<input>', { type: 'checkbox', style: 'width:auto; margin:0 8px 0 0; vertical-align:baseline' }).prop('checked', box.value === true)
          tick.on('change', () => { box.value = tick.prop('checked') })
          $('<label>', { style: 'width:auto' }).append(tick, document.createTextNode(f.label)).appendTo(row)
        } else if (f.kind === 'boxes' || f.kind === 'rows') {
          const area = $('<div>').appendTo(part)
          const help = small(f.help || '')
          part.append(help)
          const own = f.kind === 'boxes' ? drawBoxes : drawRows
          const fill = () => {
            const mine = box.type === f.kind
            help.toggle(!mine)
            if (mine) own(f, box, area)
            else area.empty()
          }
          let type = box.type
          typed(row, [{ value: f.kind, label: 'fill in below', hasValue: false }, ...OBJECT], box, (v) => {
            Object.assign(box, v)
            if (v.type !== type) {
              type = v.type
              fill()
            }
          })
          fill()
          if (f.from === 'template') parent.off('wabee-template').on('wabee-template', () => box.type === 'boxes' && drawBoxes(f, box, area))
        } else {
          const types = (rows) => (f.kind === 'pick' ? [pickType(f, rows, box.type === 'pick' ? box.value : ''), ...DYNAMIC] : [...new Set([initial(f).type, ...DYNAMIC])])
          let before = JSON.stringify(box)
          const input = typed(row, types((f.options || []).map(([value, label]) => ({ value, label }))), box, (v) => {
            Object.assign(box, v)
            const now = JSON.stringify(v)
            if (f.key === 'template' && now !== before) parent.trigger('wabee-template')
            before = now
          })
          before = JSON.stringify({ type: box.type, value: box.value })
          // Wabee's API can't start a campaign with a picture, video or document in the header.
          const usable = (r) => action !== 'startCampaign' || !(r.fields || []).some((x) => x.in === 'headerMediaUrl')
          if (f.list) load(f.list).done((rows) => input.closest('body').length && input.typedInput('types', types(rows.filter(usable))))
          if (f.help) part.append(small(f.help))
        }
        show()
      }
    }

    draw()
    return {
      setAction: (name) => {
        if (name === action) return
        action = name
        draw()
      },
      setAccount: (id) => {
        if (id === account) return
        account = id
        lists = {}
        draw()
      },
      /** Only this action's boxes: what was typed for another one shouldn't stay in the flow. */
      value: () => {
        const a = actions[action]
        return a ? JSON.parse(JSON.stringify(Object.fromEntries(a.fields.map((f) => [f.key, state[f.key]])))) : {}
      },
    }
  }
})()
