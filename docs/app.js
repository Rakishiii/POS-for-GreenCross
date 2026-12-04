// Demo logic: a small point of sale and product list that run entirely in the
// browser. Changes are kept in localStorage on this device only.
(function () {
  'use strict'

  const STORE_KEY = 'greencross-demo-v1'
  const TYPES = ['Medicine', 'Medical Supply', 'Cosmetic', 'Herbal', 'Galenicals', 'Topical Medicine', 'Other']
  const DAY = 86400000
  const today = new Date()
  today.setHours(0, 0, 0, 0)

  const peso = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' })
  const longDate = new Intl.DateTimeFormat('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })
  const $ = (id) => document.getElementById(id)
  const esc = (value) =>
    String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
  const plural = (n, word, many = word + 's') => `${n} ${n === 1 ? word : many}`
  const round2 = (n) => Math.round(n * 100) / 100

  // ---- State -------------------------------------------------------------
  function loadSaved() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE_KEY) || '{}')
      return { added: Array.isArray(saved.added) ? saved.added : [], stock: saved.stock || {}, saleNo: saved.saleNo || 1001 }
    } catch {
      return { added: [], stock: {}, saleNo: 1001 }
    }
  }

  let saved = loadSaved()
  let products = []

  function buildProducts() {
    const base = globalThis.DEMO_PRODUCTS.map((p) => ({ ...p, expiry: new Date(today.getTime() + p.expiryDays * DAY) }))
    const added = saved.added.map((p) => ({ ...p, expiry: new Date(p.expiry), isNew: true }))
    products = base.concat(added).map((p) => ({ ...p, stock: saved.stock[p.id] ?? p.stock }))
  }

  function persist() {
    const stock = {}
    for (const p of products) stock[p.id] = p.stock
    saved.stock = stock
    try { localStorage.setItem(STORE_KEY, JSON.stringify(saved)) } catch { /* private mode: keep in memory */ }
  }

  const daysLeft = (p) => Math.round((p.expiry - today) / DAY)
  const isLow = (p) => p.stock > 0 && p.stock <= p.reorder
  const expiringSoon = (p) => daysLeft(p) <= 60
  const describe = (p) => [p.generic && p.generic !== p.name ? p.generic : '', p.strength !== '-' ? p.strength : '', p.form].filter(Boolean).join(', ')
  const matches = (p, q) => [p.name, p.generic, p.category, p.type].some((v) => v && v.toLowerCase().includes(q))

  // ---- Point of sale -----------------------------------------------------
  const cart = new Map() // product id -> quantity
  let discount = 0
  let payment = 'Cash'

  function renderResults() {
    const q = $('pos-q').value.trim().toLowerCase()
    const list = $('pos-results')
    // With nothing typed, show a few everyday items so there is something to add straight away.
    const found = q ? products.filter((p) => matches(p, q)).slice(0, 8) : products.filter((p) => p.stock > 0 && !p.rx).slice(0, 5)
    $('pos-hint').textContent = !q
      ? `Type to search all ${products.length} products, or add one of these.`
      : found.length ? '' : `Nothing matches “${$('pos-q').value.trim()}”.`
    list.innerHTML = found
      .map((p) => {
        const inCart = cart.get(p.id) || 0
        const canAdd = p.stock - inCart > 0
        const stockText = p.stock <= 0 ? 'Out of stock' : `${p.stock} in stock`
        return `<li>
          <div class="r-main">
            <div class="r-name">${esc(p.name)}${p.rx ? '<span class="tag rx">Needs prescription</span>' : ''}${p.isNew ? '<span class="tag new">Added by you</span>' : ''}</div>
            <div class="r-sub">${esc(describe(p))}</div>
            <div class="r-stock">${stockText}${expiringSoon(p) ? `, expires ${longDate.format(p.expiry)}` : ''}</div>
          </div>
          <button type="button" class="btn primary" data-add="${p.id}" ${canAdd ? '' : 'disabled'}>Add ${peso.format(p.price)}</button>
        </li>`
      })
      .join('')
  }

  function totals() {
    let subtotal = 0
    for (const [id, qty] of cart) subtotal += products.find((p) => p.id === id).price * qty
    subtotal = round2(subtotal)
    const disc = round2((subtotal * discount) / 100)
    return { subtotal, disc, total: round2(subtotal - disc) }
  }

  function renderTicket() {
    const lines = $('ticket-lines')
    let count = 0
    lines.innerHTML = Array.from(cart)
      .map(([id, qty]) => {
        const p = products.find((x) => x.id === id)
        count += qty
        return `<li>
          <div class="l-top"><span>${esc(p.name)}</span><span>${peso.format(p.price * qty)}</span></div>
          <div class="l-sub">${esc(describe(p))}, ${peso.format(p.price)} each</div>
          <div class="l-controls">
            <span class="stepper">
              <button type="button" data-dec="${id}" aria-label="One less ${esc(p.name)}" ${qty <= 1 ? 'disabled' : ''}>−</button>
              <output aria-live="polite">${qty}</output>
              <button type="button" data-inc="${id}" aria-label="One more ${esc(p.name)}" ${qty >= p.stock ? 'disabled' : ''}>+</button>
            </span>
            <button type="button" class="remove" data-remove="${id}">Remove</button>
          </div>
        </li>`
      })
      .join('')
    $('ticket-empty').hidden = cart.size > 0
    $('ticket-count').textContent = plural(count, 'item')

    const rxNames = Array.from(cart.keys()).map((id) => products.find((p) => p.id === id)).filter((p) => p.rx).map((p) => esc(p.name))
    $('rx-fields').hidden = rxNames.length === 0
    $('rx-fields').innerHTML = rxNames.length ? `<strong>Check the reseta</strong> for ${rxNames.join(', ')}.` : ''
    $('cash-in').hidden = payment !== 'Cash'

    const t = totals()
    $('t-sub').textContent = peso.format(t.subtotal)
    $('t-disc-row').hidden = discount === 0
    $('t-disc').textContent = '−' + peso.format(t.disc)
    $('t-total').textContent = peso.format(t.total)

    const cash = parseFloat($('cash-received').value)
    const showChange = payment === 'Cash' && cash > 0 && cart.size > 0
    $('t-change-row').hidden = !showChange
    if (showChange) $('t-change').textContent = cash >= t.total ? peso.format(cash - t.total) : 'Not enough cash'

    $('complete').textContent = cart.size ? `Complete sale, ${payment}` : 'Complete sale'
    $('complete').disabled = cart.size === 0
  }

  function completeSale() {
    const error = $('sale-error')
    error.textContent = ''
    const t = totals()
    const cashText = $('cash-received').value
    const cash = cashText === '' ? t.total : parseFloat(cashText)
    if (payment === 'Cash' && !(cash >= t.total)) {
      error.textContent = 'Cash received is less than the total.'
      $('cash-received').focus()
      return
    }

    const items = Array.from(cart).map(([id, qty]) => {
      const p = products.find((x) => x.id === id)
      p.stock -= qty
      return { name: p.name, qty, price: p.price }
    })
    const saleNo = saved.saleNo++
    persist()
    showReceipt({ saleNo, items, ...t, payment, cash })

    cart.clear()
    discount = 0
    setPressed('discount', '0')
    $('cash-received').value = ''
    renderTicket()
    renderResults()
    renderInventory()
  }

  function showReceipt(sale) {
    const now = new Date()
    const rows = sale.items
      .map((i) => `<tr><td>${esc(i.name)}<br><span class="center">${i.qty} × ${peso.format(i.price)}</span></td><td>${peso.format(i.qty * i.price)}</td></tr>`)
      .join('')
    $('receipt-body').innerHTML = `
      <h2 id="receipt-title">GreenCross Drug Store</h2>
      <p class="center">Sale #${sale.saleNo}, ${longDate.format(now)} ${now.toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' })}</p>
      <table>
        ${rows}
        <tr class="rule"><td>Subtotal</td><td>${peso.format(sale.subtotal)}</td></tr>
        ${sale.disc ? `<tr><td>Senior / PWD 20%</td><td>−${peso.format(sale.disc)}</td></tr>` : ''}
        <tr class="big"><td>Total</td><td>${peso.format(sale.total)}</td></tr>
        <tr><td>${esc(sale.payment)}</td><td>${peso.format(sale.payment === 'Cash' ? sale.cash : sale.total)}</td></tr>
        ${sale.payment === 'Cash' ? `<tr><td>Change</td><td>${peso.format(sale.cash - sale.total)}</td></tr>` : ''}
      </table>
      <p class="center">Stock has been updated. Check the Products list below.</p>`
    const dialog = $('receipt')
    if (typeof dialog.showModal === 'function') dialog.showModal()
    else alert('Sale completed.')
  }

  function setPressed(attr, value) {
    document.querySelectorAll(`[data-${attr}]`).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset[attr] === value)))
  }

  $('pos-q').addEventListener('input', renderResults)
  $('pos-results').addEventListener('click', (e) => {
    const button = e.target.closest('[data-add]')
    if (!button) return
    const id = Number(button.dataset.add)
    cart.set(id, (cart.get(id) || 0) + 1)
    $('sale-error').textContent = ''
    renderTicket()
    renderResults()
  })
  $('ticket-lines').addEventListener('click', (e) => {
    const b = e.target.closest('button')
    if (!b) return
    const id = Number(b.dataset.inc || b.dataset.dec || b.dataset.remove)
    const p = products.find((x) => x.id === id)
    if (b.dataset.inc) cart.set(id, Math.min(p.stock, cart.get(id) + 1))
    if (b.dataset.dec) cart.set(id, Math.max(1, cart.get(id) - 1))
    if (b.dataset.remove) cart.delete(id)
    renderTicket()
    renderResults()
  })
  document.querySelectorAll('[data-discount]').forEach((b) =>
    b.addEventListener('click', () => { discount = Number(b.dataset.discount); setPressed('discount', b.dataset.discount); renderTicket() })
  )
  document.querySelectorAll('[data-pay]').forEach((b) =>
    b.addEventListener('click', () => { payment = b.dataset.pay; setPressed('pay', b.dataset.pay); renderTicket() })
  )
  $('cash-received').addEventListener('input', () => { $('sale-error').textContent = ''; renderTicket() })
  $('complete').addEventListener('click', completeSale)
  $('receipt').addEventListener('close', () => $('pos-q').focus())

  // ---- Products list -----------------------------------------------------
  function renderInventory() {
    const q = $('inv-q').value.trim().toLowerCase()
    const type = $('inv-type').value
    const attention = $('inv-attention').checked
    const rows = products
      .filter((p) => (!q || matches(p, q)) && (!type || p.type === type) && (!attention || p.stock <= 0 || isLow(p) || expiringSoon(p)))
      .sort((a, b) => a.name.localeCompare(b.name))

    $('inv-count').textContent = `Showing ${plural(rows.length, 'product')}.`
    $('inv-body').innerHTML = rows.length
      ? rows
          .map((p) => {
            const days = daysLeft(p)
            const stockTag = p.stock <= 0 ? '<span class="tag out">Out</span>' : isLow(p) ? '<span class="tag low">Low</span>' : ''
            const expiry = expiringSoon(p)
              ? `<span class="${days <= 30 ? 'bad' : 'warn'}">${longDate.format(p.expiry)}</span><div class="p-sub">${plural(days, 'day')} left</div>`
              : longDate.format(p.expiry)
            return `<tr>
              <td><div class="p-name">${esc(p.name)}${p.rx ? '<span class="tag rx">Rx</span>' : ''}${p.isNew ? '<span class="tag new">Added by you</span>' : ''}</div><div class="p-sub">${esc(describe(p))}</div></td>
              <td>${esc(p.type)}</td>
              <td>${esc(p.category)}</td>
              <td class="num">${peso.format(p.price)}</td>
              <td class="num">${p.stock}${stockTag}</td>
              <td>${expiry}</td>
            </tr>`
          })
          .join('')
      : '<tr><td colspan="6" class="p-sub">No products match these filters.</td></tr>'
  }

  $('inv-type').innerHTML += TYPES.map((t) => `<option>${esc(t)}</option>`).join('')
  $('inv-q').addEventListener('input', renderInventory)
  $('inv-type').addEventListener('change', renderInventory)
  $('inv-attention').addEventListener('change', renderInventory)

  // ---- Add product -------------------------------------------------------
  const form = $('add-form')
  const field = (name) => form.elements.namedItem(name)
  $('type-options').innerHTML = TYPES.map(
    (t, i) => `<label><input type="radio" name="type" value="${esc(t)}" ${i === 0 ? 'checked' : ''}> ${esc(t)}</label>`
  ).join('')

  function openForm(open) {
    form.hidden = !open
    $('open-add').setAttribute('aria-expanded', String(open))
    $('open-add').hidden = open
    if (open) {
      $('add-saved').textContent = ''
      $('category-list').innerHTML = Array.from(new Set(products.map((p) => p.category))).sort().map((c) => `<option value="${esc(c)}">`).join('')
      if (!field('expiry').value) field('expiry').value = new Date(today.getTime() + 365 * DAY).toISOString().slice(0, 10)
      field('name').focus()
    }
  }

  $('open-add').addEventListener('click', () => openForm(true))
  $('cancel-add').addEventListener('click', () => { form.reset(); $('add-error').textContent = ''; openForm(false); $('open-add').focus() })

  form.addEventListener('submit', (e) => {
    e.preventDefault()
    const name = field('name').value.trim()
    const price = parseFloat(field('price').value)
    const stock = parseInt(field('stock').value, 10)
    const expiry = field('expiry').value ? new Date(field('expiry').value + 'T00:00:00') : null
    const problems = []
    if (!name) problems.push('a product name')
    if (!field('strength').value.trim()) problems.push('the strength or size')
    if (!field('category').value.trim()) problems.push('a category')
    if (!(price > 0)) problems.push('a selling price above zero')
    if (!(stock >= 0)) problems.push('the quantity in stock')
    if (!expiry || isNaN(expiry)) problems.push('an expiry date')
    if (problems.length) {
      $('add-error').textContent = 'Please enter ' + problems.join(', ') + '.'
      return
    }
    if (expiry < today) {
      $('add-error').textContent = 'That expiry date has already passed.'
      return
    }

    const product = {
      id: Math.max(...products.map((p) => p.id)) + 1,
      name,
      generic: field('generic').value.trim(),
      form: field('form').value,
      strength: field('strength').value.trim(),
      category: field('category').value.trim(),
      classification: field('generic').value.trim() && field('generic').value.trim().toLowerCase() === name.toLowerCase() ? 'Generic' : 'Branded',
      type: form.querySelector('input[name="type"]:checked').value,
      cost: parseFloat(field('cost').value) || 0,
      price: round2(price),
      stock,
      expiry: expiry.toISOString(),
      rx: field('rx').checked,
      supplier: field('supplier').value.trim(),
      reorder: 10,
    }
    saved.added.push(product)
    saved.stock[product.id] = stock
    buildProducts()
    persist()

    form.reset()
    $('add-error').textContent = ''
    openForm(false)
    $('add-saved').textContent = `Added ${name}. You can now find it in Try a sale above, and in the list below.`
    $('inv-q').value = ''
    $('inv-type').value = ''
    $('inv-attention').checked = false
    renderInventory()
    renderResults()
    $('open-add').focus()
  })

  // ---- Reset -------------------------------------------------------------
  $('reset-demo').addEventListener('click', () => {
    try { localStorage.removeItem(STORE_KEY) } catch { /* ignore */ }
    saved = loadSaved()
    cart.clear()
    buildProducts()
    $('pos-q').value = ''
    $('add-saved').textContent = 'The demo has been reset to the original sample products.'
    renderResults()
    renderTicket()
    renderInventory()
  })

  buildProducts()
  renderResults()
  renderTicket()
  renderInventory()
})()
