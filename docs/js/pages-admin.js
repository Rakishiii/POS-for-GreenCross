// Monthly report, Audit log, Accounts, Backups.
;(function () {
  'use strict'
  const { fmt, esc, round2, actions } = GC

  // ---- Monthly report (app/reports/page.tsx) -----------------------------------------
  const monthKey = (d) => GC.dayKey(d).slice(0, 7)
  GC.routes.push({
    title: 'Monthly report', min: 'Manager',
    match: (r) => r.path === '/reports',
    render: () => {
      const months = Array.from(new Set(GC.db.sales.map((s) => monthKey(s.date)))).sort().reverse()
      const month = GC.ui.reportMonth && months.includes(GC.ui.reportMonth) ? GC.ui.reportMonth : months[0] || monthKey(new Date())
      const inMonth = GC.db.sales.filter((s) => monthKey(s.date) === month)
      const done = inMonth.filter((s) => s.status === 'COMPLETED')
      const voided = inMonth.filter((s) => s.status === 'VOIDED')
      const total = round2(done.reduce((t, s) => t + s.final, 0))
      const cash = round2(done.filter((s) => s.payment === 'Cash').reduce((t, s) => t + s.final, 0))
      const discounts = round2(done.reduce((t, s) => t + s.discount, 0))
      const cogs = round2(done.reduce((t, s) => t + s.items.reduce((u, i) => u + i.cost * i.qty, 0), 0))
      const top = {}
      for (const s of done) for (const i of s.items) { const x = (top[i.name] = top[i.name] || { qty: 0, amount: 0 }); x.qty += i.qty; x.amount += i.qty * i.price }
      const topList = Object.entries(top).sort((a, b) => b[1].amount - a[1].amount).slice(0, 10)
      const byDay = {}
      for (const s of done) { const k = GC.dayKey(s.date); byDay[k] = (byDay[k] || 0) + s.final }
      const days = Object.entries(byDay).sort()
      const maxDay = Math.max(1, ...days.map((d) => d[1]))
      const label = (k) => new Date(k + '-01T00:00:00').toLocaleDateString('en-PH', { month: 'long', year: 'numeric' })
      const stat = (l, v, extra = '', tone = 'text-slate-900') => `<div class="card p-4"><p class="text-xs font-semibold text-slate-500">${l}</p><p class="mt-1 text-2xl font-bold ${tone}">${v}</p>${extra ? `<p class="mt-1 text-xs text-slate-500">${extra}</p>` : ''}</div>`
      return `<div class="space-y-4">
        <div class="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div><h1>Monthly report</h1><p class="mt-1 text-slate-600">${label(month)}</p></div>
          <div class="flex flex-wrap items-end gap-2">
            <label class="text-xs font-bold text-slate-600">Month<select id="report-month" data-change="reportMonth" class="input-field mt-1 font-normal">${months.map((m) => `<option value="${m}" ${m === month ? 'selected' : ''}>${label(m)}</option>`).join('')}</select></label>
            <button type="button" data-action="print" class="btn-secondary no-print">Print report</button>
          </div>
        </div>
        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          ${stat('Total sales', fmt.money(total), fmt.plural(done.length, 'sale'))}${stat('Cash', fmt.money(cash))}${stat('Non-cash', fmt.money(round2(total - cash)))}${stat('Voided sales', fmt.money(round2(voided.reduce((t, s) => t + s.final, 0))), fmt.plural(voided.length, 'voided sale'), 'text-red-700')}
          ${stat('Discounts', fmt.money(discounts))}${stat('Cost of goods', fmt.money(cogs))}${stat('Gross profit', fmt.money(round2(total - cogs)), '', 'text-brand-700')}${stat('Average sale', fmt.money(done.length ? total / done.length : 0))}
        </div>
        <div class="grid items-start gap-4 xl:grid-cols-2">
          <section class="card p-4"><h2 class="text-base font-semibold text-slate-900">Sales by day</h2>
            ${days.length === 0 ? '<p class="mt-3 text-sm text-slate-500">No sales this month.</p>' : `<ul class="mt-3 space-y-1.5">${days.map(([k, v]) => `<li class="grid grid-cols-[5.5rem_minmax(0,1fr)_6.5rem] items-center gap-2 text-sm"><span class="text-slate-600">${fmt.date(k + 'T00:00:00').replace(/,\s*\d{4}$/, '')}</span><span class="h-3 rounded-sm bg-brand-600" style="width:${Math.max(2, (v / maxDay) * 100).toFixed(1)}%"></span><span class="text-right font-bold">${fmt.money(v)}</span></li>`).join('')}</ul>`}
          </section>
          <section class="card overflow-hidden"><h2 class="border-b border-slate-200 px-4 py-3 text-base font-semibold text-slate-900">Top sellers</h2>
            <div class="overflow-x-auto"><table class="w-full text-left text-sm"><thead class="table-head"><tr><th class="px-4 py-2">Product</th><th class="px-4 py-2 text-right">Qty</th><th class="px-4 py-2 text-right">Sales</th></tr></thead>
            <tbody class="divide-y divide-slate-200">${topList.length ? topList.map(([n, x]) => `<tr><td class="px-4 py-2 font-medium text-slate-900">${esc(n)}</td><td class="px-4 py-2 text-right">${x.qty}</td><td class="px-4 py-2 text-right font-bold">${fmt.money(x.amount)}</td></tr>`).join('') : '<tr><td colspan="3" class="px-4 py-6 text-center text-slate-500">No sales this month.</td></tr>'}</tbody></table></div>
          </section>
        </div>
        <section class="card p-4"><h2 class="text-base font-semibold text-slate-900">Monthly archive</h2>
          <p class="mt-1 text-sm text-slate-600">At the start of each month the store saves the previous month's sales to a compressed file in the backup folder. In this demo the files are listed on the Backups page.</p></section>
      </div>`
    },
  })
  actions.reportMonth = (el) => { GC.ui.reportMonth = el.value; GC.render() }

  // ---- Audit log (app/audit/page.tsx) ----------------------------------------------
  const ACTION_TONE = {
    ADD: 'bg-brand-50 text-brand-800', EDIT: 'bg-sky-50 text-sky-800', DELETE: 'bg-red-100 text-red-800', VOID: 'bg-red-100 text-red-800',
    STOCK: 'bg-amber-100 text-amber-800', EXPORT: 'bg-slate-100 text-slate-700', ACCOUNT: 'bg-violet-50 text-violet-700',
  }
  const ACTION_LABEL = { ADD: 'Added', EDIT: 'Edited', DELETE: 'Deleted', VOID: 'Voided', STOCK: 'Stock change', EXPORT: 'Exported', ACCOUNT: 'Account' }
  GC.routes.push({
    title: 'Audit log',
    match: (r) => r.path === '/audit',
    render: (route, user) => {
      const ui = GC.ui.audit || (GC.ui.audit = { q: '', action: '', page: 1 })
      const q = ui.q.trim().toLowerCase()
      const visible = GC.roleAtLeast(user.role, 'Manager') ? GC.db.audit : GC.db.audit.filter((a) => a.action !== 'ACCOUNT')
      const list = visible.filter((a) => (!ui.action || a.action === ui.action) && (!q || [a.name, a.user].some((v) => v.toLowerCase().includes(q))))
      const pages = Math.max(1, Math.ceil(list.length / 25))
      ui.page = Math.min(ui.page, pages)
      const shown = list.slice((ui.page - 1) * 25, ui.page * 25)
      return `<div>
        <div class="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"><div><h1>Audit log</h1><p class="mt-1 text-slate-600">Every change to products, stock and sales, with who made it.</p></div><button type="button" data-action="print" class="btn-secondary no-print">Print audit log</button></div>
        <div class="card mb-4 grid gap-3 p-4 sm:grid-cols-2">
          <label class="text-xs font-bold text-slate-600">Search<input id="audit-search" type="search" value="${esc(ui.q)}" data-input="auditSearch" placeholder="Product, sale number or person" class="input-field mt-1 font-normal"></label>
          <label class="text-xs font-bold text-slate-600">Action<select id="audit-action" data-change="auditAction" class="input-field mt-1 font-normal"><option value="">All actions</option>${Object.keys(ACTION_LABEL).map((k) => `<option value="${k}" ${ui.action === k ? 'selected' : ''}>${ACTION_LABEL[k]}</option>`).join('')}</select></label>
        </div>
        ${shown.length === 0 ? '<div class="card p-8 text-center text-sm text-slate-500">No entries match.</div>' : `<ul class="space-y-2">${shown.map((a) => `<li class="card p-4">
          <div class="flex flex-wrap items-start justify-between gap-2"><div class="flex flex-wrap items-center gap-2"><span class="badge-status ${ACTION_TONE[a.action] || ACTION_TONE.EXPORT}">${ACTION_LABEL[a.action] || a.action}</span><p class="font-bold text-slate-900">${esc(a.name)}</p></div><p class="text-xs text-slate-500">${fmt.dateTime(a.date)}, ${esc(a.user)}${a.role ? ` (${a.role})` : ''}</p></div>
          ${a.changes && a.changes.length ? `<dl class="mt-2 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[10rem_minmax(0,1fr)]">${a.changes.map(([k, from, to]) => `<dt class="text-slate-500">${esc(k)}</dt><dd class="text-slate-800">${from !== '' && from !== undefined && from !== null ? `<span class="text-slate-500 line-through">${esc(from)}</span> ` : ''}${to !== '' && to !== undefined && to !== null ? esc(to) : ''}</dd>`).join('')}</dl>` : ''}
        </li>`).join('')}</ul>
        ${pages > 1 ? `<div class="mt-3 flex items-center justify-between gap-3 text-sm text-slate-600"><span>Page ${ui.page} of ${pages}</span><div class="flex gap-2"><button type="button" data-action="auditPage" data-delta="-1" ${ui.page <= 1 ? 'disabled' : ''} class="btn-secondary">Previous</button><button type="button" data-action="auditPage" data-delta="1" ${ui.page >= pages ? 'disabled' : ''} class="btn-secondary">Next</button></div></div>` : ''}`}
      </div>`
    },
  })
  actions.auditSearch = (el) => { GC.ui.audit.q = el.value; GC.ui.audit.page = 1; GC.render() }
  actions.auditAction = (el) => { GC.ui.audit.action = el.value; GC.ui.audit.page = 1; GC.render() }
  actions.auditPage = (el) => { GC.ui.audit.page += Number(el.dataset.delta); GC.render(); window.scrollTo(0, 0) }

  // ---- Accounts (app/accounts) --------------------------------------------------------
  GC.routes.push({
    title: 'Accounts', min: 'Admin',
    match: (r) => r.path === '/accounts',
    render: (route, user) => `<div>
      <div class="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"><div><h1>Accounts</h1><p class="mt-1 text-slate-600">Who can log in, and what each person can do.</p></div><a href="#/accounts/create" class="btn-primary">Add account</a></div>
      <div class="card overflow-x-auto"><table class="w-full min-w-[640px] text-left text-sm">
        <thead class="table-head"><tr><th class="px-4 py-2">Name</th><th class="px-4 py-2">Email</th><th class="px-4 py-2">Role</th><th class="px-4 py-2">Status</th><th class="px-4 py-2 text-right">Actions</th></tr></thead>
        <tbody class="divide-y divide-slate-200">${GC.db.users.map((u) => `<tr>
          <td class="px-4 py-3 font-bold text-slate-900">${esc(u.name)}${u.id === user.id ? ' <span class="font-normal text-slate-500">(you)</span>' : ''}</td>
          <td class="px-4 py-3 text-slate-600">${esc(u.email)}</td>
          <td class="px-4 py-3">${u.id === user.id ? u.role : `<select id="role-${u.id}" data-change="accRole" data-id="${u.id}" class="input-field py-1 text-sm">${GC.ROLES.map((r) => `<option ${r === u.role ? 'selected' : ''}>${r}</option>`).join('')}</select>`}</td>
          <td class="px-4 py-3"><span class="badge-status ${u.is_active ? 'bg-brand-50 text-brand-800' : 'bg-slate-100 text-slate-600'}">${u.is_active ? 'Active' : 'Deactivated'}</span></td>
          <td class="px-4 py-3"><div class="flex justify-end gap-1">${u.id === user.id ? '' : `<button type="button" data-action="accReset" data-id="${u.id}" class="rounded px-2 py-1 text-sm font-bold text-brand-800 hover:bg-brand-50">Reset password</button><button type="button" data-action="accToggle" data-id="${u.id}" class="rounded px-2 py-1 text-sm font-bold ${u.is_active ? 'text-red-700 hover:bg-red-50' : 'text-brand-800 hover:bg-brand-50'}">${u.is_active ? 'Deactivate' : 'Reactivate'}</button>`}</div></td>
        </tr>`).join('')}</tbody></table></div>
      <dl class="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">${[['Cashier', 'Sells, sees inventory and sales history.'], ['Pharmacist', 'Also adds products and new batches.'], ['Manager', 'Also edits and voids sales, adjusts stock, closes shifts, sees reports, and can sell at reseller or wholesaler prices.'], ['Admin', 'Everything, including accounts, promotions, suppliers and backups.']].map(([r, d]) => `<div class="card p-3"><dt class="font-bold text-slate-900">${r}</dt><dd class="mt-1 text-slate-600">${d}</dd></div>`).join('')}</dl>
    </div>`,
  })
  const accUser = (el) => GC.db.users.find((u) => u.id === Number(el.dataset.id))
  actions.accRole = (el) => { const u = accUser(el); const old = u.role; u.role = el.value; GC.addAudit('ACCOUNT', u.name, [['Role', old, u.role]]); GC.save(); GC.flash(`${u.name} is now a ${u.role}.`); GC.render() }
  actions.accToggle = (el) => {
    const u = accUser(el)
    const go = () => { u.is_active = !u.is_active; GC.addAudit('ACCOUNT', u.name, [['Status', u.is_active ? 'Deactivated' : 'Active', u.is_active ? 'Active' : 'Deactivated']]); GC.save(); GC.ui.modal = null; GC.flash(`${u.name} was ${u.is_active ? 'reactivated' : 'deactivated'}.`); GC.render() }
    if (!u.is_active) return go()
    GC.openModal({ title: `Deactivate ${u.name}?`, body: '<p>They can no longer log in. Their past sales and records stay. You can reactivate the account later.</p>', confirmLabel: 'Deactivate', danger: true, onConfirm: go })
  }
  actions.accReset = (el) => {
    const u = accUser(el)
    GC.openModal({ title: `Reset ${u.name}'s password?`, body: '<p>A temporary password is made. Give it to them in person; they choose a new one when they next log in.</p>', confirmLabel: 'Reset password', onConfirm: () => {
      GC.addAudit('ACCOUNT', u.name, [['Password', '', 'Reset by Admin']]); GC.save()
      GC.ui.modal = { title: 'Temporary password', body: `<p>Give this to ${esc(u.name)}:</p><p class="mt-2 rounded-md bg-slate-100 px-3 py-2 text-center text-xl font-bold tracking-wider">Green-${Math.floor(1000 + Math.random() * 9000)}</p><p class="mt-2 text-sm text-slate-500">This is a demo, so the password is not really used.</p>`, cancelLabel: 'Done' }
      GC.render()
    } })
  }

  GC.routes.push({
    title: 'Add account', min: 'Admin',
    match: (r) => r.path === '/accounts/create',
    render: () => {
      const ui = GC.ui.acc || (GC.ui.acc = { name: '', email: '', role: 'Cashier', error: '' })
      const inp = (k, l, attrs = '') => `<label class="block text-sm font-bold text-slate-700">${l}<input id="acc-${k}" data-input="accField" data-key="${k}" value="${esc(ui[k])}" class="input-field mt-1 font-normal" ${attrs}></label>`
      return `<div class="max-w-xl">
        <div class="mb-4"><h1>Add account</h1><p class="mt-1 text-slate-600">The person logs in with this email and a temporary password you give them.</p></div>
        <form class="card space-y-4 p-4 sm:p-5" data-submit="accSave" novalidate>
          ${inp('name', 'Full name')}${inp('email', 'Email', 'type="email" autocomplete="off"')}
          <label class="block text-sm font-bold text-slate-700">Role<select id="acc-role" data-change="accField" data-key="role" class="input-field mt-1 font-normal">${GC.ROLES.map((r) => `<option ${r === ui.role ? 'selected' : ''}>${r}</option>`).join('')}</select></label>
          ${ui.error ? `<p role="alert" class="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm font-bold text-red-800">${esc(ui.error)}</p>` : ''}
          <div class="flex gap-2"><button type="submit" class="btn-primary">Add account</button><a href="#/accounts" class="btn-secondary">Cancel</a></div>
        </form>
      </div>`
    },
  })
  actions.accField = (el) => { GC.ui.acc[el.dataset.key] = el.value }
  actions.accSave = () => {
    const ui = GC.ui.acc
    const email = ui.email.trim().toLowerCase()
    if (!ui.name.trim() || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { ui.error = 'Enter a name and a valid email.'; return GC.render() }
    if (GC.db.users.some((u) => u.email.toLowerCase() === email)) { ui.error = 'An account with that email already exists.'; return GC.render() }
    const u = { id: GC.nextId('user'), name: ui.name.trim(), email, role: ui.role, is_active: true, locked: false, created_at: new Date().toISOString() }
    GC.db.users.push(u)
    GC.addAudit('ACCOUNT', u.name, [['Role', '', u.role]])
    GC.save()
    GC.ui.acc = null
    GC.flash(`${u.name} was added. They can now log in from the login page.`)
    GC.go('#/accounts')
  }

  // ---- Backups (app/backups/page.tsx) -------------------------------------------------
  GC.routes.push({
    title: 'Backups', min: 'Admin',
    match: (r) => r.path === '/backups',
    render: () => {
      const list = GC.db.backups.slice().sort((a, b) => new Date(b.date) - new Date(a.date))
      const latest = list[0]
      const card = (l, v, extra = '') => `<div class="card p-4"><p class="text-xs font-semibold text-slate-500">${l}</p><p class="mt-1 break-all font-bold text-slate-900">${v}</p>${extra ? `<p class="mt-1 text-xs text-slate-500">${extra}</p>` : ''}</div>`
      return `<div class="space-y-4">
        <div class="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"><div><h1>Backups</h1><p class="mt-1 text-slate-600">The store's data is copied automatically every night and when the laptop starts.</p></div><button type="button" data-action="backupNow" class="btn-primary">Back up now</button></div>
        <div class="grid gap-4 sm:grid-cols-3">${card('Backup folder', 'C:\\GreenCross\\backups', 'Copy this folder to a USB drive once a week.')}${card('Latest backup file', latest ? esc(latest.name) : 'None', latest ? latest.size : '')}${card('Latest backup run', latest ? fmt.dateTime(latest.date) : 'Never')}</div>
        <section class="card overflow-hidden"><h2 class="border-b border-slate-200 px-4 py-3 text-base font-semibold text-slate-900">Backup files</h2>
          <div class="overflow-x-auto"><table class="w-full min-w-[480px] text-left text-sm"><thead class="table-head"><tr><th class="px-4 py-2">File</th><th class="px-4 py-2">Made</th><th class="px-4 py-2 text-right">Size</th></tr></thead>
          <tbody class="divide-y divide-slate-200">${list.map((b) => `<tr><td class="px-4 py-2 font-medium text-slate-900">${esc(b.name)}</td><td class="whitespace-nowrap px-4 py-2 text-slate-600">${fmt.dateTime(b.date)}</td><td class="px-4 py-2 text-right text-slate-600">${b.size}</td></tr>`).join('')}</tbody></table></div>
        </section>
      </div>`
    },
  })
  actions.backupNow = () => {
    const now = new Date()
    const key = GC.dayKey(now)
    const stamp = `${key}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`
    GC.db.backups.push({ name: `dev-${stamp}.sqlite.gz`, date: now.toISOString(), size: `${(412 + GC.db.sales.length / 40).toFixed(1)} KB` })
    GC.save()
    GC.flash('Backup saved.')
    GC.render()
  }
})()
