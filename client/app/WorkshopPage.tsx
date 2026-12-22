import { workshopGameUrl } from '../workshop-game/bootstrap'
import { browserApiFetch } from '../services/browser-api'
import { t as translateMessage } from '../../shared/i18n'
import { CardTakedownButton } from './workshop/CardTakedownButton'
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { useLocale, useCurrentLocale } from '../contexts/LocaleContext'
import { AiCardDesigner } from './workshop/AiCardDesigner'
import type { PlaytestSource } from '../services/llm/generation/request'
import { bindSandboxPlaytest, type SandboxPlaytest } from './workshop/sandbox-playtest'
import { ProposeModal } from './workshop/ProposeModal'
import { BrandMark } from '../components/common/BrandMark'
import { LocaleSwitcher } from '../components/common/LocaleSwitcher'
import { SiteCommunityLinks } from '../components/common/SiteCommunityLinks'
import { ResourceText } from '../components/common/ResourceText'
import { Section } from '../components/common/Section'
import { EmptyState } from '../components/common/EmptyState'
import { CLASSIC_EDITION_ENABLED, type CardEdition } from '../../shared/contract/card-edition'
import { resolveCardArtUrl } from '../../shared/utils/card-art-url'
import { API_BASE } from '../config'
import { refreshPrStatus, extractPrNumber } from '../services/workshop-pr'
import { prefetchLocalSandboxEngine } from '../local-sandbox/opaque-worker'
import { buildLocalGameConfig, parseLocalSandboxStatus, stashLocalSandboxConfig, toLocalCard, type LocalSandboxStatus } from '../local-sandbox/workshop-launch'
import type { LocalCardInput } from '../local-sandbox/protocol'
import { randomUuid } from '../utils/uuid'
import { CardEditionSetup } from './CardEditionSetup'
import { classicDeckPoolNotice, classicPoolMessage, toggleClassicDeck, useClassicDeckPool } from './classic-card-setup'
import { revisedDeckPoolNotice, useRevisedDeckPool } from './revised-deck-setup'
import {
  DEFAULT_SANDBOX_SETTINGS,
  SANDBOX_PLAYER_COUNTS,
  buildWorkshopUrl,
  getWorkshopCardIdFromSearch,
  getWorkshopPrActionState,
  getWorkshopViewFromSearch,
  hasZhLocale,
  readSandboxStartResponse,
  requestCardList,
  requestCommunityCards,
  requestSandboxData,
  type SandboxDataResult,
  type SandboxSettings,
  type WorkshopApiFetch,
  type WorkshopCard,
} from './workshop/workshop-page-model'

const workshopBadge = (
  card: { review_status: WorkshopCard['review_status']; live: boolean },
): { cls: string; key: string } =>
  card.review_status === 'approved'
    ? (card.live
        ? { cls: 'ws-badge-live', key: 'platform.reviewLive' }
        : { cls: 'ws-badge-approved', key: 'platform.reviewApproved' })
    : card.review_status === 'in_review'
      ? { cls: 'ws-badge-in-review', key: 'platform.reviewInReview' }
      : card.review_status === 'stale'
        ? { cls: 'ws-badge-stale', key: 'platform.reviewStale' }
        : card.review_status === 'merged'
          ? { cls: 'ws-badge-merged', key: 'platform.reviewMerged' }
          : { cls: 'ws-badge-draft', key: 'platform.draft' }

type CardVersion = {
  id: string
  version_number: number
  card_json: Record<string, unknown>
  effect_code: string | null
  art_url: string | null
  created_at: number
}

type Comment = {
  id: string
  body: string
  author_name: string
  created_at: number
}

type View = 'home' | 'sandbox' | 'editor' | 'detail'

type SectionRequest = { apiFetch: WorkshopApiFetch; owner: unknown; key: string }

const isSettled = (settled: SectionRequest | null, request: SectionRequest) =>
  settled !== null && settled.apiFetch === request.apiFetch && settled.owner === request.owner && settled.key === request.key

function sandboxVariantLabels(
  settings: SandboxSettings,
  t: (key: string, params?: Record<string, string | number>) => string,
): string[] {
  const labels: string[] = []
  if (settings.enable_through_the_seasons) labels.push(t('platform.sandboxVariantThroughTheSeasons'))
  if (settings.enable_farmers_of_the_moor) labels.push(t('platform.sandboxVariantFarmersOfTheMoor'))
  if (settings.enable_snake_opening) labels.push(t('platform.sandboxVariantSnakeOpening'))
  return labels
}

function CardTile({ card, onSelect, onLike, mine, t }: {
  card: WorkshopCard
  onSelect: (c: WorkshopCard) => void
  onLike: (id: string) => void
  mine?: boolean
  t: (key: string, params?: Record<string, string | number>) => string
}) {
  const prNum = extractPrNumber(card.github_pr_url)
  const prMerged = card.github_pr_status === 'merged'
  return (
    <div className="ws-card-tile" style={{ position: 'relative' }} onClick={() => onSelect(card)}>
      {card.github_pr_url && (
        <a
          href={card.github_pr_url}
          target="_blank"
          rel="noreferrer"
          onClick={e => e.stopPropagation()}
          title={prMerged ? `PR #${prNum} merged` : `PR #${prNum} on GitHub`}
          style={{
            position: 'absolute', top: 4, right: 4, fontSize: '0.75em',
            padding: '2px 6px', background: prMerged ? '#2da44e' : '#0969da',
            color: '#fff', borderRadius: 3, textDecoration: 'none', zIndex: 2,
          }}
        >
          PR {prMerged ? '✓' : (prNum ? `#${prNum}` : '')}
        </a>
      )}
      {card.art_url && (
        <img className="ws-card-art-thumb" src={resolveCardArtUrl(card.art_url, API_BASE)} alt={card.name} />
      )}
      <div className="ws-card-tile-body">
        <div className="ws-card-tile-name">{card.name}</div>
        <div className="ws-card-tile-meta">
          <span className="ws-badge">{card.card_type === 'minor' ? t('platform.minor') : t('platform.occupation')}</span>
          {!!card.featured && <span className="ws-badge ws-badge-featured">{t('platform.featuredBadge')}</span>}
          {mine && <span className={`ws-badge ${workshopBadge(card).cls}`}>{t(workshopBadge(card).key)}</span>}
          <span className="ws-author">{t('platform.by', { name: card.author_name })}</span>
        </div>
        <div className="ws-card-desc">
          <ResourceText text={card.description.slice(0, 80) + (card.description.length > 80 ? '…' : '')} />
        </div>
      </div>
      <div className="ws-card-tile-footer">
        <button
          type="button"
          className={`ws-like-btn${card.liked_by_me ? ' liked' : ''}`}
          onClick={e => { e.stopPropagation(); onLike(card.id) }}
          title={t('platform.likeBtn')}
        >
          ♥ {card.like_count}
        </button>
      </div>
    </div>
  )
}

function CardSourceViewer({ card, t }: { card: WorkshopCard; t: (key: string, params?: Record<string, string | number>) => string }) {
  const effectCode = card.effect_code
  if (!effectCode) return null
  return (
    <div className="ws-detail-section">
      <h3>{t('platform.cardCode')}</h3>
      <pre className="ws-code">{effectCode}</pre>
      <p className="ws-code-note">{t('platform.codeNote')}</p>
    </div>
  )
}

export function CardDetailPrSection({
  card,
  currentUserId,
  apiFetch,
  reloadCard,
}: {
  card: WorkshopCard
  currentUserId: string | undefined
  apiFetch: (path: string, init?: RequestInit) => Promise<Response>
  reloadCard: () => void
}) {
  const locale = useCurrentLocale()
  const [modalOpen, setModalOpen] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [refreshError, setRefreshError] = useState<string | null>(null)
  const [publishing, setPublishing] = useState(false)
  const [publishError, setPublishError] = useState<string | null>(null)
  const [workspaceState, setWorkspaceState] = useState<{
    cardId: string
    ready: boolean
    revision: number | null
    reviewStatus: WorkshopCard['review_status'] | null
    live: boolean | null
  } | null>(null)
  const isAuthor = !!currentUserId && card.author_id === currentUserId
  const [workspaceRequest, setWorkspaceRequest] = useState({ apiFetch, cardId: card.id, live: card.live, reviewStatus: card.review_status, isAuthor })
  if (workspaceRequest.apiFetch !== apiFetch || workspaceRequest.cardId !== card.id || workspaceRequest.live !== card.live
    || workspaceRequest.reviewStatus !== card.review_status || workspaceRequest.isAuthor !== isAuthor) {
    setWorkspaceRequest({ apiFetch, cardId: card.id, live: card.live, reviewStatus: card.review_status, isAuthor })
    setWorkspaceState(null)
    setPublishError(null)
  }

  useEffect(() => {
    let cancelled = false
    if (!isAuthor) return
    void apiFetch(`/api/workshop/cards/${card.id}/workspace`)
      .then(response => response.json())
      .then(payload => {
        if (!cancelled) {
          const workspace = payload.workspace as Record<string, unknown> | undefined
          setWorkspaceState({
            cardId: card.id,
            ready: payload.ok === true && payload.readiness?.ready === true,
            revision: Number.isInteger(workspace?.revision) ? workspace!.revision as number : null,
            reviewStatus: typeof workspace?.reviewStatus === 'string'
              ? workspace.reviewStatus as WorkshopCard['review_status']
              : null,
            live: typeof workspace?.live === 'boolean' ? workspace.live : null,
          })
        }
      })
      .catch(() => {
        if (!cancelled) {
          setWorkspaceState({
            cardId: card.id,
            ready: false,
            revision: null,
            reviewStatus: null,
            live: null,
          })
        }
      })
    return () => {
      cancelled = true
    }
  }, [apiFetch, card.id, card.live, card.review_status, isAuthor])

  const action = getWorkshopPrActionState({
    enabled: true,
    isAuthor,
    reviewStatus: card.review_status,
    githubPrUrl: card.github_pr_url,
    githubPrStatus: card.github_pr_status,
    handoffReady: workspaceState?.cardId === card.id && workspaceState.ready,
    localesComplete: hasZhLocale(card.card_json),
  }, locale)
  if (!action.visible) return null
  const currentWorkspace = workspaceState?.cardId === card.id ? workspaceState : null
  const canPublish = isAuthor
    && card.review_status === 'approved'
    && !card.live
    && currentWorkspace?.reviewStatus === 'approved'
    && currentWorkspace.live === false
    && currentWorkspace.revision !== null

  async function onRefresh() {
    setRefreshing(true)
    setRefreshError(null)
    try {
      const resp = await refreshPrStatus(card.id)
      if (!resp.ok) {
        setRefreshError(resp.code ?? resp.error ?? 'refresh_failed')
      }
      reloadCard()
    } finally {
      setRefreshing(false)
    }
  }

  async function onPublish() {
    if (!canPublish || currentWorkspace.revision === null) return
    setPublishing(true)
    setPublishError(null)
    try {
      const response = await apiFetch(`/api/workshop/cards/${card.id}/publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ baseRevision: currentWorkspace.revision }),
      })
      const payload = await response.json() as {
        ok?: boolean
        error?: string
        code?: string
        workspace?: { revision?: number; reviewStatus?: WorkshopCard['review_status']; live?: boolean }
        current?: { revision?: number; reviewStatus?: WorkshopCard['review_status']; live?: boolean }
      }
      if (!response.ok || payload.ok !== true) {
        const latest = payload.current
        if (latest) {
          setWorkspaceState(previous => ({
            cardId: card.id,
            ready: previous?.ready ?? false,
            revision: Number.isInteger(latest.revision) ? latest.revision! : null,
            reviewStatus: latest.reviewStatus ?? null,
            live: typeof latest.live === 'boolean' ? latest.live : null,
          }))
        }
        setPublishError(payload.error ?? payload.code ?? translateMessage(locale, "ui.copy.client_app_WorkshopPage_tsx.publishing_failed_16b169", { value0: response.status }))
        reloadCard()
        return
      }
      setWorkspaceState(previous => previous
        ? {
            ...previous,
            revision: Number.isInteger(payload.workspace?.revision)
              ? payload.workspace!.revision!
              : previous.revision,
            reviewStatus: payload.workspace?.reviewStatus ?? previous.reviewStatus,
            live: payload.workspace?.live ?? true,
          }
        : previous)
      reloadCard()
    } catch {
      setPublishError(translateMessage(locale, "ui.copy.client_app_WorkshopPage_tsx.network_error_publishing_failed_9c4bd5"))
      reloadCard()
    } finally {
      setPublishing(false)
    }
  }

  return (
    <div
      style={{
        margin: '12px 0',
        padding: 12,
        border: '1px solid rgba(128,128,128,0.25)',
        borderRadius: 4,
        display: 'flex',
        flexWrap: 'wrap',
        gap: 8,
        alignItems: 'center',
      }}
    >
      <button
        type="button"
        className={action.disabled ? 'btn-secondary ws-btn-sm' : 'btn-primary ws-btn-sm'}
        disabled={action.disabled}
        onClick={() => setModalOpen(true)}
      >
        {action.buttonLabel}
      </button>
      <button type="button" className="btn-secondary ws-btn-sm" onClick={() => setModalOpen(true)}>
        {translateMessage(locale, "ui.copy.client_app_WorkshopPage_tsx.submissions_and_recovery_6deab1")}</button>
      {canPublish && (
        <button
          type="button"
          className="btn-primary ws-btn-sm"
          disabled={publishing}
          onClick={() => { void onPublish() }}
        >
          {publishing ? translateMessage(locale, "ui.copy.client_app_WorkshopPage_tsx.publishing_bb123e") : translateMessage(locale, "ui.copy.client_app_WorkshopPage_tsx.publish_live_bf65ed")}
        </button>
      )}
      {action.secondary && (
        <span style={{ fontSize: '0.9em', opacity: 0.75 }}>{action.secondary}</span>
      )}
      {card.github_pr_url && (
        <>
          <a
            href={card.github_pr_url}
            target="_blank"
            rel="noreferrer"
            style={{ fontSize: '0.9em' }}
            title={translateMessage(locale, "ui.copy.client_app_WorkshopPage_tsx.open_pr_on_github_6f1251")}
          >
            {translateMessage(locale, "ui.copy.client_app_WorkshopPage_tsx.open_7120db")}</a>
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            style={{ background: 'transparent', border: '1px solid rgba(128,128,128,0.3)', borderRadius: 3, cursor: 'pointer', padding: '2px 8px' }}
            title={translateMessage(locale, "ui.copy.client_app_WorkshopPage_tsx.sync_pr_status_from_github_2c8f89")}
          >
            {refreshing ? '⟳ ...' : translateMessage(locale, "ui.copy.client_app_WorkshopPage_tsx.refresh_2d0292")}
          </button>
          {refreshError && (
            <span style={{ color: 'crimson', fontSize: '0.85em' }}>
              {translateMessage(locale, "ui.copy.client_app_WorkshopPage_tsx.refresh_failed_ec7545")}{refreshError}
            </span>
          )}
        </>
      )}
      {publishError && (
        <span role="alert" style={{ color: 'crimson', fontSize: '0.85em' }}>
          {publishError}
        </span>
      )}
      {modalOpen && (
        <ProposeModal
          card={{ id: card.id, card_id: card.card_id, name: card.name, art_url: card.art_url }}
          onClose={() => { setModalOpen(false); reloadCard() }}
          onSuccess={() => reloadCard()}
        />
      )}
    </div>
  )
}

function CardDetail({ card, isLoggedIn, apiFetch, onBack, onEdit, onAddSandbox, isOwner, isUserAdmin, onRefresh, currentUserId, t }: {
  card: WorkshopCard
  isLoggedIn: boolean
  apiFetch: (path: string, init?: RequestInit) => Promise<Response>
  onBack: () => void
  onEdit?: () => void
  onAddSandbox: (id: string) => void
  isOwner?: boolean
  isUserAdmin?: boolean
  onRefresh?: () => void
  currentUserId?: string
  t: (key: string, params?: Record<string, string | number>) => string
}) {
  const locale = useCurrentLocale()
  const [comments, setComments] = useState<Comment[]>([])
  const [newComment, setNewComment] = useState('')
  const [liked, setLiked] = useState(card.liked_by_me)
  const [likeCount, setLikeCount] = useState(card.like_count)
  const [submitting, setSubmitting] = useState(false)
  const [versions, setVersions] = useState<CardVersion[]>([])
  const [showVersions, setShowVersions] = useState(false)
  const [versionsLoading, setVersionsLoading] = useState(false)
  const [versionsError, setVersionsError] = useState<string | null>(null)
  const [isFeatured, setIsFeatured] = useState(!!card.featured)

  useEffect(() => {
    browserApiFetch(`${API_BASE}/api/workshop/cards/${card.id}/comments`)
      .then(r => r.json())
      .then(d => { if (d.ok) setComments(d.comments) })
      .catch(() => {})
  }, [card.id])

  const handleLike = async () => {
    const r = await apiFetch(`/api/workshop/cards/${card.id}/like`, { method: 'POST' })
    const d = await r.json()
    if (d.ok) {
      setLiked(d.liked)
      setLikeCount(c => c + (d.liked ? 1 : -1))
    }
  }

  const handleComment = async () => {
    if (!newComment.trim()) return
    setSubmitting(true)
    const r = await apiFetch(`/api/workshop/cards/${card.id}/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body: newComment }),
    })
    const d = await r.json()
    if (d.ok) {
      setComments(prev => [...prev, { id: d.id, body: newComment, author_name: t('platform.me'), created_at: Date.now() }])
      setNewComment('')
    }
    setSubmitting(false)
  }

  const fetchVersions = async () => {
    if (showVersions) { setShowVersions(false); return }
    setVersionsLoading(true)
    setVersionsError(null)
    setShowVersions(true)
    try {
      const r = await apiFetch(`/api/workshop/cards/${card.id}/versions`)
      const d = await r.json()
      if (d.ok && Array.isArray(d.versions)) {
        setVersions(d.versions)
      } else {
        setVersions([])
        setVersionsError(d.error ?? translateMessage(locale, "ui.copy.client_app_WorkshopPage_tsx.unable_to_load_version_history_08f701"))
      }
    } catch {
      setVersions([])
      setVersionsError(translateMessage(locale, "ui.copy.client_app_WorkshopPage_tsx.network_error_unable_to_load_version_history_7a2a13"))
    } finally {
      setVersionsLoading(false)
    }
  }

  const handleFeatureToggle = async () => {
    const r = await apiFetch(`/api/workshop/cards/${card.id}/feature`, { method: 'POST' })
    const d = await r.json()
    if (d.ok) setIsFeatured(d.featured)
  }

  const cardJson = card.card_json
  const cost = cardJson.cost as Record<string, number> | undefined
  const vp = cardJson.vp as number | undefined

  return (
    <div className="ws-detail">
      <button type="button" className="ws-back-btn" onClick={onBack}>{t('platform.back')}</button>

      <div className="ws-detail-header">
        {card.art_url && <img className="ws-detail-art" src={resolveCardArtUrl(card.art_url, API_BASE)} alt={card.name} />}
        <div className="ws-detail-meta">
          <h2>{card.name}</h2>
          <div className="ws-badges-row">
            <span className="ws-badge">{card.card_type === 'minor' ? t('platform.minor') : t('platform.occupation')}</span>
            <span className={`ws-badge ${workshopBadge(card).cls}`}>{t(workshopBadge(card).key)}</span>
            {!!card.featured && <span className="ws-badge ws-badge-featured">{t('platform.featuredBadge')}</span>}
            <span className="ws-author">{t('platform.by', { name: card.author_name })}</span>
          </div>
          {cost && Object.keys(cost).length > 0 && (
            <div className="ws-detail-cost">
              {t('platform.cost')}：{Object.entries(cost).map(([r, n]) => t('platform.costEntry', { resource: r, count: n })).join(t('platform.costSeparator'))}
            </div>
          )}
          {vp !== undefined && vp > 0 && (
            <div className="ws-detail-vp">{t('platform.vpLabel', { vp })}</div>
          )}
          <p className="ws-detail-desc"><ResourceText text={card.description} /></p>

          <div className="ws-detail-actions">
            <button
              type="button"
              className={`ws-like-btn${liked ? ' liked' : ''}`}
              onClick={handleLike}
            >♥ {likeCount}</button>
            {isOwner && (
              <button type="button" className="btn-secondary ws-btn-sm" onClick={() => onAddSandbox(card.id)}>
                {t('platform.addToSandbox')}
              </button>
            )}
            {onEdit && (
              <button type="button" className="btn-secondary ws-btn-sm" onClick={onEdit}>{t('platform.edit')}</button>
            )}
            {isOwner && (
              <button type="button" className="btn-secondary ws-btn-sm" onClick={fetchVersions}>
                {showVersions ? t('platform.hideVersions') : t('platform.versionHistory')}
              </button>
            )}
            {isUserAdmin && card.live && (
              <button type="button" className={`btn-secondary ws-btn-sm${isFeatured ? ' liked' : ''}`} onClick={handleFeatureToggle}>
                {isFeatured ? t('platform.unfeature') : t('platform.setFeatured')}
              </button>
            )}
            {isUserAdmin && <CardTakedownButton key={card.id} cardId={card.id} apiFetch={apiFetch} t={t} onComplete={onRefresh} />}
          </div>

          <CardDetailPrSection
            card={card}
            currentUserId={currentUserId}
            apiFetch={apiFetch}
            reloadCard={() => onRefresh?.()}
          />
        </div>
      </div>

      {showVersions && (
        <div className="ws-detail-section ws-version-history-panel">
          <h3>{t('platform.versionHistoryCount', { count: versions.length })}</h3>
          {versionsLoading ? (
            <p className="ws-empty">{translateMessage(locale, "ui.copy.client_app_WorkshopPage_tsx.loading_version_history_97c756")}</p>
          ) : versionsError ? (
            <p className="ws-empty ws-version-error">{versionsError}</p>
          ) : versions.length === 0 ? (
            <p className="ws-empty">{t('platform.noVersions')}</p>
          ) : (
            <ul className="ws-versions">
              {versions.map(v => {
                const vJson = v.card_json as Record<string, unknown>
                const vDesc = Array.isArray(vJson.desc) ? (vJson.desc as string[]).join(' / ') : ''
                return (
                  <li key={v.id} className="ws-version-item">
                    <div className="ws-version-header">
                      <span className="ws-version-num">v{v.version_number}</span>
                      <span className="ws-version-date">{new Date(v.created_at).toLocaleString()}</span>
                      <span className="ws-version-name">{vJson.name as string || '—'}</span>
                    </div>
                    {vDesc && <p className="ws-version-desc">{vDesc}</p>}
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}

      {card.effect_code && (
        <CardSourceViewer card={card} t={t} />
      )}

      <div className="ws-detail-section">
        <h3>{t('platform.commentsCount', { count: comments.length })}</h3>
        <ul className="ws-comments">
          {comments.map(c => (
            <li key={c.id} className="ws-comment">
              <span className="ws-comment-author">{c.author_name}</span>
              <span className="ws-comment-body">{c.body}</span>
            </li>
          ))}
        </ul>
        {isLoggedIn && (
          <div className="ws-comment-form">
            <textarea
              value={newComment}
              onChange={e => setNewComment(e.target.value)}
              placeholder={t('platform.commentPlaceholder')}
              rows={2}
            />
            <button type="button" className="btn-primary ws-btn-sm" onClick={handleComment} disabled={submitting}>
              {t('platform.send')}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

function CardEditor({ initial, initialCardId, apiFetch, onCancel, onAddToSandboxAndRestart, sandboxErrors, sandboxPlaytest, sandboxStatus, onCardLoaded }: {
  initial?: WorkshopCard
  initialCardId?: string
  apiFetch: (path: string, init?: RequestInit) => Promise<Response>
  onCancel: () => void
  onAddToSandboxAndRestart?: (cardDbId: string, card: LocalCardInput, source: PlaytestSource) => Promise<boolean>
  t: (key: string, params?: Record<string, string | number>) => string
  sandboxErrors?: string[] | null
  sandboxPlaytest?: SandboxPlaytest | null
  sandboxStatus?: LocalSandboxStatus | null
  onCardLoaded?: (cardDbId: string) => void
}) {
  return (
    <div className="ws-editor ws-editor-ai">
      <AiCardDesigner
        initialCard={initial}
        initialCardId={initialCardId}
        onClose={onCancel}
        onAddToSandboxAndRestart={onAddToSandboxAndRestart}
        sandboxErrors={sandboxErrors}
        sandboxPlaytest={sandboxPlaytest}
        sandboxStatus={sandboxStatus}
        onCardLoaded={onCardLoaded}
        apiFetch={apiFetch}
      />
    </div>
  )
}

function WorkshopSection({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string
  subtitle?: string
  actions?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="ws-section">
      <div className="ws-section-header">
        <div>
          <h2>{title}</h2>
          {subtitle && <p className="ws-section-subtitle">{subtitle}</p>}
        </div>
        {actions && <div className="ws-section-actions">{actions}</div>}
      </div>
      {children}
    </section>
  )
}

function SelectableSandboxCard({
  card,
  selected,
  onToggle,
  t,
}: {
  card: WorkshopCard
  selected: boolean
  onToggle: (id: string) => void
  t: (key: string, params?: Record<string, string | number>) => string
}) {
  return (
    <label className={`ws-select-card${selected ? ' selected' : ''}`}>
      <input
        type="checkbox"
        checked={selected}
        onChange={() => onToggle(card.id)}
      />
      <div className="ws-select-card-body">
        <div className="ws-select-card-name">{card.name}</div>
        <div className="ws-select-card-meta">
          <span className="ws-badge">{card.card_type === 'minor' ? t('platform.minor') : t('platform.occupation')}</span>
          {!!card.featured && <span className="ws-badge ws-badge-featured">{t('platform.featuredBadge')}</span>}
          <span className={`ws-badge ${workshopBadge(card).cls}`}>{t(workshopBadge(card).key)}</span>
          <span className="ws-author">{t('platform.by', { name: card.author_name })}</span>
        </div>
      </div>
    </label>
  )
}

function SandboxResetModal({
  isLoggedIn,
  apiFetch,
  currentCards,
  currentSettings,
  onClose,
  onSave,
  t,
}: {
  isLoggedIn: boolean
  apiFetch: (path: string, init?: RequestInit) => Promise<Response>
  currentCards: WorkshopCard[]
  currentSettings: SandboxSettings
  onClose: () => void
  onSave: (cardIds: string[], settings: SandboxSettings) => Promise<void>
  t: (key: string, params?: Record<string, string | number>) => string
}) {
  const [myCards, setMyCards] = useState<WorkshopCard[]>([])
  const [publishedCards, setPublishedCards] = useState<WorkshopCard[]>([])
  const [selectedIds, setSelectedIds] = useState<string[]>(currentCards.map(card => card.id))
  const [playerCount, setPlayerCount] = useState(currentSettings.player_count)
  const [deckIds, setDeckIds] = useState<string[]>(currentSettings.deck_ids)
  const [cardEdition, setCardEdition] = useState<CardEdition>(currentSettings.card_edition ?? 'revised')
  const [classicDeckIds, setClassicDeckIds] = useState(currentSettings.classic_deck_ids)
  const incompatibilityHintId = useId()
  const isClassic = CLASSIC_EDITION_ENABLED && cardEdition === 'classic'
  const classicPool = useClassicDeckPool(isClassic, { playerCount }, classicDeckIds)
  const [enableThroughTheSeasons, setEnableThroughTheSeasons] = useState(currentSettings.enable_through_the_seasons)
  const [enableFarmersOfTheMoor, setEnableFarmersOfTheMoor] = useState(currentSettings.enable_farmers_of_the_moor)
  const selectedCards = useMemo(() => {
    const byId = new Map([...currentCards, ...publishedCards, ...myCards].map(card => [card.id, card]))
    return selectedIds.flatMap(id => byId.get(id) ?? [])
  }, [currentCards, publishedCards, myCards, selectedIds])
  const revisedPool = useRevisedDeckPool(!isClassic, { playerCount, enableFarmersOfTheMoor, extraCards: selectedCards }, deckIds)
  const revisedPoolNotice = revisedDeckPoolNotice(t, revisedPool)
  const [allowIncompleteFarmersOfTheMoorMinorDeal, setAllowIncompleteFarmersOfTheMoorMinorDeal] = useState(
    currentSettings.allow_incomplete_farmers_of_the_moor_minor_deal,
  )
  const [enableSnakeOpening, setEnableSnakeOpening] = useState(currentSettings.enable_snake_opening)
  const [publishedSearchInput, setPublishedSearchInput] = useState('')
  const [publishedSearch, setPublishedSearch] = useState('')
  const [mineSettled, setMineSettled] = useState<SectionRequest | null>(null)
  const [publishedSettled, setPublishedSettled] = useState<SectionRequest | null>(null)
  const loadingMine = isLoggedIn && !isSettled(mineSettled, { apiFetch, owner: isLoggedIn, key: 'mine' })
  const loadingPublished = !isSettled(publishedSettled, { apiFetch, owner: null, key: publishedSearch })
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')

  const [syncedCards, setSyncedCards] = useState(currentCards)
  if (syncedCards !== currentCards) {
    setSyncedCards(currentCards)
    setSelectedIds(currentCards.map(card => card.id))
  }

  const [syncedSettings, setSyncedSettings] = useState(currentSettings)
  if (syncedSettings !== currentSettings) {
    setSyncedSettings(currentSettings)
    setPlayerCount(currentSettings.player_count)
    setDeckIds(currentSettings.deck_ids)
    setCardEdition(currentSettings.card_edition ?? 'revised')
    setClassicDeckIds(currentSettings.classic_deck_ids)
    setEnableThroughTheSeasons(currentSettings.enable_through_the_seasons)
    setEnableFarmersOfTheMoor(currentSettings.enable_farmers_of_the_moor)
    setAllowIncompleteFarmersOfTheMoorMinorDeal(currentSettings.allow_incomplete_farmers_of_the_moor_minor_deal)
    setEnableSnakeOpening(currentSettings.enable_snake_opening)
  }

  useEffect(() => {
    if (!isLoggedIn) return
    let cancelled = false
    const request = { apiFetch, owner: isLoggedIn, key: 'mine' }
    void (async () => {
      const result = await requestCardList(apiFetch, { scope: 'mine', sort: 'recent', page: '1' })
      if (cancelled) return
      if (result.status === 'loaded') setMyCards(result.cards)
      setMineSettled(request)
    })()
    return () => { cancelled = true }
  }, [apiFetch, isLoggedIn])

  useEffect(() => {
    let cancelled = false
    const request = { apiFetch, owner: null, key: publishedSearch }
    void (async () => {
      const result = await requestCardList(apiFetch, { sort: 'popular', page: '1', search: publishedSearch })
      if (cancelled) return
      if (result.status === 'loaded') setPublishedCards(result.cards)
      setPublishedSettled(request)
    })()
    return () => { cancelled = true }
  }, [apiFetch, publishedSearch])

  const toggleSelected = (cardId: string) => {
    setSelectedIds(prev =>
      prev.includes(cardId)
        ? prev.filter(id => id !== cardId)
        : [...prev, cardId],
    )
  }

  const toggleDeck = (deckId: string) => {
    setDeckIds((prev) => {
      if (!prev.includes(deckId)) return [...prev, deckId]
      return prev.length > 1 ? prev.filter((entry) => entry !== deckId) : prev
    })
  }

  const myCardIds = new Set(myCards.map(card => card.id))
  const selectablePublishedCards = publishedCards.filter(card => !myCardIds.has(card.id))

  const handleSave = async () => {
    setSaving(true)
    setSaveError('')
    try {
      await onSave(selectedIds, {
        player_count: playerCount,
        deck_ids: deckIds,
        ...(isClassic ? { card_edition: 'classic', classic_deck_ids: classicPool.selectedDeckIds } : {}),
        enable_through_the_seasons: !isClassic && enableThroughTheSeasons,
        enable_farmers_of_the_moor: !isClassic && enableFarmersOfTheMoor,
        allow_incomplete_farmers_of_the_moor_minor_deal: !isClassic && enableFarmersOfTheMoor && allowIncompleteFarmersOfTheMoorMinorDeal,
        enable_snake_opening: enableSnakeOpening,
      })
      onClose()
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : t('platform.sandboxUnknownError'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="ws-modal-overlay" onClick={onClose}>
      <div className="ws-modal ws-reset-modal" onClick={event => event.stopPropagation()}>
        <div className="ws-modal-header">
          <div>
            <h2>{t('platform.resetSandboxTitle')}</h2>
            <p>{t('platform.resetSandboxSubtitle')}</p>
          </div>
          <button type="button" className="btn-link" onClick={onClose}>{t('platform.cancel')}</button>
        </div>

        <div className="ws-modal-toolbar">
          <div className="ws-sandbox-config-panel">
            <fieldset className="ws-sandbox-config-group ws-sandbox-fieldset">
              <legend className="ws-sandbox-config-label">{t('platform.sandboxPlayerCount')}</legend>
              <div className="ws-sandbox-options">
                {SANDBOX_PLAYER_COUNTS.map((count) => (
                  <label key={count} className="ws-sandbox-toggle">
                    <input
                      type="radio"
                      name={`${incompatibilityHintId}-player-count`}
                      checked={playerCount === count}
                      onChange={() => setPlayerCount(count)}
                    />
                    <span>{t('platform.sandboxPlayerCountOption', { count })}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            {CLASSIC_EDITION_ENABLED && (
              <CardEditionSetup
                edition={cardEdition}
                onEditionChange={setCardEdition}
                pool={classicPool}
                onDeckToggle={deck => {
                  if (classicPool.status === 'ready') {
                    setClassicDeckIds(current => toggleClassicDeck(current ?? classicPool.defaultDeckIds, deck))
                  }
                }}
                incompatibleDescriptionId={incompatibilityHintId}
              />
            )}
            {!isClassic && (
              <fieldset className="ws-sandbox-config-group ws-sandbox-fieldset">
                <legend className="ws-sandbox-config-label">{t('platform.sandboxDecks')}</legend>
                <div className="ws-sandbox-options">
                  {DEFAULT_SANDBOX_SETTINGS.deck_ids.map((deckId) => (
                    <label key={deckId} className="ws-sandbox-toggle">
                      <input
                        type="checkbox"
                        checked={deckIds.includes(deckId)}
                        disabled={deckIds.length === 1 && deckIds.includes(deckId)}
                        onChange={() => toggleDeck(deckId)}
                      />
                      <span>{deckId}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            {!isClassic && revisedPoolNotice && <p role="status" className="card-edition-notice">{revisedPoolNotice}</p>}
            <div className="ws-sandbox-config-group">
              <span className="ws-sandbox-config-label">{t('platform.sandboxVariants')}</span>
              <div className="ws-sandbox-toggle-column">
                <label className="ws-sandbox-toggle">
                  <input
                    type="checkbox"
                    checked={!isClassic && enableThroughTheSeasons}
                    disabled={isClassic}
                    aria-describedby={isClassic ? incompatibilityHintId : undefined}
                    onChange={event => setEnableThroughTheSeasons(event.target.checked)}
                  />
                  <span>{t('platform.sandboxVariantThroughTheSeasons')}</span>
                </label>
                <label className="ws-sandbox-toggle">
                  <input
                    type="checkbox"
                    checked={!isClassic && enableFarmersOfTheMoor}
                    disabled={isClassic}
                    aria-describedby={isClassic ? incompatibilityHintId : undefined}
                    onChange={event => {
                      setEnableFarmersOfTheMoor(event.target.checked)
                      if (!event.target.checked) setAllowIncompleteFarmersOfTheMoorMinorDeal(false)
                    }}
                  />
                  <span>{t('platform.sandboxVariantFarmersOfTheMoor')}</span>
                </label>
                {!isClassic && enableFarmersOfTheMoor && (
                  <label className="ws-sandbox-toggle">
                    <input
                      type="checkbox"
                      checked={allowIncompleteFarmersOfTheMoorMinorDeal}
                      onChange={event => setAllowIncompleteFarmersOfTheMoorMinorDeal(event.target.checked)}
                    />
                    <span>{t('platform.sandboxAllowIncompleteFarmersOfTheMoorMinorDeal')}</span>
                  </label>
                )}
                <label className="ws-sandbox-toggle">
                  <input
                    type="checkbox"
                    checked={enableSnakeOpening}
                    onChange={event => setEnableSnakeOpening(event.target.checked)}
                  />
                  <span>{t('platform.sandboxVariantSnakeOpening')}</span>
                </label>
              </div>
            </div>
          </div>
          <form
            className="ws-search"
            onSubmit={event => {
              event.preventDefault()
              setPublishedSearch(publishedSearchInput.trim())
            }}
          >
            <input
              value={publishedSearchInput}
              onChange={event => setPublishedSearchInput(event.target.value)}
              placeholder={t('platform.resetSandboxSearchPlaceholder')}
            />
            <button type="submit" className="btn-secondary ws-btn-sm">{t('platform.searchBtn')}</button>
          </form>
          <div className="ws-reset-selection-count">{t('platform.sandboxSelectionCount', { count: selectedIds.length })}</div>
        </div>

        <div className="ws-reset-modal-body">
          <WorkshopSection
            title={t('platform.myCards')}
            subtitle={t('platform.resetSandboxMineSubtitle')}
          >
            {loadingMine ? (
              <div className="ws-loading">{t('platform.loadingMore')}</div>
            ) : myCards.length === 0 ? (
              <p className="rooms-empty">{t('platform.resetSandboxNoMine')}</p>
            ) : (
              <div className="ws-select-card-grid">
                {myCards.map(card => (
                  <SelectableSandboxCard
                    key={card.id}
                    card={card}
                    selected={selectedIds.includes(card.id)}
                    onToggle={toggleSelected}
                    t={t}
                  />
                ))}
              </div>
            )}
          </WorkshopSection>

          <WorkshopSection
            title={t('platform.publishedCards')}
            subtitle={t('platform.resetSandboxPublishedSubtitle')}
          >
            {loadingPublished ? (
              <div className="ws-loading">{t('platform.loadingMore')}</div>
            ) : selectablePublishedCards.length === 0 ? (
              <p className="rooms-empty">{t('platform.resetSandboxNoPublished')}</p>
            ) : (
              <div className="ws-select-card-grid">
                {selectablePublishedCards.map(card => (
                  <SelectableSandboxCard
                    key={card.id}
                    card={card}
                    selected={selectedIds.includes(card.id)}
                    onToggle={toggleSelected}
                    t={t}
                  />
                ))}
              </div>
            )}
          </WorkshopSection>
        </div>

        {saveError && <p role="alert" className="form-error">{saveError}</p>}
        <div className="ws-modal-actions">
          <button type="button" className="btn-secondary" onClick={() => setSelectedIds([])}>
            {t('platform.clearSelection')}
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              setPlayerCount(DEFAULT_SANDBOX_SETTINGS.player_count)
              setDeckIds([...DEFAULT_SANDBOX_SETTINGS.deck_ids])
              setCardEdition('revised')
              setClassicDeckIds(undefined)
              setEnableThroughTheSeasons(DEFAULT_SANDBOX_SETTINGS.enable_through_the_seasons)
              setEnableFarmersOfTheMoor(DEFAULT_SANDBOX_SETTINGS.enable_farmers_of_the_moor)
              setAllowIncompleteFarmersOfTheMoorMinorDeal(DEFAULT_SANDBOX_SETTINGS.allow_incomplete_farmers_of_the_moor_minor_deal)
              setEnableSnakeOpening(DEFAULT_SANDBOX_SETTINGS.enable_snake_opening)
            }}
          >
            {t('platform.resetSandboxSettings')}
          </button>
          <button type="button" className="btn-secondary" onClick={onClose}>
            {t('platform.cancel')}
          </button>
          <button type="button" className="btn-primary" onClick={handleSave} disabled={saving || (isClassic ? classicPool.selectedDeckIds.length === 0 : revisedPoolNotice !== null)}>
            {saving ? t('platform.saving') : t('platform.applySandbox')}
          </button>
        </div>
      </div>
    </div>
  )
}

function SandboxView({
  cards,
  settings,
  startNotice,
  onSelect,
  onStartGame,
  onRemove,
  onOpenReset,
  t,
}: {
  cards: WorkshopCard[]
  settings: SandboxSettings
  startNotice: string | null
  onSelect: (c: WorkshopCard) => void
  onStartGame: () => void
  onRemove: (workshopCardId: string) => Promise<void>
  onOpenReset: () => void
  t: (key: string, params?: Record<string, string | number>) => string
}) {
  const isClassic = CLASSIC_EDITION_ENABLED && settings.card_edition === 'classic'
  const variants = sandboxVariantLabels(settings, t)
  if (isClassic) variants.unshift(t('platform.cardEditionClassic'))
  return (
    <div className="ws-sandbox">
      <div className="ws-sandbox-header">
        <div>
          <h2>{t('platform.mySandbox')}</h2>
          <p className="ws-section-subtitle">{t('platform.sandboxManageSubtitle')}</p>
          <p className="ws-section-subtitle">
            {t('platform.sandboxSettingsSummary', {
              players: settings.player_count,
              decks: (isClassic ? settings.classic_deck_ids ?? [] : settings.deck_ids).join(', '),
            })}
          </p>
          {variants.length > 0 && (
            <div className="ws-sandbox-info">
              {variants.map(label => (
                <span key={label} className="ws-chip">{label}</span>
              ))}
            </div>
          )}
        </div>
        <button type="button" className="btn-secondary ws-btn-sm" onClick={onOpenReset}>
          {t('platform.resetSandbox')}
        </button>
      </div>
      {cards.length === 0 ? (
        <p className="rooms-empty">{t('platform.resetSandboxEmpty')}</p>
      ) : (
        <>
          <ul className="ws-sandbox-list">
            {cards.map(card => (
              <li key={card.id} className="ws-sandbox-item">
                <div className="ws-sandbox-item-main" onClick={() => onSelect(card)}>
                  <span className="ws-card-tile-name">{card.name}</span>
                  <div className="ws-card-tile-meta">
                    <span className="ws-badge">{card.card_type === 'minor' ? t('platform.minor') : t('platform.occupation')}</span>
                    {!!card.featured && <span className="ws-badge ws-badge-featured">{t('platform.featuredBadge')}</span>}
                    <span className={`ws-badge ${workshopBadge(card).cls}`}>{t(workshopBadge(card).key)}</span>
                    <span className="ws-author">{t('platform.by', { name: card.author_name })}</span>
                  </div>
                </div>
                <button type="button" className="btn-small ws-remove-btn" onClick={() => void onRemove(card.id)}>{t('platform.remove')}</button>
              </li>
            ))}
          </ul>
        </>
      )}
      {startNotice && <p role="status" className="card-edition-notice">{startNotice}</p>}
      <div className="ws-sandbox-btns">
        <button
          type="button"
          className="btn-primary"
          onClick={() => { onStartGame() }}
          disabled={startNotice !== null}
        >
          {t('platform.startSandbox')}
        </button>
      </div>
    </div>
  )
}

export function WorkshopPage() {
  const { user, apiFetch } = useAuth()
  const { locale, t } = useLocale()
  const [view, setView] = useState<View>('home')
  const sandboxCapableView = view === 'sandbox' || view === 'editor'
  useEffect(() => { if (sandboxCapableView) prefetchLocalSandboxEngine() }, [sandboxCapableView])
  const [browseCards, setBrowseCards] = useState<WorkshopCard[]>([])
  const [communityCards, setCommunityCards] = useState<WorkshopCard[]>([])
  const [featuredCards, setFeaturedCards] = useState<WorkshopCard[]>([])
  const [myCards, setMyCards] = useState<WorkshopCard[]>([])
  const [sandboxCards, setSandboxCards] = useState<WorkshopCard[]>([])
  const [sandboxSettings, setSandboxSettings] = useState<SandboxSettings>(DEFAULT_SANDBOX_SETTINGS)
  const classicSandbox = CLASSIC_EDITION_ENABLED && sandboxSettings.card_edition === 'classic'
  const sandboxClassicPool = useClassicDeckPool(classicSandbox, { playerCount: sandboxSettings.player_count }, sandboxSettings.classic_deck_ids)
  const sandboxRevisedPool = useRevisedDeckPool(!classicSandbox, {
    playerCount: sandboxSettings.player_count, enableFarmersOfTheMoor: sandboxSettings.enable_farmers_of_the_moor,
    extraCards: sandboxCards,
  }, sandboxSettings.deck_ids)
  const sandboxStartNotice = classicSandbox ? classicDeckPoolNotice(t, sandboxClassicPool) : revisedDeckPoolNotice(t, sandboxRevisedPool)
  const [selectedCard, setSelectedCard] = useState<WorkshopCard | null>(null)
  const [editCard, setEditCard] = useState<WorkshopCard | undefined>(undefined)
  const [editCardId, setEditCardId] = useState<string | undefined>(undefined)
  const [sort, setSort] = useState<'recent' | 'popular'>('recent')
  const [search, setSearch] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [browsePage, setBrowsePage] = useState(1)
  const [browseHasMore, setBrowseHasMore] = useState(false)
  const [sectionsReload, setSectionsReload] = useState(0)
  const [browseSettled, setBrowseSettled] = useState<SectionRequest | null>(null)
  const [featuredSettled, setFeaturedSettled] = useState<SectionRequest | null>(null)
  const [mySettled, setMySettled] = useState<SectionRequest | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [resetSandboxOpen, setResetSandboxOpen] = useState(false)
  const [pendingSandboxErrors, setPendingSandboxErrors] = useState<string[] | null>(null)
  const [sandboxPlaytest, setSandboxPlaytest] = useState<SandboxPlaytest | null>(null)
  const sandboxLaunchRef = useRef(0)
  const [sandboxActive, setSandboxActive] = useState(false)
  const [sandboxKey, setSandboxKey] = useState(0)
  const [sandboxLocalFresh, setSandboxLocalFresh] = useState(false)
  const [sandboxStatus, setSandboxStatus] = useState<LocalSandboxStatus | null>(null)
  const sandboxInstanceRef = useRef<string | null>(null)
  const sandboxFrameRef = useRef<HTMLIFrameElement | null>(null)
  const prevView = useRef<View>('home')
  const [browseQuery, setBrowseQuery] = useState({ search: '', sort: 'recent' as 'recent' | 'popular' })

  const [sandboxOwner, setSandboxOwner] = useState({ editCardId, userId: user?.id })
  if (sandboxOwner.editCardId !== editCardId || sandboxOwner.userId !== user?.id) {
    setSandboxOwner({ editCardId, userId: user?.id })
    setSandboxPlaytest(null)
    setPendingSandboxErrors(null)
  }

  useEffect(() => {
    sandboxLaunchRef.current += 1
  }, [editCardId, user?.id])

  const communityDeckEnabled = import.meta.env.VITE_ENABLE_COMMUNITY_DECK === 'true'

  const browseRequestKey = `${browsePage}|${sort}|${search}|${sectionsReload}`
  const browseLoading = !isSettled(browseSettled, { apiFetch, owner: null, key: browseRequestKey })
  const featuredLoading = !isSettled(featuredSettled, { apiFetch, owner: null, key: String(sectionsReload) })
  const myLoading = !!user && !isSettled(mySettled, { apiFetch, owner: user, key: String(sectionsReload) })

  const [sectionsUser, setSectionsUser] = useState(user)
  if (sectionsUser !== user) {
    setSectionsUser(user)
    if (!user) {
      setMyCards([])
      setSandboxCards([])
      setSandboxSettings(DEFAULT_SANDBOX_SETTINGS)
    }
  }

  const applySandboxData = useCallback((result: SandboxDataResult) => {
    if (result.status === 'loaded') {
      setSandboxCards(result.cards)
      setSandboxSettings(result.settings)
    } else if (result.status === 'failed') {
      setLoadFailed(true)
    }
  }, [])

  const reloadSandboxData = async () => {
    if (!user) return
    applySandboxData(await requestSandboxData(apiFetch))
  }

  if (browseQuery.search !== search || browseQuery.sort !== sort) {
    setBrowseQuery({ search, sort })
    setBrowseCards([])
    setBrowseHasMore(false)
    if (browsePage !== 1) setBrowsePage(1)
  }

  useEffect(() => {
    let cancelled = false
    const request = { apiFetch, owner: null, key: browseRequestKey }
    void (async () => {
      const result = await requestCardList(apiFetch, { sort, search, page: String(browsePage) })
      if (cancelled) return
      if (result.status === 'loaded') {
        setBrowseCards(prev => browsePage === 1 ? result.cards : [...prev, ...result.cards])
        setBrowseHasMore(result.hasMore)
      } else if (result.status === 'failed') {
        setLoadFailed(true)
      }
      setBrowseSettled(request)
    })()
    return () => { cancelled = true }
  }, [apiFetch, browsePage, browseRequestKey, search, sort])

  useEffect(() => {
    let cancelled = false
    const request = { apiFetch, owner: null, key: String(sectionsReload) }
    void (async () => {
      const result = await requestCardList(apiFetch, { featured: '1', sort: 'popular', page: '1' })
      if (cancelled) return
      if (result.status === 'loaded') setFeaturedCards(result.cards)
      else if (result.status === 'failed') setLoadFailed(true)
      setFeaturedSettled(request)
    })()
    return () => { cancelled = true }
  }, [apiFetch, sectionsReload])

  useEffect(() => {
    if (!communityDeckEnabled) return
    let cancelled = false
    void (async () => {
      const cards = await requestCommunityCards(apiFetch)
      if (cancelled) return
      if (cards) setCommunityCards(cards)
      else setLoadFailed(true)
    })()
    return () => { cancelled = true }
  }, [apiFetch, communityDeckEnabled, sectionsReload])

  useEffect(() => {
    if (!user) return
    let cancelled = false
    const request = { apiFetch, owner: user, key: String(sectionsReload) }
    void (async () => {
      const result = await requestCardList(apiFetch, { scope: 'mine', sort: 'recent', page: '1' })
      if (cancelled) return
      if (result.status === 'loaded') setMyCards(result.cards)
      else if (result.status === 'failed') setLoadFailed(true)
      setMySettled(request)
    })()
    return () => { cancelled = true }
  }, [apiFetch, sectionsReload, user])

  useEffect(() => {
    if (!user) return
    let cancelled = false
    void (async () => {
      const result = await requestSandboxData(apiFetch)
      if (!cancelled) applySandboxData(result)
    })()
    return () => { cancelled = true }
  }, [apiFetch, applySandboxData, sectionsReload, user])

  const refreshAllSections = useCallback(() => {
    setLoadFailed(false)
    setBrowsePage(1)
    setSectionsReload(value => value + 1)
  }, [])

  const updateCardCollections = useCallback((cardId: string, updater: (card: WorkshopCard) => WorkshopCard) => {
    const patchList = (cards: WorkshopCard[]) =>
      cards.map(card => card.id === cardId ? updater(card) : card)
    setBrowseCards(prev => patchList(prev))
    setCommunityCards(prev => patchList(prev))
    setFeaturedCards(prev => patchList(prev))
    setMyCards(prev => patchList(prev))
    setSandboxCards(prev => patchList(prev))
    setSelectedCard(prev => prev && prev.id === cardId ? updater(prev) : prev)
  }, [])


  const handleAddSandbox = async (cardDbId: string) => {
    if (!user) return
    await apiFetch('/api/workshop/sandbox', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workshop_card_id: cardDbId }),
    })
    await reloadSandboxData()
  }

  const handleRemoveSandboxCard = async (cardDbId: string) => {
    if (!user) return
    await apiFetch(`/api/workshop/sandbox/${cardDbId}`, {
      method: 'DELETE',
    })
    await reloadSandboxData()
  }

  const handleResetSandbox = async (nextCardIds: string[], nextSettings: SandboxSettings) => {
    if (!user) return
    const response = await apiFetch('/api/workshop/sandbox', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        workshop_card_ids: nextCardIds,
        settings: nextSettings,
      }),
    })
    if (!response.ok) {
      const result = await readSandboxStartResponse(response, t('platform.sandboxUnknownError'))
      throw new Error(result.shortfall ? classicPoolMessage(t, result.shortfall) : result.error ?? t('platform.sandboxUnknownError'))
    }
    await reloadSandboxData()
  }

  const handleLike = async (cardDbId: string) => {
    if (!user) return
    const response = await apiFetch(`/api/workshop/cards/${cardDbId}/like`, {
      method: 'POST',
    })
    const data = await response.json()
    if (data.ok) {
      updateCardCollections(cardDbId, card => ({
        ...card,
        liked_by_me: data.liked,
        like_count: card.like_count + (data.liked ? 1 : -1),
      }))
    }
  }

  const handleStartSandboxGame = async (
    pinned?: { cardDbId: string; card: LocalCardInput; source: PlaytestSource },
  ): Promise<boolean> => {
    ++sandboxLaunchRef.current
    setSandboxPlaytest(null)
    if (sandboxStartNotice && !pinned) {
      setPendingSandboxErrors([sandboxStartNotice])
      return false
    }
    const cards = [
      ...sandboxCards.filter(card => card.id !== pinned?.cardDbId).map(toLocalCard),
      ...(pinned ? [pinned.card] : []),
    ]
    const instanceId = randomUuid()
    const seed = crypto.getRandomValues(new Uint32Array(1))[0]! % 2_147_483_647
    try {
      stashLocalSandboxConfig(buildLocalGameConfig(cards, sandboxSettings, { instanceId, seed }), user?.id ?? 'anon')
    } catch (reason) {
      const error = `${t('platform.sandboxNetworkError')}${reason instanceof Error && reason.message ? `: ${reason.message}` : ''}`
      setPendingSandboxErrors([error])
      return false
    }
    sandboxInstanceRef.current = instanceId
    setSandboxStatus(null)
    setSandboxPlaytest(pinned ? bindSandboxPlaytest({ instanceId, seed, cardCount: cards.length, source: pinned.source }) : null)
    setSandboxLocalFresh(sandboxActive || pinned !== undefined)
    setSandboxActive(true)
    setSandboxKey(k => k + 1)
    setPendingSandboxErrors(null)
    return true
  }

  useEffect(() => {
    const receive = (event: MessageEvent<unknown>) => {
      if (event.origin !== window.location.origin || !sandboxFrameRef.current
        || event.source !== sandboxFrameRef.current.contentWindow) return
      const status = parseLocalSandboxStatus(event.data)
      if (!status || status.launchId !== sandboxInstanceRef.current) return
      setSandboxStatus(status)
      if (status.kind === 'failed') setPendingSandboxErrors([status.error])
      else setPendingSandboxErrors(status.cardWarnings.length > 0 ? status.cardWarnings : null)
    }
    window.addEventListener('message', receive)
    return () => window.removeEventListener('message', receive)
  }, [])

  const writeWorkshopUrl = useCallback((
    opts: { view?: 'sandbox' | 'editor' | null; card?: string | null },
    mode: 'push' | 'replace' = 'push',
  ) => {
    const nextUrl = buildWorkshopUrl(window.location.pathname, window.location.search, opts)
    if (mode === 'push') {
      window.history.pushState(null, '', nextUrl)
    } else {
      window.history.replaceState(null, '', nextUrl)
    }
  }, [])

  const navigateView = useCallback((
    next: 'home' | 'sandbox' | 'editor',
    mode: 'push' | 'replace' = 'push',
  ) => {
    if (next === 'home') {
      setSelectedCard(null)
      setEditCard(undefined)
      setEditCardId(undefined)
    }
    setView(next)
    writeWorkshopUrl({ view: next === 'home' ? null : next, card: null }, mode)
  }, [writeWorkshopUrl])

  const loadCardDetail = useCallback(async (cardDbId: string) => {
    const response = await apiFetch(`/api/workshop/cards/${cardDbId}`)
    const data = await response.json()
    if (data.ok) {
      setSelectedCard(data.card)
      setView('detail')
    }
  }, [apiFetch])

  const loadCardForEdit = useCallback((cardDbId: string) => {
    setEditCard(undefined)
    setEditCardId(cardDbId)
    setView('editor')
  }, [])

  useEffect(() => {
    const syncFromUrl = () => {
      const v = getWorkshopViewFromSearch(window.location.search)
      const cardDbId = getWorkshopCardIdFromSearch(window.location.search)
      if (v === 'editor') {
        setSelectedCard(null)
        if (cardDbId) {
          loadCardForEdit(cardDbId)
        } else {
          setEditCard(undefined)
          setEditCardId(undefined)
          setView('editor')
        }
        return
      }
      if (cardDbId) {
        void loadCardDetail(cardDbId)
        return
      }
      setSelectedCard(null)
      if (v === 'sandbox') {
        setView('sandbox')
      } else {
        setEditCard(undefined)
        setView('home')
      }
    }

    syncFromUrl()
    window.addEventListener('popstate', syncFromUrl)
    return () => window.removeEventListener('popstate', syncFromUrl)
  }, [loadCardDetail, loadCardForEdit])

  const goBack = () => {
    const target = prevView.current
    const next = target === 'sandbox' || target === 'editor' ? target : 'home'
    navigateView(next, 'replace')
  }

  const selectCard = (card: WorkshopCard) => {
    prevView.current = view === 'detail' ? prevView.current : view
    setSelectedCard(card)
    setView('detail')
    writeWorkshopUrl({ card: card.id }, 'push')
  }

  if (view === 'detail' && selectedCard) {
    return (
      <div className="ws-page">
        <WorkshopNav
          view={view}
          onOpenHome={() => navigateView('home')}
          t={t}
        />
        <CardDetail
          card={selectedCard}
          isLoggedIn={!!user}
          apiFetch={apiFetch}
          onBack={goBack}
          onEdit={selectedCard.author_id === user?.id || selectedCard.author_name === user?.displayName || selectedCard.author_name === user?.username
            ? () => {
                prevView.current = 'detail'
                setEditCard(selectedCard)
                setEditCardId(selectedCard.id)
                navigateView('editor')
              }
            : undefined}
          onAddSandbox={handleAddSandbox}
          isOwner={selectedCard.author_id === user?.id || selectedCard.author_name === user?.displayName}
          isUserAdmin={!!user?.isAdmin}
          currentUserId={user?.id}
          onRefresh={() => {
            apiFetch(`/api/workshop/cards/${selectedCard.id}`)
              .then(response => response.json())
              .then(data => {
                if (data.ok) {
                  setSelectedCard(data.card)
                  refreshAllSections()
                }
              })
              .catch(() => {})
          }}
          t={t}
        />
      </div>
    )
  }

  if (view === 'editor') {
    return (
      <div className="ws-page">
        <WorkshopNav
          view={view}
          onOpenHome={() => navigateView('home')}
          t={t}
        />
        <CardEditor
          initial={editCard}
          initialCardId={editCardId}
          apiFetch={apiFetch}
          onCancel={() => {
            const target = prevView.current
            const next = target === 'sandbox' || target === 'detail' ? target : 'home'
            if (next === 'detail' && selectedCard) {
              setEditCard(undefined)
              setEditCardId(undefined)
              setView('detail')
              writeWorkshopUrl({ view: null, card: selectedCard.id }, 'replace')
            } else {
              navigateView(next === 'detail' ? 'home' : next, 'replace')
            }
          }}
          onCardLoaded={(cardDbId) => {
            setEditCardId(cardDbId)
            writeWorkshopUrl({ view: 'editor', card: cardDbId }, 'replace')
          }}
          onAddToSandboxAndRestart={async (cardDbId, card, source) => {
            await handleAddSandbox(cardDbId)
            return handleStartSandboxGame({ cardDbId, card, source })
          }}
          t={t}
          sandboxErrors={pendingSandboxErrors}
          sandboxPlaytest={sandboxPlaytest}
        sandboxStatus={sandboxStatus}
        />
        <div className="sandbox-embed">
          {sandboxStartNotice && <p role="status" className="card-edition-notice">{sandboxStartNotice}</p>}
          <div className="sandbox-embed-toolbar">
            {sandboxActive ? (
              <>
                <button type="button" className="btn-primary ws-btn-sm" disabled={sandboxStartNotice !== null} onClick={() => { void handleStartSandboxGame() }}>
                  {t('platform.restartSandbox')}
                </button>
                <button type="button" className="btn-secondary ws-btn-sm" onClick={() => setSandboxActive(false)}>
                  {t('platform.closeSandbox')}
                </button>
              </>
            ) : (
              <button type="button" className="btn-primary ws-btn-sm" disabled={sandboxStartNotice !== null} onClick={() => { void handleStartSandboxGame() }}>
                {t('platform.startSandbox')}
              </button>
            )}
            <details className="ai-designer-dev-help sandbox-embed-tips-details">
              <summary>{t('platform.devHelp')}</summary>
              <p>{t('platform.sandboxDevTips')}</p>
            </details>
          </div>
          {sandboxActive && (
            <iframe
              key={sandboxKey}
              className="sandbox-embed-frame"
              ref={sandboxFrameRef}
              src={workshopGameUrl(sandboxLocalFresh)}
              title={t('platform.sandbox')}
            />
          )}
        </div>
      </div>
    )
  }

  if (view === 'sandbox') {
    return (
      <div className="ws-page">
        <WorkshopNav
          view={view}
          onOpenHome={() => navigateView('home')}
          t={t}
        />
        <SandboxView
          cards={sandboxCards}
          settings={sandboxSettings}
          startNotice={sandboxStartNotice}
          onSelect={selectCard}
          onStartGame={() => handleStartSandboxGame()}
          onRemove={handleRemoveSandboxCard}
          onOpenReset={() => setResetSandboxOpen(true)}
          t={t}
        />
        {resetSandboxOpen && (
          <SandboxResetModal
            isLoggedIn={!!user}
            apiFetch={apiFetch}
            currentCards={sandboxCards}
            currentSettings={sandboxSettings}
            onClose={() => setResetSandboxOpen(false)}
            onSave={handleResetSandbox}
            t={t}
          />
        )}
        <div className="sandbox-embed">
          <div className="sandbox-embed-toolbar">
            {sandboxActive ? (
              <>
                <button type="button" className="btn-primary ws-btn-sm" disabled={sandboxStartNotice !== null} onClick={() => { void handleStartSandboxGame() }}>
                  {t('platform.restartSandbox')}
                </button>
                <button type="button" className="btn-secondary ws-btn-sm" onClick={() => setSandboxActive(false)}>
                  {t('platform.closeSandbox')}
                </button>
              </>
            ) : (
              <button type="button" className="btn-primary ws-btn-sm" disabled={sandboxStartNotice !== null} onClick={() => { void handleStartSandboxGame() }}>
                {t('platform.startSandbox')}
              </button>
            )}
            <details className="ai-designer-dev-help sandbox-embed-tips-details">
              <summary>{t('platform.devHelp')}</summary>
              <p>{t('platform.sandboxDevTips')}</p>
            </details>
          </div>
          {sandboxActive && (
            <iframe
              key={sandboxKey}
              className="sandbox-embed-frame"
              ref={sandboxFrameRef}
              src={workshopGameUrl(sandboxLocalFresh)}
              title={t('platform.sandbox')}
            />
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="ws-page" data-testid="workshop-root">
      <WorkshopNav
        view={view}
        onOpenHome={() => navigateView('home')}
        t={t}
      />

      {loadFailed && (
        <div className="form-error" role="alert">
          {t('platform.networkError')}
          <div className="ws-error-actions">
            <button type="button" className="btn-secondary ws-btn-sm" onClick={refreshAllSections}>
              {t('platform.retry')}
            </button>
          </div>
        </div>
      )}

      {user && (
        <Section
          variant="sandbox"
          icon="🧪"
          title={t('platform.sandbox')}
          className="ws-section-sandbox"
          actions={(
            <>
              <button
                type="button"
                className="btn-secondary ws-btn-sm"
                onClick={() => setResetSandboxOpen(true)}
              >
                {t('platform.adjustConfig')}
              </button>
              <button
                type="button"
                className="btn-primary ws-btn-sm"
                onClick={() => navigateView('sandbox')}
              >
                {t('platform.enterSandbox')}
              </button>
            </>
          )}
        >
          <div className="ws-sandbox-info">
            <span className="ws-chip">
              {t('platform.sandboxPlayerCountOption', { count: sandboxSettings.player_count })}
            </span>
            {sandboxSettings.deck_ids.map(d => (
              <span key={d} className="ws-chip ws-chip-deck">{d}</span>
            ))}
            {sandboxVariantLabels(sandboxSettings, t).map(label => (
              <span key={label} className="ws-chip">{label}</span>
            ))}
            <span className="ws-chip ws-chip-count">
              {sandboxCards.length > 0
                ? t('platform.sandboxSummaryFilled', {
                  count: sandboxCards.length,
                  cards: `${sandboxCards.slice(0, 3).map(card => card.name).join(', ')}${sandboxCards.length > 3 ? '…' : ''}`,
                })
                : t('platform.sandboxSummaryEmpty')}
            </span>
          </div>
          {sandboxCards.length === 0 && (
            <EmptyState
              art="cards"
              title={t('platform.sandboxEmptyTitle')}
              description={t('platform.sandboxEmptyDesc')}
              variant="compact"
            />
          )}
        </Section>
      )}

      {user && (
        <Section
          variant="parchment"
          icon="📒"
          title={t('platform.myCards')}
          subtitle={t('platform.myCardsSubtitle')}
          mobileCollapsible
          defaultCollapsed
          locale={locale}
          actions={(
            <button
              type="button"
              className="btn-primary ws-btn-sm"
              onClick={() => {
                prevView.current = view
                setEditCard(undefined)
                setEditCardId(undefined)
                navigateView('editor')
              }}
            >
              {t('platform.createCard')}
            </button>
          )}
        >
          {myLoading ? (
            <div className="ws-loading">{t('platform.loadingMore')}</div>
          ) : myCards.length === 0 ? (
            <EmptyState
              art="wheat"
              title={t('platform.noMyCards')}
              description={t('platform.myCardsSubtitle')}
              action={(
                <button
                  type="button"
                  className="btn-primary ws-btn-sm"
                  onClick={() => {
                    prevView.current = view
                    setEditCard(undefined)
                    setEditCardId(undefined)
                    navigateView('editor')
                  }}
                >
                  {t('platform.createCard')}
                </button>
              )}
            />
          ) : (
            <div className="ws-card-grid">
              {myCards.map(card => (
                <CardTile key={card.id} card={card} onSelect={selectCard} onLike={handleLike} mine t={t} />
              ))}
            </div>
          )}
        </Section>
      )}

      <Section
        variant="secondary"
        icon="⭐"
        title={t('platform.featured')}
        subtitle={t('platform.featuredSubtitle')}
        mobileCollapsible
        defaultCollapsed
        locale={locale}
      >
        {featuredLoading ? (
          <div className="ws-loading">{t('platform.loadingMore')}</div>
        ) : featuredCards.length === 0 ? (
          <EmptyState
            art="fence"
            title={t('platform.noFeatured')}
            description={t('platform.featuredSubtitle')}
            variant="compact"
          />
        ) : (
          <div className="ws-card-grid">
            {featuredCards.map(card => (
              <CardTile key={card.id} card={card} onSelect={selectCard} onLike={handleLike} t={t} />
            ))}
          </div>
        )}
      </Section>

      {communityDeckEnabled && (
        <WorkshopSection
          title={translateMessage(locale, "ui.copy.client_app_WorkshopPage_tsx.community_cards_954882")}
          subtitle={translateMessage(locale, "ui.copy.client_app_WorkshopPage_tsx.community_cards_merged_into_the_main_repository_f7c6d5")}
        >
          {communityCards.length === 0 ? (
            <p className="rooms-empty">{translateMessage(locale, "ui.copy.client_app_WorkshopPage_tsx.no_community_cards_have_been_merged_yet_f25721")}</p>
          ) : (
            <div className="ws-card-grid">
              {communityCards.map(card => (
                <CardTile key={card.id} card={card} onSelect={selectCard} onLike={handleLike} t={t} />
              ))}
            </div>
          )}
        </WorkshopSection>
      )}

      <Section
        variant="parchment"
        icon="🔍"
        title={t('platform.browse')}
        subtitle={t('platform.browseSubtitle')}
        className="ws-section-browse"
        mobileCollapsible
        defaultCollapsed
        locale={locale}
        actions={(
          <div className="ws-toolbar">
            <form onSubmit={event => { event.preventDefault(); setSearch(searchInput.trim()) }} className="ws-search">
              <span className="ws-search__icon" aria-hidden>
                <svg viewBox="0 0 16 16" width="16" height="16" focusable="false">
                  <circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" strokeWidth="1.6" />
                  <line x1="11" y1="11" x2="14" y2="14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
              </span>
              <input
                type="search"
                value={searchInput}
                onChange={event => setSearchInput(event.target.value)}
                placeholder={t('platform.searchPlaceholder')}
                aria-label={t('platform.searchBtn')}
              />
              <button type="submit" className="ws-search__submit" aria-label={t('platform.searchBtn')}>
                {t('platform.searchBtn')}
              </button>
            </form>
            <div className="ws-sort-tabs">
              <button
                type="button"
                className={`ws-sort-tab${sort === 'recent' ? ' is-active' : ''}`}
                onClick={() => setSort('recent')}
              >
                {t('platform.sortRecent')}
              </button>
              <button
                type="button"
                className={`ws-sort-tab${sort === 'popular' ? ' is-active' : ''}`}
                onClick={() => setSort('popular')}
              >
                {t('platform.sortPopular')}
              </button>
            </div>
          </div>
        )}
      >
        {browseCards.length === 0 && !browseLoading ? (
          <EmptyState
            art="magnifier"
            title={t('platform.noPublished')}
            description={t('platform.browseSubtitle')}
            variant="compact"
          />
        ) : (
          <div className="ws-card-grid">
            {browseCards.map(card => (
              <CardTile key={card.id} card={card} onSelect={selectCard} onLike={handleLike} t={t} />
            ))}
          </div>
        )}
        {browseLoading && <div className="ws-loading">{t('platform.loadingMore')}</div>}
        {browseHasMore && !browseLoading && (
          <button type="button" className="btn-secondary ws-load-more" onClick={() => setBrowsePage(prev => prev + 1)}>
            {t('platform.loadMore')}
          </button>
        )}
      </Section>

      {resetSandboxOpen && (
        <SandboxResetModal
          isLoggedIn={!!user}
          apiFetch={apiFetch}
          currentCards={sandboxCards}
          currentSettings={sandboxSettings}
          onClose={() => setResetSandboxOpen(false)}
          onSave={handleResetSandbox}
          t={t}
        />
      )}
    </div>
  )
}

function WorkshopNav({
  view,
  onOpenHome,
  t,
}: {
  view: View
  onOpenHome: () => void
  t: (key: string, params?: Record<string, string | number>) => string
}) {
  const isHome = view === 'home'
  return (
    <div className="ws-nav">
      <div className="ws-nav-left">
        <BrandMark
          title="Open Agricola"
          className="site-home-brand"
          titleClassName="site-home-brand__title"
          homeLinkLabel={t('platform.backToLobbyPlain')}
        />
        {!isHome && (
          <button type="button" className="ws-back-home" onClick={onOpenHome}>
            <span aria-hidden="true">‹</span>
            {t('platform.backToWorkshopHome')}
          </button>
        )}
        <h1>{t('platform.workshopTitle')}</h1>
      </div>
      <div className="ws-nav-actions">
        <SiteCommunityLinks />
        <LocaleSwitcher />
      </div>
    </div>
  )
}
