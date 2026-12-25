import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import { AppShell } from '../components/layout/AppShell'
import { useSession } from '../store/session'

type Notif = {
  id: string
  kind: string
  title: string
  body: string
  target_route: string
  read_at: string | null
  created_at: string
}

export function NotificationsScreen() {
  const token = useSession((s) => s.token)
  const navigate = useNavigate()
  const [items, setItems] = useState<Notif[]>([])
  const [unread, setUnread] = useState(0)

  const load = useCallback(() => {
    if (!token) {
      navigate('/')
      return
    }
    api<{ notifications: Notif[]; unread: number }>('/notifications', { token })
      .then((res) => {
        setItems(res.notifications)
        setUnread(res.unread)
      })
      .catch(() => undefined)
  }, [token, navigate])

  useEffect(() => {
    load()
  }, [load])

  const open = async (n: Notif) => {
    if (token && !n.read_at) {
      await api(`/notifications/${n.id}/read`, { token, method: 'POST' }).catch(() => undefined)
    }
    navigate(n.target_route)
  }

  const readAll = async () => {
    if (!token) return
    await api('/notifications/read-all', { token, method: 'POST' })
    load()
  }

  return (
    <AppShell unreadCount={unread}>
      <div className="mx-auto max-w-2xl">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.26em] text-[#F2A33A]">Alerts</p>
            <h1 className="display mt-1 text-3xl">Notifications</h1>
          </div>
          {unread > 0 && (
            <button type="button" className="btn secondary !min-h-9 !px-4 !text-xs" onClick={() => void readAll()}>
              Mark all read
            </button>
          )}
        </div>

        <div className="mt-5 grid gap-2.5">
          {items.length === 0 ? (
            <div className="dark-card text-center">
              <p className="muted">All quiet right now. New memories, replies, and invites will show up here.</p>
            </div>
          ) : (
            items.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => void open(n)}
                className="flex w-full items-start justify-between gap-3 rounded-2xl border p-4 text-left transition-colors"
                style={{
                  borderColor: n.read_at ? 'rgba(246,239,226,0.12)' : 'rgba(242,163,58,0.55)',
                  backgroundColor: n.read_at ? 'rgba(27,28,58,0.62)' : 'rgba(242,163,58,0.12)',
                }}
              >
                <div>
                  <p className="font-semibold text-[#F6EFE2]">{n.title}</p>
                  {n.body && <p className="muted mt-0.5 text-sm">{n.body}</p>}
                  <p className="muted mt-1 text-[11px]">{new Date(n.created_at).toLocaleString()}</p>
                </div>
                {!n.read_at && <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-[#F2A33A]" />}
              </button>
            ))
          )}
        </div>
      </div>
    </AppShell>
  )
}
