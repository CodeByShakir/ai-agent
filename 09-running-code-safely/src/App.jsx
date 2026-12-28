import { useState } from 'react'

// Sends one message to our own server, which runs the agent. The server streams
// back one JSON event per line, and we pass each one to onEvent as it arrives.
// history is the conversation so far, so the agent can remember it.
async function askAgent(message, history, onEvent) {
  const response = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, history }),
  })
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw new Error(body.error ?? 'The server did not answer. Is it running?')
  }

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = '' // the start of a line whose end hasn't arrived yet
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += value
    const lines = buffer.split('\n')
    buffer = lines.pop()
    for (const line of lines) {
      if (line) onEvent(JSON.parse(line))
    }
  }
}

// Tells the server whether the agent may run the tool it asked about.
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

// Shows exactly what the tool will do, before it does it.
function ApprovalCard({ message, onAnswer }) {
  return (
    <div className="message approval">
      <strong>Allow {message.name}?</strong>
      <dl>
        {Object.entries(message.args).map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{String(value)}</dd>
          </div>
        ))}
      </dl>
      {message.answer ? (
        <p>{message.answer}</p>
      ) : (
        <div className="buttons">
          <button onClick={() => onAnswer(message.id, true)}>Allow</button>
          <button className="deny" onClick={() => onAnswer(message.id, false)}>
            Deny
          </button>
        </div>
      )}
    </div>
  )
}

export default function App() {
  const [messages, setMessages] = useState([]) // what the page shows
  const [draft, setDraft] = useState('') // what is typed in the box
  const [waiting, setWaiting] = useState(false)

  function addMessage(role, text) {
    setMessages((current) => [...current, { role, text }])
  }

  // A piece of the answer: add it to the agent's last message, or start a new one.
  function addText(text) {
    setMessages((current) => {
      const last = current.at(-1)
      if (last?.role !== 'agent') return [...current, { role: 'agent', text }]
      return [...current.slice(0, -1), { ...last, text: last.text + text }]
    })
  }

  function handleEvent(event) {
    if (event.type === 'token') addText(event.text)
    if (event.type === 'tool_start') addMessage('tool', `Using ${event.name}`)
    if (event.type === 'approval') {
      const { id, name, args } = event
      setMessages((current) => [...current, { role: 'approval', id, name, args }])
    }
    if (event.type === 'error') addMessage('error', event.error)
  }

  async function handleAnswer(id, approved) {
    const answer = approved ? 'You allowed this.' : 'You said no.'
    setMessages((current) => current.map((m) => (m.id === id ? { ...m, answer } : m)))
    try {
      await sendApproval(id, approved)
    } catch (error) {
      addMessage('error', error.message)
    }
  }

  async function handleSubmit(event) {
    event.preventDefault()
    const message = draft.trim()
    if (!message || waiting) return

    // Only what was said goes in the history: not tool lines or errors.
    const history = messages
      .filter((m) => m.role === 'user' || m.role === 'agent')
      .map(({ role, text }) => ({ role, text }))

    addMessage('user', message)
    setDraft('')
    setWaiting(true)
    try {
      await askAgent(message, history, handleEvent)
    } catch (error) {
      addMessage('error', error.message)
    } finally {
      setWaiting(false)
    }
  }

  const last = messages.at(-1)
  const writing = last?.role === 'agent'
  const asking = last?.role === 'approval' && !last.answer

  return (
    <main>
      <h1>AI agent</h1>

      <div className="messages" aria-live="polite">
        {messages.length === 0 && <p className="hint">Send a message to start.</p>}
        {messages.map((message, index) =>
          message.role === 'approval' ? (
            <ApprovalCard key={index} message={message} onAnswer={handleAnswer} />
          ) : (
            <p key={index} className={`message ${message.role}`}>
              {message.text}
            </p>
          ),
        )}
        {waiting && !writing && !asking && <p className="hint">Waiting for the model…</p>}
      </div>

      <form onSubmit={handleSubmit}>
        <input
          aria-label="Your message"
          placeholder="Type a message"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          autoFocus
        />
        <button disabled={waiting}>Send</button>
      </form>
    </main>
  )
}
