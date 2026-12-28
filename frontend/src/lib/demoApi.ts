import { apiBaseUrl } from './api'

export interface DemoUser {
  username: string
  display_name: string
}

export interface DemoSessionResponse {
  user: DemoUser | null
  demo_mode: boolean
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${apiBaseUrl}${path}`, {
    ...init,
    credentials: 'include',
    headers: { ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...init.headers },
  })
  const body = await response.json().catch(() => ({})) as { detail?: string }
  if (!response.ok) throw new Error(body.detail ?? `Request failed (${response.status})`)
  return body as T
}

export function getDemoSession(signal?: AbortSignal) {
  return request<DemoSessionResponse>('/api/demo/session', { signal })
}

export function loginDemo(username: string, password: string) {
  return request<{ user: DemoUser; demo_mode: boolean }>('/api/demo/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  })
}

export function logoutDemo() {
  return request<{ logged_out: boolean }>('/api/demo/logout', { method: 'POST' })
}

export function getDemoDashboard(signal?: AbortSignal) {
  return request<{
    demo_mode: boolean
    data_notice: string
    profile: { username: string }
    overview: { analysis_count: number; submitted_report_count: number; saved_count: number }
    analyses: Array<{ id: string; type: string; label: string; status: string; created_at: string }>
    reports: Array<{ id: string; title: string; status: string; created_at: string }>
    saved: string[]
    activity: string[]
  }>('/api/demo/dashboard', { signal })
}

export function getScamDna(signal?: AbortSignal) {
  return request<{
    demo_mode: boolean
    contains_demo_data?: boolean
    notice: string
    records: Array<{
      id: string; title: string; date: string; review_status: 'reviewed'; category: string; scam_type: string; platform: string
      language: string; summary: string; indicators: string[]; tactics: string[]; is_demo?: boolean
      similarity: Array<{ incident_id: string; exact_matches: string[]; pattern_matches: string[]; caveat: string }>
    }>
  }>('/api/scam-dna', { signal })
}

export interface ScamDnaGraphNode {
  id: string
  code: string
  type: 'new_report' | 'historical_report' | 'demo_incident' | 'identifier'
  label: string
  category?: string
  platform?: string
  district?: string
  date?: string
  language?: string
  target_audience?: string
  impersonation_type?: string | null
  tactics?: string[]
  is_demo: boolean
  summary?: string
  attribute?: 'phone' | 'domain' | 'email' | 'payment_id'
  display_type?: string
}

export interface ScamDnaGraphEdge {
  id: string
  source: string
  target: string
  match_type: 'exact' | 'similarity'
  match_score: number
  shared_attributes: string[]
  score_breakdown: Array<{ label: string; points: number }>
  explanation: string
}

export interface ScamDnaGraphResponse {
  dataset: 'genuine' | 'demo'
  contains_demo_data: boolean
  focus_id: string | null
  report_id?: string
  target_is_private?: boolean
  target_status?: string
  dna: {
    category: string
    language: string
    target_audience: string
    impersonation_type: string | null
    manipulation_tactics: string[]
    extracted_indicators: Record<string, unknown>
  } | null
  nodes: ScamDnaGraphNode[]
  edges: ScamDnaGraphEdge[]
  comparisons: Array<{
    candidate_id: string
    candidate_code: string
    candidate_title: string
    candidate_is_demo: boolean
    exact_score: number
    similarity_score: number
    has_exact_match: boolean
    has_similarity_match: boolean
    connected: boolean
  }>
  summary: {
    total_candidates_checked: number
    connected_reports: number
    identifier_nodes: number
    exact_edges: number
    similarity_edges: number
  }
  notice: string
  disclaimer: string
}

export interface DemoIncidentSummary {
  id: string
  is_demo: boolean
  title: string
  scam_type: string
  category: string
  platform: string
  district: string
  date: string
  language: string
  summary: string
}

export function getDemoIncidents(signal?: AbortSignal) {
  return request<{
    dataset: 'demo'
    contains_demo_data: boolean
    notice: string
    incidents: DemoIncidentSummary[]
  }>('/api/scam-dna/demo-incidents', { signal })
}

export function getDemoGraph(focusId?: string, signal?: AbortSignal) {
  const qs = focusId ? `?focus_id=${encodeURIComponent(focusId)}` : ''
  return request<ScamDnaGraphResponse>(`/api/scam-dna/demo-graph${qs}`, { signal })
}

export function getReportDnaGraph(reportId: string, dataset: 'genuine' | 'demo', signal?: AbortSignal) {
  return request<ScamDnaGraphResponse>(
    `/api/scam-dna/graph/${encodeURIComponent(reportId)}?dataset=${dataset}`,
    { signal },
  )
}

export interface ScamDnaMatchItem {
  candidate_id: string
  candidate_code: string
  candidate_title: string
  candidate_is_demo: boolean
  exact_matches: Array<{
    attribute: string
    label: string
    value: string
    score_contribution: number
    explanation: string
  }>
  exact_score: number
  similarity_matches: Array<{
    attribute: string
    label: string
    value: unknown
    score_contribution: number
    explanation: string
  }>
  similarity_score: number
  has_exact_match: boolean
  has_similarity_match: boolean
  connected: boolean
  caveat: string
}

export interface ScamDnaAnalyzeResponse {
  input_type: 'url' | 'qr' | 'payment_screenshot'
  has_extractable_evidence: boolean
  extracted_dna: {
    category: string
    language: string
    target_audience: string
    impersonation_type: string | null
    manipulation_tactics: string[]
    phones: string[]
    domains: string[]
    emails: string[]
    payment_ids: string[]
    payment_methods: string[]
  }
  risk: {
    level: 'none' | 'low' | 'medium' | 'high' | 'critical'
    label: string
    headline: string
    explanation: string
    reasons?: string[]
    unique_exact_identifiers: string[]
    unique_exact_types: string[]
    matched_incident_count: number
    exact_match_incident_count: number
    similarity_only_incident_count: number
    uses_synthetic_samples: boolean
  }
  pool_counts: {
    genuine_reviewed_checked: number
    synthetic_samples_checked: number
  }
  matches: ScamDnaMatchItem[]
  graph: {
    nodes: ScamDnaGraphNode[]
    edges: ScamDnaGraphEdge[]
    summary: ScamDnaGraphResponse['summary']
    disclaimer: string
  }
  notice: string
}

export function analyzeAgainstScamDna(
  input: {
    input_type: 'url' | 'qr' | 'payment_screenshot'
    content: string
    scam_type?: string
    include_demo?: boolean
  },
  signal?: AbortSignal,
) {
  return request<ScamDnaAnalyzeResponse>('/api/scam-dna/analyze-check', {
    method: 'POST',
    body: JSON.stringify(input),
    signal,
  })
}

export interface RealUrlAnalysis {
  normalized_url: string
  hostname: string
  final_url: string
  final_hostname: string
  scheme: string
  resolved_ips: string[]
  inspection_status: string
  inspection_error: string | null
  http_status: number | null
  content_type: string | null
  page_title: string | null
  tls_valid: boolean | null
  redirects: string[]
  redirect_hops?: Array<{ from: string; to: string; destination_hostname?: string; status_code: number; classification: string }>
  destination_hostnames?: string[]
  rdap_domain?: {
    status: string
    domain?: string
    registration_date?: string | null
    expiration_date?: string | null
    domain_age_days?: number | null
    registrar?: string | null
    detail?: string
  }
  hosting_info?: {
    status: string
    ip?: string
    reverse_dns?: string | null
    network_name?: string | null
    country?: string | null
    cidr_or_handle?: string | null
    owner?: string | null
    detail?: string
  }
  tls_details?: {
    issuer?: string | null
    subject_cn?: string | null
    not_before?: string | null
    not_after?: string | null
    san_count?: number
  } | null
  signals: Array<{ severity: string; code: string; message: string }>
  threat_intel: {
    any_configured: boolean
    threat_detected: boolean
    checks: Array<{ provider: string; status: string; detail?: string; threats?: string[] }>
  }
  risk_level: string
  assessment_category?: string
  assessment_summary?: string
  detection_confidence?: string
  checks_unavailable?: string[]
  reputation_coverage?: {
    external_feeds_configured: boolean
    external_feeds_status: string
    note: string
  }
  recommendations: string[]
  visual_analytics?: {
    risk_index: number | null
    risk_index_label: string
    signal_bars: Array<{ label: string; value: number | null; status?: string; detail: string }>
    radar_axes: Array<{ axis: string; value: number }>
  }
  safety_note: string
}

export interface RealOcrAnalysis {
  ocr_status: 'completed' | 'low_confidence' | 'unavailable' | 'error'
  ocr_engine: string | null
  ocr_confidence?: number | null
  extracted_text: string
  fields: {
    provider: string | null
    amounts: string[]
    transaction_ids: string[]
    dates: string[]
    times: string[]
    phones: string[]
    senders?: string[]
    recipients?: string[]
    visible_status: string[]
    inconsistencies: string[]
    field_completeness_pct?: number
    present_fields_count?: number
    total_expected_fields?: number
  } | null
  error: string | null
  verification_warning: string
}

export interface BillingStatus {
  username: string
  plan: 'free' | 'premium_monthly' | 'premium_yearly'
  plan_name: string
  is_premium: boolean
  subscription_status: 'inactive' | 'pending' | 'active' | 'expired' | 'cancelled' | 'failed'
  expires_at: string | null
  monthly_scan_limit: number | null
  scans_remaining: number | null
  timezone: string
}

export interface BillingPlan {
  id: 'free' | 'premium_monthly' | 'premium_yearly'
  name: string
  amount_npr: number
  currency: string
  interval: 'month' | 'year'
  monthly_scan_limit: number | null
  monthly_equivalent_npr?: number
  annual_savings_npr?: number
  recommended?: boolean
  features: string[]
}

export interface BillingProviderInfo {
  provider: 'esewa' | 'khalti'
  label: string
  configured: boolean
  note: string
}

export interface BillingPlansResponse {
  currency: string
  timezone: string
  plans: BillingPlan[]
  providers: { esewa: BillingProviderInfo; khalti: BillingProviderInfo }
}

export function getBillingPlans(signal?: AbortSignal) {
  return request<BillingPlansResponse>('/api/billing/plans', { signal })
}

export function getBillingStatus(signal?: AbortSignal) {
  return request<BillingStatus>('/api/billing/status', { signal })
}

export function startBillingCheckout(planType: 'premium_monthly' | 'premium_yearly', provider: 'esewa' | 'khalti', idempotencyKey?: string) {
  return request<{
    subscription_id: string
    payment_reference: string
    provider: 'esewa' | 'khalti'
    status: string
    amount_npr: number
    currency: string
    checkout_url?: string
    method?: 'POST_FORM' | 'REDIRECT'
    form_fields?: Record<string, string>
  }>('/api/billing/checkout', {
    method: 'POST',
    body: JSON.stringify({ plan_type: planType, provider, idempotency_key: idempotencyKey }),
  })
}

export function verifyBillingPayment(body: { provider: 'esewa' | 'khalti'; payment_reference: string; encoded_data?: string; pidx?: string }) {
  return request<{ verified: boolean; already_processed?: boolean; subscription_status: string; billing: BillingStatus }>('/api/billing/verify', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export interface RealAnalysisBundle {
  analysis_id: string | null
  saved_to_history: boolean
  analysis_type: 'url' | 'qr' | 'payment_screenshot'
  risk_level: string
  billing?: BillingStatus
  risk_breakdown?: {
    final_risk_level: string
    base_risk_level: string
    scam_dna_risk_level: string
    scam_dna_match_basis: string
    formula_explanation: string
  }
  extracted_indicators: {
    phones: string[]
    domains: string[]
    emails: string[]
    payment_ids: string[]
    payment_methods: string[]
    tactics: string[]
  }
  scam_dna: {
    status: 'completed' | 'unavailable' | 'incomplete'
    error: string | null
    risk: ScamDnaAnalyzeResponse['risk'] | null
    pool_counts: { reviewed_reports_checked: number; own_analyses_checked: number }
    matches: ScamDnaMatchItem[]
    graph: {
      nodes: ScamDnaGraphNode[]
      edges: ScamDnaGraphEdge[]
      summary: ScamDnaGraphResponse['summary']
    }
  }
  url_analysis?: RealUrlAnalysis
  qr_analysis?: {
    payload: string
    payload_type: string
    url_analysis: RealUrlAnalysis | null
    note: string
  }
  ocr_analysis?: RealOcrAnalysis
  duplicate_txn_refs?: string[]
  visual_analytics?: {
    risk_index: number | null
    risk_index_label: string
    signal_bars: Array<{ label: string; value: number | null; status?: string; detail: string }>
    radar_axes?: Array<{ axis: string; value: number }>
    indicator_categories?: Array<{ label: string; count: number }>
    ocr_confidence?: number | null
    field_completeness_pct?: number
  }
}

export interface SavedAnalysisSummary {
  id: string
  analysis_type: string
  input_summary: string
  risk_level: string
  status: string
  created_at: string
}

export function getMyAnalyses(limit = 6, offset = 0, signal?: AbortSignal) {
  return request<{ analyses: SavedAnalysisSummary[]; total: number }>(
    `/api/analyses/my?limit=${limit}&offset=${offset}`,
    { signal },
  )
}

export function analyzeUrlReal(url: string, signal?: AbortSignal) {
  return request<RealAnalysisBundle>('/api/analyze/url', {
    method: 'POST',
    body: JSON.stringify({ url }),
    signal,
  })
}

export async function analyzeQrReal(file: File | null, decodedPayload: string): Promise<RealAnalysisBundle> {
  const form = new FormData()
  if (file) form.append('file', file)
  form.append('decoded_payload', decodedPayload)
  const response = await fetch(`${apiBaseUrl}/api/analyze/qr`, {
    method: 'POST',
    credentials: 'include',
    body: form,
  })
  const body = await response.json().catch(() => ({})) as { detail?: string }
  if (!response.ok) throw new Error(body.detail ?? `Request failed (${response.status})`)
  return body as RealAnalysisBundle
}

export async function analyzePaymentScreenshotReal(file: File): Promise<RealAnalysisBundle> {
  const form = new FormData()
  form.append('file', file)
  const response = await fetch(`${apiBaseUrl}/api/analyze/payment-screenshot`, {
    method: 'POST',
    credentials: 'include',
    body: form,
  })
  const body = await response.json().catch(() => ({})) as { detail?: string }
  if (!response.ok) throw new Error(body.detail ?? `Request failed (${response.status})`)
  return body as RealAnalysisBundle
}

export function getRealScamDnaNetwork(focusId?: string, signal?: AbortSignal) {
  const qs = focusId ? `?focus_id=${encodeURIComponent(focusId)}` : ''
  return request<ScamDnaGraphResponse & { counts: { reviewed_reports: number; own_analyses: number } }>(
    `/api/scam-dna/network${qs}`,
    { signal },
  )
}

export function getPublicReviewedReports(
  limit = 20,
  offset = 0,
  signal?: AbortSignal,
  category = 'all',
  q = '',
) {
  const qs = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
    category,
    q,
  })
  return request<{
    reports: CommunityReport[]
    total: number
    has_more: boolean
    notice: string
  }>(`/api/community/reports/public?${qs.toString()}`, { signal })
}

export interface CommunityStats {
  total_reports: number
  total_helpful: number
  total_comments: number
  categories: Array<{ name: string; count: number }>
}

export function getCommunityStats(signal?: AbortSignal) {
  return request<CommunityStats>('/api/community/stats', { signal })
}

export function toggleHelpfulReaction(reportId: string) {
  return request<{ report_id: string; helpful_count: number; user_reacted: boolean }>(
    `/api/community/reports/${encodeURIComponent(reportId)}/react`,
    { method: 'POST' },
  )
}

export interface CommunityCommentItem {
  id: string
  author_alias: string
  author_initials: string
  body: string
  can_delete?: boolean
  created_at: string
}

export function getReportComments(reportId: string, signal?: AbortSignal) {
  return request<{ comments: CommunityCommentItem[] }>(
    `/api/community/reports/${encodeURIComponent(reportId)}/comments`,
    { signal },
  )
}

export function addReportComment(reportId: string, body: string) {
  return request<{ comment: CommunityCommentItem; comment_count: number }>(
    `/api/community/reports/${encodeURIComponent(reportId)}/comments`,
    { method: 'POST', body: JSON.stringify({ body }) },
  )
}

export function deleteReportComment(reportId: string, commentId: string) {
  return request<{ deleted: boolean; comment_id: string; comment_count: number }>(
    `/api/community/reports/${encodeURIComponent(reportId)}/comments/${encodeURIComponent(commentId)}`,
    { method: 'DELETE' },
  )
}

export function deleteCommunityReport(reportId: string) {
  return request<{ deleted: boolean; report_id: string }>(
    `/api/community/reports/${encodeURIComponent(reportId)}`,
    { method: 'DELETE' },
  )
}

export function flagCommunityReport(reportId: string, reason: string) {
  return request<{ report_id: string; flagged: boolean; message: string }>(
    `/api/community/reports/${encodeURIComponent(reportId)}/flag`,
    { method: 'POST', body: JSON.stringify({ reason }) },
  )
}

export async function submitCommunityReportWithEvidence(formData: FormData) {
  const response = await fetch(`${apiBaseUrl}/api/community/reports/with-evidence`, {
    method: 'POST',
    credentials: 'include',
    body: formData,
  })
  const body = await response.json().catch(() => ({})) as { detail?: string }
  if (!response.ok) throw new Error(body.detail ?? `Request failed (${response.status})`)
  return body as {
    report: CommunityReport
    dna_summary?: { category: string; connected_reports: number; exact_edges: number }
    message: string
  }
}

export interface CommunityAttachment {
  filename: string
  display_name: string
  content_type: string
  size_bytes: number
  preview_url: string
}

export interface CommunityReport {
  id: string
  title: string
  scam_type: string
  platform: string
  district: string
  incident_date?: string
  description: string
  suspicious_message?: string
  additional_context?: string
  suspicious_identifiers?: {
    urls: string[]
    phones: string[]
    emails: string[]
    payment_ids: string[]
  }
  status: 'published' | 'pending' | 'reviewed' | 'rejected'
  verification_label?: string
  reporter_alias?: string
  reporter_initials?: string
  is_owner?: boolean
  evidence_count?: number
  attachments?: CommunityAttachment[]
  helpful_count?: number
  comment_count?: number
  user_reacted?: boolean
  flag_count?: number
  created_at: string
}

export function getCommunityReports(signal?: AbortSignal) {
  return request<{ demo_mode: boolean; notice: string; reports: CommunityReport[] }>('/api/community/reports', { signal })
}

export function getMyCommunityReports(limit = 50, offset = 0, signal?: AbortSignal) {
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset) })
  return request<{
    reports: CommunityReport[]
    total: number
    limit: number
    offset: number
    has_more: boolean
    notice: string
  }>(`/api/community/reports/my?${params.toString()}`, { signal })
}

export function submitCommunityReport(input: Omit<CommunityReport, 'id' | 'status' | 'created_at'>) {
  return request<{ report: CommunityReport; message: string }>('/api/community/reports', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}
