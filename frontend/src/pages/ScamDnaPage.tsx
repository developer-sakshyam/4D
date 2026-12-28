import { useEffect, useMemo, useRef, useState } from 'react'
import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import {
  ArrowDownRight,
  ArrowRight,
  CreditCard,
  FileSearch,
  Globe,
  Info,
  Mail,
  Phone,
  Search,
  ShieldAlert,
  Target,
  UsersRound,
} from 'lucide-react'
import { CyberButton } from '../components/CyberButton'
import {
  getRealScamDnaNetwork,
  getScamDna,
  type ScamDnaGraphEdge,
  type ScamDnaGraphNode,
  type ScamDnaGraphResponse,
} from '../lib/demoApi'
import './ScamDnaPage.css'

gsap.registerPlugin(useGSAP, ScrollTrigger)

type MatchMode = 'all' | 'exact' | 'similarity'
type DnaRecord = Awaited<ReturnType<typeof getScamDna>>['records'][number]
type NetworkResponse = ScamDnaGraphResponse & { counts: { reviewed_reports: number; own_analyses: number } }

interface PositionedNode {
  node: ScamDnaGraphNode
  x: number
  y: number
}

const WORKFLOW_STEPS = [
  ['01', 'Report or analysis saved', 'Genuine approved reports and your own saved Resource analyses are stored in PostgreSQL.'],
  ['02', 'Structured Scam DNA extracted', 'Regex and normalization extract phones, domains, emails, payment handles, tactics, and language.'],
  ['03', 'Historical comparison runs', 'New inputs are checked against approved genuine reports and your own prior analyses.'],
  ['04', 'Exact vs. pattern signals', 'Exact identifier matches and weighted behavioral similarities are kept strictly separate.'],
  ['05', 'Graph & warning explained', 'Every connection shows its exact shared attribute and transparent score — never fraud probabilities.'],
] as const

const EXACT_SIGNALS = [
  { icon: Phone, title: 'Shared phone number', body: 'Normalized phone numbers (+977…) matching exactly across genuine records.' },
  { icon: Globe, title: 'Shared website / domain', body: 'Identical normalized domain host reused across links, QR destinations, or reports.' },
  { icon: Mail, title: 'Shared email address', body: 'Exact lowercased sender or contact email appearing in separate incidents.' },
  { icon: CreditCard, title: 'Shared payment identifier', body: 'Identical normalized wallet or account handle across records.' },
]

const PATTERN_SIGNALS = [
  { icon: Target, title: 'Similar scam tactics', body: 'Overlapping manipulation hooks such as urgency, authority impersonation, or OTP requests.' },
  { icon: UsersRound, title: 'Target audience & category', body: 'Repeated targeting of the same service flow or audience segment in Nepal.' },
  { icon: Info, title: 'Supporting context only', body: 'Similar patterns never prove two incidents share the same criminal or organization.' },
]

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function computeLayout(nodes: ScamDnaGraphNode[]): { positioned: PositionedNode[]; width: number; height: number } {
  const newNodes = nodes.filter((n) => n.type === 'new_report')
  const idNodes = nodes.filter((n) => n.type === 'identifier')
  const otherNodes = nodes.filter((n) => n.type === 'historical_report' || n.type === 'demo_incident')

  const maxRows = Math.max(1, idNodes.length, otherNodes.length)
  const width = 760
  const height = Math.max(430, Math.min(720, 120 + maxRows * 92))
  const padY = 68
  const usableH = Math.max(1, height - padY * 2)

  const placeColumn = (list: ScamDnaGraphNode[], x: number): PositionedNode[] =>
    list.map((node, index) => {
      const y = list.length === 1 ? height / 2 : padY + (usableH * index) / (list.length - 1)
      return { node, x, y }
    })

  return {
    positioned: [
      ...placeColumn(newNodes, 125),
      ...placeColumn(idNodes, 380),
      ...placeColumn(otherNodes, idNodes.length ? 625 : 540),
    ],
    width,
    height,
  }
}

function shortText(value: string, maxLen = 22) {
  return value.length > maxLen ? `${value.slice(0, maxLen - 1)}…` : value
}

export function ScamDnaPage() {
  const rootRef = useRef<HTMLDivElement>(null)
  const filterTabsRef = useRef<HTMLDivElement>(null)
  const filterPillRef = useRef<HTMLSpanElement>(null)
  const inspectorBodyRef = useRef<HTMLDivElement>(null)

  const [network, setNetwork] = useState<NetworkResponse | null>(null)
  const [focusId, setFocusId] = useState<string>('')
  const [graphLoading, setGraphLoading] = useState(true)
  const [graphError, setGraphError] = useState('')

  const [matchMode, setMatchMode] = useState<MatchMode>('all')
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null)
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null)

  const [records, setRecords] = useState<DnaRecord[]>([])
  const [archiveNotice, setArchiveNotice] = useState('')
  const [archiveLoading, setArchiveLoading] = useState(true)
  const [archiveError, setArchiveError] = useState('')
  const [search, setSearch] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    getScamDna(controller.signal)
      .then((data) => {
        setRecords(data.records)
        setArchiveNotice(data.notice)
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) setArchiveError(failure instanceof Error ? failure.message : 'Archive could not load.')
      })
      .finally(() => {
        if (!controller.signal.aborted) setArchiveLoading(false)
      })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    setGraphLoading(true)
    setGraphError('')
    setSelectedEdgeId(null)
    getRealScamDnaNetwork(focusId || undefined, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return
        setNetwork(res)
        setSelectedNodeId(res.focus_id ?? res.nodes[0]?.id ?? null)
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) {
          setNetwork(null)
          setGraphError(failure instanceof Error ? failure.message : 'Real Scam DNA network could not load.')
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setGraphLoading(false)
      })
    return () => controller.abort()
  }, [focusId])

  const layout = useMemo(() => computeLayout(network?.nodes ?? []), [network])
  const posMap = useMemo(() => new Map(layout.positioned.map((p) => [p.node.id, p])), [layout])
  const nodeMap = useMemo(() => new Map((network?.nodes ?? []).map((n) => [n.id, n])), [network])
  const visibleEdges = useMemo(
    () => (network?.edges ?? []).filter((edge) => matchMode === 'all' || edge.match_type === matchMode),
    [network, matchMode],
  )
  const focusNodeId = hoveredNodeId ?? (selectedEdgeId ? null : selectedNodeId)
  const activeEdge: ScamDnaGraphEdge | null = useMemo(
    () => visibleEdges.find((e) => e.id === selectedEdgeId) ?? null,
    [visibleEdges, selectedEdgeId],
  )
  const connectedNodeIds = useMemo(() => {
    const ids = new Set<string>()
    if (activeEdge) {
      ids.add(activeEdge.source)
      ids.add(activeEdge.target)
      return ids
    }
    if (!focusNodeId) return ids
    ids.add(focusNodeId)
    visibleEdges.forEach((edge) => {
      if (edge.source === focusNodeId) ids.add(edge.target)
      if (edge.target === focusNodeId) ids.add(edge.source)
    })
    return ids
  }, [focusNodeId, activeEdge, visibleEdges])

  const selectedNode = (selectedNodeId ? nodeMap.get(selectedNodeId) : null) ?? network?.nodes[0] ?? null
  const nodeEdges = useMemo(() => {
    if (!selectedNode) return []
    return visibleEdges.filter((edge) => edge.source === selectedNode.id || edge.target === selectedNode.id)
  }, [selectedNode, visibleEdges])

  const visibleRecords = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return records
    return records.filter((r) =>
      [r.title, r.summary, r.category, r.scam_type, r.platform, ...r.indicators, ...r.tactics]
        .join(' ')
        .toLowerCase()
        .includes(q),
    )
  }, [records, search])

  useGSAP(() => {
    const media = gsap.matchMedia()
    media.add('(prefers-reduced-motion: no-preference)', () => {
      gsap.timeline({ defaults: { ease: 'power3.out' } })
        .from('.dna-eyebrow', { autoAlpha: 0, x: -12, duration: 0.34 })
        .from('.dna-line', { yPercent: 108, duration: 0.68, stagger: 0.09, ease: 'power4.out' }, '-=0.12')
        .from('.dna-hero__statement, .dna-hero__lede, .dna-hero__actions', { autoAlpha: 0, y: 12, duration: 0.42, stagger: 0.07 }, '-=0.34')
        .from('.dna-hero__brief', { clipPath: 'inset(0 0 100% 0)', autoAlpha: 0, duration: 0.56, ease: 'power3.inOut' }, '-=0.45')

      const pipelineFill = rootRef.current?.querySelector<HTMLElement>('.dna-pipeline__fill')
      if (pipelineFill) {
        const isCompact = window.matchMedia('(max-width: 600px)').matches
        gsap.to(pipelineFill, {
          ...(isCompact ? { scaleY: 1 } : { scaleX: 1 }),
          duration: 1.0,
          ease: 'power2.out',
          scrollTrigger: { trigger: '.dna-pipeline', start: 'top 80%', once: true },
        })
      }
      gsap.from('.dna-step', {
        autoAlpha: 0,
        y: 16,
        duration: 0.44,
        stagger: 0.08,
        ease: 'power3.out',
        scrollTrigger: { trigger: '.dna-pipeline', start: 'top 80%', once: true },
      })
      gsap.from('.dna-compare-col', {
        autoAlpha: 0,
        y: 18,
        duration: 0.52,
        stagger: 0.12,
        ease: 'power3.out',
        scrollTrigger: { trigger: '.dna-compare-grid', start: 'top 82%', once: true },
      })
    })
    return () => media.revert()
  }, { scope: rootRef })

  const graphSig = useMemo(
    () => `${network?.focus_id ?? ''}|${visibleEdges.map((e) => e.id).join(',')}`,
    [network?.focus_id, visibleEdges],
  )
  useGSAP(() => {
    if (graphLoading || !network || prefersReducedMotion()) return
    const exactPaths = gsap.utils.toArray<SVGPathElement>('.dna-edge--exact', rootRef.current)
    exactPaths.forEach((path) => {
      const len = path.getTotalLength()
      gsap.fromTo(path, { strokeDasharray: `${len} ${len}`, strokeDashoffset: len }, { strokeDashoffset: 0, duration: 0.72, ease: 'power2.out', overwrite: true })
    })
    gsap.fromTo('.dna-edge--similarity', { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.48, ease: 'power2.out', overwrite: true })
    gsap.fromTo('.dna-node', { autoAlpha: 0, scale: 0.86, transformOrigin: 'center center' }, { autoAlpha: 1, scale: 1, duration: 0.34, stagger: 0.04, ease: 'back.out(1.4)', overwrite: true })
  }, { scope: rootRef, dependencies: [graphLoading, graphSig] })

  useGSAP(() => {
    const container = filterTabsRef.current
    const pill = filterPillRef.current
    if (!container || !pill) return
    const activeBtn = container.querySelector<HTMLButtonElement>('.dna-filter-tab.is-active')
    if (!activeBtn) return
    if (prefersReducedMotion()) gsap.set(pill, { x: activeBtn.offsetLeft, width: activeBtn.offsetWidth })
    else gsap.to(pill, { x: activeBtn.offsetLeft, width: activeBtn.offsetWidth, duration: 0.28, ease: 'power3.out', overwrite: true })
  }, { scope: rootRef, dependencies: [matchMode] })

  useGSAP(() => {
    if (!inspectorBodyRef.current || prefersReducedMotion()) return
    gsap.fromTo(inspectorBodyRef.current, { autoAlpha: 0, y: 7 }, { autoAlpha: 1, y: 0, duration: 0.22, ease: 'power2.out', overwrite: true })
  }, { scope: rootRef, dependencies: [selectedNodeId, selectedEdgeId, graphSig] })

  function selectNode(id: string) {
    setSelectedEdgeId(null)
    setSelectedNodeId(id)
  }

  return (
    <>
      <main className="page-main feature-page dna-product-page" id="main-content" tabIndex={-1}>
        <div className="page-marker"><span>CN</span><span>SCAM DNA / LIVE DATABASE INTELLIGENCE</span><i /></div>

        <div className="dna-v2" ref={rootRef}>
          {/* 1. Hero */}
          <header className="dna-hero">
            <div className="dna-hero__copy">
              <p className="dna-eyebrow"><i aria-hidden="true" /> GENUINE SCAM DNA NETWORK</p>
              <h1 className="dna-hero__title">
                <span className="dna-line-mask"><span className="dna-line">EVERY SCAM</span></span>
                <span className="dna-line-mask"><span className="dna-line">LEAVES A <em>PATTERN.</em></span></span>
              </h1>
              <p className="dna-hero__statement">
                We don&apos;t just detect individual scams. We connect genuine community reports and your Resource analyses to uncover repeated patterns.
              </p>
              <p className="dna-hero__lede">
                Synthetic demo data is completely removed from this network. Only approved genuine reports and your own private Resource analyses participate.
              </p>
              <div className="dna-hero__actions">
                <CyberButton className="action dna-cta-primary" href="/resources">
                  <span>Analyze URL / QR / Screenshot</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </CyberButton>
                <a className="dna-quiet-link" href="#dna-network">
                  Inspect live graph <ArrowDownRight size={15} aria-hidden="true" />
                </a>
              </div>
            </div>

            <aside className="dna-hero__brief" aria-label="Real Scam DNA database status">
              <div className="dna-brief__head">
                <span>LIVE INTELLIGENCE</span>
                <span className="dna-brief__tag" style={{ color: 'var(--dna-accent)' }}>REAL DB ONLY</span>
              </div>
              <div className="dna-brief__row">
                <span>Intelligence records</span>
                <strong>{network ? network.counts.reviewed_reports : '…'}</strong>
              </div>
              <div className="dna-brief__row">
                <span>Connected relationships</span>
                <strong>{network ? network.summary.exact_edges + network.summary.similarity_edges : '…'}</strong>
              </div>
              <div className="dna-brief__row">
                <span>Synthetic demo data</span>
                <strong>EXCLUDED</strong>
              </div>
            </aside>
          </header>

          {/* 2. Restored Asymmetric Relationship Graph */}
          <section className="dna-section dna-section--network" id="dna-network" aria-labelledby="dna-network-heading">
            <div className="dna-network-head">
              <div>
                <h2 id="dna-network-heading" className="dna-section__heading">Incident relationship <em>network.</em></h2>
                <p>{network?.notice || 'Loading real database relationships from PostgreSQL…'}</p>
              </div>

              <div className="dna-filter-tabs" role="tablist" aria-label="Filter relationship link types" ref={filterTabsRef}>
                <span className="dna-filter-pill" ref={filterPillRef} aria-hidden="true" />
                {([
                  ['all', 'All links'],
                  ['exact', 'Exact matches'],
                  ['similarity', 'Similarities'],
                ] as const).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    role="tab"
                    aria-selected={matchMode === mode}
                    className={`dna-filter-tab${matchMode === mode ? ' is-active' : ''}`}
                    onClick={() => { setMatchMode(mode); setSelectedEdgeId(null) }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="dna-network-shell">
              <div className="dna-graph-stage">
                <div className="dna-graph-meta">
                  <span>API: /api/scam-dna/network · REAL DATABASE ONLY</span>
                  <span>{visibleEdges.length} VISIBLE EDGE{visibleEdges.length === 1 ? '' : 'S'}</span>
                </div>

                {network && (
                  <div className="dna-graph-stats">
                    <span>CHECKED: <strong>{network.summary.total_candidates_checked}</strong></span>
                    <span>CONNECTED: <strong>{network.summary.connected_reports}</strong></span>
                    <span>SHARED IDS: <strong>{network.summary.identifier_nodes}</strong></span>
                    <span>EXACT: <strong>{network.summary.exact_edges}</strong></span>
                    <span>SIMILARITY: <strong>{network.summary.similarity_edges}</strong></span>
                  </div>
                )}

                {graphLoading ? (
                  <div className="dna-graph-loading" role="status">LOADING REAL DATABASE RELATIONSHIPS…</div>
                ) : graphError ? (
                  <div className="dna-graph-empty" role="alert">
                    <ShieldAlert size={26} />
                    <h3>Network unavailable</h3>
                    <p>{graphError}</p>
                  </div>
                ) : !network || network.nodes.length === 0 ? (
                  <div className="dna-graph-empty">
                    <FileSearch size={26} />
                    <h3>Scam DNA intelligence is currently empty</h3>
                    <p>
                      Scam DNA intelligence will grow as eligible community scam reports are submitted in <a href="/community-reports" style={{ color: 'var(--dna-accent)', textDecoration: 'underline' }}>Community Reports</a>. Personal analyzer checks remain private and are not added automatically.
                    </p>
                  </div>
                ) : network.edges.length === 0 ? (
                  <div className="dna-graph-empty">
                    <Info size={26} />
                    <h3>No matching connections found yet</h3>
                    <p>
                      There are currently {network.counts.reviewed_reports} eligible intelligence record(s), with no shared identifiers or pattern overlaps yet.
                    </p>
                  </div>
                ) : (
                  <svg className="dna-graph-svg" viewBox={`0 0 ${layout.width} ${layout.height}`} role="img" aria-label="Real Scam DNA relationship graph from PostgreSQL">
                    <g>
                      {visibleEdges.map((edge) => {
                        const from = posMap.get(edge.source)
                        const to = posMap.get(edge.target)
                        if (!from || !to) return null
                        const isActive = activeEdge?.id === edge.id || (!activeEdge && focusNodeId !== null && (edge.source === focusNodeId || edge.target === focusNodeId))
                        const isDimmed = (activeEdge && activeEdge.id !== edge.id) || (!activeEdge && focusNodeId !== null && !isActive)
                        const pathD =
                          edge.match_type === 'similarity'
                            ? `M ${from.x} ${from.y} Q ${(from.x + to.x) / 2} ${(from.y + to.y) / 2 - 44} ${to.x} ${to.y}`
                            : `M ${from.x} ${from.y} L ${to.x} ${to.y}`
                        return (
                          <g key={edge.id}>
                            <path d={pathD} className={`dna-edge dna-edge--${edge.match_type === 'exact' ? 'exact' : 'pattern dna-edge--similarity'}${isActive ? ' is-active' : ''}${isDimmed ? ' is-dimmed' : ''}`} />
                            <path
                              d={pathD}
                              className="dna-edge-hit"
                              role="button"
                              tabIndex={0}
                              aria-label={`${edge.match_type} match: ${edge.explanation}`}
                              onClick={() => setSelectedEdgeId(edge.id)}
                              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedEdgeId(edge.id) } }}
                            />
                          </g>
                        )
                      })}
                    </g>
                    <g>
                      {layout.positioned.map(({ node, x, y }) => {
                        const isSelected = !activeEdge && selectedNodeId === node.id
                        const isConnected = connectedNodeIds.has(node.id)
                        const isDimmed = (activeEdge !== null || focusNodeId !== null) && !isConnected

                        if (node.type === 'identifier') {
                          return (
                            <g
                              key={node.id}
                              className={`dna-node dna-node--identifier${isSelected ? ' is-selected' : ''}${isDimmed ? ' is-dimmed' : ''}`}
                              transform={`translate(${x} ${y})`}
                              role="button"
                              tabIndex={0}
                              aria-label={`Shared identifier: ${node.label}`}
                              onClick={() => selectNode(node.id)}
                              onMouseEnter={() => setHoveredNodeId(node.id)}
                              onMouseLeave={() => setHoveredNodeId(null)}
                            >
                              <rect className="dna-node__diamond" x="-16" y="-16" width="32" height="32" transform="rotate(45)" />
                              <rect className="dna-node__label-bg" x="-86" y="25" width="172" height="27" />
                              <text className="dna-node__id-text" textAnchor="middle" y="36">{shortText(node.label, 27)}</text>
                              <text className="dna-node__sub" textAnchor="middle" y="48">{(node.attribute ?? 'id').replace('_', ' ').toUpperCase()}</text>
                            </g>
                          )
                        }

                        const typeClass = node.type === 'new_report' ? 'dna-node--new' : 'dna-node--historical'
                        return (
                          <g
                            key={node.id}
                            className={`dna-node ${typeClass}${isSelected ? ' is-selected' : ''}${isConnected && !isSelected ? ' is-connected' : ''}${isDimmed ? ' is-dimmed' : ''}`}
                            transform={`translate(${x} ${y})`}
                            role="button"
                            tabIndex={0}
                            aria-label={`Inspect ${node.code}: ${node.label}`}
                            onClick={() => selectNode(node.id)}
                            onMouseEnter={() => setHoveredNodeId(node.id)}
                            onMouseLeave={() => setHoveredNodeId(null)}
                          >
                            <circle className="dna-node__outer" r="34" />
                            <circle className="dna-node__core" r="24" />
                            <text className="dna-node__code" textAnchor="middle" y="3">{shortText(node.code, 9)}</text>
                            <rect className="dna-node__label-bg" x="-82" y="29" width="164" height="28" />
                            <text className="dna-node__label" textAnchor="middle" y="41">{shortText(node.label, 23)}</text>
                            <text className="dna-node__sub" textAnchor="middle" y="53">{node.id.startsWith('analysis:') ? 'YOUR ANALYSIS' : 'REVIEWED REPORT'}</text>
                          </g>
                        )
                      })}
                    </g>
                  </svg>
                )}

                <div className="dna-graph-legend">
                  <span className="dna-legend-item"><i className="dna-legend-line dna-legend-line--exact" aria-hidden="true" /> Exact identifier match</span>
                  <span className="dna-legend-item"><i className="dna-legend-line dna-legend-line--pattern" aria-hidden="true" /> Similarity overlap</span>
                  <span className="dna-legend-item"><i className="dna-legend-dot" aria-hidden="true" /> Focal node</span>
                </div>
              </div>

              <aside className="dna-inspector" aria-live="polite">
                <div className="dna-inspector__head">
                  <span>{activeEdge ? 'Relationship detail' : 'Node inspector'}</span>
                  <span className={`dna-inspector__badge${activeEdge ? (activeEdge.match_type === 'exact' ? ' dna-inspector__badge--exact' : ' dna-inspector__badge--pattern') : ''}`}>
                    {activeEdge ? activeEdge.match_type : 'Real DB'}
                  </span>
                </div>
                <div className="dna-inspector__body" ref={inspectorBodyRef}>
                  {activeEdge ? (
                    <>
                      <span className="dna-inspector__id">SCORE: +{activeEdge.match_score} PTS · {activeEdge.match_type.toUpperCase()}</span>
                      <h3 className="dna-inspector__title">{activeEdge.shared_attributes[0] ?? 'Shared signal'}</h3>
                      <p className="dna-inspector__summary">{activeEdge.explanation}</p>
                      <div className="dna-score-table">
                        {activeEdge.score_breakdown.map((row) => (
                          <div className="dna-score-row" key={row.label}><span>{row.label}</span><strong>+{row.points} pts</strong></div>
                        ))}
                      </div>
                    </>
                  ) : selectedNode ? (
                    <>
                      <span className="dna-inspector__id">{selectedNode.code} · {selectedNode.id.startsWith('analysis:') ? 'PRIVATE ANALYSIS' : selectedNode.type === 'identifier' ? 'SHARED IDENTIFIER' : 'REVIEWED REPORT'}</span>
                      <h3 className="dna-inspector__title">{selectedNode.label}</h3>
                      {selectedNode.type !== 'identifier' && (
                        <>
                          <dl className="dna-inspector__meta-grid">
                            <div><dt>Category</dt><dd>{selectedNode.category ?? '—'}</dd></div>
                            <div><dt>Source</dt><dd>{selectedNode.platform ?? '—'}</dd></div>
                            <div><dt>Language</dt><dd>{selectedNode.language ?? '—'}</dd></div>
                            <div><dt>Date</dt><dd>{selectedNode.date ?? '—'}</dd></div>
                          </dl>
                          {selectedNode.id !== network?.focus_id && !selectedNode.id.startsWith('id:') && (
                            <button type="button" className="dna-quiet-link" style={{ background: 'transparent', borderTop: 0, borderLeft: 0, borderRight: 0, cursor: 'pointer' }} onClick={() => setFocusId(selectedNode.id)}>
                              Focus graph on this node <ArrowRight size={14} aria-hidden="true" />
                            </button>
                          )}
                        </>
                      )}
                      {nodeEdges.length > 0 && (
                        <div className="dna-inspector__group">
                          <span className="dna-inspector__label">Connections ({nodeEdges.length})</span>
                          <div className="dna-link-list">
                            {nodeEdges.map((edge) => {
                              const otherId = edge.source === selectedNode.id ? edge.target : edge.source
                              const other = nodeMap.get(otherId)
                              return (
                                <button key={edge.id} type="button" className={`dna-link-item${edge.match_type === 'exact' ? ' dna-link-item--exact' : ''}`} onClick={() => setSelectedEdgeId(edge.id)}>
                                  <span className="dna-link-item__top"><span>{other ? shortText(other.label, 24) : otherId}</span><span className="dna-link-item__type">+{edge.match_score}</span></span>
                                  <p>{edge.shared_attributes.slice(0, 2).join(', ')}</p>
                                </button>
                              )
                            })}
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    <p className="dna-inspector__summary">Scam DNA intelligence will grow as eligible community reports are submitted. Click any node or edge once relationships appear.</p>
                  )}
                  <p className="dna-inspector__caveat">
                    Similarity does not establish that two incidents share the same criminal or organization.
                  </p>
                </div>
              </aside>
            </div>
          </section>

          {/* 3. Pipeline */}
          <section className="dna-section" aria-labelledby="dna-workflow-heading">
            <div className="dna-section__index"><span>01</span><span>HOW IT WORKS</span></div>
            <h2 id="dna-workflow-heading" className="dna-section__heading">From real input to <em>explained links.</em></h2>
            <div className="dna-pipeline">
              <div className="dna-pipeline__track" aria-hidden="true"><div className="dna-pipeline__fill" /></div>
              {WORKFLOW_STEPS.map(([num, title, body]) => (
                <article className="dna-step" key={num}><span className="dna-step__num">{num}</span><h3>{title}</h3><p>{body}</p></article>
              ))}
            </div>
          </section>

          {/* 4. Signals */}
          <section className="dna-section" aria-labelledby="dna-match-heading">
            <div className="dna-section__index"><span>02</span><span>MATCH EXPLANATION</span></div>
            <h2 id="dna-match-heading" className="dna-section__heading">Exact matches vs. <em>similar patterns.</em></h2>
            <div className="dna-compare-grid">
              <div className="dna-compare-col dna-compare-col--exact">
                <div className="dna-compare-col__head"><h3>Exact identifier matches</h3><span>Stronger signal</span></div>
                {EXACT_SIGNALS.map(({ icon: Icon, title, body }) => (
                  <article className="dna-signal-row" key={title}><Icon size={18} aria-hidden="true" /><div><strong>{title}</strong><p>{body}</p></div></article>
                ))}
              </div>
              <div className="dna-compare-col">
                <div className="dna-compare-col__head"><h3>Approximate similarities</h3><span>Context only</span></div>
                {PATTERN_SIGNALS.map(({ icon: Icon, title, body }) => (
                  <article className="dna-signal-row" key={title}><Icon size={18} aria-hidden="true" /><div><strong>{title}</strong><p>{body}</p></div></article>
                ))}
              </div>
            </div>
          </section>

          {/* 5. Approved Genuine Archive */}
          <section className="dna-section" id="dna-archive" aria-labelledby="dna-archive-heading">
            <div className="dna-section__index"><span>03</span><span>APPROVED PUBLIC ARCHIVE</span></div>
            <div className="dna-archive-head">
              <div>
                <h2 id="dna-archive-heading" className="dna-section__heading">Reviewed community <em>incidents.</em></h2>
                <p>{archiveNotice || 'Approved genuine community reports returned by GET /api/scam-dna.'}</p>
              </div>
              <span className="dna-archive-status">{archiveLoading ? 'LOADING…' : `${records.length} REVIEWED`}</span>
            </div>
            <div className="dna-archive-controls" style={{ gridTemplateColumns: 'minmax(0, 1fr)' }}>
              <label className="dna-search-box">
                <Search size={16} aria-hidden="true" />
                <span className="sr-only">Search reviewed records</span>
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search approved reports by keyword, domain, phone, or tactic…" />
              </label>
            </div>
            {archiveLoading ? (
              <div className="feature-loading" role="status">Loading approved intelligence…</div>
            ) : archiveError ? (
              <p className="form-feedback form-feedback--error" role="alert">{archiveError}</p>
            ) : visibleRecords.length === 0 ? (
              <div className="dna-archive-empty">
                <FileSearch size={22} aria-hidden="true" />
                <h3>No approved genuine incidents yet</h3>
                <p>Pending community reports stay private until reviewed and approved. Synthetic demo data is excluded.</p>
                <a className="dna-quiet-link" href="/community-reports">Submit a report <ArrowRight size={14} aria-hidden="true" /></a>
              </div>
            ) : (
              <div className="dna-record-list">
                {visibleRecords.map((rec, i) => (
                  <article className="dna-record" key={rec.id}>
                    <header><span>REVIEWED REPORT / {String(i + 1).padStart(2, '0')}</span><span>{rec.date} · {rec.platform}</span></header>
                    <div className="dna-record-main">
                      <div><h2>{rec.title}</h2><p>{rec.summary}</p><div className="record-meta"><span>{rec.scam_type}</span><span>{rec.category}</span><span>{rec.language}</span></div></div>
                      <aside><span>EXTRACTED INDICATORS</span>{rec.indicators.map((ind) => <code key={ind}>{ind}</code>)}</aside>
                    </div>
                  </article>
                ))}
              </div>
            )}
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
