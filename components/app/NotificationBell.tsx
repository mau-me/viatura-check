'use client'

import { useCallback, useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Bell, CheckCheck, Loader2 } from 'lucide-react'
import { formatDistanceToNow } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  getNotificationsAction,
  markAllNotificationsReadAction,
  markNotificationReadAction,
  type NotificationItem,
} from '@/actions/notification-actions'

const POLL_INTERVAL_MS = 60_000

function relativeTime(value: string) {
  const date = new Date(value)
  if (isNaN(date.getTime())) return ''
  return formatDistanceToNow(date, { addSuffix: true, locale: ptBR })
}

export function NotificationBell() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [notifications, setNotifications] = useState<NotificationItem[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [loaded, setLoaded] = useState(false)
  const [pending, startTransition] = useTransition()

  const refresh = useCallback(async () => {
    const res = await getNotificationsAction()
    if ('error' in res || !res.notifications) return
    setNotifications(res.notifications)
    setUnreadCount(res.unreadCount)
    setLoaded(true)
  }, [])

  useEffect(() => {
    refresh()
    const interval = setInterval(refresh, POLL_INTERVAL_MS)
    const onVisibility = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [refresh])

  useEffect(() => {
    if (open) refresh()
  }, [open, refresh])

  const handleSelect = (notification: NotificationItem) => {
    if (!notification.read) {
      setNotifications((current) =>
        current.map((item) => (item._id === notification._id ? { ...item, read: true } : item))
      )
      setUnreadCount((count) => Math.max(0, count - 1))
      markNotificationReadAction(notification._id)
    }
    setOpen(false)
    if (notification.handoverId) router.push(`/admin/${notification.handoverId}`)
  }

  const handleMarkAll = () => {
    startTransition(async () => {
      const res = await markAllNotificationsReadAction()
      if ('error' in res) return
      setNotifications((current) => current.map((item) => ({ ...item, read: true })))
      setUnreadCount(0)
    })
  }

  const badge = unreadCount > 9 ? '9+' : String(unreadCount)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className="relative"
            aria-label={
              unreadCount > 0 ? `Notificações (${unreadCount} não lidas)` : 'Notificações'
            }
          />
        }
      >
        <Bell className="h-5 w-5" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold leading-none text-white">
            {badge}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        className="w-[min(22rem,calc(100vw-2rem))] max-h-[70vh] overflow-y-auto overflow-x-hidden"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b bg-popover px-3 py-2">
          <p className="text-sm font-semibold">Notificações</p>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={handleMarkAll}
              disabled={pending}
              className="flex items-center gap-1 rounded-md px-1.5 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-accent-foreground disabled:opacity-50"
            >
              {pending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCheck className="h-3.5 w-3.5" />
              )}
              Marcar todas como lidas
            </button>
          )}
        </div>

        {!loaded ? (
          <div className="flex justify-center py-6">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : notifications.length === 0 ? (
          <p className="px-3 py-6 text-center text-sm text-muted-foreground">
            Nenhuma notificação
          </p>
        ) : (
          <div className="p-1">
            {notifications.map((notification) => (
              <button
                type="button"
                key={notification._id}
                onClick={() => handleSelect(notification)}
                className={cn(
                  'flex w-full items-start gap-2.5 rounded-md px-2 py-2.5 text-left transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-none',
                  !notification.read && 'bg-destructive/5'
                )}
              >
                <span
                  className={cn(
                    'mt-1.5 h-2 w-2 shrink-0 rounded-full',
                    notification.read ? 'bg-transparent' : 'bg-destructive'
                  )}
                  aria-hidden
                />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-mono text-sm font-semibold">{notification.title}</span>
                    <span className="shrink-0 text-[11px] text-muted-foreground">
                      {relativeTime(notification.createdAt)}
                    </span>
                  </div>
                  <p className="text-xs leading-snug text-foreground/90 whitespace-normal">
                    {notification.message}
                  </p>
                  {notification.officer && (
                    <p className="text-[11px] text-muted-foreground">{notification.officer}</p>
                  )}
                </div>
              </button>
            ))}
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}
