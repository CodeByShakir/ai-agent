import { useEffect, useRef, useState } from 'react'

const STARTER_PROMPTS = [
  'Explain how FastAPI handles a POST request in three sentences',
  'What files are in this folder?',
  'Write a short Python function to check if a word is a palindrome',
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
    throw new Error(body.error ?? 'The server did not answer. Is it running?')
  }
  return body.reply
}

function formatTime(date) {
  return date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

function TerminalMarkIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <rect x="2" y="2.5" width="12" height="11" rx="2.5" />
      <path d="M5 6.5L7 8.5L5 10.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M8.5 10.5H11" strokeLinecap="round" />
    </svg>
  )
}

function ArrowUpIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <path d="M8 12.5V3.5" strokeLinecap="round" />
      <path d="M4.5 7L8 3.5L11.5 7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function ArrowRightIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <path d="M3.5 8H12.5" strokeLinecap="round" />
      <path d="M9 4.5L12.5 8L9 11.5" strokeLinecap="round" strokeLinejoin="round" />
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
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <path d="M3.5 8.5L6.5 11.5L12.5 4.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function AlertIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <circle cx="8" cy="8" r="6" />
      <path d="M8 5V8.5" strokeLinecap="round" />
      <circle cx="8" cy="11" r="0.6" fill="currentColor" stroke="none" />
    </svg>
  )
}

function ClearIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <path d="M4.5 4.5L11.5 11.5M11.5 4.5L4.5 11.5" strokeLinecap="round" />
    </svg>
  )
}

export default function App() {
  const [messages, setMessages] = useState([])
  const [draft, setDraft] = useState('')
  const [waiting, setWaiting] = useState(false)
  const [copiedId, setCopiedId] = useState(null)

  const threadEndRef = useRef(null)
  const textareaRef = useRef(null)
  const copyTimerRef = useRef(null)
  const nextIdRef = useRef(1)

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages, waiting])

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
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`
  }

  function addMessage(role, text) {
    const id = nextIdRef.current++
    setMessages((current) => [
      ...current,
      { id, role, text, timestamp: formatTime(new Date()) },
    ])
  }

  async function sendMessage(rawText) {
    const message = rawText.trim()
    if (!message || waiting) return

    addMessage('user', message)
    setDraft('')
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
    }
    setWaiting(true)

    try {
      const reply = await askAgent(message)
      addMessage('agent', reply)
    } catch (error) {
      addMessage('error', error.message)
    } finally {
      setWaiting(false)
      textareaRef.current?.focus()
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
      // Clipboard write may fail if document is not focused or permission denied.
    }
  }

  function handleClear() {
    if (waiting) return
    setMessages([])
    setCopiedId(null)
    textareaRef.current?.focus()
  }

  const canSend = draft.trim().length > 0 && !waiting

  return (
    <div className="workbench">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <span className="brand-mark">
              <TerminalMarkIcon />
            </span>
            <h1 className="brand-title">AI agent</h1>
          </div>

          <div className="topbar-actions">
            <div className="model-pill" title="Active model">
              <span className="status-dot" aria-hidden="true" />
              <span className="mono">gemini-3.5-flash-lite</span>
            </div>

            {messages.length > 0 && (
              <button
                type="button"
                className="clear-btn"
                onClick={handleClear}
                disabled={waiting}
                aria-label="Clear conversation"
              >
                <ClearIcon />
                <span>Clear</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="thread-scroll" aria-live="polite">
        <div className="thread-container">
          {messages.length === 0 ? (
            <section className="empty-state">
              <h2 className="empty-heading">Ask the model directly</h2>
              <p className="empty-sub">
                Single-turn chat routed through your local FastAPI server
              </p>

              <div className="starter-grid">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    className="starter-card"
                    onClick={() => sendMessage(prompt)}
                    disabled={waiting}
                  >
                    <span className="starter-text">{prompt}</span>
                    <span className="starter-arrow">
                      <ArrowRightIcon />
                    </span>
                  </button>
                ))}
              </div>
            </section>
          ) : (
            <div className="message-list">
              {messages.map((msg) => {
                if (msg.role === 'user') {
                  return (
                    <article key={msg.id} className="msg-row msg-row-user">
                      <div className="msg-user-bubble">
                        <p className="msg-body">{msg.text}</p>
                      </div>
                      <span className="msg-time mono">{msg.timestamp}</span>
                    </article>
                  )
                }

                if (msg.role === 'error') {
                  return (
                    <article key={msg.id} className="msg-error-card" role="alert">
                      <span className="msg-error-icon">
                        <AlertIcon />
                      </span>
                      <div className="msg-error-content">
                        <div className="msg-card-meta">
                          <span className="msg-error-label">Request failed</span>
                          <span className="msg-time mono">{msg.timestamp}</span>
                        </div>
                        <p className="msg-body">{msg.text}</p>
                      </div>
                    </article>
                  )
                }

                const isCopied = copiedId === msg.id
                return (
                  <article key={msg.id} className="msg-agent-card">
                    <div className="msg-card-header">
                      <div className="msg-card-meta">
                        <span className="msg-agent-label">Agent</span>
                        <span className="msg-time mono">{msg.timestamp}</span>
                      </div>
                      <button
                        type="button"
                        className={`copy-btn ${isCopied ? 'copied' : ''}`}
                        onClick={() => handleCopy(msg.id, msg.text)}
                        aria-label="Copy reply"
                      >
                        {isCopied ? <CheckIcon /> : <CopyIcon />}
                        <span>{isCopied ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                    <p className="msg-body">{msg.text}</p>
                  </article>
                )
              })}

              {waiting && (
                <div className="msg-waiting-card" aria-label="Generating reply">
                  <span className="waiting-dot" aria-hidden="true" />
                  <span className="waiting-text">Generating reply</span>
                </div>
              )}

              <div ref={threadEndRef} />
            </div>
          )}
        </div>
      </main>

      <footer className="composer-dock">
        <div className="composer-container">
          <form className="composer-box" onSubmit={handleSubmit}>
            <textarea
              ref={textareaRef}
              rows={1}
              className="composer-input"
              aria-label="Your message"
              placeholder="Send a message to the model"
              value={draft}
              onChange={handleDraftChange}
              onKeyDown={handleKeyDown}
              autoFocus
            />
            <button
              type="submit"
              className="send-btn"
              disabled={!canSend}
              aria-label="Send message"
            >
              <ArrowUpIcon />
              <span>Send</span>
            </button>
          </form>

          <div className="composer-footer mono">
            <div className="shortcut-hints">
              <span className="hint-pair">
                <kbd className="keycap">Enter</kbd>
                <span>send</span>
              </span>
              <span className="hint-pair">
                <kbd className="keycap">Shift + Enter</kbd>
                <span>newline</span>
              </span>
            </div>
            <span className="turn-note">Stateless · 1 turn</span>
          </div>
        </div>
      </footer>
    </div>
  )
}
