import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import { ArrowRight, Camera, Eye, EyeOff, FileSearch, Link2, LockKeyhole, ShieldAlert, ShieldCheck, Upload } from 'lucide-react'
import officialLogo from '../styles/logo.png'
import { CyberButton } from '../components/CyberButton'
import { ResourceAnalyticsCharts } from '../components/ResourceAnalyticsCharts'
import { ScamDnaMiniGraph } from '../components/ScamDnaIntelPanel'
import {
  analyzePaymentScreenshotReal,
  analyzeQrReal,
  analyzeUrlReal,
  getBillingStatus,
  getMyAnalyses,
  loginDemo,
  type BillingStatus,
  type DemoUser,
  type RealAnalysisBundle,
  type SavedAnalysisSummary,
} from '../lib/demoApi'
import './LoginPage.css'
import './ResourcesPage.css'
export { CommunityPage } from './CommunityPage'
export { ScamDnaPage } from './ScamDnaPage'
export { UserDashboardPage } from './UserDashboardPage'

function PageFooter() {
  return <footer className="site-footer"><a className="footer-brand" href="/">CYBERचिनो</a><span>CYBERSECURITY / DIGITAL SAFETY</span><a className="footer-top" href="/#top">BACK TO TOP ↑</a></footer>
}

function PageFrame({ marker, children, className = '' }: { marker: string; children: ReactNode; className?: string }) {
  return <><main className={`page-main feature-page ${className}`} id="main-content" tabIndex={-1}><div className="page-marker"><span>CN</span><span>{marker}</span><i /></div>{children}</main><PageFooter /></>
}

export function LoginPage({ onLogin }: { onLogin: (user: DemoUser) => void }) {
  const pageRef = useRef<HTMLElement>(null)
  const visualRef = useRef<HTMLDivElement>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const feedbackRef = useRef<HTMLDivElement>(null)
  const successTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [passwordVisible, setPasswordVisible] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  useGSAP((_, makeSafe) => {
    const media = gsap.matchMedia()
    media.add('(prefers-reduced-motion: no-preference)', () => {
      const compact = window.matchMedia('(max-width: 760px)').matches
      const timeline = gsap.timeline({ defaults: { ease: 'power3.out' } })
      if (compact) {
        timeline.from('.login-form-panel', { autoAlpha: 0, y: 20, duration: 0.5 })
          .from('.login-form-step', { autoAlpha: 0, y: 11, stagger: 0.07, duration: 0.35 }, '-=0.2')
          .from('.login-brand-panel', { autoAlpha: 0, y: 15, duration: 0.46 }, '-=0.05')
          .from('.login-wordmark', { autoAlpha: 0, y: 8, duration: 0.28 }, '-=0.18')
          .from('.login-brand-kicker', { autoAlpha: 0, y: 8, duration: 0.28 }, '-=0.1')
          .from('.login-title-word', { autoAlpha: 0, y: 18, stagger: 0.1, duration: 0.42, ease: 'power4.out' }, '-=0.1')
          .from('.login-brand-description', { autoAlpha: 0, y: 8, duration: 0.3 }, '-=0.14')
          .from('.login-signal', { autoAlpha: 0, clipPath: 'inset(8% 5% 8% 5%)', duration: 0.55 }, '-=0.12')
          .from('.login-brand-foot', { autoAlpha: 0, y: 8, duration: 0.26 }, '-=0.16')
      } else {
        timeline.from('.login-brand-panel', { autoAlpha: 0, x: -16, duration: 0.55 })
          .from('.login-wordmark', { autoAlpha: 0, y: 9, duration: 0.3 }, '-=0.18')
          .from('.login-brand-kicker', { autoAlpha: 0, y: 10, duration: 0.3 }, '-=0.12')
          .from('.login-title-word', { autoAlpha: 0, y: 25, stagger: 0.105, duration: 0.56, ease: 'power4.out' }, '-=0.18')
          .from('.login-brand-description', { autoAlpha: 0, y: 12, duration: 0.34 }, '-=0.24')
          .from('.login-signal', { autoAlpha: 0, clipPath: 'inset(8% 5% 8% 5%)', duration: 0.7 }, '-=0.3')
          .from('.login-brand-foot', { autoAlpha: 0, y: 8, duration: 0.28 }, '-=0.12')
          .from('.login-form-panel', { autoAlpha: 0, x: 17, duration: 0.52 }, '-=0.42')
          .from('.login-form-step', { autoAlpha: 0, y: 12, stagger: 0.075, duration: 0.36 }, '-=0.23')
      }
      const cursor = visualRef.current?.querySelector<HTMLElement>('.login-signal__cursor')
      if (cursor) gsap.to(cursor, { y: 88, duration: 3.8, repeat: -1, yoyo: true, ease: 'sine.inOut', delay: 1.25 })
    })

    const plane = visualRef.current?.querySelector<HTMLElement>('.login-signal__plane')
    const moveX = plane ? gsap.quickTo(plane, 'x', { duration: 0.65, ease: 'power3.out' }) : undefined
    const moveY = plane ? gsap.quickTo(plane, 'y', { duration: 0.65, ease: 'power3.out' }) : undefined
    const pointerMove = makeSafe?.((event: Event) => {
      const pointer = event as PointerEvent
      const bounds = visualRef.current?.getBoundingClientRect()
      if (!bounds || pointer.pointerType === 'touch' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
      const x = (pointer.clientX - bounds.left) / bounds.width - 0.5
      const y = (pointer.clientY - bounds.top) / bounds.height - 0.5
      moveX?.(x * 8)
      moveY?.(y * 6)
    })
    const pointerLeave = makeSafe?.(() => {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
      moveX?.(0)
      moveY?.(0)
    })
    const focusIn = makeSafe?.((event: Event) => {
      const shell = (event.target as HTMLElement).closest<HTMLElement>('.login-input-shell')
      const line = shell?.querySelector<HTMLElement>('.login-input-track')
      if (line && window.matchMedia('(prefers-reduced-motion: reduce)').matches) gsap.set(line, { scaleX: 1 })
      else if (line) gsap.to(line, { scaleX: 1, duration: 0.24, ease: 'power2.out' })
    })
    const focusOut = makeSafe?.((event: Event) => {
      const shell = (event.target as HTMLElement).closest<HTMLElement>('.login-input-shell')
      const next = (event as FocusEvent).relatedTarget
      if (shell?.contains(next as Node | null)) return
      const line = shell?.querySelector<HTMLElement>('.login-input-track')
      if (line && window.matchMedia('(prefers-reduced-motion: reduce)').matches) gsap.set(line, { scaleX: 0 })
      else if (line) gsap.to(line, { scaleX: 0, duration: 0.2, ease: 'power2.inOut' })
    })
    const buttonEnter = makeSafe?.(() => {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
      const arrow = formRef.current?.querySelector<SVGElement>('.login-submit svg')
      if (arrow) gsap.to(arrow, { x: 4, duration: 0.2, ease: 'power2.out' })
    })
    const buttonLeave = makeSafe?.(() => {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
      const arrow = formRef.current?.querySelector<SVGElement>('.login-submit svg')
      if (arrow) gsap.to(arrow, { x: 0, duration: 0.23, ease: 'power2.out' })
    })

    const visual = visualRef.current
    const form = formRef.current
    const submitButton = formRef.current?.querySelector<HTMLElement>('.login-submit')
    if (visual && pointerMove && pointerLeave) {
      visual.addEventListener('pointermove', pointerMove)
      visual.addEventListener('pointerleave', pointerLeave)
    }
    if (form && focusIn && focusOut) {
      form.addEventListener('focusin', focusIn)
      form.addEventListener('focusout', focusOut)
    }
    if (submitButton && buttonEnter && buttonLeave) {
      submitButton.addEventListener('pointerenter', buttonEnter)
      submitButton.addEventListener('pointerleave', buttonLeave)
    }
    return () => {
      media.revert()
      if (visual && pointerMove && pointerLeave) {
        visual.removeEventListener('pointermove', pointerMove)
        visual.removeEventListener('pointerleave', pointerLeave)
      }
      if (form && focusIn && focusOut) {
        form.removeEventListener('focusin', focusIn)
        form.removeEventListener('focusout', focusOut)
      }
      if (submitButton && buttonEnter && buttonLeave) {
        submitButton.removeEventListener('pointerenter', buttonEnter)
        submitButton.removeEventListener('pointerleave', buttonLeave)
      }
    }
  }, { scope: pageRef })

  useGSAP(() => {
    if (!feedbackRef.current || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    gsap.fromTo(feedbackRef.current, { autoAlpha: 0, y: 8 }, { autoAlpha: 1, y: 0, duration: 0.28, ease: 'power2.out' })
  }, { scope: pageRef, dependencies: [error, success], revertOnUpdate: true })

  useEffect(() => () => {
    if (successTimerRef.current) clearTimeout(successTimerRef.current)
  }, [])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    setSuccess('')
    try {
      const result = await loginDemo(username, password)
      setSuccess('Credentials verified. Opening your workspace…')
      const delay = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 300
      successTimerRef.current = setTimeout(() => onLogin(result.user), delay)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Login failed. Try again.')
    } finally {
      if (!successTimerRef.current) setBusy(false)
    }
  }

  return <>
    <main ref={pageRef} className="page-main feature-page login-page" id="main-content" tabIndex={-1}>
      <section className="login-experience" aria-labelledby="login-heading">
        <div className="login-brand-panel">
          <a className="login-wordmark" href="/" aria-label="CYBERचिनो home">
            <span className="login-wordmark__mark" aria-hidden="true">
              <img src={officialLogo} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }} />
            </span>
            <span>CYBERचिनो</span>
          </a>
          <div className="login-brand-copy">
            <p className="login-brand-kicker"><i aria-hidden="true" /> DIGITAL SAFETY / NEPAL</p>
            <h1 className="login-brand-title"><span className="login-title-word">Security is</span><span className="login-title-word"><em>a daily</em> practice.</span></h1>
            <p className="login-brand-description">Clear next steps for protecting your accounts, money, and privacy online.</p>
          </div>
          <div ref={visualRef} className="login-signal" aria-hidden="true">
            <div className="login-signal__plane">
              <svg viewBox="0 0 520 210" preserveAspectRatio="none">
                <path className="login-signal__grid" d="M0 35H520M0 105H520M0 175H520M65 0V210M195 0V210M325 0V210M455 0V210" />
                <path className="login-signal__route" d="M20 151H112L163 89H262L315 131H403L472 55H510" />
                <path className="login-signal__route-secondary" d="M20 183H137L190 132H280L331 74H420L478 105H510" />
                <circle className="login-signal__node" cx="112" cy="151" r="4" />
                <circle className="login-signal__node" cx="262" cy="89" r="4" />
                <circle className="login-signal__node" cx="403" cy="131" r="4" />
                <circle className="login-signal__node login-signal__node--active" cx="472" cy="55" r="5" />
              </svg>
              <span className="login-signal__cursor" />
              <span className="login-signal__index">SIGNAL / REVIEW</span>
            </div>
            <div className="login-signal__caption"><span>OBSERVE</span><i /><span>VERIFY</span><i /><span>PROTECT</span></div>
          </div>
          <div className="login-brand-foot"><span>CYBERचिनो</span><span>ACCOUNT ACCESS / 01</span></div>
        </div>

        <div className="login-form-panel">
          <div className="login-form-inner">
            <div className="login-form-top login-form-step"><span>ACCOUNT ACCESS</span><span><LockKeyhole size={14} aria-hidden="true" /> PRIVATE SESSION</span></div>
            <div className="login-form-intro login-form-step"><p className="eyebrow">SIGN IN</p><h2 id="login-heading">Welcome back.</h2><p>Enter your account details to continue.</p></div>
            <form ref={formRef} className="feature-form login-form" onSubmit={handleSubmit}>
              <div className="login-field login-form-step">
                <label className="field-label" htmlFor="account-username">Username</label>
                <div className="login-input-shell"><input id="account-username" name="username" autoComplete="username" value={username} onChange={(event) => { setUsername(event.target.value); setError('') }} disabled={busy} required /><span className="login-input-track" /></div>
              </div>
              <div className="login-field login-form-step">
                <label className="field-label" htmlFor="account-password">Password</label>
                <div className="login-input-shell"><input id="account-password" name="password" type={passwordVisible ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(event) => { setPassword(event.target.value); setError('') }} disabled={busy} required /><button className="login-password-toggle" type="button" aria-label={passwordVisible ? 'Hide password' : 'Show password'} aria-pressed={passwordVisible} disabled={busy} onClick={() => setPasswordVisible((visible) => !visible)}>{passwordVisible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}</button><span className="login-input-track" /></div>
              </div>
              {(error || success) && <div ref={feedbackRef} className={`login-feedback login-form-step${error ? ' login-feedback--error' : ' login-feedback--success'}`} role={error ? 'alert' : 'status'}><span className="login-feedback__mark" aria-hidden="true">{error ? '!' : '✓'}</span><p>{error || success}</p></div>}
              <CyberButton className="action action--primary form-submit login-submit login-form-step" type="submit" disabled={busy}><span>{busy ? (success ? 'Verified' : 'Signing in') : 'Sign in'}</span><ArrowRight size={17} aria-hidden="true" /></CyberButton>
            </form>
            <p className="login-privacy-note login-form-step"><ShieldCheck size={15} aria-hidden="true" /> Your credentials are used only to create your account session.</p>
          </div>
        </div>
      </section>
    </main>
    <PageFooter />
  </>
}

type ToolId = 'suspicious-url' | 'qr-code' | 'fake-payment'
const resourceTools: Array<{ id: ToolId; number: string; title: string; description: string }> = [
  { id: 'suspicious-url', number: '01', title: 'Suspicious URL Analyzer', description: 'Inspect DNS, HTTPS/TLS, redirects, and threat-intelligence checks, then match against Scam DNA.' },
  { id: 'qr-code', number: '02', title: 'QR Code Scanner', description: 'Upload a QR image or scan with your camera, inspect the decoded payload, and match against Scam DNA.' },
  { id: 'fake-payment', number: '03', title: 'Fake Payment Screenshot Analyzer', description: 'Extract receipt text via real OCR, check for missing/conflicting fields, and match against Scam DNA.' },
]

type UrlReview = { normalizedUrl: string; host: string; protocol: string; observations: string[] }
type BarcodeDetectorConstructor = new (options?: { formats: string[] }) => { detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue: string }>> }

function normalizeAndInspectUrl(value: string): UrlReview {
  const trimmed = value.trim()
  if (!trimmed) {
    throw new Error('Enter a website address (for example, https://example.com or example.com).')
  }
  if (/\s/.test(trimmed)) {
    throw new Error('Website addresses cannot contain spaces.')
  }

  let candidate: string
  if (trimmed.includes('://')) {
    const scheme = trimmed.split('://', 1)[0].toLowerCase()
    if (scheme !== 'http' && scheme !== 'https') {
      throw new Error('Only http:// and https:// website addresses are supported.')
    }
    candidate = trimmed
  } else if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    throw new Error('Only http:// and https:// website addresses are supported.')
  } else {
    candidate = `https://${trimmed}`
  }

  let parsed: URL
  try {
    parsed = new URL(candidate)
  } catch {
    throw new Error('Enter a valid website address (for example, https://example.com or example.com).')
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// and https:// website addresses are supported.')
  }

  const host = parsed.hostname.toLowerCase().replace(/\.+$/, '')
  const isIp = /^(\d{1,3}\.){3}\d{1,3}$/.test(host) || (host.startsWith('[') && host.endsWith(']'))
  if (!host || (!isIp && (!host.includes('.') || host.includes('..') || host.startsWith('.')))) {
    throw new Error('Enter a valid website domain or URL (for example, https://example.com or example.com).')
  }

  const observations: string[] = []
  if (parsed.protocol === 'http:') observations.push('This address uses HTTP, so the connection is not encrypted in transit.')
  if (parsed.username || parsed.password) observations.push('The address contains user-information before the host. Treat this as a warning sign and verify the destination carefully.')
  if (host.startsWith('xn--') || host.includes('.xn--')) observations.push('The hostname contains punycode labels. This can be legitimate, but inspect the spelling and source closely.')
  if (isIp) observations.push('The host is an IP address rather than a conventional domain name.')
  if (parsed.port && !((parsed.protocol === 'http:' && parsed.port === '80') || (parsed.protocol === 'https:' && parsed.port === '443'))) observations.push(`A non-default port (${parsed.port}) is present in the address.`)
  if (host.split('.').length >= 5) observations.push('The hostname has several subdomain levels. Check which organization controls the registered domain.')
  if (candidate.length > 140) observations.push('This is a long address. Read the hostname carefully before opening it.')
  return { normalizedUrl: parsed.toString(), host: parsed.host, protocol: parsed.protocol.slice(0, -1).toUpperCase(), observations }
}

export function ResourcesPage() {
  const rootRef = useRef<HTMLDivElement>(null)
  const { contextSafe } = useGSAP({ scope: rootRef })
  const [active, setActive] = useState<ToolId>(() => {
    const requested = window.location.hash.slice(1)
    return resourceTools.some((item) => item.id === requested) ? requested as ToolId : 'suspicious-url'
  })
  const [url, setUrl] = useState('')
  const [urlReview, setUrlReview] = useState<UrlReview | null>(null)
  const [urlError, setUrlError] = useState('')
  const [qrFile, setQrFile] = useState('')
  const [qrText, setQrText] = useState('')
  const [qrError, setQrError] = useState('')
  const [qrLoading, setQrLoading] = useState(false)
  const [paymentFile, setPaymentFile] = useState('')
  const [resultRevision, setResultRevision] = useState(0)
  const [bundle, setBundle] = useState<RealAnalysisBundle | null>(null)
  const [dnaLoading, setDnaLoading] = useState(false)
  const [dnaError, setDnaError] = useState('')
  const [history, setHistory] = useState<SavedAnalysisSummary[]>([])
  const [billing, setBilling] = useState<BillingStatus | null>(null)
  const [cameraActive, setCameraActive] = useState(false)
  const [cameraError, setCameraError] = useState('')
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const scanTimerRef = useRef<number | null>(null)
  const selectedTool = resourceTools.find((item) => item.id === active)!
  const animateUpload = contextSafe((element: HTMLLabelElement, engaging: boolean) => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    gsap.to(element, { y: engaging ? -2 : 0, scale: engaging ? 1.005 : 1, duration: .18, ease: 'power2.out', overwrite: true })
  })

  function loadHistory() {
    getMyAnalyses(6, 0).then((res) => setHistory(res.analyses)).catch(() => undefined)
    getBillingStatus().then((res) => setBilling(res)).catch(() => undefined)
  }

  function handleCompletedScan(res: RealAnalysisBundle) {
    setBundle(res)
    loadHistory()
    if (res.billing) {
      setBilling(res.billing)
    }
  }

  useEffect(() => {
    loadHistory()
  }, [])

  function stopCamera() {
    if (scanTimerRef.current) { window.clearInterval(scanTimerRef.current); scanTimerRef.current = null }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    setCameraActive(false)
  }

  useEffect(() => () => stopCamera(), [])

  async function startCameraScan() {
    setCameraError('')
    const Detector = (window as Window & { BarcodeDetector?: BarcodeDetectorConstructor }).BarcodeDetector
    if (!navigator.mediaDevices?.getUserMedia || !Detector) {
      setCameraError('Live camera QR scanning is not supported in this browser. Upload a QR image instead.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
      streamRef.current = stream
      setCameraActive(true)
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          void videoRef.current.play()
        }
      }, 60)
      const detector = new Detector({ formats: ['qr_code'] })
      scanTimerRef.current = window.setInterval(() => {
        const video = videoRef.current
        if (!video || video.readyState < 2) return
        void detector.detect(video).then((codes) => {
          const val = codes[0]?.rawValue?.trim()
          if (!val) return
          stopCamera()
          setQrText(val)
          setDnaLoading(true)
          void analyzeQrReal(null, val)
            .then((res) => { setBundle(res); loadHistory() })
            .catch((e: unknown) => setDnaError(e instanceof Error ? e.message : 'QR analysis failed.'))
            .finally(() => setDnaLoading(false))
        }).catch(() => undefined)
      }, 450)
    } catch {
      setCameraError('Camera access was denied or no camera was found.')
      stopCamera()
    }
  }

  useGSAP(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const entrance = gsap.timeline({ defaults: { ease: 'power3.out' } })
    entrance.from('.resources-product-hero .eyebrow', { autoAlpha: 0, x: -12, duration: .35 })
      .from('.resources-product-hero h1', { autoAlpha: 0, y: 20, duration: .62 }, '-=.12')
      .from('.resources-product-hero .feature-lede, .resources-index', { autoAlpha: 0, y: 10, duration: .38, stagger: .08 }, '-=.25')
      .from('.resource-menu-item', { autoAlpha: 0, x: -10, duration: .36, stagger: .07 }, '-=.1')
      .from('.resource-tool', { clipPath: 'inset(0 0 0 5%)', autoAlpha: 0, duration: .5 }, '-=.2')
  }, { scope: rootRef })

  useGSAP(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    gsap.fromTo('.resource-tool', { autoAlpha: 0, y: 8 }, { autoAlpha: 1, y: 0, duration: .28, ease: 'power2.out' })
  }, { scope: rootRef, dependencies: [active], revertOnUpdate: true })

  useGSAP(() => {
    if (!resultRevision || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    gsap.fromTo('.resources-analysis-result', { autoAlpha: 0, y: 9, clipPath: 'inset(0 0 100% 0)' }, { autoAlpha: 1, y: 0, clipPath: 'inset(0 0 0% 0)', duration: .38, ease: 'power2.out' })
  }, { scope: rootRef, dependencies: [resultRevision], revertOnUpdate: true })

  useGSAP(() => {
    if (!qrLoading || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    gsap.fromTo('.resources-progress', { autoAlpha: 0, y: 5 }, { autoAlpha: 1, y: 0, duration: .2, ease: 'power2.out' })
  }, { scope: rootRef, dependencies: [qrLoading], revertOnUpdate: true })

  function switchTool(id: ToolId) {
    stopCamera()
    setActive(id)
    setBundle(null)
    setDnaError('')
    setDnaLoading(false)
    window.history.replaceState(null, '', `/resources#${id}`)
  }

  async function analyzeUrl(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setUrlReview(null)
    setUrlError('')
    setBundle(null)
    setDnaError('')
    let localReview: UrlReview
    try {
      localReview = normalizeAndInspectUrl(url)
      setUrlReview(localReview)
      setResultRevision((revision) => revision + 1)
    } catch (error) {
      setUrlError(error instanceof Error ? error.message : 'Enter a valid website address.')
      setResultRevision((revision) => revision + 1)
      return
    }
    setDnaLoading(true)
    try {
      const res = await analyzeUrlReal(localReview.normalizedUrl)
      handleCompletedScan(res)
    } catch (error) {
      setDnaError(error instanceof Error ? error.message : 'Backend URL inspection failed.')
    } finally {
      setDnaLoading(false)
    }
  }

  async function decodeQr(file: File | undefined) {
    setQrFile(file?.name ?? '')
    setQrText('')
    setQrError('')
    setBundle(null)
    setDnaError('')
    if (!file) return
    setQrLoading(true)
    try {
      let decoded = ''
      const Detector = (window as Window & { BarcodeDetector?: BarcodeDetectorConstructor }).BarcodeDetector
      if (Detector) {
        const bitmap = await createImageBitmap(file)
        try {
          const detector = new Detector({ formats: ['qr_code'] })
          const codes = await detector.detect(bitmap)
          decoded = codes[0]?.rawValue?.trim() ?? ''
        } finally { bitmap.close() }
      }
      // Always pass to backend (which decodes via Pillow+zxing-cpp if browser didn't)
      setDnaLoading(true)
      const res = await analyzeQrReal(file, decoded)
      if (res.qr_analysis?.payload) setQrText(res.qr_analysis.payload)
      handleCompletedScan(res)
    } catch (error) {
      setQrError(error instanceof Error ? error.message : 'The QR image could not be decoded.')
    } finally {
      setQrLoading(false)
      setDnaLoading(false)
      setResultRevision((revision) => revision + 1)
    }
  }

  function reviewQrUrl() {
    if (!qrText) return
    switchTool('suspicious-url')
    try {
      const review = normalizeAndInspectUrl(qrText)
      setUrl(review.normalizedUrl)
      setUrlReview(review)
      setUrlError('')
      setDnaLoading(true)
      void analyzeUrlReal(review.normalizedUrl).then((res) => { setBundle(res); loadHistory() }).catch((e: unknown) => setDnaError(e instanceof Error ? e.message : 'Analysis failed.')).finally(() => setDnaLoading(false))
    } catch (error) {
      setUrl(qrText)
      setUrlError(error instanceof Error ? error.message : 'The address could not be parsed.')
    }
  }

  async function handlePaymentUpload(file: File | undefined) {
    setPaymentFile(file?.name ?? '')
    setBundle(null)
    setDnaError('')
    if (!file) return
    setDnaLoading(true)
    try {
      const res = await analyzePaymentScreenshotReal(file)
      handleCompletedScan(res)
    } catch (error) {
      setDnaError(error instanceof Error ? error.message : 'Screenshot analysis failed.')
    } finally {
      setDnaLoading(false)
      setResultRevision((revision) => revision + 1)
    }
  }

  function renderRealResult(data: RealAnalysisBundle) {
    const u = data.url_analysis ?? data.qr_analysis?.url_analysis ?? null
    const o = data.ocr_analysis ?? null
    const scamDna = data.scam_dna
    const risk = scamDna?.risk ?? null
    const matches = Array.isArray(scamDna?.matches) ? scamDna.matches : []
    const hasMatches = matches.length > 0
    const graphNodes = Array.isArray(scamDna?.graph?.nodes) ? scamDna.graph.nodes : []
    const graphEdges = Array.isArray(scamDna?.graph?.edges) ? scamDna.graph.edges : []
    const signals = Array.isArray(u?.signals) ? u.signals : []
    const redirects = Array.isArray(u?.redirects) ? u.redirects : []
    const threatChecks = Array.isArray(u?.threat_intel?.checks) ? u.threat_intel.checks : []

    return (
      <div className="intel-panel" role="region" aria-label="Real analysis result">
        {u && (
          <div className="intel-banner">
            <div className="intel-banner__top">
              <span className="intel-banner__title-row"><FileSearch size={15} /> Backend URL Inspection</span>
              <span className={`intel-badge intel-badge--${data.risk_level === 'unknown' ? 'none' : data.risk_level}`}>Risk: {data.risk_level ?? u.risk_level ?? 'unknown'}</span>
            </div>
            <p><strong>Destination:</strong> <code>{u.final_url || u.normalized_url}</code> · HTTP: {u.http_status ?? '—'} · TLS: {u.tls_valid === true ? `valid${u.tls_details?.issuer ? ` (${u.tls_details.issuer})` : ''}` : u.tls_valid === false ? 'invalid' : 'unchecked'} · Status: {u.inspection_status}</p>
            {data.risk_breakdown && <p><strong>Risk calculation:</strong> {data.risk_breakdown.formula_explanation}</p>}
            {u.assessment_summary && <p><strong>Assessment ({u.assessment_category ?? u.risk_level}):</strong> {u.assessment_summary}</p>}
            {u.rdap_domain?.status === 'completed' && (
              <p><strong>Domain RDAP:</strong> {u.rdap_domain.domain_age_days != null ? `${u.rdap_domain.domain_age_days} days old` : 'age unavailable'}{u.rdap_domain.registrar ? ` · Registrar: ${u.rdap_domain.registrar}` : ''}</p>
            )}
            {u.hosting_info?.status === 'completed' && (
              <p><strong>Hosting:</strong> {u.hosting_info.ip}{u.hosting_info.network_name ? ` · ${u.hosting_info.network_name}` : ''}{u.hosting_info.country ? ` (${u.hosting_info.country})` : ''}</p>
            )}
            {u.detection_confidence && u.reputation_coverage && (
              <p><strong>Confidence:</strong> {u.detection_confidence} · <strong>Reputation coverage:</strong> {u.reputation_coverage.external_feeds_status} ({u.reputation_coverage.note})</p>
            )}
            {redirects.length > 0 && <p><strong>Redirects ({redirects.length}):</strong> <code>{redirects.join(' → ')}</code></p>}
            {u.page_title && <p><strong>Page title:</strong> {u.page_title}</p>}
            {u.inspection_error && <p><strong>Inspection note:</strong> {u.inspection_error}</p>}
            {signals.length > 0 && <ul className="intel-match-card__list">{signals.map((s) => <li key={`${s.code}-${s.message}`}><strong>[{s.severity}]</strong> {s.message}</li>)}</ul>}
            <p>{u.safety_note}</p>
            <div className="intel-meta-strip">
              {threatChecks.map((c) => <span key={c.provider}>{c.provider}: {c.status}</span>)}
              <span>{data.saved_to_history ? 'SAVED TO YOUR HISTORY' : 'SIGN IN TO SAVE HISTORY'}</span>
            </div>
          </div>
        )}

        {o && (
          <div className={`intel-banner ${o.ocr_status === 'unavailable' || o.ocr_status === 'error' ? 'intel-banner--unavailable' : ''}`}>
            <div className="intel-banner__top">
              <span className="intel-banner__title-row"><ShieldAlert size={15} /> Payment Screenshot OCR ({o.ocr_status})</span>
              {o.ocr_engine && <span className="intel-badge intel-badge--none">{o.ocr_engine}</span>}
            </div>
            {o.error && <p>{o.error}</p>}
            {o.fields && (
              <ul className="intel-match-card__list">
                <li><strong>Provider:</strong> {o.fields.provider ?? 'Not detected'}</li>
                <li><strong>Amounts:</strong> {o.fields.amounts.join(', ') || 'Not detected'}</li>
                <li><strong>Transaction IDs:</strong> {o.fields.transaction_ids.join(', ') || 'Not detected'}</li>
                <li><strong>Sender / Recipient:</strong> {[...(o.fields.senders ?? []), ...(o.fields.recipients ?? [])].join(' → ') || 'Not detected'}</li>
                <li><strong>Dates / Times:</strong> {[...o.fields.dates, ...o.fields.times].join(' ') || 'Not detected'}</li>
                {o.fields.inconsistencies.map((inc) => <li key={inc}><strong>Check:</strong> {inc}</li>)}
              </ul>
            )}
            {o.extracted_text && (
              <details style={{ marginTop: '0.35rem' }}>
                <summary style={{ cursor: 'pointer', fontSize: '0.74rem', color: 'var(--ip-accent)' }}>View extracted OCR text</summary>
                <pre style={{ margin: '0.4rem 0 0', whiteSpace: 'pre-wrap', fontSize: '0.74rem', color: 'var(--ip-muted)' }}>{o.extracted_text}</pre>
              </details>
            )}
            <p>{o.verification_warning}</p>
          </div>
        )}

        <ResourceAnalyticsCharts data={data} />

        {scamDna?.status === 'unavailable' ? (
          <div className="intel-banner intel-banner--unavailable"><p>{scamDna.error}</p></div>
        ) : risk && (
          <div className={`intel-banner intel-banner--${risk.level}`}>
            <div className="intel-banner__top">
              <span className="intel-banner__title-row"><ShieldAlert size={15} /> Scam DNA Intelligence Match</span>
              <span className={`intel-badge intel-badge--${risk.level}`}>{risk.label}</span>
            </div>
            <h4>{hasMatches ? 'Similar scam previously reported.' : risk.headline}</h4>
            <p>{risk.explanation}</p>
            <div className="intel-meta-strip">
              <span>REVIEWED REPORTS CHECKED: {scamDna?.pool_counts?.reviewed_reports_checked ?? 0}</span>
              <span>YOUR SAVED ANALYSES CHECKED: {scamDna?.pool_counts?.own_analyses_checked ?? 0}</span>
              <span>MATCHED: {risk.matched_incident_count ?? 0}</span>
            </div>
          </div>
        )}

        {hasMatches && graphEdges.length > 0 && (
          <ScamDnaMiniGraph nodes={graphNodes} edges={graphEdges} heading="Real database match graph" />
        )}
      </div>
    )
  }

  return <PageFrame marker="SECURITY TOOLKIT / THREE TOOLS" className="resources-product-page">
    <div className="resources-workspace-page" ref={rootRef}>
      <div className="feature-hero resources-product-hero"><div><p className="eyebrow">RESOURCES / PRACTICAL AND HONEST</p><h1>Tools for a<br /><em>safer next step.</em></h1><p className="feature-lede">Inspect a link, decode a QR destination, or review the limits of a payment screenshot. Each tool states exactly what it can and cannot establish.</p></div><div className="resources-index">NEPAL<br />DIGITAL<br />SAFETY<br /><small>TOOLKIT / 03</small></div></div>
      <div className="resource-workspace resources-workspace-v2"><nav className="resource-menu" aria-label="Security tools">{resourceTools.map((item) => <button type="button" key={item.id} className={active === item.id ? 'resource-menu-item is-active' : 'resource-menu-item'} onClick={() => switchTool(item.id)} aria-current={active === item.id ? 'page' : undefined}><span>{item.number}</span><strong>{item.title}</strong><ArrowRight size={15} /></button>)}</nav>
        <section id={active} className="resource-tool resources-tool-v2" aria-labelledby="resource-title" aria-live="polite" aria-busy={qrLoading}><header><span>RESOURCE / {selectedTool.number}</span><span>{billing ? (billing.is_premium ? `${billing.plan_name.toUpperCase()} · FULL ACCESS` : 'FREE PLAN · UNLIMITED BASIC') : 'LOCAL REVIEW / NO REPUTATION VERDICT'}</span></header><h2 id="resource-title">{selectedTool.title}</h2><p>{selectedTool.description}</p>
          {active === 'suspicious-url' && <form className="tool-form-block resources-form" onSubmit={analyzeUrl} noValidate><label className="field-label" htmlFor="resource-url">Website URL</label><input id="resource-url" type="text" inputMode="url" value={url} onChange={(event) => { setUrl(event.target.value); setUrlError(''); setUrlReview(null); setBundle(null); setDnaError('') }} placeholder="https://example.com or example.com" autoComplete="url" required /><p className="resources-field-note">Inspects DNS, HTTPS/TLS, redirects, and headers (SSRF-safe), compares against real Scam DNA records, and saves to your history when signed in.</p><CyberButton className="action action--primary" type="submit" disabled={dnaLoading}>{dnaLoading ? 'Inspecting…' : 'Analyze URL & check Scam DNA'} <ArrowRight size={16} /></CyberButton>{urlError && <div className="tool-result resources-analysis-result resources-error" role="alert"><ShieldAlert /><p>{urlError}</p></div>}{urlReview && !bundle && !dnaLoading && <div className="tool-result resources-analysis-result" role="status"><FileSearch /><div><strong>Local structure review</strong><p>Host: <code>{urlReview.host}</code> · Protocol: {urlReview.protocol}</p></div></div>}{dnaError && <div className="tool-result resources-analysis-result resources-error" role="alert"><ShieldAlert /><p>{dnaError}</p></div>}{bundle && renderRealResult(bundle)}</form>}
          {active === 'qr-code' && <div className="tool-form-block resources-form"><div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', width: '100%' }}><CyberButton className="action action--quiet" type="button" onClick={() => (cameraActive ? stopCamera() : void startCameraScan())}><Camera size={15} /> {cameraActive ? 'Stop camera' : 'Scan with camera'}</CyberButton></div>{cameraError && <p className="resources-field-note" role="alert" style={{ color: '#e08d80' }}>{cameraError}</p>}{cameraActive && <video ref={videoRef} playsInline muted style={{ width: '100%', maxHeight: '16rem', border: '1px solid var(--resource-line)', background: '#000' }} />}<label className="upload-zone resources-upload" onPointerEnter={(event) => animateUpload(event.currentTarget, true)} onPointerLeave={(event) => animateUpload(event.currentTarget, false)} onFocusCapture={(event) => animateUpload(event.currentTarget, true)} onBlurCapture={(event) => animateUpload(event.currentTarget, false)}><Upload /><strong>{qrFile || 'Choose a QR image'}</strong><span>Decoded on server (Pillow + zxing-cpp) or locally, then sent to URL &amp; Scam DNA analyzers.</span><input type="file" accept="image/*" onChange={(event) => void decodeQr(event.target.files?.[0])} /></label>{(qrLoading || dnaLoading) && <p className="resources-progress" role="status">Decoding &amp; analyzing QR payload…</p>}{qrError && <div className="tool-result resources-analysis-result resources-error" role="alert"><ShieldAlert /><p>{qrError}</p></div>}{qrText && <div className="tool-result resources-analysis-result" role="status"><Link2 /><div><strong>QR content decoded</strong><p className="resources-qr-content">{qrText}</p>{/^https?:\/\//i.test(qrText) && <CyberButton className="action action--primary" type="button" onClick={reviewQrUrl}>Open in URL Analyzer <ArrowRight size={16} /></CyberButton>}</div></div>}{dnaError && <div className="tool-result resources-analysis-result resources-error" role="alert"><ShieldAlert /><p>{dnaError}</p></div>}{bundle && renderRealResult(bundle)}</div>}
          {active === 'fake-payment' && <div className="tool-form-block resources-form"><label className="upload-zone resources-upload" onPointerEnter={(event) => animateUpload(event.currentTarget, true)} onPointerLeave={(event) => animateUpload(event.currentTarget, false)} onFocusCapture={(event) => animateUpload(event.currentTarget, true)} onBlurCapture={(event) => animateUpload(event.currentTarget, false)}><Upload /><strong>{paymentFile || 'Upload a payment screenshot'}</strong><span>Real OCR (Tesseract / Windows Native OCR / OCR.space) + inconsistency &amp; Scam DNA check.</span><input type="file" accept="image/*" onChange={(event) => void handlePaymentUpload(event.target.files?.[0])} /></label>{dnaLoading && <p className="resources-progress" role="status">Validating image &amp; running OCR extraction…</p>}{dnaError && <div className="tool-result resources-analysis-result resources-error" role="alert"><ShieldAlert /><p>{dnaError}</p></div>}{bundle && renderRealResult(bundle)}</div>}
          {history.length > 0 && (
            <div style={{ marginTop: '2rem', paddingTop: '1rem', borderTop: '1px solid var(--resource-line)' }}>
              <span className="resources-field-note" style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 700, letterSpacing: '0.08em' }}>YOUR RECENT SAVED ANALYSES</span>
              <div style={{ display: 'grid', gap: '0.35rem' }}>
                {history.map((item) => (
                  <div key={item.id} style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem', fontSize: '0.76rem', color: 'var(--resource-muted)' }}>
                    <span><strong>{item.analysis_type.toUpperCase()}</strong> · {item.input_summary}</span>
                    <span>{item.status} · {item.risk_level}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  </PageFrame>
}


