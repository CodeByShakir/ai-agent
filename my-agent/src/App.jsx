import { useEffect, useRef, useState } from 'react'

const STARTER_PROMPTS = [
  'Explain FastAPI in 3 sentences',
  'What files are in this folder?',
  'Write a Python palindrome check',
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

function SparkIcon({ className = '' }) {
  return (
    <svg
      className={className}
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M12 2L14.4 9.6L22 12L14.4 14.4L12 22L9.6 14.4L2 12L9.6 9.6L12 2Z" />
    </svg>
  )
}

function NewChatIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <path d="M8 3.25V12.75M3.25 8H12.75" strokeLinecap="round" />
    </svg>
  )
}

function ArrowUpIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
      <path d="M9 14V4" strokeLinecap="round" />
      <path d="M4.75 8.25L9 4L13.25 8.25" strokeLinecap="round" strokeLinejoin="round" />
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
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`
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

  function handleNewChat() {
    if (waiting) return
    setMessages([])
    setCopiedId(null)
    textareaRef.current?.focus()
  }

  const canSend = draft.trim().length > 0 && !waiting

  return (
    <div className="chat-shell">
      <header className="topbar">
        <div className="topbar-left">
          <h1 className="brand-title">AI agent</h1>
          <span className="model-tag mono">gemini-3.5-flash-lite</span>
        </div>

        <div className="topbar-right">
          {messages.length > 0 && (
            <button
              type="button"
              className="new-chat-btn"
              onClick={handleNewChat}
              disabled={waiting}
              aria-label="New chat"
            >
              <NewChatIcon />
              <span>New chat</span>
            </button>
          )}
        </div>
      </header>

      <main className="thread-scroll" aria-live="polite">
        <div className="thread-inner">
          {messages.length === 0 ? (
            <section className="welcome">
              <h2 className="welcome-heading">What can I help with?</h2>
              <p className="welcome-sub">
                Connected to your local FastAPI + Gemini backend
              </p>

              <div className="prompt-chips">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    className="prompt-chip"
                    onClick={() => sendMessage(prompt)}
                    disabled={waiting}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </section>
          ) : (
            <div className="message-stream">
              {messages.map((msg) => {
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
                return (
                  <article key={msg.id} className="turn-agent">
                    <div className="agent-avatar" aria-hidden="true">
                      <SparkIcon />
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
                        <span className="turn-time mono">{msg.timestamp}</span>
                      </div>
                    </div>
                  </article>
                )
              })}

              {waiting && (
                <div className="turn-waiting" aria-label="Thinking">
                  <div className="agent-avatar waiting-pulse" aria-hidden="true">
                    <SparkIcon />
                  </div>
                  <span className="waiting-label">Thinking…</span>
                </div>
              )}

              <div ref={threadEndRef} />
            </div>
          )}
        </div>
      </main>

      <footer className="composer-area">
        <div className="composer-wrap">
          <form className="composer-pill" onSubmit={handleSubmit}>
            <textarea
              ref={textareaRef}
              rows={1}
              className="composer-textarea"
              aria-label="Ask anything"
              placeholder="Ask anything"
              value={draft}
              onChange={handleDraftChange}
              onKeyDown={handleKeyDown}
              autoFocus
            />
            <button
              type="submit"
              className="send-circle"
              disabled={!canSend}
              aria-label="Send message"
            >
              <ArrowUpIcon />
            </button>
          </form>

          <p className="composer-caption">
            Stateless single-turn chat · Enter to send, Shift+Enter for a new line
          </p>
        </div>
      </footer>
    </div>
  )
}
