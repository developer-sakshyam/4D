import { useEffect, useRef, useState } from 'react'
import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { ArrowRight, Check, ChevronDown, LockKeyhole, ShieldCheck } from 'lucide-react'
import { CyberButton } from '../components/CyberButton'
import {
  getBillingPlans,
  getBillingStatus,
  startBillingCheckout,
  verifyBillingPayment,
  type BillingPlansResponse,
  type BillingStatus,
  type DemoUser,
} from '../lib/demoApi'
import './BusinessPage.css'

gsap.registerPlugin(useGSAP, ScrollTrigger)

const FAQ_ITEMS = [
  {
    q: 'Are basic Scam Analyzer scans really unlimited on the Free plan?',
    a: 'Yes. Every user can run unlimited basic URL, QR code, and fake payment screenshot analyses on the Free plan with no monthly cap.',
  },
  {
    q: 'Can I upgrade at any time?',
    a: 'Yes. You can initiate a Monthly (Rs. 199) or Yearly (Rs. 1,199) upgrade from this page whenever your account is signed in and a configured Nepal payment gateway is available.',
  },
  {
    q: 'What happens when my subscription expires?',
    a: 'When an active Premium period ends, your account automatically reverts to the Free plan with unlimited basic analyses. Your saved reports and analysis history remain preserved.',
  },
  {
    q: 'Is payment verified securely?',
    a: 'Subscriptions are never activated by clicking a button or returning to a success URL. Activation occurs only after server-side cryptographic signature verification (eSewa) or official lookup verification (Khalti).',
  },
  {
    q: 'Can I switch between monthly and yearly plans?',
    a: 'Yes. Yearly billing is Rs. 1,199/year (~Rs. 100/month), saving Rs. 1,189 compared with paying Rs. 199/month for 12 months.',
  },
]

function formatNepalDate(iso: string | null | undefined) {
  if (!iso) return '—'
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'Asia/Kathmandu',
    }).format(new Date(iso))
  } catch {
    return iso
  }
}

export function BusinessPage({ user }: { user: DemoUser | null }) {
  const rootRef = useRef<HTMLDivElement>(null)
  const [plansData, setPlansData] = useState<BillingPlansResponse | null>(null)
  const [billing, setBilling] = useState<BillingStatus | null>(null)
  const [selectedProvider, setSelectedProvider] = useState<'esewa' | 'khalti'>('esewa')
  const [selectedPlan, setSelectedPlan] = useState<'premium_monthly' | 'premium_yearly'>('premium_yearly')
  const [checkoutBusy, setCheckoutBusy] = useState(false)
  const [message, setMessage] = useState<{ kind: 'info' | 'error' | 'success'; text: string } | null>(null)
  const [openFaq, setOpenFaq] = useState<number | null>(0)

  const params = new URLSearchParams(window.location.search)

  useEffect(() => {
    const controller = new AbortController()
    getBillingPlans(controller.signal)
      .then((res) => setPlansData(res))
      .catch(() => undefined)
    if (user) {
      getBillingStatus(controller.signal)
        .then((res) => setBilling(res))
        .catch(() => undefined)
    }
    return () => controller.abort()
  }, [user])

  // Handle return callback from payment provider strictly via backend verification
  useEffect(() => {
    const payState = params.get('payment')
    const provider = params.get('provider')
    const ref = params.get('ref')
    if (!user || payState !== 'verify' || (provider !== 'esewa' && provider !== 'khalti') || !ref) return
    const encodedData = params.get('data') || undefined
    const pidx = params.get('pidx') || undefined
    verifyBillingPayment({ provider, payment_reference: ref, encoded_data: encodedData, pidx })
      .then((res) => {
        setBilling(res.billing)
        setMessage(
          res.verified
            ? { kind: 'success', text: 'Payment verified server-side. Your Premium subscription is now active.' }
            : { kind: 'error', text: `Payment was not completed (status: ${res.subscription_status}). Your plan was not upgraded.` },
        )
      })
      .catch((err: unknown) => {
        setMessage({ kind: 'error', text: err instanceof Error ? err.message : 'Payment verification failed.' })
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user])

  useGSAP(() => {
    const media = gsap.matchMedia()
    media.add('(prefers-reduced-motion: no-preference)', () => {
      const tl = gsap.timeline({ defaults: { ease: 'power3.out' } })
      tl.from('.biz-eyebrow', { autoAlpha: 0, x: -12, duration: 0.35 })
        .from('.biz-title', { autoAlpha: 0, y: 22, duration: 0.62, ease: 'power4.out' }, '-=0.14')
        .from('.biz-lede, .biz-hero-actions', { autoAlpha: 0, y: 12, duration: 0.38, stagger: 0.08 }, '-=0.28')
        .from('.biz-status-strip', { clipPath: 'inset(0 0 100% 0)', autoAlpha: 0, duration: 0.48 }, '-=0.22')

      gsap.utils.toArray<HTMLElement>('.biz-reveal').forEach((el) => {
        gsap.from(el, {
          autoAlpha: 0,
          y: 20,
          duration: 0.56,
          ease: 'power2.out',
          scrollTrigger: { trigger: el, start: 'top 86%', toggleActions: 'play none none none' },
        })
      })
    })
    return () => media.revert()
  }, { scope: rootRef })

  async function handleCheckout(planType: 'premium_monthly' | 'premium_yearly') {
    setSelectedPlan(planType)
    setMessage(null)
    if (!user) {
      window.location.assign('/login?next=%2Fbusiness')
      return
    }
    setCheckoutBusy(true)
    try {
      const res = await startBillingCheckout(
        planType,
        selectedProvider,
        `${user.username}-${planType}-${selectedProvider}-${Date.now()}`,
      )
      if (res.method === 'POST_FORM' && res.checkout_url && res.form_fields) {
        const form = document.createElement('form')
        form.method = 'POST'
        form.action = res.checkout_url
        Object.entries(res.form_fields).forEach(([k, v]) => {
          const input = document.createElement('input')
          input.type = 'hidden'
          input.name = k
          input.value = v
          form.appendChild(input)
        })
        document.body.appendChild(form)
        form.submit()
        return
      }
      if (res.method === 'REDIRECT' && res.checkout_url) {
        window.location.assign(res.checkout_url)
        return
      }
      setMessage({ kind: 'info', text: `Checkout initiated (Ref: ${res.payment_reference}, status: ${res.status}). Complete payment verification to activate Premium.` })
    } catch (err) {
      setMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Payment gateway is currently unavailable. No charge was made.',
      })
    } finally {
      setCheckoutBusy(false)
    }
  }

  const esewaCfg = plansData?.providers.esewa.configured ?? false
  const khaltiCfg = plansData?.providers.khalti.configured ?? false
  const anyGatewayReady = esewaCfg || khaltiCfg

  return (
    <>
      <main className="page-main feature-page business-page" id="main-content" tabIndex={-1}>
        <div className="page-marker"><span>CN</span><span>MEMBERSHIP / PRICING</span><i /></div>

        <div className="biz-shell" ref={rootRef}>
          {/* A. Hero */}
          <header className="biz-hero">
            <div>
              <p className="biz-eyebrow"><i aria-hidden="true" /> CONTINUOUS PROTECTION / NEPAL</p>
              <h1 className="biz-title">
                Your digital safety shouldn&rsquo;t have a <em>scan limit.</em>
              </h1>
              <p className="biz-lede">
                Keep uninterrupted access to CYBERचिनो&rsquo;s URL, QR, and payment screenshot analyzers,
                backed by historical Scam DNA matching and your personal analysis history.
              </p>
              <div className="biz-hero-actions">
                <CyberButton className="action action--primary" href="#plans">
                  <span>View plans</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </CyberButton>
                <a className="biz-quiet-link" href="/resources">Back to Scam Analyzer</a>
              </div>
            </div>

            <aside className="biz-status-strip" aria-label="Current plan summary">
              <div className="biz-status-strip__top">
                <span>{user ? `${user.display_name.toUpperCase()} ACCOUNT` : 'PUBLIC ACCESS'}</span>
                <span className="biz-pill">{billing?.is_premium ? 'PREMIUM ACTIVE' : 'FREE PLAN'}</span>
              </div>
              {billing ? (
                <>
                  <div className="biz-status-metric">
                    <strong>Unlimited</strong>
                    <span>{billing.is_premium ? `Expires ${formatNepalDate(billing.expires_at)}` : 'Unlimited basic URL, QR & payment screenshot analyses'}</span>
                  </div>
                  <p className="biz-status-foot">
                    {billing.is_premium
                      ? `Plan: ${billing.plan_name}`
                      : 'Free plan active — upgrade anytime for full breakdowns & history.'}
                  </p>
                </>
              ) : (
                <>
                  <div className="biz-status-metric">
                    <strong>Unlimited</strong>
                    <span>Basic Scam Analyzer checks on the Free plan</span>
                  </div>
                  <p className="biz-status-foot">Sign in to save personal analysis history and manage plans.</p>
                </>
              )}
            </aside>
          </header>

          {/* B. Pricing Section */}
          <section className="biz-section biz-reveal" id="plans" aria-labelledby="pricing-heading">
            <div className="biz-section-head">
              <div>
                <p className="biz-kicker">01 / PLANS</p>
                <h2 id="pricing-heading">Simple, transparent NPR pricing.</h2>
              </div>
              <div className="biz-provider-toggle" role="group" aria-label="Select payment provider">
                <button
                  type="button"
                  className={selectedProvider === 'esewa' ? 'is-active' : ''}
                  onClick={() => setSelectedProvider('esewa')}
                >
                  eSewa {!esewaCfg && <small>(unconfigured)</small>}
                </button>
                <button
                  type="button"
                  className={selectedProvider === 'khalti' ? 'is-active' : ''}
                  onClick={() => setSelectedProvider('khalti')}
                >
                  Khalti {!khaltiCfg && <small>(unconfigured)</small>}
                </button>
              </div>
            </div>

            {!anyGatewayReady && (
              <div className="biz-gateway-notice" role="status">
                <LockKeyhole size={15} aria-hidden="true" />
                <span>
                  Payment gateways (eSewa / Khalti) are not configured with live credentials on this server yet.
                  Checkout will not simulate or fabricate payments.
                </span>
              </div>
            )}

            {message && (
              <div className={`biz-feedback biz-feedback--${message.kind}`} role="status">
                {message.text}
              </div>
            )}

            <div className="biz-plans-grid">
              {/* FREE */}
              <article className="biz-plan">
                <div className="biz-plan__head">
                  <span className="biz-plan__tag">FREE</span>
                  <h3>Free</h3>
                  <div className="biz-plan__price">
                    <strong>Rs. 0</strong>
                    <span>/ month</span>
                  </div>
                  <p>Essential checks for occasional suspicious links and receipts.</p>
                </div>
                <ul className="biz-plan__list">
                  <li><Check size={14} aria-hidden="true" /> Unlimited basic URL, QR &amp; payment screenshot analyses</li>
                  <li><Check size={14} aria-hidden="true" /> Existing URL, QR &amp; payment screenshot analysis results</li>
                  <li><Check size={14} aria-hidden="true" /> Public Community Reports feed</li>
                  <li><Check size={14} aria-hidden="true" /> Public Scam DNA intelligence</li>
                </ul>
                <CyberButton className="action action--quiet biz-plan__cta" href={user ? '/resources' : '/login?next=%2Fresources'}>
                  {billing?.is_premium ? 'Included' : 'Use Free plan'}
                </CyberButton>
              </article>

              {/* YEARLY (Recommended) */}
              <article className={`biz-plan biz-plan--featured${selectedPlan === 'premium_yearly' ? ' is-selected' : ''}`}>
                <div className="biz-plan__head">
                  <span className="biz-plan__tag biz-plan__tag--accent">BEST VALUE · SAVE RS. 1,189</span>
                  <h3>Premium Yearly</h3>
                  <div className="biz-plan__price">
                    <strong>Rs. 1,199</strong>
                    <span>/ year</span>
                  </div>
                  <p>Approx. Rs. 100/month — saves Rs. 1,189 vs. 12 monthly payments.</p>
                </div>
                <ul className="biz-plan__list">
                  <li><Check size={14} aria-hidden="true" /> Everything included in Premium Monthly</li>
                  <li><Check size={14} aria-hidden="true" /> Unlimited Scam Analyzer scans</li>
                  <li><Check size={14} aria-hidden="true" /> Full available technical &amp; evidence breakdown</li>
                  <li><Check size={14} aria-hidden="true" /> Detailed Scam DNA matching &amp; relationship graph</li>
                  <li><Check size={14} aria-hidden="true" /> Complete personal analysis history</li>
                </ul>
                <CyberButton
                  className="action action--primary biz-plan__cta"
                  type="button"
                  disabled={checkoutBusy}
                  onClick={() => void handleCheckout('premium_yearly')}
                >
                  <span>{checkoutBusy && selectedPlan === 'premium_yearly' ? 'Checking gateway…' : 'Upgrade Yearly — Rs. 1,199'}</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </CyberButton>
                <small className="biz-plan__note">Activates only after verified {selectedProvider === 'esewa' ? 'eSewa' : 'Khalti'} payment.</small>
              </article>

              {/* MONTHLY */}
              <article className={`biz-plan${selectedPlan === 'premium_monthly' ? ' is-selected' : ''}`}>
                <div className="biz-plan__head">
                  <span className="biz-plan__tag">FLEXIBLE</span>
                  <h3>Premium Monthly</h3>
                  <div className="biz-plan__price">
                    <strong>Rs. 199</strong>
                    <span>/ month</span>
                  </div>
                  <p>Full unlimited access billed 30 days at a time.</p>
                </div>
                <ul className="biz-plan__list">
                  <li><Check size={14} aria-hidden="true" /> Unlimited Scam Analyzer scans</li>
                  <li><Check size={14} aria-hidden="true" /> Full available technical &amp; evidence breakdown</li>
                  <li><Check size={14} aria-hidden="true" /> Detailed Scam DNA matching information</li>
                  <li><Check size={14} aria-hidden="true" /> Complete personal analysis history</li>
                </ul>
                <CyberButton
                  className="action action--quiet biz-plan__cta"
                  type="button"
                  disabled={checkoutBusy}
                  onClick={() => void handleCheckout('premium_monthly')}
                >
                  <span>{checkoutBusy && selectedPlan === 'premium_monthly' ? 'Checking gateway…' : 'Upgrade Monthly — Rs. 199'}</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </CyberButton>
                <small className="biz-plan__note">Activates only after verified {selectedProvider === 'esewa' ? 'eSewa' : 'Khalti'} payment.</small>
              </article>
            </div>
          </section>

          {/* C. Why Premium */}
          <section className="biz-section biz-reveal" aria-labelledby="why-heading">
            <div className="biz-why-grid">
              <div>
                <p className="biz-kicker">02 / WHY PREMIUM</p>
                <h2 id="why-heading">Deeper intelligence when you need more than basic checks.</h2>
                <p className="biz-lede">
                  Every feature listed below is powered by our real backend inspection, OCR, and Scam DNA pipelines —
                  no fabricated scores or placeholder checks.
                </p>
              </div>
              <div className="biz-why-list">
                <div>
                  <strong>01 · Unlimited scam analysis</strong>
                  <p>Check suspicious URLs, decoded QR codes, and payment screenshots with full available technical and evidence breakdowns.</p>
                </div>
                <div>
                  <strong>02 · Deeper Scam DNA intelligence</strong>
                  <p>Compare extracted domains, phones, payment IDs, and tactics against historical community and personal records.</p>
                </div>
                <div>
                  <strong>03 · Full personal history</strong>
                  <p>Keep every completed URL, QR, and receipt analysis organized inside your private dashboard.</p>
                </div>
                <div>
                  <strong>04 · Honest evidence-based verdicts</strong>
                  <p>See RDAP domain age, TLS issuer, redirect hops, and explicit unavailable-check labels instead of misleading “safe” badges.</p>
                </div>
              </div>
            </div>
          </section>

          {/* D. FAQ */}
          <section className="biz-section biz-reveal" aria-labelledby="faq-heading">
            <p className="biz-kicker">03 / FAQ</p>
            <h2 id="faq-heading">Common questions.</h2>
            <div className="biz-faq">
              {FAQ_ITEMS.map((item, idx) => {
                const open = openFaq === idx
                return (
                  <div className={`biz-faq-item${open ? ' is-open' : ''}`} key={item.q}>
                    <button
                      type="button"
                      className="biz-faq-q"
                      aria-expanded={open}
                      onClick={() => setOpenFaq(open ? null : idx)}
                    >
                      <span>{item.q}</span>
                      <ChevronDown size={16} aria-hidden="true" />
                    </button>
                    {open && <p className="biz-faq-a">{item.a}</p>}
                  </div>
                )
              })}
            </div>
          </section>

          {/* E. Final CTA */}
          <section className="biz-final biz-reveal">
            <div>
              <span className="biz-kicker"><ShieldCheck size={14} aria-hidden="true" /> VERIFIED BILLING ONLY</span>
              <h2>Stay ready before the next suspicious link arrives.</h2>
            </div>
            <div className="biz-hero-actions">
              <CyberButton className="action action--primary" type="button" onClick={() => void handleCheckout('premium_yearly')} disabled={checkoutBusy}>
                <span>Get Yearly — Rs. 1,199</span>
                <ArrowRight size={15} aria-hidden="true" />
              </CyberButton>
            </div>
          </section>
        </div>
      </main>
      <footer className="site-footer">
        <a className="footer-brand" href="/">CYBERचिनो</a>
        <span>CYBERSECURITY / DIGITAL SAFETY</span>
        <a className="footer-top" href="/#top">BACK TO TOP ↑</a>
      </footer>
    </>
  )
}
