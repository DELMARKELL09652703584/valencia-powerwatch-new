import { useEffect, useState } from 'react'
import { AlertCircle, Camera, CheckCircle2, Clock, ShieldCheck, Upload } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useLanguage } from '../../lib/i18n'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../ui/dialog'
import { Button } from '../ui/button'

export function VerificationStatus({ status, showLabel = false }) {
  const { t } = useLanguage()
  const normalized = ['pending', 'verified'].includes(status) ? status : 'unverified'

  const meta =
    status === 'verified'
      ? {
          text: t('Selfie approved'),
          style: 'border-emerald-200 bg-emerald-50 text-emerald-700',
          Icon: CheckCircle2,
        }
      : status === 'pending'
        ? {
            text: t('Awaiting selfie review'),
            style: 'border-amber-200 bg-amber-50 text-amber-800',
            Icon: Clock,
          }
        : status === 'rejected'
          ? {
              text: t('New selfie requested'),
              style: 'border-red-200 bg-red-50 text-red-700',
              Icon: AlertCircle,
            }
          : {
              text: t('Unverified'),
              style: 'border-slate-200 bg-slate-100 text-slate-700',
              Icon: ShieldCheck,
            }

  const StatusIcon = meta.Icon

  return (
    <span
      data-verification={normalized}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${meta.style}`}
    >
      <StatusIcon className="size-3.5 shrink-0" aria-hidden="true" />
      <span>{showLabel ? `${t('Account verification')}: ${meta.text}` : meta.text}</span>
    </span>
  )
}

export function ResidentVerification({ userId }) {
  const { t } = useLanguage()
  const [request, setRequest] = useState()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [fileName, setFileName] = useState('')

  useEffect(() => {
    if (!supabase || !userId) return
    let active = true
    supabase.from('resident_verifications').select('status,reason').eq('user_id', userId)
      .order('submitted_at', { ascending: false }).limit(1)
      .then(({ data, error }) => { if (active && !error) setRequest(data?.[0] || null) })
    return () => { active = false }
  }, [userId])

  async function upload(event) {
    event.preventDefault()
    const file = event.currentTarget.elements.selfie.files[0]
    if (!file || busy) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5242880) {
      setMessage(t('Choose a JPG, PNG or WebP up to 5 MB.'))
      return
    }
    setBusy(true)
    setMessage('')
    const bucket = supabase.storage.from('resident-selfies')
    const path = userId + '/' + crypto.randomUUID() + '.' + file.type.split('/')[1]
    try {
      const result = await bucket.upload(path, file)
      if (result.error) throw result.error
      const { error } = await supabase.from('resident_verifications').insert({ user_id: userId, object_path: path })
      if (error) {
        await bucket.remove([path])
        throw error
      }
      setFileName('')
      setRequest({ status: 'pending' })
    } catch {
      setMessage(t('Could not submit the selfie. Check your connection and retry.'))
    } finally { setBusy(false) }
  }

  if (request === undefined) return null

  return (
    <section className="pw-card pw-fade-up mt-4 space-y-3 p-4 sm:p-5 text-xs leading-5 text-brand-navy">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-tint text-brand-blue">
            <ShieldCheck className="size-4.5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-sm font-bold text-brand-navy">{t('Account verification')}</h2>
            <p className="text-[11px] text-brand-muted">{t('Optional resident identity check')}</p>
          </div>
        </div>
        <VerificationStatus status={request?.status} />
      </div>

      {request?.reason && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-950 break-words">
          {request.reason}
        </div>
      )}

      {(!request || request.status === 'rejected') && (
        <form onSubmit={upload} className="space-y-3 pt-1">
          <div className="space-y-1 rounded-xl border border-brand-line/70 bg-brand-paper/60 p-3 text-[11px] leading-4.5 text-brand-muted">
            <p>{t('Optional. An administrator will review your selfie. It stays in private storage. You can report outages without it.')}</p>
            <p className="font-medium text-brand-ink">{t('Use good lighting and keep your face in the frame. Only include yourself.')}</p>
          </div>

          <label className="group relative flex cursor-pointer items-center gap-3 rounded-xl border-2 border-dashed border-brand-line bg-white p-3 transition-colors hover:border-brand-blue/50 hover:bg-brand-paper/40">
            <span className="pointer-events-none grid size-9 shrink-0 place-items-center rounded-lg bg-brand-tint text-brand-blue">
              <Upload className="size-4" aria-hidden="true" />
            </span>
            <div className="pointer-events-none min-w-0 flex-1">
              <span className="block text-xs font-bold text-brand-navy">{t('Choose a selfie')}</span>
              <span className="mt-0.5 block truncate text-[11px] text-brand-muted">
                {fileName || t('Choose a JPG, PNG or WebP up to 5 MB.')}
              </span>
            </div>
            <input
              required
              type="file"
              name="selfie"
              capture="user"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => setFileName(e.target.files?.[0]?.name || '')}
              className="absolute inset-0 z-10 m-0 size-full cursor-pointer opacity-0"
              aria-label={t('Choose a selfie')}
            />
          </label>

          <Button
            type="submit"
            disabled={busy}
            className="pw-interactive h-10 w-full gap-2 rounded-xl bg-brand-blue px-4 text-xs font-bold text-white shadow-xs hover:bg-brand-navy cursor-pointer"
          >
            <Camera className="size-4" aria-hidden="true" />
            <span>{t('Submit selfie')}</span>
          </Button>
          {message && (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              {message}
            </p>
          )}
        </form>
      )}
    </section>
  )
}

export function ReviewSelfie({ request, name, reload }) {
  const { t } = useLanguage()
  const [url, setUrl] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [loaded, setLoaded] = useState(false)

  async function run(approve) {
    setBusy(true)
    setFailed(false)
    try {
      if (approve === undefined) {
        const { data, error } = await supabase.storage.from('resident-selfies').createSignedUrl(request.object_path, 90)
        if (error) throw error
        setLoaded(false)
        setUrl(data.signedUrl)
      } else {
        const { error } = await supabase.rpc('review_resident', { p_id: request.id, p_approve: approve, p_reason: reason })
        if (error) throw error
        setUrl('')
        reload()
      }
    } catch { setFailed(true) } finally { setBusy(false) }
  }

  const error = failed && (
    <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-semibold text-red-700">
      {t('Review unavailable. Refresh and retry.')}
    </p>
  )

  if (request?.status !== 'pending') return <VerificationStatus status={request?.status} />

  return (
    <div className="space-y-1.5">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={() => run()}
        className="pw-interactive h-8 gap-1.5 rounded-lg border-brand-blue/30 bg-brand-tint/60 px-3 text-xs font-bold text-brand-blue hover:bg-brand-tint cursor-pointer"
      >
        <Camera className="size-3.5" aria-hidden="true" />
        <span>{t('Review selfie')}</span>
      </Button>
      {!url && error}
      <Dialog open={Boolean(url)} onOpenChange={open => { if (!open) setUrl('') }}>
        <DialogContent className="pw-modal-panel max-h-[90dvh] overflow-auto rounded-2xl border-brand-line bg-white p-5 sm:max-w-md">
          <DialogTitle className="text-base font-bold text-brand-navy">{t('Review selfie')}</DialogTitle>
          <DialogDescription className="text-xs font-medium text-brand-muted">{name}</DialogDescription>
          {url && (
            <div className="overflow-hidden rounded-xl border border-brand-line bg-slate-950/95 p-2">
              <img
                className="max-h-[38dvh] w-full rounded-lg object-contain"
                alt={t('Private selfie')}
                src={url}
                onLoad={() => setLoaded(true)}
                onError={() => setFailed(true)}
              />
            </div>
          )}
          <label className="block space-y-1.5 text-xs font-bold text-brand-navy">
            <span>{t('Reason for requesting a new selfie')}</span>
            <textarea
              className="block min-h-20 w-full rounded-xl border border-brand-line bg-white p-2.5 text-xs font-normal text-brand-ink placeholder:text-brand-muted focus:border-brand-blue focus:outline-none"
              maxLength={500}
              value={reason}
              onChange={event => setReason(event.target.value)}
            />
          </label>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button
              type="button"
              disabled={busy || !loaded}
              onClick={() => run(true)}
              className="pw-interactive h-9 flex-1 gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
            >
              <CheckCircle2 className="size-4" aria-hidden="true" />
              <span>{t('Approve selfie')}</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy || !reason.trim()}
              onClick={() => run(false)}
              className="pw-interactive h-9 flex-1 rounded-xl border-amber-300 bg-amber-50/70 px-3.5 text-xs font-bold text-amber-900 hover:bg-amber-100 cursor-pointer"
            >
              {t('Request new selfie')}
            </Button>
          </div>
          {error}
        </DialogContent>
      </Dialog>
    </div>
  )
}
