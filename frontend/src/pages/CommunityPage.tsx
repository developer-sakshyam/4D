import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Flag,
  ImagePlus,
  LockKeyhole,
  MessageSquare,
  MoreHorizontal,
  Search,
  Share2,
  ShieldAlert,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react'
import { CyberButton } from '../components/CyberButton'
import { apiBaseUrl } from '../lib/api'
import {
  addReportComment,
  deleteCommunityReport,
  deleteReportComment,
  flagCommunityReport,
  getCommunityStats,
  getMyCommunityReports,
  getPublicReviewedReports,
  getReportComments,
  submitCommunityReportWithEvidence,
  toggleHelpfulReaction,
  type CommunityCommentItem,
  type CommunityReport,
  type CommunityStats,
} from '../lib/demoApi'
import './CommunityPage.css'

const SCAM_CATEGORIES = ['Phishing', 'Impersonation', 'Advance fee', 'Marketplace', 'Other'] as const
const PLATFORMS = ['SMS', 'WhatsApp', 'Facebook', 'Instagram', 'Phone call', 'Website', 'Other'] as const

function timeAgoLabel(iso: string) {
  if (!iso) return 'Just now'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  const diffMin = Math.max(0, Math.floor((Date.now() - date.getTime()) / 60000))
  if (diffMin < 1) return 'Just now'
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  const diffDay = Math.floor(diffHr / 24)
  if (diffDay < 7) return `${diffDay}d ago`
  return date.toLocaleDateString()
}

export function CommunityPage({ isAuthenticated }: { isAuthenticated: boolean }) {
  const rootRef = useRef<HTMLDivElement>(null)
  const [viewMode, setViewMode] = useState<'feed' | 'mine'>('feed')
  const [categoryFilter, setCategoryFilter] = useState<string>('all')
  const [query, setQuery] = useState('')

  const [posts, setPosts] = useState<CommunityReport[]>([])
  const [stats, setStats] = useState<CommunityStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // Composer state
  const [composerOpen, setComposerOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [scamType, setScamType] = useState('')
  const [platform, setPlatform] = useState('')
  const [district, setDistrict] = useState('')
  const [description, setDescription] = useState('')
  const [suspiciousMessage, setSuspiciousMessage] = useState('')
  const [additionalContext, setAdditionalContext] = useState('')
  const [suspiciousPhone, setSuspiciousPhone] = useState('')
  const [suspiciousUrl, setSuspiciousUrl] = useState('')
  const [suspiciousPaymentId, setSuspiciousPaymentId] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [submitNotice, setSubmitNotice] = useState('')
  const [submitError, setSubmitError] = useState('')

  // Post UI states
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({})
  const [openComments, setOpenComments] = useState<Record<string, CommunityCommentItem[]>>({})
  const [commentInputs, setCommentInputs] = useState<Record<string, string>>({})
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [flaggingId, setFlaggingId] = useState<string | null>(null)
  const [flagReason, setFlagReason] = useState('')
  const [flagStatus, setFlagStatus] = useState<Record<string, string>>({})
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null)
  const [openMenuId, setOpenMenuId] = useState<string | null>(null)
  const [openCommentMenuId, setOpenCommentMenuId] = useState<string | null>(null)
  const [postErrors, setPostErrors] = useState<Record<string, string>>({})
  const [confirmDelete, setConfirmDelete] = useState<
    | { kind: 'post'; postId: string; title: string }
    | { kind: 'comment'; postId: string; commentId: string }
    | null
  >(null)
  const [deleting, setDeleting] = useState(false)
  const reactingIdsRef = useRef<Set<string>>(new Set())

  const loadFeed = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [feedRes, statsRes] = await Promise.all([
        viewMode === 'mine' && isAuthenticated
          ? getMyCommunityReports(50, 0)
          : getPublicReviewedReports(30, 0, undefined, categoryFilter, query.trim()),
        getCommunityStats().catch(() => null),
      ])
      setPosts(feedRes.reports)
      if (statsRes) setStats(statsRes)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Community feed could not load.')
    } finally {
      setLoading(false)
    }
  }, [viewMode, isAuthenticated, categoryFilter, query])

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadFeed() }, query ? 240 : 0)
    return () => window.clearTimeout(timer)
  }, [loadFeed, query])

  useEffect(() => {
    if (window.location.hash === '#submit-report' && isAuthenticated) {
      setComposerOpen(true)
    }
  }, [isAuthenticated])

  useGSAP(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    gsap.from('.feed-top, .composer-card, .feed-side-card', {
      autoAlpha: 0,
      y: 12,
      duration: 0.4,
      stagger: 0.05,
      ease: 'power2.out',
    })
  }, { scope: rootRef })

  const visiblePosts = useMemo(() => {
    if (viewMode === 'feed') return posts
    const q = query.trim().toLowerCase()
    return posts.filter((p) => {
      const matchesCat = categoryFilter === 'all' || p.scam_type === categoryFilter
      const matchesQ = !q || `${p.title} ${p.description} ${p.district} ${p.platform}`.toLowerCase().includes(q)
      return matchesCat && matchesQ
    })
  }, [posts, viewMode, categoryFilter, query])

  async function handlePublish(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (submitting) return
    setSubmitError('')
    setSubmitNotice('')
    if (title.trim().length < 5) { setSubmitError('Enter a short title (at least 5 characters).'); return }
    if (!scamType || !platform || district.trim().length < 2) { setSubmitError('Select category, platform, and district.'); return }
    if (description.trim().length < 20) { setSubmitError('Describe what happened in at least 20 characters.'); return }

    setSubmitting(true)
    try {
      const fd = new FormData()
      fd.append('title', title.trim())
      fd.append('scam_type', scamType)
      fd.append('platform', platform)
      fd.append('district', district.trim())
      fd.append('description', description.trim())
      fd.append('suspicious_message', suspiciousMessage.trim())
      fd.append('additional_context', additionalContext.trim())
      fd.append('suspicious_phone', suspiciousPhone.trim())
      fd.append('suspicious_url', suspiciousUrl.trim())
      fd.append('suspicious_payment_id', suspiciousPaymentId.trim())
      files.forEach((f) => fd.append('files', f))

      const res = await submitCommunityReportWithEvidence(fd)
      setSubmitNotice(res.message)
      setTitle(''); setScamType(''); setPlatform(''); setDistrict('')
      setDescription(''); setSuspiciousMessage(''); setAdditionalContext('')
      setSuspiciousPhone(''); setSuspiciousUrl(''); setSuspiciousPaymentId(''); setFiles([])
      setComposerOpen(false)
      setViewMode('feed')
      await loadFeed()
    } catch (failure) {
      setSubmitError(failure instanceof Error ? failure.message : 'Report could not be published.')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleHelpful(postId: string) {
    if (!isAuthenticated) {
      window.location.assign('/login?next=%2Fcommunity-reports')
      return
    }
    if (reactingIdsRef.current.has(postId)) return
    reactingIdsRef.current.add(postId)

    let previousReacted = false
    let previousCount = 0
    let found = false

    // Optimistic update using functional state updater (no stale closure)
    setPosts((prev) =>
      prev.map((p) => {
        if (p.id !== postId) return p
        found = true
        previousReacted = Boolean(p.user_reacted)
        previousCount = p.helpful_count ?? 0
        const nextReacted = !previousReacted
        const nextCount = Math.max(0, previousCount + (nextReacted ? 1 : -1))
        return { ...p, user_reacted: nextReacted, helpful_count: nextCount }
      }),
    )
    if (!found) {
      reactingIdsRef.current.delete(postId)
      return
    }

    const delta = previousReacted ? -1 : 1
    setStats((prev) => (prev ? { ...prev, total_helpful: Math.max(0, prev.total_helpful + delta) } : prev))
    setPostErrors((prev) => {
      if (!prev[postId]) return prev
      const copy = { ...prev }
      delete copy[postId]
      return copy
    })

    try {
      const res = await toggleHelpfulReaction(postId)
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId ? { ...p, helpful_count: res.helpful_count, user_reacted: res.user_reacted } : p,
        ),
      )
    } catch (failure) {
      // Revert optimistic update on backend failure
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId ? { ...p, helpful_count: previousCount, user_reacted: previousReacted } : p,
        ),
      )
      setStats((prev) => (prev ? { ...prev, total_helpful: Math.max(0, prev.total_helpful - delta) } : prev))
      setPostErrors((prev) => ({
        ...prev,
        [postId]: failure instanceof Error ? failure.message : 'Could not update like. Please try again.',
      }))
    } finally {
      reactingIdsRef.current.delete(postId)
    }
  }

  async function executeConfirmedDelete() {
    if (!confirmDelete || deleting) return
    setDeleting(true)
    const target = confirmDelete
    try {
      if (target.kind === 'post') {
        await deleteCommunityReport(target.postId)
        setPosts((prev) => prev.filter((p) => p.id !== target.postId))
        setStats((prev) => (prev ? { ...prev, total_reports: Math.max(0, prev.total_reports - 1) } : prev))
      } else {
        const res = await deleteReportComment(target.postId, target.commentId)
        setOpenComments((prev) => ({
          ...prev,
          [target.postId]: (prev[target.postId] ?? []).filter((c) => c.id !== target.commentId),
        }))
        setPosts((prev) =>
          prev.map((p) => (p.id === target.postId ? { ...p, comment_count: res.comment_count } : p)),
        )
        setStats((prev) => (prev ? { ...prev, total_comments: Math.max(0, prev.total_comments - 1) } : prev))
      }
      setConfirmDelete(null)
    } catch (failure) {
      setPostErrors((prev) => ({
        ...prev,
        [target.postId]: failure instanceof Error ? failure.message : 'Delete failed.',
      }))
      setConfirmDelete(null)
    } finally {
      setDeleting(false)
    }
  }

  async function toggleComments(postId: string) {
    if (openComments[postId]) {
      setOpenComments((prev) => {
        const next = { ...prev }
        delete next[postId]
        return next
      })
      return
    }
    try {
      const res = await getReportComments(postId)
      setOpenComments((prev) => ({ ...prev, [postId]: res.comments }))
    } catch {
      setOpenComments((prev) => ({ ...prev, [postId]: [] }))
    }
  }

  async function submitComment(e: FormEvent, postId: string) {
    e.preventDefault()
    if (!isAuthenticated) {
      window.location.assign('/login?next=%2Fcommunity-reports')
      return
    }
    const text = (commentInputs[postId] ?? '').trim()
    if (text.length < 2) return
    try {
      const res = await addReportComment(postId, text)
      setOpenComments((prev) => ({ ...prev, [postId]: [...(prev[postId] ?? []), res.comment] }))
      setCommentInputs((prev) => ({ ...prev, [postId]: '' }))
      setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, comment_count: res.comment_count } : p)))
    } catch { /* Ignore */ }
  }

  async function handleShare(postId: string) {
    const shareUrl = `${window.location.origin}/community-reports#${postId}`
    try {
      await navigator.clipboard.writeText(shareUrl)
      setCopiedId(postId)
      window.setTimeout(() => setCopiedId((cur) => (cur === postId ? null : cur)), 2000)
    } catch { /* Clipboard unavailable */ }
  }

  async function handleFlagSubmit(e: FormEvent, postId: string) {
    e.preventDefault()
    if (!isAuthenticated) {
      window.location.assign('/login?next=%2Fcommunity-reports')
      return
    }
    if (flagReason.trim().length < 4) return
    try {
      const res = await flagCommunityReport(postId, flagReason.trim())
      setFlagStatus((prev) => ({ ...prev, [postId]: res.message }))
      setFlaggingId(null)
      setFlagReason('')
    } catch { /* Ignore */ }
  }

  return (
    <>
      <main className="page-main feature-page community-product-page" id="main-content" tabIndex={-1}>
        <div className="feed-shell" ref={rootRef}>
          {/* Top Compact Header */}
          <header className="feed-top">
            <div>
              <p className="feed-top__eyebrow"><i aria-hidden="true" /> COMMUNITY SCAM FEED / NEPAL</p>
              <h1>Community <em>Reports.</em></h1>
            </div>

            <label className="feed-top__search">
              <Search size={16} aria-hidden="true" />
              <span className="sr-only">Search community posts</span>
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search incidents, districts, or platforms…"
              />
            </label>
          </header>

          {/* 3-Column Social Feed Layout */}
          <div className="feed-layout">
            {/* Left Sidebar: Navigation & Categories */}
            <aside className="feed-sidebar" aria-label="Feed navigation and categories">
              <div className="feed-side-card">
                <h2 className="feed-side-card__title">Community Views</h2>
                <div className="feed-nav-list">
                  <button
                    type="button"
                    className={`feed-nav-btn${viewMode === 'feed' ? ' is-active' : ''}`}
                    onClick={() => setViewMode('feed')}
                  >
                    <span>Public Feed</span>
                    <span>{stats?.total_reports ?? posts.length}</span>
                  </button>
                  {isAuthenticated ? (
                    <button
                      type="button"
                      className={`feed-nav-btn${viewMode === 'mine' ? ' is-active' : ''}`}
                      onClick={() => setViewMode('mine')}
                    >
                      <span>My Reports</span>
                      <span>→</span>
                    </button>
                  ) : (
                    <a className="feed-nav-btn" href="/login?next=%2Fcommunity-reports">
                      <span>Sign in for My Reports</span>
                      <LockKeyhole size={13} aria-hidden="true" />
                    </a>
                  )}
                  <a className="feed-nav-btn" href="/scam-dna">
                    <span>Scam DNA Network</span>
                    <ArrowRight size={13} aria-hidden="true" />
                  </a>
                </div>
              </div>

              <div className="feed-side-card">
                <h2 className="feed-side-card__title">Scam Categories</h2>
                <div className="feed-nav-list">
                  <button
                    type="button"
                    className={`feed-nav-btn${categoryFilter === 'all' ? ' is-active' : ''}`}
                    onClick={() => setCategoryFilter('all')}
                  >
                    <span>All categories</span>
                    <span>{stats?.total_reports ?? '—'}</span>
                  </button>
                  {SCAM_CATEGORIES.map((cat) => {
                    const count = stats?.categories.find((c) => c.name === cat)?.count ?? 0
                    return (
                      <button
                        key={cat}
                        type="button"
                        className={`feed-nav-btn${categoryFilter === cat ? ' is-active' : ''}`}
                        onClick={() => setCategoryFilter(cat)}
                      >
                        <span>{cat}</span>
                        <span>{count}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            </aside>

            {/* Center Column: Composer + Feed */}
            <section className="feed-center" aria-label="Community incident posts">
              {/* Composer */}
              <div className="composer-card" id="submit-report">
                <div className="composer-prompt-bar">
                  <span className="composer-avatar" aria-hidden="true">CN</span>
                  {isAuthenticated ? (
                    <button
                      type="button"
                      className="composer-trigger"
                      onClick={() => setComposerOpen((v) => !v)}
                    >
                      Share a scam incident with the community…
                    </button>
                  ) : (
                    <a className="composer-trigger" href="/login?next=%2Fcommunity-reports%23submit-report">
                      Sign in to share a scam incident with the community…
                    </a>
                  )}
                </div>

                <div className="composer-quick-row">
                  <button
                    type="button"
                    className="composer-quick-btn"
                    onClick={() => {
                      if (!isAuthenticated) { window.location.assign('/login?next=%2Fcommunity-reports%23submit-report'); return }
                      setComposerOpen(true)
                    }}
                  >
                    <ImagePlus size={14} aria-hidden="true" /> Add screenshots
                  </button>
                  <button
                    type="button"
                    className="composer-quick-btn"
                    onClick={() => {
                      if (!isAuthenticated) { window.location.assign('/login?next=%2Fcommunity-reports%23submit-report'); return }
                      setComposerOpen(true)
                    }}
                  >
                    <MessageSquare size={14} aria-hidden="true" /> Add suspicious message
                  </button>
                  <button
                    type="button"
                    className="composer-quick-btn"
                    onClick={() => {
                      if (!isAuthenticated) { window.location.assign('/login?next=%2Fcommunity-reports%23submit-report'); return }
                      setComposerOpen((v) => !v)
                    }}
                  >
                    <ShieldAlert size={14} aria-hidden="true" /> {composerOpen ? 'Close form' : 'Open composer'}
                  </button>
                </div>

                {submitNotice && (
                  <p className="community-feedback community-feedback--success" style={{ margin: '0.75rem 1.1rem' }} role="status">
                    <Check size={16} /> {submitNotice}
                  </p>
                )}

                {composerOpen && isAuthenticated && (
                  <form className="composer-form" onSubmit={handlePublish} noValidate>
                    <div className="composer-warning">
                      <AlertTriangle size={16} aria-hidden="true" />
                      <span>
                        <strong>Privacy warning:</strong> Posts publish immediately as <em>COMMUNITY SUBMITTED — UNVERIFIED</em>. Blur or remove OTPs, passwords, PINs, and your personal bank account numbers before uploading screenshots.
                      </span>
                    </div>

                    <div className="composer-field">
                      <label htmlFor="post-title">Incident title *</label>
                      <input id="post-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Fake parcel SMS asking for clearance fee" maxLength={160} required />
                    </div>

                    <div className="composer-grid">
                      <div className="composer-field">
                        <label htmlFor="post-cat">Scam category *</label>
                        <select id="post-cat" value={scamType} onChange={(e) => setScamType(e.target.value)} required>
                          <option value="">Choose category</option>
                          {SCAM_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                        </select>
                      </div>
                      <div className="composer-field">
                        <label htmlFor="post-platform">Platform *</label>
                        <select id="post-platform" value={platform} onChange={(e) => setPlatform(e.target.value)} required>
                          <option value="">Choose platform</option>
                          {PLATFORMS.map((p) => <option key={p} value={p}>{p}</option>)}
                        </select>
                      </div>
                      <div className="composer-field">
                        <label htmlFor="post-district">District *</label>
                        <input id="post-district" value={district} onChange={(e) => setDistrict(e.target.value)} placeholder="e.g. Kathmandu" maxLength={100} required />
                      </div>
                    </div>

                    <div className="composer-field">
                      <label htmlFor="post-desc">What happened? *</label>
                      <textarea id="post-desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Describe how the scammer approached you and what they asked for…" maxLength={3000} required />
                    </div>

                    <div className="composer-field">
                      <label htmlFor="post-msg">Suspicious message / chat text (recommended)</label>
                      <textarea id="post-msg" rows={2} value={suspiciousMessage} onChange={(e) => setSuspiciousMessage(e.target.value)} placeholder="Paste the suspicious SMS, WhatsApp, or email text (no personal OTPs)…" maxLength={2000} />
                    </div>

                    <div className="composer-grid">
                      <div className="composer-field">
                        <label htmlFor="post-phone">Suspicious phone</label>
                        <input id="post-phone" value={suspiciousPhone} onChange={(e) => setSuspiciousPhone(e.target.value)} placeholder="+97798…" />
                      </div>
                      <div className="composer-field">
                        <label htmlFor="post-url">Suspicious URL / domain</label>
                        <input id="post-url" value={suspiciousUrl} onChange={(e) => setSuspiciousUrl(e.target.value)} placeholder="https://…" />
                      </div>
                      <div className="composer-field">
                        <label htmlFor="post-pay">Payment ID / handle</label>
                        <input id="post-pay" value={suspiciousPaymentId} onChange={(e) => setSuspiciousPaymentId(e.target.value)} placeholder="wallet: / account" />
                      </div>
                    </div>

                    <div className="composer-grid-2">
                      <div className="composer-field">
                        <label htmlFor="post-files">Screenshots (up to 4 images, recommended)</label>
                        <input id="post-files" type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple onChange={(e) => setFiles(Array.from(e.target.files ?? []).slice(0, 4))} />
                      </div>
                      <div className="composer-field">
                        <label htmlFor="post-ctx">Additional context (optional)</label>
                        <input id="post-ctx" value={additionalContext} onChange={(e) => setAdditionalContext(e.target.value)} placeholder="Any extra context for others" maxLength={1000} />
                      </div>
                    </div>

                    {submitError && (
                      <p className="community-feedback community-feedback--error" role="alert">{submitError}</p>
                    )}

                    <div className="composer-actions">
                      <small style={{ color: 'var(--cf-quiet)', fontSize: '0.7rem' }}>
                        Scam DNA indicators are extracted automatically on publish.
                      </small>
                      <CyberButton className="action composer-submit-btn" type="submit" disabled={submitting}>
                        <span>{submitting ? 'Publishing…' : 'Publish to Community'}</span>
                        <ArrowRight size={15} aria-hidden="true" />
                      </CyberButton>
                    </div>
                  </form>
                )}
              </div>

              {/* Feed Posts */}
              {loading ? (
                <div className="feed-side-card" role="status">Loading community feed…</div>
              ) : error ? (
                <div className="feed-side-card" role="alert" style={{ borderColor: 'var(--cf-danger)' }}>{error}</div>
              ) : visiblePosts.length === 0 ? (
                <div className="feed-side-card">
                  <h2 style={{ margin: '0 0 0.4rem', fontFamily: 'var(--font-editorial)', fontWeight: 500 }}>No community posts yet</h2>
                  <p style={{ margin: 0, color: 'var(--cf-muted)', fontSize: '0.86rem' }}>
                    Be the first to share a genuine scam warning with the community using the composer above.
                  </p>
                </div>
              ) : (
                visiblePosts.map((post) => {
                  const isLong = post.description.length > 240
                  const expanded = Boolean(expandedIds[post.id])
                  const shownBody = !isLong || expanded ? post.description : `${post.description.slice(0, 240)}…`
                  const comments = openComments[post.id]

                  return (
                    <article className="post-card" id={post.id} key={post.id}>
                      <div className="post-card__header">
                        <div className="post-card__author">
                          <span className="post-avatar" aria-hidden="true">{post.reporter_initials ?? 'CM'}</span>
                          <div className="post-author-meta">
                            <strong>{post.reporter_alias ?? 'Community Member'}</strong>
                            <span>{timeAgoLabel(post.created_at)} · {post.platform} · {post.district}</span>
                          </div>
                        </div>
                        <div className="post-card__right">
                          <span className="post-badge-unverified">
                            {post.verification_label ?? 'COMMUNITY SUBMITTED — UNVERIFIED'}
                          </span>
                          {post.is_owner && (
                            <div className="post-menu-wrap">
                              <button
                                type="button"
                                className="post-menu-trigger"
                                aria-label="Post options"
                                aria-expanded={openMenuId === post.id}
                                onClick={() => setOpenMenuId((cur) => (cur === post.id ? null : post.id))}
                              >
                                <MoreHorizontal size={16} aria-hidden="true" />
                              </button>
                              {openMenuId === post.id && (
                                <div className="post-menu-dropdown" role="menu">
                                  <button
                                    type="button"
                                    role="menuitem"
                                    className="post-menu-item"
                                    onClick={() => {
                                      setOpenMenuId(null)
                                      setConfirmDelete({ kind: 'post', postId: post.id, title: post.title })
                                    }}
                                  >
                                    <Trash2 size={14} aria-hidden="true" /> Delete Post
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="post-tags">
                        <span className="post-tag post-tag--accent">{post.scam_type}</span>
                        <span className="post-tag">{post.platform}</span>
                        <span className="post-tag">{post.district}</span>
                      </div>

                      <h2 className="post-title">{post.title}</h2>
                      <p className="post-body">{shownBody}</p>
                      {isLong && (
                        <button
                          type="button"
                          className="post-see-more"
                          onClick={() => setExpandedIds((prev) => ({ ...prev, [post.id]: !expanded }))}
                        >
                          {expanded ? 'See less' : 'See more'}
                        </button>
                      )}

                      {post.suspicious_message && (
                        <div className="post-evidence-msg">
                          <span>Suspicious message / evidence</span>
                          <p>{post.suspicious_message}</p>
                        </div>
                      )}

                      {post.attachments && post.attachments.length > 0 && (
                        <div className="post-gallery" aria-label="Attached screenshots">
                          {post.attachments.map((att) => (
                            <button
                              type="button"
                              key={att.filename}
                              className="post-thumb"
                              onClick={() => setLightboxUrl(`${apiBaseUrl}${att.preview_url}`)}
                              aria-label={`View screenshot ${att.display_name}`}
                            >
                              <img src={`${apiBaseUrl}${att.preview_url}`} alt={att.display_name} loading="lazy" />
                            </button>
                          ))}
                        </div>
                      )}

                      <div className="post-actions">
                        <div className="post-actions-left">
                          <button
                            type="button"
                            className={`post-action-btn${post.user_reacted ? ' is-active' : ''}`}
                            aria-pressed={Boolean(post.user_reacted)}
                            onClick={() => void handleHelpful(post.id)}
                          >
                            <ThumbsUp size={14} aria-hidden="true" />
                            <span>{post.user_reacted ? 'Liked' : 'Like'} ({post.helpful_count ?? 0})</span>
                          </button>

                          <button
                            type="button"
                            className="post-action-btn"
                            onClick={() => void toggleComments(post.id)}
                          >
                            <MessageSquare size={14} aria-hidden="true" />
                            <span>Comments ({post.comment_count ?? 0})</span>
                          </button>

                          <button
                            type="button"
                            className="post-action-btn"
                            onClick={() => void handleShare(post.id)}
                          >
                            <Share2 size={14} aria-hidden="true" />
                            <span>{copiedId === post.id ? 'Link copied' : 'Share'}</span>
                          </button>
                        </div>

                        <button
                          type="button"
                          className="post-action-btn post-action-btn--flag"
                          onClick={() => setFlaggingId((cur) => (cur === post.id ? null : post.id))}
                        >
                          <Flag size={13} aria-hidden="true" />
                          <span>Report abuse</span>
                        </button>
                      </div>

                      {postErrors[post.id] && (
                        <p className="post-inline-error" role="alert">{postErrors[post.id]}</p>
                      )}

                      {flagStatus[post.id] && (
                        <p style={{ margin: 0, color: 'var(--cf-accent)', fontSize: '0.75rem' }}>{flagStatus[post.id]}</p>
                      )}

                      {flaggingId === post.id && (
                        <form className="comment-form" onSubmit={(e) => void handleFlagSubmit(e, post.id)}>
                          <input
                            value={flagReason}
                            onChange={(e) => setFlagReason(e.target.value)}
                            placeholder="Reason (e.g. spam, personal data exposed, false claim)…"
                            minLength={4}
                            required
                          />
                          <button type="submit" className="post-action-btn is-active">Submit flag</button>
                        </form>
                      )}

                      {comments !== undefined && (
                        <div className="post-comments">
                          {comments.length === 0 ? (
                            <p style={{ margin: 0, color: 'var(--cf-quiet)', fontSize: '0.78rem' }}>No comments yet.</p>
                          ) : (
                            comments.map((c) => (
                              <div className="comment-item" key={c.id}>
                                <div className="comment-item__head">
                                  <strong>{c.author_alias}</strong>
                                  <div className="comment-item__actions">
                                    <span>{timeAgoLabel(c.created_at)}</span>
                                    {(c.can_delete || post.is_owner) && (
                                      <div className="post-menu-wrap">
                                        <button
                                          type="button"
                                          className="comment-delete-btn"
                                          aria-label="Comment options"
                                          aria-expanded={openCommentMenuId === c.id}
                                          onClick={() => setOpenCommentMenuId((cur) => (cur === c.id ? null : c.id))}
                                        >
                                          <MoreHorizontal size={13} aria-hidden="true" />
                                        </button>
                                        {openCommentMenuId === c.id && (
                                          <div className="post-menu-dropdown" role="menu">
                                            <button
                                              type="button"
                                              role="menuitem"
                                              className="post-menu-item"
                                              onClick={() => {
                                                setOpenCommentMenuId(null)
                                                setConfirmDelete({ kind: 'comment', postId: post.id, commentId: c.id })
                                              }}
                                            >
                                              <Trash2 size={13} aria-hidden="true" /> Delete
                                            </button>
                                          </div>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                </div>
                                <p>{c.body}</p>
                              </div>
                            ))
                          )}
                          <form className="comment-form" onSubmit={(e) => void submitComment(e, post.id)}>
                            <input
                              value={commentInputs[post.id] ?? ''}
                              onChange={(e) => setCommentInputs((prev) => ({ ...prev, [post.id]: e.target.value }))}
                              placeholder={isAuthenticated ? 'Add a helpful safety note…' : 'Sign in to comment…'}
                              maxLength={800}
                            />
                            <button type="submit" className="post-action-btn is-active">Post</button>
                          </form>
                        </div>
                      )}
                    </article>
                  )
                })
              )}
            </section>

            {/* Right Sidebar: Real Statistics & Safety Guidelines */}
            <aside className="feed-sidebar feed-sidebar--right" aria-label="Community statistics and safety">
              <div className="feed-side-card">
                <h2 className="feed-side-card__title">Real Community Stats</h2>
                <div className="feed-stat-rows">
                  <div className="feed-stat-row"><span>Published reports</span><strong>{stats?.total_reports ?? '—'}</strong></div>
                  <div className="feed-stat-row"><span>Helpful reactions</span><strong>{stats?.total_helpful ?? '—'}</strong></div>
                  <div className="feed-stat-row"><span>Community comments</span><strong>{stats?.total_comments ?? '—'}</strong></div>
                </div>
              </div>

              <div className="feed-side-card">
                <h2 className="feed-side-card__title">Community Guidelines</h2>
                <p style={{ margin: 0, color: 'var(--cf-muted)', fontSize: '0.79rem', lineHeight: 1.6 }}>
                  Every post is labeled <strong>COMMUNITY SUBMITTED — UNVERIFIED</strong>. Do not treat unverified posts as official confirmation or proof of identity.
                  <br /><br />
                  Never upload OTPs, PINs, passwords, or private victim phone numbers. Detected codes are automatically redacted.
                </p>
              </div>
            </aside>
          </div>

          {confirmDelete && (
            <div className="feed-lightbox" role="dialog" aria-modal="true" aria-labelledby="confirm-delete-title" onMouseDown={(e) => { if (e.target === e.currentTarget && !deleting) setConfirmDelete(null) }}>
              <div className="confirm-dialog">
                <h3 id="confirm-delete-title">
                  {confirmDelete.kind === 'post' ? 'Delete this post?' : 'Delete this comment?'}
                </h3>
                <p>
                  {confirmDelete.kind === 'post'
                    ? `This will permanently remove "${confirmDelete.title}" along with its comments, likes, and uploaded screenshots.`
                    : 'This comment will be permanently removed from the post.'}
                </p>
                <div className="confirm-dialog__actions">
                  <button type="button" className="post-action-btn" disabled={deleting} onClick={() => setConfirmDelete(null)}>
                    Cancel
                  </button>
                  <button type="button" className="confirm-btn-danger" disabled={deleting} onClick={() => void executeConfirmedDelete()}>
                    {deleting ? 'Deleting…' : confirmDelete.kind === 'post' ? 'Delete Post' : 'Delete Comment'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {lightboxUrl && (
            <div className="feed-lightbox" role="dialog" aria-modal="true" aria-label="Screenshot preview" onMouseDown={(e) => { if (e.target === e.currentTarget) setLightboxUrl(null) }}>
              <div className="feed-lightbox__box">
                <button type="button" className="feed-lightbox__close" onClick={() => setLightboxUrl(null)} aria-label="Close preview">
                  <X size={16} />
                </button>
                <img src={lightboxUrl} alt="Reported scam screenshot" />
              </div>
            </div>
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
