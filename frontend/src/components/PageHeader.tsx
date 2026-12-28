import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { ArrowDownRight, LogOut } from 'lucide-react'
import officialLogo from '../styles/logo.png'
import PillNav from './PillNav.jsx'
import { CyberButton } from './CyberButton'

interface PageHeaderProps {
  activeHref: string
  theme: 'light' | 'dark'
  themeToggle: ReactNode
  sessionReady?: boolean
  isAuthenticated?: boolean
  onLogout?: () => void
}

const publicNavItems = [
  { label: 'Home', href: '/' },
  { label: 'Scam DNA', href: '/scam-dna' },
  { label: 'Community', href: '/community-reports' },
  { label: 'Resources', href: '/resources' },
]

const loggedOutNavItems = [...publicNavItems, { label: 'Login', href: '/login' }]
const loggedInNavItems = [...publicNavItems, { label: 'Dashboard', href: '/user-dashboard' }]

export function PageHeader({ activeHref, theme, themeToggle, sessionReady = true, isAuthenticated = false, onLogout }: PageHeaderProps) {
  const [scrolled, setScrolled] = useState(() => window.scrollY > 16)
  const isDark = theme === 'dark'
  const pillStyle = {
    '--pn-tile': isDark ? '#21251f' : '#f2f1e9',
    '--pn-tile-rim': isDark ? 'inset 0 0 0 1px #62665b' : 'inset 0 0 0 1px #85877c',
  } as CSSProperties

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 16)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <header className={`site-header${scrolled ? ' site-header--solid' : ''}`}>
      <a className="brand-lockup" href="/" aria-label="CYBERचिनो, home">
        <span className="brand-mark" aria-hidden="true">
          <img src={officialLogo} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }} />
        </span>
        <span className="brand-wordmark">CYBERचिनो</span>
      </a>

      <div className="main-nav-layout">
        <PillNav
          className="cyberchino-pill-nav"
          ariaLabel="Main navigation"
          logo={null}
          items={!sessionReady ? publicNavItems : isAuthenticated ? loggedInNavItems : loggedOutNavItems}
          activeHref={activeHref}
          onItemClick={undefined}
          onMenuToggle={undefined}
          itemStyle="pill"
          hoverEffect="fill"
          indicator="dot"
          layout="split"
          size="md"
          collapse="auto"
          surface="solid"
          theme={theme}
          barColor={isDark ? '#191d18' : '#e7e6dc'}
          textColor={isDark ? '#d2d4ca' : '#4f534b'}
          highlightColor={isDark ? '#b3c792' : '#536b47'}
          highlightTextColor={isDark ? '#151812' : '#f7f7f1'}
          style={pillStyle}
        />
      </div>

      <div className="header-actions">
        <CyberButton className="report-cta" href="/community-reports" aria-label="Report a scam"><span>Report a scam</span><ArrowDownRight size={16} aria-hidden="true" /></CyberButton>
        {sessionReady && isAuthenticated && <CyberButton className="report-cta account-logout" onClick={onLogout} aria-label="Log out"><span>Logout</span><LogOut size={16} aria-hidden="true" /></CyberButton>}
        {themeToggle}
      </div>
    </header>
  )
}
