import { useState } from 'react'
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileText,
  Image as ImageIcon,
  Info,
  Layers,
  LocateFixed,
  MapPin,
  MapPinOff,
  Maximize2,
  Plus,
  Search,
  Sparkles,
  Video,
  X,
} from 'lucide-react'
import { GpsStatusBanner } from '../../common/GpsStatusBanner'
import { IssueTags } from '../../common/IncidentFields'
import { formatDateTime } from '../../../lib/formatters'
import {
  VERIFIED_VALENCIA_PLACES,
  getBarangayDirectoryOptions,
  suggestValenciaPlaces,
  valenciaBarangays,
} from '../../../lib/geo'
import { useLanguage } from '../../../lib/i18n'
import { priorityLabels, reportPriorities } from '../../../lib/reports'
import { AlreadyReportedBanner } from '../reportView'
import { SubmitLocationMap } from './SubmitLocationMap'
import { MAX_INLINE_AI_VIDEO_BYTES, outageTypes, toDateTimeLocalValue } from './evidenceUtils'

const fieldClass =
  'min-h-11 w-full min-w-0 max-w-full rounded-xl border border-brand-line bg-brand-paper/45 px-3.5 py-2.5 text-sm font-medium text-brand-navy shadow-2xs transition-colors placeholder:text-brand-muted/85 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/15 focus:outline-none'

const selectClass = `${fieldClass} appearance-none pr-9 font-semibold cursor-pointer`

const labelClass = 'block text-[11px] font-bold uppercase tracking-wider text-brand-muted'

/** Step 1: Optional photo/video capture and AI evidence pre-fill controls. */
export function SubmitEvidenceStep({
  photos,
  isProcessingPhoto,
  isAnalyzingAi,
  photoError,
  aiError,
  cooldownSeconds,
  isIrrelevantMedia,
  rejectionReason,
  cameraInputRef,
  videoInputRef,
  fileInputRef,
  onRemovePhoto,
  onRunAiAnalysis,
}) {
  const { t } = useLanguage()

  return (
    <div key="step-1" className="pw-fade-up space-y-3.5">
      <section className="pw-card p-3.5 sm:p-4 space-y-3.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-brand-navy">{t('Evidence')}</h2>
            <p className="mt-0.5 text-xs text-brand-muted leading-relaxed">
              {t('Photos or a short video help the team verify your report faster. This step is optional.')}
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-brand-paper px-2.5 py-0.5 text-[11px] font-bold text-brand-muted tabular-nums">
            {photos.length}/3
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => cameraInputRef.current?.click()}
            disabled={isProcessingPhoto || isAnalyzingAi || photos.length >= 3}
            className="pw-interactive flex min-h-24 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-brand-line bg-brand-paper/45 p-3 text-center hover:border-brand-blue/40 hover:bg-brand-tint/40 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
          >
            <div className="grid size-10 place-items-center rounded-xl bg-brand-tint text-brand-blue">
              <Camera className="size-5" aria-hidden="true" />
            </div>
            <span className="text-xs font-bold text-brand-navy">{t('Take photo')}</span>
          </button>

          <button
            type="button"
            onClick={() => videoInputRef.current?.click()}
            disabled={isProcessingPhoto || isAnalyzingAi || photos.length >= 3}
            className="pw-interactive flex min-h-24 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-brand-line bg-brand-paper/45 p-3 text-center hover:border-brand-blue/40 hover:bg-brand-tint/40 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
          >
            <div className="grid size-10 place-items-center rounded-xl bg-brand-tint text-brand-blue">
              <Video className="size-5" aria-hidden="true" />
            </div>
            <span className="text-xs font-bold text-brand-navy">{t('Record video')}</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isProcessingPhoto || isAnalyzingAi || photos.length >= 3}
            className="pw-interactive col-span-2 flex min-h-11 items-center justify-center gap-2 rounded-xl border border-brand-blue/25 bg-brand-tint/55 px-3 text-xs font-bold text-brand-blue hover:bg-brand-tint cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
          >
            <ImageIcon className="size-4" aria-hidden="true" />
            <span>{t('Upload photo or video')}</span>
          </button>
        </div>

        {photoError && <p className="text-xs font-semibold text-[#b42318]">{t(photoError)}</p>}

        {(photos.length > 0 || isProcessingPhoto) && (
          <div className="border-t border-brand-line/70 pt-3">
            <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-brand-muted">
              {t('Added ({count} of 3)', { count: photos.length })}
              {isProcessingPhoto ? ` · ${t('Processing…')}` : ''}
            </h3>
            <div className="flex flex-wrap items-center gap-2.5">
              {photos.map((photo) => (
                <div
                  key={photo.id}
                  className="pw-pop-in relative flex size-20 items-center justify-center rounded-xl border border-brand-line bg-brand-tint text-brand-blue shadow-2xs"
                >
                  {photo.kind === 'video' ? (
                    <>
                      <video
                        src={photo.previewUrl}
                        muted
                        playsInline
                        preload="metadata"
                        className="size-full rounded-xl object-cover"
                      />
                      <span className="pointer-events-none absolute inset-0 grid place-items-center rounded-xl bg-black/25">
                        <Video className="size-5 text-white" aria-hidden="true" />
                      </span>
                    </>
                  ) : (
                    <img
                      src={photo.previewUrl}
                      alt={photo.label || t('Uploaded evidence')}
                      className="size-full rounded-xl object-cover"
                    />
                  )}

                  <button
                    type="button"
                    onClick={() => onRemovePhoto(photo.id)}
                    className="absolute -right-1.5 -top-1.5 z-10 grid size-6 place-items-center rounded-full border border-brand-line bg-white text-brand-muted shadow-xs hover:bg-red-50 hover:text-red-600 cursor-pointer"
                    aria-label={photo.label ? t('Remove {label}', { label: photo.label }) : t('Remove attachment')}
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}

              {photos.length < 3 && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isProcessingPhoto}
                  className="pw-interactive grid size-20 place-items-center rounded-xl border border-dashed border-brand-line bg-brand-paper/50 text-brand-blue hover:bg-brand-tint/50 cursor-pointer disabled:cursor-wait disabled:opacity-50"
                  aria-label={t('Add photo or video')}
                >
                  <Plus className="size-5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      {photos.length > 0 && (
        <div className="rounded-2xl border border-brand-yellow/60 bg-brand-yellow/10 p-3.5 shadow-2xs">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl bg-brand-yellow text-brand-navy shadow-2xs">
              <Sparkles className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-brand-navy">{t('Auto-fill report details with AI')}</p>
              <p className="mt-0.5 text-xs leading-relaxed text-brand-muted">
                {t('AI will scan your evidence to detect the interruption type, priority, time and location. You can review and edit everything.')}
              </p>
              {photos.some((item) => item.kind === 'video') && (
                <p className="mt-1 text-[11px] font-semibold text-brand-blue">
                  {photos.some((item) => item.kind === 'video' && (item.file?.size || 0) > MAX_INLINE_AI_VIDEO_BYTES)
                    ? t('Videos over 14 MB are scanned via sampled keyframes.')
                    : t('Video clips up to 14 MB are analyzed with full motion and audio.')}
                </p>
              )}
              <button
                type="button"
                onClick={onRunAiAnalysis}
                disabled={isAnalyzingAi || isProcessingPhoto || cooldownSeconds > 0}
                className="pw-interactive mt-2.5 inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-brand-navy px-3.5 text-xs font-bold text-white shadow-xs hover:bg-brand-blue cursor-pointer disabled:cursor-wait disabled:opacity-60"
              >
                <Sparkles className={`size-3.5 text-brand-yellow ${isAnalyzingAi ? 'animate-pulse' : ''}`} aria-hidden="true" />
                <span>
                  {isAnalyzingAi
                    ? t('Analyzing evidence…')
                    : cooldownSeconds > 0
                    ? t('Wait {seconds}s', { seconds: cooldownSeconds })
                    : t('Analyze with AI')}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {isIrrelevantMedia && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="font-bold">{t('No electrical infrastructure detected')}</p>
            <p className="mt-0.5 leading-relaxed text-amber-800">
              {rejectionReason || t('The uploaded evidence does not appear to show power lines, poles, transformers, or an outage scene. Please upload a clear photo or video of the electrical issue, or report without attachments.')}
            </p>
          </div>
        </div>
      )}

      {aiError && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 p-3 text-xs text-red-900">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-red-600" aria-hidden="true" />
          <span className="leading-relaxed">{t(aiError)}</span>
        </div>
      )}

      <div className="flex items-start gap-2.5 rounded-2xl border border-brand-line/80 bg-brand-tint/65 p-3.5 text-xs leading-relaxed text-brand-navy">
        <Info className="mt-0.5 size-4 shrink-0 text-brand-blue" aria-hidden="true" />
        <span>
          {t('Show the transformer, lines or your meter if you can. Avoid faces and license plates.')}
        </span>
      </div>
    </div>
  )
}

/** Step 2: Outage classification, priority, timestamps, tags, and safety warnings. */
export function SubmitDetailsStep({
  aiAnalysisResult,
  isWebImageDetected,
  isGeofenceWarning,
  isStalePhoto,
  safetyWarning,
  outageType,
  setOutageType,
  issueTags,
  setIssueTags,
  alreadyReportedMatch,
  priority,
  setPriority,
  noticedAt,
  setNoticedAt,
  latestNoticeTime,
  setLatestNoticeTime,
  isNoticedAtValid,
  description,
  setDescription,
}) {
  const { t } = useLanguage()

  return (
    <div key="step-2" className="pw-fade-up space-y-3.5">
      {aiAnalysisResult && (
        <div
          className={`rounded-2xl border p-3.5 shadow-2xs ${
            aiAnalysisResult.usedFallback
              ? 'border-amber-200 bg-amber-50'
              : 'border-brand-blue/25 bg-[#f4f7ff]'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-bold ${
                aiAnalysisResult.usedFallback ? 'text-amber-900' : 'text-brand-blue'
              }`}
            >
              <Sparkles
                className={`size-3.5 ${aiAnalysisResult.usedFallback ? 'text-amber-600' : 'text-[#b88a00]'}`}
                aria-hidden="true"
              />
              {aiAnalysisResult.usedFallback
                ? t('Offline quick fill — please verify')
                : t('Filled in by AI — please review')}
            </span>
            {!aiAnalysisResult.usedFallback && (
              <span className="rounded-full bg-brand-blue/10 px-2.5 py-0.5 text-[11px] font-bold text-brand-blue">
                {t('{percent}% match', { percent: Math.round((aiAnalysisResult.confidence || 0.9) * 100) })}
              </span>
            )}
          </div>
          {aiAnalysisResult.usedFallback ? (
            <p className="mt-1 text-xs text-amber-800">
              {t('AI could not be reached, so fields were pre-filled from basic offline rules.')}
            </p>
          ) : (
            aiAnalysisResult.analysisMode && aiAnalysisResult.analysisMode !== 'images' && (
              <p className="mt-1 text-xs font-medium text-brand-blue">
                {aiAnalysisResult.analysisMode === 'full_video'
                  ? t('Full video motion and audio analyzed.')
                  : aiAnalysisResult.analysisMode === 'video_keyframes'
                    ? t('Video analyzed from sampled keyframes.')
                    : t('All attached photos and video analyzed.')}
              </p>
            )
          )}
          {aiAnalysisResult.skippedUnreadableCount > 0 && (
            <p className="mt-1 text-xs text-amber-800">
              {t('{count} attachment(s) could not be decoded and were skipped.', {
                count: aiAnalysisResult.skippedUnreadableCount,
              })}
            </p>
          )}
          {aiAnalysisResult.detectedComponents?.length > 0 && (
            <p className="mt-1 text-xs text-brand-muted">
              {t('Detected:')} {aiAnalysisResult.detectedComponents.join(', ')}
            </p>
          )}
        </div>
      )}

      {isWebImageDetected && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs leading-relaxed text-amber-900">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden="true" />
          <span>
            <strong>{t('Possible internet image.')}</strong>{' '}
            {t('This photo has no camera details. If it is safe, a live photo of the actual damage helps crews verify faster.')}
          </span>
        </div>
      )}

      {isGeofenceWarning && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 p-3.5 text-xs leading-relaxed text-red-900">
          <MapPinOff className="mt-0.5 size-4 shrink-0 text-red-600" aria-hidden="true" />
          <div>
            <p className="font-bold">{t('Location discrepancy detected')}</p>
            <p className="text-red-800">
              {t('This photo appears to have been taken outside Valencia City bounds. Please confirm your selected barangay and pin.')}
            </p>
          </div>
        </div>
      )}

      {isStalePhoto && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs leading-relaxed text-amber-900">
          <Clock className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden="true" />
          <div>
            <p className="font-bold">{t('Stale evidence advisory')}</p>
            <p className="text-amber-800">
              {t('This photo was captured over 24 hours ago. Please confirm it reflects the current ongoing outage.')}
            </p>
          </div>
        </div>
      )}

      {safetyWarning && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 p-3.5 text-xs font-bold leading-relaxed text-red-900">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-red-600" aria-hidden="true" />
          <span>{safetyWarning}</span>
        </div>
      )}

      <section className="pw-card p-3.5 sm:p-4 space-y-4">
        <div>
          <label htmlFor="interruption-type" className={`mb-1.5 ${labelClass}`}>
            {t('Interruption type')}
          </label>
          <div className="relative">
            <select
              id="interruption-type"
              value={outageType}
              onChange={(e) => setOutageType(e.target.value)}
              required
              className={selectClass}
            >
              <option value="" disabled>{t('Select a type')}</option>
              {outageTypes.map((type) => (
                <option key={type.id} value={type.id}>{t(type.label)}</option>
              ))}
            </select>
            <ChevronRight className="pointer-events-none absolute right-3.5 top-1/2 size-4 -translate-y-1/2 rotate-90 text-brand-muted" aria-hidden="true" />
          </div>
          {!outageType && (
            <p className="mt-1.5 text-xs font-medium text-brand-warning">{t('Choose the type that best matches what happened.')}</p>
          )}
          <IssueTags value={issueTags} onChange={setIssueTags} />
        </div>

        <div className="border-t border-brand-line/70 pt-3.5">
          <label htmlFor="report-priority" className={`mb-1.5 ${labelClass}`}>
            {t('Priority')}
          </label>
          <div className="relative">
            <select
              id="report-priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              className={selectClass}
            >
              {reportPriorities.map((option) => (
                <option key={option} value={option}>{t(priorityLabels[option])}</option>
              ))}
            </select>
            <ChevronRight className="pointer-events-none absolute right-3.5 top-1/2 size-4 -translate-y-1/2 rotate-90 text-brand-muted" aria-hidden="true" />
          </div>
          <p className="mt-1.5 text-xs text-brand-muted leading-relaxed">{t('High = whole house out; Medium = one room or appliance; Low = minor flicker.')}</p>
        </div>
      </section>

      {alreadyReportedMatch && <AlreadyReportedBanner match={alreadyReportedMatch} />}

      <section className="pw-card p-3.5 sm:p-4 space-y-4">
        <div>
          <label htmlFor="noticed-at" className={`mb-1.5 ${labelClass}`}>
            {t('Date and time noticed')}
          </label>
          <input
            id="noticed-at"
            type="datetime-local"
            value={noticedAt}
            max={latestNoticeTime}
            onChange={(e) => {
              setNoticedAt(e.target.value)
              setLatestNoticeTime(toDateTimeLocalValue())
            }}
            required
            aria-invalid={Boolean(noticedAt) && !isNoticedAtValid}
            aria-describedby={noticedAt && !isNoticedAtValid ? 'noticed-at-error' : undefined}
            className={`${fieldClass} font-semibold`}
          />
          {noticedAt && !isNoticedAtValid && (
            <p id="noticed-at-error" role="alert" className="mt-1.5 text-xs font-medium text-red-700">
              {t('Enter the date and time you noticed the outage. It cannot be in the future.')}
            </p>
          )}
        </div>

        <div className="border-t border-brand-line/70 pt-3.5">
          <label htmlFor="report-description" className={`mb-1.5 ${labelClass}`}>
            {t('Description (Optional)')}
          </label>
          <textarea
            id="report-description"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t('Add details that help the response team')}
            className="w-full rounded-xl border border-brand-line bg-brand-paper/45 p-3.5 text-sm text-brand-ink placeholder:text-brand-muted/85 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/15 focus:outline-none"
          />
        </div>
      </section>

      <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs leading-relaxed text-amber-950">
        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden="true" />
        <span>
          {t('Fallen wire or sparks? Keep away from it and call your local emergency number.')}
        </span>
      </div>
    </div>
  )
}

/** Step 3: Map pinning, device GPS capture, barangay lookup, and landmark details. */
export function SubmitLocationStep({
  pinPosition,
  mapRef,
  expandMapButtonRef,
  basemap = 'street',
  onToggleBasemap,
  onPickPin,
  onExpandMap,
  onUseCurrentLocation,
  isLocating,
  pinSource,
  coordinates,
  gpsUpdatedAt,
  gpsErrorState,
  gpsClockMs,
  locationMessage,
  isLocationError,
  canRestoreGpsPin = false,
  onRestoreSavedGpsPin,
  pinnedLocation,
  setPinnedLocation,
  isResolvingLocation,
  isSearchingPlace,
  onLocatePlace,
  barangay,
  onSelectBarangay,
  purok,
  purokStatus,
  onChangePurok,
  onSelectVerifiedPlace,
  onSelectDirectoryPurok,
  alreadyReportedMatch,
  activeBarangayReportsCount,
  landmark,
  setLandmark,
}) {
  const { t } = useLanguage()
  const [showPinSuggestions, setShowPinSuggestions] = useState(false)
  const [showDirectoryPicker, setShowDirectoryPicker] = useState(false)
  const [showPurokSuggestions, setShowPurokSuggestions] = useState(false)
  const placeSuggestions = showPinSuggestions
    ? suggestValenciaPlaces(pinnedLocation, barangay)
    : []
  const verifiedPlacesInBarangay = VERIFIED_VALENCIA_PLACES.filter((place) => place.barangay === barangay)
  const directory = getBarangayDirectoryOptions(barangay)
  const purokQuery = String(purok || '').trim().toLowerCase()
  const matchingPurokOptions =
    showPurokSuggestions && purokQuery.length >= 1
      ? [...directory.sitios, ...directory.puroks]
          .filter((item) => {
            const haystack = [item.label, item.displayLabel, item.note, ...(item.aliases || [])]
              .filter(Boolean)
              .join(' ')
              .toLowerCase()
            return haystack.includes(purokQuery) && item.label.toLowerCase() !== purokQuery
          })
          .slice(0, 6)
      : []

  const triggerLocate = (queryText = pinnedLocation) => {
    setShowPinSuggestions(false)
    onLocatePlace?.(queryText)
  }

  return (
    <div key="step-3" className="pw-fade-up space-y-3.5">
      {/* CARD 1: INTERACTIVE MAP, GPS CAPTURE & LOCATION SEARCH */}
      <section className="pw-card p-3 sm:p-3.5 space-y-3">
        <div className="relative z-0 h-48 w-full overflow-hidden rounded-xl border border-brand-line bg-brand-tint">
          <SubmitLocationMap pin={pinPosition} onPick={onPickPin} mapRef={mapRef} basemap={basemap} />

          <span className="pointer-events-none absolute left-2.5 top-2.5 z-[1000] max-w-[calc(100%-8.5rem)] truncate rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-bold text-brand-navy shadow-sm backdrop-blur-xs">
            {t('Tap the map or drag the pin')}
          </span>

          <div className="absolute right-2.5 top-2.5 z-[1000] flex items-center gap-1.5">
            {onToggleBasemap && (
              <button
                type="button"
                onClick={onToggleBasemap}
                aria-label={basemap === 'street' ? t('Satellite') : t('Street')}
                className="pw-interactive inline-flex h-9 items-center gap-1 rounded-xl border border-brand-line bg-white/95 px-2.5 text-[11px] font-bold text-brand-navy shadow-sm backdrop-blur-xs hover:bg-white cursor-pointer"
              >
                <Layers className="size-3.5 text-brand-blue" aria-hidden="true" />
                <span>{basemap === 'street' ? t('Satellite') : t('Street')}</span>
              </button>
            )}
            <button
              ref={expandMapButtonRef}
              type="button"
              onClick={onExpandMap}
              aria-label={t('Expand map')}
              className="pw-interactive grid size-9 place-items-center rounded-xl border border-brand-line bg-white/95 text-brand-blue shadow-sm backdrop-blur-xs hover:bg-white cursor-pointer"
            >
              <Maximize2 className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={onUseCurrentLocation}
          disabled={isLocating}
          className="pw-interactive flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-brand-blue/25 bg-brand-tint/60 px-3.5 text-xs font-bold text-brand-blue hover:bg-brand-tint cursor-pointer disabled:cursor-wait disabled:opacity-70"
        >
          <LocateFixed className={`size-4 ${isLocating ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>{isLocating ? t('Locating…') : t('Use my current location')}</span>
        </button>

        <GpsStatusBanner
          hasFix={pinSource === 'gps' && Boolean(coordinates)}
          accuracy={coordinates?.accuracy}
          updatedAt={gpsUpdatedAt}
          errorState={gpsErrorState}
          isLocating={isLocating}
          nowMs={gpsClockMs}
          compact
        />

        {locationMessage && (
          <div
            className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs leading-relaxed ${
              isLocationError
                ? 'border-amber-200 bg-amber-50 text-amber-900'
                : 'border-emerald-200 bg-emerald-50/75 text-[#137a48]'
            }`}
          >
            {isLocationError ? (
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            )}
            <div className="min-w-0 space-y-1">
              <p className="font-medium break-words">{locationMessage}</p>
              {canRestoreGpsPin && onRestoreSavedGpsPin && (
                <button
                  type="button"
                  onClick={onRestoreSavedGpsPin}
                  className="font-bold text-brand-blue underline underline-offset-2 hover:text-brand-navy cursor-pointer"
                >
                  {t('Keep my GPS pin instead')}
                </button>
              )}
            </div>
          </div>
        )}

        <div className="border-t border-brand-line/70 pt-3">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <label htmlFor="pinned-location" className={labelClass}>
              {t('Pinned location')}
            </label>
            <span className="text-[11px] font-semibold tabular-nums text-brand-muted">
              {pinPosition.lat.toFixed(4)}, {pinPosition.lng.toFixed(4)}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <input
              id="pinned-location"
              type="text"
              value={pinnedLocation}
              onFocus={() => setShowPinSuggestions(true)}
              onBlur={() => setTimeout(() => setShowPinSuggestions(false), 150)}
              onChange={(e) => {
                setPinnedLocation(e.target.value)
                setShowPinSuggestions(true)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  triggerLocate(pinnedLocation || barangay)
                }
              }}
              placeholder={t('Type Barangay or Purok, or tap the map')}
              required
              className="min-h-11 min-w-0 flex-1 rounded-xl border border-brand-line bg-brand-paper/45 px-3.5 py-2.5 text-sm font-medium text-brand-navy shadow-2xs transition-colors placeholder:text-brand-muted/85 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/15 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => triggerLocate(pinnedLocation || barangay)}
              disabled={isSearchingPlace}
              aria-label={t('Locate place on map')}
              className="pw-interactive inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-brand-blue px-3.5 text-xs font-bold text-white shadow-xs hover:bg-brand-navy cursor-pointer disabled:cursor-wait disabled:opacity-65"
            >
              <Search className={`size-3.5 ${isSearchingPlace ? 'animate-pulse' : ''}`} aria-hidden="true" />
              <span>{isSearchingPlace ? t('Locating…') : t('Locate')}</span>
            </button>
          </div>

          {placeSuggestions.length > 0 && (
            <div className="mt-2 rounded-xl border border-brand-line bg-white p-1.5 shadow-sm">
              <p className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-brand-muted">
                {t('Quick locate in Valencia City')}
              </p>
              <div className="space-y-0.5">
                {placeSuggestions.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onMouseDown={(event) => {
                      event.preventDefault()
                      triggerLocate(item.query || item.label)
                    }}
                    className="flex min-h-10 w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold text-brand-navy transition-colors hover:bg-brand-tint/70 cursor-pointer"
                  >
                    <MapPin className="size-3.5 shrink-0 text-brand-blue" aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {(isResolvingLocation || isSearchingPlace) && (
            <p className="mt-1.5 text-xs font-medium text-brand-blue">
              {isSearchingPlace ? t('Locating Barangay / Purok on the map…') : t('Finding the address…')}
            </p>
          )}
        </div>
      </section>

      {/* CARD 2: BARANGAY, PUROK/SITIO & LANDMARK CONFIRMATION */}
      <section className="pw-card p-3.5 sm:p-4 space-y-4">
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <label htmlFor="report-barangay" className={labelClass}>
              {t('Barangay')}
            </label>
            <button
              type="button"
              onClick={() => triggerLocate(barangay)}
              className="rounded-lg bg-brand-tint/65 px-2 py-0.5 text-[11px] font-bold text-brand-blue transition-colors hover:bg-brand-tint cursor-pointer"
            >
              {t('Pin Brgy. {barangay} center', { barangay })}
            </button>
          </div>
          <div className="relative">
            <select
              id="report-barangay"
              value={barangay}
              onChange={(e) => onSelectBarangay(e.target.value)}
              required
              className={selectClass}
            >
              {valenciaBarangays.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
            <ChevronRight className="pointer-events-none absolute right-3.5 top-1/2 size-4 -translate-y-1/2 rotate-90 text-brand-muted" aria-hidden="true" />
          </div>
        </div>

        <div className="border-t border-brand-line/70 pt-3.5">
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <label htmlFor="report-purok" className={labelClass}>
                {t('Purok / Sitio')}
              </label>
              {purokStatus === 'verified' ? (
                <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-[#137a48]">
                  {t('Verified map match')}
                </span>
              ) : purokStatus === 'manual' ? (
                <span className="inline-flex items-center rounded-full border border-brand-blue/20 bg-brand-tint px-2.5 py-0.5 text-[11px] font-bold text-brand-blue">
                  {t('Confirmed by you')}
                </span>
              ) : (purokStatus === 'coarse_gps' || purokStatus === 'unverified') && !String(purok || '').trim() ? (
                <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                  {t('Confirm your Purok / Sitio')}
                </span>
              ) : null}
            </div>

            {directory.totalCount > 0 && (
              <button
                type="button"
                onClick={() => setShowDirectoryPicker((open) => !open)}
                className="pw-interactive rounded-lg bg-brand-tint/65 px-2.5 py-1 text-[11px] font-bold text-brand-blue hover:bg-brand-tint cursor-pointer"
              >
                {showDirectoryPicker
                  ? t('Hide list')
                  : t('Browse list ({count})', { count: directory.totalCount })}
              </button>
            )}
          </div>

          <input
            id="report-purok"
            type="text"
            value={purok || ''}
            onFocus={() => setShowPurokSuggestions(true)}
            onBlur={() => setTimeout(() => setShowPurokSuggestions(false), 150)}
            onChange={(e) => {
              onChangePurok?.(e.target.value)
              setShowPurokSuggestions(true)
            }}
            placeholder={t('e.g., Purok Magsal, Purok 3, or Sitio name')}
            className={fieldClass}
          />

          {matchingPurokOptions.length > 0 && (
            <div className="mt-2 rounded-xl border border-brand-line bg-white p-1.5 shadow-sm">
              <p className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-brand-muted">
                {t('Recorded in Brgy. {barangay}', { barangay })}
              </p>
              <div className="space-y-0.5">
                {matchingPurokOptions.map((opt) => (
                  <button
                    key={`${opt.kind}-${opt.label}`}
                    type="button"
                    onMouseDown={(event) => {
                      event.preventDefault()
                      setShowPurokSuggestions(false)
                      setShowDirectoryPicker(false)
                      onSelectDirectoryPurok?.(opt.label)
                    }}
                    className="flex min-h-9 w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold text-brand-navy transition-colors hover:bg-brand-tint/70 cursor-pointer"
                  >
                    <span className="truncate">{opt.displayLabel}</span>
                    <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-brand-blue">
                      {opt.kind === 'sitio' ? t('Sitio') : t('Purok')}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {showDirectoryPicker && directory.totalCount > 0 && (
            <div className="pw-fade-up mt-2.5 space-y-3 rounded-xl border border-brand-line bg-brand-paper/65 p-3">
              {directory.sitios.length > 0 && (
                <div>
                  <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-brand-muted">
                    {t('Recorded Sitios & Villages')}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {directory.sitios.map((item) => {
                      const isSelected = purokQuery === item.label.toLowerCase()
                      return (
                        <button
                          key={`dir-sitio-${item.label}`}
                          type="button"
                          onClick={() => {
                            setShowDirectoryPicker(false)
                            onSelectDirectoryPurok?.(item.label)
                          }}
                          className={`pw-interactive min-h-8 rounded-full border px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                            isSelected
                              ? 'border-brand-blue bg-brand-blue text-white'
                              : 'border-brand-line bg-white text-brand-navy hover:border-brand-blue/35 hover:bg-brand-tint/55'
                          }`}
                        >
                          {item.displayLabel}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {directory.puroks.length > 0 && (
                <div>
                  <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-brand-muted">
                    {t('Recorded Purok numbers')}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {directory.puroks.map((item) => {
                      const isSelected = purokQuery === item.label.toLowerCase()
                      return (
                        <button
                          key={`dir-purok-${item.label}`}
                          type="button"
                          onClick={() => {
                            setShowDirectoryPicker(false)
                            onSelectDirectoryPurok?.(item.label)
                          }}
                          className={`pw-interactive min-h-8 rounded-full border px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                            isSelected
                              ? 'border-brand-blue bg-brand-blue text-white'
                              : 'border-brand-line bg-white text-brand-navy hover:border-brand-blue/35 hover:bg-brand-tint/55'
                          }`}
                        >
                          {item.displayLabel}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              <p className="text-[11px] leading-relaxed text-brand-muted">
                {t('Provisional barangay list — confirm local spelling or purok number with your barangay if different.')}
              </p>
            </div>
          )}

          {(purokStatus === 'coarse_gps' || purokStatus === 'unverified') && !String(purok || '').trim() ? (
            <p className="mt-1.5 text-xs leading-relaxed text-amber-800">
              {purokStatus === 'coarse_gps'
                ? t('GPS accuracy is low, so we left Purok blank instead of guessing a nearby area. Type your Purok / Sitio or choose one below.')
                : t('No verified purok boundary matched this pin yet. Type your actual Purok / Sitio below instead of relying on nearby areas.')}
            </p>
          ) : (
            <p className="mt-1.5 text-xs text-brand-muted">
              {t('Review or edit the Purok / Sitio so field crews navigate to your exact area.')}
            </p>
          )}

          {verifiedPlacesInBarangay.length > 0 && (
            <div className="mt-2.5">
              <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-brand-muted">
                {t('Verified areas in Brgy. {barangay}', { barangay })}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {verifiedPlacesInBarangay.map((place) => {
                  const isSelected = String(purok || '').trim().toLowerCase() === place.label.toLowerCase()
                  return (
                    <button
                      key={`${place.barangay}-${place.name}`}
                      type="button"
                      onClick={() => onSelectVerifiedPlace?.(place)}
                      className={`pw-interactive min-h-8 rounded-full border px-3 py-1 text-xs font-semibold cursor-pointer ${
                        isSelected
                          ? 'border-brand-blue bg-brand-blue text-white shadow-2xs'
                          : 'border-brand-line bg-brand-paper/65 text-brand-navy hover:border-brand-blue/35 hover:bg-brand-tint/60'
                      }`}
                    >
                      {place.label}
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </div>

        <div className="border-t border-brand-line/70 pt-3.5">
          <label htmlFor="report-landmark" className={`mb-1.5 ${labelClass}`}>
            {t('Street or landmark')}
          </label>
          <input
            id="report-landmark"
            type="text"
            value={landmark}
            onChange={(e) => setLandmark(e.target.value)}
            placeholder={t('e.g., near the chapel, Purok 3')}
            className={fieldClass}
          />
        </div>
      </section>

      {alreadyReportedMatch ? (
        <div className="pw-fade-up">
          <AlreadyReportedBanner match={alreadyReportedMatch} />
        </div>
      ) : activeBarangayReportsCount > 0 && (
        <div className="pw-fade-up flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/90 p-3.5 text-amber-950">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden="true" />
          <div className="text-xs leading-relaxed">
            <p className="font-bold">
              {t('{count} other report(s) are already logged for Brgy. {barangay}. Utility dispatchers are aware of this area.', {
                count: activeBarangayReportsCount,
                barangay,
              })}
            </p>
            <p className="mt-0.5 text-amber-800">
              {t('You can still submit this report, even for the same incident.')}
            </p>
          </div>
        </div>
      )}
    </div>
  )
}

/** Step 4: Final review summary, duplicate advisory, confirmation checkbox, and submit errors. */
export function SubmitReviewStep({
  outageType,
  issueTags,
  priority,
  noticedAt,
  description,
  barangay,
  purok,
  pinnedLocation,
  landmark,
  pinSource,
  coordinates,
  alreadyReportedMatch,
  activeBarangayReportsCount,
  photos,
  isWebImageDetected,
  confirmed,
  setConfirmed,
  activeSubmitError,
  onEditStep,
}) {
  const { t, locale } = useLanguage()

  return (
    <div key="step-4" className="pw-fade-up space-y-3.5">
      <div className="pw-card p-4">
        <div className="flex items-center justify-between border-b border-brand-line/80 pb-2.5">
          <h3 className="flex items-center gap-2 text-sm font-bold text-brand-navy">
            <span className="grid size-7 place-items-center rounded-lg bg-brand-tint text-brand-blue">
              <FileText className="size-3.5" aria-hidden="true" />
            </span>
            {t('Details')}
          </h3>
          <button
            type="button"
            onClick={() => onEditStep(2)}
            className="pw-interactive rounded-lg bg-brand-tint/65 px-2.5 py-1 text-xs font-bold text-brand-blue hover:bg-brand-tint cursor-pointer"
          >
            {t('Edit')}
          </button>
        </div>
        <div className="mt-3 space-y-2 text-xs">
          <div className="flex justify-between gap-3">
            <span className="text-brand-muted">{t('Type')}</span>
            <strong className="text-right text-brand-navy">
              {outageType
                ? t(outageTypes.find((type) => type.id === outageType)?.label)
                : t('Not selected')}
            </strong>
          </div>
          <IssueTags value={issueTags} />
          <div className="flex justify-between gap-3">
            <span className="text-brand-muted">{t('Priority')}</span>
            <strong className="text-right text-brand-navy">{t(priorityLabels[priority] ?? priority)}</strong>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-brand-muted">{t('Noticed')}</span>
            <strong className="text-right text-brand-navy">{formatDateTime(noticedAt, { locale, fallback: noticedAt })}</strong>
          </div>
          <div className="flex items-start justify-between gap-3">
            <span className="shrink-0 text-brand-muted">{t('Notes')}</span>
            <span className="min-w-0 flex-1 break-words text-right font-semibold text-brand-navy">
              {description || t('No notes added')}
            </span>
          </div>
        </div>
      </div>

      <div className="pw-card p-4">
        <div className="flex items-center justify-between border-b border-brand-line/80 pb-2.5">
          <h3 className="flex items-center gap-2 text-sm font-bold text-brand-navy">
            <span className="grid size-7 place-items-center rounded-lg bg-brand-tint text-brand-blue">
              <MapPin className="size-3.5" aria-hidden="true" />
            </span>
            {t('Location')}
          </h3>
          <button
            type="button"
            onClick={() => onEditStep(3)}
            className="pw-interactive rounded-lg bg-brand-tint/65 px-2.5 py-1 text-xs font-bold text-brand-blue hover:bg-brand-tint cursor-pointer"
          >
            {t('Edit')}
          </button>
        </div>
        <div className="mt-3 space-y-2 text-xs">
          <div className="flex items-start justify-between gap-3">
            <span className="shrink-0 text-brand-muted">{t('Barangay')}</span>
            <strong className="min-w-0 flex-1 break-words text-right text-brand-navy">{barangay}</strong>
          </div>
          {String(purok || '').trim() && (
            <div className="flex items-start justify-between gap-3">
              <span className="shrink-0 text-brand-muted">{t('Purok / Sitio')}</span>
              <strong className="min-w-0 flex-1 break-words text-right text-brand-navy">{purok}</strong>
            </div>
          )}
          <div className="flex items-start justify-between gap-3">
            <span className="shrink-0 text-brand-muted">{t('Pinned location')}</span>
            <strong className="min-w-0 flex-1 break-words text-right text-brand-navy">
              {pinnedLocation || t('Not pinned')}
            </strong>
          </div>
          <div className="flex items-start justify-between gap-3">
            <span className="shrink-0 text-brand-muted">{t('Landmark')}</span>
            <strong className="min-w-0 flex-1 break-words text-right text-brand-navy">
              {landmark || t('Not provided')}
            </strong>
          </div>
          <div className="flex justify-between">
            <span className="text-brand-muted">{t('Pin')}</span>
            <strong className="text-brand-navy">
              {pinSource === 'gps'
                ? (coordinates?.accuracy
                    ? t('GPS, about {meters} m', { meters: Math.round(coordinates.accuracy) })
                    : t('GPS'))
                : t('Placed manually')}
            </strong>
          </div>
        </div>
      </div>

      {alreadyReportedMatch ? (
        <AlreadyReportedBanner match={alreadyReportedMatch} />
      ) : activeBarangayReportsCount > 0 && (
        <div className="pw-fade-up flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/80 p-3.5 text-amber-950 text-xs">
          <AlertTriangle className="size-4 shrink-0 text-amber-600 mt-0.5" aria-hidden="true" />
          <div className="leading-relaxed">
            <span className="font-semibold">
              {t('{count} other report(s) are already logged for Brgy. {barangay}. Utility dispatchers are aware of this area.', {
                count: activeBarangayReportsCount,
                barangay,
              })}
            </span>
          </div>
        </div>
      )}

      <div className="pw-card p-4">
        <div className="flex items-center justify-between border-b border-brand-line/80 pb-2.5">
          <h3 className="flex items-center gap-2 text-sm font-bold text-brand-navy">
            <span className="grid size-7 place-items-center rounded-lg bg-brand-tint text-brand-blue">
              <ImageIcon className="size-3.5" aria-hidden="true" />
            </span>
            {t('Evidence')}
            {isWebImageDetected && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-800">
                {t('Internet image?')}
              </span>
            )}
          </h3>
          <button
            type="button"
            onClick={() => onEditStep(1)}
            className="pw-interactive rounded-lg bg-brand-tint/65 px-2.5 py-1 text-xs font-bold text-brand-blue hover:bg-brand-tint cursor-pointer"
          >
            {t('Edit')}
          </button>
        </div>
        <div className="mt-3 flex items-center gap-2.5">
          <div className="flex items-center gap-1.5">
            {photos.map((photo) => (
              <div key={photo.id} className="grid size-10 place-items-center overflow-hidden rounded-xl border border-brand-line bg-brand-tint text-brand-blue">
                {photo.kind === 'video' ? (
                  <Video className="size-4" aria-hidden="true" />
                ) : (
                  <img src={photo.previewUrl} alt="" className="size-full object-cover" />
                )}
              </div>
            ))}
          </div>
          <span className="text-xs font-semibold text-brand-muted">
            {photos.length === 0
              ? t('No evidence attached')
              : photos.length === 1
                ? t('{count} attachment attached', { count: photos.length })
                : t('{count} attachments attached', { count: photos.length })}
          </span>
        </div>
      </div>

      <label className="pw-card flex items-start gap-3 p-3.5 text-xs font-semibold leading-relaxed text-brand-navy cursor-pointer transition-colors hover:border-brand-blue/35">
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
          className="mt-0.5 size-4.5 shrink-0 rounded border-brand-line text-brand-blue accent-brand-blue cursor-pointer"
        />
        <span>{t('I confirm this information is accurate to the best of my knowledge.')}</span>
      </label>

      {activeSubmitError && (
        <p className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-[#b42318]">
          {typeof activeSubmitError === 'string'
            ? t(activeSubmitError)
            : t(activeSubmitError.key, activeSubmitError.values)}
        </p>
      )}
    </div>
  )
}
