// Inventory, Products, Add/Edit product, Add batch, Stock adjustment, Promotions, Suppliers.
;(function () {
  'use strict'
  const { fmt, esc, round2, actions } = GC
  const DAY = GC.DAY

  const TYPES = ['Medicine', 'Medical Supply', 'Cosmetic', 'Herbal', 'Galenicals', 'Topical Medicine', 'Other']
  const TYPE_BADGE = {
    Medicine: 'bg-brand-50 text-brand-800',
    'Medical Supply': 'bg-sky-50 text-sky-800',
    Cosmetic: 'bg-pink-50 text-pink-700',
    Herbal: 'bg-lime-50 text-lime-800',
    Galenicals: 'bg-violet-50 text-violet-700',
    'Topical Medicine': 'bg-amber-50 text-amber-800',
    Other: 'bg-slate-100 text-slate-700',
  }
  const typeBadge = (t) => `<span class="badge-status ${TYPE_BADGE[t] || TYPE_BADGE.Other}">${esc(t)}</span>`
  const dash = (v) => (v && v !== '-' && v !== 'N/A' ? esc(v) : '<span class="text-slate-400">-</span>')

  // ---- Inventory (app/inventory + app/medicines/MedicinesSearch.tsx) -------------
  const invUi = () => GC.ui.inv || (GC.ui.inv = { q: '', type: '', cls: '', cat: '', open: null })

  function statusOf(p) {
    const stock = GC.stockOf(p.id)
    const expiry = GC.nearestExpiry(p.id)
    if (expiry && new Date(expiry) < new Date()) return '<span class="badge-status bg-red-100 text-red-800">Expired</span>'
    if (stock === 0) return '<span class="badge-status bg-red-100 text-red-800">Out of stock</span>'
    if (stock <= p.reorder) return '<span class="badge-status bg-amber-100 text-amber-800">Low stock</span>'
    if (expiry && new Date(expiry) - new Date() < 60 * DAY) return '<span class="badge-status bg-amber-100 text-amber-800">Expiring soon</span>'
    return '<span class="badge-status bg-brand-50 text-brand-800">OK</span>'
  }

  function batchTable(p) {
    const batches = GC.activeBatches(p.id)
    return `<div class="rounded-lg border border-brand-100 bg-white p-3">
      <div class="mb-2 flex items-center justify-between gap-2"><p class="text-sm font-semibold text-slate-900">Active batches</p><p class="text-xs text-slate-500">${fmt.plural(batches.length, 'batch', 'batches')}, sold earliest expiry first</p></div>
      ${batches.length === 0 ? '<p class="text-sm text-slate-500">No active batches for this product.</p>' : `<div class="overflow-x-auto"><table class="w-full min-w-[640px] text-left text-xs">
        <thead class="border-b border-slate-200 text-slate-500"><tr><th class="px-2 py-2 font-semibold">Batch</th><th class="px-2 py-2 font-semibold">Supplier</th><th class="px-2 py-2 font-semibold">Expiry</th><th class="px-2 py-2 font-semibold">Remaining</th><th class="px-2 py-2 font-semibold">Received</th><th class="px-2 py-2 font-semibold">Cost</th><th class="px-2 py-2 font-semibold">Sell</th></tr></thead>
        <tbody class="divide-y divide-slate-100">${batches.map((b) => `<tr><td class="px-2 py-2 font-medium text-slate-900">#${esc(b.batch_number)}${GC.promotionForBatch(b.id) ? ' <span class="badge-status ml-1 bg-brand-50 text-brand-800">Promo</span>' : ''}</td><td class="px-2 py-2 text-slate-600">${esc(GC.supplierName(b.supplier_id) || 'No supplier')}</td><td class="px-2 py-2 text-slate-600">${fmt.expiry(b.expiry)}</td><td class="px-2 py-2 font-semibold text-slate-900">${b.remaining}</td><td class="px-2 py-2 text-slate-600">${b.received}</td><td class="px-2 py-2 text-slate-600">${fmt.money(b.cost)}</td><td class="px-2 py-2 font-semibold text-brand-700">${fmt.money(GC.priceFor(b))}</td></tr>`).join('')}</tbody></table></div>`}
    </div>`
  }

  GC.routes.push({
    title: 'Inventory',
    match: (r) => r.path === '/inventory',
    render: (route, user) => {
      const ui = invUi()
      const isAdmin = GC.roleAtLeast(user.role, 'Admin')
      const products = GC.db.products.filter((p) => p.active)
      const cats = Array.from(new Set(products.map((p) => p.category))).sort()
      const q = ui.q.trim().toLowerCase()
      const list = products
        .filter((p) => (!q || [p.name, GC.genericText(p), p.category, GC.supplierName(p.supplier_id)].some((v) => v && v.toLowerCase().includes(q))) && (!ui.type || p.type === ui.type) && (!ui.cls || p.classification === ui.cls) && (!ui.cat || p.category === ui.cat))
        .sort((a, b) => a.name.localeCompare(b.name))
      const sel = (id, action, value, all, options) => `<select id="${id}" data-change="${action}" class="input-field mt-1 font-normal"><option value="">${all}</option>${options.map((o) => `<option ${o === value ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`
      const price = (p) => { const b = GC.activeBatches(p.id)[0] || p; return { sell: GC.priceFor(b), cost: b.cost ?? p.cost } }

      const row = (p) => {
        const open = ui.open === p.id
        const stock = GC.stockOf(p.id)
        const pr = price(p)
        return `<tr class="hover:bg-slate-50">
            <td class="px-3 py-2 text-sm font-medium text-slate-900">
              <button type="button" data-action="invToggle" data-id="${p.id}" aria-expanded="${open}" class="flex items-center gap-2 text-left font-semibold text-slate-900 hover:text-brand-700"><span aria-hidden="true" class="inline-block w-3 text-xs text-slate-500">${open ? '▾' : '▸'}</span><span>${esc(p.name)}</span></button>
              ${GC.genericText(p) ? `<p class="mt-0.5 text-xs font-normal text-slate-500">${esc(GC.genericText(p))}</p>` : ''}
              ${p.supplier_id ? `<p class="mt-0.5 text-xs font-normal text-slate-500">Supplier: <span class="font-medium text-slate-700">${esc(GC.supplierName(p.supplier_id))}</span></p>` : ''}
            </td>
            <td class="px-3 py-2">${typeBadge(p.type)}${p.rx ? ' <span class="badge-status mt-1 bg-amber-100 text-amber-900">Rx</span>' : ''}</td>
            <td class="px-3 py-2 text-sm text-slate-700">${dash(p.type === 'Medicine' ? p.category : '')}</td>
            <td class="px-3 py-2 text-sm text-slate-700">${dash(p.type === 'Medicine' ? p.classification : '')}</td>
            <td class="px-3 py-2 text-sm text-slate-700">${dash(p.form)}</td>
            <td class="px-3 py-2 text-sm text-slate-700">${dash(p.strength)}</td>
            <td class="px-3 py-2"><span class="block font-bold text-brand-700">${fmt.money(pr.sell)}</span>${user.role !== 'Cashier' ? `<span class="whitespace-nowrap text-[11px] font-medium text-slate-500">Cost: <span class="text-slate-700">${fmt.money(pr.cost)}</span></span>` : ''}</td>
            <td class="px-3 py-2"><span class="badge-status ${stock === 0 ? 'bg-red-100 text-red-800' : stock <= p.reorder ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-800'}">${stock}</span></td>
            <td class="whitespace-nowrap px-3 py-2 text-sm text-slate-700">${GC.nearestExpiry(p.id) ? fmt.expiry(GC.nearestExpiry(p.id)) : 'N/A'}</td>
            <td class="px-3 py-2">${statusOf(p)}</td>
            ${isAdmin ? `<td class="px-3 py-2"><div class="flex items-center justify-end gap-1"><a href="#/medicines/edit/${p.id}" class="rounded px-2 py-1 text-sm font-bold text-brand-800 hover:bg-brand-50">Edit</a><button type="button" data-action="invDelete" data-id="${p.id}" class="rounded px-2 py-1 text-sm font-bold text-red-700 hover:bg-red-50">Delete</button></div></td>` : ''}
          </tr>
          ${open ? `<tr><td colspan="${isAdmin ? 11 : 10}" class="bg-brand-50/40 px-3 py-3">${batchTable(p)}</td></tr>` : ''}`
      }

      const card = (p) => {
        const stock = GC.stockOf(p.id)
        const open = ui.open === p.id
        return `<div class="card p-4">
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0"><p class="font-bold text-slate-900">${esc(p.name)}</p><p class="text-sm text-slate-600">${esc([GC.genericText(p), p.strength !== '-' ? p.strength : '', p.form].filter(Boolean).join(', '))}</p></div>
            <p class="shrink-0 font-bold text-brand-700">${fmt.money(price(p).sell)}</p>
          </div>
          <div class="mt-2 flex flex-wrap items-center gap-2 text-sm">${typeBadge(p.type)}${statusOf(p)}<span class="text-slate-600">${stock} in stock</span><span class="text-slate-600">Expires ${GC.nearestExpiry(p.id) ? fmt.expiry(GC.nearestExpiry(p.id)) : 'N/A'}</span></div>
          <div class="mt-3 flex gap-2"><button type="button" data-action="invToggle" data-id="${p.id}" aria-expanded="${open}" class="btn-secondary flex-1">${open ? 'Hide batches' : 'Show batches'}</button>
            ${isAdmin ? `<a href="#/medicines/edit/${p.id}" class="btn-secondary flex-1">Edit</a><button type="button" data-action="invDelete" data-id="${p.id}" class="btn-secondary flex-1 text-red-700 hover:bg-red-50">Delete</button>` : ''}</div>
          ${open ? `<div class="mt-3">${batchTable(p)}</div>` : ''}
        </div>`
      }

      return `<div>
        <div class="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><h1>Inventory</h1>
          <div class="flex flex-wrap gap-2"><button type="button" data-action="print" class="btn-secondary no-print">Print inventory</button><button type="button" data-action="print" class="btn-secondary no-print">Print count sheet</button></div></div>
        <div class="card mb-4 p-4">
          <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label class="text-xs font-bold text-slate-600">Search<input id="inv-search" type="search" value="${esc(ui.q)}" data-input="invSearch" placeholder="Search medicine, generic, category..." class="input-field mt-1 font-normal"></label>
            <label class="text-xs font-bold text-slate-600">Product type${sel('inv-type', 'invType', ui.type, 'All types', TYPES)}</label>
            <label class="text-xs font-bold text-slate-600">Classification${sel('inv-cls', 'invCls', ui.cls, 'All classifications', ['Branded', 'Generic', 'Other'])}</label>
            <label class="text-xs font-bold text-slate-600">Category${sel('inv-cat', 'invCat', ui.cat, 'All categories', cats)}</label>
          </div>
          <div class="mt-3 flex items-center justify-between text-xs"><span class="text-slate-500">${fmt.plural(list.length, 'result')}</span>${ui.q || ui.type || ui.cls || ui.cat ? '<button type="button" data-action="invClear" class="font-bold text-brand-700 hover:underline">Clear filters</button>' : ''}</div>
        </div>
        <div class="card hidden overflow-x-auto md:block"><table class="w-full min-w-[1000px] text-left">
          <thead class="table-head"><tr><th class="px-3 py-2">Brand</th><th class="px-3 py-2">Type</th><th class="px-3 py-2">Category</th><th class="px-3 py-2">Class</th><th class="px-3 py-2">Form</th><th class="px-3 py-2">Strength / size</th><th class="px-3 py-2">Price</th><th class="px-3 py-2">Stock</th><th class="px-3 py-2">Nearest expiry</th><th class="px-3 py-2">Status</th>${isAdmin ? '<th class="px-3 py-2 text-right">Actions</th>' : ''}</tr></thead>
          <tbody class="divide-y divide-slate-200">${list.length ? list.map(row).join('') : `<tr><td colspan="11" class="px-4 py-8 text-center text-sm text-slate-500">${q ? 'No items match your search.' : 'No items available.'}</td></tr>`}</tbody>
        </table></div>
        <div class="space-y-2 md:hidden">${list.length ? list.map(card).join('') : '<div class="px-4 py-8 text-center text-sm text-slate-500">No items match your search.</div>'}</div>
      </div>`
    },
  })

  actions.invSearch = (el) => { invUi().q = el.value; GC.render() }
  actions.invType = (el) => { invUi().type = el.value; GC.render() }
  actions.invCls = (el) => { invUi().cls = el.value; GC.render() }
  actions.invCat = (el) => { invUi().cat = el.value; GC.render() }
  actions.invClear = () => { GC.ui.inv = null; GC.render() }
  actions.invToggle = (el) => { const ui = invUi(); ui.open = ui.open === Number(el.dataset.id) ? null : Number(el.dataset.id); GC.render() }
  actions.invDelete = (el) => {
    const p = GC.productById(el.dataset.id)
    GC.openModal({
      title: `Delete ${p.name}?`,
      body: '<p>It is removed from Inventory and can no longer be sold. Past sales keep their records, and the deletion is written to the Audit log.</p>',
      confirmLabel: 'Delete product', danger: true,
      onConfirm: () => {
        p.active = false
        GC.addAudit('DELETE', p.name, [['Stock', GC.stockOf(p.id), ''], ['Selling price', p.price, '']])
        GC.save()
        GC.ui.modal = null
        GC.flash(`${p.name} was deleted.`)
        GC.render()
      },
    })
  }

  // ---- Products (app/medicines/page.tsx) ---------------------------------------------
  GC.routes.push({
    title: 'Products',
    match: (r) => r.path === '/medicines',
    render: (route, user) => {
      const canManage = GC.roleAtLeast(user.role, 'Pharmacist')
      return `<div>
        <div class="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div><h1>Products</h1></div>
          ${canManage ? '<div class="flex flex-col gap-2 sm:flex-row"><a href="#/medicines/add" class="btn-primary">Add product</a><a href="#/medicines/add-batch" class="btn-secondary">Add batch</a></div>' : ''}</div>
        ${canManage ? '' : '<div class="card mb-4 p-4 text-sm text-slate-700">Only a Pharmacist, Manager or Admin can add products. Log out and pick another demo account to try it.</div>'}
        <div class="grid gap-4 md:grid-cols-2">
          <section class="card p-5"><h2>A product the store has never sold</h2><p class="mt-1 text-slate-600">Use <strong>Add product</strong>. Enter its name, generic name, form and strength, then the first delivery's prices, quantity and expiry date.</p></section>
          <section class="card p-5"><h2>A new delivery of something you already sell</h2><p class="mt-1 text-slate-600">Use <strong>Add batch</strong>. Each delivery keeps its own expiry date and prices, and the earliest-expiring stock is sold first.</p></section>
        </div>
        <p class="mt-4 text-sm text-slate-500">To look up stock and prices, use <a href="#/inventory" class="font-bold text-brand-700 underline underline-offset-4">Inventory</a>.</p>
      </div>`
    },
  })

  // ---- Add / Edit product (app/medicines/MedicineForm.tsx) -----------------------------
  const CATEGORIES = ['Pain Reliever', 'Antibiotic', 'Antihistamine', 'Cold & Cough', 'Fever Reducer', 'Antacid', 'Laxative', 'Vitamins & Supplements', 'Antibiotic Ointment', 'Decongestant', 'Sleep Aid', 'Digestive', 'Allergy']
  const FORMS = ['Tablet', 'Capsule', 'Syrup', 'Suspension', 'Injection', 'Cream', 'Drops', 'Powder', 'Liquid', 'Spray', 'Lotion']
  const strengthOptions = (form) => {
    if (['Syrup', 'Suspension', 'Liquid', 'Drops'].includes(form)) return ['30mL', '60mL', '100mL', '120mL', '250mL', '500mL', '1L']
    if (['Cream', 'Lotion', 'Spray'].includes(form)) return ['15g', '30g', '50g', '100g', '120g', '200g', '30mL', '60mL']
    if (form === 'Injection') return ['1mL', '2mL', '5mL', '10mL']
    if (form === 'Powder') return ['1g', '5g', '10g', '25g', '50g', '100g']
    return ['250mg', '500mg', '1000mg', '100mg', '200mg', '2.5mg', '10mg', '25mg', '50mg', '1g', '5g']
  }

  function blankForm() {
    return { type: 'Medicine', name: '', generics: [], genericInput: '', supplier: '', classification: 'Generic', category: 'Pain Reliever', categoryOther: '', form: 'Tablet', formOther: '', strength: '500mg', strengthOther: '', cost: '', wholesaler: '', reseller: '', price: '', stock: '', reorder: '10', expiry: GC.dayKey(Date.now() + 365 * DAY), noExpiry: false, rx: false, error: '' }
  }
  function formFromProduct(p) {
    const b = GC.activeBatches(p.id)[0] || {}
    const isMed = p.type === 'Medicine'
    return {
      ...blankForm(), id: p.id, type: p.type, name: p.name, generics: [...(p.generic_names || [])], supplier: GC.supplierName(p.supplier_id), classification: p.classification,
      category: CATEGORIES.includes(p.category) ? p.category : 'OTHER', categoryOther: CATEGORIES.includes(p.category) ? '' : p.category,
      form: FORMS.includes(p.form) ? p.form : 'OTHER', formOther: FORMS.includes(p.form) ? '' : p.form,
      strength: isMed && strengthOptions(p.form).includes(p.strength) ? p.strength : 'OTHER', strengthOther: isMed && strengthOptions(p.form).includes(p.strength) ? '' : p.strength,
      cost: String(b.cost ?? p.cost), wholesaler: String(b.wholesaler ?? p.wholesaler), reseller: String(b.reseller ?? p.reseller), price: String(b.price ?? p.price), stock: String(GC.stockOf(p.id)), reorder: String(p.reorder), rx: p.rx,
    }
  }

  const step = (n, title, sub, body, tint = '') => `<section class="rounded-lg border ${tint ? 'border-brand-100 bg-brand-50/40' : 'border-slate-200 bg-white'} p-4 sm:p-5">
    <p class="text-xs font-semibold text-brand-700">Step ${n}</p><h2 class="mt-1 text-lg font-semibold text-slate-900">${title}</h2><p class="mt-1 text-sm text-slate-600">${sub}</p><div class="mt-4">${body}</div></section>`
  const field = (label, html, hint = '') => `<div><label class="mb-1 block text-sm font-medium text-slate-700">${label}</label>${html}${hint ? `<p class="mt-1 text-xs text-slate-500">${hint}</p>` : ''}</div>`
  const input = (key, value, attrs = '') => `<input id="pf-${key}" data-input="pfField" data-key="${key}" value="${esc(value)}" class="input-field" ${attrs}>`
  const select = (key, value, options, extra = []) => `<select id="pf-${key}" data-change="pfSelect" data-key="${key}" class="input-field">${options.map((o) => `<option ${o === value ? 'selected' : ''}>${esc(o)}</option>`).join('')}${extra.map(([v, l]) => `<option value="${v}" ${v === value ? 'selected' : ''}>${l}</option>`).join('')}</select>`

  function productForm(user, editing) {
    const ui = GC.ui.pf
    const isMed = ui.type === 'Medicine'
    const formValue = ui.form === 'OTHER' ? ui.formOther : ui.form
    const s1 = step(1, 'Choose the product type', 'Choose where this product belongs. Medicine includes the complete clinical details.',
      `<div class="grid grid-cols-2 gap-2 sm:grid-cols-4">${TYPES.map((t) => `<label class="flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2.5 text-sm ${ui.type === t ? 'border-brand-600 bg-white font-bold text-slate-900' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'}"><input type="radio" name="pf-type" value="${t}" data-change="pfType" ${ui.type === t ? 'checked' : ''} class="accent-brand-600">${t}</label>`).join('')}</div>`, 'tint')
    const s2 = step(2, 'Basic details', 'Keep the name simple so staff can find it quickly later.', `<div class="grid grid-cols-1 gap-4 md:grid-cols-2">
      ${field('Product name *', input('name', ui.name, `placeholder="${isMed ? 'e.g. Biogesic, Tempra' : 'Enter product name'}"`))}
      <div><label class="mb-1 block text-sm font-medium text-slate-700">Generic name${isMed ? ' *' : ''}</label>
        <div class="flex gap-2"><input id="pf-genericInput" data-input="pfField" data-key="genericInput" value="${esc(ui.genericInput)}" placeholder="Add generic name and press Add" class="input-field"><button type="button" data-action="pfAddGeneric" class="btn-primary shrink-0">Add</button></div>
        <div class="mt-2 flex flex-wrap gap-2">${ui.generics.length ? ui.generics.map((g, i) => `<span class="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-sm text-slate-800">${esc(g)}<button type="button" data-action="pfRemoveGeneric" data-index="${i}" class="font-bold text-red-600" aria-label="Remove ${esc(g)}">×</button></span>`).join('') : '<p class="text-sm text-slate-500">No generic names added yet.</p>'}</div></div>
      ${field('Supplier (optional)', input('supplier', ui.supplier, 'placeholder="e.g. ABC Pharma, XYZ Distributors" list="pf-suppliers"') + `<datalist id="pf-suppliers">${GC.db.suppliers.map((s) => `<option value="${esc(s.name)}">`).join('')}</datalist>`, 'Type where you buy this from')}
    </div>`)
    const s3 = isMed
      ? step(3, 'Medicine classification', 'How is this medicine categorized?', `<div class="grid grid-cols-1 gap-4 md:grid-cols-2">
          ${field('Classification *', select('classification', ui.classification, ['Generic', 'Branded']))}
          ${field('Category *', select('category', ui.category, CATEGORIES, [['OTHER', 'Other (specify below)']]) + (ui.category === 'OTHER' ? `<div class="mt-2">${input('categoryOther', ui.categoryOther, 'placeholder="Enter category"')}</div>` : ''))}
          ${field('Dosage form *', select('form', ui.form, FORMS, [['OTHER', 'Other (specify below)']]) + (ui.form === 'OTHER' ? `<div class="mt-2">${input('formOther', ui.formOther, 'placeholder="e.g. Lotion, Spray"')}</div>` : ''))}
          ${field('Strength / size *', select('strength', ui.strength, strengthOptions(formValue), [['OTHER', 'Other (specify below)']]) + (ui.strength === 'OTHER' ? `<div class="mt-2">${input('strengthOther', ui.strengthOther, 'placeholder="e.g. 375mg"')}</div>` : ''))}
        </div>`)
      : step(3, 'Size', 'Size, volume or count, as written on the pack.', `<div class="grid grid-cols-1 gap-4 md:grid-cols-2">${field('Strength / size *', input('strengthOther', ui.strengthOther, 'placeholder="e.g. 75mL, 150g, 2%, small, box of 10"'))}${field('Form', input('formOther', ui.formOther, 'placeholder="e.g. Piece, Bottle, Jar"'))}</div>`)
    const money = (key, label, ph, hint) => field(label, input(key, ui[key], `type="number" inputmode="decimal" min="0" step="0.01" placeholder="${ph}"`), hint)
    const s4 = step(4, 'Pricing and stock', 'These are the fields staff usually enter every time.', `<div class="grid grid-cols-1 gap-4 md:grid-cols-2">
      ${money('cost', 'Cost price (₱)', 'Cost from supplier', 'Optional, for profit reports')}${money('wholesaler', 'Wholesaler price (₱)', 'Price for wholesaler')}
      ${money('reseller', 'Reseller price (₱)', 'Price for reseller')}${money('price', 'Selling price (₱) *', 'Price to customer')}
      ${field('Quantity in stock *', input('stock', ui.stock, `type="number" inputmode="numeric" min="0" placeholder="Current stock" ${editing ? 'disabled' : ''}`), editing ? 'Change stock from Stock adjustment or Add batch.' : '')}
      ${field('Reorder level *', input('reorder', ui.reorder, 'type="number" inputmode="numeric" min="0" placeholder="Alert when stock drops below"'), "You'll be alerted to reorder")}
      ${editing ? '' : `<div class="md:col-span-2">${field('Expiry date *', `<input id="pf-expiry" type="date" data-input="pfField" data-key="expiry" value="${ui.expiry}" ${ui.noExpiry ? 'disabled' : ''} class="input-field">`)}
        <label class="mt-2 flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" data-change="pfNoExpiry" ${ui.noExpiry ? 'checked' : ''} class="h-4 w-4 accent-brand-600">No expiry</label></div>`}
    </div>`)
    const s5 = isMed ? step(5, 'Prescription requirement', 'Does this medicine require a prescription?', `<div class="grid grid-cols-1 gap-2 md:grid-cols-2">
      ${[[false, 'No prescription needed'], [true, 'Requires prescription']].map(([v, l]) => `<label class="flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2.5 text-sm ${ui.rx === v ? 'border-brand-600 font-bold' : 'border-slate-200'}"><input type="radio" name="pf-rx" value="${v}" data-change="pfRx" ${ui.rx === v ? 'checked' : ''} class="accent-brand-600">${l}</label>`).join('')}
    </div><p class="mt-2 text-sm text-slate-500">At checkout, prescription items show a reminder to check the customer's reseta.</p>`) : ''

    return `<div>
      <div class="mb-4"><h1>${editing ? 'Edit product' : 'Add product'}</h1></div>
      <form class="card space-y-4 p-3 sm:p-5" data-submit="pfSave" novalidate>
        ${s1}${s2}${s3}${s4}${s5}
        ${ui.error ? `<p role="alert" class="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm font-bold text-red-800">${esc(ui.error)}</p>` : ''}
        <div class="flex flex-col gap-2 sm:flex-row"><button type="submit" class="btn-primary py-3 text-base">${editing ? 'Save changes' : 'Add product'}</button><a href="#/${editing ? 'inventory' : 'medicines'}" class="btn-secondary py-3 text-base">Cancel</a></div>
      </form>
    </div>`
  }

  GC.routes.push({
    title: 'Add product', min: 'Pharmacist',
    match: (r) => r.path === '/medicines/add',
    render: (route, user) => { if (!GC.ui.pf || GC.ui.pf.id) GC.ui.pf = blankForm(); return productForm(user, false) },
  })
  GC.routes.push({
    title: 'Edit product', min: 'Admin',
    match: (r) => r.parts[0] === 'medicines' && r.parts[1] === 'edit',
    render: (route, user) => {
      const p = GC.productById(route.parts[2])
      if (!p || !p.active) return '<div class="card p-8 text-center text-slate-500">Product not found.</div>'
      if (!GC.ui.pf || GC.ui.pf.id !== p.id) GC.ui.pf = formFromProduct(p)
      return productForm(user, true)
    },
  })

  actions.pfField = (el) => { GC.ui.pf[el.dataset.key] = el.value }
  actions.pfSelect = (el) => {
    const ui = GC.ui.pf
    ui[el.dataset.key] = el.value
    if (el.dataset.key === 'form') ui.strength = el.value === 'OTHER' ? 'OTHER' : strengthOptions(el.value)[0]
    GC.render()
  }
  actions.pfType = (el) => { GC.ui.pf.type = el.value; GC.render() }
  actions.pfRx = (el) => { GC.ui.pf.rx = el.value === 'true'; GC.render() }
  actions.pfNoExpiry = (el) => { GC.ui.pf.noExpiry = el.checked; GC.render() }
  actions.pfAddGeneric = () => {
    const ui = GC.ui.pf
    const name = ui.genericInput.trim()
    if (name && !ui.generics.some((g) => g.toLowerCase() === name.toLowerCase())) ui.generics.push(name)
    ui.genericInput = ''
    GC.ui.focusAfterRender = 'pf-genericInput'
    GC.render()
  }
  actions.pfRemoveGeneric = (el) => { GC.ui.pf.generics.splice(Number(el.dataset.index), 1); GC.render() }

  function supplierIdFor(name) {
    const n = name.trim()
    if (!n) return null
    let s = GC.db.suppliers.find((x) => x.name.toLowerCase() === n.toLowerCase())
    if (!s) { s = { id: GC.nextId('supplier'), name: n }; GC.db.suppliers.push(s) }
    return s.id
  }

  actions.pfSave = () => {
    const ui = GC.ui.pf
    const editing = !!ui.id
    if (ui.genericInput.trim()) actions.pfAddGeneric()
    const isMed = ui.type === 'Medicine'
    const strength = (isMed && ui.strength !== 'OTHER' ? ui.strength : ui.strengthOther).trim()
    const form = (isMed ? (ui.form === 'OTHER' ? ui.formOther : ui.form) : ui.formOther || 'Piece').trim()
    const category = isMed ? (ui.category === 'OTHER' ? ui.categoryOther : ui.category).trim() : ui.type
    const price = parseFloat(ui.price)
    const stock = parseInt(ui.stock, 10)
    const reorder = parseInt(ui.reorder, 10)
    const missing = []
    if (!ui.name.trim()) missing.push('a product name')
    if (isMed && ui.generics.length === 0) missing.push('at least one generic name')
    if (!strength) missing.push('the strength or size')
    if (!category) missing.push('a category')
    if (!form) missing.push('the dosage form')
    if (!(price > 0)) missing.push('a selling price above zero')
    if (!editing && !(stock >= 0)) missing.push('the quantity in stock')
    if (!(reorder >= 0)) missing.push('a reorder level')
    if (!editing && !ui.noExpiry && !ui.expiry) missing.push('an expiry date')
    if (missing.length) { ui.error = `Please enter ${missing.join(', ')}.`; return GC.render() }
    if (!editing && !ui.noExpiry && new Date(ui.expiry + 'T00:00:00') < GC.startOfDay()) { ui.error = 'That expiry date has already passed.'; return GC.render() }
    const duplicate = GC.db.products.find((p) => p.active && p.id !== ui.id && p.name.toLowerCase() === ui.name.trim().toLowerCase() && p.strength.toLowerCase() === strength.toLowerCase())
    if (duplicate) { ui.error = `${duplicate.name} ${duplicate.strength} is already in Inventory. Use Add batch for a new delivery.`; return GC.render() }

    const prices = { cost: parseFloat(ui.cost) || 0, price: round2(price), reseller: round2(parseFloat(ui.reseller) || price), wholesaler: round2(parseFloat(ui.wholesaler) || price) }
    const fields = { name: ui.name.trim(), generic_names: [...ui.generics], form, strength, category, classification: isMed ? ui.classification : 'Other', type: ui.type, reorder, rx: isMed && ui.rx, supplier_id: supplierIdFor(ui.supplier) }

    if (editing) {
      const p = GC.productById(ui.id)
      const changes = []
      const label = { name: 'Name', strength: 'Strength', category: 'Category', reorder: 'Reorder level', price: 'Selling price', reseller: 'Reseller price', wholesaler: 'Wholesaler price', cost: 'Cost price' }
      const current = { ...p, ...(GC.activeBatches(p.id)[0] || {}) }
      for (const key of Object.keys(label)) {
        const next = key in prices ? prices[key] : fields[key]
        if (String(current[key]) !== String(next)) changes.push([label[key], current[key], next])
      }
      Object.assign(p, fields, prices)
      for (const b of GC.activeBatches(p.id)) Object.assign(b, { price: prices.price, reseller: prices.reseller, wholesaler: prices.wholesaler, cost: prices.cost })
      if (changes.length) GC.addAudit('EDIT', p.name, changes)
      GC.save()
      GC.ui.pf = null
      GC.flash(`${p.name} saved.`)
      return GC.go('#/inventory')
    }

    const p = { id: GC.nextId('product'), ...fields, ...prices, active: true }
    GC.db.products.push(p)
    GC.db.batches.push({ id: GC.nextId('batch'), product_id: p.id, batch_number: `L${2400 + GC.db.next.batch}`, expiry: ui.noExpiry ? new Date('9999-12-31T00:00:00').toISOString() : new Date(ui.expiry + 'T00:00:00').toISOString(), supplier_id: p.supplier_id, ...prices, received: stock, remaining: stock, active: true, date_received: new Date().toISOString(), notes: 'First delivery' })
    GC.addAudit('ADD', p.name, [['Stock', '', stock], ['Selling price', '', fmt.money(prices.price)]])
    GC.save()
    GC.ui.pf = null
    GC.ui.inv = { q: p.name, type: '', cls: '', cat: '', open: p.id }
    GC.flash(`${p.name} was added. You can sell it on the Point of Sale now.`)
    GC.go('#/inventory')
  }

  // ---- Add batch (app/medicines/add-batch) -----------------------------------------
  GC.routes.push({
    title: 'Add batch', min: 'Pharmacist',
    match: (r) => r.path === '/medicines/add-batch',
    render: () => {
      const ui = GC.ui.ab || (GC.ui.ab = { product: '', qty: '', expiry: GC.dayKey(Date.now() + 365 * DAY), supplier: '', cost: '', price: '', reseller: '', wholesaler: '', error: '' })
      const products = GC.db.products.filter((p) => p.active).sort((a, b) => a.name.localeCompare(b.name))
      const p = GC.productById(ui.product)
      const latest = p ? GC.activeBatches(p.id).slice(-1)[0] || p : null
      const inp = (key, label, attrs = '') => `<label class="block text-sm font-medium text-slate-700">${label}<input id="ab-${key}" data-input="abField" data-key="${key}" value="${esc(ui[key])}" class="input-field mt-1" ${attrs}></label>`
      return `<div>
        <div class="mb-4"><h1>Add batch</h1><p class="mt-1 text-slate-600">Record a new delivery of a product the store already sells.</p></div>
        <form class="card space-y-4 p-4 sm:p-5" data-submit="abSave" novalidate>
          <label class="block text-sm font-medium text-slate-700">Product *<select id="ab-product" data-change="abProduct" class="input-field mt-1"><option value="">Choose a product</option>${products.map((x) => `<option value="${x.id}" ${String(x.id) === String(ui.product) ? 'selected' : ''}>${esc(x.name)} ${esc(x.strength !== '-' ? x.strength : '')}, ${GC.stockOf(x.id)} in stock</option>`).join('')}</select></label>
          ${p ? `<p class="rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-600">Last delivery: ${fmt.money(latest.price)} selling price, ${fmt.money(latest.cost)} cost. Leave prices blank to keep them.</p>` : ''}
          <div class="grid gap-4 md:grid-cols-2">
            ${inp('qty', 'Quantity received *', 'type="number" inputmode="numeric" min="1"')}
            ${inp('expiry', 'Expiry date *', 'type="date"')}
            ${inp('supplier', 'Supplier', 'list="ab-suppliers"')}<datalist id="ab-suppliers">${GC.db.suppliers.map((s) => `<option value="${esc(s.name)}">`).join('')}</datalist>
            ${inp('cost', 'Cost price (₱)', 'type="number" inputmode="decimal" min="0" step="0.01"')}
            ${inp('price', 'Selling price (₱)', 'type="number" inputmode="decimal" min="0" step="0.01"')}
            ${inp('reseller', 'Reseller price (₱)', 'type="number" inputmode="decimal" min="0" step="0.01"')}
            ${inp('wholesaler', 'Wholesaler price (₱)', 'type="number" inputmode="decimal" min="0" step="0.01"')}
          </div>
          ${ui.error ? `<p role="alert" class="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm font-bold text-red-800">${esc(ui.error)}</p>` : ''}
          <div class="flex gap-2"><button type="submit" class="btn-primary">Add batch</button><a href="#/medicines" class="btn-secondary">Cancel</a></div>
        </form>
      </div>`
    },
  })
  actions.abField = (el) => { GC.ui.ab[el.dataset.key] = el.value }
  actions.abProduct = (el) => { GC.ui.ab.product = el.value; GC.render() }
  actions.abSave = () => {
    const ui = GC.ui.ab
    const p = GC.productById(ui.product)
    const qty = parseInt(ui.qty, 10)
    if (!p || !(qty > 0) || !ui.expiry) { ui.error = 'Choose a product and enter the quantity received and expiry date.'; return GC.render() }
    if (new Date(ui.expiry + 'T00:00:00') < GC.startOfDay()) { ui.error = 'That expiry date has already passed.'; return GC.render() }
    const last = GC.activeBatches(p.id).slice(-1)[0] || p
    const num = (v, fallback) => (v === '' ? fallback : round2(parseFloat(v) || 0))
    const b = { id: GC.nextId('batch'), product_id: p.id, batch_number: `L${2400 + GC.db.next.batch}`, expiry: new Date(ui.expiry + 'T00:00:00').toISOString(), supplier_id: supplierIdFor(ui.supplier) || p.supplier_id, cost: num(ui.cost, last.cost), price: num(ui.price, last.price), reseller: num(ui.reseller, last.reseller), wholesaler: num(ui.wholesaler, last.wholesaler), received: qty, remaining: qty, active: true, date_received: new Date().toISOString(), notes: '' }
    GC.db.batches.push(b)
    GC.addAudit('ADD', p.name, [['Batch', '', `#${b.batch_number}`], ['Quantity', '', qty], ['Expiry', '', fmt.date(b.expiry)]])
    GC.save()
    GC.ui.ab = null
    GC.ui.inv = { q: p.name, type: '', cls: '', cat: '', open: p.id }
    GC.flash(`Batch #${b.batch_number} added to ${p.name}.`)
    GC.go('#/inventory')
  }

  // ---- Stock adjustment (app/stock-adjustments/page.tsx) -------------------------------
  const REASONS = ['Physical count', 'Damaged', 'Expired or removed', 'Returned to supplier', 'Found stock', 'Other']
  const adjUi = () => GC.ui.adj || (GC.ui.adj = { product: '', batch: '', type: 'set', qty: '', reason: 'Physical count', notes: '', error: '' })

  function adjPreview(ui) {
    const b = GC.db.batches.find((x) => x.id === Number(ui.batch))
    if (!b) return null
    const q = parseInt(ui.qty, 10)
    const after = !Number.isFinite(q) ? b.remaining : ui.type === 'set' ? q : ui.type === 'remove' ? b.remaining - q : b.remaining + q
    const stock = GC.stockOf(b.product_id)
    return { b, after, stock, stockAfter: stock - b.remaining + after }
  }

  GC.routes.push({
    title: 'Stock adjustment', min: 'Manager',
    match: (r) => r.path === '/stock-adjustments',
    render: () => {
      const ui = adjUi()
      const products = GC.db.products.filter((p) => p.active).sort((a, b) => a.name.localeCompare(b.name))
      const batches = ui.product ? GC.activeBatches(Number(ui.product)) : []
      const pv = adjPreview(ui)
      const recent = GC.db.adjustments.slice().sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 12)
      return `<div class="space-y-4">
        <div class="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"><div><h1>Stock adjustment</h1><p class="mt-1 text-slate-600">Correct a batch when the shelf count differs from the system, or remove damaged or expired stock.</p></div><button type="button" data-action="print" class="btn-secondary no-print">Print adjustments</button></div>
        <div class="grid items-start gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <form class="card space-y-4 p-4" data-submit="adjSave" novalidate>
            <label class="block text-sm font-bold text-slate-700">Product<select id="adj-product" data-change="adjProduct" class="input-field mt-1 font-normal"><option value="">Choose a product</option>${products.map((p) => `<option value="${p.id}" ${String(p.id) === ui.product ? 'selected' : ''}>${esc(p.name)}, ${GC.stockOf(p.id)} in stock</option>`).join('')}</select></label>
            <label class="block text-sm font-bold text-slate-700">Batch<select id="adj-batch" data-change="adjBatch" class="input-field mt-1 font-normal" ${batches.length ? '' : 'disabled'}><option value="">${ui.product ? 'Choose a batch' : 'Choose a product first'}</option>${batches.map((b) => `<option value="${b.id}" ${String(b.id) === ui.batch ? 'selected' : ''}>#${esc(b.batch_number)}, ${b.remaining} of ${b.received} left, expires ${fmt.expiry(b.expiry)}</option>`).join('')}</select></label>
            <div class="grid gap-4 sm:grid-cols-2">
              <label class="block text-sm font-bold text-slate-700">Adjustment type<select id="adj-type" data-change="adjType" class="input-field mt-1 font-normal">${[['set', 'Set counted quantity'], ['remove', 'Remove stock'], ['add', 'Add stock']].map(([v, l]) => `<option value="${v}" ${ui.type === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
              <label class="block text-sm font-bold text-slate-700">${ui.type === 'set' ? 'Counted quantity' : 'Quantity'}<input id="adj-qty" type="number" inputmode="numeric" min="0" value="${esc(ui.qty)}" data-input="adjQty" class="input-field mt-1 font-normal"></label>
            </div>
            <label class="block text-sm font-bold text-slate-700">Reason<select id="adj-reason" data-change="adjReason" class="input-field mt-1 font-normal">${REASONS.map((r) => `<option ${ui.reason === r ? 'selected' : ''}>${r}</option>`).join('')}</select></label>
            <label class="block text-sm font-bold text-slate-700">Notes<textarea id="adj-notes" rows="3" data-input="adjNotes" placeholder="Optional details" class="input-field mt-1 font-normal">${esc(ui.notes)}</textarea></label>
            <div class="grid gap-3 rounded-md border border-slate-200 bg-slate-50 p-3 text-sm sm:grid-cols-3">
              <div><p class="text-xs font-semibold text-slate-500">Batch count</p><p class="mt-1 font-bold">${pv ? `${pv.b.remaining} → ${pv.after}` : '—'}</p></div>
              <div><p class="text-xs font-semibold text-slate-500">Product stock</p><p class="mt-1 font-bold">${pv ? `${pv.stock} → ${pv.stockAfter}` : '—'}</p></div>
              <div><p class="text-xs font-semibold text-slate-500">Received</p><p class="mt-1 font-bold">${pv ? pv.b.received : '—'}</p></div>
            </div>
            ${ui.error ? `<p role="alert" class="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm font-bold text-red-800">${esc(ui.error)}</p>` : ''}
            <div class="flex justify-end gap-2"><button type="button" data-action="adjReset" class="btn-secondary">Reset</button><button type="submit" class="btn-primary">Save adjustment</button></div>
          </form>
          <section class="card overflow-hidden">
            <h2 class="border-b border-slate-200 px-4 py-3 text-base font-semibold text-slate-900">Recent adjustments</h2>
            ${recent.length === 0 ? '<p class="px-4 py-6 text-center text-sm text-slate-500">No adjustments yet.</p>' : `<ul class="divide-y divide-slate-200">${recent.map((a) => {
              const p = GC.productById(a.product_id)
              const b = GC.db.batches.find((x) => x.id === a.batch_id)
              const change = a.after_batch - a.before_batch
              return `<li class="px-4 py-3 text-sm"><div class="flex items-start justify-between gap-2"><div><p class="font-bold text-slate-900">${esc(p ? p.name : 'Deleted product')}</p><p class="text-xs text-slate-500">Batch #${esc(b ? b.batch_number : '')}</p></div><span class="badge-status ${change < 0 ? 'bg-red-100 text-red-800' : 'bg-brand-50 text-brand-800'}">${change > 0 ? '+' : ''}${change}</span></div>
                <p class="mt-1 text-xs text-slate-600">Batch ${a.before_batch} → ${a.after_batch}, product stock ${a.before_stock} → ${a.after_stock}</p>
                <p class="mt-1 text-xs text-slate-600">Reason: ${esc(a.reason)}${a.notes ? `. ${esc(a.notes)}` : ''}</p><p class="mt-1 text-xs text-slate-500">${fmt.dateTime(a.date)} by ${esc(a.user)}</p></li>`
            }).join('')}</ul>`}
          </section>
        </div>
      </div>`
    },
  })
  actions.adjProduct = (el) => { Object.assign(adjUi(), { product: el.value, batch: '', error: '' }); const b = GC.activeBatches(Number(el.value)); if (b.length === 1) adjUi().batch = String(b[0].id); GC.render() }
  actions.adjBatch = (el) => { adjUi().batch = el.value; GC.render() }
  actions.adjType = (el) => { adjUi().type = el.value; GC.render() }
  actions.adjQty = (el) => { adjUi().qty = el.value; GC.render() }
  actions.adjReason = (el) => { adjUi().reason = el.value }
  actions.adjNotes = (el) => { adjUi().notes = el.value }
  actions.adjReset = () => { GC.ui.adj = null; GC.render() }
  actions.adjSave = () => {
    const ui = adjUi()
    const pv = adjPreview(ui)
    const q = parseInt(ui.qty, 10)
    if (!pv || !Number.isFinite(q) || q < 0) { ui.error = 'Choose a product and batch, and enter a quantity.'; return GC.render() }
    if (pv.after < 0) { ui.error = `This batch only has ${pv.b.remaining} left.`; return GC.render() }
    if (pv.after === pv.b.remaining) { ui.error = 'That would not change the stock.'; return GC.render() }
    const p = GC.productById(pv.b.product_id)
    GC.db.adjustments.push({ id: GC.nextId('adjustment'), date: new Date().toISOString(), product_id: p.id, batch_id: pv.b.id, type: ui.type, qty: q, before_batch: pv.b.remaining, after_batch: pv.after, before_stock: pv.stock, after_stock: pv.stockAfter, reason: ui.reason, notes: ui.notes.trim(), user: GC.currentUser().name })
    GC.addAudit('STOCK', p.name, [['Batch', `#${pv.b.batch_number}`, ''], ['Stock', pv.stock, pv.stockAfter], ['Reason', '', ui.reason]])
    pv.b.remaining = pv.after
    if (pv.after > pv.b.received) pv.b.received = pv.after
    GC.save()
    GC.ui.adj = null
    GC.flash(`${p.name} stock is now ${pv.stockAfter}.`)
    GC.render()
  }

  // ---- Promotions (app/promotions/page.tsx) ---------------------------------------------
  const promoUi = () => GC.ui.promo || (GC.ui.promo = { name: '', type: 'percent', value: '20', start: GC.dayKey(new Date()), end: GC.dayKey(Date.now() + 30 * DAY), cutoff: GC.dayKey(Date.now() + 90 * DAY), selected: [], error: '' })

  GC.routes.push({
    title: 'Promotions', min: 'Admin',
    match: (r) => r.path === '/promotions',
    render: () => {
      const ui = promoUi()
      const cutoff = new Date(ui.cutoff + 'T23:59:59')
      const now = new Date()
      const candidates = GC.db.batches.filter((b) => b.active && b.remaining > 0 && new Date(b.expiry) >= GC.startOfDay(now) && new Date(b.expiry) <= cutoff && GC.productById(b.product_id)?.active).sort((a, b) => new Date(a.expiry) - new Date(b.expiry))
      const status = (p) => (GC.isPromotionActive(p) ? '<span class="badge-status bg-brand-50 text-brand-800">Active</span>' : new Date(p.start) > now ? '<span class="badge-status bg-sky-50 text-sky-800">Scheduled</span>' : '<span class="badge-status bg-slate-100 text-slate-700">Ended</span>')
      const inp = (key, label, attrs) => `<label class="block text-sm font-bold text-slate-700">${label}<input id="promo-${key}" data-input="promoField" data-key="${key}" value="${esc(ui[key])}" class="input-field mt-1 font-normal" ${attrs}></label>`
      return `<div class="space-y-4">
        <div class="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"><div><h1>Promotions</h1><p class="mt-1 text-slate-600">Discount specific batches, usually stock that expires soon. Other batches keep their normal price.</p></div><button type="button" data-action="print" class="btn-secondary no-print">Print promotions</button></div>
        <div class="grid items-start gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <form class="card space-y-4 p-4 sm:p-5" data-submit="promoSave" novalidate>
            ${inp('name', 'Promotion name', 'placeholder="e.g. Near-expiry sale for Amoxicillin"')}
            <div class="grid gap-4 sm:grid-cols-2">
              <label class="block text-sm font-bold text-slate-700">Type<select id="promo-type" data-change="promoType" class="input-field mt-1 font-normal"><option value="percent" ${ui.type === 'percent' ? 'selected' : ''}>Percent discount</option><option value="fixed" ${ui.type === 'fixed' ? 'selected' : ''}>Amount off (₱)</option></select></label>
              ${inp('value', ui.type === 'percent' ? 'Discount %' : 'Amount off (₱)', 'type="number" inputmode="decimal" min="0" step="0.01"')}
              ${inp('start', 'Start date', 'type="date"')}${inp('end', 'End date', 'type="date"')}
            </div>
            <div><label class="block text-sm font-bold text-slate-700">Expiry cutoff date<input id="promo-cutoff" type="date" value="${ui.cutoff}" data-change="promoCutoff" class="input-field mt-1 font-normal"></label><p class="mt-1 text-xs text-slate-500">Batches expiring from today through this date can be selected below.</p></div>
            <fieldset><legend class="text-sm font-bold text-slate-700">Target batches</legend>
              ${candidates.length === 0 ? '<p class="mt-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-600">No batches expire before the cutoff date.</p>'
                : `<ul class="mt-2 max-h-72 divide-y divide-slate-200 overflow-y-auto rounded-md border border-slate-200">${candidates.map((b) => {
                    const p = GC.productById(b.product_id)
                    return `<li><label class="flex cursor-pointer items-start gap-3 px-3 py-2 text-sm hover:bg-slate-50"><input type="checkbox" data-change="promoPick" value="${b.id}" ${ui.selected.includes(b.id) ? 'checked' : ''} class="mt-1 h-4 w-4 accent-brand-600"><span><span class="font-bold text-slate-900">${esc(p.name)}</span><span class="block text-xs text-slate-500">Batch #${esc(b.batch_number)}, expires ${fmt.date(b.expiry)}, ${b.remaining} left, SRP ${fmt.money(b.price)}</span></span></label></li>`
                  }).join('')}</ul>`}
            </fieldset>
            ${ui.error ? `<p role="alert" class="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm font-bold text-red-800">${esc(ui.error)}</p>` : ''}
            <button type="submit" class="btn-primary">Create promotion</button>
          </form>
          <div class="space-y-4">
            <section class="card p-4"><h2 class="text-base font-semibold text-slate-900">Selected batches</h2><p class="mt-1 text-sm text-slate-600">${fmt.plural(ui.selected.length, 'batch', 'batches')} selected.</p></section>
            <section class="card p-4"><h2 class="text-base font-semibold text-slate-900">Promotions</h2>
              ${GC.db.promotions.length === 0 ? '<p class="mt-2 text-sm text-slate-500">No promotions yet.</p>' : `<div class="mt-3 space-y-3">${GC.db.promotions.slice().reverse().map((p) => `<div class="rounded-lg border border-slate-200 p-3">
                <div class="flex items-start justify-between gap-2"><div><p class="font-bold text-slate-900">${esc(p.name)}</p><p class="text-xs text-slate-500">${GC.promoLabel(p)}, ${fmt.date(p.start)} to ${fmt.date(p.end)}</p></div>${status(p)}</div>
                <p class="mt-2 text-xs text-slate-500">${fmt.plural(p.targets.length, 'batch', 'batches')} targeted</p>
                <ul class="mt-1 space-y-1">${p.targets.map((id) => { const b = GC.db.batches.find((x) => x.id === id); const prod = b && GC.productById(b.product_id); return b ? `<li class="flex items-center justify-between gap-2 rounded-md bg-slate-50 px-2 py-1.5 text-xs"><span><span class="font-bold">Batch #${esc(b.batch_number)}</span> ${esc(prod ? prod.name : '')}, ${b.remaining} left</span><button type="button" data-action="promoRemoveBatch" data-id="${p.id}" data-batch="${id}" class="rounded px-2 py-1 font-bold text-red-700 hover:bg-red-50">Remove</button></li>` : '' }).join('')}</ul>
                <div class="mt-2 flex justify-end"><button type="button" data-action="promoDelete" data-id="${p.id}" class="btn-danger px-3 py-1.5 text-xs">Delete promotion</button></div>
              </div>`).join('')}</div>`}
            </section>
          </div>
        </div>
      </div>`
    },
  })
  actions.promoField = (el) => { promoUi()[el.dataset.key] = el.value }
  actions.promoType = (el) => { promoUi().type = el.value; GC.render() }
  actions.promoCutoff = (el) => { promoUi().cutoff = el.value; GC.render() }
  actions.promoPick = (el) => { const ui = promoUi(); const id = Number(el.value); ui.selected = el.checked ? [...ui.selected, id] : ui.selected.filter((x) => x !== id); GC.render() }
  actions.promoSave = () => {
    const ui = promoUi()
    const value = parseFloat(ui.value)
    if (!ui.name.trim() || !(value > 0) || !ui.start || !ui.end || !ui.selected.length) { ui.error = 'Enter a name, a discount above zero, the dates, and pick at least one batch.'; return GC.render() }
    if (ui.type === 'percent' && value > 100) { ui.error = 'A percent discount cannot be more than 100%.'; return GC.render() }
    if (ui.end < ui.start) { ui.error = 'The end date is before the start date.'; return GC.render() }
    GC.db.promotions.push({ id: GC.nextId('promotion'), name: ui.name.trim(), type: ui.type, value, start: new Date(ui.start + 'T00:00:00').toISOString(), end: new Date(ui.end + 'T00:00:00').toISOString(), targets: [...ui.selected] })
    GC.addAudit('EDIT', `Promotion: ${ui.name.trim()}`, [['Discount', '', ui.type === 'percent' ? `${value}%` : fmt.money(value)], ['Batches', '', ui.selected.length]])
    GC.save()
    GC.ui.promo = null
    GC.flash('Promotion created. The discounted batches now show a promo price on the Point of Sale.')
    GC.render()
  }
  actions.promoRemoveBatch = (el) => { const p = GC.db.promotions.find((x) => x.id === Number(el.dataset.id)); p.targets = p.targets.filter((id) => id !== Number(el.dataset.batch)); GC.save(); GC.render() }
  actions.promoDelete = (el) => {
    const p = GC.db.promotions.find((x) => x.id === Number(el.dataset.id))
    GC.openModal({ title: `Delete "${p.name}"?`, body: '<p>The batches go back to their normal prices.</p>', confirmLabel: 'Delete promotion', danger: true, onConfirm: () => { GC.db.promotions = GC.db.promotions.filter((x) => x !== p); GC.save(); GC.ui.modal = null; GC.flash('Promotion deleted.'); GC.render() } })
  }

  // ---- Suppliers (app/suppliers/page.tsx) ------------------------------------------------
  GC.routes.push({
    title: 'Suppliers', min: 'Admin',
    match: (r) => r.path === '/suppliers',
    render: () => {
      const q = (GC.ui.supQ || '').trim().toLowerCase()
      const sections = GC.db.suppliers.map((s) => {
        const batches = GC.db.batches.filter((b) => b.supplier_id === s.id && b.active && GC.productById(b.product_id)?.active)
        const productIds = Array.from(new Set(batches.map((b) => b.product_id)))
        const match = !q || s.name.toLowerCase().includes(q) || productIds.some((id) => GC.productById(id).name.toLowerCase().includes(q)) || batches.some((b) => b.batch_number.toLowerCase().includes(q))
        return { s, batches, productIds, match }
      }).filter((x) => x.match && x.batches.length)
      return `<div class="space-y-4">
        <div class="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div><h1>Suppliers</h1><p class="mt-1 text-slate-600">See products each supplier has delivered, based on received batches.</p><button type="button" data-action="print" class="btn-secondary no-print mt-3">Print suppliers</button></div>
          <label class="block text-xs font-bold text-slate-600 lg:w-80">Search<input id="sup-search" type="search" value="${esc(GC.ui.supQ || '')}" data-input="supSearch" placeholder="Supplier, medicine, batch..." class="input-field mt-1 font-normal"></label>
        </div>
        ${sections.length === 0 ? '<div class="card p-8 text-center text-sm text-slate-500">No suppliers match your search.</div>' : sections.map(({ s, batches, productIds }) => `<section class="card p-4 sm:p-5">
          <div class="flex flex-wrap items-start justify-between gap-3"><h2 class="text-xl">${esc(s.name)}</h2><div class="flex flex-wrap gap-2 text-xs font-bold"><span class="rounded-full bg-brand-50 px-3 py-1 text-brand-800">${fmt.plural(productIds.length, 'product')}</span><span class="rounded-full bg-slate-100 px-3 py-1 text-slate-700">${fmt.plural(batches.length, 'active batch', 'active batches')}</span></div></div>
          <div class="mt-4 grid gap-4 xl:grid-cols-2">
            <div class="rounded-lg border border-slate-200 p-3"><h3 class="text-sm font-semibold text-slate-900">Products from this supplier</h3>
              <div class="mt-2 overflow-x-auto"><table class="w-full min-w-[420px] text-left text-sm"><thead class="table-head"><tr><th class="px-3 py-2">Product</th><th class="px-3 py-2">Batches</th><th class="px-3 py-2">Remaining</th><th class="px-3 py-2">SRP</th></tr></thead>
              <tbody class="divide-y divide-slate-200">${productIds.map((id) => { const p = GC.productById(id); const bs = batches.filter((b) => b.product_id === id); return `<tr><td class="px-3 py-2 font-medium text-slate-900">${esc(p.name)}</td><td class="px-3 py-2">${bs.length}</td><td class="px-3 py-2">${bs.reduce((t, b) => t + b.remaining, 0)}</td><td class="px-3 py-2">${fmt.money(bs[0].price)}</td></tr>` }).join('')}</tbody></table></div></div>
            <div class="rounded-lg border border-slate-200 p-3"><h3 class="text-sm font-semibold text-slate-900">Active batches received</h3>
              <ul class="mt-2 space-y-2">${batches.slice(0, 6).map((b) => `<li class="rounded-md border border-slate-200 p-3 text-sm"><div class="flex flex-wrap justify-between gap-2"><div><p class="font-bold text-slate-900">${esc(GC.productById(b.product_id).name)}</p><p class="text-xs text-slate-500">Batch #${esc(b.batch_number)}</p></div><div class="text-xs text-slate-500 sm:text-right"><p>Expiry: ${fmt.expiry(b.expiry)}</p><p>${b.remaining} of ${b.received} left</p></div></div>
                <dl class="mt-2 grid grid-cols-2 gap-x-4 gap-y-0.5 sm:grid-cols-4">${[['Cost', b.cost], ['SRP', b.price], ['Reseller', b.reseller], ['Wholesaler', b.wholesaler]].map(([l, v]) => `<div><dt class="text-slate-500">${l}</dt><dd class="font-bold text-slate-900">${fmt.money(v)}</dd></div>`).join('')}</dl></li>`).join('')}
              ${batches.length > 6 ? `<li class="text-xs text-slate-500">And ${fmt.plural(batches.length - 6, 'more batch', 'more batches')}.</li>` : ''}</ul></div>
          </div>
        </section>`).join('')}
      </div>`
    },
  })
  actions.supSearch = (el) => { GC.ui.supQ = el.value; GC.render() }
})()
