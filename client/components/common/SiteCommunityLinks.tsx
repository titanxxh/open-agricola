import { useId, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { API_BASE } from '../../config'
import { useLocale } from '../../contexts/LocaleContext'
import { useModalDialog } from '../../hooks/useModalDialog'
import { GitHubRepoLink } from './GitHubRepoLink'
import { WhatsNewButton } from './WhatsNew'
import qqGroupQr from './qq-group-qr.jpg'
import './SiteCommunityLinks.css'

type CommunityPlatform = 'wechat' | 'feishu' | 'qq'

function CommunityGroupDialog({ platform, onClose }: { platform: CommunityPlatform; onClose: () => void }) {
  const { t } = useLocale()
  const copy = platform === 'wechat' ? {
    title: t('ui.wechatCommunity.title'), hint: t('ui.wechatCommunity.hint'),
    imageAlt: t('ui.wechatCommunity.imageAlt'), loading: t('ui.wechatCommunity.loading'),
    unavailable: t('ui.wechatCommunity.unavailable'), retry: t('ui.wechatCommunity.retry'),
  } : platform === 'feishu' ? {
    title: t('ui.feishuCommunity.title'), hint: t('ui.feishuCommunity.hint'),
    imageAlt: t('ui.feishuCommunity.imageAlt'), loading: t('ui.feishuCommunity.loading'),
    unavailable: t('ui.feishuCommunity.unavailable'), retry: t('ui.feishuCommunity.retry'),
  } : {
    title: t('ui.qqCommunity.title'), hint: t('ui.qqCommunity.hint'),
    imageAlt: t('ui.qqCommunity.imageAlt'), loading: '', unavailable: '', retry: '',
  }
  const isStaticQr = platform === 'qq'
  const dialog = useModalDialog()
  const titleId = useId()
  const [requestId, setRequestId] = useState(Date.now)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(isStaticQr ? 'ready' : 'loading')

  return createPortal(
    <dialog ref={dialog} className="community-group-dialog" aria-labelledby={titleId}
      onClose={event => { if (!event.currentTarget.open) onClose() }}
      onClick={event => { if (event.target === event.currentTarget) onClose() }}>
      <div className="community-group-dialog__content">
        <header>
          <h2 id={titleId}>{copy.title}</h2>
          <button type="button" className="community-group-dialog__close" onClick={onClose} aria-label={t('ui.close')}>×</button>
        </header>
        <p>{copy.hint}</p>
        {isStaticQr ? <img className="community-group-dialog__qr" src={qqGroupQr} alt={copy.imageAlt} /> : <>
          {status === 'loading' && <p role="status">{copy.loading}</p>}
          {status === 'error' ? <div role="status">
            <p>{copy.unavailable}</p>
            <button type="button" onClick={() => { setStatus('loading'); setRequestId(Date.now()) }}>
              {copy.retry}
            </button>
          </div> : <img key={requestId} className="community-group-dialog__qr"
            src={`${API_BASE}/api/community/${platform}-qr?request=${requestId}`}
            alt={copy.imageAlt} hidden={status !== 'ready'}
            onLoad={() => setStatus('ready')} onError={() => setStatus('error')} />}
        </>}
      </div>
    </dialog>, document.body,
  )
}

export function SiteCommunityLinks({ children }: { children?: ReactNode }) {
  const { t } = useLocale()
  const [open, setOpen] = useState<CommunityPlatform | null>(null)
  const communities: Array<{ platform: CommunityPlatform; label: string }> = [
    { platform: 'wechat', label: t('ui.wechatCommunity.label') },
    { platform: 'feishu', label: t('ui.feishuCommunity.label') },
    { platform: 'qq', label: t('ui.qqCommunity.label') },
  ]
  return (
    <div className="site-community-links">
      <GitHubRepoLink />
      {communities.map(({ platform, label }) => <button key={platform} type="button" className="github-repo-link community-group-button"
        aria-label={label} title={label} aria-haspopup="dialog" onClick={() => setOpen(platform)}>
        {platform === 'wechat' ? <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d="M9 3C4.6 3 1 5.9 1 9.5c0 2.1 1.2 4 3.1 5.2L3.3 17l2.8-1.4c.9.3 1.9.4 2.9.4h.5a6.2 6.2 0 0 1-.5-2.5c0-3.8 3.6-6.8 8-6.8h.2C15.9 4.5 12.7 3 9 3ZM6 7a1 1 0 1 1 0 2 1 1 0 0 1 0-2Zm6 0a1 1 0 1 1 0 2 1 1 0 0 1 0-2Z" />
          <path d="M17 8c-3.9 0-7 2.5-7 5.5s3.1 5.5 7 5.5c.8 0 1.7-.1 2.4-.4l2.3 1.2-.6-2c1.8-1 2.9-2.6 2.9-4.3C24 10.5 20.9 8 17 8Zm-2.5 3a.8.8 0 1 1 0 1.6.8.8 0 0 1 0-1.6Zm5 0a.8.8 0 1 1 0 1.6.8.8 0 0 1 0-1.6Z" />
        </svg> : platform === 'qq' ? <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d="M12.003 2c-2.265 0-6.29 1.364-6.29 7.325v1.195S3.55 14.96 3.55 17.474c0 .665.17 1.025.281 1.025.114 0 .902-.484 1.748-2.072 0 0-.18 2.197 1.904 3.967 0 0-1.77.495-1.77 1.182 0 .686 4.078.43 6.29 0 2.239.425 6.287.687 6.287 0 0-.688-1.768-1.182-1.768-1.182 2.085-1.77 1.905-3.967 1.905-3.967.845 1.588 1.634 2.072 1.746 2.072.111 0 .283-.36.283-1.025 0-2.514-2.166-6.954-2.166-6.954V9.325C18.29 3.364 14.268 2 12.003 2Z" />
        </svg> : <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
          <path fillOpacity="0.6" d="M8.5611 8.26287L8.59322 8.23075C8.6141 8.20988 8.63658 8.18739 8.65906 8.16652L8.70402 8.12316L8.8373 7.99148L9.02037 7.81324L9.17613 7.65908L9.32226 7.51456L9.47481 7.36361L9.61452 7.22551L9.81043 7.03281C9.84737 6.99588 9.8859 6.96055 9.92444 6.92522C9.9951 6.86099 10.069 6.79836 10.1428 6.73734C10.2119 6.68274 10.2825 6.62975 10.3548 6.57836C10.456 6.5061 10.5603 6.44026 10.6663 6.37603C10.7707 6.31501 10.8783 6.2572 10.9875 6.2026C11.0903 6.15282 11.1963 6.10625 11.3038 6.0645C11.3633 6.04041 11.4243 6.01954 11.4853 5.99866C11.5158 5.98903 11.5463 5.97779 11.5784 5.96815C11.3071 4.90028 10.8109 3.90468 10.122 3.04556C9.98868 2.88016 9.78634 2.78381 9.57438 2.78381H3.94598C3.88817 2.78381 3.84 2.83038 3.84 2.8898C3.84 2.92352 3.85605 2.95403 3.88335 2.97491C5.80391 4.38321 7.39689 6.19297 8.54826 8.27732L8.5611 8.26287Z" />
          <path fillOpacity="0.88" d="M6.32424 13.2168C9.23077 13.2168 11.7631 11.6126 13.0831 9.24238C13.1297 9.15887 13.1747 9.07537 13.218 8.99026C13.1522 9.11712 13.0783 9.23917 12.9964 9.35478C12.9675 9.39493 12.9386 9.43508 12.9081 9.47522C12.8696 9.525 12.831 9.57157 12.7909 9.61814C12.7588 9.65507 12.7266 9.6904 12.6929 9.72573C12.6255 9.79638 12.5548 9.86383 12.4809 9.92646C12.4392 9.96178 12.3991 9.99551 12.3557 10.0276C12.3059 10.0662 12.2545 10.1031 12.2031 10.1368C12.171 10.1593 12.1373 10.1802 12.1036 10.2011C12.0699 10.2219 12.0345 10.2428 11.9976 10.2637C11.9253 10.3038 11.8499 10.3424 11.7744 10.3761C11.7085 10.405 11.6411 10.4323 11.5737 10.458C11.4998 10.4853 11.4259 10.5094 11.3488 10.5302C11.2348 10.5624 11.1208 10.5864 11.0036 10.6041C10.9201 10.617 10.8334 10.6266 10.7483 10.633C10.6583 10.6394 10.5668 10.641 10.4753 10.641C10.3741 10.6394 10.2729 10.633 10.1702 10.6218C10.0947 10.6137 10.0192 10.6025 9.94375 10.5897C9.87791 10.5784 9.81208 10.564 9.74624 10.5479C9.71091 10.5399 9.67719 10.5302 9.64186 10.5206C9.54551 10.4949 9.44916 10.4676 9.35281 10.4403C9.30464 10.4259 9.25646 10.413 9.20989 10.3986C9.13763 10.3777 9.06698 10.3552 8.99632 10.3327C8.93851 10.3151 8.8807 10.2958 8.82289 10.2765C8.76829 10.2589 8.71209 10.2412 8.65749 10.2219L8.54508 10.1834C8.50012 10.1673 8.45355 10.1513 8.40859 10.1352L8.31224 10.0999C8.24801 10.0774 8.18378 10.0533 8.12115 10.0292C8.08421 10.0148 8.04728 10.0019 8.01035 9.98748C7.96057 9.96821 7.91239 9.94894 7.86261 9.92967C7.81123 9.90879 7.75823 9.88792 7.70685 9.86704L7.60568 9.82529L7.48043 9.7739L7.38408 9.73376L7.28452 9.6904L7.1978 9.65186L7.11912 9.61653L7.03883 9.5796L6.95693 9.54106L6.85255 9.49288L6.74336 9.4415C6.70482 9.42223 6.66628 9.40456 6.62774 9.38529L6.52978 9.33712C4.80192 8.4748 3.24267 7.31218 1.92269 5.90227C1.88254 5.86052 1.8167 5.85731 1.77335 5.89746C1.75247 5.91673 1.73962 5.94563 1.73962 5.97454L1.74284 10.9413V11.3444C1.74284 11.5788 1.85845 11.7972 2.05276 11.9273C3.31654 12.772 4.80353 13.22 6.32424 13.2168Z" />
          <path d="M14.8656 6.21539C13.8844 5.73525 12.7619 5.63248 11.7101 5.92795C11.6652 5.94079 11.6218 5.95364 11.5784 5.96649C11.5479 5.97612 11.5174 5.98576 11.4853 5.997C11.4243 6.01787 11.3633 6.04036 11.3039 6.06284C11.1963 6.10459 11.0919 6.15116 10.9875 6.20094C10.8783 6.25393 10.7707 6.31174 10.6663 6.37276C10.5588 6.43539 10.456 6.50283 10.3548 6.57509C10.2825 6.62648 10.2119 6.67947 10.1428 6.73407C10.0674 6.79509 9.99511 6.85611 9.92445 6.92195C9.88591 6.95728 9.84898 6.99261 9.81044 7.02954L9.61453 7.22224L9.47482 7.36034L9.32227 7.51129L9.17614 7.65581L9.02038 7.80997L8.83892 7.98982L8.70564 8.1215L8.66067 8.16485C8.6398 8.18573 8.61732 8.20821 8.59483 8.22909L8.56272 8.2612L8.51294 8.30777C8.49367 8.32544 8.476 8.34149 8.45673 8.35916C7.97338 8.80397 7.43383 9.18455 6.85413 9.49447L6.9585 9.54265L7.0404 9.58119L7.12069 9.61812L7.19938 9.65345L7.28609 9.69199L7.38565 9.73534L7.482 9.77549L7.60725 9.82688L7.70842 9.86863C7.75981 9.8895 7.8128 9.91038 7.86419 9.93125C7.91236 9.95052 7.96214 9.9698 8.01192 9.98907C8.04886 10.0035 8.08579 10.0164 8.12272 10.0308C8.18696 10.0549 8.25119 10.0774 8.31382 10.1015L8.41016 10.1368C8.45513 10.1529 8.50009 10.1689 8.54666 10.185L8.65907 10.2235C8.71366 10.2412 8.76826 10.2604 8.82447 10.2781C8.88228 10.2974 8.94008 10.315 8.99789 10.3343C9.06855 10.3568 9.14081 10.3777 9.21147 10.4002C9.25964 10.4146 9.30782 10.4291 9.35439 10.4419C9.45073 10.4692 9.54708 10.4965 9.64343 10.5222C9.67876 10.5318 9.71248 10.5399 9.74781 10.5495C9.81365 10.5656 9.87949 10.5784 9.94533 10.5912C10.0208 10.6041 10.0963 10.6153 10.1717 10.6234C10.2745 10.6346 10.3757 10.641 10.4769 10.6426C10.5684 10.6442 10.6599 10.641 10.7498 10.6346C10.8366 10.6282 10.9217 10.6185 11.0052 10.6057C11.1208 10.588 11.2364 10.5623 11.3504 10.5318C11.4259 10.511 11.5014 10.4869 11.5752 10.4596C11.6427 10.4355 11.7101 10.4082 11.776 10.3777C11.8514 10.344 11.9269 10.3054 11.9992 10.2653C12.0345 10.246 12.0698 10.2251 12.1052 10.2026C12.1405 10.1818 12.1726 10.1593 12.2047 10.1384C12.2561 10.1031 12.3075 10.0677 12.3573 10.0292C12.4006 9.99709 12.4424 9.96337 12.4825 9.92804C12.5548 9.86542 12.6254 9.79797 12.6929 9.72732C12.7266 9.69199 12.7587 9.65666 12.7908 9.61973C12.831 9.57316 12.8711 9.52498 12.9081 9.47681C12.9386 9.43827 12.9675 9.39812 12.9964 9.35637C13.0767 9.24075 13.1505 9.12032 13.2164 8.99506L13.2919 8.84572L13.9631 7.50807L13.9711 7.49202C14.1927 7.01348 14.4946 6.58312 14.8656 6.21539Z" />
        </svg>}
      </button>)}
      <WhatsNewButton />
      {children}
      {open && <CommunityGroupDialog platform={open} onClose={() => setOpen(null)} />}
    </div>
  )
}
