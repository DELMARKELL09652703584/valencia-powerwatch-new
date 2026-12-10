import { ChevronRight, ClipboardList, Copy, MapPin, Search } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { PortalMobileNav } from '../../components/layout/PortalMobileNav'
import { PortalHeader } from '../../components/layout/PortalHeader'
import { BellLink } from '../../components/layout/BellLink'
import { useLanguage } from '../../lib/i18n'
import { dismissOutboxItem, OFFLINE_SYNC_COMPLETE_EVENT } from '../../lib/offlineQueue'
import { getReportStageMeta, isActiveReportStage, loadReports } from '../../lib/reports'
import { OfflinePendingBadge, ReportDemoBadge, ReportDuplicateBadge, ReportOutageLink, ReportStatusBadge, ReportTimeline } from '../../components/resident/reportView'

const filters = [
  { label: 'All', matches: () => true },
  { label: 'Submitted', matches: (report) => report.tone === 'submitted' },
  { label: 'Verified', matches: (report) => report.tone === 'verified' },
  { label: 'Dispatched', matches: (report) => report.tone === 'dispatched' },
  { label: 'Arrived', matches: (report) => report.tone === 'arrived' },
  { label: 'Resolved', matches: (report) => report.tone === 'resolved' },
  { label: 'Duplicate', matches: (report) => Boolean(report.isDuplicate) },
]

function ReportCard({ report, onDismissOffline }) {
  const { t, locale } = useLanguage()
  const time = new Date(report.createdAt).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' })
  const summary = t(getReportStageMeta(report).summary)

  return (
    <article className="rounded-2xl border border-brand-line bg-white p-3.5 shadow-[0_6px_18px_rgba(23,43,104,0.04)] sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="max-w-[22ch] text-[13px] font-extrabold leading-tight text-brand-navy sm:text-sm">
            {t('{type} in Brgy. {barangay}', { type: t(report.outageType), barangay: report.barangay })}
          </h3>
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] font-medium text-brand-muted sm:text-xs">
            <span className="inline-flex items-center gap-1"><MapPin className="size-3 text-brand-blue" aria-hidden="true" />{t('Brgy. {barangay}', { barangay: report.barangay })}</span>
            <span>·</span>
            <span>{new Date(report.createdAt).toLocaleDateString(locale, { month: 'short', day: 'numeric', year: 'numeric' })}</span>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
          {report.isOfflinePending && <OfflinePendingBadge status={report.offlineStatus} />}
          {report.isDemo && <ReportDemoBadge />}
          {report.isDuplicate && <ReportDuplicateBadge />}
          <ReportStatusBadge tone={report.tone} status={report.status} />
        </div>
      </div>
      <p className="mt-3 max-w-[48ch] text-[11px] leading-4 text-brand-muted sm:text-sm sm:leading-6">
        {t('Reported at {time}. {summary}', { time, summary })}
      </p>
      {report.isOfflinePending && (
        <div
          className={`mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-[11px] font-medium leading-4 sm:text-xs ${
            report.offlineStatus === 'failed'
              ? 'border-[#f3c7c3] bg-[#fef3f2] text-[#912018]'
              : 'border-amber-200 bg-amber-50/90 text-amber-900'
          }`}
        >
          <span className="min-w-0 flex-1 break-words">
            {report.offlineStatus === 'failed'
              ? t(report.offlineError || 'This offline update could not be synced.')
              : t('Saved offline on this device — will upload automatically when signal returns.')}
          </span>
          {report.offlineStatus === 'failed' && onDismissOffline && (
            <button
              type="button"
              onClick={() => onDismissOffline(report.offlineQueueId)}
              className="shrink-0 rounded-lg border border-current/25 bg-white/80 px-2 py-1 text-[11px] font-bold hover:bg-white cursor-pointer"
            >
              {t('Dismiss')}
            </button>
          )}
        </div>
      )}
      {report.isDuplicate && (
        <p className="mt-2.5 flex items-start gap-1.5 rounded-xl border border-amber-200 bg-amber-50/90 px-2.5 py-2 text-[11px] font-medium leading-4 text-amber-900 sm:text-xs sm:leading-5">
          <Copy className="mt-0.5 size-3.5 shrink-0 text-amber-700" aria-hidden="true" />
          <span>{t('Linked to an existing report in your area — crews are coordinating one response.')}</span>
        </p>
      )}
      <ReportTimeline progress={report.progress} />
      <div className="mt-3 flex items-center justify-between border-t border-brand-line pt-2.5">
        <span className="text-[9px] font-semibold tracking-[.04em] text-brand-muted sm:text-[11px]">{report.id}</span>
        {report.isOfflinePending ? (
          <span className="inline-flex min-h-11 items-center px-2 text-xs font-bold text-amber-800">
            {report.offlineStatus === 'failed' ? t('Sync failed') : t('Waiting to upload')}
          </span>
        ) : (
          <a href={`/community/reports/${report.id}`} className="inline-flex min-h-11 items-center gap-0.5 rounded-lg px-2 text-xs font-bold text-brand-blue no-underline hover:text-brand-navy">
            {t('View details')} <ChevronRight className="size-3" aria-hidden="true" />
          </a>
        )}
      </div>
    </article>
  )
}

export default function ResidentReports() {
  const { t } = useLanguage()
  const [reports, setReports] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [filter, setFilter] = useState('All')
  const [query, setQuery] = useState('')

  useEffect(() => {
    let active = true

    loadReports()
      .then((savedReports) => {
        if (active) setReports(savedReports)
      })
      .catch(() => {
        if (active) {
          setReports([])
          setLoadError('We could not load your reports. Check your connection and try again.')
        }
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })

    return () => {
      active = false
    }
  }, [reloadKey])

  const retryLoad = () => {
    setLoadError('')
    setIsLoading(true)
    setReloadKey((value) => value + 1)
  }

  useEffect(() => {
    const refresh = () => setReloadKey((value) => value + 1)
    window.addEventListener(OFFLINE_SYNC_COMPLETE_EVENT, refresh)
    return () => {
      window.removeEventListener(OFFLINE_SYNC_COMPLETE_EVENT, refresh)
    }
  }, [])

  const handleDismissOffline = async (queueId) => {
    if (!queueId) return
    await dismissOutboxItem(queueId)
    setReloadKey((value) => value + 1)
  }

  const visibleReports = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase()
    const selectedFilter = filters.find((option) => option.label === filter)
    return reports.filter((report) => {
      const matchesFilter = selectedFilter?.matches(report)
      const matchesQuery = !normalizedQuery || [report.id, report.title, report.location, report.status, report.isDuplicate ? 'duplicate' : ''].some((value) => String(value ?? '').toLowerCase().includes(normalizedQuery))
      return matchesFilter && matchesQuery
    })
  }, [filter, query, reports])
  const activeCount = reports.filter((report) => isActiveReportStage(report)).length
  const resolvedCount = reports.filter((report) => report.tone === 'resolved').length

  return (
    <div className="min-h-screen overflow-x-clip bg-brand-paper text-brand-navy">
      <PortalHeader>
        <BellLink />
      </PortalHeader>

      <main id="main-content" tabIndex={-1} className="mx-auto max-w-3xl px-3 pb-32 pt-5 sm:px-5 sm:pt-8 md:pb-10">
        <div className="mb-4">
          <h1 className="portal-title">{t('My Reports')}</h1>
          <p className="mt-1 text-sm leading-6 text-brand-muted">{t('Track your submitted reports and their status.')}</p>
        </div>

        <div className="mb-3 grid grid-cols-3 gap-2 sm:mb-5 sm:gap-3">
          {[
            [String(reports.length), 'Total', 'text-brand-navy'],
            [String(activeCount), 'Active', 'text-brand-blue'],
            [String(resolvedCount), 'Resolved', 'text-[#137a48]'],
          ].map(([value, label, color]) => (
            <div key={label} className="rounded-xl border border-brand-line bg-white px-3 py-2.5 sm:rounded-2xl sm:px-4 sm:py-3">
              <strong className={`block text-lg font-extrabold leading-none ${color}`}>{value}</strong>
              <span className="mt-1 block text-xs font-semibold text-brand-muted">{t(label)}</span>
            </div>
          ))}
        </div>

        <ReportOutageLink />

        <section aria-labelledby="report-history-heading">
          <div className="mb-2 flex items-center justify-between gap-3 sm:mb-3">
            <h2 id="report-history-heading" className="text-base font-extrabold tracking-[-.02em] text-brand-navy sm:text-lg">{t('Report history')}</h2>
            <span className="text-[10px] font-semibold text-brand-muted sm:text-xs">{isLoading ? t('Loading…') : loadError ? t('Unavailable') : t('{count} reports', { count: visibleReports.length })}</span>
          </div>
          <label className="mb-2 flex min-h-12 items-center gap-2 rounded-xl border border-brand-line bg-white px-3 text-sm text-brand-muted focus-within:border-brand-blue focus-within:ring-2 focus-within:ring-brand-blue/20 sm:mb-3">
            <Search className="size-3.5 sm:size-4" aria-hidden="true" />
            <span className="sr-only">{t('Search reports')}</span>
            <input className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-brand-muted" type="search" placeholder={t('Search by place or report ID')} value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>
          <div className="mb-3 flex gap-1.5 overflow-x-auto pb-1 sm:gap-2">
            {filters.map(({ label, matches }) => {
              const count = reports.filter(matches).length
              return <button key={label} type="button" aria-pressed={filter === label} onClick={() => setFilter(label)} className={`min-h-11 shrink-0 rounded-full px-3 py-2 text-xs font-bold transition-colors ${filter === label ? 'bg-brand-blue text-white' : 'border border-brand-line bg-white text-brand-muted hover:border-brand-line'}`}>{t(label)} <span className="opacity-80">{count}</span></button>
            })}
          </div>

          <div className="space-y-2.5 sm:space-y-3">
            {isLoading && <div className="rounded-2xl border border-brand-line bg-white px-5 py-10 text-center text-sm font-semibold text-brand-muted">{t('Loading your reports…')}</div>}
            {!isLoading && loadError && (
              <div className="rounded-2xl border border-[#f3c7c3] bg-white px-5 py-10 text-center">
                <p className="text-sm font-bold text-[#b42318]">{t(loadError)}</p>
                <button type="button" className="mt-2 text-xs font-bold text-brand-blue underline underline-offset-4" onClick={retryLoad}>{t('Try again')}</button>
              </div>
            )}
            {!isLoading && !loadError && visibleReports.map((report) => <ReportCard key={report.id} report={report} onDismissOffline={handleDismissOffline} />)}
            {!isLoading && !loadError && visibleReports.length === 0 && (
              <div className="rounded-2xl border border-dashed border-brand-line bg-white px-5 py-10 text-center">
                <ClipboardList className="mx-auto size-8 text-brand-muted" aria-hidden="true" />
                {reports.length === 0 ? (
                  <>
                    <p className="mt-3 text-sm font-bold text-brand-muted">{t("You haven't submitted any reports yet.")}</p>
                    <a href="/community/reports/new" className="mt-2 inline-block text-xs font-bold text-brand-blue underline underline-offset-4">{t('Report an interruption')}</a>
                  </>
                ) : (
                  <>
                    <p className="mt-3 text-sm font-bold text-brand-muted">{t('No reports match this filter.')}</p>
                    <button type="button" className="mt-2 text-xs font-bold text-brand-blue underline underline-offset-4" onClick={() => { setFilter('All'); setQuery('') }}>{t('Show all reports')}</button>
                  </>
                )}
              </div>
            )}
          </div>
        </section>
      </main>
      <PortalMobileNav role="resident" />
    </div>
  )
}
