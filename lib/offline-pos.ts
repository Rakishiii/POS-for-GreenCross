'use client'

export type OfflineMedicine = {
  id: number
  medicine_name: string
  generic_name?: string | null
  generic_names?: string[] | string | null
  dosage_form: string
  strength: string
  selling_price: number
  quantity_in_stock: number
  expiry_date: string
  reorder_level: number
  requires_prescription: boolean
}

export type SalePayload = {
  total_amount: number
  discount_amount: number
  final_amount: number
  payment_method: string
  customer_name?: string | null
  prescription_reference?: string | null
  prescription_patient?: string | null
  prescription_doctor?: string | null
  pharmacist_name: string
  user_id?: number
  items: Array<{
    medicine_id: number
    batch_id?: number | null
    quantity: number
    stock_quantity?: number
    original_price?: number
    discount_percent?: number
    price: number
  }>
}

// Include optional client_id for idempotency when syncing queued sales
export type SalePayloadWithClient = SalePayload & { client_id?: string }

type QueuedSale = {
  id: string
  payload: SalePayload
  createdAt: number
}

type SyncResult = {
  synced: number
  remaining: number
}

const OFFLINE_DB_NAME = 'greencross-pharmacy-pos-offline'
const OFFLINE_DB_VERSION = 1
const SALE_QUEUE_STORE = 'saleQueue'
const MEDICINES_STORE = 'medicines'
const FAILED_SALES_STORE = 'failedSales'

export const OFFLINE_QUEUE_EVENT = 'offline-queue-updated'

let syncInFlight: Promise<SyncResult> | null = null

function isBrowser() {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined'
}

function requestToPromise<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'))
  })
}

function transactionDone(transaction: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = () =>
      reject(transaction.error ?? new Error('IndexedDB transaction failed'))
    transaction.onabort = () =>
      reject(transaction.error ?? new Error('IndexedDB transaction aborted'))
  })
}

function emitQueueCount(count: number) {
  if (!isBrowser()) return
  window.dispatchEvent(
    new CustomEvent(OFFLINE_QUEUE_EVENT, {
      detail: { count },
    })
  )
}

async function openOfflineDb() {
  if (!isBrowser()) {
    throw new Error('IndexedDB is not available in this environment.')
  }

  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = window.indexedDB.open(OFFLINE_DB_NAME, OFFLINE_DB_VERSION)

    request.onupgradeneeded = () => {
      const db = request.result

      if (!db.objectStoreNames.contains(SALE_QUEUE_STORE)) {
        db.createObjectStore(SALE_QUEUE_STORE, { keyPath: 'id' })
      }

      if (!db.objectStoreNames.contains(MEDICINES_STORE)) {
        db.createObjectStore(MEDICINES_STORE, { keyPath: 'id' })
      }
      if (!db.objectStoreNames.contains(FAILED_SALES_STORE)) {
        db.createObjectStore(FAILED_SALES_STORE, { keyPath: 'id' })
      }
    }

    request.onsuccess = () => resolve(request.result)
    request.onerror = () =>
      reject(request.error ?? new Error('Failed to open offline database'))
  })
}

async function withStore<T>(
  storeName: string,
  mode: IDBTransactionMode,
  callback: (store: IDBObjectStore) => Promise<T> | T
) {
  const db = await openOfflineDb()
  const transaction = db.transaction(storeName, mode)
  const store = transaction.objectStore(storeName)

  const result = await callback(store)
  await transactionDone(transaction)
  db.close()
  return result
}

async function getQueuedSalesInternal() {
  if (!isBrowser()) return []
  return withStore<QueuedSale[]>(SALE_QUEUE_STORE, 'readonly', (store) =>
    requestToPromise<QueuedSale[]>(store.getAll())
  )
}

async function removeQueuedSale(saleId: string) {
  if (!isBrowser()) return
  await withStore<void>(SALE_QUEUE_STORE, 'readwrite', async (store) => {
    store.delete(saleId)
  })
}

async function moveToFailedStore(entry: QueuedSale, reason?: string) {
  if (!isBrowser()) return
  await withStore<void>(FAILED_SALES_STORE, 'readwrite', async (store) => {
    store.put({ ...entry, failedAt: Date.now(), reason: reason ?? 'Unknown' } as any)
  })
}

export async function getQueuedSalesCount() {
  if (!isBrowser()) return 0
  return withStore<number>(SALE_QUEUE_STORE, 'readonly', (store) =>
    requestToPromise<number>(store.count())
  )
}

export async function getFailedSales() {
  if (!isBrowser()) return []
  return withStore<any[]>(FAILED_SALES_STORE, 'readonly', (store) => requestToPromise<any[]>(store.getAll()))
}

export async function removeFailedSale(id: string) {
  if (!isBrowser()) return
  await withStore<void>(FAILED_SALES_STORE, 'readwrite', async (store) => {
    store.delete(id)
  })
}

export async function cacheMedicines(medicines: OfflineMedicine[]) {
  if (!isBrowser()) return

  await withStore<void>(MEDICINES_STORE, 'readwrite', async (store) => {
    // clear existing cached medicines to avoid stale entries
    try { store.clear() } catch (e) { /* ignore */ }
    for (const medicine of medicines) {
      store.put(medicine)
    }
  })
}

export async function searchCachedMedicines(query: string) {
  if (!isBrowser() || !query.trim()) return []

  const medicines = await withStore<OfflineMedicine[]>(MEDICINES_STORE, 'readonly', (store) =>
    requestToPromise<OfflineMedicine[]>(store.getAll())
  )

  const lowerQuery = query.toLowerCase()

  return medicines.filter((medicine) => {
    const name = (medicine.medicine_name || '').toString().toLowerCase()
    const generic = (medicine.generic_name || '').toString().toLowerCase()
    const genericNames = Array.isArray(medicine.generic_names)
      ? medicine.generic_names
      : typeof medicine.generic_names === 'string' && medicine.generic_names.trim()
        ? (() => {
            try {
              const parsed = JSON.parse(medicine.generic_names as string)
              return Array.isArray(parsed) ? parsed : [medicine.generic_names as string]
            } catch {
              return (medicine.generic_names as string).split(',').map((value) => value.trim()).filter(Boolean)
            }
          })()
        : []

    return (
      name.includes(lowerQuery) ||
      generic.includes(lowerQuery) ||
      genericNames.some((value) => (value || '').toString().toLowerCase().includes(lowerQuery))
    )
  })
}

export async function applySaleToMedicineCache(payload: SalePayload) {
  if (!isBrowser()) return

  await withStore<void>(MEDICINES_STORE, 'readwrite', async (store) => {
    for (const item of payload.items) {
      const medicine = await requestToPromise<OfflineMedicine | undefined>(
        store.get(item.medicine_id)
      )

      if (!medicine) continue

      const consume = (item as any).stock_quantity ?? item.quantity
      medicine.quantity_in_stock = Math.max(0, medicine.quantity_in_stock - consume)
      store.put(medicine)
    }
  })
}

export async function enqueueSale(payload: SalePayload) {
  if (!isBrowser()) return

  const entry: QueuedSale = {
    id:
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random()}`,
    payload,
    createdAt: Date.now(),
  }

  await withStore<void>(SALE_QUEUE_STORE, 'readwrite', async (store) => {
    store.put(entry)
  })

  const count = await getQueuedSalesCount()
  emitQueueCount(count)
}

export async function syncQueuedSales(): Promise<SyncResult> {
  if (syncInFlight) return syncInFlight

  syncInFlight = (async () => {
    if (!isBrowser()) return { synced: 0, remaining: 0 }

    if (!window.navigator.onLine) {
      return { synced: 0, remaining: await getQueuedSalesCount() }
    }

    const queue = await getQueuedSalesInternal()
    if (queue.length === 0) {
      emitQueueCount(0)
      return { synced: 0, remaining: 0 }
    }

    const orderedQueue = queue.sort((a, b) => a.createdAt - b.createdAt)
    let synced = 0

    for (const queuedSale of orderedQueue) {
      try {
        const body: SalePayloadWithClient = { ...queuedSale.payload, client_id: queuedSale.id }
        const response = await fetch('/api/sales', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        })

        if (!response.ok) {
          // If the server reports a permanent validation error (eg. insufficient stock),
          // move this queued sale to the failed store so it won't be retried endlessly.
          const text = await response.text().catch(() => '')
          const isPermanent = response.status >= 400 && response.status < 500
          if (isPermanent) {
            await moveToFailedStore(queuedSale, text || `HTTP ${response.status}`)
            await removeQueuedSale(queuedSale.id)
          }
          // For server 5xx or network issues, stop processing further to preserve order.
          if (response.status >= 500) {
            break
          }
          continue
        }

        await removeQueuedSale(queuedSale.id)
        synced += 1
      } catch {
        // Connection dropped while syncing; keep remaining queue entries.
        break
      }
    }

    const remaining = await getQueuedSalesCount()
    emitQueueCount(remaining)
    return { synced, remaining }
  })()

  try {
    return await syncInFlight
  } finally {
    syncInFlight = null
  }
}
