// Login, Dashboard, Point of Sale, receipt, Sales history and Shift close.
;(function () {
  'use strict'
  const { fmt, esc, round2, actions, pages } = GC
  const DAY = GC.DAY

  // ---- Login (app/login/page.tsx) -------------------------------------------
  pages.login = () => {
    const ui = GC.ui.login || (GC.ui.login = { email: '', error: '' })
    return `<div class="min-h-screen md:grid md:grid-cols-[minmax(0,0.8fr)_minmax(0,1fr)]">
      <div class="flex items-center justify-center bg-ink px-6 py-10 md:min-h-screen">
        <img src="img/logo.png" alt="Green Cross Drug Store" width="480" height="192" class="h-auto w-[200px] md:w-[340px]">
      </div>
      <div class="flex items-center justify-center px-5 py-10">
        <div class="w-full max-w-sm">
          <h1>Log in</h1>
          <p class="mt-1 text-slate-600">Use the email and password your administrator gave you.</p>
          ${ui.error ? `<p role="alert" class="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm font-bold text-red-800">${esc(ui.error)}</p>` : ''}
          <form class="mt-5 space-y-4" data-submit="login" novalidate>
            <label class="block text-sm font-bold text-slate-700">Email
              <input id="login-email" name="email" type="email" autocomplete="username" value="${esc(ui.email)}" class="input-field mt-1 font-normal">
            </label>
            <label class="block text-sm font-bold text-slate-700">Password
              <input id="login-password" name="password" type="password" autocomplete="current-password" value="${ui.email ? 'demo1234' : ''}" class="input-field mt-1 font-normal">
            </label>
            <button type="submit" class="btn-primary w-full py-3 text-base">Log in</button>
          </form>
          <p class="mt-4 text-sm text-slate-500">Forgot your password? Ask an Admin to reset it from the Accounts page.</p>

          <section class="mt-8 rounded-lg border border-brand-200 bg-brand-50 p-4" aria-labelledby="demo-accounts">
            <h2 id="demo-accounts" class="text-base">Demo accounts</h2>
            <p class="mt-1 text-sm text-brand-900">Each role sees different pages. Pick one to log in; any password works.</p>
            <div class="mt-3 grid gap-2">
              ${GC.db.users
                .filter((u) => u.is_active)
                .map((u) => `<button type="button" data-action="demoLogin" data-id="${u.id}" class="flex items-center justify-between rounded-md border border-brand-200 bg-white px-3 py-2 text-left text-sm hover:border-brand-400">
                  <span class="font-bold text-slate-900">${esc(u.name)}</span><span class="text-slate-600">${u.role}</span></button>`)
                .join('')}
            </div>
          </section>
        </div>
      </div>
    </div>`
  }

  function logIn(user) {
    GC.session.userId = user.id
    if (!GC.roleAtLeast(user.role, 'Manager')) GC.session.priceMode = 'srp'
    GC.saveSession()
    GC.ui = {}
    GC.go('#/dashboard')
  }
  actions.demoLogin = (el) => logIn(GC.db.users.find((u) => u.id === Number(el.dataset.id)))
  actions.login = (form) => {
    const email = form.email.value.trim().toLowerCase()
    const user = GC.db.users.find((u) => u.email.toLowerCase() === email)
    GC.ui.login = { email: form.email.value, error: '' }
    if (!email || !form.password.value) GC.ui.login.error = 'Enter your email and password.'
    else if (!user) GC.ui.login.error = 'That email is not in this demo. Use one of the demo accounts below.'
    else if (!user.is_active) GC.ui.login.error = 'This account has been deactivated. Ask an Admin to reactivate it.'
    if (GC.ui.login.error) return GC.render()
    logIn(user)
  }

  // ---- Shared sale numbers ------------------------------------------------------
  const completed = () => GC.db.sales.filter((s) => s.status === 'COMPLETED')
  const sum = (list, key) => round2(list.reduce((t, s) => t + s[key], 0))
  GC.salesBetween = (start, end) => GC.db.sales.filter((s) => { const d = new Date(s.date); return d >= start && (!end || d < end) })

  // ---- Dashboard (app/dashboard/page.tsx) --------------------------------------------
  const verses = [
    { ref: 'Psalm 23:1', text: 'The Lord is my shepherd; I shall not want.' },
    { ref: 'Philippians 4:13', text: 'I can do all things through Christ who strengthens me.' },
    { ref: 'Jeremiah 29:11', text: 'For I know the plans I have for you, declares the Lord.' },
    { ref: 'Proverbs 3:5-6', text: 'Trust in the Lord with all your heart and lean not on your own understanding.' },
    { ref: 'Matthew 11:28', text: 'Come to me, all who labor and are heavy laden, and I will give you rest.' },
  ]

  GC.routes.push({
    title: 'Dashboard',
    match: (r) => r.path === '/dashboard' || r.path === '/',
    render: () => {
      const now = new Date()
      const today = GC.startOfDay(now)
      const week = new Date(today.getTime() - today.getDay() * DAY)
      const month = new Date(today.getFullYear(), today.getMonth(), 1)
      const done = (start) => GC.salesBetween(start).filter((s) => s.status === 'COMPLETED')
      const todays = done(today)
      const salesToday = sum(todays, 'final')
      const verse = verses[now.getDate() % verses.length]
      const limit = new Date(today.getTime() + 60 * DAY)
      const expiring = GC.db.batches
        .filter((b) => b.active && b.remaining > 0 && new Date(b.expiry) <= limit && GC.productById(b.product_id)?.active)
        .sort((a, b) => new Date(a.expiry) - new Date(b.expiry))
      const low = GC.db.products
        .filter((p) => p.active && GC.stockOf(p.id) <= p.reorder)
        .sort((a, b) => GC.stockOf(a.id) - GC.stockOf(b.id) || a.name.localeCompare(b.name))
      const daysLeft = (d) => Math.max(0, Math.ceil((new Date(d) - now) / DAY))

      return `<div class="space-y-5">
        <div class="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div><h1>Dashboard</h1><p class="mt-1 text-slate-600">${fmt.longDate(now)}</p></div>
          <div class="flex flex-wrap gap-2">
            <a href="#/pos" class="btn-primary no-print">New sale</a>
            <button type="button" data-action="print" class="btn-secondary no-print">Print stock alerts</button>
            <button type="button" data-action="print" class="btn-secondary no-print">Print</button>
          </div>
        </div>

        <section aria-label="Sales" class="card grid grid-cols-2 divide-slate-200 sm:grid-cols-[1.4fr_1fr_1fr] sm:divide-x">
          <div class="col-span-2 border-b border-slate-200 p-5 sm:col-span-1 sm:border-b-0">
            <p class="font-bold text-slate-600">Sales today</p>
            <p class="mt-1 text-[2.6rem] font-bold leading-none text-brand-800">${fmt.money(salesToday)}</p>
            <p class="mt-3 text-sm text-slate-600">${fmt.plural(todays.length, 'sale')}, average ${fmt.money(todays.length ? salesToday / todays.length : 0)}</p>
          </div>
          <div class="p-5"><p class="font-bold text-slate-600">This week</p><p class="mt-1 text-2xl font-bold text-slate-900">${fmt.money(sum(done(week), 'final'))}</p></div>
          <div class="border-l border-slate-200 p-5 sm:border-l-0"><p class="font-bold text-slate-600">This month</p><p class="mt-1 text-2xl font-bold text-slate-900">${fmt.money(sum(done(month), 'final'))}</p></div>
        </section>

        <figure class="border-l-[3px] border-brand-300 pl-4">
          <blockquote class="text-slate-800">${verse.text}</blockquote>
          <figcaption class="mt-1 text-sm text-slate-500">${verse.ref}</figcaption>
        </figure>

        <div class="grid items-start gap-5 xl:grid-cols-2">
          <section class="card overflow-hidden">
            <div class="flex items-baseline justify-between gap-3 border-b border-slate-200 px-4 py-3"><h2>Expiring within 2 months</h2><span class="text-sm text-slate-500">Soonest first</span></div>
            <div class="overflow-x-auto"><table class="w-full text-left text-sm">
              <thead class="table-head"><tr><th class="px-4 py-2">Product</th><th class="px-4 py-2">Batch</th><th class="px-4 py-2 text-right">Qty</th><th class="px-4 py-2">Expires</th><th class="px-4 py-2 text-right">Days left</th></tr></thead>
              <tbody class="divide-y divide-slate-200">${
                expiring.length === 0
                  ? '<tr><td colspan="5" class="px-4 py-6 text-center text-slate-500">Nothing expires in the next 2 months.</td></tr>'
                  : expiring.map((b) => {
                      const left = daysLeft(b.expiry)
                      return `<tr><td class="px-4 py-2 font-bold text-slate-900">${esc(GC.productById(b.product_id).name)}</td><td class="px-4 py-2 text-slate-600">#${esc(b.batch_number)}</td><td class="px-4 py-2 text-right">${b.remaining}</td><td class="whitespace-nowrap px-4 py-2">${fmt.date(b.expiry)}</td><td class="px-4 py-2 text-right font-bold ${left <= 30 ? 'text-red-700' : 'text-amber-700'}">${left}</td></tr>`
                    }).join('')
              }</tbody></table></div>
          </section>

          <section class="card overflow-hidden">
            <div class="flex items-baseline justify-between gap-3 border-b border-slate-200 px-4 py-3"><h2>Low on stock</h2>
              <button type="button" data-action="print" class="no-print text-sm font-bold text-brand-700 hover:underline">${fmt.plural(low.length, 'product')}, print reorder list</button></div>
            <div class="overflow-x-auto"><table class="w-full text-left text-sm">
              <thead class="table-head"><tr><th class="px-4 py-2">Product</th><th class="px-4 py-2">Supplier</th><th class="px-4 py-2 text-right">In stock</th><th class="px-4 py-2 text-right">Reorder at</th></tr></thead>
              <tbody class="divide-y divide-slate-200">${
                low.length === 0
                  ? '<tr><td colspan="4" class="px-4 py-6 text-center text-slate-500">Every product is above its reorder level.</td></tr>'
                  : low.map((p) => {
                      const stock = GC.stockOf(p.id)
                      return `<tr><td class="px-4 py-2 font-bold text-slate-900">${esc(p.name)}</td><td class="px-4 py-2 text-slate-600">${esc(GC.supplierName(p.supplier_id) || 'None')}</td><td class="px-4 py-2 text-right font-bold ${stock === 0 ? 'text-red-700' : 'text-amber-700'}">${stock}</td><td class="px-4 py-2 text-right text-slate-600">${p.reorder}</td></tr>`
                    }).join('')
              }</tbody></table></div>
          </section>
        </div>
        <p class="no-print text-sm text-slate-500">Updates every 15 seconds, last at ${fmt.time(now)}</p>
      </div>`
    },
  })

  // ---- Point of Sale (app/pos/page.tsx) -------------------------------------------
  const posUi = () => GC.ui.pos || (GC.ui.pos = { q: '', discount: 'none', custom: 0, payment: 'Cash', customer: '', batchSel: {} })
  const cart = () => GC.ui.cart || (GC.ui.cart = [])

  function stockBreakdown(p) {
    const promoIds = GC.activePromoBatchIds(p.id)
    const batches = GC.activeBatches(p.id).filter((b) => b.remaining > 0)
    const regular = batches.filter((b) => !promoIds.includes(b.id))
    const promoBatch = batches.find((b) => promoIds.includes(b.id)) || null
    return { regular, regularStock: regular.reduce((t, b) => t + b.remaining, 0), promoBatch }
  }

  function cartTotals() {
    const ui = posUi()
    const subtotal = round2(cart().reduce((t, i) => t + i.unit_price * i.qty, 0))
    const pct = ui.discount === 'senior' ? 20 : ui.discount === 'custom' ? Math.min(100, Math.max(0, Number(ui.custom) || 0)) : 0
    const discount = round2((subtotal * pct) / 100)
    return { subtotal, discount, total: round2(subtotal - discount), count: cart().reduce((t, i) => t + i.qty, 0) }
  }

  GC.routes.push({
    title: 'Point of Sale',
    match: (r) => r.path === '/pos',
    render: (route, user) => {
      const ui = posUi()
      const mode = GC.session.priceMode
      const canSelectBatch = GC.roleAtLeast(user.role, 'Manager')
      const q = ui.q.trim().toLowerCase()
      const products = GC.db.products.filter((p) => p.active)
      const results = q
        ? products.filter((p) => [p.name, GC.genericText(p), p.category].some((v) => v && v.toLowerCase().includes(q))).slice(0, 30)
        : []
      const t = cartTotals()
      const rxNames = Array.from(new Set(cart().filter((i) => i.rx).map((i) => i.name)))
      const segBtn = (active) => `rounded-md px-3 py-2 text-sm font-bold transition-colors ${active ? 'bg-brand-700 text-white' : 'bg-white text-slate-700 ring-1 ring-inset ring-slate-300 hover:bg-slate-50'}`

      const resultRow = (p) => {
        const sb = stockBreakdown(p)
        const selId = Number(ui.batchSel[p.id] || 0)
        const selBatch = sb.regular.find((b) => b.id === selId) || null
        const batch = selBatch || sb.regular[0] || null
        const price = batch ? GC.priceFor(batch, mode) : GC.priceFor(p, mode)
        const out = !batch || sb.regularStock <= 0
        const details = [GC.genericText(p), p.strength !== 'N/A' && p.strength !== '-' ? p.strength : null].filter(Boolean).join(', ')
        const promo = sb.promoBatch ? GC.promotionForBatch(sb.promoBatch.id) : null
        return `<li class="px-4 py-3">
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <p class="font-bold text-slate-900">${esc(p.name)}${p.rx ? ' <span class="badge-status ml-1 bg-amber-100 text-amber-900">Rx</span>' : ''}</p>
              ${details ? `<p class="text-sm text-slate-600">${esc(details)}</p>` : ''}
              <p class="mt-0.5 text-sm ${out ? 'font-bold text-red-700' : 'text-slate-500'}">${out ? 'Out of stock' : `${sb.regularStock} in stock`}</p>
            </div>
            <button type="button" data-action="posAdd" data-id="${p.id}" ${out ? 'disabled' : ''} class="btn-secondary shrink-0 border-brand-600 px-3 text-brand-800 hover:bg-brand-50" aria-label="Add ${esc(p.name)} at ${fmt.money(price)}">Add ${fmt.money(price)}</button>
          </div>
          ${canSelectBatch && sb.regular.length > 1 ? `<label class="mt-2 flex items-center gap-2 text-sm text-slate-600">Batch
            <select id="batch-${p.id}" data-change="posBatch" data-id="${p.id}" class="input-field py-1 text-sm">
              <option value="">Earliest expiry first (automatic)</option>
              ${sb.regular.map((b) => `<option value="${b.id}" ${selId === b.id ? 'selected' : ''}>#${esc(b.batch_number)}, expires ${fmt.date(b.expiry)}, ${b.remaining} left, ${fmt.money(GC.priceFor(b, mode))}</option>`).join('')}
            </select></label>` : ''}
          ${promo ? `<div class="mt-2 flex items-center justify-between gap-3 rounded-md bg-brand-50 px-3 py-2">
            <p class="min-w-0 text-sm text-brand-900"><span class="font-bold">${GC.promoLabel(promo)}</span> on batch #${esc(sb.promoBatch.batch_number)}, ${sb.promoBatch.remaining} left</p>
            <button type="button" data-action="posAddPromo" data-id="${p.id}" class="btn-primary shrink-0 px-3">Add promo ${fmt.money(GC.promoPrice(promo, GC.priceFor(sb.promoBatch, mode)))}</button>
          </div>` : ''}
        </li>`
      }

      const cartRow = (i) => `<li class="px-4 py-3">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0"><p class="font-bold text-slate-900">${esc(i.name)}</p><p class="text-sm text-slate-500">${esc([i.strength !== 'N/A' && i.strength !== '-' ? i.strength : null, i.sale_label].filter(Boolean).join(', '))}</p></div>
          <p class="shrink-0 font-bold">${fmt.money(i.unit_price * i.qty)}</p>
        </div>
        ${i.promo_label ? `<p class="mt-1 text-sm text-brand-800">${esc(i.promo_label)}</p>` : ''}
        ${i.discount_percent > 0 ? `<p class="mt-1 text-sm text-brand-800">${i.discount_percent}% off ${fmt.money(i.original_price)}</p>` : ''}
        <div class="mt-2 flex items-center justify-between gap-2">
          <div class="flex items-center">
            <button type="button" data-action="posQty" data-key="${i.key}" data-delta="-1" ${i.qty <= 1 ? 'disabled' : ''} class="h-9 w-9 rounded-l-md border border-slate-300 text-lg font-bold hover:bg-slate-50 disabled:opacity-40" aria-label="One less ${esc(i.name)}">−</button>
            <input id="qty-${i.key}" type="number" inputmode="numeric" value="${i.qty}" min="1" max="${i.available}" data-change="posSetQty" data-key="${i.key}" class="h-9 w-14 border-y border-slate-300 text-center font-bold [appearance:textfield] focus:outline-none focus:ring-2 focus:ring-brand-600/30 [&::-webkit-inner-spin-button]:appearance-none" aria-label="Quantity of ${esc(i.name)}">
            <button type="button" data-action="posQty" data-key="${i.key}" data-delta="1" ${i.qty >= i.available ? 'disabled' : ''} class="h-9 w-9 rounded-r-md border border-slate-300 text-lg font-bold hover:bg-slate-50 disabled:opacity-40" aria-label="One more ${esc(i.name)}">+</button>
            <span class="ml-2 text-sm text-slate-500">× ${fmt.money(i.unit_price)}</span>
          </div>
          <div class="flex gap-1">
            ${i.promo_id ? '' : `<button type="button" data-action="posLineDiscount" data-key="${i.key}" class="rounded px-2 py-1 text-sm font-bold text-brand-800 hover:bg-brand-50">${i.discount_percent > 0 ? 'Undo 20%' : '20% off'}</button>`}
            <button type="button" data-action="posRemove" data-key="${i.key}" class="rounded px-2 py-1 text-sm font-bold text-red-700 hover:bg-red-50">Remove</button>
          </div>
        </div>
      </li>`

      return `<div class="pb-24 lg:pb-0">
        <div class="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h1>Point of Sale</h1>
          ${mode !== 'srp' ? `<p class="rounded bg-amber-100 px-2 py-1 text-sm font-bold text-amber-900">Selling at ${mode === 'reseller' ? 'reseller' : 'wholesaler'} prices</p>` : ''}
        </div>
        <div class="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
          <section aria-label="Find products" class="space-y-3">
            <label class="block"><span class="sr-only">Search products</span>
              <input id="pos-search" type="search" value="${esc(ui.q)}" data-input="posSearch" placeholder="Search by brand or generic name" class="input-field py-3 text-lg" autocomplete="off" enterkeyhint="search"></label>
            ${!q ? `<p class="text-sm text-slate-500">Type to search ${products.length} products. Try “para”, “amox” or “mask”.</p>` : ''}
            ${q && results.length === 0 ? `<p class="text-sm text-slate-600">No product matches "${esc(ui.q.trim())}".</p>` : ''}
            ${results.length ? `<ul class="card divide-y divide-slate-200 lg:max-h-[62vh] lg:overflow-y-auto">${results.map(resultRow).join('')}</ul>` : ''}
          </section>

          <section id="ticket" aria-label="Current sale" class="card lg:sticky lg:top-6">
            <div class="flex items-baseline justify-between border-b border-slate-200 px-4 py-3"><h2>Current sale</h2><span class="text-sm text-slate-500">${fmt.plural(t.count, 'item')}</span></div>
            ${cart().length === 0
              ? '<p class="px-4 py-8 text-center text-slate-500">Search for a product and add it here.</p>'
              : `<ul class="divide-y divide-slate-200 lg:max-h-[40vh] lg:overflow-y-auto">${cart().map(cartRow).join('')}</ul>`}
            <div class="space-y-4 border-t border-slate-200 px-4 py-4">
              <fieldset><legend class="mb-1.5 text-sm font-bold text-slate-700">Discount on whole sale</legend>
                <div class="grid grid-cols-3 gap-1.5">
                  ${[['none', 'None'], ['senior', 'Senior / PWD 20%'], ['custom', 'Other %']].map(([v, l]) => `<button type="button" data-action="posDiscount" data-value="${v}" aria-pressed="${ui.discount === v}" class="${segBtn(ui.discount === v)}">${l}</button>`).join('')}
                </div>
                ${ui.discount === 'custom' ? `<label class="mt-2 flex items-center gap-2 text-sm">Percent off <input id="pos-custom" type="number" inputmode="decimal" min="0" max="100" value="${esc(ui.custom)}" data-input="posCustom" class="input-field w-24"></label>` : ''}
              </fieldset>
              <fieldset><legend class="mb-1.5 text-sm font-bold text-slate-700">Payment</legend>
                <div class="grid grid-cols-2 gap-1.5">${['Cash', 'GCash'].map((m) => `<button type="button" data-action="posPayment" data-value="${m}" aria-pressed="${ui.payment === m}" class="${segBtn(ui.payment === m)}">${m}</button>`).join('')}</div>
              </fieldset>
              ${mode !== 'srp' ? `<label class="block text-sm font-bold text-slate-700">Customer or pharmacy name (required)<input id="pos-customer" type="text" value="${esc(ui.customer)}" data-input="posCustomer" class="input-field mt-1 font-normal"></label>` : ''}
              ${rxNames.length ? `<p role="note" class="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900"><span class="font-bold">Check the reseta</span> for ${esc(rxNames.join(', '))}.</p>` : ''}
            </div>
            <div class="border-t border-slate-200 px-4 py-4">
              <dl class="space-y-1 text-sm">
                <div class="flex justify-between text-slate-600"><dt>Subtotal</dt><dd>${fmt.money(t.subtotal)}</dd></div>
                ${t.discount > 0 ? `<div class="flex justify-between text-brand-800"><dt>Discount</dt><dd>−${fmt.money(t.discount)}</dd></div>` : ''}
              </dl>
              <div class="mt-2 flex items-end justify-between gap-3"><span class="font-bold text-slate-700">Total</span><span class="text-[2.75rem] font-bold leading-none text-ink">${fmt.money(t.total)}</span></div>
              <button type="button" data-action="posComplete" ${cart().length === 0 ? 'disabled' : ''} class="btn-primary mt-4 hidden w-full py-3 text-base lg:flex">Complete sale, ${ui.payment}</button>
            </div>
          </section>
        </div>
        <div class="no-print fixed inset-x-0 bottom-0 z-20 flex items-center justify-between gap-3 border-t border-slate-200 bg-white px-4 py-3 lg:hidden">
          <a href="#ticket" data-action="scrollTicket" class="min-w-0"><span class="block text-sm text-slate-600">${fmt.plural(t.count, 'item')}, ${ui.payment}</span><span class="block text-2xl font-bold leading-tight text-ink">${fmt.money(t.total)}</span></a>
          <button type="button" data-action="posComplete" ${cart().length === 0 ? 'disabled' : ''} class="btn-primary px-5 py-3 text-base">Complete sale</button>
        </div>
      </div>`
    },
  })

  actions.scrollTicket = () => document.getElementById('ticket')?.scrollIntoView({ behavior: 'smooth' })
  actions.posSearch = (el) => { posUi().q = el.value; GC.render() }
  actions.posBatch = (el) => { posUi().batchSel[el.dataset.id] = el.value; GC.render() }
  actions.posDiscount = (el) => { posUi().discount = el.dataset.value; GC.render() }
  actions.posCustom = (el) => { posUi().custom = el.value; GC.render() }
  actions.posPayment = (el) => { posUi().payment = el.dataset.value; GC.render() }
  actions.posCustomer = (el) => { posUi().customer = el.value }

  function addToCart(entry) {
    const existing = cart().find((i) => i.key === entry.key)
    if (existing) existing.qty = Math.min(existing.available, existing.qty + 1)
    else cart().push({ ...entry, qty: 1, discount_percent: 0 })
    GC.render()
  }
  actions.posAdd = (el) => {
    const p = GC.productById(el.dataset.id)
    const sb = stockBreakdown(p)
    const selId = Number(posUi().batchSel[p.id] || 0)
    const sel = sb.regular.find((b) => b.id === selId) || null
    const batch = sel || sb.regular[0]
    if (!batch) return
    const price = GC.priceFor(batch, GC.session.priceMode)
    addToCart({
      key: sel ? `m${p.id}-b${sel.id}` : `m${p.id}-regular`, product_id: p.id, name: p.name, strength: p.strength, rx: p.rx,
      unit_price: price, original_price: price, batch_id: sel ? sel.id : null, promo_id: null,
      available: sel ? sel.remaining : sb.regularStock, sale_label: sel ? `Batch #${sel.batch_number}` : `Batch #${batch.batch_number}, expires first`,
    })
  }
  actions.posAddPromo = (el) => {
    const p = GC.productById(el.dataset.id)
    const sb = stockBreakdown(p)
    const promo = GC.promotionForBatch(sb.promoBatch.id)
    const price = GC.promoPrice(promo, GC.priceFor(sb.promoBatch, GC.session.priceMode))
    addToCart({
      key: `m${p.id}-promo${sb.promoBatch.id}`, product_id: p.id, name: p.name, strength: p.strength, rx: p.rx,
      unit_price: price, original_price: GC.priceFor(sb.promoBatch, GC.session.priceMode), batch_id: sb.promoBatch.id, promo_id: promo.id,
      promo_label: `${GC.promoLabel(promo)}, ${promo.name}`, available: sb.promoBatch.remaining, sale_label: 'Promo',
    })
  }
  const findLine = (key) => cart().find((i) => i.key === key)
  actions.posQty = (el) => { const i = findLine(el.dataset.key); i.qty = Math.min(i.available, Math.max(1, i.qty + Number(el.dataset.delta))); GC.render() }
  actions.posSetQty = (el) => { const i = findLine(el.dataset.key); const n = parseInt(el.value, 10); if (n >= 1) i.qty = Math.min(i.available, n); GC.render() }
  actions.posRemove = (el) => { GC.ui.cart = cart().filter((i) => i.key !== el.dataset.key); GC.render() }
  actions.posLineDiscount = (el) => {
    const i = findLine(el.dataset.key)
    if (i.discount_percent > 0) { i.discount_percent = 0; i.unit_price = i.original_price }
    else { i.discount_percent = 20; i.unit_price = round2(i.original_price * 0.8) }
    GC.render()
  }

  actions.posComplete = () => {
    const ui = posUi()
    const user = GC.currentUser()
    if (!cart().length) return
    if (GC.session.priceMode !== 'srp' && !ui.customer.trim()) {
      return GC.openModal({ title: 'Customer name required', body: '<p>Please enter the reseller or wholesaler customer name before completing this sale.</p>', cancelLabel: 'OK' })
    }
    // Check every line first so a failed line leaves stock untouched.
    const snapshot = JSON.stringify(GC.db.batches)
    const items = []
    for (const line of cart()) {
      let alloc
      if (line.batch_id) {
        const b = GC.db.batches.find((x) => x.id === line.batch_id)
        if (!b || !b.active || b.remaining < line.qty) alloc = null
        else { b.remaining -= line.qty; alloc = [{ batch_id: b.id, qty: line.qty }] }
      } else {
        alloc = GC.consumeFefo(line.product_id, line.qty, GC.activePromoBatchIds(line.product_id))
      }
      if (!alloc) {
        GC.db.batches = JSON.parse(snapshot)
        return GC.openModal({ title: 'Sale error', body: `<p>Not enough stock for ${esc(line.name)}.</p>`, cancelLabel: 'OK' })
      }
      const firstBatch = GC.db.batches.find((x) => x.id === alloc[0].batch_id)
      items.push({ id: GC.db.next.sale * 10 + items.length, product_id: line.product_id, name: line.name, strength: line.strength, qty: line.qty, price: line.unit_price, original_price: line.original_price, discount_percent: line.discount_percent, promo: line.promo_label || '', cost: firstBatch ? firstBatch.cost : 0, alloc })
    }
    const t = cartTotals()
    const sale = {
      id: GC.nextId('sale'), date: new Date().toISOString(), items, total: t.subtotal, discount: t.discount, final: t.total,
      payment: ui.payment, customer: GC.session.priceMode !== 'srp' ? ui.customer.trim() : '', sold_by: user.name, user_id: user.id,
      status: 'COMPLETED', void_reason: '', voided_at: null,
    }
    GC.db.sales.push(sale)
    GC.save()
    GC.ui.cart = []
    GC.ui.pos = null
    GC.go(`#/receipt/${sale.id}`)
  }

  // ---- Receipt (app/receipt/[id]/page.tsx) ---------------------------------------------
  const SIZES = { mini: '58mm', small: '80mm', large: 'A4' }
  GC.routes.push({
    title: 'Receipt',
    match: (r) => r.parts[0] === 'receipt' && r.parts[1],
    render: (route) => {
      const sale = GC.db.sales.find((s) => s.id === Number(route.parts[1]))
      if (!sale) return '<div class="card p-8 text-center text-slate-500">Sale not found.</div>'
      const size = SIZES[route.query.get('size')] ? route.query.get('size') : 'small'
      const large = size === 'large'
      const voided = sale.status === 'VOIDED'
      const d = new Date(sale.date)
      return `<div class="mx-auto p-4 print:p-0 ${large ? 'max-w-3xl' : size === 'mini' ? 'max-w-[240px]' : 'max-w-xs'}">
        <div class="no-print mb-3 space-y-2">
          <div class="flex flex-wrap gap-2">
            <button type="button" data-action="print" class="btn-primary">Print ${SIZES[size]}</button>
            <a href="#/pos" class="btn-secondary">New sale</a>
            <a href="#/sales" class="btn-secondary">Sales history</a>
          </div>
          <div class="flex items-center gap-1 text-xs text-slate-600"><span class="mr-1 font-semibold">Paper:</span>
            ${Object.keys(SIZES).map((k) => `<a href="#/receipt/${sale.id}?size=${k}" class="rounded-md px-2.5 py-1 font-semibold ${k === size ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}">${SIZES[k]}</a>`).join('')}
          </div>
        </div>
        <div id="printable-receipt" class="rounded-lg border border-slate-200 bg-white ${large ? 'p-8 text-sm' : 'p-4 font-mono text-xs'}">
          <div class="mb-3 border-b border-dashed pb-2 ${large ? 'text-left' : 'text-center'}">
            <div class="${large ? 'flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between' : ''}">
              <div><div class="${large ? 'text-2xl font-bold text-slate-900' : 'text-sm font-bold'}">GreenCross Pharmacy</div>${large ? '<div class="mt-1 text-sm font-semibold text-slate-600">Sales proof copy</div>' : ''}</div>
              <div class="${large ? 'text-sm text-slate-600 sm:text-right' : ''}"><div>Receipt: ${String(sale.id).padStart(6, '0')}</div><div>${d.toLocaleDateString('en-PH')}</div><div>${d.toLocaleTimeString('en-PH')}</div></div>
            </div>
            ${voided ? `<div class="mt-1 text-xs font-bold text-red-700">Voided receipt</div><div class="mt-1 text-[10px] text-red-700">Reason: ${esc(sale.void_reason)}</div>` : ''}
          </div>
          <div class="mb-2 border-b border-dashed pb-2"><table class="w-full ${large ? 'text-sm' : 'text-xs'}">
            ${large ? '<thead><tr class="border-b border-slate-200 text-left text-xs text-slate-500"><th class="py-2">Item</th><th class="py-2 text-right">Qty</th><th class="py-2 text-right">Price</th><th class="py-2 text-right">Subtotal</th></tr></thead>' : ''}
            <tbody>${sale.items.map((i) => `<tr class="align-top"><td class="py-1 pr-2"><div class="font-semibold">${esc(i.name)}</div>${i.strength && i.strength !== 'N/A' && i.strength !== '-' ? `<div class="text-slate-600">${esc(i.strength)}</div>` : ''}${i.discount_percent > 0 ? `<div class="mt-0.5 text-[10px] text-slate-600">Less ${i.discount_percent}% from ${fmt.money(i.original_price)}</div>` : ''}${i.promo ? `<div class="mt-0.5 text-[10px] text-brand-700">${esc(i.promo)}</div>` : ''}</td>
              ${large ? `<td class="whitespace-nowrap py-1 text-right">${i.qty}</td><td class="whitespace-nowrap py-1 text-right">${fmt.money(i.price)}</td><td class="whitespace-nowrap py-1 text-right font-bold">${fmt.money(i.qty * i.price)}</td>`
                : `<td class="whitespace-nowrap py-1 text-right"><div>${i.qty} x ${fmt.money(i.price)}</div><div class="font-bold">${fmt.money(i.qty * i.price)}</div></td>`}</tr>`).join('')}</tbody></table></div>
          <div class="mb-2 space-y-1 border-b border-dashed pb-2 text-xs">
            <div class="flex justify-between"><span>Subtotal</span><span>${fmt.money(sale.total)}</span></div>
            ${sale.discount > 0 ? `<div class="flex justify-between text-red-600"><span>Discount</span><span>-${fmt.money(sale.discount)}</span></div>` : ''}
            <div class="flex justify-between border-t border-dashed pt-1 text-sm font-bold"><span>Total</span><span>${fmt.money(sale.final)}</span></div>
          </div>
          <div class="space-y-1 text-xs ${large ? 'text-left' : 'text-center'}">
            ${sale.customer ? `<div><div class="text-slate-600">Customer</div><div class="font-semibold">${esc(sale.customer)}</div></div>` : ''}
            <div>Payment: ${esc(sale.payment)}</div><div>Served by: ${esc(sale.sold_by)}</div><div class="pt-1">Thank you!</div>
          </div>
        </div>
      </div>`
    },
  })

  // ---- Sales history (app/sales/page.tsx) -------------------------------------------
  const PAGE_SIZE = 20
  const salesUi = () => GC.ui.sales || (GC.ui.sales = { preset: 'today', from: '', to: '', page: 1, editing: null, edits: {} })

  function salesInView(ui) {
    const today = GC.startOfDay()
    let start = null
    let end = null
    if (ui.preset === 'today') start = today
    else if (ui.preset === 'week') start = new Date(today.getTime() - today.getDay() * DAY)
    else if (ui.preset === 'month') start = new Date(today.getFullYear(), today.getMonth(), 1)
    else if (ui.preset === 'custom') {
      if (ui.from) start = new Date(ui.from + 'T00:00:00')
      if (ui.to) end = new Date(new Date(ui.to + 'T00:00:00').getTime() + DAY)
    }
    return GC.db.sales.filter((s) => { const d = new Date(s.date); return (!start || d >= start) && (!end || d < end) }).sort((a, b) => new Date(b.date) - new Date(a.date))
  }

  GC.routes.push({
    title: 'Sales history',
    match: (r) => r.path === '/sales',
    render: (route, user) => {
      const ui = salesUi()
      const canManage = GC.roleAtLeast(user.role, 'Manager')
      const all = salesInView(ui)
      const pages = Math.max(1, Math.ceil(all.length / PAGE_SIZE))
      ui.page = Math.min(ui.page, pages)
      const list = all.slice((ui.page - 1) * PAGE_SIZE, ui.page * PAGE_SIZE)
      const today = GC.dayKey(new Date())

      const saleCard = (sale) => {
        const voided = sale.status === 'VOIDED'
        const editing = ui.editing === sale.id
        return `<div class="card p-4 ${voided ? 'border-red-200 bg-red-50/40' : ''}">
          <div class="mb-3 flex flex-col gap-2 border-b border-slate-200 pb-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <div class="flex flex-wrap items-center gap-2"><p class="text-xs text-slate-500">Receipt #${String(sale.id).padStart(6, '0')}, ${fmt.dateTime(sale.date)}</p>${voided ? '<span class="badge-status bg-red-100 text-red-800">Voided</span>' : ''}</div>
              <p class="mt-1 text-lg font-semibold ${voided ? 'text-red-700 line-through' : 'text-brand-700'}">${fmt.money(sale.final)}</p>
              ${voided && sale.void_reason ? `<p class="mt-1 text-xs font-medium text-red-700">Reason: ${esc(sale.void_reason)}</p>` : ''}
            </div>
            <div class="flex flex-wrap gap-2">
              <a href="#/receipt/${sale.id}" class="btn-secondary">Print receipt</a>
              <a href="#/receipt/${sale.id}?size=large" class="btn-secondary">Print A4</a>
              ${canManage && !voided ? `<button type="button" data-action="${editing ? 'saleSave' : 'saleEdit'}" data-id="${sale.id}" class="btn-primary">${editing ? 'Save' : 'Edit'}</button>
                ${editing ? `<button type="button" data-action="saleCancelEdit" class="btn-secondary">Cancel</button>` : `<button type="button" data-action="saleVoid" data-id="${sale.id}" class="btn-danger">Void</button>`}` : ''}
            </div>
          </div>
          <div class="overflow-x-auto rounded-lg border border-slate-200"><table class="w-full min-w-[520px] text-sm">
            <thead class="bg-slate-50"><tr class="border-b border-slate-200"><th class="px-3 py-2 text-left font-semibold text-slate-600">Medicine</th><th class="px-3 py-2 text-center font-semibold text-slate-600">Qty</th><th class="px-3 py-2 text-right font-semibold text-slate-600">Price</th><th class="px-3 py-2 text-right font-semibold text-slate-600">Subtotal</th></tr></thead>
            <tbody>${sale.items.map((i) => `<tr class="border-b border-slate-100 last:border-b-0">
              <td class="px-3 py-2 text-slate-800"><div class="flex flex-col gap-1"><span>${esc(i.name)}</span>${i.discount_percent > 0 ? `<span class="inline-flex w-fit rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">Line discounted (${i.discount_percent}%)</span>` : ''}${i.promo ? `<span class="inline-flex w-fit rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-800">Promo</span>` : ''}</div></td>
              <td class="px-3 py-2 text-center">${editing ? `<input id="edit-${i.id}" type="number" min="1" value="${esc(ui.edits[i.id] ?? i.qty)}" data-input="saleEditQty" data-item="${i.id}" class="w-16 rounded-md border border-slate-300 px-2 py-1 text-center text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30">` : i.qty}</td>
              <td class="px-3 py-2 text-right text-slate-700">${fmt.money(i.price)}</td>
              <td class="px-3 py-2 text-right font-medium text-slate-800">${fmt.money(i.qty * i.price)}</td></tr>`).join('')}</tbody></table></div>
          <div class="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
            <span>Payment: ${esc(sale.payment)}</span>${sale.customer ? `<span>Customer: ${esc(sale.customer)}</span>` : ''}<span>Sold by: ${esc(sale.sold_by)}</span>
            ${sale.discount > 0 ? `<span class="font-bold text-brand-800">Discount: ${fmt.money(sale.discount)}</span>` : ''}
          </div>
        </div>`
      }

      return `<div>
        <div class="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"><div><h1>Sales history</h1></div><button type="button" data-action="print" class="btn-secondary no-print">Print sales report</button></div>
        <div class="card mb-4 p-3 sm:p-4">
          <div class="flex flex-wrap gap-2">${[['today', 'Today'], ['week', 'This week'], ['month', 'This month'], ['all', 'All history'], ['custom', 'Date range']]
            .map(([v, l]) => `<button type="button" data-action="salesPreset" data-value="${v}" class="rounded-md px-3 py-1.5 text-sm font-semibold transition ${ui.preset === v ? 'bg-brand-700 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}">${l}</button>`).join('')}</div>
          ${ui.preset === 'custom' ? `<div class="mt-3 grid gap-3 sm:grid-cols-2 lg:max-w-xl">
            <label class="text-sm font-semibold text-slate-700">From<input id="sales-from" type="date" value="${ui.from}" max="${ui.to || today}" data-change="salesFrom" class="input-field mt-1"></label>
            <label class="text-sm font-semibold text-slate-700">To<input id="sales-to" type="date" value="${ui.to}" min="${ui.from}" max="${today}" data-change="salesTo" class="input-field mt-1"></label></div>` : ''}
          <p class="mt-3 text-sm text-slate-500">${fmt.plural(all.length, 'sale')} in this view. Updates every 10 seconds, last at ${fmt.time(new Date())}.${canManage ? '' : ' Only a Manager or Admin can edit or void sales.'}</p>
        </div>
        ${list.length === 0 ? '<div class="card p-8 text-center text-sm text-slate-500">No sales in this view yet. Make one on the Point of Sale.</div>'
          : `<div class="space-y-3">${list.map(saleCard).join('')}
            ${pages > 1 ? `<div class="flex items-center justify-between gap-3 pt-2 text-sm text-slate-600"><span>Page ${ui.page} of ${pages}, ${fmt.plural(all.length, 'sale')}</span><div class="flex gap-2">
              <button type="button" data-action="salesPage" data-delta="-1" ${ui.page <= 1 ? 'disabled' : ''} class="btn-secondary">Previous</button>
              <button type="button" data-action="salesPage" data-delta="1" ${ui.page >= pages ? 'disabled' : ''} class="btn-secondary">Next</button></div></div>` : ''}</div>`}
      </div>`
    },
  })

  actions.salesPreset = (el) => { Object.assign(salesUi(), { preset: el.dataset.value, page: 1, editing: null }); GC.render() }
  actions.salesFrom = (el) => { const ui = salesUi(); ui.from = el.value; if (ui.to && ui.from > ui.to) ui.to = ui.from; ui.page = 1; GC.render() }
  actions.salesTo = (el) => { salesUi().to = el.value; salesUi().page = 1; GC.render() }
  actions.salesPage = (el) => { salesUi().page += Number(el.dataset.delta); GC.render(); window.scrollTo(0, 0) }
  actions.saleEdit = (el) => { Object.assign(salesUi(), { editing: Number(el.dataset.id), edits: {} }); GC.render() }
  actions.saleCancelEdit = () => { salesUi().editing = null; GC.render() }
  actions.saleEditQty = (el) => { salesUi().edits[el.dataset.item] = el.value }

  actions.saleSave = (el) => {
    const ui = salesUi()
    const sale = GC.db.sales.find((s) => s.id === Number(el.dataset.id))
    const snapshot = JSON.stringify(GC.db.batches)
    const changes = []
    for (const item of sale.items) {
      const next = ui.edits[item.id] === undefined ? item.qty : Number(ui.edits[item.id])
      if (!Number.isInteger(next) || next < 1) return GC.openModal({ title: 'Check the quantities', body: `<p>Enter a whole number of at least 1 for ${esc(item.name)}.</p>`, cancelLabel: 'OK' })
      const diff = next - item.qty
      if (diff > 0) {
        const alloc = GC.consumeFefo(item.product_id, diff, GC.activePromoBatchIds(item.product_id))
        if (!alloc) { GC.db.batches = JSON.parse(snapshot); return GC.openModal({ title: 'Not enough stock', body: `<p>There is not enough stock to add ${diff} more ${esc(item.name)}.</p>`, cancelLabel: 'OK' }) }
        item.alloc = (item.alloc || []).concat(alloc)
      } else if (diff < 0) {
        GC.restoreStock(item, -diff)
      }
      if (diff !== 0) { changes.push([`${item.name} quantity`, item.qty, next]); item.qty = next }
    }
    if (changes.length) {
      const oldFinal = sale.final
      sale.total = round2(sale.items.reduce((t, i) => t + i.price * i.qty, 0))
      sale.final = round2(Math.max(sale.total - sale.discount, 0))
      changes.push(['Total', fmt.money(oldFinal), fmt.money(sale.final)])
      GC.addAudit('EDIT', `Sale #${sale.id}`, changes)
      GC.save()
      GC.flash(`Sale #${sale.id} updated. Stock was adjusted to match.`)
    }
    ui.editing = null
    GC.render()
  }

  actions.saleVoid = (el) => {
    const sale = GC.db.sales.find((s) => s.id === Number(el.dataset.id))
    GC.openModal({
      title: `Void sale #${sale.id}?`,
      body: `<p>${fmt.money(sale.final)} will be removed from the totals and every item goes back into stock.</p>
        <label class="mt-3 block text-sm font-bold text-slate-700">Reason<textarea id="void-reason" rows="3" data-input="voidReason" class="input-field mt-1 font-normal">${esc(GC.ui.voidReason || '')}</textarea></label>`,
      confirmLabel: 'Void sale',
      danger: true,
      onConfirm: () => {
        const reason = (GC.ui.voidReason || '').trim()
        if (reason.length < 3) { GC.ui.modal.error = 'Enter a reason of at least 3 characters.'; GC.ui.focusAfterRender = 'void-reason'; return GC.render() }
        for (const item of sale.items) GC.restoreStock(item, item.qty)
        Object.assign(sale, { status: 'VOIDED', void_reason: reason, voided_at: new Date().toISOString() })
        GC.addAudit('VOID', `Sale #${sale.id}`, [['Status', 'Completed', 'Voided'], ['Reason', '', reason], ['Items', sale.items.map((i) => `${i.name} x${i.qty}`).join(', '), 'Stock restored']])
        GC.save()
        GC.ui.modal = null
        GC.ui.voidReason = ''
        GC.flash(`Sale #${sale.id} voided. The items are back in stock.`)
        GC.render()
      },
    })
    GC.ui.focusAfterRender = 'void-reason'
    GC.render()
  }
  actions.voidReason = (el) => { GC.ui.voidReason = el.value; if (GC.ui.modal) GC.ui.modal.body = GC.ui.modal.body.replace(/<textarea([^>]*)>[\s\S]*?<\/textarea>/, `<textarea$1>${esc(el.value)}</textarea>`) }

  // ---- Shift close (app/shift-close/page.tsx) -------------------------------------------
  const shiftUi = () => GC.ui.shift || (GC.ui.shift = { date: GC.dayKey(new Date()), counted: '', notes: '' })

  function daySummary(key) {
    const day = GC.db.sales.filter((s) => GC.dayKey(s.date) === key)
    const done = day.filter((s) => s.status === 'COMPLETED')
    const voided = day.filter((s) => s.status === 'VOIDED')
    const cogs = round2(done.reduce((t, s) => t + s.items.reduce((u, i) => u + i.cost * i.qty, 0), 0))
    const total = sum(done, 'final')
    return {
      cash: sum(done.filter((s) => s.payment === 'Cash'), 'final'), nonCash: sum(done.filter((s) => s.payment !== 'Cash'), 'final'),
      count: done.length, voided: sum(voided, 'final'), voidedCount: voided.length, total, discounts: sum(done, 'discount'), cogs, profit: round2(total - cogs),
    }
  }

  GC.routes.push({
    title: 'Shift close',
    min: 'Manager',
    match: (r) => r.path === '/shift-close',
    render: (route, user) => {
      const ui = shiftUi()
      const s = daySummary(ui.date)
      const counted = parseFloat(ui.counted)
      const diff = Number.isFinite(counted) ? round2(counted - s.cash) : 0
      const closesForDay = GC.db.closes.filter((c) => c.date === ui.date).sort((a, b) => new Date(b.closed_at) - new Date(a.closed_at))
      const last = GC.db.closes.slice().sort((a, b) => new Date(b.closed_at) - new Date(a.closed_at))[0]
      const stat = (label, value, extra = '', tone = 'text-slate-900') => `<div class="card p-4"><p class="text-xs font-semibold text-slate-500">${label}</p><p class="mt-1 text-2xl font-bold ${tone}">${value}</p>${extra ? `<p class="mt-1 text-xs text-slate-500">${extra}</p>` : ''}</div>`
      const diffTone = diff === 0 ? 'text-brand-700' : diff < 0 ? 'text-red-700' : 'text-amber-700'
      return `<div class="space-y-4">
        <div class="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div><h1>Shift close</h1><p class="mt-1 text-slate-600">Count the cash drawer at the end of the day and record it.</p></div>
          <button type="button" data-action="print" class="btn-secondary no-print">Print day report</button>
        </div>
        <div class="card flex flex-wrap items-end gap-3 p-4">
          <label class="text-sm font-bold text-slate-700">Business date<input id="shift-date" type="date" value="${ui.date}" max="${GC.dayKey(new Date())}" data-change="shiftDate" class="input-field mt-1 font-normal"></label>
          <p class="pb-2 text-sm text-slate-600">Signed in as <span class="font-bold text-slate-900">${esc(user.name)}</span></p>
        </div>
        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          ${stat('Cash expected', fmt.money(s.cash))}${stat('Non-cash', fmt.money(s.nonCash))}${stat('Transactions', s.count)}${stat('Voided sales', fmt.money(s.voided), fmt.plural(s.voidedCount, 'voided sale'), 'text-red-700')}
        </div>
        <div class="grid items-start gap-4 lg:grid-cols-2">
          <form class="card space-y-3 p-4" data-submit="shiftClose" novalidate>
            <h2 class="text-base font-semibold text-slate-900">Close drawer</h2>
            <label class="block text-sm font-bold text-slate-700">Cash counted<input id="shift-counted" type="number" inputmode="decimal" min="0" step="0.01" value="${esc(ui.counted)}" data-input="shiftCounted" placeholder="0.00" class="input-field mt-1 font-normal"></label>
            <div class="flex items-center justify-between rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm"><span class="text-slate-600">Difference</span><span class="font-bold ${diffTone}">${Number.isFinite(counted) ? (diff > 0 ? '+' : '') + fmt.money(diff) : '—'}</span></div>
            <label class="block text-sm font-bold text-slate-700">Notes<textarea id="shift-notes" rows="3" data-input="shiftNotes" placeholder="Optional notes for over/short cash, handover, or issues" class="input-field mt-1 font-normal">${esc(ui.notes)}</textarea></label>
            <button type="submit" class="btn-primary">Close shift</button>
          </form>
          <section class="card p-4">
            <h2 class="text-base font-semibold text-slate-900">Profit</h2>
            <dl class="mt-3 space-y-1.5 text-sm">
              <div class="flex justify-between"><dt>Total sales</dt><dd>${fmt.money(s.total)}</dd></div>
              <div class="flex justify-between"><dt>Discounts</dt><dd>${fmt.money(s.discounts)}</dd></div>
              <div class="flex justify-between"><dt>Cost of goods</dt><dd>${fmt.money(s.cogs)}</dd></div>
              <div class="flex justify-between border-t border-slate-200 pt-2 font-bold text-brand-700"><dt>Gross profit</dt><dd>${fmt.money(s.profit)}</dd></div>
            </dl>
            ${last ? `<p class="mt-4 text-xs text-slate-500">Last close: ${fmt.dateTime(last.closed_at)} by ${esc(last.cashier)} (${last.diff === 0 ? 'no difference' : `${last.diff > 0 ? '+' : ''}${fmt.money(last.diff)}`})</p>` : ''}
          </section>
        </div>
        <section class="card overflow-hidden">
          <div class="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3"><div><h2 class="text-base font-semibold text-slate-900">Earlier closes</h2><p class="text-xs text-slate-500">For ${fmt.date(ui.date + 'T00:00:00')}</p></div><span class="badge-status bg-brand-50 text-brand-800">${fmt.plural(closesForDay.length, 'close')}</span></div>
          ${closesForDay.length === 0 ? '<p class="px-4 py-6 text-center text-sm text-slate-500">No closes saved for this date yet.</p>'
            : `<ul class="divide-y divide-slate-200">${closesForDay.map((c) => `<li class="flex flex-wrap items-start justify-between gap-3 px-4 py-3 text-sm">
                <div><p class="font-bold text-slate-900">${fmt.dateTime(c.closed_at)}, ${esc(c.cashier)}</p><p class="text-slate-600">${fmt.plural(c.count, 'sale')}, ${fmt.plural(c.voided_count, 'void')}${c.notes ? `. ${esc(c.notes)}` : ''}</p></div>
                <div class="text-right"><p>Expected ${fmt.money(c.cash_expected)}, counted ${fmt.money(c.cash_counted)}</p><p class="font-bold ${c.diff === 0 ? 'text-brand-700' : c.diff < 0 ? 'text-red-700' : 'text-amber-700'}">${c.diff === 0 ? 'Balanced' : (c.diff > 0 ? 'Over ' : 'Short ') + fmt.money(Math.abs(c.diff))}</p></div></li>`).join('')}</ul>`}
        </section>
      </div>`
    },
  })

  actions.shiftDate = (el) => { shiftUi().date = el.value || GC.dayKey(new Date()); GC.render() }
  actions.shiftCounted = (el) => { shiftUi().counted = el.value; GC.render() }
  actions.shiftNotes = (el) => { shiftUi().notes = el.value }
  actions.shiftClose = () => {
    const ui = shiftUi()
    const counted = parseFloat(ui.counted)
    if (!Number.isFinite(counted) || counted < 0) {
      GC.flash('Enter the cash you counted in the drawer.', 'error')
      GC.ui.focusAfterRender = 'shift-counted'
      return GC.render()
    }
    const s = daySummary(ui.date)
    const diff = round2(counted - s.cash)
    GC.db.closes.push({ id: GC.nextId('close'), date: ui.date, closed_at: new Date().toISOString(), cashier: GC.currentUser().name, cash_expected: s.cash, cash_counted: round2(counted), diff, non_cash: s.nonCash, total_sales: s.total, discounts: s.discounts, voided: s.voided, count: s.count, voided_count: s.voidedCount, notes: ui.notes.trim() })
    GC.save()
    GC.ui.shift = { date: ui.date, counted: '', notes: '' }
    GC.flash(diff === 0 ? 'Shift closed. The drawer balances.' : `Shift closed. The drawer is ${diff < 0 ? 'short' : 'over'} by ${fmt.money(Math.abs(diff))}.`)
    GC.render()
  }
})()
