import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import { ArrowUp, ExternalLink, X } from 'lucide-react'
import officialLogo from '../styles/logo.png'
import { AssistantRequestError, streamSafetyAssistant, type AssistantMessage } from '../lib/assistantApi'
import './DigitalSafetyAssistant.css'

const SAFE_LINKS = [
  'https://cyberbureau.nepalpolice.gov.np/report-cyber-crime/',
  'https://www.facebook.com/hacked',
  'mailto:cyberbureau@nepalpolice.gov.np',
]

function MessageText({ content }: { content: string }) {
  const parts = content.split(/(https:\/\/[^\s<>]+|mailto:[^\s<>]+)/g)
  return <>{parts.map((part, index) => {
    if (SAFE_LINKS.some((safeLink) => part === safeLink || (safeLink.endsWith('/') && part.startsWith(safeLink)))) {
      return <a key={`${part}-${index}`} href={part} target={part.startsWith('mailto:') ? undefined : '_blank'} rel={part.startsWith('mailto:') ? undefined : 'noreferrer'}>{part}<ExternalLink size={12} aria-hidden="true" /></a>
    }
    return <span key={`${index}-${part.slice(0, 8)}`}>{part}</span>
  })}</>
}

export function DigitalSafetyAssistant() {
  const rootRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const openerRef = useRef<HTMLButtonElement>(null)
  const timelineRef = useRef<gsap.core.Timeline | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const isOpenRef = useRef(false)
  const [isOpen, setIsOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [messages, setMessages] = useState<AssistantMessage[]>([])
  const [isSending, setIsSending] = useState(false)
  const [error, setError] = useState('')
  const [errorRetryable, setErrorRetryable] = useState(true)
  const listRef = useRef<HTMLDivElement>(null)

  useGSAP(() => {
    const panel = panelRef.current
    if (!panel) return
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    gsap.set(panel, { autoAlpha: 0, y: reduceMotion ? 0 : 18, scale: reduceMotion ? 1 : 0.985, transformOrigin: 'bottom right', pointerEvents: 'none' })
    const timeline = gsap.timeline({ paused: true })
    timeline.to(panel, { autoAlpha: 1, y: 0, scale: 1, pointerEvents: 'auto', duration: reduceMotion ? 0.01 : 0.34, ease: 'power3.out' })
      .fromTo(panel.querySelectorAll('.safety-assistant__enter'), { autoAlpha: 0, y: reduceMotion ? 0 : 8 }, { autoAlpha: 1, y: 0, duration: reduceMotion ? 0.01 : 0.23, stagger: reduceMotion ? 0 : 0.035, ease: 'power2.out' }, reduceMotion ? 0 : '-=0.16')
    timelineRef.current = timeline
    return () => { timeline.kill(); timelineRef.current = null }
  }, { scope: rootRef })

  const showPanel = useCallback(() => {
    if (isOpenRef.current) return
    isOpenRef.current = true
    setIsOpen(true)
    timelineRef.current?.play()
  }, [])

  const closePanel = useCallback(() => {
    if (!isOpenRef.current) return
    isOpenRef.current = false
    timelineRef.current?.reverse()
    setIsOpen(false)
    openerRef.current?.focus()
  }, [])

  useEffect(() => {
    const onOpenRequest = (event: Event) => {
      const prompt = (event as CustomEvent<{ prompt?: string }>).detail?.prompt
      showPanel()
      if (prompt) setDraft(prompt)
    }
    window.addEventListener('cyberchino:open-assistant', onOpenRequest)
    return () => window.removeEventListener('cyberchino:open-assistant', onOpenRequest)
  }, [showPanel])

  useEffect(() => () => abortRef.current?.abort(), [])

  useEffect(() => {
    if (isOpen) inputRef.current?.focus()
  }, [isOpen])

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight
  }, [messages, isSending, error])

  useEffect(() => {
    if (!isOpen) return
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') closePanel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isOpen, closePanel])

  async function runStream(conversation: AssistantMessage[]) {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setError('')
    setIsSending(true)
    let accumulated = ''
    setMessages([...conversation, { role: 'assistant', content: '' }])

    try {
      await streamSafetyAssistant(
        conversation,
        (delta) => {
          accumulated += delta
          setMessages([...conversation, { role: 'assistant', content: accumulated }])
        },
        controller.signal,
      )
      if (!accumulated.trim()) {
        throw new AssistantRequestError('CYBERचिनो returned an empty response. Please try again.', true)
      }
      setMessages([...conversation, { role: 'assistant', content: accumulated }])
    } catch (failure) {
      if (controller.signal.aborted) return
      setMessages(conversation)
      const msg = failure instanceof Error ? failure.message : 'CYBERचिनो is temporarily unreachable. Please try again.'
      const retryable = failure instanceof AssistantRequestError ? failure.retryable : true
      setError(msg)
      setErrorRetryable(retryable)
    } finally {
      if (!controller.signal.aborted) setIsSending(false)
    }
  }

  async function sendMessage(content: string) {
    const value = content.trim()
    if (!value || isSending) return
    const nextMessages: AssistantMessage[] = [...messages, { role: 'user', content: value }]
    setDraft('')
    await runStream(nextMessages)
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void sendMessage(draft)
  }

  function handleInputKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      void sendMessage(draft)
    }
  }

  function trapPanelFocus(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== 'Tab' || !panelRef.current) return
    const focusable = [...panelRef.current.querySelectorAll<HTMLElement>('button:not(:disabled), textarea:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])')]
      .filter((element) => element.offsetParent !== null)
    if (!focusable.length) return
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
  }

  function retryLastMessage() {
    if (isSending || !messages.some((m) => m.role === 'user')) return
    void runStream(messages)
  }

  return <div className="safety-assistant" data-open={isOpen} ref={rootRef}>
    <button
      ref={openerRef}
      type="button"
      className="safety-assistant__launcher"
      onClick={() => isOpen ? closePanel() : showPanel()}
      aria-expanded={isOpen}
      aria-controls="safety-assistant-panel"
      aria-label={isOpen ? 'Close CYBERचिनो' : 'Open CYBERचिनो'}
      title="CYBERचिनो"
    >
      <img className="safety-assistant__logo-img" src={officialLogo} alt="" aria-hidden="true" />
      <i className="safety-assistant__status-dot" aria-hidden="true" />
    </button>

    <section ref={panelRef} id="safety-assistant-panel" className="safety-assistant__panel" role="dialog" aria-modal="true" aria-labelledby="safety-assistant-title" aria-hidden={!isOpen} inert={!isOpen} onKeyDown={trapPanelFocus}>
      <header className="safety-assistant__header">
        <div className="safety-assistant__identity"><span className="safety-assistant__seal"><img src={officialLogo} alt="" aria-hidden="true" /><i /></span><div><p>CYBERचिनो INTELLIGENCE</p><h2 id="safety-assistant-title">CYBERचिनो</h2></div></div>
        <button className="safety-assistant__close" type="button" aria-label="Close CYBERचिनो" onClick={closePanel}><X size={19} /></button>
      </header>
      <div className="safety-assistant__privacy">Do not share passwords, OTPs, PINs, or banking details. This assistant does not store chat transcripts.</div>
      <div className="safety-assistant__messages" ref={listRef} aria-live="polite" aria-relevant="additions text">
        {messages.length === 0 ? <div className="safety-assistant__welcome safety-assistant__enter"><span className="safety-assistant__welcome-index">01 / CYBERचिनो INTELLIGENCE</span><h3>Ask CYBERचिनो about online safety.</h3><p>Get help with suspicious URLs, QR codes, payment screenshots, Scam DNA matches, or Nepal cybercrime reporting in English, Nepali, or Romanized Nepali.</p></div> : <div className="safety-assistant__thread">{messages.map((message, index) => <article className={`safety-assistant__message safety-assistant__message--${message.role}`} key={`${index}-${message.role}`}>
          {message.role === 'assistant' && <div className="safety-assistant__message-label"><img src={officialLogo} alt="" aria-hidden="true" /> CYBERचिनो</div>}
          <p>{message.content ? <MessageText content={message.content} /> : 'CYBERचिनो is thinking…'}</p>
        </article>)}
          {isSending && <div className="safety-assistant__typing" role="status" aria-label="CYBERचिनो is generating a response"><span /><span /><span /><small>CYBERचिनो is responding…</small></div>}
          {error && <div className="safety-assistant__error" role="alert"><p>{error}</p>{errorRetryable && <button type="button" onClick={retryLastMessage} disabled={isSending}>Retry</button>}</div>}
        </div>}
      </div>
      <form className="safety-assistant__composer" onSubmit={submit}>
        <label className="sr-only" htmlFor="safety-assistant-input">Your cybersecurity question</label>
        <textarea id="safety-assistant-input" ref={inputRef} value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={handleInputKey} placeholder="Ask in English, नेपाली, or Romanized Nepali…" rows={2} maxLength={4000} disabled={isSending} />
        <button className="safety-assistant__send" type="submit" aria-label="Send message" disabled={!draft.trim() || isSending}><ArrowUp size={18} /></button>
        <small>Enter to send · Shift + Enter for a new line</small>
      </form>
    </section>
  </div>
}
