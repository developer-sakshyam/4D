import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  Bookmark,
  Check,
  FileSearch,
  LockKeyhole,
  RefreshCw,
  ShieldAlert,
  UserRound,
} from 'lucide-react'
import { CyberButton } from '../components/CyberButton'
import { getBillingStatus, getDemoDashboard, type BillingStatus, type DemoUser } from '../lib/demoApi'
import './UserDashboardPage.css'

type DashboardData = Awaited<ReturnType<typeof getDemoDashboard>>
type ReportStatusFilter = 'all' | 'pending' | 'reviewed' | 'rejected'

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function UserDashboardPage({ user }: { user: DemoUser }) {
  const rootRef = useRef<HTMLDivElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  const [data, setData] = useState<DashboardData | null>(null)
  const [billing, setBilling] = useState<BillingStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [statusFilter, setStatusFilter] = useState<ReportStatusFilter>('all')

  const loadDashboard = useCallback(async () => {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setLoading(true)
    setError('')
    try {
      const [result, billingRes] = await Promise.all([
        getDemoDashboard(controller.signal),
        getBillingStatus(controller.signal).catch(() => null),
      ])
      if (!controller.signal.aborted) {
        setData(result)
        setBilling(billingRes)
      }
    } catch (failure) {
      if (!controller.signal.aborted) {
        setError(failure instanceof Error ? failure.message : 'Dashboard could not be loaded.')
      }
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadDashboard()
    return () => abortRef.current?.abort()
  }, [loadDashboard])

  const pendingReportCount = useMemo(
    () => (data ? data.reports.filter((report) => report.status === 'pending').length : 0),
    [data],
  )

  const filteredReports = useMemo(() => {
    if (!data) return []
    return statusFilter === 'all' ? data.reports : data.reports.filter((r) => r.status === statusFilter)
  }, [data, statusFilter])

  // Header entrance animation (runs once on mount)
  useGSAP(() => {
    const media = gsap.matchMedia()
    media.add('(prefers-reduced-motion: no-preference)', () => {
      const tl = gsap.timeline({ defaults: { ease: 'power3.out' } })
      tl.from('.dash-eyebrow', { autoAlpha: 0, x: -12, duration: 0.34 })
        .from('.dash-line', { yPercent: 108, duration: 0.66, stagger: 0.09, ease: 'power4.out' }, '-=0.12')
        .from('.dash-hero__lede, .dash-quick-actions', { autoAlpha: 0, y: 12, duration: 0.4, stagger: 0.07 }, '-=0.32')
        .from('.dash-session-card', { clipPath: 'inset(0 0 100% 0)', autoAlpha: 0, duration: 0.52, ease: 'power3.inOut' }, '-=0.42')
    })
    return () => media.revert()
  }, { scope: rootRef })

  // Smooth data entrance whenever loading finishes
  useGSAP(() => {
    if (loading || prefersReducedMotion()) return
    const target = rootRef.current?.querySelectorAll('.dash-notice, .dash-stat, .dash-panel, .dash-error')
    if (!target?.length) return
    gsap.fromTo(
      target,
      { autoAlpha: 0, y: 12 },
      { autoAlpha: 1, y: 0, duration: 0.36, stagger: 0.045, ease: 'power2.out', clearProps: 'transform', overwrite: true },
    )
  }, { scope: rootRef, dependencies: [loading, error, Boolean(data)] })

  // Smooth list row update when filtering reports
  useGSAP(() => {
    if (!data || loading || prefersReducedMotion()) return
    const rows = rootRef.current?.querySelectorAll('.dash-report-row')
    if (!rows?.length) return
    gsap.fromTo(
      rows,
      { autoAlpha: 0, y: 7 },
      { autoAlpha: 1, y: 0, duration: 0.24, stagger: 0.03, ease: 'power2.out', clearProps: 'transform', overwrite: true },
    )
  }, { scope: rootRef, dependencies: [statusFilter] })

  return (
    <>
      <main className="page-main feature-page dashboard-product-page" id="main-content" tabIndex={-1}>
        <div className="page-marker"><span>CN</span><span>PERSONAL WORKSPACE / PRIVATE</span><i /></div>

        <div className="dash-v2" ref={rootRef}>
          {/* 1. Welcome Header */}
          <header className="dash-hero">
            <div>
              <p className="dash-eyebrow"><i aria-hidden="true" /> PRIVATE INTELLIGENCE WORKSPACE</p>
              <h1 className="dash-hero__title">
                <span className="dash-line-mask"><span className="dash-line">Welcome back,</span></span>
                <span className="dash-line-mask"><span className="dash-line"><em>{user.display_name}.</em></span></span>
              </h1>
              <p className="dash-hero__lede">
                Review your submitted reports, moderation statuses, and available account activity.
                Only data linked to your authenticated session is ever loaded here.
              </p>
              <div className="dash-quick-actions">
                <CyberButton className="action dash-cta-primary" href="/community-reports#submit-report">
                  <span>Report a scam</span>
                  <ArrowDownRight size={15} aria-hidden="true" />
                </CyberButton>
                <a className="dash-quiet-link" href="/resources">
                  Open analyzer tools <ArrowRight size={14} aria-hidden="true" />
                </a>
                <a className="dash-quiet-link" href="/scam-dna">
                  Explore Scam DNA <ArrowRight size={14} aria-hidden="true" />
                </a>
              </div>
            </div>

            <aside className="dash-session-card" aria-label="Active account session">
              <div className="dash-session-card__head">
                <span>Session status</span>
                <span className="dash-session-card__badge"><i aria-hidden="true" /> Active</span>
              </div>
              <div className="dash-session-card__row">
                <span>Display name</span>
                <strong>{user.display_name}</strong>
              </div>
              <div className="dash-session-card__row">
                <span>Username</span>
                <strong>{user.username}</strong>
              </div>
              <div className="dash-session-card__row">
                <span>Access scope</span>
                <strong>OWN DATA ONLY</strong>
              </div>
              <div className="dash-session-card__row">
                <span>Report storage</span>
                <strong>POSTGRESQL</strong>
              </div>
              {billing && (
                <div className="dash-session-card__row">
                  <span>Plan</span>
                  <strong>
                    {billing.is_premium
                      ? `${billing.plan_name.toUpperCase()} · UNLIMITED`
                      : 'FREE · UNLIMITED BASIC'}
                  </strong>
                </div>
              )}
              {billing && billing.is_premium && billing.expires_at && (
                <div className="dash-session-card__row">
                  <span>Expires</span>
                  <strong>
                    {new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Kathmandu' }).format(new Date(billing.expires_at))}
                  </strong>
                </div>
              )}
              <div className="dash-session-card__row">
                <span>Subscription</span>
                <a className="dash-quiet-link" href="/business">
                  {billing?.is_premium ? 'Manage plan' : 'Upgrade to Premium'} <ArrowRight size={12} aria-hidden="true" />
                </a>
              </div>
            </aside>
          </header>

          {loading ? (
            <div className="dash-skeleton-grid" role="status" aria-label="Loading your private workspace">
              <div className="dash-skeleton-stats">
                <div className="dash-skeleton-block" />
                <div className="dash-skeleton-block" />
                <div className="dash-skeleton-block" />
                <div className="dash-skeleton-block" />
              </div>
              <div className="dash-skeleton-block dash-skeleton-block--tall" />
            </div>
          ) : error ? (
            <section className="dash-error" role="alert">
              <ShieldAlert size={24} strokeWidth={1.6} aria-hidden="true" />
              <h2>Dashboard could not load</h2>
              <p>{error} Your session may have expired, or the backend API may be unavailable.</p>
              <div className="dash-error__actions">
                <button type="button" className="dash-refresh-btn" onClick={() => void loadDashboard()}>
                  <RefreshCw size={13} aria-hidden="true" /> Try again
                </button>
                <a className="dash-quiet-link" href="/login?next=%2Fuser-dashboard">
                  Sign in again <ArrowRight size={14} aria-hidden="true" />
                </a>
              </div>
            </section>
          ) : data && (
            <>
              {/* Honest backend notice */}
              <div className="dash-notice" role="note">
                <div className="dash-notice__copy">
                  <LockKeyhole size={16} aria-hidden="true" />
                  <p>
                    <strong>Private workspace:</strong> {data.data_notice}{' '}
                    Reports shown here are currently stored in backend process memory and reset if the API restarts.
                  </p>
                </div>
                <button type="button" className="dash-refresh-btn" onClick={() => void loadDashboard()} disabled={loading}>
                  <RefreshCw size={13} aria-hidden="true" />
                  Refresh
                </button>
              </div>

              {/* 2. Overview Statistics (real values only) */}
              <section className="dash-stats" aria-label="Personal activity overview">
                <article className="dash-stat">
                  <span className="dash-stat__label">Total Submitted Reports</span>
                  <strong className="dash-stat__value dash-stat__value--accent">{data.overview.submitted_report_count}</strong>
                  <span className="dash-stat__detail">Submitted under {data.profile.username} in this server session</span>
                </article>
                <article className="dash-stat">
                  <span className="dash-stat__label">Pending Reports</span>
                  <strong className="dash-stat__value dash-stat__value--pending">{pendingReportCount}</strong>
                  <span className="dash-stat__detail">Private until reviewed through moderation</span>
                </article>
                <article className="dash-stat">
                  <span className="dash-stat__label">Completed Analyses</span>
                  <strong className="dash-stat__value">{data.overview.analysis_count}</strong>
                  <span className="dash-stat__detail">Analysis persistence is not connected on the backend yet</span>
                </article>
                <article className="dash-stat">
                  <span className="dash-stat__label">Saved Intelligence</span>
                  <strong className="dash-stat__value">{data.overview.saved_count}</strong>
                  <span className="dash-stat__detail">Bookmarking API is not implemented yet</span>
                </article>
              </section>

              {/* 3–7. Main Asymmetric Workspace */}
              <div className="dash-grid">
                <div className="dash-col">
                  {/* My Community Reports */}
                  <section className="dash-panel" aria-labelledby="dash-reports-heading">
                    <header className="dash-panel__head">
                      <span className="dash-panel__title" id="dash-reports-heading">
                        <ShieldAlert size={15} aria-hidden="true" /> My Community Reports
                      </span>
                      <a className="dash-panel__link" href="/community-reports">
                        Manage &amp; submit <ArrowRight size={13} aria-hidden="true" />
                      </a>
                    </header>
                    <div className="dash-panel__body">
                      {data.reports.length > 0 ? (
                        <>
                          <div className="dash-status-filters" role="group" aria-label="Filter my reports by status">
                            {(['all', 'pending', 'reviewed', 'rejected'] as const).map((status) => (
                              <button
                                key={status}
                                type="button"
                                className={`dash-chip${statusFilter === status ? ' is-active' : ''}`}
                                onClick={() => setStatusFilter(status)}
                              >
                                {status}
                              </button>
                            ))}
                          </div>

                          {filteredReports.length > 0 ? (
                            <div className="dash-list" role="list">
                              {filteredReports.map((report) => (
                                <article className="dash-row dash-report-row" key={report.id} role="listitem">
                                  <span className={`dash-row__bar dash-row__bar--${report.status}`} aria-hidden="true" />
                                  <div className="dash-row__body">
                                    <strong>{report.title}</strong>
                                    <small>{report.id} · {report.created_at}</small>
                                  </div>
                                  <span className={`dash-status dash-status--${report.status}`}>{report.status}</span>
                                </article>
                              ))}
                            </div>
                          ) : (
                            <div className="dash-empty">
                              <span className="dash-empty__state">FILTER RESULT / 0 MATCHES</span>
                              <h3>No {statusFilter} reports</h3>
                              <p>None of your submitted reports currently have the &ldquo;{statusFilter}&rdquo; status.</p>
                              <button type="button" className="dash-chip" onClick={() => setStatusFilter('all')}>
                                Show all reports
                              </button>
                            </div>
                          )}
                        </>
                      ) : (
                        <div className="dash-empty">
                          <span className="dash-empty__state">EMPTY STATE / 0 REPORTS</span>
                          <ShieldAlert size={20} strokeWidth={1.6} aria-hidden="true" />
                          <h3>No submitted reports yet</h3>
                          <p>
                            When you submit an incident on Community Reports, it will appear here with its live moderation status (pending, reviewed, or rejected).
                          </p>
                          <a className="dash-quiet-link" href="/community-reports#submit-report">
                            Submit a report <ArrowRight size={14} aria-hidden="true" />
                          </a>
                        </div>
                      )}
                    </div>
                  </section>

                  {/* Recent Scam Analysis History */}
                  <section className="dash-panel" aria-labelledby="dash-analyses-heading">
                    <header className="dash-panel__head">
                      <span className="dash-panel__title" id="dash-analyses-heading">
                        <FileSearch size={15} aria-hidden="true" /> Recent Analysis History
                      </span>
                      <span className="dash-panel__tag">Storage unavailable</span>
                    </header>
                    <div className="dash-panel__body">
                      {data.analyses.length > 0 ? (
                        <div className="dash-list">
                          {data.analyses.map((item) => (
                            <article className="dash-row" key={item.id}>
                              <span className="dash-row__bar" aria-hidden="true" />
                              <div className="dash-row__body">
                                <strong>{item.label}</strong>
                                <small>{item.type.toUpperCase()} · {item.created_at}</small>
                              </div>
                              <span className="dash-status">{item.status}</span>
                            </article>
                          ))}
                        </div>
                      ) : (
                        <div className="dash-empty">
                          <span className="dash-empty__state dash-empty__state--unavailable">BACKEND UNAVAILABLE</span>
                          <FileSearch size={20} strokeWidth={1.6} aria-hidden="true" />
                          <h3>Analysis history is not persisted yet</h3>
                          <p>
                            The URL and QR analyzers currently run locally in your browser without saving records to the backend database.
                            Your account has no stored analysis history yet.
                          </p>
                          <a className="dash-quiet-link" href="/resources">
                            Run a local URL or QR check <ArrowRight size={14} aria-hidden="true" />
                          </a>
                        </div>
                      )}
                    </div>
                  </section>
                </div>

                <div className="dash-col">
                  {/* Saved Scam Intelligence */}
                  <section className="dash-panel" aria-labelledby="dash-saved-heading">
                    <header className="dash-panel__head">
                      <span className="dash-panel__title" id="dash-saved-heading">
                        <Bookmark size={15} aria-hidden="true" /> Saved Intelligence
                      </span>
                      <span className="dash-panel__tag">Not implemented</span>
                    </header>
                    <div className="dash-panel__body">
                      {data.saved.length > 0 ? (
                        <div>
                          {data.saved.map((id) => (
                            <a className="dash-saved-link" href={`/scam-dna#${encodeURIComponent(id)}`} key={id}>
                              <span>{id}</span>
                              <ArrowRight size={14} aria-hidden="true" />
                            </a>
                          ))}
                        </div>
                      ) : (
                        <div className="dash-empty">
                          <span className="dash-empty__state dash-empty__state--unavailable">BACKEND UNAVAILABLE</span>
                          <Bookmark size={20} strokeWidth={1.6} aria-hidden="true" />
                          <h3>No saved Scam DNA records</h3>
                          <p>
                            Bookmarking reviewed Scam DNA incidents is not wired to the database yet, so no items are saved to this profile.
                          </p>
                          <a className="dash-quiet-link" href="/scam-dna">
                            Browse Scam DNA <ArrowRight size={14} aria-hidden="true" />
                          </a>
                        </div>
                      )}
                    </div>
                  </section>

                  {/* Recent Activity */}
                  <section className="dash-panel" aria-labelledby="dash-activity-heading">
                    <header className="dash-panel__head">
                      <span className="dash-panel__title" id="dash-activity-heading">
                        <Activity size={15} aria-hidden="true" /> Recent Activity
                      </span>
                    </header>
                    <div className="dash-panel__body">
                      {data.activity.length > 0 ? (
                        <div>
                          {data.activity.map((entry) => (
                            <p className="dash-activity-item" key={entry}>
                              <Check size={15} aria-hidden="true" />
                              <span>{entry}</span>
                            </p>
                          ))}
                        </div>
                      ) : (
                        <div className="dash-empty">
                          <span className="dash-empty__state">EMPTY STATE</span>
                          <p>No activity events are recorded by the backend for this session yet.</p>
                        </div>
                      )}
                    </div>
                  </section>

                  {/* Profile Information */}
                  <section className="dash-panel" aria-labelledby="dash-profile-heading">
                    <header className="dash-panel__head">
                      <span className="dash-panel__title" id="dash-profile-heading">
                        <UserRound size={15} aria-hidden="true" /> Account Profile
                      </span>
                      <span className="dash-panel__tag">Read only</span>
                    </header>
                    <div className="dash-panel__body">
                      <dl className="dash-profile-list">
                        <div>
                          <dt>Name</dt>
                          <dd>{user.display_name}</dd>
                        </div>
                        <div>
                          <dt>Username</dt>
                          <dd>{data.profile.username}</dd>
                        </div>
                        <div>
                          <dt>Account type</dt>
                          <dd>Standard user</dd>
                        </div>
                        <div>
                          <dt>Data isolation</dt>
                          <dd>Enforced by session</dd>
                        </div>
                      </dl>
                      <p className="dash-profile-note">
                        Use the <strong>Logout</strong> button in the navigation bar to end your session cleanly.
                      </p>
                    </div>
                  </section>
                </div>
              </div>
            </>
          )}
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
