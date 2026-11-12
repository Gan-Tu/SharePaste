"use client"
import { useEffect, useState } from 'react'

export function SessionStatus(props: { onRequireCreate: () => void }) {
  const [loading, setLoading] = useState(true)
  const [active, setActive] = useState(false)
  const [remaining, setRemaining] = useState<number | null>(null)
  const [deactivating, setDeactivating] = useState(false)
  const [extending, setExtending] = useState(false)
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let mounted = true
    const load = async () => {
      setLoading(true)
      try {
        const res = await fetch('/api/session', { cache: 'no-store' })
        const data = await res.json()
        if (!mounted) return
        setActive(Boolean(data.active))
        setSessionId(data.sessionId ?? null)
        setRemaining(data.remainingSeconds ?? null)
      } catch {
        setActive(false)
      } finally {
        setLoading(false)
      }
    }
    load()
    const t = setInterval(load, 10_000)
    // Also subscribe to session SSE to reflect immediate expiry
    const es = new EventSource('/api/events')
    const onExpired = (e: MessageEvent) => {
      try {
        const data = JSON.parse(e.data)
        if (data.action === 'expired') {
          setActive(false)
          setRemaining(0)
        } else if (data.action === 'extended') {
          setActive(true)
          setRemaining(Math.max(0, Math.ceil((data.expiresAt - Date.now()) / 1000)))
        }
      } catch {}
    }
    es.addEventListener('session', onExpired as any)
    return () => {
      mounted = false
      clearInterval(t)
      es.close()
    }
  }, [])

  // Client-side countdown timer updates remaining every second
  useEffect(() => {
    if (!active) return
    const tick = setInterval(() => {
      setRemaining((r) => (typeof r === 'number' && r > 0 ? r - 1 : r))
    }, 1000)
    return () => clearInterval(tick)
  }, [active])

  // When remaining reaches 0, reflect inactive state until next poll
  useEffect(() => {
    if (typeof remaining === 'number' && remaining <= 0) {
      setActive(false)
    }
  }, [remaining])

  if (loading) return (
    <div className="text-xs text-slate-500">Checking session…</div>
  )

  if (!active) return (
    <div className="flex items-center gap-2 sm:gap-3 text-slate-600">
      <div>No active session</div>
    </div>
  )

  return (
    <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-sm">
      <span className="inline-flex h-2 w-2 rounded-full bg-emerald-500"/>
      <span className="text-slate-700">Active session</span>
      {remaining !== null && <span className="text-slate-500 whitespace-nowrap">• Expires in {remaining}s</span>}
      <button
        className="btn-secondary cursor-pointer shrink-0 disabled:opacity-60"
        disabled={extending || !sessionId}
        onClick={async () => {
          setExtending(true)
          setError(null)
          try {
            const res = await fetch('/api/session', {
              method: 'PATCH', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ sessionId }),
            })
            const data = await res.json()
            if (!res.ok) throw new Error(data.error || 'Failed to extend session')
            setRemaining(Math.max(0, Math.ceil((data.expiresAt - Date.now()) / 1000)))
          } catch (e: any) {
            setError(e.message || 'Failed to extend session')
          } finally {
            setExtending(false)
          }
        }}
      >{extending ? 'Extending…' : 'Extend session'}</button>
      {error && <span role="alert" className="text-red-600">{error}</span>}
      <button
        className={`btn-danger ${deactivating ? 'opacity-60 pointer-events-none' : ''} shrink-0`}
        onClick={async () => {
          if (deactivating) return
          const ok = window.confirm('Deactivate this session now? All shared files and text will be cleared.')
          if (!ok) return
          setDeactivating(true)
          try {
            const res = await fetch('/api/session', { method: 'DELETE' })
            if (!res.ok) throw new Error('failed')
            // Reload to ensure all client components reflect the new state
            window.location.reload()
          } catch {
            setDeactivating(false)
          }
        }}
      >{deactivating ? 'Deactivating…' : 'Deactivate'}</button>
    </div>
  )
}
