import { useEffect, useMemo, useRef, useState } from 'react'

const STORAGE_KEY = 'sada_sessions_v1'
const LEGACY_STORAGE_KEY = 'ai_agent_sessions_v1'
const DEMO_COUNT_KEY = 'sada_demo_count_v1'
const DEMO_LIMIT = 5
const MODEL_LABEL = 'gemini-3.5-flash-lite'

const STARTER_PROMPTS = [
  {
    id: 'fastapi',
    text: 'Explain FastAPI in 3 sentences',
    icon: 'book',
  },
  {
    id: 'files',
    text: 'What files are in this folder?',
    icon: 'folder',
  },
  {
    id: 'palindrome',
    text: 'Write a Python palindrome check',
    icon: 'code',
  },
]

// Sends one message to our own server, which talks to the model.
async function askAgent(message) {
  const response = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message }),
  })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) {
    const error = new Error(body.error ?? 'The server did not answer. Is it running?')
    error.isLimitReached = response.status === 429
    throw error
  }
  return body.reply
}

function loadDemoCount() {
  try {
    const raw = Number(localStorage.getItem(DEMO_COUNT_KEY) ?? '0')
    return Number.isFinite(raw) && raw > 0 ? Math.min(DEMO_LIMIT, Math.floor(raw)) : 0
  } catch {
    return 0
  }
}

function saveDemoCount(count) {
  try {
    localStorage.setItem(DEMO_COUNT_KEY, String(count))
  } catch {
    // Ignore storage quota / privacy mode errors.
  }
}

function loadSessions() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(LEGACY_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function saveSessions(sessions) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions))
  } catch {
    // Ignore storage quota / privacy mode errors.
  }
}

function makeTitle(prompt) {
  const singleLine = prompt.replace(/\s+/g, ' ').trim()
  return singleLine.length > 38 ? `${singleLine.slice(0, 38)}…` : singleLine
}

function formatTime(date) {
  return date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

function formatLatency(ms) {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return null
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${Math.round(ms)}ms`
}

function SadaMark({ size = 18, thinking = false, className = '' }) {
  return (
    <svg
      className={`sada-mark ${thinking ? 'is-thinking' : ''} ${className}`.trim()}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <rect className="sada-bar sada-bar-1" x="4" y="8" width="3.5" height="8" rx="1.75" fill="currentColor" />
      <rect className="sada-bar sada-bar-2" x="10.25" y="4" width="3.5" height="16" rx="1.75" fill="#e09145" />
      <rect className="sada-bar sada-bar-3" x="16.5" y="7" width="3.5" height="10" rx="1.75" fill="currentColor" />
    </svg>
  )
}

function SearchIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <circle cx="7.25" cy="7.25" r="4.75" />
      <path d="M10.8 10.8L13.75 13.75" strokeLinecap="round" />
    </svg>
  )
}

function SidebarPanelIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <rect x="2" y="2.5" width="12" height="11" rx="2" />
      <path d="M6 2.5V13.5" />
    </svg>
  )
}

function ComposeIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <path d="M9.5 3.5H4C3.17 3.5 2.5 4.17 2.5 5V12C2.5 12.83 3.17 13.5 4 13.5H11C11.83 13.5 12.5 12.83 12.5 12V6.5" strokeLinecap="round" />
      <path d="M7.5 8.5L13.5 2.5" strokeLinecap="round" />
    </svg>
  )
}

function ArrowUpIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d="M8 12.5V3.5" strokeLinecap="round" />
      <path d="M4.5 7L8 3.5L11.5 7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function TrashIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.45" aria-hidden="true">
      <path d="M4.5 4.5L11.5 11.5M11.5 4.5L4.5 11.5" strokeLinecap="round" />
    </svg>
  )
}

function InfoIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <circle cx="8" cy="8" r="6" />
      <path d="M8 7.25V11" strokeLinecap="round" />
      <circle cx="8" cy="5.2" r="0.65" fill="currentColor" stroke="none" />
    </svg>
  )
}

function CopyIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
      <path d="M10.5 5.5V3.5C10.5 2.95 10.05 2.5 9.5 2.5H3.5C2.95 2.5 2.5 2.95 2.5 3.5V9.5C2.5 10.05 2.95 10.5 3.5 10.5H5.5" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <path d="M3.5 8.5L6.5 11.5L12.5 4.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function AlertIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <circle cx="8" cy="8" r="6" />
      <path d="M8 5V8.5" strokeLinecap="round" />
      <circle cx="8" cy="11" r="0.65" fill="currentColor" stroke="none" />
    </svg>
  )
}

function SuggestionIcon({ type }) {
  if (type === 'folder') {
    return (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.45" aria-hidden="true">
        <path d="M2 4.5C2 3.67 2.67 3 3.5 3H6.2L7.6 4.5H12.5C13.33 4.5 14 5.17 14 6V11.5C14 12.33 13.33 13 12.5 13H3.5C2.67 13 2 12.33 2 11.5V4.5Z" strokeLinejoin="round" />
      </svg>
    )
  }
  if (type === 'code') {
    return (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.45" aria-hidden="true">
        <path d="M5.5 5L2.5 8L5.5 11M10.5 5L13.5 8L10.5 11M9 3.75L7 12.25" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    )
  }
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.45" aria-hidden="true">
      <path d="M2.5 3.5H6.5C7.33 3.5 8 4.17 8 5V12.5C8 11.95 7.55 11.5 7 11.5H2.5V3.5Z" strokeLinejoin="round" />
      <path d="M13.5 3.5H9.5C8.67 3.5 8 4.17 8 5V12.5C8 11.95 8.45 11.5 9 11.5H13.5V3.5Z" strokeLinejoin="round" />
    </svg>
  )
}

export default function App() {
  const [sessions, setSessions] = useState(loadSessions)
  const [activeSessionId, setActiveSessionId] = useState(null)
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth > 820 : true
  )
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [infoOpen, setInfoOpen] = useState(false)

  const [draft, setDraft] = useState('')
  const [waiting, setWaiting] = useState(false)
  const [copiedId, setCopiedId] = useState(null)
  const [demoCount, setDemoCount] = useState(loadDemoCount)
  const [quotaExhausted, setQuotaExhausted] = useState(false)

  const remaining = Math.max(0, DEMO_LIMIT - demoCount)
  const limitReached = remaining === 0 || quotaExhausted

  const threadEndRef = useRef(null)
  const textareaRef = useRef(null)
  const searchInputRef = useRef(null)
  const copyTimerRef = useRef(null)

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) ?? null,
    [sessions, activeSessionId]
  )
  const activeMessages = activeSession?.messages ?? []

  const filteredSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return sessions
    return sessions.filter((s) => s.title.toLowerCase().includes(q))
  }, [sessions, searchQuery])

  useEffect(() => {
    saveSessions(sessions)
  }, [sessions])

  useEffect(() => {
    saveDemoCount(demoCount)
  }, [demoCount])

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [activeMessages.length, waiting])

  useEffect(() => {
    if (searchOpen) {
      searchInputRef.current?.focus()
    }
  }, [searchOpen])

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 820px)')
    const onChange = (event) => {
      if (event.matches) {
        setSidebarOpen(false)
      }
    }
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current)
      }
    }
  }, [])

  function resizeTextarea(el) {
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`
  }

  function startNewSession() {
    if (waiting) return
    setActiveSessionId(null)
    setDraft('')
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
    }
    if (typeof window !== 'undefined' && window.innerWidth <= 820) {
      setSidebarOpen(false)
    }
    setTimeout(() => textareaRef.current?.focus(), 40)
  }

  function selectSession(id) {
    if (waiting) return
    setActiveSessionId(id)
    if (typeof window !== 'undefined' && window.innerWidth <= 820) {
      setSidebarOpen(false)
    }
  }

  function deleteSession(event, id) {
    event.stopPropagation()
    if (waiting && id === activeSessionId) return
    setSessions((prev) => prev.filter((s) => s.id !== id))
    if (activeSessionId === id) {
      setActiveSessionId(null)
    }
  }

  async function sendMessage(rawText) {
    const message = rawText.trim()
    if (!message || waiting || limitReached) return

    setDemoCount((prev) => Math.min(DEMO_LIMIT, prev + 1))

    const now = Date.now()
    const timeLabel = formatTime(new Date())
    const userMsg = {
      id: `u-${now}`,
      role: 'user',
      text: message,
      timestamp: timeLabel,
    }

    let targetId = activeSessionId
    if (!targetId) {
      targetId = `session-${now}`
      const newSession = {
        id: targetId,
        title: makeTitle(message),
        updatedAt: now,
        messages: [userMsg],
      }
      setSessions((prev) => [newSession, ...prev])
      setActiveSessionId(targetId)
    } else {
      setSessions((prev) =>
        prev.map((s) =>
          s.id === targetId
            ? { ...s, updatedAt: now, messages: [...s.messages, userMsg] }
            : s
        )
      )
    }

    setDraft('')
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
    }
    setWaiting(true)
    const startedAt = performance.now()

    try {
      const reply = await askAgent(message)
      const durationMs = performance.now() - startedAt
      const agentMsg = {
        id: `a-${Date.now()}`,
        role: 'agent',
        text: reply,
        timestamp: formatTime(new Date()),
        durationMs,
      }
      setSessions((prev) =>
        prev.map((s) =>
          s.id === targetId
            ? { ...s, updatedAt: Date.now(), messages: [...s.messages, agentMsg] }
            : s
        )
      )
    } catch (error) {
      if (error.isLimitReached) {
        setQuotaExhausted(true)
      }
      const errMsg = {
        id: `e-${Date.now()}`,
        role: 'error',
        text: error.message,
        timestamp: formatTime(new Date()),
      }
      setSessions((prev) =>
        prev.map((s) =>
          s.id === targetId
            ? { ...s, updatedAt: Date.now(), messages: [...s.messages, errMsg] }
            : s
        )
      )
    } finally {
      setWaiting(false)
      setTimeout(() => textareaRef.current?.focus(), 20)
    }
  }

  function handleSubmit(event) {
    event.preventDefault()
    sendMessage(draft)
  }

  function handleKeyDown(event) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      sendMessage(draft)
    }
  }

  function handleDraftChange(event) {
    setDraft(event.target.value)
    resizeTextarea(event.target)
  }

  async function handleCopy(id, text) {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedId(id)
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current)
      }
      copyTimerRef.current = setTimeout(() => setCopiedId(null), 1500)
    } catch {
      // Clipboard write may fail if document is not focused.
    }
  }

  const canSend = draft.trim().length > 0 && !waiting && !limitReached

  const demoLimitBanner = limitReached ? (
    <div className="demo-limit-banner" role="status">
      <span className="demo-limit-icon">
        <AlertIcon />
      </span>
      <div className="demo-limit-text">
        <strong>Your demo limit is over</strong>
        <span>
          {quotaExhausted
            ? 'The free Gemini API quota has been reached — please try again later.'
            : `You have reached the ${DEMO_LIMIT}-message demo limit on this free Gemini API tier.`}
        </span>
      </div>
    </div>
  ) : null

  const composerForm = (
    <form className={`composer-pill ${limitReached ? 'is-locked' : ''}`} onSubmit={handleSubmit}>
      <textarea
        ref={textareaRef}
        rows={1}
        className="composer-textarea"
        aria-label="Ask Sada anything"
        placeholder={limitReached ? 'Your demo limit is over' : 'Ask Sada anything...'}
        value={draft}
        onChange={handleDraftChange}
        onKeyDown={handleKeyDown}
        disabled={limitReached}
        autoFocus={!limitReached}
      />

      <div className="composer-right">
        <span className="model-tag mono" title="Configured backend model">
          {MODEL_LABEL}
        </span>
        <button
          type="submit"
          className="send-circle"
          disabled={!canSend}
          aria-label="Send message"
        >
          <ArrowUpIcon />
        </button>
      </div>
    </form>
  )

  return (
    <div className={`app-layout ${sidebarOpen ? 'sidebar-open' : 'sidebar-closed'}`}>
      {sidebarOpen && (
        <div
          className="mobile-backdrop"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside className="sidebar" aria-label="Session history">
        <div className="sidebar-inner">
          <div className="sidebar-header">
            <button
              type="button"
              className="brand-btn"
              onClick={startNewSession}
              title="Sada"
            >
              <SadaMark size={20} />
              <span className="brand-name">Sada</span>
            </button>

            <div className="sidebar-controls">
              <button
                type="button"
                className={`icon-btn ${searchOpen ? 'is-active' : ''}`}
                onClick={() => {
                  setSearchOpen((open) => !open)
                  if (searchOpen) setSearchQuery('')
                }}
                title="Search sessions"
                aria-label="Search sessions"
              >
                <SearchIcon />
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setSidebarOpen(false)}
                title="Collapse sidebar"
                aria-label="Collapse sidebar"
              >
                <SidebarPanelIcon />
              </button>
            </div>
          </div>

          <div className={`sidebar-search-wrap ${searchOpen ? 'is-open' : ''}`}>
            <div className="sidebar-search-field">
              <input
                ref={searchInputRef}
                type="search"
                className="sidebar-search"
                placeholder="Filter sessions..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Filter saved sessions"
                tabIndex={searchOpen ? 0 : -1}
              />
              {searchQuery.length > 0 && (
                <button
                  type="button"
                  className="sidebar-search-clear"
                  onClick={() => {
                    setSearchQuery('')
                    searchInputRef.current?.focus()
                  }}
                  aria-label="Clear search"
                  title="Clear search"
                >
                  <TrashIcon />
                </button>
              )}
            </div>
          </div>

          <button
            type="button"
            className="new-session-pill"
            onClick={startNewSession}
            disabled={waiting}
          >
            <ComposeIcon />
            <span>New session</span>
          </button>

          <div className="sidebar-section-head">
            <span>Sessions</span>
            <span className="mono">{filteredSessions.length}</span>
          </div>

          <nav className="session-list" aria-label="Recent sessions">
            {filteredSessions.length === 0 ? (
              <p className="session-empty">
                {searchQuery.trim() ? 'No matching sessions' : 'No sessions yet'}
              </p>
            ) : (
              filteredSessions.map((session) => {
                const isActive = session.id === activeSessionId
                return (
                  <div
                    key={session.id}
                    className={`session-row ${isActive ? 'is-active' : ''}`}
                  >
                    <button
                      type="button"
                      className="session-select"
                      onClick={() => selectSession(session.id)}
                      title={session.title}
                    >
                      <span className="session-title">{session.title}</span>
                    </button>
                    <button
                      type="button"
                      className="session-delete"
                      onClick={(e) => deleteSession(e, session.id)}
                      aria-label={`Delete ${session.title}`}
                      title="Delete session"
                    >
                      <TrashIcon />
                    </button>
                  </div>
                )
              })
            )}
          </nav>

          <div className="sidebar-footer">
            {infoOpen && (
              <div className="info-popover">
                <div className="info-row">
                  <span>Endpoint</span>
                  <span className="mono">POST /api/chat</span>
                </div>
                <div className="info-row">
                  <span>Model</span>
                  <span className="mono">{MODEL_LABEL}</span>
                </div>
                <div className="info-row">
                  <span>Mode</span>
                  <span>Stateless · 1 turn</span>
                </div>
                <div className="info-row">
                  <span>Demo</span>
                  <span className="mono">{remaining}/{DEMO_LIMIT} left</span>
                </div>
              </div>
            )}
            <div className="profile-row">
              <div className="profile-meta">
                <div className="avatar-badge" aria-hidden="true">
                  SA
                </div>
                <div className="profile-text">
                  <span className="profile-name">Shakir Aziz</span>
                  <span className="profile-sub">Sada · Local</span>
                </div>
              </div>
              <button
                type="button"
                className={`icon-btn ${infoOpen ? 'is-active' : ''}`}
                onClick={() => setInfoOpen((open) => !open)}
                title="Connection info"
                aria-label="Connection info"
              >
                <InfoIcon />
              </button>
            </div>
          </div>
        </div>
      </aside>

      <div className="stage">
        <div className="stage-dots" aria-hidden="true" />
        <div className="stage-glow" aria-hidden="true" />

        <header className="stage-topbar">
          <div className="stage-topbar-left">
            <button
              type="button"
              className={`icon-btn sidebar-expand-btn ${sidebarOpen ? 'hide-on-desktop' : ''}`}
              onClick={() => setSidebarOpen(true)}
              title="Open sidebar"
              aria-label="Open sidebar"
            >
              <SidebarPanelIcon />
            </button>
            {!sidebarOpen && (
              <span className="stage-brand">
                <SadaMark size={17} />
                <span>Sada</span>
              </span>
            )}
          </div>

          <div className="stage-topbar-right">
            <span className="status-pill">
              <span className="status-dot" aria-hidden="true" />
              <span>Connected</span>
            </span>
            {(activeMessages.length > 0 || !sidebarOpen) && (
              <button
                type="button"
                className="icon-btn"
                onClick={startNewSession}
                disabled={waiting}
                title="New session"
                aria-label="New session"
              >
                <ComposeIcon />
              </button>
            )}
          </div>
        </header>

        {activeMessages.length === 0 ? (
          <main className="hero-stage" aria-live="polite">
            <div className="hero-center">
              <div className="hero-eyebrow hero-anim-1">
                <SadaMark size={15} />
                <span>Sada</span>
                <span className="eyebrow-sep" aria-hidden="true">·</span>
                <span>Personal AI</span>
              </div>

              <h1 className="hero-title hero-anim-1">Where should we begin?</h1>

              {demoLimitBanner && (
                <div className="hero-limit-wrap hero-anim-2">{demoLimitBanner}</div>
              )}

              <div className="hero-composer hero-anim-2">{composerForm}</div>

              <div className="mode-pills hero-anim-3">
                <span className="mode-pill is-active">Direct</span>
                <span className="mode-pill">
                  {limitReached ? 'Demo limit reached' : `${remaining} of ${DEMO_LIMIT} demo tries left`}
                </span>
              </div>

              <div className="suggestion-list hero-anim-4">
                {STARTER_PROMPTS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="suggestion-item"
                    onClick={() => sendMessage(item.text)}
                    disabled={waiting || limitReached}
                  >
                    <span className="suggestion-icon">
                      <SuggestionIcon type={item.icon} />
                    </span>
                    <span>{item.text}</span>
                  </button>
                ))}
              </div>
            </div>
          </main>
        ) : (
          <>
            <main className="thread-scroll" aria-live="polite">
              <div className="thread-inner">
                {activeMessages.map((msg) => {
                  if (msg.role === 'user') {
                    return (
                      <div key={msg.id} className="turn-user">
                        <div className="user-pill">{msg.text}</div>
                      </div>
                    )
                  }

                  if (msg.role === 'error') {
                    return (
                      <div key={msg.id} className="turn-error" role="alert">
                        <span className="error-icon">
                          <AlertIcon />
                        </span>
                        <div className="error-body">
                          <p className="error-text">{msg.text}</p>
                          <span className="turn-time mono">{msg.timestamp}</span>
                        </div>
                      </div>
                    )
                  }

                  const isCopied = copiedId === msg.id
                  const latency = formatLatency(msg.durationMs)
                  return (
                    <article key={msg.id} className="turn-agent">
                      <div className="agent-avatar" aria-hidden="true">
                        <SadaMark size={19} />
                      </div>
                      <div className="agent-content">
                        <p className="agent-prose">{msg.text}</p>
                        <div className="agent-actions">
                          <button
                            type="button"
                            className={`copy-btn ${isCopied ? 'copied' : ''}`}
                            onClick={() => handleCopy(msg.id, msg.text)}
                            aria-label="Copy response"
                          >
                            {isCopied ? <CheckIcon /> : <CopyIcon />}
                            <span>{isCopied ? 'Copied' : 'Copy'}</span>
                          </button>
                          {latency && (
                            <span className="turn-latency mono" title="Response latency">
                              {latency}
                            </span>
                          )}
                          <span className="turn-time mono">{msg.timestamp}</span>
                        </div>
                      </div>
                    </article>
                  )
                })}

                {waiting && (
                  <div className="turn-waiting" aria-label="Thinking">
                    <div className="agent-avatar" aria-hidden="true">
                      <SadaMark size={19} thinking />
                    </div>
                    <span className="waiting-label">Thinking…</span>
                  </div>
                )}

                <div ref={threadEndRef} />
              </div>
            </main>

            <footer className="thread-composer-dock">
              <div className="thread-composer-inner">
                {demoLimitBanner}
                {composerForm}
                <p className="composer-caption">
                  {limitReached
                    ? 'Your demo limit is over'
                    : `${remaining} of ${DEMO_LIMIT} demo messages remaining · Enter to send`}
                </p>
              </div>
            </footer>
          </>
        )}
      </div>
    </div>
  )
}
