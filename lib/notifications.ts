import type { Db, ObjectId } from 'mongodb'
import { CHECKLIST_ITEMS } from '@/lib/validation'

export const NOTIFICATION_TTL_DAYS = 90

let indexesReady = false

export async function ensureNotificationIndexes(db: Db) {
  if (indexesReady) return
  await db
    .collection('notifications')
    .createIndex({ createdAt: 1 }, { expireAfterSeconds: NOTIFICATION_TTL_DAYS * 24 * 60 * 60 })
  indexesReady = true
}

export async function notifyHandoverAlteration(
  db: Db,
  data: {
    handoverId: ObjectId
    prefix?: string
    plate?: string
    officer: { patente?: string; nome?: string }
    checklist: Record<string, string>
    createdAt: Date
  }
) {
  const items = CHECKLIST_ITEMS.filter((item) => data.checklist[item.key] === 'alteracao').map(
    (item) => item.label
  )
  if (items.length === 0) return

  await ensureNotificationIndexes(db)
  await db.collection('notifications').insertOne({
    type: 'alteracao',
    handoverId: data.handoverId,
    title: data.prefix || data.plate || 'Viatura',
    message: `${items.length} ${items.length === 1 ? 'alteração' : 'alterações'}: ${items.join(', ')}`,
    officer: [data.officer.patente, data.officer.nome].filter(Boolean).join(' '),
    items,
    createdAt: data.createdAt,
    readBy: [],
  })
}
