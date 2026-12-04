// GreenCross POS demo: shared helpers, sample data, storage, routing and the
// app shell. Everything runs in the visitor's browser; nothing is sent anywhere.
;(function () {
  'use strict'

  const GC = (window.GC = { pages: {}, actions: {}, ui: {} })

  // ---- Formatting (same formats as lib/format.ts) --------------------------
  const currency = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' })
  const shortDate = new Intl.DateTimeFormat('en-PH', { year: 'numeric', month: 'short', day: 'numeric' })
  const longDate = new Intl.DateTimeFormat('en-PH', { year: 'numeric', month: 'long', day: 'numeric' })
  const dateTime = new Intl.DateTimeFormat('en-PH', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  const timeOnly = new Intl.DateTimeFormat('en-PH', { hour: '2-digit', minute: '2-digit', second: '2-digit' })

  const f = (GC.fmt = {
    money: (n) => currency.format(Number(n) || 0),
    date: (d) => (d ? shortDate.format(new Date(d)) : 'N/A'),
    longDate: (d) => longDate.format(new Date(d)),
    dateTime: (d) => dateTime.format(new Date(d)),
    time: (d) => timeOnly.format(new Date(d)),
    expiry: (d) => (new Date(d).getFullYear() >= 9999 ? 'No expiry' : shortDate.format(new Date(d))),
    plural: (n, word, many) => `${n} ${n === 1 ? word : many || word + 's'}`,
  })

  GC.esc = (value) =>
    String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
  GC.round2 = (n) => Math.round((Number(n) || 0) * 100) / 100
  GC.dayKey = (d) => {
    const x = new Date(d)
    return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
  }
  GC.startOfDay = (d = new Date()) => {
    const x = new Date(d)
    x.setHours(0, 0, 0, 0)
    return x
  }
  const DAY = (GC.DAY = 86400000)

  // ---- Roles (same order as lib/roles.ts) ----------------------------------
  const ROLE_ORDER = { Cashier: 1, Pharmacist: 2, Manager: 3, Admin: 4 }
  GC.ROLES = Object.keys(ROLE_ORDER)
  GC.roleAtLeast = (role, min) => (ROLE_ORDER[role] || 0) >= (ROLE_ORDER[min] || 0)

  // ---- Sample data -----------------------------------------------------------
  const STORE_KEY = 'greencross-pos-demo-v2'
  const SESSION_KEY = 'greencross-pos-demo-session'

  function rng(seed) {
    return () => (seed = (seed * 16807) % 2147483647) / 2147483647
  }

  function buildSampleData() {
    const rnd = rng(11)
    const pick = (a) => a[Math.floor(rnd() * a.length)]
    const now = new Date()
    const today = GC.startOfDay(now)
    const iso = (ms) => new Date(ms).toISOString()

    const users = [
      ['Ana Reyes', 'Admin', 'ana@greencross.demo'],
      ['Joy Dizon', 'Manager', 'joy@greencross.demo'],
      ['Liza Cruz', 'Pharmacist', 'liza@greencross.demo'],
      ['Mark Santos', 'Cashier', 'mark@greencross.demo'],
    ].map(([name, role, email], i) => ({ id: i + 1, name, role, email, is_active: true, locked: false, created_at: iso(today - (150 - i * 20) * DAY) }))

    const supplierNames = Array.from(new Set(globalThis.DEMO_PRODUCTS.map((p) => p.supplier)))
    const suppliers = supplierNames.map((name, i) => ({ id: i + 1, name }))
    const supplierId = (name) => (suppliers.find((s) => s.name === name) || {}).id || null

    const products = []
    const batches = []
    let batchId = 1
    for (const p of globalThis.DEMO_PRODUCTS) {
      const reseller = GC.round2(p.price * 0.92)
      const wholesaler = GC.round2(p.price * 0.85)
      products.push({
        id: p.id, name: p.name, generic_names: p.generic ? [p.generic] : [], form: p.form, strength: p.strength,
        category: p.category, classification: p.classification, type: p.type, reorder: p.reorder, rx: p.rx,
        supplier_id: supplierId(p.supplier), active: true, cost: p.cost, price: p.price, reseller, wholesaler,
      })
      // Some products have a second, later delivery, so stock is sold earliest-expiry first.
      const split = p.stock > 100 && p.id % 3 === 0
      const parts = split ? [Math.round(p.stock * 0.35), p.stock - Math.round(p.stock * 0.35)] : [p.stock]
      parts.forEach((qty, i) => {
        batches.push({
          id: batchId, product_id: p.id, batch_number: `L${2400 + batchId}`,
          expiry: iso(today.getTime() + (p.expiryDays + i * 210) * DAY), supplier_id: supplierId(p.supplier),
          cost: p.cost, price: p.price, reseller, wholesaler, received: qty + (i === 0 ? 100 : 0), remaining: qty,
          active: true, date_received: iso(today - (70 - i * 30) * DAY), notes: '',
        })
        batchId++
      })
    }

    // About six weeks of sales, busier on weekends.
    const sales = []
    let saleId = 1
    const sellers = users.filter((u) => u.role !== 'Admin')
    const sellable = products.filter((p) => !p.rx)
    for (let d = 42; d >= 0; d--) {
      const day = new Date(today.getTime() - d * DAY)
      const weekend = day.getDay() === 0 || day.getDay() === 6
      const count = d === 0 ? Math.max(3, Math.min(10, now.getHours() - 7)) : 10 + Math.floor(rnd() * 10) + (weekend ? 6 : 0)
      for (let s = 0; s < count; s++) {
        const when = new Date(day)
        when.setHours(8 + Math.floor(rnd() * 11), Math.floor(rnd() * 60), Math.floor(rnd() * 60))
        if (when > now) when.setTime(now.getTime() - (s + 1) * 9 * 60000)
        const items = []
        const lines = 1 + Math.floor(rnd() * 3)
        for (let i = 0; i < lines; i++) {
          const p = rnd() < 0.15 ? pick(products) : pick(sellable)
          if (items.some((it) => it.product_id === p.id)) continue
          const small = p.form === 'Tablet' || p.form === 'Capsule' || p.form === 'Piece'
          const qty = p.price > 50 ? 1 : 1 + Math.floor(rnd() * (small ? 12 : 2))
          items.push({ id: saleId * 10 + i, product_id: p.id, name: p.name, strength: p.strength, qty, price: p.price, original_price: p.price, discount_percent: 0, cost: p.cost, alloc: [] })
        }
        const total = GC.round2(items.reduce((t, it) => t + it.price * it.qty, 0))
        const senior = rnd() < 0.18
        const discount = senior ? GC.round2(total * 0.2) : 0
        const seller = pick(sellers)
        const voided = d > 0 && rnd() < 0.015
        sales.push({
          id: saleId++, date: when.toISOString(), items, total, discount, final: GC.round2(total - discount),
          payment: rnd() < 0.72 ? 'Cash' : 'GCash', customer: '', sold_by: seller.name, user_id: seller.id,
          status: voided ? 'VOIDED' : 'COMPLETED', void_reason: voided ? 'Wrong item rung up' : '', voided_at: voided ? when.toISOString() : null,
        })
      }
    }
    sales.sort((a, b) => new Date(a.date) - new Date(b.date))

    // Drawer closes for the past two weeks.
    const closes = []
    for (let d = 14; d >= 1; d--) {
      const key = GC.dayKey(today.getTime() - d * DAY)
      const daySales = sales.filter((s) => GC.dayKey(s.date) === key)
      const done = daySales.filter((s) => s.status === 'COMPLETED')
      const cash = GC.round2(done.filter((s) => s.payment === 'Cash').reduce((t, s) => t + s.final, 0))
      const diff = rnd() < 0.8 ? 0 : GC.round2(pick([-20, -5, 10, -1.5]))
      const closedAt = new Date(today.getTime() - d * DAY)
      closedAt.setHours(20, 5 + Math.floor(rnd() * 20))
      closes.push({
        id: closes.length + 1, date: key, closed_at: closedAt.toISOString(), cashier: pick(sellers).name,
        cash_expected: cash, cash_counted: GC.round2(cash + diff), diff, non_cash: GC.round2(done.filter((s) => s.payment !== 'Cash').reduce((t, s) => t + s.final, 0)),
        total_sales: GC.round2(done.reduce((t, s) => t + s.final, 0)), discounts: GC.round2(done.reduce((t, s) => t + s.discount, 0)),
        voided: GC.round2(daySales.filter((s) => s.status === 'VOIDED').reduce((t, s) => t + s.final, 0)),
        count: done.length, voided_count: daySales.length - done.length, notes: diff < 0 ? 'Short, recounted twice' : '',
      })
    }

    const batchOf = (name) => batches.find((b) => b.product_id === products.find((p) => p.name === name).id)
    const nearExpiry = batchOf('Mefenamic Acid')
    const promotions = [
      { id: 1, name: 'Near-expiry sale: Mefenamic Acid', type: 'percent', value: 20, start: iso(today - 5 * DAY), end: iso(today.getTime() + 30 * DAY), expiry_within: 60, targets: [nearExpiry.id] },
    ]

    const adjustments = []
    const audit = []
    const admin = users[0]
    const manager = users[1]
    const addAudit = (daysAgo, action, name, who, changes) =>
      audit.push({ id: audit.length + 1, date: iso(now - daysAgo * DAY - Math.floor(rnd() * 6) * 3600000), action, name, user: who.name, role: who.role, changes })

    const thermo = batchOf('Digital Thermometer')
    adjustments.push({ id: 1, date: iso(now - 9 * DAY), product_id: thermo.product_id, batch_id: thermo.id, type: 'remove', qty: 1, before_batch: thermo.remaining + 1, after_batch: thermo.remaining, before_stock: thermo.remaining + 1, after_stock: thermo.remaining, reason: 'Damaged', notes: 'Cracked screen', user: manager.name })
    const masks = batchOf('Face Mask 3-Ply')
    adjustments.push({ id: 2, date: iso(now - 4 * DAY), product_id: masks.product_id, batch_id: masks.id, type: 'set', qty: masks.remaining, before_batch: masks.remaining + 12, after_batch: masks.remaining, before_stock: masks.remaining + 12, after_stock: masks.remaining, reason: 'Physical count', notes: '', user: manager.name })
    addAudit(9, 'STOCK', 'Digital Thermometer', manager, [['Batch', `#${thermo.batch_number}`, ''], ['Stock', thermo.remaining + 1, thermo.remaining], ['Reason', '', 'Damaged']])
    addAudit(4, 'STOCK', 'Face Mask 3-Ply', manager, [['Batch', `#${masks.batch_number}`, ''], ['Stock', masks.remaining + 12, masks.remaining], ['Reason', '', 'Physical count']])
    addAudit(21, 'EDIT', 'Paramax', admin, [['Selling price', '4.25', '4.50']])
    addAudit(16, 'EDIT', 'Losartan', admin, [['Reorder level', '20', '10']])
    addAudit(12, 'ADD', 'Sambong Tablet', admin, [['Stock', '', '90'], ['Selling price', '', '5.50']])
    addAudit(33, 'DELETE', 'Cough Drops (old stock)', admin, [['Stock', '0', ''], ['Reason', '', 'No longer sold']])
    addAudit(28, 'EXPORT', `Monthly sales archive ${GC.dayKey(new Date(today.getFullYear(), today.getMonth() - 1, 1)).slice(0, 7)}`, admin, [['File', '', `sales-archive-${GC.dayKey(new Date(today.getFullYear(), today.getMonth() - 1, 1)).slice(0, 7)}.json.gz`]])
    for (const s of sales.filter((x) => x.status === 'VOIDED')) {
      audit.push({ id: audit.length + 1, date: s.voided_at, action: 'VOID', name: `Sale #${s.id}`, user: manager.name, role: manager.role, changes: [['Status', 'Completed', 'Voided'], ['Reason', '', s.void_reason], ['Items', s.items.map((i) => `${i.name} x${i.qty}`).join(', '), 'Stock restored']] })
    }
    audit.sort((a, b) => new Date(b.date) - new Date(a.date))

    const backups = []
    for (let d = 0; d < 6; d++) {
      const key = GC.dayKey(today - d * DAY)
      const at = new Date(today - d * DAY)
      at.setHours(d === 0 ? Math.min(now.getHours(), 8) : 21, 0)
      backups.push({ name: `dev-${key}.sqlite.gz`, date: at.toISOString(), size: `${(410 + d * 3.7).toFixed(1)} KB` })
      backups.push({ name: `sales-${key}.json.gz`, date: at.toISOString(), size: `${(6.2 - d * 0.4).toFixed(1)} KB` })
    }

    return {
      version: 2, created: now.toISOString(), users, suppliers, products, batches, sales, closes, adjustments, promotions, audit, backups,
      next: { batch: batchId, sale: saleId, product: products.length + 1, close: closes.length + 1, adjustment: 3, promotion: 2, audit: audit.length + 1, user: users.length + 1, supplier: suppliers.length + 1 },
    }
  }

  function load() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null')
      if (saved && saved.version === 2) return saved
    } catch { /* fall through to fresh data */ }
    return buildSampleData()
  }

  GC.db = load()
  GC.save = () => {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(GC.db)) } catch { /* storage full or blocked: keep in memory */ }
  }
  GC.resetDemo = () => {
    try { localStorage.removeItem(STORE_KEY) } catch { /* ignore */ }
    GC.db = buildSampleData()
    GC.save()
  }
  GC.nextId = (kind) => GC.db.next[kind]++

  // ---- Session ---------------------------------------------------------------
  function loadSession() {
    try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null') } catch { return null }
  }
  GC.session = loadSession() || { userId: null, priceMode: 'srp' }
  GC.saveSession = () => {
    try { localStorage.setItem(SESSION_KEY, JSON.stringify(GC.session)) } catch { /* ignore */ }
  }
  GC.currentUser = () => GC.db.users.find((u) => u.id === GC.session.userId && u.is_active) || null

  // ---- Stock helpers (same rules as lib/batch-stock.ts) ------------------------
  const byExpiry = (a, b) => new Date(a.expiry) - new Date(b.expiry) || a.id - b.id
  GC.productById = (id) => GC.db.products.find((p) => p.id === Number(id))
  GC.supplierName = (id) => (GC.db.suppliers.find((s) => s.id === id) || {}).name || ''
  GC.activeBatches = (productId) => GC.db.batches.filter((b) => b.product_id === productId && b.active).sort(byExpiry)
  GC.stockOf = (productId) => GC.activeBatches(productId).reduce((t, b) => t + b.remaining, 0)
  GC.nearestExpiry = (productId) => (GC.activeBatches(productId).find((b) => b.remaining > 0) || GC.activeBatches(productId)[0] || {}).expiry || null
  GC.genericText = (p) => (p.generic_names || []).join(', ')

  GC.isPromotionActive = (promo, at = new Date()) => new Date(promo.start) <= at && at <= new Date(new Date(promo.end).getTime() + DAY - 1)
  GC.activePromoBatchIds = (productId) => {
    const ids = new Set()
    for (const promo of GC.db.promotions) {
      if (!GC.isPromotionActive(promo)) continue
      for (const id of promo.targets) {
        const b = GC.db.batches.find((x) => x.id === id)
        if (b && b.product_id === productId) ids.add(id)
      }
    }
    return Array.from(ids)
  }
  GC.promotionForBatch = (batchId) => GC.db.promotions.find((p) => GC.isPromotionActive(p) && p.targets.includes(batchId)) || null
  GC.promoPrice = (promo, price) => GC.round2(Math.max(0, promo.type === 'percent' ? price * (1 - promo.value / 100) : price - promo.value))
  GC.promoLabel = (promo) => (promo.type === 'percent' ? `${promo.value}% off` : `${f.money(promo.value)} off`)

  GC.priceFor = (item, mode = GC.session.priceMode) =>
    mode === 'reseller' ? item.reseller ?? item.price : mode === 'wholesaler' ? item.wholesaler ?? item.price : item.price

  /** Takes stock oldest-expiry first; returns how much came from each batch. */
  GC.consumeFefo = (productId, qty, excluded = []) => {
    const batches = GC.activeBatches(productId).filter((b) => b.remaining > 0 && !excluded.includes(b.id))
    if (batches.reduce((t, b) => t + b.remaining, 0) < qty) return null
    const alloc = []
    let left = qty
    for (const b of batches) {
      if (left <= 0) break
      const take = Math.min(b.remaining, left)
      b.remaining -= take
      alloc.push({ batch_id: b.id, qty: take })
      left -= take
    }
    return alloc
  }

  /** Puts units back: to the recorded batches first, the rest oldest-expiry first. */
  GC.restoreStock = (item, qty) => {
    let left = qty
    const alloc = item.alloc || []
    for (let i = alloc.length - 1; i >= 0 && left > 0; i--) {
      const b = GC.db.batches.find((x) => x.id === alloc[i].batch_id)
      const give = Math.min(alloc[i].qty, left)
      if (b) { b.remaining += give; b.active = true }
      alloc[i].qty -= give
      left -= give
    }
    item.alloc = alloc.filter((a) => a.qty > 0)
    if (left > 0) {
      for (const b of GC.activeBatches(item.product_id)) {
        if (left <= 0) break
        const room = Math.max(0, b.received - b.remaining)
        const give = Math.min(room, left)
        b.remaining += give
        left -= give
      }
      if (left > 0) {
        const b = GC.activeBatches(item.product_id)[0]
        if (b) { b.remaining += left; b.received += left }
      }
    }
  }

  GC.addAudit = (action, name, changes) => {
    const user = GC.currentUser()
    GC.db.audit.unshift({ id: GC.nextId('audit'), date: new Date().toISOString(), action, name, user: user ? user.name : 'Unknown', role: user ? user.role : '', changes })
  }

  // ---- Routing ---------------------------------------------------------------
  GC.route = () => {
    const raw = (location.hash || '#/dashboard').slice(1)
    const [path, query = ''] = raw.split('?')
    return { path: path || '/dashboard', parts: path.split('/').filter(Boolean), query: new URLSearchParams(query) }
  }
  GC.go = (hash) => {
    if (location.hash === hash) GC.render()
    else location.hash = hash
  }

  // ---- Shell (mirrors app/AppShell.tsx and app/SidebarLinks.tsx) -------------
  const navGroups = [
    { label: null, items: [{ href: '/dashboard', label: 'Dashboard' }] },
    { label: 'Selling', items: [{ href: '/pos', label: 'Point of Sale' }, { href: '/sales', label: 'Sales history' }, { href: '/shift-close', label: 'Shift close', min: 'Manager' }] },
    { label: 'Stock', items: [{ href: '/inventory', label: 'Inventory' }, { href: '/medicines', label: 'Products' }, { href: '/stock-adjustments', label: 'Stock adjustment', min: 'Manager' }, { href: '/promotions', label: 'Promotions', min: 'Admin' }, { href: '/suppliers', label: 'Suppliers', min: 'Admin' }] },
    { label: 'Records', items: [{ href: '/reports', label: 'Monthly report', min: 'Manager' }, { href: '/audit', label: 'Audit log' }] },
    { label: 'Admin', items: [{ href: '/accounts', label: 'Accounts', min: 'Admin' }, { href: '/backups', label: 'Backups', min: 'Admin' }] },
  ]

  function navLinks(user, path) {
    return `<nav aria-label="Main" class="space-y-4">${navGroups
      .map((group) => {
        const items = group.items.filter((i) => !i.min || GC.roleAtLeast(user.role, i.min))
        if (!items.length) return ''
        return `<div>${group.label ? `<p class="mb-1 px-3 text-xs font-bold text-brand-200/80">${group.label}</p>` : ''}
          <ul class="space-y-px">${items
            .map((i) => {
              const active = path === i.href || path.startsWith(i.href + '/')
              return `<li><a href="#${i.href}" ${active ? 'aria-current="page"' : ''} class="block rounded-md border-l-[3px] px-3 py-1.5 text-[0.95rem] transition-colors ${
                active ? 'border-brand-300 bg-white/10 font-bold text-white' : 'border-transparent text-brand-50/85 hover:bg-white/5 hover:text-white'
              }">${i.label}</a></li>`
            })
            .join('')}</ul></div>`
      })
      .join('')}</nav>`
  }

  function sidebarBody(user, path, idSuffix) {
    const canChangePrice = GC.roleAtLeast(user.role, 'Manager')
    const mode = GC.session.priceMode
    return `<div class="flex h-full min-h-0 flex-col">
      <a href="#/dashboard" class="block shrink-0 px-5 pb-4 pt-5"><img src="img/logo.png" alt="Green Cross Drug Store, go to dashboard" width="190" height="76" class="h-auto w-[170px]"></a>
      <div class="min-h-0 flex-1 overflow-y-auto px-2 pb-4">${navLinks(user, path)}</div>
      <div class="shrink-0 space-y-3 border-t border-white/10 px-5 py-4">
        ${canChangePrice ? `<label class="block text-xs font-bold text-brand-200/80">Prices shown
          <select id="price-mode-${idSuffix}" data-change="priceMode" class="select-price-mode mt-1">
            <option value="srp" ${mode === 'srp' ? 'selected' : ''}>SRP</option>
            <option value="reseller" ${mode === 'reseller' ? 'selected' : ''}>Reseller</option>
            <option value="wholesaler" ${mode === 'wholesaler' ? 'selected' : ''}>Wholesaler</option>
          </select></label>` : ''}
        <div class="flex items-end justify-between gap-3">
          <div class="min-w-0"><p class="truncate text-sm font-bold">${GC.esc(user.name)}</p><p class="text-xs text-brand-100/70">${user.role}</p></div>
          <button type="button" data-action="logout" class="shrink-0 rounded px-2 py-1 text-sm font-bold text-brand-100 underline-offset-4 hover:bg-white/10 hover:text-white hover:underline">Log out</button>
        </div>
      </div>
    </div>`
  }

  function demoBar() {
    return `<div class="no-print mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-md border border-brand-200 bg-brand-50 px-3 py-2 text-sm text-brand-900">
      <p>Demo with sample data. What you do here stays in this browser.</p>
      <button type="button" data-action="resetDemo" class="font-bold underline underline-offset-4 hover:text-brand-700">Reset demo</button>
    </div>`
  }

  function flash() {
    const msg = GC.ui.flash
    if (!msg) return ''
    GC.ui.flash = null
    const tone = msg.tone === 'error' ? 'border-red-200 bg-red-50 text-red-800' : 'border-brand-200 bg-brand-50 text-brand-900'
    return `<div role="status" class="mb-4 rounded-md border px-4 py-3 text-sm font-bold ${tone}">${GC.esc(msg.text)}</div>`
  }
  GC.flash = (text, tone = 'success') => { GC.ui.flash = { text, tone } }

  function modal() {
    const m = GC.ui.modal
    if (!m) return ''
    return `<div class="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <button type="button" class="absolute inset-0 bg-black/40" aria-label="Close" data-action="closeModal"></button>
      <div class="relative w-full max-w-md rounded-lg bg-white p-5">
        <h2 id="modal-title" class="text-lg">${GC.esc(m.title)}</h2>
        <div class="mt-2 text-slate-700">${m.body}</div>
        ${m.error ? `<p class="mt-3 text-sm font-bold text-red-700" role="alert">${GC.esc(m.error)}</p>` : ''}
        <div class="mt-5 flex justify-end gap-2">
          <button type="button" class="btn-secondary" data-action="closeModal">${GC.esc(m.cancelLabel || 'Cancel')}</button>
          ${m.confirmLabel ? `<button type="button" class="${m.danger ? 'btn-danger-solid' : 'btn-primary'}" data-action="confirmModal">${GC.esc(m.confirmLabel)}</button>` : ''}
        </div>
      </div>
    </div>`
  }
  GC.openModal = (m) => { GC.ui.modal = m; GC.render() }
  GC.actions.closeModal = () => { GC.ui.modal = null; GC.render() }
  GC.actions.confirmModal = () => { const m = GC.ui.modal; if (m && m.onConfirm) m.onConfirm() }

  function shell(user, route, content) {
    return `<div class="min-h-screen md:flex">
      <aside class="no-print hidden w-60 shrink-0 bg-ink text-white md:sticky md:top-0 md:flex md:h-[100dvh] md:flex-col">${sidebarBody(user, route.path, 'd')}</aside>
      <div class="min-w-0 flex-1">
        <header class="no-print sticky top-0 z-30 flex h-14 items-center justify-between gap-3 bg-ink px-3 text-white md:hidden">
          <a href="#/dashboard" class="shrink-0"><img src="img/logo.png" alt="Green Cross Drug Store, go to dashboard" width="100" height="40" class="h-9 w-auto"></a>
          <button type="button" data-action="openMenu" aria-expanded="${GC.ui.menuOpen ? 'true' : 'false'}" aria-controls="mobile-menu" class="shrink-0 rounded-md border border-white/25 px-3 py-1.5 text-sm font-bold hover:bg-white/10">Menu</button>
        </header>
        ${GC.ui.menuOpen ? `<div class="no-print fixed inset-0 z-40 md:hidden" id="mobile-menu" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" class="absolute inset-0 bg-black/40" aria-label="Close menu" data-action="closeMenu"></button>
          <div class="absolute inset-y-0 right-0 flex w-[min(20rem,88vw)] flex-col bg-ink text-white">
            <div class="flex justify-end px-3 pt-3"><button type="button" data-action="closeMenu" class="rounded-md px-3 py-1.5 text-sm font-bold hover:bg-white/10">Close</button></div>
            <div class="min-h-0 flex-1">${sidebarBody(user, route.path, 'm')}</div>
          </div>
        </div>` : ''}
        <main class="mx-auto w-full max-w-7xl px-3 py-4 sm:px-5 sm:py-6">${demoBar()}${flash()}${content}</main>
      </div>
    </div>${modal()}`
  }

  GC.noAccess = (min) => `<div class="card p-8 text-center"><h1>Not available</h1><p class="mt-2 text-slate-600">This page is for ${min === 'Admin' ? 'Admins' : 'Managers and Admins'}. Log out and use the ${min === 'Admin' ? 'Ana Reyes (Admin)' : 'Joy Dizon (Manager)'} demo account to see it.</p></div>`

  // ---- Rendering --------------------------------------------------------------
  const app = () => document.getElementById('app')

  GC.render = () => {
    const route = GC.route()
    const user = GC.currentUser()
    // Keep the cursor where it was when a page re-renders while typing.
    const active = document.activeElement
    const focusId = active && active.id
    const sel = focusId && typeof active.selectionStart === 'number' ? [active.selectionStart, active.selectionEnd] : null

    if (!user && route.path !== '/login') return GC.go('#/login')
    if (user && route.path === '/login') return GC.go('#/dashboard')

    if (route.path === '/login') {
      app().innerHTML = GC.pages.login(route)
    } else {
      const page = GC.matchPage(route)
      let content
      if (!page) content = `<div class="card p-8 text-center"><h1>Page not found</h1><p class="mt-2"><a class="font-bold text-brand-700 underline" href="#/dashboard">Go to the dashboard</a></p></div>`
      else if (page.min && !GC.roleAtLeast(user.role, page.min)) content = GC.noAccess(page.min)
      else content = page.render(route, user)
      app().innerHTML = shell(user, route, content)
      document.title = `${page && page.title ? page.title + ' | ' : ''}GreenCross POS demo`
    }

    if (focusId) {
      const el = document.getElementById(focusId)
      if (el && el !== document.activeElement) {
        el.focus({ preventScroll: true })
        if (sel && typeof el.setSelectionRange === 'function') { try { el.setSelectionRange(sel[0], sel[1]) } catch { /* not a text field */ } }
      }
    }
    if (GC.ui.focusAfterRender) {
      const el = document.getElementById(GC.ui.focusAfterRender)
      GC.ui.focusAfterRender = null
      if (el) el.focus()
    }
    document.body.style.overflow = GC.ui.menuOpen || GC.ui.modal ? 'hidden' : ''
  }

  // Route table entries: { match: (route) => bool, render, title, min }
  GC.routes = []
  GC.matchPage = (route) => GC.routes.find((r) => r.match(route)) || null

  // ---- Events: elements name their handler with data-action / data-input / data-change / data-submit
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]')
    if (!el) return
    const fn = GC.actions[el.dataset.action]
    if (fn) { e.preventDefault(); fn(el, e) }
  })
  document.addEventListener('input', (e) => {
    const el = e.target.closest('[data-input]')
    if (el && GC.actions[el.dataset.input]) GC.actions[el.dataset.input](el, e)
  })
  document.addEventListener('change', (e) => {
    const el = e.target.closest('[data-change]')
    if (el && GC.actions[el.dataset.change]) GC.actions[el.dataset.change](el, e)
  })
  document.addEventListener('submit', (e) => {
    const form = e.target.closest('[data-submit]')
    if (form && GC.actions[form.dataset.submit]) { e.preventDefault(); GC.actions[form.dataset.submit](form, e) }
  })
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return
    if (GC.ui.modal) GC.actions.closeModal()
    else if (GC.ui.menuOpen) GC.actions.closeMenu()
  })

  GC.actions.openMenu = () => { GC.ui.menuOpen = true; GC.render() }
  GC.actions.closeMenu = () => { GC.ui.menuOpen = false; GC.render() }
  GC.actions.priceMode = (el) => { GC.session.priceMode = el.value; GC.saveSession(); GC.render() }
  GC.actions.logout = () => { GC.session.userId = null; GC.saveSession(); GC.ui = {}; GC.go('#/login') }
  GC.actions.resetDemo = () =>
    GC.openModal({
      title: 'Reset the demo?',
      body: '<p>This puts back the original sample products, sales and accounts. Anything you added or sold here is removed.</p>',
      confirmLabel: 'Reset demo',
      danger: true,
      onConfirm: () => {
        GC.resetDemo()
        GC.ui = { flash: { text: 'The demo is back to its original sample data.', tone: 'success' } }
        GC.go('#/dashboard')
      },
    })
  GC.actions.print = () => window.print()

  window.addEventListener('hashchange', () => {
    const keep = { cart: GC.ui.cart, pos: GC.ui.pos, flash: GC.ui.flash }
    GC.ui = keep
    GC.render()
    window.scrollTo(0, 0)
  })
})()
