import { useEffect, useMemo, useRef, useState } from 'react'

const STORAGE_KEY = 'taskpilot_sessions_v1'
const LEGACY_STORAGE_KEY = 'ai_agent_sessions_v1'
const MODEL_LABEL = 'gemini-3.5-flash-lite'

const STARTER_PROMPTS = [
  {
    id: 'weather-time',
    text: "What's the weather in Karachi and what time is it?",
    icon: 'book',
  },
  {
    id: 'dice-chain',
    text: 'Roll a 6-sided die, then roll another die with that many sides',
    icon: 'code',
  },
  {
    id: 'fastapi',
    text: 'Explain FastAPI in 3 sentences',
    icon: 'folder',
  },
]

// Sends one message (plus prior conversation history and session id) to our
// own server, which runs the agent loop. The server streams back one JSON
// event per line, and we pass each one to onEvent as it arrives.
async function askAgent(message, history, sessionId, onEvent) {
  const response = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, history, session_id: sessionId }),
  })
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw new Error(body.error ?? 'The server did not answer. Is it running?')
  }

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = '' // partial line whose newline hasn't arrived yet
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += value
    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''
    for (const line of lines) {
      if (line.trim()) onEvent(JSON.parse(line))
    }
  }
  if (buffer.trim()) {
    onEvent(JSON.parse(buffer))
  }
}

// Tells the server whether the agent may run the risky tool it asked about.
async function sendApproval(id, approved) {
  const response = await fetch(`/api/approvals/${id}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ approved }),
  })
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw new Error(body.detail ?? 'Your answer did not reach the server.')
  }
}

function ApprovalCard({ approval, onAnswer }) {
  const isPending = approval.status === 'pending'
  const isAllowed = approval.status === 'allowed'
  const entries = Object.entries(approval.args ?? {})

  return (
    <div className={`approval-card ${isPending ? 'is-pending' : approval.status}`}>
      <div className="approval-header">
        <span className="approval-title">
          Permission required · <span className="mono">{approval.name}</span>
        </span>
        {!isPending && (
          <span className={`approval-badge ${isAllowed ? 'is-allowed' : 'is-denied'}`}>
            {isAllowed ? 'Allowed' : 'Denied'}
          </span>
        )}
      </div>

      {entries.length > 0 && (
        <dl className="approval-args">
          {entries.map(([key, value]) => (
            <div key={key} className="approval-arg-row">
              <dt className="mono">{key}</dt>
              <dd className="mono">{String(value)}</dd>
            </div>
          ))}
        </dl>
      )}

      {isPending && (
        <div className="approval-actions">
          <button
            type="button"
            className="approval-btn is-allow"
            onClick={() => onAnswer(approval.id, true)}
          >
            Allow
          </button>
          <button
            type="button"
            className="approval-btn is-deny"
            onClick={() => onAnswer(approval.id, false)}
          >
            Deny
          </button>
        </div>
      )}
    </div>
  )
}

function formatToolArgs(args) {
  if (!args || typeof args !== 'object') return ''
  const entries = Object.entries(args)
  if (entries.length === 0) return ''
  return entries.map(([key, value]) => `${key}: ${JSON.stringify(value)}`).join(', ')
}

function loadSessions() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
      // Keep existing conversations available after the rename.
      ?? localStorage.getItem('sada_sessions_v1')
      ?? localStorage.getItem(LEGACY_STORAGE_KEY)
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

function TaskPilotMark({ size = 18, thinking = false, className = '' }) {
  return (
    <svg
      className={`taskpilot-mark ${thinking ? 'is-thinking' : ''} ${className}`.trim()}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <rect className="taskpilot-bar taskpilot-bar-1" x="4" y="8" width="3.5" height="8" rx="1.75" fill="currentColor" />
      <rect className="taskpilot-bar taskpilot-bar-2" x="10.25" y="4" width="3.5" height="16" rx="1.75" fill="#e09145" />
      <rect className="taskpilot-bar taskpilot-bar-3" x="16.5" y="7" width="3.5" height="10" rx="1.75" fill="currentColor" />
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

  const lastMessage = activeMessages.at(-1)
  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [activeMessages.length, lastMessage?.text?.length, lastMessage?.tools?.length, waiting])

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
    if (!message || waiting) return

    // Only what was said goes in the history: not tool lines or errors.
    const history = activeMessages
      .filter((m) => (m.role === 'user' || m.role === 'agent') && !m.streaming && m.text)
      .map(({ role, text }) => ({ role, text }))

    const now = Date.now()
    const timeLabel = formatTime(new Date())
    const userMsg = {
      id: `u-${now}`,
      role: 'user',
      text: message,
      timestamp: timeLabel,
    }
    const agentId = `a-${now}`
    const agentMsg = {
      id: agentId,
      role: 'agent',
      text: '',
      tools: [],
      approvals: [],
      streaming: true,
      timestamp: timeLabel,
      durationMs: null,
    }

    let targetId = activeSessionId
    if (!targetId) {
      targetId = `session-${now}`
      const newSession = {
        id: targetId,
        title: makeTitle(message),
        updatedAt: now,
        messages: [userMsg, agentMsg],
      }
      setSessions((prev) => [newSession, ...prev])
      setActiveSessionId(targetId)
    } else {
      setSessions((prev) =>
        prev.map((s) =>
          s.id === targetId
            ? { ...s, updatedAt: now, messages: [...s.messages, userMsg, agentMsg] }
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
    let toolSeq = 0

    function updateAgent(updater) {
      setSessions((prev) =>
        prev.map((s) => {
          if (s.id !== targetId) return s
          return {
            ...s,
            updatedAt: Date.now(),
            messages: s.messages.map((m) => (m.id === agentId ? updater(m) : m)),
          }
        })
      )
    }

    function appendError(text) {
      const errMsg = {
        id: `e-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'error',
        text,
        timestamp: formatTime(new Date()),
      }
      setSessions((prev) =>
        prev.map((s) =>
          s.id === targetId
            ? { ...s, updatedAt: Date.now(), messages: [...s.messages, errMsg] }
            : s
        )
      )
    }

    try {
      await askAgent(message, history, targetId, (event) => {
        if (event.type === 'token') {
          updateAgent((m) => ({ ...m, text: m.text + (event.text ?? '') }))
        } else if (event.type === 'tool_start') {
          const toolEntry = {
            id: `t-${now}-${toolSeq++}`,
            name: event.name,
            args: event.args ?? {},
            status: 'running',
            result: '',
          }
          updateAgent((m) => ({ ...m, tools: [...(m.tools ?? []), toolEntry] }))
        } else if (event.type === 'tool_end') {
          updateAgent((m) => {
            const tools = [...(m.tools ?? [])]
            for (let i = tools.length - 1; i >= 0; i -= 1) {
              if (tools[i].name === event.name && tools[i].status === 'running') {
                tools[i] = { ...tools[i], status: 'done', result: event.result ?? '' }
                break
              }
            }
            return { ...m, tools }
          })
        } else if (event.type === 'approval') {
          const approvalEntry = {
            id: event.id,
            name: event.name,
            args: event.args ?? {},
            status: 'pending',
          }
          updateAgent((m) => ({
            ...m,
            approvals: [...(m.approvals ?? []), approvalEntry],
          }))
        } else if (event.type === 'error') {
          appendError(event.error ?? 'Something went wrong. Look in the server terminal.')
        }
      })
    } catch (error) {
      appendError(error.message)
    } finally {
      const durationMs = performance.now() - startedAt
      const finishTime = formatTime(new Date())
      setSessions((prev) =>
        prev.map((s) => {
          if (s.id !== targetId) return s
          return {
            ...s,
            updatedAt: Date.now(),
            messages: s.messages
              .map((m) =>
                m.id === agentId
                  ? { ...m, streaming: false, durationMs, timestamp: finishTime }
                  : m
              )
              .filter(
                (m) =>
                  m.id !== agentId ||
                  m.text.length > 0 ||
                  (m.tools && m.tools.length > 0) ||
                  (m.approvals && m.approvals.length > 0)
              ),
          }
        })
      )
      setWaiting(false)
      setTimeout(() => textareaRef.current?.focus(), 20)
    }
  }

  async function handleApprovalAnswer(sessionId, agentId, approvalId, approved) {
    const nextStatus = approved ? 'allowed' : 'denied'
    setSessions((prev) =>
      prev.map((s) => {
        if (s.id !== sessionId) return s
        return {
          ...s,
          updatedAt: Date.now(),
          messages: s.messages.map((m) =>
            m.id === agentId
              ? {
                  ...m,
                  approvals: (m.approvals ?? []).map((a) =>
                    a.id === approvalId ? { ...a, status: nextStatus } : a
                  ),
                }
              : m
          ),
        }
      })
    )
    try {
      await sendApproval(approvalId, approved)
    } catch (error) {
      const errMsg = {
        id: `e-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'error',
        text: error.message,
        timestamp: formatTime(new Date()),
      }
      setSessions((prev) =>
        prev.map((s) =>
          s.id === sessionId
            ? { ...s, updatedAt: Date.now(), messages: [...s.messages, errMsg] }
            : s
        )
      )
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

  const canSend = draft.trim().length > 0 && !waiting

  const composerForm = (
    <form className="composer-pill" onSubmit={handleSubmit}>
      <textarea
        ref={textareaRef}
        rows={1}
        className="composer-textarea"
        aria-label="Ask TaskPilot anything"
        placeholder="Ask TaskPilot anything..."
        value={draft}
        onChange={handleDraftChange}
        onKeyDown={handleKeyDown}
        autoFocus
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
              title="TaskPilot"
            >
              <TaskPilotMark size={20} />
              <span className="brand-name">TaskPilot</span>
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
                  <span>Memory · Agent loop</span>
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
                  <span className="profile-sub">TaskPilot · Local</span>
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
                <TaskPilotMark size={17} />
                <span>TaskPilot</span>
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
                <TaskPilotMark size={15} />
                <span>TaskPilot</span>
                <span className="eyebrow-sep" aria-hidden="true">·</span>
                <span>Personal AI</span>
              </div>

              <h1 className="hero-title hero-anim-1">Where should we begin?</h1>

              <div className="hero-composer hero-anim-2">{composerForm}</div>

              <div className="mode-pills hero-anim-3">
                <span className="mode-pill is-active">Direct</span>
                <span className="mode-pill">Memory · Tools · Approval</span>
              </div>

              <div className="suggestion-list hero-anim-4">
                {STARTER_PROMPTS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="suggestion-item"
                    onClick={() => sendMessage(item.text)}
                    disabled={waiting}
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
                  const isStreaming = Boolean(msg.streaming)
                  const tools = msg.tools ?? []
                  const approvals = msg.approvals ?? []
                  return (
                    <article key={msg.id} className="turn-agent">
                      <div className="agent-avatar" aria-hidden="true">
                        <TaskPilotMark size={19} thinking={isStreaming} />
                      </div>
                      <div className="agent-content">
                        {tools.length > 0 && (
                          <div className="tool-list" aria-label="Tool calls">
                            {tools.map((tool, index) => {
                              const argsLabel = formatToolArgs(tool.args)
                              const isRunning = tool.status === 'running'
                              return (
                                <span
                                  key={tool.id ?? `${tool.name}-${index}`}
                                  className={`tool-pill mono ${isRunning ? 'is-running' : 'is-done'}`}
                                  title={tool.result || undefined}
                                >
                                  {isRunning ? (
                                    <span className="tool-dot" aria-hidden="true" />
                                  ) : (
                                    <CheckIcon />
                                  )}
                                  <span className="tool-name">
                                    {isRunning ? `Running ${tool.name}` : `Used ${tool.name}`}
                                  </span>
                                  {argsLabel && <span className="tool-args">({argsLabel})</span>}
                                </span>
                              )
                            })}
                          </div>
                        )}
                        {approvals.length > 0 && (
                          <div className="approval-list">
                            {approvals.map((approval) => (
                              <ApprovalCard
                                key={approval.id}
                                approval={approval}
                                onAnswer={(id, approved) =>
                                  handleApprovalAnswer(activeSessionId, msg.id, id, approved)
                                }
                              />
                            ))}
                          </div>
                        )}
                        {msg.text ? (
                          <p className="agent-prose">{msg.text}</p>
                        ) : (
                          isStreaming &&
                          tools.length === 0 &&
                          approvals.length === 0 && (
                            <span className="streaming-placeholder">Thinking…</span>
                          )
                        )}
                        {!isStreaming && msg.text && (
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
                        )}
                      </div>
                    </article>
                  )
                })}

                <div ref={threadEndRef} />
              </div>
            </main>

            <footer className="thread-composer-dock">
              <div className="thread-composer-inner">
                {composerForm}
                <p className="composer-caption">
                  Enter to send · Shift + Enter for newline
                </p>
              </div>
            </footer>
          </>
        )}
      </div>
    </div>
  )
}
