import { ChevronRight, ClipboardList, Copy, MapPin, Search } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Skeleton } from '../../components/ui/skeleton'
import { PortalMobileNav } from '../../components/layout/PortalMobileNav'
import { PortalHeader } from '../../components/layout/PortalHeader'
import { BellLink } from '../../components/layout/BellLink'
import { ResidentAssistant } from '../../components/resident/ResidentAssistant'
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

function ReportCard({ report, onDismissOffline, style }) {
  const { t, locale } = useLanguage()
  const time = new Date(report.createdAt).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' })
  const summary = t(getReportStageMeta(report).summary)

  return (
    <article style={style} className="pw-card-interactive pw-fade-up p-4 sm:p-5">
      <div className="flex flex-col gap-2">
        <div className="flex items-start justify-between gap-2">
          <h3 className="min-w-0 flex-1 text-sm font-bold leading-snug text-brand-navy sm:text-[15px]">
            {t('{type} in Brgy. {barangay}', { type: t(report.outageType), barangay: report.barangay })}
          </h3>
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
            {report.isOfflinePending && <OfflinePendingBadge status={report.offlineStatus} />}
            {report.isDemo && <ReportDemoBadge />}
            {report.isDuplicate && <ReportDuplicateBadge />}
            <ReportStatusBadge tone={report.tone} status={report.status} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-brand-muted">
          <span className="inline-flex items-center gap-1">
            <MapPin className="size-3.5 shrink-0 text-brand-blue" aria-hidden="true" />
            {t('Brgy. {barangay}', { barangay: report.barangay })}
            {report.pinnedLocation && !String(report.pinnedLocation).toLowerCase().startsWith(`brgy. ${String(report.barangay || '').toLowerCase()}`)
              ? ` · ${report.pinnedLocation}`
              : ''}
          </span>
          <span>·</span>
          <span className="tabular-nums">{new Date(report.createdAt).toLocaleDateString(locale, { month: 'short', day: 'numeric', year: 'numeric' })}</span>
        </div>
      </div>
      <p className="mt-2.5 max-w-[48ch] text-xs leading-5 text-brand-muted sm:text-sm sm:leading-6">
        {t('Reported at {time}. {summary}', { time, summary })}
      </p>
      {report.isOfflinePending && (
        <div
          className={`mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-[11px] font-medium leading-4 sm:text-xs ${
            report.offlineStatus === 'failed'
              ? 'border-[#f3c7c3] bg-[#fef3f2] text-[#912018]'
              : report.offlineStatus === 'syncing'
                ? 'border-brand-blue/25 bg-[#eef3ff] text-brand-navy'
                : 'border-amber-200 bg-amber-50/90 text-amber-900'
          }`}
        >
          <span className="min-w-0 flex-1 break-words">
            {report.offlineStatus === 'failed'
              ? t(report.offlineError || 'This offline update could not be synced.')
              : report.offlineStatus === 'syncing'
                ? t('Synchronizing your saved report with the Admin Portal now…')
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
      {report.masterReference && (
        <p className="mt-2.5 flex items-start gap-1.5 rounded-xl border border-amber-200 bg-amber-50/90 px-2.5 py-2 text-[11px] font-medium leading-4 text-amber-900 sm:text-xs sm:leading-5">
          <Copy className="mt-0.5 size-3.5 shrink-0 text-amber-700" aria-hidden="true" />
          <span>{t('Linked to an existing report in your area — crews are coordinating one response.')}</span>
        </p>
      )}
      <ReportTimeline progress={report.progress} tone={report.tone} />
      <div className="mt-3 flex items-center justify-between border-t border-brand-line/80 pt-2.5">
        <span className="text-[11px] font-semibold tracking-[.03em] text-brand-muted tabular-nums">{report.id}</span>
        <a href={`/community/reports/${report.id}`} className="pw-interactive inline-flex min-h-10 items-center gap-1 rounded-xl bg-brand-tint/60 px-3 text-xs font-bold text-brand-blue no-underline hover:bg-brand-tint hover:text-brand-navy">
          {t('View details')} <ChevronRight className="size-3.5" aria-hidden="true" />
        </a>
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

      <main id="main-content" tabIndex={-1} className="mx-auto max-w-3xl px-3.5 pb-32 pt-5 sm:px-5 sm:pt-7 md:pb-10">
        <div className="mb-4">
          <h1 className="portal-title">{t('My Reports')}</h1>
          <p className="mt-1 text-xs leading-relaxed text-brand-muted sm:text-sm">{t('Track your submitted reports and their status.')}</p>
        </div>

        <div className="mb-4 grid grid-cols-3 gap-2.5 sm:gap-3">
          {[
            [String(reports.length), 'Total', 'text-brand-navy'],
            [String(activeCount), 'Active', 'text-brand-blue'],
            [String(resolvedCount), 'Resolved', 'text-[#137a48]'],
          ].map(([value, label, color], index) => (
            <div key={label} style={{ animationDelay: `${index * 55}ms` }} className="pw-card pw-fade-up px-3.5 py-3">
              <strong className={`block text-xl font-bold leading-none tabular-nums ${color}`}>{value}</strong>
              <span className="mt-1.5 block text-xs font-semibold text-brand-muted">{t(label)}</span>
            </div>
          ))}
        </div>

        <ReportOutageLink />

        <section aria-labelledby="report-history-heading">
          <div className="mb-2.5 flex items-center justify-between gap-3">
            <h2 id="report-history-heading" className="text-sm font-bold tracking-[-0.015em] text-brand-navy sm:text-base">{t('Report history')}</h2>
            <span className="text-xs font-semibold text-brand-muted">{isLoading ? t('Loading…') : loadError ? t('Unavailable') : t('{count} reports', { count: visibleReports.length })}</span>
          </div>
          <label className="mb-3 flex min-h-11 items-center gap-2.5 rounded-2xl border border-brand-line bg-white px-3.5 text-sm text-brand-muted shadow-2xs focus-within:border-brand-blue focus-within:ring-2 focus-within:ring-brand-blue/15">
            <Search className="size-4 shrink-0" aria-hidden="true" />
            <span className="sr-only">{t('Search reports')}</span>
            <input className="min-w-0 flex-1 bg-transparent text-sm text-brand-navy outline-none placeholder:text-brand-muted" type="search" placeholder={t('Search by place or report ID')} value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>
          <div className="mb-3.5 flex gap-1.5 overflow-x-auto pb-1 scrollbar-none sm:gap-2">
            {filters.map(({ label, matches }) => {
              const count = reports.filter(matches).length
              return <button key={label} type="button" aria-pressed={filter === label} onClick={() => setFilter(label)} className={`pw-interactive min-h-10 shrink-0 rounded-full px-3.5 py-2 text-xs font-bold cursor-pointer ${filter === label ? 'bg-brand-blue text-white shadow-xs' : 'border border-brand-line bg-white text-brand-muted hover:border-brand-blue/35 hover:text-brand-navy'}`}>{t(label)} <span className="opacity-80">{count}</span></button>
            })}
          </div>

          <div className="space-y-2.5 sm:space-y-3">
            {isLoading && (
              <div role="status" aria-busy="true" className="space-y-2.5">
                {[0, 1].map((item) => (
                  <div key={item} className="pw-card space-y-3 p-4 sm:p-5">
                    <div className="flex items-center justify-between gap-2">
                      <Skeleton className="h-4 w-44" />
                      <Skeleton className="h-6 w-20 rounded-full" />
                    </div>
                    <Skeleton className="h-3.5 w-36" />
                    <Skeleton className="h-2.5 w-full rounded-full" />
                  </div>
                ))}
                <span className="sr-only">{t('Loading your reports…')}</span>
              </div>
            )}
            {!isLoading && loadError && (
              <div className="rounded-2xl border border-[#f3c7c3] bg-white px-5 py-10 text-center">
                <p className="text-sm font-bold text-[#b42318]">{t(loadError)}</p>
                <button type="button" className="mt-2 text-xs font-bold text-brand-blue underline underline-offset-4" onClick={retryLoad}>{t('Try again')}</button>
              </div>
            )}
            {!isLoading && !loadError && visibleReports.map((report, index) => (
              <ReportCard
                key={report.id}
                report={report}
                onDismissOffline={handleDismissOffline}
                style={{ animationDelay: `${Math.min(index, 5) * 45}ms` }}
              />
            ))}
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
      <ResidentAssistant />
      <PortalMobileNav role="resident" />
    </div>
  )
}
