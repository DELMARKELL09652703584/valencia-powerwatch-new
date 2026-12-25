import { useEffect, useState } from 'react'
import { Camera, ShieldCheck } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useLanguage } from '../../lib/i18n'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../ui/dialog'
import { Button } from '../ui/button'

export function VerificationStatus({ status }) {
  const { t } = useLanguage()
  return <span data-verification={['pending', 'verified'].includes(status) ? status : 'unverified'} className={status === 'verified' ? 'font-semibold text-emerald-700' : 'font-semibold text-brand-muted'}>
    {status === 'verified' ? t('Selfie approved') : status === 'pending' ? t('Awaiting selfie review')
      : status === 'rejected' ? t('New selfie requested') : t('Unverified')}
  </span>
}

export function ResidentVerification({ userId }) {
  const { t } = useLanguage()
  const [request, setRequest] = useState()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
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
      setRequest({ status: 'pending' })
    } catch {
      setMessage(t('Could not submit the selfie. Check your connection and retry.'))
    } finally { setBusy(false) }
  }

  if (request === undefined) return null
  return <section className="pw-card mt-4 space-y-2 p-4 text-xs leading-5">
    <h2 className="flex items-center gap-2 text-sm font-bold text-brand-navy"><ShieldCheck size={18} />{t('Account verification')}</h2>
    <VerificationStatus status={request?.status} />
    {request?.reason && <p className="break-words">{request.reason}</p>}
    {(!request || request.status === 'rejected') && <form onSubmit={upload} className="space-y-3">
      <p>{t('Optional. An administrator will review your selfie. It stays in private storage. You can report outages without it.')}</p>
      <p>{t('Use good lighting and keep your face in the frame. Only include yourself.')}</p>
      <input required type="file" name="selfie" capture="user" accept="image/jpeg,image/png,image/webp" className="block w-full min-w-0" aria-label={t('Choose a selfie')} />
      <Button type="submit" disabled={busy}><Camera />{t('Submit selfie')}</Button>
      {message && <p role="alert">{message}</p>}
    </form>}
  </section>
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
  const error = failed && <p role="alert" className="text-xs text-red-700">{t('Review unavailable. Refresh and retry.')}</p>
  if (request?.status !== 'pending') return <VerificationStatus status={request?.status} />
  return <>
    <Button disabled={busy} onClick={() => run()}>{t('Review selfie')}</Button>
    {!url && error}
    <Dialog open={Boolean(url)} onOpenChange={open => { if (!open) setUrl('') }}>
      <DialogContent className="max-h-[90dvh] overflow-auto bg-white">
        <DialogTitle>{t('Review selfie')}</DialogTitle>
        <DialogDescription>{name}</DialogDescription>
        {url && <img className="max-h-[38dvh] w-full object-contain" alt={t('Private selfie')} src={url} onLoad={() => setLoaded(true)} onError={() => setFailed(true)} />}
        <label className="text-sm">{t('Reason for requesting a new selfie')}
          <textarea className="block w-full rounded-lg border p-2" maxLength={500} value={reason} onChange={event => setReason(event.target.value)} />
        </label>
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy || !loaded} onClick={() => run(true)}>{t('Approve selfie')}</Button>
          <Button variant="outline" disabled={busy || !reason.trim()} onClick={() => run(false)}>{t('Request new selfie')}</Button>
        </div>
        {error}
      </DialogContent>
    </Dialog>
  </>
}
