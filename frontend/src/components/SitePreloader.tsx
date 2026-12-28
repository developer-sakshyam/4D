import { useEffect, useRef, useState } from 'react'
import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import officialLogo from '../styles/logo.png'
import './SitePreloader.css'

gsap.registerPlugin(useGSAP)

function shouldShowPreloader(): boolean {
  if (typeof window === 'undefined') return false
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false
  try {
    const navEntries = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[]
    const navType = navEntries[0]?.type
    if (navType === 'reload') return true
    if (navType === 'back_forward') return false
    if (document.referrer) {
      const refUrl = new URL(document.referrer)
      if (refUrl.origin === window.location.origin) return false
    }
  } catch {
    // Default to showing preloader if navigation timing is unavailable.
  }
  return true
}

export function SitePreloader() {
  const [visible, setVisible] = useState<boolean>(() => shouldShowPreloader())
  const rootRef = useRef<HTMLDivElement>(null)
  const completedRef = useRef(false)

  // Prevent scroll interaction while active and ensure failsafe teardown.
  useEffect(() => {
    if (!visible) return
    const html = document.documentElement
    const prevOverflow = html.style.overflow
    html.style.overflow = 'hidden'

    const failsafe = window.setTimeout(() => {
      if (!completedRef.current) {
        completedRef.current = true
        setVisible(false)
      }
    }, 3400)

    return () => {
      window.clearTimeout(failsafe)
      html.style.overflow = prevOverflow
    }
  }, [visible])

  useGSAP(() => {
    if (!visible || !rootRef.current) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      completedRef.current = true
      setVisible(false)
      return
    }

    const tl = gsap.timeline({
      onComplete: () => {
        completedRef.current = true
        setVisible(false)
      },
    })

    tl.fromTo(
      '.site-preloader__logo',
      { autoAlpha: 0, scale: 0.86 },
      { autoAlpha: 1, scale: 1, duration: 0.78, ease: 'power3.out' },
    )
      .to('.site-preloader__logo', {
        autoAlpha: 0,
        scale: 0.96,
        duration: 0.34,
        ease: 'power2.in',
      }, '+=0.26')
      .to('.site-preloader__panel--left', {
        xPercent: -102,
        duration: 0.92,
        ease: 'power4.inOut',
      }, '-=0.14')
      .to('.site-preloader__panel--right', {
        xPercent: 102,
        duration: 0.92,
        ease: 'power4.inOut',
      }, '<')

    return () => {
      tl.kill()
    }
  }, { scope: rootRef, dependencies: [visible] })

  if (!visible) return null

  return (
    <div
      className="site-preloader"
      ref={rootRef}
      aria-hidden="true"
    >
      <div className="site-preloader__panel site-preloader__panel--left" />
      <div className="site-preloader__panel site-preloader__panel--right" />
      <div className="site-preloader__logo">
        <span className="site-preloader__mark">
          <img src={officialLogo} alt="CYBERचिनो logo" />
        </span>
        <span className="site-preloader__wordmark">
          CYBERचिनो
        </span>
      </div>
    </div>
  )
}
