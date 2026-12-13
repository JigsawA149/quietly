import { startSnow, stopSnow } from './snow.js';
import { startFog, stopFog, setFogPaused } from './fog.js';
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { readStored, writeStored, exportBackup, importBackup, checkBackup } from './storage.js'
import { I18nContext, LANGUAGES, detectLanguage, makeT, useI18n } from './i18n.js'
import '@fontsource/dm-sans/400.css'
import '@fontsource/dm-sans/500.css'
import '@fontsource/playfair-display/400.css'
import '@fontsource/playfair-display/500.css'
import './styles.css'

function greetingKey(hour) {
  if (hour < 12) return 'greeting.morning'
  if (hour < 17) return 'greeting.afternoon'
  return 'greeting.evening'
}


function localDateKey(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}


function Clock({ tasks = [], habits = [], today, onOpen = () => {} }) {
  const [now, setNow] = useState(new Date())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  const { t, locale, hour12 } = useI18n()
  const minuteText = String(now.getMinutes()).padStart(2, '0')
  const clockText = hour12 ? `${now.getHours() % 12 || 12}:${minuteText}` : `${String(now.getHours()).padStart(2, '0')}:${minuteText}`
  const period = hour12 ? t(now.getHours() >= 12 ? 'time.pm' : 'time.am') : ''
  const left = tasks.filter(task => !task.completed).length
  const habitsDone = habits.filter(habit => habit.completedDate === today).length
  const bits = []
  if (tasks.length) bits.push(left === 0 ? t('glance.allDone') : t(left === 1 ? 'glance.taskLeft' : 'glance.tasksLeft', { n: left }))
  if (habits.length) bits.push(t('glance.habits', { done: habitsDone, total: habits.length }))
  const glance = bits.join(' · ')
  return <section className="hero-clock panel">
    <h1>{t(greetingKey(now.getHours()))}</h1>
    <div className="time" role="button" tabIndex={0} title={t('clock.open')} aria-label={`${clockText} ${period}. ${t('clock.open')}`} onClick={onOpen} onKeyDown={event => { if (event.key === 'Enter') onOpen() }}>{clockText}<span className="time-period">{period}</span></div>
    <div className="date">{now.toLocaleDateString(locale, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</div>
    {glance && <div className="glance">{glance}</div>}
  </section>
}



/** Clock mode: only the time, over the chosen background. Any key or click leaves it. */
function ClockMode({ pomo, onClose, onMusic }) {
  const { t, locale, hour12 } = useI18n()
  const [now, setNow] = useState(new Date())
  const [controls, setControls] = useState(true)
  const [awake, setAwake] = useState(() => readStored('clock-awake', false).value === true)
  const openedAt = useRef(Date.now())
  const lock = useRef(null)
  const canWake = typeof navigator !== 'undefined' && 'wakeLock' in navigator
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(id)
  }, [])
  useEffect(() => {
    const onKey = event => {
      if (event.repeat || ['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Fn'].includes(event.key)) return
      event.stopPropagation()
      if (Date.now() - openedAt.current < 400) return
      event.preventDefault()
      if (event.code === 'KeyM' && !event.ctrlKey && !event.metaKey && !event.altKey) { onMusic(); return }
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose, onMusic])
  useEffect(() => {
    let timer = window.setTimeout(() => setControls(false), 4000)
    const wake = () => { setControls(true); window.clearTimeout(timer); timer = window.setTimeout(() => setControls(false), 3000) }
    window.addEventListener('pointermove', wake)
    return () => { window.clearTimeout(timer); window.removeEventListener('pointermove', wake) }
  }, [])
  useEffect(() => {
    if (!awake || !canWake) return undefined
    let cancelled = false
    const grab = async () => {
      try {
        const sentinel = await navigator.wakeLock.request('screen')
        if (cancelled) { sentinel.release().catch(() => {}); return }
        lock.current = sentinel
      } catch { /* not allowed right now (for example on low battery); the clock still works */ }
    }
    grab()
    const onVisible = () => { if (document.visibilityState === 'visible') grab() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisible)
      Promise.resolve(lock.current?.release?.()).catch(() => {})
      lock.current = null
    }
  }, [awake, canWake])
  const toggleAwake = () => { const next = !awake; setAwake(next); writeStored('clock-awake', next) }
  const minuteText = String(now.getMinutes()).padStart(2, '0')
  const clockText = hour12 ? `${now.getHours() % 12 || 12}:${minuteText}` : `${String(now.getHours()).padStart(2, '0')}:${minuteText}`
  const period = hour12 ? t(now.getHours() >= 12 ? 'time.pm' : 'time.am') : ''
  const timerActive = pomo.running || (pomo.remaining > 0 && pomo.remaining < pomo.total)
  const timerText = `${String(Math.floor(pomo.remaining / 60)).padStart(2, '0')}:${String(pomo.remaining % 60).padStart(2, '0')}`
  return <div className={`clock-mode ${controls ? '' : 'idle'}`} role="dialog" aria-modal="true" aria-label={t('clock.open')} onPointerDown={() => { if (Date.now() - openedAt.current > 400) onClose() }}>
    <div className="clock-mode-time">{clockText}<span className="clock-mode-period">{period}</span></div>
    <div className="clock-mode-date">{now.toLocaleDateString(locale, { weekday: 'long', month: 'long', day: 'numeric' })}</div>
    {timerActive && <div className="clock-mode-timer">{pomo.running ? t('focus.running') : t('focus.paused')} · {timerText}</div>}
    <div className="clock-mode-controls" onPointerDown={event => event.stopPropagation()}>
      <span className="clock-mode-hint">{t('clock.hint')}</span>
      <button type="button" onClick={onMusic}>{t('clock.music')}</button>
      {canWake && <button type="button" aria-pressed={awake} onClick={toggleAwake}>{t('clock.awake')}</button>}
      <button type="button" onClick={onClose}>{t('clock.leave')}</button>
    </div>
  </div>
}

function usePomodoro(t) {
  const tRef = useRef(t)
  useEffect(() => { tRef.current = t }, [t])
  const [mode, setMode] = useState('focus')
  const [durations, setDurations] = useState(() => { const saved = readStored('pomodoro-durations', null).value; return saved && typeof saved === 'object' ? { focus: saved.focus || 25, short: saved.short || 5, long: saved.long || 15 } : { focus: 25, short: 5, long: 15 } })
  const [remaining, setRemaining] = useState(durations.focus * 60)
  const [running, setRunning] = useState(false)
  const [sessions, setSessions] = useState(() => readStored('pomodoro-sessions', 0).value || 0)
  const [log, setLog] = useState(() => { const saved = readStored('pomodoro-log', {}).value; return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {} })
  const [chimeOn, setChimeOn] = useState(() => readStored('pomodoro-chime', true).value !== false)
  const [notifyOn, setNotifyOn] = useState(() => readStored('pomodoro-notify', false).value === true)
  const [notificationStatus, setNotificationStatus] = useState(() => ('Notification' in window ? Notification.permission : 'unsupported'))
  const endAt = useRef(null)
  const remainingRef = useRef(remaining)
  const audioRef = useRef(null)
  const chimeRef = useRef(chimeOn)
  const notifyRef = useRef(notifyOn)
  const baseTitle = useRef(typeof document !== 'undefined' ? document.title : 'QUIETLY')
  chimeRef.current = chimeOn
  notifyRef.current = notifyOn
  useEffect(() => { remainingRef.current = remaining }, [remaining])
  const unlockAudio = () => {
    try {
      const AudioCtor = window.AudioContext || window.webkitAudioContext
      if (!AudioCtor) return
      if (!audioRef.current) audioRef.current = new AudioCtor()
      if (audioRef.current.state === 'suspended') audioRef.current.resume()
    } catch (error) { console.warn('QUIETLY audio could not start:', error) }
  }
  const playChime = () => {
    try {
      unlockAudio()
      const ctx = audioRef.current
      if (!ctx) return
      const now = ctx.currentTime + 0.05
      ;[523.25, 659.25, 783.99].forEach((freq, index) => {
        const begin = now + index * 0.4
        ;[[1, 0.16], [2, 0.04], [3, 0.015]].forEach(([multiple, peak]) => {
          const osc = ctx.createOscillator()
          const gain = ctx.createGain()
          osc.type = 'sine'
          osc.frequency.value = freq * multiple
          gain.gain.setValueAtTime(0.0001, begin)
          gain.gain.exponentialRampToValueAtTime(peak, begin + 0.03)
          gain.gain.exponentialRampToValueAtTime(0.0001, begin + 2.4)
          osc.connect(gain)
          gain.connect(ctx.destination)
          osc.start(begin)
          osc.stop(begin + 2.5)
        })
      })
    } catch (error) { console.warn('QUIETLY chime could not play:', error) }
  }
  const switchMode = key => { setRunning(false); endAt.current = null; setMode(key); const next = durations[key] * 60; setRemaining(next); remainingRef.current = next }
  const reset = () => { setRunning(false); endAt.current = null; const next = durations[mode] * 60; setRemaining(next); remainingRef.current = next }
  const adjust = delta => { if (running) return; const nextDurations = { ...durations, [mode]: Math.max(1, Math.min(120, durations[mode] + delta)) }; setDurations(nextDurations); writeStored('pomodoro-durations', nextDurations); const next = nextDurations[mode] * 60; setRemaining(next); remainingRef.current = next }
  const start = () => { unlockAudio(); if (remaining <= 0) reset(); setRunning(true) }
  const pause = () => setRunning(false)
  const toggle = () => (running ? pause() : start())
  const clearStats = () => { setLog({}); setSessions(0); writeStored('pomodoro-log', {}); writeStored('pomodoro-sessions', 0) }
  const toggleChime = () => { const next = !chimeOn; setChimeOn(next); writeStored('pomodoro-chime', next); if (next) playChime() }
  const toggleNotify = async () => {
    if (!('Notification' in window)) { setNotificationStatus('unsupported'); return }
    let permission = Notification.permission
    if (permission === 'default') permission = await Notification.requestPermission()
    setNotificationStatus(permission)
    if (permission !== 'granted') return
    const next = !notifyOn
    setNotifyOn(next)
    writeStored('pomodoro-notify', next)
  }
  useEffect(() => {
    if (!running) return
    endAt.current = Date.now() + remainingRef.current * 1000
    const tick = () => {
      const next = Math.max(0, Math.ceil((endAt.current - Date.now()) / 1000))
      setRemaining(next)
      remainingRef.current = next
      if (next <= 0) {
        setRunning(false)
        endAt.current = null
        if (mode === 'focus') {
          const updated = sessions + 1; setSessions(updated); writeStored('pomodoro-sessions', updated)
          const day = localDateKey()
          const nextLog = { ...log, [day]: { s: (log[day]?.s || 0) + 1, m: (log[day]?.m || 0) + durations.focus } }
          const keep = Object.keys(nextLog).sort().slice(-400)
          const trimmed = Object.fromEntries(keep.map(k => [k, nextLog[k]]))
          setLog(trimmed); writeStored('pomodoro-log', trimmed)
        }
        if (chimeRef.current) playChime()
        if (notifyRef.current && 'Notification' in window && Notification.permission === 'granted') {
          try {
            const notice = new Notification('QUIETLY', { body: mode === 'focus' ? tRef.current('pomo.doneFocus') : tRef.current('pomo.doneBreak'), tag: 'quietly-pomodoro', requireInteraction: false, silent: true })
            notice.onclick = () => { window.focus(); notice.close() }
          } catch (error) { console.warn('QUIETLY notification could not be shown:', error) }
        }
      }
    }
    tick()
    const timer = window.setInterval(tick, 250)
    return () => window.clearInterval(timer)
  }, [running, mode, sessions, log, durations])
  useEffect(() => {
    if (running) document.title = `${String(Math.floor(remaining / 60)).padStart(2, '0')}:${String(remaining % 60).padStart(2, '0')} · ${baseTitle.current}`
    else document.title = baseTitle.current
  }, [running, remaining])
  const total = durations[mode] * 60
  return { mode, durations, remaining, running, sessions, log, clearStats, chimeOn, notifyOn, notificationStatus, total, switchMode, reset, adjust, start, pause, toggle, toggleChime, toggleNotify }
}

function PomodoroDialog({ pomo, onClose }) {
  const { t } = useI18n()
  const { mode, durations, remaining, running, sessions, chimeOn, notifyOn, notificationStatus, total, switchMode, reset, adjust, start, pause, toggleChime, toggleNotify } = pomo
  const modes = { focus: { label: t('pomo.focus') }, short: { label: t('pomo.short') }, long: { label: t('pomo.long') } }
  const dialogRef = useRef(null)
  const pomoRef = useRef(pomo)
  pomoRef.current = pomo
  useEffect(() => { if (dialogRef.current) dialogRef.current.focus() }, [])
  useEffect(() => {
    const onKey = event => {
      if (event.key === 'Escape') { onClose(); return }
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return
      const el = event.target
      const typing = Boolean(el && el.closest && el.closest('input, textarea, select'))
      const modeKey = { Digit1: 'focus', Digit2: 'short', Digit3: 'long', Numpad1: 'focus', Numpad2: 'short', Numpad3: 'long' }[event.code]
      if (modeKey) { if (!typing && !pomoRef.current.running) pomoRef.current.switchMode(modeKey); return }
      if (event.code === 'KeyR') { if (!typing) pomoRef.current.reset(); return }
      if (event.key === '+' || event.key === '=' || event.code === 'NumpadAdd') { if (!typing) pomoRef.current.adjust(1); return }
      if (event.key === '-' || event.code === 'NumpadSubtract') { if (!typing) pomoRef.current.adjust(-1); return }
      if (event.code !== 'Space') return
      if (el && el.closest && el.closest('button, input, textarea, select, a')) return
      event.preventDefault(); pomoRef.current.toggle()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  const mm = String(Math.floor(remaining / 60)).padStart(2, '0')
  const ss = String(remaining % 60).padStart(2, '0')
  const progress = total ? (total - remaining) / total : 0
  const notifyLabel = notificationStatus === 'denied' ? t('pomo.notifBlocked') : notificationStatus === 'unsupported' ? t('pomo.notifUnsupported') : notificationStatus === 'granted' && notifyOn ? t('pomo.notifOn') : t('pomo.notifEnable')
  return <div className="dialog-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
    <section className="dialog pomodoro-dialog" ref={dialogRef} tabIndex={-1} style={{ outline: 'none' }} role="dialog" aria-modal="true" aria-label={t('pomo.aria')}>
      <div className="dialog-topline"><div className="panel-label">{t('pomo.label')}</div><button type="button" className="dialog-close" onClick={onClose} aria-label={t('pomo.close')}>×</button></div>
      <div className="pomodoro-modes">{Object.keys(modes).map(key => <button type="button" key={key} className={`pomodoro-mode ${mode === key ? 'active' : ''}`} title={String(Object.keys(modes).indexOf(key) + 1)} onClick={() => switchMode(key)}>{modes[key].label}</button>)}</div>
      <div className="pomodoro-clock"><span>{mm}:{ss}</span><div className="pomodoro-track"><div style={{ width: `${progress * 100}%` }} /></div></div>
      <div className="pomodoro-adjust"><button type="button" onClick={() => adjust(-1)} disabled={running} title="-">−</button><span>{t('pomo.minutes', { n: durations[mode] })}</span><button type="button" onClick={() => adjust(1)} disabled={running} title="+">+</button></div>
      <div className="pomodoro-controls"><button type="button" className="pomodoro-primary" onClick={() => running ? pause() : start()}>{running ? t('pomo.pause') : remaining > 0 && remaining < total ? t('pomo.resume') : t('pomo.start')}</button><button type="button" className="pomodoro-secondary" onClick={reset} title="R">{t('pomo.reset')}</button></div>
      <div className="pomodoro-session-count">{t(sessions === 1 ? 'pomo.session' : 'pomo.sessions', { n: sessions })}</div>
      {running && <div className="pomodoro-session-count">{t('pomo.keepRunning')}</div>}
      <button type="button" className="pomodoro-notification" onClick={toggleChime}>{chimeOn ? t('pomo.chimeOn') : t('pomo.chimeOff')}</button>
      <button type="button" className="pomodoro-notification" onClick={toggleNotify}>{notifyLabel}</button>
    </section>
  </div>
}

function FocusPanel({ pomo, onOpen }) {
  const { t } = useI18n()
  const active = pomo.running || (pomo.remaining > 0 && pomo.remaining < pomo.total)
  const minutes = Math.floor(pomo.remaining / 60)
  const clock = active ? `${String(minutes).padStart(2, '0')}:${String(pomo.remaining % 60).padStart(2, '0')}` : `${String(pomo.durations.focus).padStart(2, '0')}:00`
  const label = pomo.running ? t('focus.running') : active ? t('focus.paused') : t('focus.start')
  const aria = active ? t('focus.ariaActive', { time: clock }) : t('focus.aria', { n: pomo.durations.focus })
  return <button type="button" className="panel focus focus-button" title="Space" onClick={onOpen} aria-label={aria}>
    <div className="panel-label">{t('focus.label')}</div>
    <h2>{t('focus.title')}</h2>
    <div className="focus-row"><span className="focus-time">{clock}</span><span className="focus-start">{label}</span></div>
  </button>
}

function QuoteOfTheDay({ compact = false } = {}) {
  const { t } = useI18n()
  const DAILY_QUOTES = t('quotes')
  const dayNumber = Math.floor(new Date().setHours(0,0,0,0) / 86400000)
  const [offset, setOffset] = useState(() => { const saved = readStored('quote-offset', null).value; return saved && saved.day === dayNumber && Number.isInteger(saved.offset) ? saved.offset : 0 })
  const quote = DAILY_QUOTES[(dayNumber + offset) % DAILY_QUOTES.length]
  const nextThought = () => { const next = (offset + 1) % DAILY_QUOTES.length; setOffset(next); writeStored('quote-offset', { day: dayNumber, offset: next }) }
  return <section className={`panel quote-card ${compact ? 'quote-compact' : ''}`}>
    <div className="panel-label quote-label">{t('quote.label')}</div>
    <div className="quote-mark" aria-hidden="true">“</div>
    <h2>{quote}</h2>
    <button type="button" className="quote-action" onClick={nextThought}>{t('quote.another')}</button>
  </section>
}


const THEMES = [
  { id: 'auto', colors: ['#29352f','#405249','#a6b7a5','#e5e8dc'] },
  { id: 'forest', colors: ['#18372b','#2d4938','#bda26a','#e8dfc9'] },
  { id: 'paper', colors: ['#ede5d5','#dcd0bb','#9b8060','#514436'] },
  { id: 'oat', colors: ['#f3eee2', '#e1d8c6', '#8a7a5a', '#4b463f'] },
  { id: 'blush', colors: ['#f8e8e8', '#eccdd0', '#b0707f', '#5b4047'] },
  { id: 'sky', colors: ['#e6f0f7', '#c9dcec', '#5d8db3', '#36495c'] },
  { id: 'matcha', colors: ['#ebf0dc', '#d3dfba', '#7b9a55', '#3d4a39'] },
  { id: 'midnight', colors: ['#202b3d','#2d3d55','#829cc4','#e0e7f0'] },
  { id: 'rose', colors: ['#392b35','#503d4b','#b58fa3','#f0dfe8'] },
  { id: 'sage', colors: ['#28342e','#3e5146','#9fb5a1','#e2e9dc'] },
  { id: 'amber', colors: ['#362c21','#51402e','#c39b62','#f0e1c5'] },
  { id: 'lavender', colors: ['#302c3e','#49435d','#b5a8d0','#eee7f4'] },
  { id: 'coastal', colors: ['#25343a','#3c535c','#8eb7c3','#e0ebee'] },
]

function lastSevenDays() {
  const days = []
  for (let i = 6; i >= 0; i--) { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - i); days.push({ key: localDateKey(d), date: d }) }
  return days
}

function currentStreak(log) {
  const d = new Date(); d.setHours(12, 0, 0, 0)
  if (!log[localDateKey(d)]?.s) d.setDate(d.getDate() - 1)
  let n = 0
  while (log[localDateKey(d)]?.s) { n++; d.setDate(d.getDate() - 1) }
  return n
}

function habitStreak(log) {
  const d = new Date(); d.setHours(12, 0, 0, 0)
  if (!log[localDateKey(d)]?.d) d.setDate(d.getDate() - 1)
  let n = 0
  while (log[localDateKey(d)]?.d) { n++; d.setDate(d.getDate() - 1) }
  return n
}

const taskDayKey = task => task.date || (task.createdAt ? localDateKey(new Date(task.createdAt)) : null)
const visibleToday = (tasks, today) => tasks.filter(task => { const day = taskDayKey(task) || today; return day === today || (day < today && !task.completed) })
const carriedFrom = (task, today) => { const day = taskDayKey(task); return day && day < today && !task.completed ? day : null }

function PlanAheadDialog({ tasks, today, onAdd, onToggle, onDelete, onMove, onClose }) {
  const { t, locale } = useI18n()
  const ref = useRef(null)
  const [selected, setSelected] = useState(today)
  const [weekStart, setWeekStart] = useState(today)
  const [draft, setDraft] = useState('')
  const [moving, setMoving] = useState(null)
  const movingTask = moving ? tasks.find(task => task.id === moving) : null
  const moveTo = key => { if (!movingTask || key < today) return false; onMove(movingTask.id, key); setMoving(null); setSelected(key); if (!days.includes(key)) setWeekStart(key); return true }
  useEffect(() => {
    ref.current?.focus()
    const handler = event => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onClose])
  const dateOf = key => new Date(`${key}T12:00:00`)
  const shift = (key, n) => { const d = dateOf(key); d.setDate(d.getDate() + n); return localDateKey(d) }
  const fmt = (key, options) => { try { return new Intl.DateTimeFormat(locale, options).format(dateOf(key)) } catch { return key } }
  const forDay = key => (key === today ? visibleToday(tasks, today) : tasks.filter(task => (taskDayKey(task) || today) === key))
  const days = Array.from({ length: 7 }, (_, i) => shift(weekStart, i))
  const list = forDay(selected)
  const ordered = [...list.filter(task => !task.completed), ...list.filter(task => task.completed)]
  const isPast = selected < today
  const submit = event => { event.preventDefault(); const text = draft.trim(); if (!text || isPast) return; onAdd(text, selected); setDraft('') }
  return <div className="dialog-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}>
    <section className="tasks-dialog ahead-dialog" ref={ref} tabIndex={-1} style={{ outline: 'none' }} role="dialog" aria-modal="true" aria-labelledby="ahead-dialog-title">
      <div className="dialog-topline"><div className="panel-label">{t('ahead.label')}</div><button type="button" className="dialog-close" onClick={onClose} aria-label={t('ahead.close')}>×</button></div>
      <h2 id="ahead-dialog-title">{t('ahead.title')}</h2><p className="dialog-description">{t('ahead.desc')}</p>
      <div className="ahead-nav">
        <button type="button" className="ahead-arrow" onClick={() => setWeekStart(shift(weekStart, -7))} aria-label={t('ahead.prevWeek')}>‹</button>
        <div className="ahead-strip">
          {days.map(key => {
            const open = forDay(key).some(task => !task.completed)
            return <button type="button" key={key} className={`ahead-day ${key === selected ? 'selected' : ''} ${key === today ? 'today' : ''}`} disabled={!!movingTask && key < today} onClick={() => { if (!moveTo(key)) setSelected(key) }} aria-pressed={key === selected}>
              <span>{fmt(key, { weekday: 'short' })}</span><b>{dateOf(key).getDate()}</b><i className="ahead-dot" style={{ opacity: open ? 1 : 0 }} />
            </button>
          })}
        </div>
        <button type="button" className="ahead-arrow" onClick={() => setWeekStart(shift(weekStart, 7))} aria-label={t('ahead.nextWeek')}>›</button>
      </div>
      <div className="ahead-date-row">
        <span className="ahead-date-title">{selected === today ? t('ahead.today') : fmt(selected, { weekday: 'long', day: 'numeric', month: 'long' })}</span>
        <input className="ahead-picker" type="date" value={selected} onChange={event => { const value = event.target.value; if (value && !moveTo(value)) { setSelected(value); setWeekStart(value) } }} aria-label={t('ahead.pickDate')} />
      </div>
      {movingTask && <div className="ahead-moving"><span>{t('ahead.moving', { task: movingTask.text })}</span><button type="button" onClick={() => setMoving(null)}>{t('ahead.cancel')}</button></div>}
      {isPast
        ? <p className="ahead-note">{t('ahead.pastNote')}</p>
        : <form className="task-add-form inline-add" onSubmit={submit}>
          <input value={draft} onChange={event => setDraft(event.target.value)} placeholder={t('ahead.placeholder')} maxLength={160} aria-label={t('ahead.placeholder')} />
          <button type="submit" disabled={!draft.trim()} aria-label={t('list.add')}>+</button>
        </form>}
      <div className="ahead-list">
        {ordered.length === 0 ? <p className="task-empty">{t('ahead.empty')}</p> : ordered.map(task => {
          const from = selected === today ? carriedFrom(task, today) : null
          return <div className={`task-row ${task.completed ? 'task-completed' : ''}`} key={task.id}>
            <button className="task-check" type="button" onClick={() => onToggle(task.id)} aria-label={task.completed ? t('list.markUndone') : t('list.markDone')}>{task.completed ? '✓' : ''}</button>
            <span className="task-text">{task.text}{from && <small className="task-carried" title={t('tasks.carriedFrom', { date: fmt(from, { weekday: 'short', day: 'numeric', month: 'short' }) })}>↪ {t('tasks.carried')}</small>}</span>
            <div className="task-controls">{!task.completed && <button type="button" className={`task-control ${moving === task.id ? 'active' : ''}`} onClick={() => setMoving(moving === task.id ? null : task.id)} title={t('ahead.move')} aria-label={t('ahead.move')}>→</button>}<button type="button" className="task-control task-delete" onClick={() => onDelete(task.id)} title={t('list.delete')} aria-label={t('list.delete')}>×</button></div>
          </div>
        })}
      </div>
      <div className="tasks-dialog-footer"><span />
        <button type="button" className="close-dialog-button" onClick={onClose}>{t('dialog.done')}</button>
      </div>
    </section>
  </div>
}

function StatsDialog({ pomo, habitLog, habitsNow, onClearHabits, onClose }) {
  const { t, locale } = useI18n()
  const ref = useRef(null)
  const [confirming, setConfirming] = useState(false)
  useEffect(() => {
    ref.current?.focus()
    const handler = event => { if (event.key === 'Escape' || event.code === 'KeyS') { if (event.ctrlKey || event.metaKey || event.altKey) return; onClose() } }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onClose])
  const days = lastSevenDays()
  const minutes = days.map(day => pomo.log[day.key]?.m || 0)
  const weekTotal = minutes.reduce((a, b) => a + b, 0)
  const peak = Math.max(...minutes, 1)
  const fmt = m => (m >= 60 ? t('stats.hm', { h: Math.floor(m / 60), m: m % 60 }) : t('stats.m', { m }))
  const streak = currentStreak(pomo.log)
  const hDone = days.map(day => habitLog[day.key]?.d || 0)
  const hTotal = days.map((day, i) => Math.max(habitLog[day.key]?.n || 0, hDone[i]))
  const hWeek = hDone.reduce((a, b) => a + b, 0)
  const hStreak = habitStreak(habitLog)
  const hToday = hDone[6]
  const logged = Object.values(pomo.log).reduce((a, d) => a + (d.s || 0), 0)
  const earlier = Math.max(0, pomo.sessions - logged)
  const weekday = date => { try { return new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(date) } catch { return '' } }
  return <div className="dialog-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}>
    <section className="tasks-dialog stats-dialog" ref={ref} tabIndex={-1} style={{ outline: 'none' }} role="dialog" aria-modal="true" aria-labelledby="stats-dialog-title">
      <div className="dialog-topline"><div className="panel-label">{t('stats.label')}</div><button type="button" className="dialog-close" onClick={onClose} aria-label={t('stats.close')}>×</button></div>
      <h2 id="stats-dialog-title">{t('stats.title')}</h2><p className="dialog-description">{t('stats.desc')}</p>
      <div className="stats-week"><span className="stats-week-label">{t('stats.week')}</span><span className="stats-week-total">{weekTotal ? fmt(weekTotal) : '—'}</span></div>
      <div className="stats-chart" role="img" aria-label={t('stats.chartAria')}>
        {days.map((day, i) => <div className={`stats-col ${i === 6 ? 'today' : ''}`} key={day.key} title={fmt(minutes[i])}>
          <div className="stats-bar-wrap"><div className="stats-bar" style={{ height: minutes[i] ? `${Math.max(6, Math.round((minutes[i] / peak) * 100))}%` : '3px' }} /></div>
          <span className="stats-day">{weekday(day.date)}</span>
        </div>)}
      </div>
      {weekTotal === 0 && <p className="stats-empty">{t('stats.empty')}</p>}
      <div className="stats-cards">
        <div className="stats-card"><span className="stats-card-value">{t(streak === 1 ? 'stats.day' : 'stats.days', { n: streak })}</span><span className="stats-card-label">{t('stats.streak')}</span></div>
        <div className="stats-card"><span className="stats-card-value">{pomo.sessions}</span><span className="stats-card-label">{t('stats.total')}</span></div>
      </div>
      {earlier > 0 && <p className="stats-note">{t('stats.earlier', { n: earlier })}</p>}
      <div className="stats-week stats-habits-head"><span className="stats-week-label">{t('stats.habitsWeek')}</span><span className="stats-week-total">{hWeek ? t('stats.habitsCount', { n: hWeek }) : '—'}</span></div>
      <div className="stats-chart stats-chart-habits" role="img" aria-label={t('stats.habitsChartAria')}>
        {days.map((day, i) => <div className={`stats-col ${i === 6 ? 'today' : ''}`} key={day.key} title={hDone[i] ? t('stats.habitsOf', { d: hDone[i], n: hTotal[i] }) : ''}>
          <div className="stats-bar-wrap"><div className="stats-bar stats-bar-habit" style={{ height: hDone[i] ? `${Math.max(10, Math.round((hDone[i] / Math.max(hTotal[i], 1)) * 100))}%` : '3px' }} /></div>
          <span className="stats-day">{weekday(day.date)}</span>
        </div>)}
      </div>
      {hWeek === 0 && <p className="stats-empty">{habitsNow ? t('stats.habitsEmpty') : t('stats.habitsNone')}</p>}
      <div className="stats-cards">
        <div className="stats-card"><span className="stats-card-value">{habitsNow ? t('stats.habitsOf', { d: hToday, n: habitsNow }) : '—'}</span><span className="stats-card-label">{t('stats.habitsToday')}</span></div>
        <div className="stats-card"><span className="stats-card-value">{t(hStreak === 1 ? 'stats.day' : 'stats.days', { n: hStreak })}</span><span className="stats-card-label">{t('stats.habitsStreak')}</span></div>
      </div>
      <div className="tasks-dialog-footer">
        {confirming
          ? <span className="stats-confirm"><span>{t('stats.clearAsk')}</span><button type="button" className="stats-link stats-link-danger" onClick={() => { pomo.clearStats(); onClearHabits(); setConfirming(false) }}>{t('stats.clearYes')}</button><button type="button" className="stats-link" onClick={() => setConfirming(false)}>{t('stats.clearNo')}</button></span>
          : <button type="button" className="stats-link" onClick={() => setConfirming(true)}>{t('stats.clear')}</button>}
        <button type="button" className="close-dialog-button" onClick={onClose}>{t('dialog.done')}</button>
      </div>
    </section>
  </div>
}

// To announce a new update: change `id` and `points` below, and add the texts
// (new.<point>.title and new.<point>.text) to every language in i18n.js.
// People who already use Quietly see the window once; brand-new visitors do not.
const RELEASE = { id: '2026-12-palettes', points: ['palettes', 'picker'] }
const HAD_DATA_AT_START = (() => { try { return Object.keys(localStorage).some(key => key.startsWith('quietly_v2_')) } catch { return false } })()

function WhatsNewDialog({ onClose }) {
  const { t } = useI18n()
  const ref = useRef(null)
  useEffect(() => {
    ref.current?.focus()
    const handler = event => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onClose])
  return <div className="dialog-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}>
    <section className="tasks-dialog about-dialog whatsnew-dialog" ref={ref} tabIndex={-1} style={{ outline: 'none' }} role="dialog" aria-modal="true" aria-labelledby="whatsnew-dialog-title">
      <div className="dialog-topline"><div className="panel-label">{t('new.label')}</div><button type="button" className="dialog-close" onClick={onClose} aria-label={t('about.close')}>×</button></div>
      <h2 id="whatsnew-dialog-title">{t('new.title')}</h2><p className="dialog-description">{t('new.desc')}</p>
      <div className="about-points">
        {RELEASE.points.map(name => <div className="about-point" key={name}><h3>{t(`new.${name}.title`)}</h3><p>{t(`new.${name}.text`)}</p></div>)}
      </div>
      <div className="tasks-dialog-footer"><span /><button type="button" className="close-dialog-button" onClick={onClose}>{t('new.gotit')}</button></div>
    </section>
  </div>
}

function AboutDialog({ onClose }) {
  const { t } = useI18n()
  const ref = useRef(null)
  const fileRef = useRef(null)
  const [dataNote, setDataNote] = useState('')
  const [pending, setPending] = useState(null)
  const saveBackup = () => {
    try {
      const blob = new Blob([JSON.stringify(exportBackup(), null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url; link.download = `quietly-backup-${localDateKey()}.json`
      document.body.appendChild(link); link.click(); link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      setDataNote(t('about.data.saved'))
    } catch { setDataNote(t('about.data.bad')) }
  }
  const pickFile = async event => {
    const file = event.target.files?.[0]; event.target.value = ''
    if (!file) return
    try {
      if (file.size > 3000000) throw new Error('too big')
      const backup = JSON.parse(await file.text())
      if (!checkBackup(backup)) throw new Error('bad')
      setPending(backup); setDataNote(t('about.data.confirm'))
    } catch { setPending(null); setDataNote(t('about.data.bad')) }
  }
  const confirmRestore = () => {
    if (!pending) return
    if (importBackup(pending).ok) { setDataNote(t('about.data.done')); setTimeout(() => window.location.reload(), 600) } else setDataNote(t('about.data.bad'))
  }
  useEffect(() => {
    ref.current?.focus()
    const handler = event => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onClose])
  return <div className="dialog-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}>
    <section className="tasks-dialog about-dialog" ref={ref} tabIndex={-1} style={{ outline: 'none' }} role="dialog" aria-modal="true" aria-labelledby="about-dialog-title">
      <div className="dialog-topline"><div className="panel-label">{t('about.label')}</div><button type="button" className="dialog-close" onClick={onClose} aria-label={t('about.close')}>×</button></div>
      <h2 id="about-dialog-title">{t('about.title')}</h2><p className="dialog-description">{t('about.desc')}</p>
      <div className="about-points">
        {[1, 2, 3, 4, 5, 6].map(n => <div className="about-point" key={n}><h3>{t(`about.p${n}.title`)}</h3><p>{t(`about.p${n}.text`)}</p></div>)}
      </div>
      <div className="about-data">
        <h3>{t('about.data.title')}</h3><p>{t('about.data.text')}</p>
        <div className="about-data-actions">
          <button type="button" onClick={saveBackup}>{t('about.data.export')}</button>
          <button type="button" onClick={() => { setPending(null); setDataNote(''); fileRef.current?.click() }}>{t('about.data.import')}</button>
          {pending && <button type="button" className="confirm" onClick={confirmRestore}>{t('about.data.confirmButton')}</button>}
          <input ref={fileRef} type="file" accept="application/json,.json" onChange={pickFile} hidden />
        </div>
        {dataNote && <p className="about-data-note" role="status">{dataNote}</p>}
      </div>
      <div className="tasks-dialog-footer"><a className="about-github" href="https://github.com/JigsawA149/quietly" target="_blank" rel="noopener noreferrer">{t('about.github')} ↗</a><button type="button" className="close-dialog-button" onClick={onClose}>{t('dialog.done')}</button></div>
    </section>
  </div>
}

function ThemeDialog({ currentTheme, onSelect, onClose }) {
  const { t } = useI18n()
  useEffect(() => {
    const handler = event => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onClose])
  return <div className="dialog-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}>
    <section className="tasks-dialog theme-dialog" role="dialog" aria-modal="true" aria-labelledby="theme-dialog-title">
      <div className="dialog-topline"><div className="panel-label">{t('theme.label')}</div><button type="button" className="dialog-close" onClick={onClose} aria-label={t('theme.close')}>×</button></div>
      <h2 id="theme-dialog-title">{t('theme.title')}</h2><p className="dialog-description">{t('theme.desc')}</p>
      <div className="theme-options">{THEMES.map(theme => <button type="button" key={theme.id} className={`theme-option ${currentTheme === theme.id ? 'selected' : ''}`} onClick={() => onSelect(theme.id)} aria-pressed={currentTheme === theme.id}>
        <span className="theme-swatches">{theme.colors.map((color, index) => <span key={index} style={{ backgroundColor: color }} />)}</span>
        <span className="theme-option-name">{t(`theme.${theme.id}.name`)}</span><span className="theme-option-mood">{t(`theme.${theme.id}.mood`)}</span>{currentTheme === theme.id && <span className="theme-selected">{t('theme.active')}</span>}
      </button>)}</div>
      <div className="tasks-dialog-footer"><span>{t('theme.saved')}</span><button type="button" className="close-dialog-button" onClick={onClose}>{t('dialog.done')}</button></div>
    </section>
  </div>
}

const BACKGROUNDS = [
  { id: 'none', category: 'minimal', image: '' },
  { id: 'live-aurora', category: 'living', image: '', scene: 'aurora', thumb: 'radial-gradient(60% 80% at 25% 30%, rgba(80,200,160,.55), transparent 70%), radial-gradient(60% 80% at 75% 60%, rgba(120,110,220,.5), transparent 70%), linear-gradient(#0b1424,#101d2e)' },
  { id: 'live-fireflies', category: 'living', image: '', scene: 'fireflies', thumb: 'radial-gradient(circle at 30% 60%, rgba(226,230,140,.9) 0 2px, transparent 5px), radial-gradient(circle at 62% 38%, rgba(226,230,140,.8) 0 2px, transparent 5px), radial-gradient(circle at 78% 70%, rgba(226,230,140,.8) 0 2px, transparent 5px), linear-gradient(#0b1710,#1a2e20)' },
  { id: 'live-rain', category: 'living', image: '', scene: 'rain', thumb: 'repeating-linear-gradient(100deg, transparent 0 9px, rgba(190,215,225,.28) 9px 10px), linear-gradient(#0d1b22,#1b3640)' },
  { id: 'live-snow', category: 'living', image: '', scene: 'snow', thumb: 'radial-gradient(circle at 25% 30%, rgba(255,255,255,.9) 0 1.5px, transparent 3px), radial-gradient(circle at 60% 55%, rgba(255,255,255,.8) 0 2px, transparent 4px), radial-gradient(circle at 80% 25%, rgba(255,255,255,.8) 0 1.5px, transparent 3px), linear-gradient(#0f1829,#24375a)' },
  { id: 'live-embers', category: 'living', image: '', scene: 'embers', thumb: 'radial-gradient(70% 60% at 50% 100%, rgba(255,140,60,.55), transparent 70%), linear-gradient(#150b07,#2e170d)' },
  { id: 'live-lights', category: 'christmas', image: '', scene: 'lights', thumb: 'radial-gradient(circle at 18% 38%, rgba(255,214,140,.95) 0 2px, transparent 6px), radial-gradient(circle at 38% 52%, rgba(255,100,90,.95) 0 2px, transparent 6px), radial-gradient(circle at 58% 48%, rgba(130,225,150,.95) 0 2px, transparent 6px), radial-gradient(circle at 80% 36%, rgba(255,214,140,.95) 0 2px, transparent 6px), linear-gradient(#120d16,#24151b)' },
  { id: 'live-eve', category: 'christmas', image: '', scene: 'eve', thumb: 'radial-gradient(circle at 76% 20%, rgba(255,240,190,.95) 0 2px, transparent 8px), linear-gradient(160deg, transparent 58%, #070d1a 59%), linear-gradient(#0c1426,#22355a)' },
  { id: 'live-glow', category: 'christmas', image: '', scene: 'glow', thumb: 'radial-gradient(circle at 25% 40%, rgba(230,70,70,.55) 0 14px, transparent 26px), radial-gradient(circle at 62% 62%, rgba(240,190,90,.55) 0 16px, transparent 28px), radial-gradient(circle at 78% 30%, rgba(90,190,120,.45) 0 12px, transparent 24px), linear-gradient(#150a0e,#2c1319)' },
  { id: 'hemlock-path', category: 'nature', image: '/backgrounds/hemlock-path.jpg' },
  { id: 'mossy-stream', category: 'nature', image: '/backgrounds/mossy-stream.jpg' },
  { id: 'candlelit-window', category: 'cozy', image: '/backgrounds/candlelit-window.jpg' },
  { id: 'reading-corner', category: 'cozy', image: '/backgrounds/reading-corner.jpg' },
  { id: 'window-nook', category: 'cozy', image: '/backgrounds/window-nook.jpg' },
  { id: 'rainy-evening', category: 'weather', image: '/backgrounds/rainy-evening.jpg' },
  { id: 'teal-fog', category: 'weather', image: '/backgrounds/teal-fog.jpg' },
  { id: 'loch-dusk', category: 'nature', image: '/backgrounds/loch-dusk.jpg' },
  { id: 'skye-cottage', category: 'nature', image: '/backgrounds/skye-cottage.jpg' },
  { id: 'golden-loch', category: 'nature', image: '/backgrounds/golden-loch.jpg' },
  { id: 'snowfall-forest', category: 'weather', image: '/backgrounds/snowfall-forest.jpg' },
  { id: 'snowy-path', category: 'weather', image: '/backgrounds/snowy-path.jpg' },
  { id: 'fireside-christmas', category: 'christmas', image: '/backgrounds/fireside-christmas.jpg' },
  { id: 'gothic-christmas', category: 'christmas', image: '/backgrounds/gothic-christmas.jpg' },
  { id: 'long-library', category: 'dark', image: '/backgrounds/long-library.jpg' },
  { id: 'arched-window-study', category: 'dark', image: '/backgrounds/arched-window-study.jpg' },
  { id: 'candlelit-parlour', category: 'dark', image: '/backgrounds/candlelit-parlour.jpg' },
  { id: 'lantern-courtyard', category: 'dark', image: '/backgrounds/lantern-courtyard.jpg' },
]

function BackgroundDialog({ currentBackground, onSelect, onClose }) {
  const { t } = useI18n()
  const categories = ['all', ...new Set(BACKGROUNDS.map(item => item.category))]
  const [category, setCategory] = useState(() => {
    const saved = readStored('bg-category', null).value
    if (categories.includes(saved)) return saved
    const current = BACKGROUNDS.find(item => item.id === currentBackground)
    return current && categories.includes(current.category) ? current.category : 'all'
  })
  const chooseCategory = item => { setCategory(item); writeStored('bg-category', item) }
  const visibleBackgrounds = category === 'all' ? BACKGROUNDS : BACKGROUNDS.filter(item => item.category === category)
  useEffect(() => {
    const handler = event => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onClose])
  return <div className="dialog-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}>
    <section className="tasks-dialog background-dialog" role="dialog" aria-modal="true" aria-labelledby="background-dialog-title">
      <div className="dialog-topline"><div className="panel-label">{t('bg.label')}</div><button type="button" className="dialog-close" onClick={onClose} aria-label={t('bg.close')}>×</button></div>
      <h2 id="background-dialog-title">{t('bg.title')}</h2><p className="dialog-description">{t('bg.desc')}</p>
      <div className="background-layout">
        <div className="background-categories" role="group" aria-label={t('bg.categories')} onKeyDown={event => {
          const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key]
          if (!step) return
          event.preventDefault(); event.stopPropagation()
          const next = (categories.indexOf(category) + step + categories.length) % categories.length
          chooseCategory(categories[next])
          const buttons = event.currentTarget.querySelectorAll('button'); window.setTimeout(() => buttons[next]?.focus(), 0)
        }}>{categories.map(item => <button type="button" key={item} aria-pressed={category === item} className={`background-category ${category === item ? 'active' : ''}`} onClick={() => chooseCategory(item)}>{t(`cat.${item}`)}</button>)}</div>
        <div className="background-options">{visibleBackgrounds.map(item => <button type="button" key={item.id} className={`background-option ${currentBackground === item.id ? 'selected' : ''}`} onClick={() => onSelect(item.id)} aria-pressed={currentBackground === item.id}>
          <span className="background-thumb" style={item.image ? { backgroundImage: `linear-gradient(rgba(10,18,14,.18),rgba(10,18,14,.3)), url("${item.image}")` } : item.thumb ? { background: item.thumb } : undefined}><span>{item.id === 'none' ? 'QUIETLY' : ''}</span></span>
          <span className="background-option-name">{t(`bg.${item.id}.name`)}</span><span className="background-option-mood">{t(`bg.${item.id}.mood`)}</span>{currentBackground === item.id && <span className="theme-selected">{t('bg.selected')}</span>}
        </button>)}</div>
      </div>
      <div className="tasks-dialog-footer"><span>{t('bg.saved')}</span><button type="button" className="close-dialog-button" onClick={onClose}>{t('dialog.done')}</button></div>
    </section>
  </div>
}

const PHOTO_PALETTES = {
  'hemlock-path': { cream:'#e2edde', sage:'#b5cbae', gold:'#a8c89d', muted:'#c2d0be', panel:'rgba(36,42,34,0.72)', border:'rgba(198,217,191,0.18)', deep:'#131811', 'gold-rgb':'168,200,157', 'sage-rgb':'181,203,174', 'tint-rgb':'198,217,191', 'ink-rgb':'9,12,8', 'dialog-a':'rgba(41,48,39,0.98)', 'dialog-b':'rgba(22,25,20,0.98)', 'panel-hover':'rgba(46,54,43,0.78)', 'card-a':'rgba(46,54,43,0.72)', 'card-b':'rgba(29,34,27,0.62)', 'focus-a':'rgba(48,57,45,0.7)', 'focus-b':'rgba(29,34,27,0.62)', shade:'rgba(12,15,10,0.5)' },
  'mossy-stream': { cream:'#e9edde', sage:'#c2cbae', gold:'#bbc89d', muted:'#cad0be', panel:'rgba(40,42,34,0.72)', border:'rgba(210,217,191,0.18)', deep:'#161811', 'gold-rgb':'187,200,157', 'sage-rgb':'194,203,174', 'tint-rgb':'210,217,191', 'ink-rgb':'11,12,7', 'dialog-a':'rgba(45,48,39,0.98)', 'dialog-b':'rgba(24,25,20,0.98)', 'panel-hover':'rgba(51,54,43,0.78)', 'card-a':'rgba(51,54,43,0.72)', 'card-b':'rgba(32,34,27,0.62)', 'focus-a':'rgba(53,57,45,0.7)', 'focus-b':'rgba(32,34,27,0.62)', shade:'rgba(14,15,10,0.5)' },
  'candlelit-window': { cream:'#ede7de', sage:'#cbbfae', gold:'#cab69b', muted:'#d0c8be', panel:'rgba(44,39,33,0.72)', border:'rgba(217,206,191,0.18)', deep:'#191510', 'gold-rgb':'202,182,155', 'sage-rgb':'203,191,174', 'tint-rgb':'217,206,191', 'ink-rgb':'13,11,8', 'dialog-a':'rgba(49,44,37,0.98)', 'dialog-b':'rgba(26,23,20,0.98)', 'panel-hover':'rgba(55,50,42,0.78)', 'card-a':'rgba(55,50,42,0.72)', 'card-b':'rgba(35,31,26,0.62)', 'focus-a':'rgba(59,52,43,0.7)', 'focus-b':'rgba(35,31,26,0.62)', shade:'rgba(16,13,10,0.5)' },
  'reading-corner': { cream:'#ede4de', sage:'#cbbaae', gold:'#cfae96', muted:'#d0c5be', panel:'rgba(45,37,32,0.72)', border:'rgba(217,202,191,0.18)', deep:'#1a130f', 'gold-rgb':'207,174,150', 'sage-rgb':'203,186,174', 'tint-rgb':'217,202,191', 'ink-rgb':'13,10,7', 'dialog-a':'rgba(51,42,36,0.98)', 'dialog-b':'rgba(27,22,19,0.98)', 'panel-hover':'rgba(57,47,40,0.78)', 'card-a':'rgba(57,47,40,0.72)', 'card-b':'rgba(36,30,25,0.62)', 'focus-a':'rgba(61,49,41,0.7)', 'focus-b':'rgba(36,30,25,0.62)', shade:'rgba(16,12,9,0.5)' },
  'window-nook': { cream:'#eddedf', sage:'#cbaeb1', gold:'#d0959a', muted:'#d0bebf', panel:'rgba(47,29,31,0.72)', border:'rgba(217,191,193,0.18)', deep:'#1b0e0f', 'gold-rgb':'208,149,154', 'sage-rgb':'203,174,177', 'tint-rgb':'217,191,193', 'ink-rgb':'13,7,8', 'dialog-a':'rgba(54,33,35,0.98)', 'dialog-b':'rgba(28,17,18,0.98)', 'panel-hover':'rgba(60,37,39,0.78)', 'card-a':'rgba(60,37,39,0.72)', 'card-b':'rgba(38,23,24,0.62)', 'focus-a':'rgba(65,37,39,0.7)', 'focus-b':'rgba(38,23,24,0.62)', shade:'rgba(17,9,10,0.5)' },
  'rainy-evening': { cream:'#ede4de', sage:'#cbbaae', gold:'#caaf9b', muted:'#d0c5be', panel:'rgba(44,37,33,0.72)', border:'rgba(217,202,191,0.18)', deep:'#191410', 'gold-rgb':'202,175,155', 'sage-rgb':'203,186,174', 'tint-rgb':'217,202,191', 'ink-rgb':'13,10,8', 'dialog-a':'rgba(50,42,37,0.98)', 'dialog-b':'rgba(26,22,20,0.98)', 'panel-hover':'rgba(55,47,42,0.78)', 'card-a':'rgba(55,47,42,0.72)', 'card-b':'rgba(35,30,26,0.62)', 'focus-a':'rgba(59,50,43,0.7)', 'focus-b':'rgba(35,30,26,0.62)', shade:'rgba(16,12,10,0.5)' },
  'teal-fog': { cream:'#dee9ed', sage:'#aec4cb', gold:'#95c1d0', muted:'#becbd0', panel:'rgba(27,44,50,0.72)', border:'rgba(191,210,217,0.18)', deep:'#0e171b', 'gold-rgb':'149,193,208', 'sage-rgb':'174,196,203', 'tint-rgb':'191,210,217', 'ink-rgb':'7,12,13', 'dialog-a':'rgba(30,50,56,0.98)', 'dialog-b':'rgba(16,26,30,0.98)', 'panel-hover':'rgba(34,56,63,0.78)', 'card-a':'rgba(34,56,63,0.72)', 'card-b':'rgba(21,35,40,0.62)', 'focus-a':'rgba(33,60,69,0.7)', 'focus-b':'rgba(21,35,40,0.62)', shade:'rgba(9,15,17,0.5)' },
  'loch-dusk': { cream:'#dee2ed', sage:'#aeb5cb', gold:'#95a4d0', muted:'#bec2d0', panel:'rgba(27,33,50,0.72)', border:'rgba(191,198,217,0.18)', deep:'#0e111b', 'gold-rgb':'149,164,208', 'sage-rgb':'174,181,203', 'tint-rgb':'191,198,217', 'ink-rgb':'7,9,13', 'dialog-a':'rgba(30,37,56,0.98)', 'dialog-b':'rgba(16,20,30,0.98)', 'panel-hover':'rgba(34,41,63,0.78)', 'card-a':'rgba(34,41,63,0.72)', 'card-b':'rgba(21,26,40,0.62)', 'focus-a':'rgba(33,42,69,0.7)', 'focus-b':'rgba(21,26,40,0.62)', shade:'rgba(9,11,17,0.5)' },
  'skye-cottage': { cream:'#dee9ed', sage:'#aec4cb', gold:'#95c1d0', muted:'#becbd0', panel:'rgba(27,44,50,0.72)', border:'rgba(191,210,217,0.18)', deep:'#0e171b', 'gold-rgb':'149,193,208', 'sage-rgb':'174,196,203', 'tint-rgb':'191,210,217', 'ink-rgb':'7,12,13', 'dialog-a':'rgba(30,50,56,0.98)', 'dialog-b':'rgba(16,26,30,0.98)', 'panel-hover':'rgba(34,56,63,0.78)', 'card-a':'rgba(34,56,63,0.72)', 'card-b':'rgba(21,35,40,0.62)', 'focus-a':'rgba(33,60,69,0.7)', 'focus-b':'rgba(21,35,40,0.62)', shade:'rgba(9,15,17,0.5)' },
  'golden-loch': { cream:'#ede4de', sage:'#cbbaae', gold:'#d0ae95', muted:'#d0c5be', panel:'rgba(50,36,27,0.72)', border:'rgba(217,202,191,0.18)', deep:'#1b130e', 'gold-rgb':'208,174,149', 'sage-rgb':'203,186,174', 'tint-rgb':'217,202,191', 'ink-rgb':'13,10,7', 'dialog-a':'rgba(56,41,30,0.98)', 'dialog-b':'rgba(30,22,16,0.98)', 'panel-hover':'rgba(63,46,34,0.78)', 'card-a':'rgba(63,46,34,0.72)', 'card-b':'rgba(40,29,21,0.62)', 'focus-a':'rgba(69,48,33,0.7)', 'focus-b':'rgba(40,29,21,0.62)', shade:'rgba(17,12,9,0.5)' },
  'snowfall-forest': { cream:'#dedfed', sage:'#aeb1cb', gold:'#959ad0', muted:'#bebfd0', panel:'rgba(28,30,48,0.72)', border:'rgba(191,193,217,0.18)', deep:'#0e0f1b', 'gold-rgb':'149,154,208', 'sage-rgb':'174,177,203', 'tint-rgb':'191,193,217', 'ink-rgb':'7,8,13', 'dialog-a':'rgba(32,34,55,0.98)', 'dialog-b':'rgba(17,18,29,0.98)', 'panel-hover':'rgba(36,38,61,0.78)', 'card-a':'rgba(36,38,61,0.72)', 'card-b':'rgba(23,24,39,0.62)', 'focus-a':'rgba(35,38,67,0.7)', 'focus-b':'rgba(23,24,39,0.62)', shade:'rgba(9,10,17,0.5)' },
  'snowy-path': { cream:'#e3e5e8', sage:'#b8bcc1', gold:'#acb1b9', muted:'#c4c6ca', panel:'rgba(37,38,40,0.72)', border:'rgba(200,203,208,0.18)', deep:'#131416', 'gold-rgb':'172,177,185', 'sage-rgb':'184,188,193', 'tint-rgb':'200,203,208', 'ink-rgb':'9,10,11', 'dialog-a':'rgba(41,43,45,0.98)', 'dialog-b':'rgba(22,23,24,0.98)', 'panel-hover':'rgba(47,48,50,0.78)', 'card-a':'rgba(47,48,50,0.72)', 'card-b':'rgba(29,30,32,0.62)', 'focus-a':'rgba(49,51,53,0.7)', 'focus-b':'rgba(29,30,32,0.62)', shade:'rgba(12,13,14,0.5)' },
  'fireside-christmas': { cream:'#ede4de', sage:'#cbbaae', gold:'#d0ad95', muted:'#d0c5be', panel:'rgba(45,37,31,0.72)', border:'rgba(217,202,191,0.18)', deep:'#1b130e', 'gold-rgb':'208,173,149', 'sage-rgb':'203,186,174', 'tint-rgb':'217,202,191', 'ink-rgb':'13,10,7', 'dialog-a':'rgba(51,42,35,0.98)', 'dialog-b':'rgba(27,22,19,0.98)', 'panel-hover':'rgba(57,47,40,0.78)', 'card-a':'rgba(57,47,40,0.72)', 'card-b':'rgba(36,30,25,0.62)', 'focus-a':'rgba(62,49,40,0.7)', 'focus-b':'rgba(36,30,25,0.62)', shade:'rgba(17,12,9,0.5)' },
  'gothic-christmas': { cream:'#ede4de', sage:'#cbbaae', gold:'#c8af9d', muted:'#d0c5be', panel:'rgba(42,38,34,0.72)', border:'rgba(217,202,191,0.18)', deep:'#181411', 'gold-rgb':'200,175,157', 'sage-rgb':'203,186,174', 'tint-rgb':'217,202,191', 'ink-rgb':'12,10,9', 'dialog-a':'rgba(48,43,39,0.98)', 'dialog-b':'rgba(25,23,21,0.98)', 'panel-hover':'rgba(53,48,44,0.78)', 'card-a':'rgba(53,48,44,0.72)', 'card-b':'rgba(34,30,28,0.62)', 'focus-a':'rgba(57,50,45,0.7)', 'focus-b':'rgba(34,30,28,0.62)', shade:'rgba(15,12,11,0.5)' },
  'long-library': { cream:'#ede4de', sage:'#cbbaae', gold:'#c8af9d', muted:'#d0c5be', panel:'rgba(42,38,34,0.72)', border:'rgba(217,202,191,0.18)', deep:'#181411', 'gold-rgb':'200,175,157', 'sage-rgb':'203,186,174', 'tint-rgb':'217,202,191', 'ink-rgb':'12,10,8', 'dialog-a':'rgba(48,43,39,0.98)', 'dialog-b':'rgba(25,23,21,0.98)', 'panel-hover':'rgba(54,48,43,0.78)', 'card-a':'rgba(54,48,43,0.72)', 'card-b':'rgba(34,30,27,0.62)', 'focus-a':'rgba(57,50,45,0.7)', 'focus-b':'rgba(34,30,27,0.62)', shade:'rgba(15,12,10,0.5)' },
  'arched-window-study': { cream:'#ede4de', sage:'#cbbaae', gold:'#ceae97', muted:'#d0c5be', panel:'rgba(45,37,32,0.72)', border:'rgba(217,202,191,0.18)', deep:'#1a130f', 'gold-rgb':'206,174,151', 'sage-rgb':'203,186,174', 'tint-rgb':'217,202,191', 'ink-rgb':'13,10,7', 'dialog-a':'rgba(51,42,36,0.98)', 'dialog-b':'rgba(27,22,19,0.98)', 'panel-hover':'rgba(57,47,40,0.78)', 'card-a':'rgba(57,47,40,0.72)', 'card-b':'rgba(36,30,26,0.62)', 'focus-a':'rgba(61,49,41,0.7)', 'focus-b':'rgba(36,30,26,0.62)', shade:'rgba(16,12,9,0.5)' },
  'candlelit-parlour': { cream:'#ede2de', sage:'#cbb5ae', gold:'#c8a89d', muted:'#d0c2be', panel:'rgba(43,36,34,0.72)', border:'rgba(217,198,191,0.18)', deep:'#181311', 'gold-rgb':'200,168,157', 'sage-rgb':'203,181,174', 'tint-rgb':'217,198,191', 'ink-rgb':'12,9,8', 'dialog-a':'rgba(48,41,39,0.98)', 'dialog-b':'rgba(26,22,20,0.98)', 'panel-hover':'rgba(54,46,43,0.78)', 'card-a':'rgba(54,46,43,0.72)', 'card-b':'rgba(34,29,27,0.62)', 'focus-a':'rgba(58,48,44,0.7)', 'focus-b':'rgba(34,29,27,0.62)', shade:'rgba(15,12,10,0.5)' },
  'lantern-courtyard': { cream:'#ede2de', sage:'#cbb5ae', gold:'#caa79b', muted:'#d0c2be', panel:'rgba(44,36,33,0.72)', border:'rgba(217,198,191,0.18)', deep:'#191210', 'gold-rgb':'202,167,155', 'sage-rgb':'203,181,174', 'tint-rgb':'217,198,191', 'ink-rgb':'13,9,8', 'dialog-a':'rgba(49,40,37,0.98)', 'dialog-b':'rgba(26,21,20,0.98)', 'panel-hover':'rgba(55,45,42,0.78)', 'card-a':'rgba(55,45,42,0.72)', 'card-b':'rgba(35,28,26,0.62)', 'focus-a':'rgba(59,47,43,0.7)', 'focus-b':'rgba(35,28,26,0.62)', shade:'rgba(16,11,10,0.5)' },
}

PHOTO_PALETTES['live-aurora'] = PHOTO_PALETTES['loch-dusk']
PHOTO_PALETTES['live-fireflies'] = PHOTO_PALETTES['mossy-stream']
PHOTO_PALETTES['live-rain'] = PHOTO_PALETTES['teal-fog']
PHOTO_PALETTES['live-snow'] = PHOTO_PALETTES['snowfall-forest']
PHOTO_PALETTES['live-embers'] = PHOTO_PALETTES['candlelit-window']
PHOTO_PALETTES['live-lights'] = PHOTO_PALETTES['fireside-christmas']
PHOTO_PALETTES['live-eve'] = PHOTO_PALETTES['snowfall-forest']
PHOTO_PALETTES['live-glow'] = PHOTO_PALETTES['candlelit-window']
function paletteForBackground(id) { return PHOTO_PALETTES[id] || PHOTO_PALETTES['hemlock-path'] }

// Moving backgrounds, drawn with code (no video files): calm, about 30 frames a second,
// paused when the tab is hidden, and a single still frame if the system asks for reduced motion.
const SCENE_SKY = {
  aurora: ['#0a1322', '#12233a'],
  fireflies: ['#08130d', '#18291e'],
  rain: ['#0c1a21', '#1a3540'],
  snow: ['#0e1727', '#243759'],
  embers: ['#140a06', '#2c160c'],
  lights: ['#0e0a12', '#221419'],
  eve: ['#0a1124', '#1d2e52'],
  glow: ['#13080c', '#2b1219'],
}

function LiveBackground({ scene }) {
  const canvasRef = useRef(null)
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined
    const ctx = canvas.getContext('2d')
    if (!ctx) return undefined
    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let width = 0, height = 0, dpr = 1, raf = 0, last = 0, time = 0, things = []
    const low = document.createElement('canvas'); const lctx = low.getContext('2d')
    const rand = (a, b) => a + Math.random() * (b - a)

    const seed = () => {
      const area = width * height
      if (scene === 'fireflies') things = Array.from({ length: Math.max(18, Math.min(60, Math.round(area / 30000))) }, () => ({ x: rand(0, width), y: rand(height * 0.25, height), r: rand(1.2, 2.6), p: rand(0, 6.28), s: rand(0.4, 1.1), a: rand(0, 6.28) }))
      else if (scene === 'rain') things = Array.from({ length: Math.max(60, Math.min(220, Math.round(area / 9000))) }, () => ({ x: rand(0, width), y: rand(0, height), l: rand(12, 34), v: rand(520, 900), o: rand(0.12, 0.34) }))
      else if (scene === 'snow') things = Array.from({ length: Math.max(50, Math.min(170, Math.round(area / 12000))) }, () => ({ x: rand(0, width), y: rand(0, height), r: rand(0.8, 3), v: rand(18, 55), p: rand(0, 6.28), w: rand(0.3, 1) }))
      else if (scene === 'embers') things = Array.from({ length: Math.max(24, Math.min(80, Math.round(area / 24000))) }, () => ({ x: rand(0, width), y: rand(height * 0.4, height), r: rand(0.8, 2.2), v: rand(14, 42), p: rand(0, 6.28), life: rand(0, 1) }))
      else if (scene === 'eve') {
        things = Array.from({ length: Math.max(50, Math.min(150, Math.round(area / 13000))) }, () => ({ x: rand(0, width), y: rand(0, height), r: rand(0.8, 2.8), v: rand(16, 46), p: rand(0, 6.28), w: rand(0.3, 1) }))
        seedTrees()
      } else if (scene === 'lights') seedLights()
      else if (scene === 'glow') things = Array.from({ length: Math.max(14, Math.min(34, Math.round(area / 55000))) }, () => ({ x: rand(0, width), y: rand(0, height), r: rand(34, 110), vx: rand(-6, 6), vy: rand(-14, -4), p: rand(0, 6.28), s: rand(0.15, 0.45), rgb: ['235,75,75', '240,190,90', '95,195,125', '255,236,200'][Math.floor(rand(0, 4))] }))
      else things = []
    }

    // Christmas Eve: dark pines drawn once into a still layer, plus a few twinkling lights on the near trees
    let treeLayer = null, treeLights = []
    const seedTrees = () => {
      treeLayer = document.createElement('canvas'); treeLayer.width = Math.round(width * dpr); treeLayer.height = Math.round(height * dpr)
      const c = treeLayer.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0)
      treeLights = []
      const pine = (x, base, h, colour, lit) => {
        const w = h * 0.42
        c.fillStyle = colour
        for (let tier = 0; tier < 4; tier++) {
          const top = base - h + tier * h * 0.2, bottom = base - h * (0.62 - tier * 0.2) + h * 0.2, half = w * (0.35 + tier * 0.22) / 2
          c.beginPath(); c.moveTo(x, top); c.lineTo(x - half, bottom); c.lineTo(x + half, bottom); c.closePath(); c.fill()
          if (lit) for (let k = 0; k < 2; k++) treeLights.push({ x: x + rand(-half * 0.6, half * 0.6), y: rand(top + (bottom - top) * 0.3, bottom - 4), p: rand(0, 6.28), s: rand(0.6, 1.4), rgb: ['255,214,140', '255,110,100', '130,225,150'][Math.floor(rand(0, 3))] })
        }
        c.fillRect(x - 2, base - h * 0.08, 4, h * 0.1)
      }
      const far = '#0f1a33', near = '#070c18'
      c.fillStyle = far; c.beginPath(); c.moveTo(0, height); for (let x = 0; x <= width + 40; x += 40) c.lineTo(x, height * (0.86 + 0.03 * Math.sin(x * 0.004))); c.lineTo(width, height); c.closePath(); c.fill()
      for (let x = rand(0, 40); x < width + 40; x += rand(34, 62)) pine(x, height * 0.9, rand(height * 0.12, height * 0.2), far, false)
      c.fillStyle = near; c.beginPath(); c.moveTo(0, height); for (let x = 0; x <= width + 40; x += 40) c.lineTo(x, height * (0.95 + 0.02 * Math.sin(x * 0.006 + 2))); c.lineTo(width, height); c.closePath(); c.fill()
      for (let x = rand(10, 90); x < width + 60; x += rand(90, 190)) pine(x, height * 1.0, rand(height * 0.22, height * 0.4), near, true)
    }

    // Fairy lights: a few drooping strings across the top, bulbs placed once along each swag
    let swags = [], bulbs = []
    const seedLights = () => {
      swags = []; bulbs = []
      const rows = [{ y: 0.07, sag: 0.075, n: 0 }, { y: 0.2, sag: 0.09, n: 1 }, { y: 0.36, sag: 0.075, n: 2 }]
      const colours = ['255,214,140', '255,95,85', '125,225,150', '255,170,70']
      let ci = 0
      for (const row of rows) {
        const count = Math.max(2, Math.round(width / (360 + row.n * 40)))
        const span = width / count
        for (let i = -1; i <= count; i++) {
          const x0 = i * span + (row.n % 2 ? span * 0.5 : 0) - span * 0.25, x1 = x0 + span
          swags.push({ x0, x1, y: row.y * height, sag: row.sag * height })
          const bulbCount = Math.max(5, Math.round(span / 46))
          for (let b = 1; b < bulbCount; b++) { const u = b / bulbCount; bulbs.push({ swag: swags.length - 1, u, rgb: colours[ci++ % colours.length], p: rand(0, 6.28), s: rand(0.5, 1.3) }) }
        }
      }
    }

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      width = window.innerWidth; height = window.innerHeight
      canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr)
      low.width = Math.max(16, Math.ceil(width / 8)); low.height = Math.max(16, Math.ceil(height / 8))
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      seed()
    }

    const sky = () => {
      const [top, bottom] = SCENE_SKY[scene] || SCENE_SKY.aurora
      const g = ctx.createLinearGradient(0, 0, 0, height)
      g.addColorStop(0, top); g.addColorStop(1, bottom)
      ctx.globalCompositeOperation = 'source-over'
      ctx.fillStyle = g; ctx.fillRect(0, 0, width, height)
    }

    const glow = (x, y, radius, rgb, alpha) => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, radius)
      g.addColorStop(0, `rgba(${rgb},${alpha})`); g.addColorStop(1, `rgba(${rgb},0)`)
      ctx.fillStyle = g; ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2)
    }

    const draw = (dt) => {
      sky()
      const t = time
      if (scene === 'aurora') {
        ctx.globalCompositeOperation = 'lighter'
        const big = Math.max(width, height)
        glow(width * (0.25 + 0.14 * Math.sin(t * 0.22)), height * (0.35 + 0.08 * Math.cos(t * 0.27)), big * 0.55, '70,200,160', 0.2)
        glow(width * (0.72 + 0.12 * Math.cos(t * 0.19)), height * (0.5 + 0.1 * Math.sin(t * 0.24)), big * 0.5, '120,110,225', 0.18)
        const ribbons = [
          { rgb: '80,230,170', y: 0.26, amp: 0.08, h: 0.30, speed: 0.42, ph: 0, a: 0.34 },
          { rgb: '100,170,235', y: 0.34, amp: 0.07, h: 0.26, speed: 0.33, ph: 2.1, a: 0.26 },
          { rgb: '160,120,240', y: 0.22, amp: 0.09, h: 0.24, speed: 0.28, ph: 4.2, a: 0.22 },
        ]
        if (lctx) {
          lctx.setTransform(1, 0, 0, 1, 0, 0)
          lctx.clearRect(0, 0, low.width, low.height)
          lctx.globalCompositeOperation = 'lighter'
          for (const r of ribbons) {
            for (let x = 0; x < low.width; x++) {
              const u = x / low.width
              const wave = Math.sin(u * 5 + t * r.speed + r.ph) * 0.6 + Math.sin(u * 11 - t * r.speed * 1.3 + r.ph) * 0.4
              const top = low.height * (r.y + r.amp * wave)
              const hh = low.height * r.h * (0.65 + 0.35 * Math.sin(u * 3.2 + t * r.speed * 0.8 + r.ph))
              const g = lctx.createLinearGradient(0, top, 0, top + hh)
              g.addColorStop(0, `rgba(${r.rgb},0)`); g.addColorStop(0.35, `rgba(${r.rgb},${r.a})`); g.addColorStop(1, `rgba(${r.rgb},0)`)
              lctx.fillStyle = g; lctx.fillRect(x, top, 1, hh)
            }
          }
          ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'
          ctx.drawImage(low, 0, 0, width, height)
        }
        ctx.globalCompositeOperation = 'source-over'
      } else if (scene === 'fireflies') {
        glow(width * 0.5, height * 1.05, Math.max(width, height) * 0.7, '60,90,50', 0.18)
        ctx.globalCompositeOperation = 'lighter'
        for (const f of things) {
          f.a += dt * 0.25 * f.s; f.p += dt * 0.9 * f.s
          f.x += Math.cos(f.a) * 14 * dt * f.s; f.y += Math.sin(f.a * 0.8) * 10 * dt * f.s
          if (f.x < -20) f.x = width + 20; if (f.x > width + 20) f.x = -20
          if (f.y < height * 0.15) f.y = height; if (f.y > height + 20) f.y = height * 0.2
          const pulse = 0.35 + 0.65 * Math.max(0, Math.sin(f.p))
          glow(f.x, f.y, 26 * f.r * 0.6 + 8, '226,232,140', 0.55 * pulse)
          ctx.fillStyle = `rgba(250,250,190,${0.9 * pulse})`; ctx.beginPath(); ctx.arc(f.x, f.y, f.r * 0.7, 0, 6.283); ctx.fill()
        }
        ctx.globalCompositeOperation = 'source-over'
      } else if (scene === 'rain') {
        glow(width * 0.5, height * 1.1, Math.max(width, height) * 0.7, '90,140,150', 0.14)
        ctx.lineWidth = 1; ctx.lineCap = 'round'
        for (const d of things) {
          d.y += d.v * dt; d.x -= d.v * dt * 0.12
          if (d.y > height + 40) { d.y = -d.l; d.x = rand(0, width + 80) }
          if (d.x < -40) d.x = width + 40
          ctx.strokeStyle = `rgba(190,215,225,${d.o})`
          ctx.beginPath(); ctx.moveTo(d.x, d.y); ctx.lineTo(d.x + d.l * 0.12, d.y - d.l); ctx.stroke()
        }
      } else if (scene === 'snow') {
        glow(width * 0.5, height * 1.05, Math.max(width, height) * 0.7, '110,140,200', 0.13)
        ctx.fillStyle = 'rgba(255,255,255,1)'
        for (const f of things) {
          f.p += dt * f.w; f.y += f.v * dt; f.x += Math.sin(f.p) * 14 * dt
          if (f.y > height + 6) { f.y = -6; f.x = rand(0, width) }
          if (f.x > width + 6) f.x = -6; if (f.x < -6) f.x = width + 6
          ctx.globalAlpha = Math.min(0.9, 0.25 + f.r * 0.22)
          ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.283); ctx.fill()
        }
        ctx.globalAlpha = 1
      } else if (scene === 'embers') {
        const flicker = 0.85 + 0.15 * Math.sin(t * 1.3) * Math.sin(t * 0.7 + 1)
        glow(width * 0.5, height * 1.08, Math.max(width, height) * 0.75, '255,130,50', 0.34 * flicker)
        glow(width * 0.5, height * 1.02, Math.max(width, height) * 0.4, '255,170,80', 0.2 * flicker)
        ctx.globalCompositeOperation = 'lighter'
        for (const e of things) {
          e.life += dt * 0.12; e.p += dt
          e.y -= e.v * dt; e.x += Math.sin(e.p * 0.9) * 10 * dt
          if (e.y < -10 || e.life > 1) { e.y = height + rand(0, 40); e.x = rand(0, width); e.life = 0 }
          const fade = Math.sin(Math.min(1, e.life) * Math.PI)
          glow(e.x, e.y, 10 * e.r, '255,150,70', 0.5 * fade)
          ctx.fillStyle = `rgba(255,205,140,${0.85 * fade})`; ctx.beginPath(); ctx.arc(e.x, e.y, e.r * 0.6, 0, 6.283); ctx.fill()
        }
        ctx.globalCompositeOperation = 'source-over'
      } else if (scene === 'lights') {
        glow(width * 0.5, 0, Math.max(width, height) * 0.7, '255,170,90', 0.08)
        const at = (s, u) => ({ x: s.x0 + (s.x1 - s.x0) * u, y: s.y + s.sag * Math.sin(u * Math.PI) + Math.sin(t * 0.3 + s.x0 * 0.01 + u * 3) * 2 })
        ctx.strokeStyle = 'rgba(20,12,14,0.9)'; ctx.lineWidth = 1.4
        for (const s of swags) { ctx.beginPath(); for (let k = 0; k <= 24; k++) { const q = at(s, k / 24); if (k) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y) } ctx.stroke() }
        ctx.globalCompositeOperation = 'lighter'
        for (const b of bulbs) {
          const q = at(swags[b.swag], b.u)
          const tw = 0.55 + 0.45 * Math.sin(t * b.s + b.p)
          glow(q.x, q.y + 4, 30, b.rgb, 0.4 * tw)
          ctx.fillStyle = `rgba(${b.rgb},${0.55 + 0.4 * tw})`; ctx.beginPath(); ctx.arc(q.x, q.y + 4, 2.6, 0, 6.283); ctx.fill()
        }
        ctx.globalCompositeOperation = 'source-over'
      } else if (scene === 'eve') {
        ctx.globalCompositeOperation = 'lighter'
        const sx = width * 0.972, sy = height * 0.13, pulse = 0.8 + 0.2 * Math.sin(t * 0.9)
        glow(sx, sy, Math.max(width, height) * 0.16, '255,236,180', 0.34 * pulse)
        glow(sx, sy, 22, '255,248,220', 0.9)
        ctx.strokeStyle = `rgba(255,244,210,${0.55 * pulse})`; ctx.lineWidth = 1.2
        ctx.beginPath(); ctx.moveTo(sx - 30 * pulse, sy); ctx.lineTo(sx + 30 * pulse, sy); ctx.moveTo(sx, sy - 30 * pulse); ctx.lineTo(sx, sy + 30 * pulse); ctx.stroke()
        ctx.globalCompositeOperation = 'source-over'
        if (treeLayer) ctx.drawImage(treeLayer, 0, 0, width, height)
        ctx.globalCompositeOperation = 'lighter'
        for (const l of treeLights) { const tw = 0.5 + 0.5 * Math.sin(t * l.s + l.p); glow(l.x, l.y, 16, l.rgb, 0.5 * tw); ctx.fillStyle = `rgba(${l.rgb},${0.5 + 0.45 * tw})`; ctx.beginPath(); ctx.arc(l.x, l.y, 1.8, 0, 6.283); ctx.fill() }
        ctx.globalCompositeOperation = 'source-over'
        ctx.fillStyle = 'rgba(255,255,255,1)'
        for (const f of things) {
          f.p += dt * f.w; f.y += f.v * dt; f.x += Math.sin(f.p) * 12 * dt
          if (f.y > height + 6) { f.y = -6; f.x = rand(0, width) }
          if (f.x > width + 6) f.x = -6; if (f.x < -6) f.x = width + 6
          ctx.globalAlpha = Math.min(0.9, 0.25 + f.r * 0.22)
          ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.283); ctx.fill()
        }
        ctx.globalAlpha = 1
      } else if (scene === 'glow') {
        ctx.globalCompositeOperation = 'lighter'
        for (const o of things) {
          o.p += dt * o.s; o.x += o.vx * dt; o.y += o.vy * dt
          if (o.y < -o.r) { o.y = height + o.r; o.x = rand(0, width) }
          if (o.x < -o.r) o.x = width + o.r; if (o.x > width + o.r) o.x = -o.r
          const a = 0.1 + 0.07 * Math.sin(o.p)
          const g = ctx.createRadialGradient(o.x, o.y, 0, o.x, o.y, o.r)
          g.addColorStop(0, `rgba(${o.rgb},${a * 0.6})`); g.addColorStop(0.8, `rgba(${o.rgb},${a})`); g.addColorStop(1, `rgba(${o.rgb},0)`)
          ctx.fillStyle = g; ctx.beginPath(); ctx.arc(o.x, o.y, o.r, 0, 6.283); ctx.fill()
        }
        ctx.globalCompositeOperation = 'source-over'
      }
    }

    const frame = (now) => {
      raf = requestAnimationFrame(frame)
      if (document.hidden) { last = 0; return }
      if (!last) last = now
      const elapsed = now - last
      if (elapsed < 33) return
      last = now
      const dt = Math.min(elapsed / 1000, 0.1)
      time += dt
      draw(dt)
    }

    resize()
    if (reduced) { draw(0.016) }
    else raf = requestAnimationFrame(frame)
    const onResize = () => { resize(); if (reduced) draw(0.016) }
    window.addEventListener('resize', onResize)
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', onResize) }
  }, [scene])
  return <canvas ref={canvasRef} className="live-background" aria-hidden="true" />
}



const SOUND_DEFS = [
  { id: 'rain', base: 1.8 },
  { id: 'brown', base: 0.9 },
  { id: 'forest', base: 2.2 },
]

function makeLoopBuffer(ctx, seconds, fill) {
  const rate = ctx.sampleRate
  const fade = Math.floor(rate * 1.2)
  const n = Math.floor(rate * seconds)
  const raw = new Float32Array(n + fade)
  fill(raw)
  let peak = 0
  for (let i = 0; i < raw.length; i++) peak = Math.max(peak, Math.abs(raw[i]))
  const scale = peak > 0 ? 0.9 / peak : 1
  const buffer = ctx.createBuffer(1, n, rate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < n; i++) data[i] = raw[i] * scale
  for (let i = 0; i < fade; i++) { const t = i / fade; data[i] = (raw[i] * Math.sqrt(t) + raw[n + i] * Math.sqrt(1 - t)) * scale }
  return buffer
}
const fillWhite = raw => { for (let i = 0; i < raw.length; i++) raw[i] = Math.random() * 2 - 1 }
const fillPink = raw => {
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0
  for (let i = 0; i < raw.length; i++) {
    const w = Math.random() * 2 - 1
    b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852
    b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898
    raw[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11
    b6 = w * 0.115926
  }
}
const fillBrown = raw => { let last = 0; for (let i = 0; i < raw.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; raw[i] = last * 3.5 } }

function buildLayer(id, ctx, B, out) {
  const nodes = []
  const state = { interval: null, timeout: null }
  const src = buf => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(0, Math.random() * buf.duration); nodes.push(s); return s }
  const filter = (type, freq, q) => { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; if (q) f.Q.value = q; return f }
  const gain = v => { const g = ctx.createGain(); g.gain.value = v; return g }
  const lfo = (freq, depth, param) => { const o = ctx.createOscillator(); o.frequency.value = freq; o.connect(gain(depth)).connect(param); o.start(); nodes.push(o) }

  if (id === 'rain') {
    const bed = gain(0.5)
    src(B.pink).connect(filter('highpass', 450)).connect(filter('lowpass', 7000)).connect(bed).connect(out)
    lfo(0.07, 0.07, bed.gain)
    src(B.white).connect(filter('bandpass', 4200, 0.5)).connect(gain(0.08)).connect(out)
    src(B.brown).connect(filter('lowpass', 220)).connect(gain(0.3)).connect(out)
    const drop = t => {
      const s = ctx.createBufferSource(); s.buffer = B.white
      const g = ctx.createGain(); const peak = 0.04 + Math.random() * 0.14
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.02 + Math.random() * 0.05)
      const p = ctx.createStereoPanner(); p.pan.value = Math.random() * 1.6 - 0.8
      s.connect(filter('bandpass', 1200 + Math.random() * 4300, 1 + Math.random() * 2.5)).connect(g).connect(p).connect(out)
      s.start(t, Math.random() * 5); s.stop(t + 0.12)
    }
    let nextT = ctx.currentTime
    const pump = () => {
      const horizon = ctx.currentTime + 1.2
      if (nextT < ctx.currentTime) nextT = ctx.currentTime
      while (nextT < horizon) { drop(nextT); nextT += -Math.log(1 - Math.random()) / 55 }
    }
    pump(); state.interval = setInterval(pump, 300)
  }

  if (id === 'brown') {
    src(B.brown).connect(filter('lowpass', 1100, 0.3)).connect(gain(1)).connect(out)
  }

  if (id === 'forest') {
    const w1 = gain(0.5); src(B.pink).connect(filter('bandpass', 380, 0.7)).connect(w1).connect(out); lfo(0.09, 0.35, w1.gain)
    const w2 = gain(0.18); src(B.pink).connect(filter('bandpass', 1000, 0.6)).connect(w2).connect(out); lfo(0.06, 0.12, w2.gain)
    const leaves = gain(0.05); src(B.white).connect(filter('highpass', 3800)).connect(filter('lowpass', 8500)).connect(leaves).connect(out); lfo(0.17, 0.03, leaves.gain)
    const bus = gain(1.2); bus.connect(out)
    const dly = ctx.createDelay(1); dly.delayTime.value = 0.23
    const fb = gain(0.3), lp = filter('lowpass', 3200), wet = gain(0.4)
    dly.connect(lp); lp.connect(fb); fb.connect(dly); lp.connect(wet); wet.connect(out); bus.connect(dly)
    const chirp = (t, f0, f1, dur, peak, pan) => {
      const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
      const p = ctx.createStereoPanner(); p.pan.value = pan
      g.connect(p).connect(bus)
      ;[[1, 1], [2.01, 0.22]].forEach(([mult, level]) => {
        const o = ctx.createOscillator(); o.type = 'sine'
        o.frequency.setValueAtTime(f0 * mult, t); o.frequency.exponentialRampToValueAtTime(f1 * mult, t + dur)
        o.connect(gain(level)).connect(g); o.start(t); o.stop(t + dur + 0.05)
      })
    }
    const phrase = () => {
      const t = ctx.currentTime + 0.05, pan = Math.random() * 1.4 - 0.7, base = 2200 + Math.random() * 2200, kind = Math.random()
      if (kind < 0.55) { const n = 2 + Math.floor(Math.random() * 4); for (let i = 0; i < n; i++) chirp(t + i * (0.12 + Math.random() * 0.05), base * (1 + Math.random() * 0.06), base * (1.25 + Math.random() * 0.2), 0.07 + Math.random() * 0.05, 0.07, pan) }
      else if (kind < 0.85) { chirp(t, base * 0.8, base * 0.7, 0.32, 0.06, pan); chirp(t + 0.38, base * 0.7, base * 0.55, 0.4, 0.05, pan) }
      else { for (let i = 0; i < 8; i++) chirp(t + i * 0.055, base * (1.1 - i * 0.03), base * (0.95 - i * 0.03), 0.04, 0.05, pan) }
      state.timeout = setTimeout(phrase, 2500 + Math.random() * 7000)
    }
    state.timeout = setTimeout(phrase, 800)
  }

  return () => {
    clearInterval(state.interval); clearTimeout(state.timeout)
    nodes.forEach(n => { try { n.stop() } catch (e) {} try { n.disconnect() } catch (e) {} })
    try { out.disconnect() } catch (e) {}
  }
}

const SoundEngine = {
  ctx: null, master: null, buffers: null, layers: {}, masterLevel: 1,
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext
      if (!AC) return false
      const ctx = new AC()
      const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 3
      this.master = ctx.createGain(); this.master.gain.value = 0.9 * this.masterLevel * this.masterLevel
      this.master.connect(comp); comp.connect(ctx.destination)
      this.buffers = { white: makeLoopBuffer(ctx, 8, fillWhite), pink: makeLoopBuffer(ctx, 10, fillPink), brown: makeLoopBuffer(ctx, 12, fillBrown) }
      this.ctx = ctx
    }
    if (this.ctx.state === 'suspended') this.ctx.resume()
    return true
  },
  start(id, level) {
    if (this.layers[id] || !this.ensure()) return
    const out = this.ctx.createGain(); out.gain.value = 0; out.connect(this.master)
    const cleanup = buildLayer(id, this.ctx, this.buffers, out)
    out.gain.setTargetAtTime(level, this.ctx.currentTime, 0.6)
    this.layers[id] = { out, cleanup }
  },
  startFile(id, url, level, onFail, onCleanup) {
    if (this.layers[id] || !this.ensure()) return false
    const ctx = this.ctx
    const audio = new Audio()
    audio.loop = true; audio.preload = 'auto'; audio.src = url
    const node = ctx.createMediaElementSource(audio)
    const out = ctx.createGain(); out.gain.value = 0
    node.connect(out); out.connect(this.master)
    const cleanup = () => {
      try { audio.pause(); audio.removeAttribute('src'); audio.load() } catch (e) {}
      try { node.disconnect(); out.disconnect() } catch (e) {}
      if (onCleanup) onCleanup()
    }
    audio.addEventListener('error', () => { if (this.layers[id]) { delete this.layers[id]; cleanup(); if (onFail) onFail() } })
    const started = audio.play()
    if (started && started.catch) started.catch(() => { if (this.layers[id]) { delete this.layers[id]; cleanup(); if (onFail) onFail() } })
    out.gain.setTargetAtTime(level, ctx.currentTime, 0.8)
    this.layers[id] = { out, cleanup }
    return true
  },
  stop(id) {
    const layer = this.layers[id]; if (!layer) return
    delete this.layers[id]
    layer.out.gain.setTargetAtTime(0, this.ctx.currentTime, 0.35)
    setTimeout(layer.cleanup, 2000)
  },
  setMaster(value) { this.masterLevel = value; if (this.master) this.master.gain.setTargetAtTime(0.9 * value * value, this.ctx.currentTime, 0.1) },
  setLevel(id, level) { const layer = this.layers[id]; if (layer) layer.out.gain.setTargetAtTime(level, this.ctx.currentTime, 0.1) },
  stopAll() { Object.keys(this.layers).forEach(id => this.stop(id)) },
}

const SOUND_ICONS = {
  rain: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 18l-1 3M12 18l-1 3M17 18l-1 3"/><path d="M6.5 15a4 4 0 0 1 .5-8 5.5 5.5 0 0 1 10.5 1.5A3.2 3.2 0 0 1 17 15z"/></svg>,
  brown: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 9c3-3 6 3 9 0s6 3 9 0M3 15c3-3 6 3 9 0s6 3 9 0"/></svg>,
  forest: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3l5 7h-3l4 6H6l4-6H7z"/><path d="M12 16v5"/></svg>,
  bird: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 16c4 1 8 0 10-3 1-1.500 1-3 3-3.500l3-.5-1.500 2c0 4-3 8-8 8-3 0-5-1-6.500-3z"/><circle cx="16.500" cy="9" r=".6"/></svg>,
  fire: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3c1 3 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 .5 1.500 1 2 2 2 0-3-1-5 1-8z"/></svg>,
  cup: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z"/><path d="M16 10h1.500a2.500 2.500 0 0 1 0 5H16M9 3v2M12 3v2"/></svg>,
  snow: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v18M4.500 7.500l15 9M19.500 7.500l-15 9"/><path d="M9.500 4.500L12 6.500l2.500-2M9.500 19.500L12 17.500l2.500 2"/></svg>,
  note: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 18V6l10-2v12"/><circle cx="6.500" cy="18" r="2.500"/><circle cx="16.500" cy="16" r="2.500"/></svg>,
}

const BUNDLED_SOUNDS = [
  { key: 'rain-thunder', url: '/sounds/rain-thunder.m4a', base: 1.6, icon: 'rain', credit: 'Rain and thunder: Pixabay' },
  { key: 'winter-wind', url: '/sounds/winter-wind.m4a', base: 1.4, icon: 'snow', credit: 'Winter wind: DRAGON-STUDIO, Pixabay' },
  { key: 'cafe-murmur', url: '/sounds/cafe-murmur.m4a', base: 1.8, icon: 'cup', credit: 'Café murmur: freesound_community, Pixabay' },
  { key: 'wind-in-trees', url: '/sounds/wind-in-trees.m4a', base: 1.6, icon: 'forest', credit: 'Wind in the trees: freesound_community, Pixabay' },
  { key: 'night-sea', url: '/sounds/night-sea.m4a', base: 1.6, icon: 'brown', credit: 'Night sea: freesound_community, Pixabay' },
  { key: 'fire-crackling', url: '/sounds/fire-crackling.m4a', base: 2, icon: 'fire', credit: 'Crackling fire: Jurij (soundreality), Pixabay' },
  { key: 'small-stream', url: '/sounds/small-stream.m4a', base: 1.6, icon: 'brown', credit: 'Small stream: freesound_community, Pixabay' },
  { key: 'gentle-rain', url: '/sounds/gentle-rain.m4a', base: 1.6, icon: 'rain', credit: 'Gentle rain: Dragon-Studio, Pixabay' },
  { key: 'silent-night', music: true, url: '/sounds/silent-night.m4a', base: 1.3, icon: 'note', credit: '"Silent Night": Kevin MacLeod (incompetech.com), CC BY 4.0' },
  { key: 'carol-of-the-bells', music: true, url: '/sounds/carol-of-the-bells.m4a', base: 1.3, icon: 'note', credit: '"Carol Of The Bells Celtic Version": Alexander Nakarada (creatorchords.com), CC BY 4.0, via chosic.com' },
  { key: 'angels-we-have-heard', music: true, url: '/sounds/angels-we-have-heard.m4a', base: 1.3, icon: 'note', credit: '"Angels We Have Heard (piano)": Kevin MacLeod (incompetech.com), CC BY 3.0, via chosic.com' },
  { key: 'deck-the-halls', music: true, url: '/sounds/deck-the-halls.m4a', base: 1.3, icon: 'note', credit: '"Deck the Halls A": Kevin MacLeod (incompetech.com), CC BY 3.0, via chosic.com' },
  { key: 'birdsong', url: '/sounds/birdsong.m4a', base: 1.6, icon: 'bird', credit: 'Birdsong: klankbeeld, "Lake Engelermeer", Freesound, CC BY 4.0' },
]

function soundDb() { return new Promise((resolve, reject) => { const r = indexedDB.open('quietly_sounds', 1); r.onupgradeneeded = () => r.result.createObjectStore('sounds', { keyPath: 'id' }); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error) }) }
async function soundDbRun(mode, fn) { const db = await soundDb(); return new Promise((resolve, reject) => { const tx = db.transaction('sounds', mode); const req = fn(tx.objectStore('sounds')); tx.oncomplete = () => { db.close(); resolve(req && req.result) }; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error) }) }
const listUserSounds = () => soundDbRun('readonly', store => store.getAll())
const saveUserSound = record => soundDbRun('readwrite', store => store.put(record))
const deleteUserSound = id => soundDbRun('readwrite', store => store.delete(id))
const cleanSoundName = filename => filename.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40) || 'My sound'

function SoundMixer({ expanded, onToggleExpanded, controlRef }) {
  const { t } = useI18n()
  const panelRef = useRef(null)
  const [master, setMaster] = useState(() => { const saved = readStored('sound-master', 1).value; return typeof saved === 'number' && saved >= 0 && saved <= 1 ? saved : 1 })
  useEffect(() => { SoundEngine.setMaster(master) }, [])
  const changeMaster = value => { setMaster(value); SoundEngine.setMaster(value); writeStored('sound-master', value) }
  const lastMix = useRef((() => { const saved = readStored('sound-last-mix', []).value; return Array.isArray(saved) ? saved : [] })())
  const [levels, setLevels] = useState(() => {
    const saved = readStored('sound-levels', null).value
    const base = { rain: 0.6, brown: 0.5, forest: 0.6, birdsong: 0.5 }
    if (saved && typeof saved === 'object') Object.keys(saved).forEach(key => { if (typeof saved[key] === 'number' && saved[key] >= 0 && saved[key] <= 1) base[key] = saved[key] })
    return base
  })
  const [active, setActive] = useState({})
  const [userSounds, setUserSounds] = useState([])
  const [pending, setPending] = useState(null)
  const [confirmRemove, setConfirmRemove] = useState(null)
  const [message, setMessage] = useState('')
  const fileInput = useRef(null)
  const [offline, setOffline] = useState({ state: 'idle', done: 0 })
  const saveOffline = async () => {
    if (!('caches' in window)) { setOffline({ state: 'error', done: 0 }); return }
    setOffline({ state: 'busy', done: 0 })
    try {
      const cache = await window.caches.open('quietly-sounds-v1')
      let done = 0
      for (const sound of BUNDLED_SOUNDS) {
        if (!(await cache.match(sound.url))) await cache.add(sound.url)
        done += 1
        setOffline({ state: 'busy', done })
      }
      setOffline({ state: 'done', done })
    } catch (error) { setOffline({ state: 'error', done: 0 }) }
  }
  const urls = useRef({})
  useEffect(() => {
    let alive = true
    listUserSounds().then(list => { if (alive && Array.isArray(list)) setUserSounds(list.sort((a, b) => a.added - b.added)) }).catch(() => {})
    return () => { alive = false; SoundEngine.stopAll() }
  }, [])
  const items = [
    ...SOUND_DEFS.map(d => ({ key: d.id, name: t(`sound.${d.id}.name`), hint: t(`sound.${d.id}.hint`), base: d.base, icon: d.id, kind: 'synth' })),
    ...BUNDLED_SOUNDS.map(d => ({ ...d, name: t(`sound.${d.key}.name`), hint: d.music ? t(`sound.${d.key}.hint`) : `${t(`sound.${d.key}.hint`)} · ${t('sound.recording')}`, kind: 'file' })),
    ...userSounds.map(u => ({ key: `user:${u.id}`, name: u.name, hint: t('sound.yours'), base: 3, icon: 'note', kind: 'user', record: u })),
  ]
  const levelOf = item => levels[item.key] ?? 0.5
  const setOff = key => setActive(a => ({ ...a, [key]: false }))
  const toggle = item => {
    setMessage('')
    if (active[item.key]) { SoundEngine.stop(item.key); setOff(item.key); return }
    if (!SoundEngine.ensure()) { setMessage(t('sound.unsupported')); return }
    const level = levelOf(item) * levelOf(item) * item.base
    if (item.kind === 'synth') SoundEngine.start(item.key, level)
    else {
      let url = item.url
      if (item.kind === 'user') { url = URL.createObjectURL(item.record.blob); urls.current[item.key] = url }
      SoundEngine.startFile(item.key, url, level, () => { setOff(item.key); setMessage(t('sound.cantPlay', { name: item.name })) }, () => { if (urls.current[item.key]) { URL.revokeObjectURL(urls.current[item.key]); delete urls.current[item.key] } })
    }
    setActive(a => ({ ...a, [item.key]: true }))
  }
  const change = (item, value) => {
    const next = { ...levels, [item.key]: value }
    setLevels(next); writeStored('sound-levels', next)
    SoundEngine.setLevel(item.key, value * value * item.base)
  }
  const stopAll = () => { SoundEngine.stopAll(); setActive({}) }
  const pickFile = event => {
    const file = event.target.files && event.target.files[0]
    event.target.value = ''
    if (!file) return
    if (!(file.type.startsWith('audio/') || /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac|webm)$/i.test(file.name))) { setMessage(t('sound.notAudio')); return }
    if (file.size > 150 * 1024 * 1024) { setMessage(t('sound.tooBig')); return }
    setMessage(''); setPending({ file, name: cleanSoundName(file.name) })
  }
  const savePending = async event => {
    event.preventDefault()
    if (!pending) return
    const record = { id: `${Date.now()}`, name: pending.name.trim() || t('sound.defaultName'), type: pending.file.type, blob: pending.file, added: Date.now() }
    try { await saveUserSound(record); setUserSounds(list => [...list, record]); setPending(null) }
    catch (error) { setMessage(t('sound.cantSave')); setPending(null) }
  }
  const removeSound = async item => {
    if (confirmRemove !== item.key) { setConfirmRemove(item.key); return }
    SoundEngine.stop(item.key); setOff(item.key); setConfirmRemove(null)
    try { await deleteUserSound(item.record.id) } catch (error) {}
    setUserSounds(list => list.filter(u => u.id !== item.record.id))
  }
  const anyOn = Object.values(active).some(Boolean)
  useEffect(() => {
    const keys = Object.keys(active).filter(key => active[key])
    if (keys.length) { lastMix.current = keys; writeStored('sound-last-mix', keys) }
  }, [active])
  useEffect(() => { if (expanded && panelRef.current) panelRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [expanded])
  const togglePlayback = () => {
    if (anyOn) { stopAll(); return }
    let keys = lastMix.current.filter(key => items.some(i => i.key === key))
    if (!keys.length) keys = ['rain']
    keys.forEach(key => { const item = items.find(i => i.key === key); if (item) toggle(item) })
  }
  controlRef.current = { togglePlayback }
  const [popOpen, setPopOpen] = useState(false)
  const fabRef = useRef(null)
  useEffect(() => {
    if (!popOpen) return
    const onDown = event => { if (fabRef.current && !fabRef.current.contains(event.target)) setPopOpen(false) }
    const onKey = event => { if (event.key === 'Escape') setPopOpen(false) }
    document.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); window.removeEventListener('keydown', onKey) }
  }, [popOpen])
  const nowPlaying = items.filter(i => active[i.key]).map(i => i.name).join(' · ')
  const renderRow = item => <div key={item.key} className={`sound-row ${active[item.key] ? 'on' : ''}`}>
    <button type="button" className="sound-toggle" onClick={() => toggle(item)} aria-pressed={!!active[item.key]}>
      <span className="sound-icon">{SOUND_ICONS[item.icon]}</span>
      <span className="sound-text"><span className="sound-name">{item.name}</span><span className="sound-hint">{active[item.key] ? t('sound.playing') : item.hint}</span></span>
    </button>
    <input type="range" min="0" max="1" step="0.01" value={levelOf(item)} onChange={e => change(item, Number(e.target.value))} aria-label={t('sound.volume', { name: item.name })} />
    {item.kind === 'user' && <button type="button" className={`sound-remove ${confirmRemove === item.key ? 'confirm' : ''}`} onClick={() => removeSound(item)} onBlur={() => setConfirmRemove(null)} aria-label={t('sound.remove', { name: item.name })}>{confirmRemove === item.key ? t('sound.removeConfirm') : '×'}</button>}
  </div>
  const credits = BUNDLED_SOUNDS.map(d => d.credit)
  const playButton = <button type="button" className={`sound-play ${anyOn ? 'on' : ''}`} onClick={togglePlayback} aria-label={anyOn ? t('sound.pause') : t('sound.play')} title={`${anyOn ? t('sound.pause') : t('sound.play')} (M)`}>
    {anyOn
      ? <svg width="16" height="16" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><rect x="5" y="4" width="3.4" height="12" rx="1"/><rect x="11.6" y="4" width="3.4" height="12" rx="1"/></svg>
      : <svg width="16" height="16" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M6 3.8v12.4a.8.8 0 0 0 1.2.7l10-6.2a.8.8 0 0 0 0-1.4l-10-6.2A.8.8 0 0 0 6 3.8z"/></svg>}
  </button>
  const nowText = <div className="sound-strip-text"><span className="sound-strip-label">{t('sound.label')}</span><span className="sound-strip-now">{nowPlaying || t('sound.nothing')}</span></div>
  const masterSlider = extra => <input type="range" className={`sound-master ${extra}`} min="0" max="1" step="0.01" value={master} onChange={e => changeMaster(Number(e.target.value))} aria-label={t('sound.master')} title={t('sound.master')} />
  if (!expanded) return <div className="sound-fab-wrap" ref={fabRef}>
    {popOpen && <div className="sound-pop" role="dialog" aria-label={t('sound.label')}>
      <div className="sound-strip">{playButton}{nowText}</div>
      {masterSlider('sound-master-pop')}
      {message && <p className="sound-note">{message}</p>}
      <button type="button" className="sound-open-all" onClick={() => { setPopOpen(false); onToggleExpanded() }}>{t('sound.expand')} (N)</button>
    </div>}
    <button type="button" className={`sound-fab ${anyOn ? 'on' : ''}`} onClick={() => setPopOpen(open => !open)} aria-expanded={popOpen} aria-label={t('sound.label')} title={`${t('sound.label')} (M / N)`}>
      <span className="eq" aria-hidden="true"><i /><i /><i /><i /></span>
    </button>
  </div>
  return <section className="panel sound sound-mixer sound-wide is-open" ref={panelRef}>
    <div className="sound-strip">
      {playButton}
      {nowText}
      {masterSlider('')}
      <button type="button" className="sound-expand" onClick={onToggleExpanded} aria-expanded={expanded} aria-label={t('sound.collapse')} title={`${t('sound.collapse')} (N)`}>
        <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ transform: 'rotate(180deg)' }}><path d="M5 12l5-5 5 5"/></svg>
      </button>
    </div>
    {expanded && <div className="sound-body">
    <div className="panel-heading"><h2>{t('sound.title')}</h2>{anyOn && <button type="button" className="sound-stop" onClick={stopAll}>{t('sound.stopAll')}</button>}</div>
    
    <div className="sound-rows">
      <div className="sound-group">{t('sound.groupBuiltin')}</div>
      {items.filter(i => i.kind === 'synth').map(renderRow)}
      <div className="sound-group">{t('sound.groupRecordings')}</div>
      {items.filter(i => i.kind !== 'synth' && !i.music).map(renderRow)}
      <div className="sound-group">{t('sound.groupMusic')}</div>
      {items.filter(i => i.music).map(renderRow)}
    </div>
    <div className="sound-actions">
    {pending
      ? <form className="sound-add-form" onSubmit={savePending}><input autoFocus value={pending.name} maxLength={40} onChange={e => setPending(p => ({ ...p, name: e.target.value }))} aria-label={t('sound.nameAria')} /><button type="submit">{t('sound.save')}</button><button type="button" onClick={() => setPending(null)}>{t('sound.cancel')}</button></form>
      : <button type="button" className="sound-add" onClick={() => fileInput.current && fileInput.current.click()}>{t('sound.add')}</button>}
    <button type="button" className="sound-offline" onClick={saveOffline} disabled={offline.state === 'busy'}>{offline.state === 'busy' ? t('sound.offlineBusy', { done: offline.done, total: BUNDLED_SOUNDS.length }) : t('sound.offline')}</button>
    </div>
    {offline.state === 'done' && <p className="sound-note">{t('sound.offlineDone')}</p>}
    {offline.state === 'error' && <p className="sound-note">{t('sound.offlineError')}</p>}
    <input ref={fileInput} type="file" accept="audio/*,.mp3,.m4a,.aac,.wav,.ogg,.opus,.flac" onChange={pickFile} hidden />
    {message && <p className="sound-note">{message}</p>}
    <details className="sound-credits"><summary>{t('sound.credits')}</summary>{credits.map(c => <p key={c}>{c}</p>)}</details>
    </div>}
  </section>
}

function formatTime(value, hour12, t) {
  if (!value) return ''
  const [h, m] = value.split(':').map(Number)
  const mm = String(m).padStart(2, '0')
  if (!hour12) return `${String(h).padStart(2, '0')}:${mm}`
  return `${h % 12 || 12}:${mm} ${t(h >= 12 ? 'time.PM' : 'time.AM')}`
}

function TimePicker({ value, onChange, label, up = false, compact = false }) {
  const { t, hour12 } = useI18n()
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const now = new Date()
  const h24 = value ? Number(value.split(':')[0]) : now.getHours()
  const minute = value ? value.split(':')[1] : '00'
  const period = h24 >= 12 ? 'PM' : 'AM'
  const hour12Value = h24 % 12 || 12
  const hours = hour12 ? Array.from({ length: 12 }, (_, i) => i + 1) : Array.from({ length: 24 }, (_, i) => i)
  const minutes = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'))
  useEffect(() => {
    if (!open) return
    const onDown = event => { if (ref.current && !ref.current.contains(event.target)) setOpen(false) }
    const onKey = event => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    ref.current?.querySelectorAll('.time-col').forEach(col => { const el = col.querySelector('.selected'); if (el) col.scrollTop = el.offsetTop - col.clientHeight / 2 + el.clientHeight / 2 })
    return () => { document.removeEventListener('mousedown', onDown); window.removeEventListener('keydown', onKey) }
  }, [open])
  const emit = (h12, m, p) => onChange(`${String((h12 % 12) + (p === 'PM' ? 12 : 0)).padStart(2, '0')}:${m}`)
  const emit24 = (h, m) => onChange(`${String(h).padStart(2, '0')}:${m}`)
  const selectedHour = hour12 ? hour12Value : h24
  return <div className="time-picker" ref={ref}>
    <button type="button" className={`time-trigger ${compact ? 'compact' : ''} ${value ? '' : 'is-empty'}`} onClick={() => setOpen(o => !o)} aria-haspopup="dialog" aria-expanded={open} aria-label={label} title={compact ? t('plan.changeTime') : undefined}>
      <span>{value ? formatTime(value, hour12, t) : hour12 ? '--:-- --' : '--:--'}</span>
      {!compact && <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>}
    </button>
    {open && <div className={`time-pop ${up ? 'up' : 'down'}`} role="dialog" aria-label={label}>
      <div className="time-cols">
        <div className="time-col" aria-label={t('plan.hour')}>{hours.map(h => <button type="button" key={h} className={value && h === selectedHour ? 'selected' : ''} onClick={() => hour12 ? emit(h, minute, period) : emit24(h, minute)}>{hour12 ? h : String(h).padStart(2, '0')}</button>)}</div>
        <div className="time-col" aria-label={t('plan.minute')}>{minutes.map(m => <button type="button" key={m} className={value && m === minute ? 'selected' : ''} onClick={() => hour12 ? emit(hour12Value, m, period) : emit24(h24, m)}>{m}</button>)}</div>
        {hour12 && <div className="time-col time-col-period" aria-label={t('plan.period')}>{['AM', 'PM'].map(p => <button type="button" key={p} className={value && p === period ? 'selected' : ''} onClick={() => emit(hour12Value, minute, p)}>{t(`time.${p}`)}</button>)}</div>}
      </div>
      <button type="button" className="time-done" onClick={() => setOpen(false)}>{t('dialog.done')}</button>
    </div>}
  </div>
}

const DEFAULT_PLAN_EN = { morning: 'Start gently', midday: 'Lunch / reset', afternoon: 'Wrap up & plan' }

function playReminderChime(ctx) {
  // A short, clear two-note alarm repeated three times (different from the timer chime)
  try {
    if (!ctx) return
    const start = ctx.currentTime + 0.05
    for (let round = 0; round < 3; round++) {
      ;[880, 1174.66].forEach((freq, index) => {
        const begin = start + round * 1.0 + index * 0.22
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'triangle'
        osc.frequency.value = freq
        gain.gain.setValueAtTime(0.0001, begin)
        gain.gain.exponentialRampToValueAtTime(0.28, begin + 0.015)
        gain.gain.exponentialRampToValueAtTime(0.0001, begin + 0.42)
        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.start(begin)
        osc.stop(begin + 0.45)
      })
    }
  } catch (error) { console.warn('QUIETLY reminder sound could not play:', error) }
}

function planLabel(block, t) {
  return DEFAULT_PLAN_EN[block.id] && block.label === DEFAULT_PLAN_EN[block.id] ? t(`plan.default.${block.id}`) : block.label
}

function PlanBlock({ block, onChange, onRemove, onToggleRemind }) {
  const { t } = useI18n()
  const shown = DEFAULT_PLAN_EN[block.id] && block.label === DEFAULT_PLAN_EN[block.id] ? t(`plan.default.${block.id}`) : block.label
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(shown)
  const save = () => { const next = text.trim(); if (next && next !== shown) onChange({ ...block, label: next }); else setText(shown); setEditing(false) }
  return <div className="plan-block">
    <TimePicker compact value={block.time} onChange={time => onChange({ ...block, time })} label={t('plan.timeFor', { label: shown })} />
    {editing
      ? <input className="plan-label plan-label-input" autoFocus value={text} maxLength={80} aria-label={t('plan.edit')} onChange={e => setText(e.target.value)} onBlur={save} onKeyDown={e => { if (e.key === 'Enter') save(); if (e.key === 'Escape') { setText(shown); setEditing(false) } }} />
      : <button type="button" className="plan-label plan-label-button" onClick={() => { setText(shown); setEditing(true) }} title={t('plan.clickEdit')}>{shown}</button>}
    <button className={`plan-bell ${block.remind ? 'on' : ''}`} type="button" onClick={onToggleRemind} aria-pressed={!!block.remind} aria-label={block.remind ? t('plan.remindOn', { label: shown }) : t('plan.remindOff', { label: shown })} title={block.remind ? t('plan.remindOn', { label: shown }) : t('plan.remindOff', { label: shown })}>
      <svg viewBox="0 0 24 24" width="16" height="16" fill={block.remind ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9a6 6 0 0 1 12 0c0 6 2 7.5 2 7.5H4S6 15 6 9z" /><path d="M10 20a2 2 0 0 0 4 0" /></svg>
    </button>
    <button className="plan-remove" type="button" onClick={onRemove} aria-label={t('plan.remove', { label: shown })}>×</button>
  </div>
}

function GentlePlan() {
  const { t } = useI18n()
  const [blocks, setBlocks] = useState(() => { const saved = readStored('gentle-plan', null).value; return Array.isArray(saved) ? saved : [{id:'morning',time:'09:00',label:DEFAULT_PLAN_EN.morning},{id:'midday',time:'12:00',label:DEFAULT_PLAN_EN.midday},{id:'afternoon',time:'16:00',label:DEFAULT_PLAN_EN.afternoon}] })
  const [time, setTime] = useState('')
  const [label, setLabel] = useState('')
  const persist = next => { const sorted = [...next].sort((a,b)=>a.time.localeCompare(b.time)); setBlocks(sorted); writeStored('gentle-plan', sorted) }
  const addBlock = event => { event.preventDefault(); if(!time || !label.trim()) return; persist([...blocks,{id:`${Date.now()}`,time,label:label.trim()}]); setTime(''); setLabel('') }
  const updateBlock = updated => persist(blocks.map(block => block.id === updated.id ? updated : block))
  const removeBlock = id => persist(blocks.filter(block=>block.id!==id))
  const audioRef = useRef(null)
  const unlockAudio = () => {
    try {
      const AudioCtor = window.AudioContext || window.webkitAudioContext
      if (!AudioCtor) return
      if (!audioRef.current) audioRef.current = new AudioCtor()
      if (audioRef.current.state === 'suspended') audioRef.current.resume()
    } catch (error) { console.warn('QUIETLY audio could not start:', error) }
  }
  const [permission, setPermission] = useState(() => ('Notification' in window ? Notification.permission : 'unsupported'))
  const [notice, setNotice] = useState('')
  const blocksRef = useRef(blocks)
  blocksRef.current = blocks
  const tRef = useRef(t)
  tRef.current = t
  const toggleRemind = async block => {
    const on = !block.remind
    updateBlock({ ...block, remind: on })
    if (!on) return
    unlockAudio()
    if ('Notification' in window && Notification.permission === 'default') {
      try { setPermission(await Notification.requestPermission()) } catch (error) { console.warn('QUIETLY notification permission failed:', error) }
    } else if ('Notification' in window) setPermission(Notification.permission)
  }
  useEffect(() => {
    const unlock = () => unlockAudio()
    window.addEventListener('pointerdown', unlock)
    window.addEventListener('keydown', unlock)
    return () => { window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock) }
  }, [])
  useEffect(() => {
    let hideTimer = null
    const saved = readStored('plan-fired', {}).value
    const firedRef = { current: saved && saved.day === localDateKey() && saved.keys ? saved.keys : {} }
    const fire = block => {
      const body = tRef.current('plan.reminderBody', { label: planLabel(block, tRef.current) })
      unlockAudio()
      playReminderChime(audioRef.current)
      const granted = 'Notification' in window && Notification.permission === 'granted'
      if (granted) {
        try {
          const note = new Notification('QUIETLY', { body, tag: `quietly-plan-${block.id}`, silent: true })
          note.onclick = () => { window.focus(); note.close() }
        } catch (error) { console.warn('QUIETLY reminder notification failed:', error) }
      }
      if (!granted || !document.hidden) {
        setNotice(body)
        clearTimeout(hideTimer)
        hideTimer = setTimeout(() => setNotice(''), 20000)
      }
    }
    const check = () => {
      const now = new Date()
      const day = localDateKey(now)
      if (firedRef.current.__day && firedRef.current.__day !== day) firedRef.current = {}
      const nowMinutes = now.getHours() * 60 + now.getMinutes()
      blocksRef.current.forEach(block => {
        if (!block.remind || !block.time) return
        const [h, m] = block.time.split(':').map(Number)
        const diff = nowMinutes - (h * 60 + m)
        const key = `${block.id}@${block.time}`
        if (diff >= 0 && diff <= 2 && !firedRef.current[key]) {
          firedRef.current = { ...firedRef.current, [key]: true, __day: day }
          writeStored('plan-fired', { day, keys: firedRef.current })
          fire(block)
        }
      })
    }
    check()
    const timer = setInterval(check, 20000)
    document.addEventListener('visibilitychange', check)
    return () => { clearInterval(timer); clearTimeout(hideTimer); document.removeEventListener('visibilitychange', check) }
  }, [])
  return <section className="panel gentle-plan">
    <div className="panel-label">{t('plan.label')}</div>
    <div className="panel-heading"><h2>{t('plan.title')}</h2><span>{t('plan.today')}</span></div>
    {notice && <div className="plan-notice" role="status"><span>{notice}</span><button type="button" onClick={() => setNotice('')} aria-label={t('about.close')}>×</button></div>}
    <div className="plan-blocks">{blocks.map(block => <PlanBlock key={block.id} block={block} onChange={updateBlock} onRemove={() => removeBlock(block.id)} onToggleRemind={() => toggleRemind(block)} />)}</div>
    {blocks.some(block => block.remind) && (permission === 'denied' || permission === 'unsupported') && <p className="plan-hint">{t('plan.remindHint')}</p>}
    <form className="plan-add-form" onSubmit={addBlock}><TimePicker up value={time} onChange={setTime} label={t('plan.timeForNew')} /><input aria-label={t('plan.blockAria')} placeholder={t('plan.newBlock')} value={label} onChange={e=>setLabel(e.target.value)} maxLength={80}/><button type="submit" disabled={!time || !label.trim()}>+</button></form>
  </section>
}

function InlineList({ label, title, items, getText, isDone, sortDone = false, rowClass = '', doneClass = '', onAdd, onToggle, onEdit, onDelete, onClearDone, onOpenPlan, getNote, placeholder, empty, maxLength, footer }) {
  const { t } = useI18n()
  const [confirmingClear, setConfirmingClear] = useState(false)
  const [draft, setDraft] = useState('')
  const [editingId, setEditingId] = useState(null)
  const [editText, setEditText] = useState('')
  const submit = event => { event.preventDefault(); const text = draft.trim(); if (!text) return; onAdd(text); setDraft('') }
  const saveEdit = id => { const text = editText.trim(); if (text) onEdit(id, text); setEditingId(null); setEditText('') }
  const ordered = sortDone ? [...items.filter(item => !isDone(item)), ...items.filter(isDone)] : items
  return <section className="panel inline-card">
    <div className="panel-label">{label}</div>
    <h2>{title}</h2>
    <form className="task-add-form inline-add" onSubmit={submit}>
      <input value={draft} onChange={event => setDraft(event.target.value)} placeholder={placeholder} maxLength={maxLength} aria-label={placeholder} />
      <button type="submit" disabled={!draft.trim()} aria-label={t('list.add')}>+</button>
    </form>
    <div className="inline-list">
      {ordered.length === 0 ? <p className="task-empty">{empty}</p> : ordered.map(item => <div className={`task-row ${rowClass} ${isDone(item) ? doneClass : ''}`} key={item.id}>
        <button className="task-check" type="button" onClick={() => onToggle(item.id)} aria-label={isDone(item) ? t('list.markUndone') : t('list.markDone')}>{isDone(item) ? '✓' : ''}</button>
        {editingId === item.id
          ? <input className="task-edit-input" value={editText} onChange={event => setEditText(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') saveEdit(item.id); if (event.key === 'Escape') setEditingId(null) }} autoFocus aria-label={t('list.edit')} />
          : <span className="task-text">{getText(item)}{getNote && getNote(item)}</span>}
        <div className="task-controls">
          {editingId === item.id
            ? <button type="button" className="task-control" onClick={() => saveEdit(item.id)} title={t('list.save')}>✓</button>
            : <button type="button" className="task-control" onClick={() => { setEditingId(item.id); setEditText(getText(item)) }} title={t('list.edit')} aria-label={t('list.edit')}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M17 3a2.83 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z" /></svg></button>}
          <button type="button" className="task-control task-delete" onClick={() => onDelete(item.id)} title={t('list.delete')} aria-label={t('list.delete')}>×</button>
        </div>
      </div>)}
    </div>
    <div className="inline-footer"><span className="inline-count">{footer}</span>
      {onOpenPlan && <button type="button" className="stats-link" onClick={onOpenPlan}>{t('tasks.planAhead')}</button>}
      {onClearDone && items.some(isDone) && (confirmingClear
        ? <span className="stats-confirm"><span>{t('tasks.clearDoneAsk')}</span><button type="button" className="stats-link stats-link-danger" onClick={() => { onClearDone(); setConfirmingClear(false) }}>{t('tasks.clearDoneYes')}</button><button type="button" className="stats-link" onClick={() => setConfirmingClear(false)}>{t('tasks.clearDoneNo')}</button></span>
        : <button type="button" className="stats-link" onClick={() => setConfirmingClear(true)}>{t('tasks.clearDone')}</button>)}
    </div>
  </section>
}

function InlineNote({ label, title, value, onChange, onClear, placeholder, rows, maxLength, status, className = '' }) {
  const { t } = useI18n()
  return <section className={`panel inline-card ${className}`}>
    <div className="panel-label">{label}</div>
    <h2>{title}</h2>
    <textarea className="inline-textarea" value={value} onChange={event => onChange(event.target.value)} placeholder={placeholder} rows={rows} maxLength={maxLength} aria-label={title} />
    <div className="inline-footer">
      <span className={status === 'error' ? 'save-error' : ''} aria-live="polite">{status === 'error' ? t('note.saveError') : status === 'saved' ? t('note.saved') : t('note.typing')}</span>
      <button type="button" className="inline-clear" onClick={onClear} disabled={!value}>{t('note.clear')}</button>
    </div>
  </section>
}

function HeaderIcon({ name }) {
  const paths = {
    language: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18" /><path d="M12 3c2.6 2.7 3.9 5.7 3.9 9S14.600 18.300 12 21c-2.600-2.700-3.900-5.700-3.900-9S9.400 5.700 12 3z" /></>,
    'fullscreen-enter': <><path d="M8 3H5a2 2 0 0 0-2 2v3" /><path d="M16 3h3a2 2 0 0 1 2 2v3" /><path d="M8 21H5a2 2 0 0 1-2-2v-3" /><path d="M16 21h3a2 2 0 0 0 2-2v-3" /></>,
    'fullscreen-exit': <><path d="M8 3v3a2 2 0 0 1-2 2H3" /><path d="M16 3v3a2 2 0 0 0 2 2h3" /><path d="M8 21v-3a2 2 0 0 0-2-2H3" /><path d="M16 21v-3a2 2 0 0 1 2-2h3" /></>,
    stats: <><path d="M5 20v-6" /><path d="M12 20V5" /><path d="M19 20V11" /></>,
    backgrounds: <><rect x="3" y="3" width="18" height="18" rx="3" /><circle cx="9" cy="9" r="1.8" /><path d="M21 15l-3.3-3.3a2 2 0 0 0-2.8 0L6 21" /></>,
    themes: <><path d="M12 21a9 9 0 1 1 9-9c0 2.200-1.800 3.500-4 3.500h-1.700a1.800 1.800 0 0 0-1.300 3 1.800 1.800 0 0 1-2 2.500z" /><circle cx="7.800" cy="11" r="1" fill="currentColor" stroke="none" /><circle cx="10.500" cy="7.200" r="1" fill="currentColor" stroke="none" /><circle cx="15.200" cy="7.600" r="1" fill="currentColor" stroke="none" /></>,
    snow: <><path d="M12 3v18" /><path d="M4.2 7.5l15.6 9" /><path d="M4.2 16.5l15.6-9" /><path d="M9.5 4.5L12 6l2.5-1.5" /><path d="M9.5 19.5L12 18l2.5 1.5" /></>,
        atmos: <><path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z" /></>,
  }
  return <svg className="header-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}

function LanguageMenu() {
  const { t, lang, setLang, hour12, setTimeFormat } = useI18n()
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const onDown = event => { if (ref.current && !ref.current.contains(event.target)) setOpen(false) }
    const onKey = event => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); window.removeEventListener('keydown', onKey) }
  }, [open])
  return <div className="language-menu" ref={ref}>
    <button type="button" className="language-button" onClick={() => setOpen(o => !o)} aria-haspopup="listbox" aria-expanded={open} aria-label={t('header.language')} title={t('header.language')}>
      <HeaderIcon name="language" />
    </button>
    {open && <div className="language-pop" role="listbox" aria-label={t('header.language')}>
      {LANGUAGES.map(item => <button type="button" role="option" aria-selected={item.code === lang} key={item.code} lang={item.code} className={item.code === lang ? 'selected' : ''} onClick={() => { setLang(item.code); setOpen(false) }}>{item.label}{item.code === lang && <span aria-hidden="true"> ✓</span>}</button>)}
      <div role="separator" style={{ height: 1, background: 'var(--border)', margin: '4px 6px' }} />
      {[['12', true], ['24', false]].map(([value, is12]) => <button type="button" role="option" aria-selected={hour12 === is12} key={value} className={hour12 === is12 ? 'selected' : ''} onClick={() => setTimeFormat(value)}>{t('time.format' + value)}{hour12 === is12 && <span aria-hidden="true"> ✓</span>}</button>)}
    </div>}
  </div>
}

function AtmosphereMenu({ items }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const onDown = event => { if (ref.current && !ref.current.contains(event.target)) setOpen(false) }
    const onKey = event => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); window.removeEventListener('keydown', onKey) }
  }, [open])
  return <div className="language-menu" ref={ref}>
    <button type="button" className="stats-button" onClick={() => setOpen(o => !o)} aria-haspopup="true" aria-expanded={open} aria-label={t('atmos.tip')} title={t('atmos.tip')}>
      <HeaderIcon name="atmos" />
    </button>
    {open && <div className="language-pop">
      {items.map(item => <button type="button" key={item.key} aria-pressed={item.on} className={item.on ? 'selected' : ''} onClick={item.toggle}>{t(item.label)}{item.on && <span aria-hidden="true"> ✓</span>}</button>)}
    </div>}
  </div>
}

function App() {
  const [lang, setLangState] = useState(() => { const saved = readStored('language', null).value; return LANGUAGES.some(item => item.code === saved) ? saved : detectLanguage() })
  const [timeFormat, setTimeFormatState] = useState(() => { const saved = readStored('time-format', 'auto').value; return saved === '12' || saved === '24' ? saved : 'auto' })
  const i18n = useMemo(() => { const info = LANGUAGES.find(item => item.code === lang) || LANGUAGES[0]; return { lang, t: makeT(lang), locale: info.locale, hour12: timeFormat === '12' ? true : timeFormat === '24' ? false : info.hour12, setTimeFormat: value => { setTimeFormatState(value); writeStored('time-format', value) }, setLang: code => { setLangState(code); writeStored('language', code) } } }, [lang, timeFormat])
  const t = i18n.t
  useEffect(() => { document.documentElement.lang = lang }, [lang])
  const [theme, setTheme] = useState(() => { const saved = readStored('theme', 'forest').value; return THEMES.some(item => item.id === saved) ? saved : 'forest' })
  const [themeOpen, setThemeOpen] = useState(false)
  const [aboutOpen, setAboutOpen] = useState(false)
  const [statsOpen, setStatsOpen] = useState(false)
  const [aheadOpen, setAheadOpen] = useState(false)
  const [newOpen, setNewOpen] = useState(false)
  const closeWhatsNew = () => { writeStored('seen-release', RELEASE.id); setNewOpen(false) }
  useEffect(() => {
    const seen = readStored('seen-release', null).value
    if (seen === RELEASE.id) return
    if (seen == null && !HAD_DATA_AT_START) { writeStored('seen-release', RELEASE.id); return }
    const timer = setTimeout(() => setNewOpen(true), 900)
    return () => clearTimeout(timer)
  }, [])
  const [soundOpen, setSoundOpen] = useState(() => readStored('sound-expanded', false).value === true)
  const soundControl = useRef(null)
  const toggleSoundOpen = () => setSoundOpen(open => { writeStored('sound-expanded', !open); return !open })
  const [focusOpen, setFocusOpen] = useState(false)
  const [clockOpen, setClockOpen] = useState(false)
  const fsByClock = useRef(false)
  const pomo = usePomodoro(t)
  const openTimerRef = useRef(null)
  openTimerRef.current = () => { if (!pomo.running && (pomo.remaining >= pomo.total || pomo.remaining <= 0)) pomo.start(); setFocusOpen(true) }
  const [backgroundOpen, setBackgroundOpen] = useState(false)
  const [background, setBackground] = useState(() => { const saved = readStored('background', 'none').value; return BACKGROUNDS.some(item => item.id === saved) ? saved : 'none' })
  const chooseBackground = (nextBackground) => { setBackground(nextBackground); writeStored('background', nextBackground) }
  const chooseTheme = (nextTheme) => { setTheme(nextTheme); writeStored('theme', nextTheme) }
  const [isFullscreen, setIsFullscreen] = useState(false)
  useEffect(() => {
    const syncFullscreen = () => setIsFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', syncFullscreen)
    return () => document.removeEventListener('fullscreenchange', syncFullscreen)
  }, [])
  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch (error) { console.warn('Fullscreen could not be toggled:', error) }
  }
  const openClock = () => {
    if (focusOpen || aboutOpen || aheadOpen || newOpen || themeOpen || backgroundOpen || statsOpen) return
    setClockOpen(true)
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      fsByClock.current = true
      try { document.documentElement.requestFullscreen().catch(() => { fsByClock.current = false }) } catch { fsByClock.current = false }
    }
  }
  const closeClock = () => {
    setClockOpen(false)
    if (fsByClock.current && document.fullscreenElement) { try { document.exitFullscreen().catch(() => {}) } catch { /* already out */ } }
    fsByClock.current = false
  }
  useEffect(() => {
    if (!clockOpen) return undefined
    const onFullscreen = () => { if (!document.fullscreenElement && fsByClock.current) { fsByClock.current = false; setClockOpen(false) } }
    document.addEventListener('fullscreenchange', onFullscreen)
    return () => document.removeEventListener('fullscreenchange', onFullscreen)
  }, [clockOpen])
  useEffect(() => {
    const onKey = event => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat || clockOpen) return
      const el = event.target
      if (el && el.closest && el.closest('input, textarea, select, [contenteditable="true"]')) return
      if (focusOpen || aboutOpen || aheadOpen || newOpen) return
      const onControl = Boolean(el && el.closest && el.closest('button, a'))
      if (event.code === 'Space') { if (onControl || themeOpen || backgroundOpen || statsOpen) return; event.preventDefault(); openTimerRef.current() }
      else if (event.code === 'KeyB') { setThemeOpen(false); setStatsOpen(false); setBackgroundOpen(open => !open) }
      else if (event.code === 'KeyT') { setBackgroundOpen(false); setStatsOpen(false); setThemeOpen(open => !open) }
      else if (event.code === 'KeyS') { setBackgroundOpen(false); setThemeOpen(false); setStatsOpen(open => !open) }
      else if (event.code === 'KeyF') toggleFullscreen()
      else if (event.code === 'KeyC') openClock()
      else if (event.code === 'KeyM') { if (!themeOpen && !backgroundOpen && !statsOpen && soundControl.current) soundControl.current.togglePlayback() }
      else if (event.code === 'KeyN') { if (!themeOpen && !backgroundOpen && !statsOpen) toggleSoundOpen() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [focusOpen, themeOpen, backgroundOpen, aboutOpen, statsOpen, aheadOpen, newOpen, clockOpen])
  useEffect(() => {
    const bars = { forest:'#102017', paper:'#ded2c0', oat:'#e9e1d1', blush:'#efd3d4', sky:'#d6e5f0', matcha:'#dbe5c4', midnight:'#182233', rose:'#2c222b', sage:'#222d27', amber:'#2d2319', lavender:'#272335', coastal:'#1f2c32' }
    const color = theme === 'auto' ? paletteForBackground(background).deep : (bars[theme] || bars.forest)
    let meta = document.querySelector('meta[name="theme-color"]')
    if (!meta) { meta = document.createElement('meta'); meta.name = 'theme-color'; document.head.appendChild(meta) }
    meta.setAttribute('content', color)
    try { localStorage.setItem('quietly_v2_bar-color', color) } catch {}
  }, [theme, background])
  const [today, setToday] = useState(localDateKey())
  const [habitLog, setHabitLog] = useState(() => { const saved = readStored('habit-log', {}).value; return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {} })
  const [intention, setIntention] = useState(() => {
    const saved = readStored('daily-intention', null).value
    return saved?.date === localDateKey() && typeof saved.text === 'string' ? saved.text : ''
  })
  const [saveStatus, setSaveStatus] = useState('idle')
  const [tasks, setTasks] = useState(() => { const saved = readStored('tasks', []); return Array.isArray(saved.value) ? saved.value : [] })
  const [habits, setHabits] = useState(() => { const saved = readStored('habits', []); return Array.isArray(saved.value) ? saved.value : [] })
  const [brainDump, setBrainDump] = useState(() => readStored('brain-dump', '').value || '')
  const [brainDumpStatus, setBrainDumpStatus] = useState('idle')


  useEffect(() => {
    const dayCheck = window.setInterval(() => {
      const currentDate = localDateKey()
      setToday(previous => previous === currentDate ? previous : currentDate)
    }, 30000)
    return () => window.clearInterval(dayCheck)
  }, [])


  useEffect(() => {
    const saved = readStored('daily-intention', null).value
    setIntention(saved?.date === today && typeof saved.text === 'string' ? saved.text : '')
    setSaveStatus('idle')
  }, [today])


  const handleIntentionChange = (text) => {
    setIntention(text)
    const result = writeStored('daily-intention', { date: today, text })
    setSaveStatus(result.ok ? 'saved' : 'error')
  }
  const persistTasks = (next) => { setTasks(next); writeStored('tasks', next) }
  const addTask = (text, date = today) => persistTasks([{ id: `${Date.now()}-${Math.random().toString(16).slice(2)}`, text, completed: false, createdAt: Date.now(), date }, ...tasks])
  const shownTasks = visibleToday(tasks, today)
  const dayLabel = key => { try { return new Intl.DateTimeFormat(i18n.locale, { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(`${key}T12:00:00`)) } catch { return key } }
  const clearCompletedTasks = () => persistTasks(tasks.filter(task => !(task.completed && (taskDayKey(task) || today) <= today)))
  const toggleTask = (id, keepDate = false) => persistTasks(tasks.map(task => {
    if (task.id !== id) return task
    const completed = !task.completed
    const day = taskDayKey(task) || today
    return { ...task, completed, date: completed && !keepDate && day < today ? today : day }
  }))
  const editTask = (id, text) => persistTasks(tasks.map(task => task.id === id ? { ...task, text } : task))
  const moveTask = (id, date) => persistTasks(tasks.map(task => task.id === id ? { ...task, date } : task))
  const deleteTask = (id) => persistTasks(tasks.filter(task => task.id !== id))
  const recordHabits = (list, day) => {
    const done = list.filter(h => h.completedDate === day).length
    setHabitLog(prev => {
      if (!done && !prev[day]) return prev
      if (prev[day]?.d === done && prev[day]?.n === list.length) return prev
      const next = { ...prev, [day]: { d: done, n: list.length } }
      const keys = Object.keys(next).sort()
      if (keys.length > 400) keys.slice(0, keys.length - 400).forEach(k => delete next[k])
      writeStored('habit-log', next)
      return next
    })
  }
  const clearHabitLog = () => { setHabitLog({}); writeStored('habit-log', {}) }
  const persistHabits = next => { setHabits(next); writeStored('habits', next); recordHabits(next, today) }
  useEffect(() => { recordHabits(habits, today) }, [today])
  const addHabit = name => persistHabits([{id:`${Date.now()}-${Math.random().toString(16).slice(2)}`,name,completedDate:null}, ...habits])
  const toggleHabit = id => persistHabits(habits.map(h => h.id===id ? {...h,completedDate:h.completedDate===today?null:today} : h))
  const editHabit = (id,name) => persistHabits(habits.map(h=>h.id===id?{...h,name}:h))
  const deleteHabit = id => persistHabits(habits.filter(h=>h.id!==id))
  const handleBrainDumpChange = text => { setBrainDump(text); const result = writeStored('brain-dump', text); setBrainDumpStatus(result.ok ? 'saved' : 'error') }
  const clearBrainDump = () => handleBrainDumpChange('')

  const handleClear = () => {
    setIntention('')
    const result = writeStored('daily-intention', { date: today, text: '' })
    setSaveStatus(result.ok ? 'saved' : 'error')
  }

  const [snowOn, setSnowOn] = useState(() => localStorage.getItem('quietly.snow') === 'on')
  useEffect(() => {
    localStorage.setItem('quietly.snow', snowOn ? 'on' : 'off')
    if (snowOn) startSnow()
    else stopSnow()
  }, [snowOn])

    const [fogOn, setFogOn] = useState(() => localStorage.getItem('quietly.fog') === 'on')
  useEffect(() => {
    localStorage.setItem('quietly.fog', fogOn ? 'on' : 'off')
    if (fogOn) startFog()
    else stopFog()
  }, [fogOn])

  useEffect(() => { setFogPaused(clockOpen || focusOpen) }, [clockOpen, focusOpen])

  const selectedBackground = BACKGROUNDS.find(item => item.id === background)
  return <I18nContext.Provider value={i18n}><main className={`app-shell${clockOpen ? ' clock-on' : ''}`} data-theme={theme} style={theme === 'auto' ? Object.fromEntries(Object.entries(paletteForBackground(background)).map(([key, value]) => [`--${key}`, value])) : undefined}>
    {selectedBackground?.scene && <LiveBackground scene={selectedBackground.scene} />}
    {selectedBackground?.image && <div className="wallpaper" style={{ backgroundImage: `url("${selectedBackground.image}")` }} aria-hidden="true" />}
    {selectedBackground?.video && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches && <video className="wallpaper-video" src={selectedBackground.video} poster={selectedBackground.image} autoPlay muted loop playsInline preload="auto" aria-hidden="true" tabIndex={-1} />}
    {selectedBackground?.image && <div className="wallpaper-shade" aria-hidden="true" />}
    <div className="ambient ambient-one"/><div className="ambient ambient-two"/><div className="grain" />
    <header className="topbar">
      <div className="wordmark">QUIETLY<span>.</span></div>
      <div className="top-caption">{t('app.caption')}</div>
      <div className="header-actions"><LanguageMenu /><button className="fullscreen-button" onClick={toggleFullscreen} aria-label={isFullscreen ? t('header.fullscreenExit') : t('header.fullscreenEnter')} title={`${isFullscreen ? t('header.fullscreenExit') : t('header.fullscreenEnter')} (F)`}><HeaderIcon name={isFullscreen ? 'fullscreen-exit' : 'fullscreen-enter'} /></button><AtmosphereMenu items={[{ key: 'snow', label: 'snow.tip', on: snowOn, toggle: () => setSnowOn(on => !on) }, { key: 'fog', label: 'fog.tip', on: fogOn, toggle: () => setFogOn(on => !on) }]} /><button className="stats-button" onClick={() => { setThemeOpen(false); setBackgroundOpen(false); setStatsOpen(true) }} aria-label={t('stats.tip')} title={`${t('stats.tip')} (S)`}><HeaderIcon name="stats" /></button><button className="background-button" onClick={() => { setThemeOpen(false); setStatsOpen(false); setBackgroundOpen(true) }} aria-label={t('header.backgrounds')} title={`${t('header.backgroundsTip')} (B)`}><HeaderIcon name="backgrounds" /></button><button className="settings-button" onClick={() => { setBackgroundOpen(false); setStatsOpen(false); setThemeOpen(true) }} aria-label={t('header.themes')} title={`${t('header.themesTip')} (T)`}><HeaderIcon name="themes" /></button></div>
    </header>
    <section className="hero-row">
      <Clock tasks={shownTasks} habits={habits} today={today} onOpen={openClock} />
      <div className="hero-side">
        <QuoteOfTheDay />
        <InlineNote label={t('today.label')} title={t('today.title')} value={intention} onChange={handleIntentionChange} onClear={handleClear} placeholder={t('today.placeholder')} rows={2} maxLength={500} status={saveStatus} className="intention" />
      </div>
    </section>
    <section className="dashboard-grid">
      <div className="dashboard-column dashboard-left">
        <FocusPanel pomo={pomo} onOpen={() => openTimerRef.current()} />
        <InlineList label={t('habits.label')} title={t('habits.title')} items={habits} getText={h => h.name} isDone={h => h.completedDate === today} rowClass="habit-row" doneClass="habit-done" onAdd={addHabit} onToggle={toggleHabit} onEdit={editHabit} onDelete={deleteHabit} placeholder={t('habits.placeholder')} empty={t('habits.empty')} maxLength={100} footer={t('habits.footer', { done: habits.filter(h => h.completedDate === today).length, total: habits.length })} />
      </div>
      <div className="dashboard-column dashboard-middle">
        <InlineList label={t('tasks.label')} title={t('tasks.title')} items={shownTasks} getText={task => task.text} getNote={task => { const from = carriedFrom(task, today); return from ? <small className="task-carried" title={t('tasks.carriedFrom', { date: dayLabel(from) })}>↪ {t('tasks.carried')}</small> : null }} isDone={task => task.completed} sortDone doneClass="task-completed" onAdd={text => addTask(text)} onToggle={id => toggleTask(id)} onEdit={editTask} onDelete={deleteTask} onClearDone={clearCompletedTasks} onOpenPlan={() => setAheadOpen(true)} placeholder={t('tasks.placeholder')} empty={t('tasks.empty')} maxLength={160} footer={t('tasks.footer', { left: shownTasks.filter(task => !task.completed).length, done: shownTasks.filter(task => task.completed).length })} />
        <InlineNote label={t('dump.label')} title={t('dump.title')} value={brainDump} onChange={handleBrainDumpChange} onClear={clearBrainDump} placeholder={t('dump.placeholder')} rows={5} status={brainDumpStatus} />
      </div>
      <div className="dashboard-column dashboard-right">
        <GentlePlan />
      </div>
    </section>
    <div className={`sound-bar ${soundOpen ? 'is-open' : 'is-collapsed'}`}><SoundMixer expanded={soundOpen} onToggleExpanded={toggleSoundOpen} controlRef={soundControl} /></div>
    <footer className="footer">{t('app.footer')}<div><button type="button" className="footer-link" onClick={() => setAboutOpen(true)}>{t('about.link')}</button></div></footer>
    {aheadOpen && <PlanAheadDialog tasks={tasks} today={today} onAdd={addTask} onToggle={id => toggleTask(id, true)} onDelete={deleteTask} onMove={moveTask} onClose={() => setAheadOpen(false)} />}
    {statsOpen && <StatsDialog pomo={pomo} habitLog={habitLog} habitsNow={habits.length} onClearHabits={clearHabitLog} onClose={() => setStatsOpen(false)} />}
    {aboutOpen && <AboutDialog onClose={() => setAboutOpen(false)} />}
    {newOpen && <WhatsNewDialog onClose={closeWhatsNew} />}
    {clockOpen && <ClockMode pomo={pomo} onClose={closeClock} onMusic={() => soundControl.current?.togglePlayback()} />}
    {focusOpen && <PomodoroDialog pomo={pomo} onClose={() => setFocusOpen(false)} />}
    {themeOpen && <ThemeDialog currentTheme={theme} onSelect={chooseTheme} onClose={() => setThemeOpen(false)} />}
    {backgroundOpen && <BackgroundDialog currentBackground={background} onSelect={chooseBackground} onClose={() => setBackgroundOpen(false)} />}
  </main></I18nContext.Provider>
}


createRoot(document.getElementById('root')).render(<App />)
