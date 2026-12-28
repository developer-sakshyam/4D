import { apiBaseUrl } from './api'

export interface AssistantMessage {
  role: 'user' | 'assistant'
  content: string
}

export interface AssistantReply {
  answer: string
  source: 'cyberchino'
}

export class AssistantRequestError extends Error {
  retryable: boolean
  constructor(message: string, retryable = true) {
    super(message)
    this.name = 'AssistantRequestError'
    this.retryable = retryable
  }
}

export async function askSafetyAssistant(messages: AssistantMessage[], signal?: AbortSignal): Promise<AssistantReply> {
  const response = await fetch(`${apiBaseUrl}/api/assistant/chat`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: messages.slice(-16).map(({ role, content }) => ({ role, content })) }),
    signal,
  })
  const body = await response.json().catch(() => ({})) as AssistantReply & { detail?: string }
  if (!response.ok) {
    const retryable = response.status !== 402 && response.status !== 503 && response.status !== 401
    throw new AssistantRequestError(body.detail ?? 'CYBERचिनो is temporarily unavailable. Please try again.', retryable)
  }
  return body
}

export async function streamSafetyAssistant(
  messages: AssistantMessage[],
  onDelta: (chunk: string) => void,
  signal?: AbortSignal,
): Promise<void> {
  const response = await fetch(`${apiBaseUrl}/api/assistant/chat/stream`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    body: JSON.stringify({ messages: messages.slice(-16).map(({ role, content }) => ({ role, content })) }),
    signal,
  })

  if (!response.ok) {
    const errBody = await response.json().catch(() => ({})) as { detail?: string }
    const retryable = response.status !== 402 && response.status !== 503 && response.status !== 401
    throw new AssistantRequestError(errBody.detail ?? 'CYBERचिनो is temporarily unavailable. Please try again.', retryable)
  }

  if (!response.body) {
    throw new AssistantRequestError('CYBERचिनो is temporarily unreachable. Please try again.', true)
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const parts = buffer.split('\n\n')
    buffer = parts.pop() ?? ''

    for (const part of parts) {
      const line = part.split('\n').find((l) => l.startsWith('data:'))
      if (!line) continue
      const raw = line.slice(5).trim()
      if (!raw) continue
      let parsed: { delta?: string; error?: string; retryable?: boolean; done?: boolean }
      try {
        parsed = JSON.parse(raw)
      } catch {
        continue
      }
      if (parsed.error) {
        throw new AssistantRequestError(parsed.error, parsed.retryable !== false)
      }
      if (parsed.delta) onDelta(parsed.delta)
    }
  }
}
