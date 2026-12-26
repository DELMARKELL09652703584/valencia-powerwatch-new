import { AlertTriangle, CheckCircle2, ShieldCheck } from 'lucide-react'
import { Badge } from '../../ui/badge'

/** Displays automated AI media checks, camera EXIF, Valencia geofencing, and age diagnostics. */
export function ReportEvidenceForensics({ aiVerification }) {
  if (!aiVerification) return null

  const isVideo =
    aiVerification.analysisMode === 'full_video' ||
    aiVerification.analysisMode === 'video_keyframes'

  return (
    <section>
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-brand-muted">
          <ShieldCheck className="size-3.5 text-brand-blue" aria-hidden="true" />
          AI Evidence Security & Forensics
        </h3>
        <Badge
          variant="outline"
          className={`h-auto gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
            aiVerification.isPowerRelated === false
              ? 'border-red-300 bg-red-50 text-red-800'
              : aiVerification.isWebOrStockImage
              ? 'border-amber-300 bg-amber-50 text-amber-800'
              : 'border-emerald-300 bg-emerald-50 text-emerald-800'
          }`}
        >
          {aiVerification.isPowerRelated === false
            ? 'Flagged: Non-Utility Media'
            : aiVerification.isWebOrStockImage
            ? 'Flagged: Web / Stock Photo'
            : isVideo
            ? 'AI Verified Field Video'
            : aiVerification.analysisMode === 'mixed_media'
            ? 'AI Verified Field Media'
            : 'AI Verified Field Photo'}
        </Badge>
      </div>

      <div className="mt-2.5 space-y-2.5 rounded-xl border border-brand-line/80 bg-brand-paper/35 p-3.5">
        <dl className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
          <div>
            <dt className="text-[10px] font-bold uppercase tracking-wide text-brand-muted">
              Camera Device
            </dt>
            <dd
              className="mt-0.5 truncate font-semibold text-brand-navy"
              title={aiVerification.cameraDevice || ''}
            >
              {aiVerification.cameraDevice ||
                (aiVerification.hasCameraMetadata
                  ? 'Live camera detected'
                  : isVideo
                  ? 'Video clip (no image EXIF)'
                  : 'No camera EXIF (Web/App)')}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] font-bold uppercase tracking-wide text-brand-muted">
              AI Match Confidence
            </dt>
            <dd className="mt-0.5 font-semibold tabular-nums text-brand-navy">
              {Math.round((aiVerification.confidence || 0.9) * 100)}% match
            </dd>
          </div>
          <div>
            <dt className="text-[10px] font-bold uppercase tracking-wide text-brand-muted">
              Valencia Geofence
            </dt>
            <dd className="mt-0.5 flex items-center gap-1.5 font-semibold text-brand-navy">
              {aiVerification.isWithinValencia === true ? (
                <>
                  <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                  <span>Inside Valencia City</span>
                </>
              ) : aiVerification.isWithinValencia === false ? (
                <>
                  <AlertTriangle className="size-3.5 shrink-0 text-amber-600" aria-hidden="true" />
                  <span className="text-amber-800">Outside Valencia City</span>
                </>
              ) : (
                <span>No GPS geotag in photo</span>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] font-bold uppercase tracking-wide text-brand-muted">
              Evidence Age
            </dt>
            <dd className="mt-0.5 flex items-center gap-1.5 font-semibold text-brand-navy">
              {aiVerification.isStale ? (
                <>
                  <AlertTriangle className="size-3.5 shrink-0 text-amber-600" aria-hidden="true" />
                  <span className="text-amber-800 tabular-nums">
                    Stale ({aiVerification.ageHours}h old)
                  </span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                  <span>Fresh (&lt;24h)</span>
                </>
              )}
            </dd>
          </div>
        </dl>

        {aiVerification.rejectionReason && (
          <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-2.5 text-[11px] font-medium text-red-800">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-red-600" aria-hidden="true" />
            <span>{aiVerification.rejectionReason}</span>
          </div>
        )}

        {aiVerification.detectedComponents?.length > 0 && (
          <p className="border-t border-brand-line/60 pt-2 text-[11px] text-brand-muted">
            <strong className="text-brand-navy">Detected components:</strong>{' '}
            {aiVerification.detectedComponents.join(', ')}
          </p>
        )}
      </div>
    </section>
  )
}
