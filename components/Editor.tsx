"use client"
import { useCallback, useEffect, useRef, useState } from 'react'

export default function Editor() {
  const [value, setValue] = useState('')
  const [saving, setSaving] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [expired, setExpired] = useState(false)
  const saveTimer = useRef<NodeJS.Timeout | null>(null)

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/text', { cache: 'no-store' })
      if (!res.ok) { setExpired(true); return }
      const data = await res.json()
      setValue(data.text || '')
    } catch {}
  }, [])

  useEffect(() => { load() }, [load])
  useEffect(() => {
    // Subscribe to server-sent events for live updates
    const es = new EventSource('/api/events')
    const onText = (e: MessageEvent) => {
      try {
        const data = JSON.parse(e.data)
        if (typeof data?.text === 'string') {
          setValue(data.text)
        }
      } catch {}
    }
    const onExpired = (e: MessageEvent) => {
      try { if (JSON.parse(e.data).action === 'expired') setExpired(true) } catch {}
    }
    es.addEventListener('text', onText as any)
    es.addEventListener('session', onExpired as any)
    return () => {
      es.close()
    }
  }, [])

  const scheduleSave = (next: string) => {
    if (expired) return
    setValue(next)
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(async () => {
      setSaving('saving')
      try {
        const res = await fetch('/api/text', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: next }) })
        if (!res.ok) throw new Error('failed')
        setSaving('saved')
        setTimeout(() => setSaving('idle'), 1200)
      } catch {
        setSaving('error')
      }
    }, 500)
  }

  return (
    <div className="card p-4 flex flex-col min-h-[50vh] md:min-h-[70vh]">
      <div className="flex items-center justify-between mb-2">
        <h2 className="font-semibold text-slate-800">Shared Notes</h2>
        <div className="text-xs text-slate-500">
          {saving === 'saving' && 'Saving…'}
          {saving === 'saved' && 'Saved'}
          {saving === 'error' && 'Error saving'}
          {saving === 'idle' && ''}
        </div>
      </div>
      <textarea
        value={value}
        onChange={(e) => scheduleSave(e.target.value)}
        placeholder="Paste or type here…"
        className={`input flex-1 min-h-[40vh] md:min-h-[60vh] resize-y font-mono ${expired ? 'opacity-60 pointer-events-none' : ''}`}
        disabled={expired}
      />
      <div className="mt-2 text-xs text-slate-500">{expired ? 'Session expired. Editing disabled.' : 'Changes are auto-saved and visible to anyone with the page open.'}</div>
    </div>
  )
}
