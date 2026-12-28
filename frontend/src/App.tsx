import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { PageHeader } from './components/PageHeader'
import { ThemeToggle } from './components/ThemeToggle'
import { getActiveSection } from './data/sections'
import { useScrollProgress } from './hooks/useScrollProgress'
import { HomePage } from './pages/HomePage'
import { BusinessPage } from './pages/BusinessPage'
import { CommunityPage, LoginPage, ResourcesPage, ScamDnaPage, UserDashboardPage } from './pages/ProductPages'
import { getDemoSession, logoutDemo, type DemoUser } from './lib/demoApi'
import { CyberButton } from './components/CyberButton'
import { DigitalSafetyAssistant } from './components/DigitalSafetyAssistant'
import { SitePreloader } from './components/SitePreloader'
import './styles/index.css'

gsap.registerPlugin(useGSAP, ScrollTrigger)

type Theme = 'light' | 'dark'

function getPostLoginTarget() {
  const requested = new URLSearchParams(window.location.search).get('next')
  if (!requested) return '/user-dashboard'
  try {
    const target = new URL(requested, window.location.origin)
    if (target.origin === window.location.origin) return `${target.pathname}${target.search}${target.hash}`
  } catch { /* Invalid return targets fall back to the private dashboard. */ }
  return '/user-dashboard'
}

function getInitialTheme(): Theme {
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'
}

function App() {
  const appRef = useRef<HTMLDivElement>(null)
  const progressRef = useScrollProgress()
  const [theme, setTheme] = useState<Theme>(getInitialTheme)
  const [demoUser, setDemoUser] = useState<DemoUser | null>(null)
  const [sessionChecked, setSessionChecked] = useState(false)
  const path = window.location.pathname.replace(/\/$/, '') || '/'
  const activeSection = getActiveSection(path)

  useEffect(() => {
    document.title = `${activeSection.label} · CYBERचिनो`
  }, [activeSection.label])

  useEffect(() => {
    const controller = new AbortController()
    getDemoSession(controller.signal).then((session) => setDemoUser(session.user)).catch(() => setDemoUser(null)).finally(() => {
      if (!controller.signal.aborted) setSessionChecked(true)
    })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (!sessionChecked) return
    if (path === '/user-dashboard' && !demoUser) window.location.replace('/login?next=%2Fuser-dashboard')
    if (path === '/login' && demoUser) window.location.replace('/user-dashboard')
  }, [path, demoUser, sessionChecked])

  useGSAP(() => {
    const media = gsap.matchMedia()
    media.add('(prefers-reduced-motion: no-preference)', () => {
      if (path === '/') return
      gsap.from('.page-main > *', { autoAlpha: 0, y: 14, duration: 0.55, stagger: 0.055, ease: 'power3.out' })
      gsap.utils.toArray<HTMLElement>('[data-reveal]').forEach((element) => {
        gsap.from(element, { autoAlpha: 0, y: 20, duration: 0.62, ease: 'power2.out', scrollTrigger: { trigger: element, start: 'top 86%', toggleActions: 'play none none none' } })
      })
    }, appRef)
    return () => media.revert()
  }, { scope: appRef, dependencies: [path], revertOnUpdate: true })

  const applyTheme = (nextTheme: Theme) => {
    document.documentElement.dataset.theme = nextTheme
    const themeMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    if (themeMeta) themeMeta.content = nextTheme === 'light' ? '#f2f0e8' : '#121512'
    try { window.localStorage.setItem('cyberchino-theme', nextTheme) } catch { /* Theme still works for this visit. */ }
    flushSync(() => setTheme(nextTheme))
  }

  const handleLogout = async () => {
    await logoutDemo().catch(() => undefined)
    setDemoUser(null)
    window.location.assign('/')
  }

  const renderPage = () => {
    if (path === '/') return <HomePage />
    if (path === '/scam-dna') return <ScamDnaPage />
    if (path === '/community-reports') return <CommunityPage isAuthenticated={Boolean(demoUser)} />
    if (path === '/resources') return <ResourcesPage />
    if (path === '/business') return <BusinessPage user={demoUser} />
    if (path === '/login') return <LoginPage onLogin={(user) => { setDemoUser(user); window.location.assign(getPostLoginTarget()) }} />
    if (path === '/user-dashboard') {
      if (!sessionChecked || !demoUser) return <main className="page-main feature-page"><div className="feature-loading" role="status">Checking account session…</div></main>
      return <UserDashboardPage user={demoUser} />
    }
    return <main className="page-main feature-page not-found-page" id="main-content"><p className="eyebrow">404 / ROUTE NOT FOUND</p><h1>This path<br /><em>isn’t mapped.</em></h1><CyberButton className="action action--primary" href="/">Return home <span aria-hidden="true">→</span></CyberButton></main>
  }

  return (
    <div className="site-shell" data-theme={theme} id="top" ref={appRef}>
      <SitePreloader />
      <a className="skip-link" href="#main-content">Skip to content</a>
      <div className="reading-progress" role="progressbar" aria-label="Page reading progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={0} ref={progressRef} />
      <PageHeader activeHref={path} theme={theme} sessionReady={sessionChecked} isAuthenticated={Boolean(demoUser)} onLogout={handleLogout} themeToggle={<ThemeToggle theme={theme} onThemeChange={applyTheme} shellRef={appRef} />} />
      {renderPage()}
      {path !== '/user-dashboard' && <DigitalSafetyAssistant />}
    </div>
  )
}

export default App
