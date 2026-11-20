'use server'

import { ObjectId } from 'mongodb'
import { connectToDatabase } from '@/lib/mongodb'
import { requireAdmin } from '@/lib/jwt'

export type NotificationItem = {
  _id: string
  handoverId: string
  title: string
  message: string
  officer: string
  createdAt: string
  read: boolean
}

export async function getNotificationsAction() {
  try {
    const session = await requireAdmin()
    const { db } = await connectToDatabase()
    const collection = db.collection('notifications')

    const [docs, unreadCount] = await Promise.all([
      collection.find({}).sort({ createdAt: -1 }).limit(20).toArray(),
      collection.countDocuments({ readBy: { $ne: session.sub } }),
    ])

    const notifications: NotificationItem[] = docs.map((doc) => ({
      _id: doc._id.toString(),
      handoverId: doc.handoverId?.toString() || '',
      title: typeof doc.title === 'string' ? doc.title : '',
      message: typeof doc.message === 'string' ? doc.message : '',
      officer: typeof doc.officer === 'string' ? doc.officer : '',
      createdAt: new Date(doc.createdAt).toISOString(),
      read: Array.isArray(doc.readBy) && doc.readBy.includes(session.sub),
    }))

    return { success: true, notifications, unreadCount }
  } catch (error) {
    console.error('Erro ao listar notificações:', error)
    return { error: 'Erro ao listar notificações' }
  }
}

export async function markNotificationReadAction(id: string) {
  try {
    const session = await requireAdmin()
    if (!ObjectId.isValid(id)) return { error: 'ID inválido' }
    const { db } = await connectToDatabase()
    await db
      .collection('notifications')
      .updateOne({ _id: new ObjectId(id) }, { $addToSet: { readBy: session.sub } })
    return { success: true }
  } catch (error) {
    console.error('Erro ao marcar notificação como lida:', error)
    return { error: 'Erro ao marcar notificação como lida' }
  }
}

export async function markAllNotificationsReadAction() {
  try {
    const session = await requireAdmin()
    const { db } = await connectToDatabase()
    await db
      .collection('notifications')
      .updateMany({ readBy: { $ne: session.sub } }, { $addToSet: { readBy: session.sub } })
    return { success: true }
  } catch (error) {
    console.error('Erro ao marcar notificações como lidas:', error)
    return { error: 'Erro ao marcar notificações como lidas' }
  }
}
