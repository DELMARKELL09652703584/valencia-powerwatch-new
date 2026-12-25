import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  ClipboardList,
  Flag,
  LocateFixed,
  Minus,
  Navigation,
  Plus,
  RotateCw,
  Undo2,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Circle, MapContainer, Marker, Polyline, TileLayer, useMap } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import { PortalMobileNav } from '../../components/layout/PortalMobileNav'
import {
  confirmArrivalOrQueue,
  getReportStageMeta,
  isActiveReportStage,
  isVerifiedWorkflowStage,
  loadAssignedReports,
  stopStaffLiveSharing,
  updateReportStatusOrQueue,
} from '../../lib/reports'
import { formatErrorMessage, formatLocationError } from '../../lib/errors'
import { isOnlineStatus } from '../../lib/offlineQueue'
import { getResilientSession, readRememberedOfflineAccount } from '../../lib/offlineSession'
import { GpsStatusBanner } from '../../components/common/GpsStatusBanner'
import { OfflineSyncBanner } from '../../components/common/OfflineSyncBanner'
import { updateTeamLocation } from '../../lib/teams'
import { supabase } from '../../lib/supabase'
import { barangayCenters } from '../../lib/geo'
import {
  fetchDrivingRoute,
  distanceMeters,
  formatDistance,
  formatDuration,
  nearestRouteIndex,
  routeProgress,
} from '../../lib/routing'
import { OfflinePendingBadge, ReportDemoBadge, ReportStatusBadge, ReportTimeline } from '../../components/resident/reportView'
import { useLanguage } from '../../lib/i18n'
import { icons, STAFF_DEFAULT_GPS } from '../../components/staff/mapData'
import { ResolutionEvidenceInput } from '../../components/staff/evidenceInput'
import { EvidenceGallery } from '../../components/staff/jobDetails'
import { staffPreferenceDefaults } from '../../lib/staffPreferences'
import { useAssignedReportRefresh } from '../../hooks/useAssignedReportRefresh'

const OFF_ROUTE_METERS = 120
const REROUTE_COOLDOWN_MS = 15000

const normalizeName = (value) => (value ?? '').trim().toLowerCase().replace(/\s+/g, ' ')

const barangayCenterByName = Object.fromEntries(
  barangayCenters.map((barangay) => [normalizeName(barangay.name), barangay]),
)

// Captured pin first; otherwise the barangay center, labelled approximate.
function destinationFor(report) {
  if (report.coordinates) {
    return {
      position: [report.coordinates.latitude, report.coordinates.longitude],
      approximate: false,
    }
  }

  const center = barangayCenterByName[normalizeName(report.barangay)]
  return center ? { position: [center.lat, center.lng], approximate: true } : null
}

function ManeuverIcon({ step }) {
  if (!step || step.type === 'arrive') return <Flag className="size-5" />
  if (step.type === 'roundabout' || step.type === 'rotary') return <RotateCw className="size-5" />
  if (step.modifier === 'uturn') return <Undo2 className="size-5" />
  if (step.modifier?.includes('left')) return <ArrowLeft className="size-5" />
  if (step.modifier?.includes('right')) return <ArrowRight className="size-5" />
  return <ArrowUp className="size-5" />
}

function NavEndButton({ onClick, children }) {
  const { t } = useLanguage()
  return (
    <button
      type="button"
      onClick={onClick}
      className="min-h-11 shrink-0 rounded-xl border border-white/20 bg-white/10 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-white/20"
    >
      {children ?? t('End')}
    </button>
  )
}

function MapController({ targetCoord, zoom }) {
  const map = useMap()
  useEffect(() => {
    if (targetCoord) {
      map.flyTo(targetCoord, zoom || 14, { duration: 1.2 })
    }
  }, [targetCoord, zoom, map])
  return null
}

function FollowPosition({ position, enabled, onDrag }) {
  const map = useMap()
  useEffect(() => {
    map.on('dragstart', onDrag)
    return () => { map.off('dragstart', onDrag) }
  }, [map, onDrag])
  useEffect(() => {
    if (enabled && position) map.panTo(position, { animate: true })
  }, [map, enabled, position])
  return null
}

export default function StaffMap() {
  const { t } = useLanguage()
  const [reports, setReports] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  useAssignedReportRefresh(setReloadKey)
  const [filter, setFilter] = useState('all') // 'all' (active) | 'done'
  const [activeJob, setActiveJob] = useState(null)
  const [staffPosition, setStaffPosition] = useState(null)
  const [positionAccuracy, setPositionAccuracy] = useState(null)
  const [positionUpdatedAt, setPositionUpdatedAt] = useState(null)
  const [gpsErrorState, setGpsErrorState] = useState('')
  const [isLocatingGps, setIsLocatingGps] = useState(false)
  const [gpsClockMs, setGpsClockMs] = useState(() => Date.now())
  const [followPosition, setFollowPosition] = useState(true)
  const [toastMessage, setToastMessage] = useState('')
  const [targetCoord, setTargetCoord] = useState(null)
  const [targetZoom, setTargetZoom] = useState(13)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [evidence, setEvidence] = useState(null) // { jobId, file }
  const [userProfile, setUserProfile] = useState(() => {
    const remembered = readRememberedOfflineAccount()
    return remembered?.id
      ? {
          id: remembered.id,
          fullName: remembered.fullName || '',
          teamId: null,
          teamName: '',
          shareLocation: staffPreferenceDefaults.shareLocation,
        }
      : null
  })
  const [navTarget, setNavTarget] = useState(null)
  const [navRoute, setNavRoute] = useState(null)
  const [navPosition, setNavPosition] = useState(null)
  const [navError, setNavError] = useState('')
  const [arrivalError, setArrivalError] = useState('')
  const [isConfirmingArrival, setIsConfirmingArrival] = useState(false)
  const [shareWithAdmin, setShareWithAdmin] = useState(false)
  const [shareWithResident, setShareWithResident] = useState(false)
  const [sharingStatus, setSharingStatus] = useState('')
  const [requestedJobId] = useState(() => new URLSearchParams(window.location.search).get('job'))

  const mapRef = useRef(null)
  const stopFollowing = useCallback(() => setFollowPosition(false), [])
  const requestedJobHandled = useRef(false)
  const lastRouteAt = useRef(0)
  const navSession = useRef(0)
  const sharingQueueRef = useRef(Promise.resolve())
  const latestPositionRef = useRef(null)
  const sharingReportId = navTarget?.job.id

  const recordGpsFix = useCallback((position) => {
    latestPositionRef.current = position
    const next = [position.coords.latitude, position.coords.longitude]
    setStaffPosition(next)
    setPositionAccuracy(position.coords.accuracy)
    setPositionUpdatedAt(position.timestamp || Date.now())
    setGpsErrorState('')
    setIsLocatingGps(false)
    setGpsClockMs(Date.now())
    return next
  }, [])

  useEffect(() => {
    if (!staffPosition && !navTarget && !isLocatingGps) return undefined
    const timer = setInterval(() => setGpsClockMs(Date.now()), 5000)
    return () => clearInterval(timer)
  }, [staffPosition, navTarget, isLocatingGps])

  // Sharing is opt-in for this navigation session only. No location history is sent.
  useEffect(() => {
    if (!shareWithAdmin || !sharingReportId || !supabase) return undefined
    let active = true
    const publishPosition = (position) => {
      if (!active) return
      recordGpsFix(position)
      sharingQueueRef.current = sharingQueueRef.current.then(async () => {
        if (!active) return
        const { error } = await supabase.rpc('share_staff_navigation_for_report', {
          p_reference: sharingReportId,
          p_latitude: position.coords.latitude,
          p_longitude: position.coords.longitude,
          p_accuracy: position.coords.accuracy,
          p_share_resident: shareWithResident,
        })
        if (active) setSharingStatus(error ? t('Location could not be shared. Check your connection and try again.') : t('Live location shared with admin'))
      }).catch(() => { if (active) setSharingStatus(t('Location could not be shared. Check your connection and try again.')) })
    }
    const send = () => {
      if (document.visibilityState !== 'visible') return
      const cached = latestPositionRef.current
      if (cached && Number.isFinite(cached.timestamp) && Date.now() - cached.timestamp <= 25000) {
        publishPosition(cached)
        return
      }
      navigator.geolocation.getCurrentPosition(publishPosition, (error) => {
        if (!active) return
        const fallback = latestPositionRef.current
        if (error.code === error.TIMEOUT && fallback && Number.isFinite(fallback.timestamp) && Date.now() - fallback.timestamp <= 25000) {
          publishPosition(fallback)
          return
        }
        setGpsErrorState(error.code === error.PERMISSION_DENIED ? 'denied' : 'unavailable')
        setSharingStatus(t(formatLocationError(error, { forNavigation: true })))
      },
      { enableHighAccuracy: true, maximumAge: 25000, timeout: 15000 })
    }
    send()
    const timer = setInterval(send, 15000)
    return () => {
      active = false
      clearInterval(timer)
      // Ensure an in-flight update finishes before deleting the last shared fix.
      sharingQueueRef.current = sharingQueueRef.current.then(() => supabase.rpc('stop_staff_navigation_sharing')).catch(() => {})
    }
  }, [shareWithAdmin, shareWithResident, sharingReportId, recordGpsFix, t])

  const showToast = (msg) => {
    setToastMessage(msg)
    setTimeout(() => setToastMessage(''), 3000)
  }

  const reload = () => {
    setLoadError('')
    setIsLoading(true)
    setReloadKey((value) => value + 1)
  }

  useEffect(() => {
    let active = true

    loadAssignedReports()
      .then((rows) => {
        if (!active) return
        setReports(rows)
        setLoadError('')
        setActiveJob((current) => current ? rows.find((row) => row.id === current.id) ?? null : null)

        // Arriving from "Navigate in app" on the jobs/home pages preselects
        // that job so the crew only has to tap Navigate once.
        if (!requestedJobHandled.current && requestedJobId) {
          const requested = rows.find((row) => row.id === requestedJobId)
          if (requested) {
            requestedJobHandled.current = true
            setActiveJob(requested)
            const destination = destinationFor(requested)
            if (destination) {
              setTargetCoord(destination.position)
              setTargetZoom(15)
            }
          }
        }
      })
      .catch(() => {
        if (active) {
          setReports([])
          setLoadError('We could not load your assigned reports. Check your connection and try again.')
        }
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })

    return () => {
      active = false
    }
  }, [reloadKey, requestedJobId])

  useEffect(() => {
    if (!supabase) return undefined
    let active = true

    getResilientSession(supabase).then(async ({ session }) => {
      const user = session?.user
      if (!user || !active || !isOnlineStatus() || session?.isOfflineSession) return
      const { data } = await supabase
        .from('users')
        .select('id, full_name, team_id, teams:team_id(id, name), notification_preferences')
        .eq('id', user.id)
        .maybeSingle()

      if (data && active) {
        setUserProfile({
          id: data.id,
          fullName: data.full_name || user.user_metadata?.full_name || '',
          teamId: data.team_id,
          teamName: data.teams?.name || '',
          shareLocation: data.notification_preferences?.staff?.shareLocation ?? staffPreferenceDefaults.shareLocation,
        })
      }
    }).catch(() => {})

    return () => {
      active = false
    }
  }, [])

  const teamId = userProfile?.teamId
  const shareLocation = userProfile?.shareLocation === true
  const lastTeamSyncRef = useRef(0)
  const syncTeamGps = useCallback(
    (coords, heading) => {
      if (!shareLocation || !teamId || !coords) return
      const now = Date.now()
      if (now - lastTeamSyncRef.current < 10000) return
      lastTeamSyncRef.current = now

      updateTeamLocation(teamId, {
        latitude: coords[0],
        longitude: coords[1],
        heading: heading || null,
      }).catch(() => {})
    },
    [shareLocation, teamId],
  )

  const visibleJobs = useMemo(() => {
    if (filter === 'done') return reports.filter((r) => r.tone === 'resolved')
    return reports.filter((r) => isActiveReportStage(r.tone))
  }, [reports, filter])

  const activeCount = useMemo(() => reports.filter((r) => isActiveReportStage(r.tone)).length, [reports])
  const doneCount = useMemo(() => reports.filter((r) => r.tone === 'resolved').length, [reports])

  // The card below the map follows the selected marker; default to the oldest active job.
  const cardJob = activeJob ?? visibleJobs.find((r) => isVerifiedWorkflowStage(r.tone)) ?? visibleJobs.find((r) => r.tone === 'submitted') ?? null

  // Evidence belongs to one job; ignore it once another job is selected.
  const evidenceFiles =
    evidence && cardJob && evidence.jobId === cardJob.id
      ? (Array.isArray(evidence.files) ? evidence.files : (evidence.file ? [evidence.file] : []))
      : []
  const setEvidenceForJob = (files) =>
    setEvidence(files && cardJob?.id ? { jobId: cardJob.id, files } : null)

  const startNavigation = (job) => {
    const destination = destinationFor(job)
    if (!destination) {
      showToast(t('This report has no pin or known barangay center. Use Google Maps instead.'))
      return
    }
    if (!('geolocation' in navigator)) {
      showToast(t('This device cannot share its location.'))
      return
    }

    setActiveJob(job)
    setShareWithAdmin(false)
    setShareWithResident(false)
    setSharingStatus('')
    navSession.current += 1
    setNavTarget({
      job,
      ...destination,
      label: job.barangay ? t('Brgy. {barangay}', { barangay: job.barangay }) : job.location,
    })
    setNavRoute(null)
    setNavPosition(null)
    setStaffPosition(null)
    setPositionAccuracy(null)
    setPositionUpdatedAt(null)
    setGpsErrorState('')
    setIsLocatingGps(true)
    setGpsClockMs(Date.now())
    setNavError('')
    setArrivalError('')
    setFollowPosition(true)
    lastRouteAt.current = 0
    setTargetCoord(destination.position)
    setTargetZoom(15)
  }

  const stopNavigation = () => {
    setShareWithAdmin(false)
    setShareWithResident(false)
    setSharingStatus('')
    void stopStaffLiveSharing()
    navSession.current += 1
    setNavTarget(null)
    setNavRoute(null)
    setNavPosition(null)
    setStaffPosition(null)
    setPositionAccuracy(null)
    setPositionUpdatedAt(null)
    setGpsErrorState('')
    setIsLocatingGps(false)
    setNavError('')
    setArrivalError('')
    lastRouteAt.current = 0
  }

  const requestRoute = useCallback(async (position) => {
    if (!navTarget || !position) return
    const session = navSession.current
    lastRouteAt.current = Date.now()

    try {
      const nextRoute = await fetchDrivingRoute(position, navTarget.position)
      // Drop a response that arrives after the crew ended or changed navigation.
      if (session !== navSession.current) return
      setNavRoute(nextRoute)
      setNavError('')
      // Only frame the route on the first fetch; reroutes keep the current view.
      if (!navRoute) {
        mapRef.current?.fitBounds(nextRoute.geometry, { padding: [50, 50], maxZoom: 16 })
      }
    } catch {
      if (session === navSession.current) {
        setNavError(t('We could not get driving directions. Check your connection and try again.'))
      }
    }
  }, [navTarget, navRoute, t])

  const retryRoute = () => {
    lastRouteAt.current = 0
    setNavError('')
    if (navPosition) {
      requestRoute(navPosition)
      return
    }

    // The first fix never landed, often a blocked permission; ask again.
    navigator.geolocation?.getCurrentPosition(
      (position) => {
        const next = recordGpsFix(position)
        setNavPosition(next)
        syncTeamGps(next, position.coords.heading)
        requestRoute(next)
      },
      (error) => {
        setIsLocatingGps(false)
        setGpsErrorState(error.code === error.PERMISSION_DENIED ? 'denied' : 'unavailable')
        setNavError(t(formatLocationError(error, { forNavigation: true })))
      },
      { enableHighAccuracy: true, maximumAge: 25000, timeout: 15000 },
    )
  }

  const chooseAlternative = (alternative) => {
    setNavRoute((current) => {
      if (!current) return current
      const { geometry, distance, duration, steps } = current
      const others = [{ geometry, distance, duration, steps }, ...current.alternatives.filter((route) => route !== alternative)]
      return { ...alternative, alternatives: others }
    })
  }

  // Follow the crew while navigation is active and fetch/refresh the route.
  useEffect(() => {
    if (!navTarget || !('geolocation' in navigator)) return undefined

    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        const next = recordGpsFix(position)
        setNavPosition(next)
        syncTeamGps(next, position.coords.heading)
        if (navRoute) setNavError('')

        // First route once the GPS is known, then reroute after leaving the line.
        if (Date.now() - lastRouteAt.current < REROUTE_COOLDOWN_MS) return
        if (navRoute && nearestRouteIndex(navRoute.geometry, next).distance <= OFF_ROUTE_METERS) return
        requestRoute(next)
      },
      (error) => {
        setIsLocatingGps(false)
        setGpsErrorState(error.code === error.PERMISSION_DENIED ? 'denied' : 'unavailable')
        setNavError(t(formatLocationError(error, { forNavigation: true })))
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 },
    )

    return () => navigator.geolocation.clearWatch(watchId)
  }, [navTarget, navRoute, requestRoute, syncTeamGps, recordGpsFix, t])

  const navProgress = useMemo(
    () => (navTarget && navRoute && navPosition ? routeProgress(navRoute, navPosition) : null),
    [navTarget, navRoute, navPosition],
  )
  const nearReportedPin = Boolean(navTarget && !navTarget.approximate && navPosition && Number.isFinite(positionAccuracy)
    && distanceMeters(navPosition, navTarget.position) + positionAccuracy <= 50)

  const handleConfirmArrival = () => {
    if (!navTarget || navTarget.approximate || !supabase || isConfirmingArrival) return
    const target = navTarget
    const session = navSession.current
    setArrivalError('')
    setIsConfirmingArrival(true)
    const submitFix = async (position) => {
      try {
        const arrivalResult = await confirmArrivalOrQueue(supabase, target.job.id, position, target.position)
        if (session !== navSession.current) return
        const arrivedMeta = getReportStageMeta('arrived')
        const markArrived = (row) => ({
          ...row,
          staffArrivedAt: arrivalResult.arrivedAt,
          hasPendingOfflineSync: Boolean(arrivalResult.queued || row.hasPendingOfflineSync),
          stage: 'arrived',
          tone: 'arrived',
          status: arrivedMeta.label,
          progress: arrivedMeta.progress,
        })
        setReports((current) => current.map((row) => (row.id === target.job.id ? markArrived(row) : row)))
        setActiveJob((current) => (current?.id === target.job.id ? markArrived(current) : current))
        setNavTarget((current) => (current?.job.id === target.job.id ? { ...current, job: markArrived(current.job) } : current))
        showToast(arrivalResult.queued ? t('Arrival saved offline — will sync when connected.') : t('Arrival confirmed.'))
      } catch (error) {
        if (session === navSession.current) setArrivalError(t(formatErrorMessage(error, 'Could not confirm arrival. Try again.')))
      } finally {
        setIsConfirmingArrival(false)
      }
    }
    navigator.geolocation.getCurrentPosition(submitFix, (error) => {
      const fallback = latestPositionRef.current
      if (error.code === error.TIMEOUT && fallback && Number.isFinite(fallback.timestamp) && Date.now() - fallback.timestamp <= 25000) {
        submitFix(fallback)
        return
      }
      setIsConfirmingArrival(false)
      setGpsErrorState(error.code === error.PERMISSION_DENIED ? 'denied' : 'unavailable')
      if (session === navSession.current) setArrivalError(t(formatLocationError(error, { forNavigation: true })))
    }, { enableHighAccuracy: true, maximumAge: 20000, timeout: 15000 })
  }

  // Real GPS Geolocation tracking
  const handleLocateStaff = () => {
    if ('geolocation' in navigator) {
      setIsLocatingGps(true)
      setGpsErrorState('')
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const coords = recordGpsFix(pos)
          setFollowPosition(true)
          setTargetCoord(coords)
          setTargetZoom(15)
          syncTeamGps(coords, pos.coords.heading)
          showToast(t('Updated live GPS coordinates'))
        },
        (error) => {
          setIsLocatingGps(false)
          setGpsErrorState(error.code === error.PERMISSION_DENIED ? 'denied' : 'unavailable')
          showToast(t(formatLocationError(error, { forNavigation: true })))
        },
        { enableHighAccuracy: true, timeout: 5000 },
      )
    } else {
      setGpsErrorState('unavailable')
      showToast(t('Live GPS is not available on this device.'))
    }
  }

  const handleZoomIn = () => mapRef.current?.zoomIn()
  const handleZoomOut = () => mapRef.current?.zoomOut()

  const handleMarkResolved = async () => {
    if (isSubmitting || !cardJob || cardJob.tone === 'resolved') return
    setIsSubmitting(true)

    try {
      // Keep the job on this account (the RLS policy requires it anyway).
      // Attach photo/video proof of the fix when the crew chose one.
      const updateResult = await updateReportStatusOrQueue(
        cardJob.id,
        'resolved',
        cardJob.assignedStaffId,
        evidenceFiles.map((file) => ({ file, label: 'Resolution evidence', type: file.type })),
        {
          orderId: cardJob.order?.id,
          staffName: userProfile?.fullName,
          teamName: userProfile?.teamName,
          assignedTeamId: cardJob.assignedTeamId,
        },
      )
      if (!updateResult.queued) {
        await stopStaffLiveSharing()
      }
      setActiveJob(null)
      stopNavigation()
      reload()
      showToast(
        updateResult.queued
          ? t('Resolution saved offline — will sync automatically when connected.')
          : t('Work completed. Live location sharing stopped.'),
      )
    } catch (error) {
      showToast(t(formatErrorMessage(error, 'We could not update this report. Check your connection and try again.')))
    } finally {
      setIsSubmitting(false)
    }
  }

  const streetTiles = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'

  const pinnedJobs = visibleJobs.filter((report) => report.coordinates)
  const unpinnedCount = visibleJobs.length - pinnedJobs.length
  const destination = (report) =>
    report.coordinates
      ? `${report.coordinates.latitude},${report.coordinates.longitude}`
      : `Valencia City Bukidnon Brgy. ${report.barangay}`

  const focusPosition =
    navTarget?.position ??
    (activeJob?.coordinates
      ? [activeJob.coordinates.latitude, activeJob.coordinates.longitude]
      : null)

  const toastBanner = toastMessage ? (
    <div className="pw-toast mx-auto flex w-fit max-w-full items-center gap-2 rounded-xl bg-brand-navy/95 px-3.5 py-2 text-xs font-semibold text-white shadow-xl">
      <Check className="size-4 shrink-0 text-brand-yellow" />
      <span className="truncate">{toastMessage}</span>
    </div>
  ) : null

  return (
    <div className="portal-mobile-map relative isolate h-dvh w-full max-w-full overflow-hidden bg-brand-tint text-brand-navy select-none">

      {/* FULLSCREEN LEAFLET MAP */}
      <div className="absolute inset-0 z-0 h-full w-full">
        <MapContainer
          ref={mapRef}
          center={STAFF_DEFAULT_GPS}
          zoom={13}
          zoomControl={false}
          attributionControl={false}
          className="h-full w-full"
        >
          <TileLayer url={streetTiles} attribution="&copy; OpenStreetMap" />

          <MapController targetCoord={targetCoord} zoom={targetZoom} />
          <FollowPosition position={navPosition} enabled={Boolean(navTarget) && followPosition} onDrag={stopFollowing} />

          {/* In-app driving route */}
          {navRoute && (
            <>
              {navRoute.alternatives?.map((route, index) => (
                <Polyline key={`alternative-${index}`} positions={route.geometry} pathOptions={{ color: '#7c9cf1', weight: 5, opacity: 0.8 }} eventHandlers={{ click: () => chooseAlternative(route) }} />
              ))}
              <Polyline
                positions={navRoute.geometry}
                pathOptions={{ color: '#ffffff', weight: 10, opacity: 0.9 }}
              />
              <Polyline
                positions={navRoute.geometry}
                pathOptions={{ color: '#24449a', weight: 5, opacity: 0.95 }}
              />
            </>
          )}

          {/* Staff GPS Position */}
          {staffPosition && <Marker position={staffPosition} icon={icons.staffGps} />}
          {staffPosition && Number.isFinite(positionAccuracy) && positionAccuracy > 0 && (
            <Circle center={staffPosition} radius={positionAccuracy} pathOptions={{ color: '#24449a', weight: 1, fillOpacity: 0.12 }} />
          )}

          {/* Destination for reports without a pin (barangay center) */}
          {navTarget?.approximate && <Marker position={navTarget.position} icon={icons.jobMarker} />}

          {/* Assigned job markers (reports with a captured GPS pin) */}
          {!isLoading && !loadError && pinnedJobs.map((report) => {
            const coords = [report.coordinates.latitude, report.coordinates.longitude]
            return (
              <Marker
                key={report.id}
                position={coords}
                icon={report.tone === 'resolved' ? icons.doneMarker : icons.jobMarker}
                eventHandlers={{
                  click: () => {
                    if (navTarget) stopNavigation()
                    setActiveJob(report)
                    setTargetCoord(coords)
                    setTargetZoom(15)
                  },
                }}
              />
            )
          })}

          {/* Highlight ring around the selected job */}
          {focusPosition && (
            <Circle
              center={focusPosition}
              radius={navTarget ? 150 : 400}
              pathOptions={{
                fillColor: '#ffd500',
                fillOpacity: 0.25,
                color: '#f0b400',
                weight: 2,
                dashArray: '5, 5',
              }}
            />
          )}
        </MapContainer>
      </div>

      <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="absolute bottom-[calc(var(--portal-map-inset)+0.25rem)] left-2 z-[450] rounded bg-white/90 px-1.5 py-0.5 text-[10px] text-brand-navy underline">
        © OpenStreetMap contributors
      </a>

      {/* TOP FLOATING BAR: live directions while navigating, otherwise job + filters */}
      {navTarget ? (
        <header className="absolute top-0 inset-x-0 z-[500] p-2.5 sm:p-4 pointer-events-none">
          <div className="mx-auto w-full min-w-0 max-w-md space-y-2 pointer-events-auto">
            <div className="max-h-[min(46dvh,26rem)] overflow-y-auto overscroll-contain rounded-2xl border border-brand-navy bg-brand-navy px-3.5 py-3 text-white shadow-[0_8px_25px_rgba(12,26,56,0.3)] sm:px-4 sm:py-3.5">
              {navError && !navRoute ? (
                <>
                  <p className="text-xs font-semibold leading-5 text-brand-line">{navError}</p>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={retryRoute}
                      className="h-9 rounded-xl bg-brand-yellow text-xs font-black text-brand-navy transition-colors hover:bg-[#f5c400]"
                    >
                      {t('Try again')}
                    </button>
                    <button
                      type="button"
                      onClick={stopNavigation}
                      className="h-9 rounded-xl border border-white/20 bg-white/10 text-xs font-bold text-white transition-colors hover:bg-white/20"
                    >
                      End
                    </button>
                  </div>
                </>
              ) : nearReportedPin ? (
                <>
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-emerald-500 text-white">
                        <Flag className="size-5" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-black leading-tight">{t('Near the reported pin')}</p>
                        <p className="truncate text-[11px] font-semibold text-brand-line">{navTarget.label}</p>
                      </div>
                    </div>
                    <NavEndButton onClick={stopNavigation}>{t('Done')}</NavEndButton>
                  </div>
                </>
              ) : navProgress ? (
                <>
                  <div className="flex items-start gap-3">
                    <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-yellow text-brand-navy">
                      <ManeuverIcon step={navProgress.step} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-base font-black leading-tight">
                        {navProgress.step?.instruction ?? t('Continue to your destination')}
                      </p>
                      {navProgress.toNext > 0 && (
                        <p className="mt-0.5 text-[11px] font-semibold text-brand-line">
                          {t('in {distance}', { distance: formatDistance(navProgress.toNext) })}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-3 border-t border-white/15 pt-2.5">
                    <p className="min-w-0 truncate text-[11px] font-semibold text-brand-line">
                      {t('{distance} · {duration} left', {
                        distance: formatDistance(navProgress.remaining),
                        duration: formatDuration(navProgress.etaSeconds),
                      })}
                      {navTarget.approximate ? ` · ${t('approximate pin')}` : ''}
                    </p>
                    <NavEndButton onClick={stopNavigation} />
                  </div>
                  <p className="mt-1 text-[10px] text-brand-line">{t('Estimate only; live traffic is not included.')}</p>
                  {navRoute.alternatives?.length > 0 && (
                    <div className="mt-2 flex gap-2 overflow-x-auto">
                      {navRoute.alternatives.map((route, index) => (
                        <button key={`route-${index}`} type="button" onClick={() => chooseAlternative(route)} className="shrink-0 rounded-lg bg-white/15 px-2 py-1.5 text-[10px] font-bold text-white">
                          {t('Alternative: {distance} · {duration}', { distance: formatDistance(route.distance), duration: formatDuration(route.duration) })}
                        </button>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="grid size-9 place-items-center rounded-xl bg-brand-yellow text-brand-navy">
                      <Navigation className="size-4 animate-pulse" />
                    </span>
                    <p className="text-xs font-semibold">
                      {navPosition ? t('Getting directions…') : t('Finding your location…')}
                    </p>
                  </div>
                  <NavEndButton onClick={stopNavigation} />
                </div>
              )}
              {navError && navRoute && <p role="alert" className="mt-2 text-xs text-white">{navError}</p>}
              <div className="mt-2.5">
                <GpsStatusBanner
                  hasFix={Boolean(staffPosition)}
                  accuracy={positionAccuracy}
                  updatedAt={positionUpdatedAt}
                  errorState={gpsErrorState}
                  isLocating={isLocatingGps}
                  nowMs={gpsClockMs}
                  inverse
                  showIdle
                  compact
                />
              </div>
              {isVerifiedWorkflowStage(navTarget.job.tone) && (
                <div className="mt-3 border-t border-white/15 pt-3">
                  <button type="button" aria-pressed={shareWithAdmin} onClick={() => { setShareWithAdmin((value) => !value); setShareWithResident(false); setSharingStatus('') }} className="min-h-11 w-full rounded-xl border border-white/40 bg-white/10 text-xs font-bold text-white">
                    {t(shareWithAdmin ? 'Stop sharing with admin' : 'Share live location with admin')}
                  </button>
                  <p className="mt-1.5 text-[10px] text-brand-line">{t('Only admins can view your current location while this page is open. Sharing stops when navigation ends or the job is resolved.')}</p>
                  {shareWithAdmin && <p role="status" className="mt-1 text-xs text-white">{sharingStatus || t('Waiting for GPS…')}</p>}
                  {shareWithAdmin && <label className="mt-3 flex items-start gap-2 text-xs text-white"><input type="checkbox" checked={shareWithResident} onChange={(event) => setShareWithResident(event.target.checked)} className="mt-0.5" /><span>{t('Also share my location with the person who submitted this report. Their route view sends my location and the report pin to the routing service.')}</span></label>}
                </div>
              )}
              {navTarget.approximate ? (
                <p className="mt-3 text-[11px] text-brand-line">{t('Arrival confirmation needs a reported location pin, not an approximate barangay center.')}</p>
              ) : isVerifiedWorkflowStage(navTarget.job.tone) ? (
                <div className="mt-3 border-t border-white/15 pt-3">
                  <button type="button" onClick={handleConfirmArrival} disabled={isConfirmingArrival || Boolean(navTarget.job.staffArrivedAt) || navTarget.job.tone === 'arrived'} className="min-h-11 w-full rounded-xl bg-white text-xs font-bold text-brand-navy disabled:opacity-60">
                    {t(navTarget.job.staffArrivedAt || navTarget.job.tone === 'arrived' ? 'Arrival confirmed' : isConfirmingArrival ? 'Checking GPS…' : 'Confirm arrival')}
                  </button>
                  <p className="mt-1.5 text-[10px] text-brand-line">{t('Uses a fresh GPS fix. The report is not marked resolved.')}</p>
                  {arrivalError && <p role="alert" className="mt-2 text-xs text-white">{arrivalError}</p>}
                </div>
              ) : null}
            </div>
            <OfflineSyncBanner compact />
            {toastBanner}
          </div>
        </header>
      ) : (
        <header className="absolute top-0 inset-x-0 z-[500] p-2.5 sm:p-4 pointer-events-none">
          <div className="mx-auto w-full min-w-0 max-w-md space-y-2 pointer-events-auto">
            {/* Selected Job Header Card */}
            {activeJob && (
              <div className="flex min-w-0 items-center justify-between gap-2 rounded-2xl bg-brand-navy px-3 py-2.5 text-white shadow-[0_8px_25px_rgba(12,26,56,0.3)] border border-brand-navy">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-yellow text-brand-navy">
                    <Navigation className="size-4.5 fill-current rotate-45" />
                  </span>
                  <div className="min-w-0">
                    <h1 className="text-sm font-black leading-tight text-white truncate">
                      {t('To {place}', {
                        place: activeJob.barangay
                          ? t('Brgy. {barangay}', { barangay: activeJob.barangay })
                          : activeJob.location,
                      })}
                    </h1>
                    <p className="text-[11px] font-semibold text-brand-line truncate">
                      {activeJob.coordinates
                        ? activeJob.pinSource !== 'gps'
                          ? t('Location pin placed manually')
                          : activeJob.coordinates.accuracy
                          ? t('GPS pin · ±{meters} m', { meters: Math.round(activeJob.coordinates.accuracy) })
                          : t('GPS pin captured')
                        : t('{id} · no GPS pin captured', { id: activeJob.id })}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setActiveJob(null)
                    showToast(t('Job deselected'))
                  }}
                  className="rounded-xl border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/20 active:scale-95 transition-all cursor-pointer shrink-0"
                >
                  {t('End')}
                </button>
              </div>
            )}

            {/* Filter Pills */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setFilter('all')}
                aria-pressed={filter === 'all'}
                className={`pw-interactive inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-extrabold shadow-sm cursor-pointer ${
                  filter === 'all'
                    ? 'bg-brand-blue text-white'
                    : 'bg-white border border-brand-line text-brand-navy hover:bg-brand-paper'
                }`}
              >
                <ClipboardList className="size-3.5" />
                <span>{t('My jobs')} {activeCount}</span>
              </button>

              <button
                type="button"
                onClick={() => setFilter(filter === 'done' ? 'all' : 'done')}
                aria-pressed={filter === 'done'}
                className={`pw-interactive inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-extrabold shadow-sm cursor-pointer ${
                  filter === 'done'
                    ? 'bg-brand-blue text-white'
                    : 'bg-white border border-brand-line text-brand-navy hover:bg-brand-paper'
                }`}
              >
                <Check className="size-3.5" />
                <span>{t('Done')} {doneCount}</span>
              </button>
            </div>
            {(staffPosition || gpsErrorState || isLocatingGps) && (
              <GpsStatusBanner
                hasFix={Boolean(staffPosition)}
                accuracy={positionAccuracy}
                updatedAt={positionUpdatedAt}
                errorState={gpsErrorState}
                isLocating={isLocatingGps}
                nowMs={gpsClockMs}
                compact
              />
            )}
            <OfflineSyncBanner compact />
            {(isLoading || loadError) && (
              <div className="pw-fade-up rounded-2xl border border-brand-line bg-white p-4 text-center shadow-sm">
                {isLoading ? (
                  <p className="text-xs font-semibold text-brand-muted">{t('Loading your assigned jobs…')}</p>
                ) : (
                  <>
                    <p className="text-xs font-bold text-[#b42318]">{t(loadError)}</p>
                    <button type="button" onClick={reload} className="mt-1.5 text-xs font-bold text-brand-blue underline underline-offset-4 cursor-pointer">
                      {t('Try again')}
                    </button>
                  </>
                )}
              </div>
            )}
            {!isLoading && !loadError && visibleJobs.length > 0 && unpinnedCount > 0 && (
              <div className="rounded-2xl bg-white/95 px-4 py-2.5 text-center text-[11px] font-semibold text-brand-muted shadow-sm border border-brand-line">
                {unpinnedCount === 1
                  ? t('{count} job has no GPS pin — navigation uses the barangay center.', { count: unpinnedCount })
                  : t('{count} jobs have no GPS pin — navigation uses the barangay center.', { count: unpinnedCount })}
              </div>
            )}
            {!isLoading && !loadError && reports.length === 0 && (
              <div className="pw-fade-up rounded-2xl border border-dashed border-brand-line bg-white p-6 text-center text-xs text-brand-muted shadow-sm">
                {t('Nothing assigned to you yet — markers appear here once the administrator assigns jobs.')}
              </div>
            )}
            {toastBanner}
          </div>
        </header>
      )}

      {/* FLOATING MAP NAVIGATION BUTTONS (Right Edge) */}
      <div className="absolute right-3 top-[36%] -translate-y-1/2 z-[490] flex flex-col items-center gap-2.5 sm:right-4">
        {/* Zoom In & Out Pill */}
        <div className="flex flex-col overflow-hidden rounded-2xl bg-white shadow-[0_6px_20px_rgba(23,43,104,0.14)] border border-brand-line">
          <button
            type="button"
            onClick={handleZoomIn}
            className="pw-interactive grid size-11 place-items-center text-brand-navy hover:bg-brand-paper cursor-pointer"
            aria-label={t('Zoom in')}
          >
            <Plus className="size-5" />
          </button>
          <div className="h-px w-full bg-brand-paper" />
          <button
            type="button"
            onClick={handleZoomOut}
            className="pw-interactive grid size-11 place-items-center text-brand-navy hover:bg-brand-paper cursor-pointer"
            aria-label={t('Zoom out')}
          >
            <Minus className="size-5" />
          </button>
        </div>

        {/* Locate Staff GPS Button */}
        <button
          type="button"
          onClick={handleLocateStaff}
          className="pw-interactive grid size-11 place-items-center rounded-2xl bg-white text-brand-blue shadow-[0_6px_20px_rgba(23,43,104,0.14)] border border-brand-line hover:bg-brand-paper cursor-pointer"
          aria-label={t('My GPS location')}
        >
          <LocateFixed className="size-5" />
        </button>
      </div>

      {/* BOTTOM FLOATING CARD: Current Work Order Summary */}
      {!isLoading && !loadError && !navTarget && cardJob && (
        <aside
          aria-label={t('Job navigation summary')}
          className="absolute inset-x-0 bottom-(--portal-map-inset) z-[510] px-2.5 sm:px-4 pointer-events-none"
        >
          <div className="mx-auto w-full min-w-0 max-w-md pointer-events-auto">
            <div className="pw-fade-up max-h-[min(34dvh,17rem)] overflow-y-auto overflow-x-hidden overscroll-contain rounded-2xl border border-brand-line bg-white/98 p-3 shadow-[0_12px_32px_rgba(20,38,92,0.16)] backdrop-blur-md sm:p-3.5">

              {/* Header: Title + Status Badge */}
              <div className="flex min-w-0 items-start justify-between gap-2">
                <h2 className="min-w-0 flex-1 break-words text-sm font-bold tracking-tight text-brand-navy leading-snug">
                  {cardJob.outageType}
                </h2>
                <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
                  {cardJob.hasPendingOfflineSync && <OfflinePendingBadge label="Pending sync" />}
                  {cardJob.isDemo && <ReportDemoBadge />}
                  <ReportStatusBadge tone={cardJob.tone} status={cardJob.status} />
                </div>
              </div>

              {/* Subtitle / Work Order info */}
              <p className="mt-1 line-clamp-2 break-words text-[11px] leading-snug text-brand-muted">
                {cardJob.id} · {cardJob.barangay ? t('Brgy. {barangay}', { barangay: cardJob.barangay }) : cardJob.location} ·{' '}
                {t('Noticed {time}', { time: cardJob.startedTime || cardJob.date })}
              </p>
              <ReportTimeline progress={cardJob.progress} tone={cardJob.tone} />
              {cardJob.tone !== 'resolved' && !cardJob.coordinates && (
                <p className="mt-2 break-words text-[11px] font-semibold text-brand-warning">
                  {t('This report has no GPS pin — navigation uses the barangay center.')}
                </p>
              )}

              {cardJob.staffArrivedAt && <p className="mt-2 text-xs font-bold text-emerald-700">{t('Arrival confirmed')}</p>}
              <details className="mt-2 min-w-0 rounded-xl border border-brand-line px-2.5 py-2 text-xs text-brand-ink">
                <summary className="cursor-pointer font-bold text-brand-blue">{t('Report details')}</summary>
                <div className="mt-1.5 space-y-1 break-words select-text">
                  <p><strong>{t('Barangay')}:</strong> {cardJob.barangay || '—'}</p>
                  <p><strong>{t('Pinned location')}:</strong> {cardJob.pinnedLocation || t('Not provided')}</p>
                  <p><strong>{t('Landmark')}:</strong> {cardJob.landmark || t('Not provided')}</p>
                  <p><strong>{t('Coordinates')}:</strong> {cardJob.coordinates ? `${cardJob.coordinates.latitude}, ${cardJob.coordinates.longitude}` : t('Not provided')}</p>
                  <p className="whitespace-pre-wrap"><strong>{t('Resident notes')}:</strong> {cardJob.notes || t('No notes were added.')}</p>
                  <EvidenceGallery photos={cardJob.photos} />
                </div>
              </details>

              {/* Action Buttons Row */}
              {cardJob.tone !== 'resolved' ? (
                <>
                  <ResolutionEvidenceInput files={evidenceFiles} onChange={setEvidenceForJob} disabled={isSubmitting} compact />
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => startNavigation(cardJob)}
                      className="pw-interactive flex h-11 items-center justify-center gap-1.5 rounded-2xl bg-brand-blue px-3 text-xs font-bold text-white shadow-xs hover:bg-brand-navy cursor-pointer"
                    >
                      <Navigation className="size-4 rotate-45" />
                      <span>{t('Navigate')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleMarkResolved}
                      disabled={isSubmitting}
                      className="pw-interactive flex h-11 items-center justify-center rounded-2xl bg-brand-yellow px-3 text-xs font-bold text-brand-navy shadow-xs hover:bg-[#f5cb00] disabled:opacity-60 cursor-pointer"
                    >
                      {cardJob.order ? t('Complete work order') : t('Mark resolved')}
                    </button>
                  </div>

                  <p className="mt-1.5 text-[10px] leading-4 text-brand-muted">{t('Directions send your current location and destination to the routing service.')}</p>

                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination(cardJob))}`}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1.5 flex items-center justify-center gap-1.5 text-[11px] font-bold text-brand-blue underline underline-offset-4"
                  >
                    {t('Open in Google Maps')}
                  </a>
                </>
              ) : (
                <p className="mt-4 rounded-xl bg-emerald-50 px-3 py-2.5 text-xs font-semibold text-emerald-700">
                  {t('Resolved — this job needs no further action.')}
                </p>
              )}
            </div>
          </div>
        </aside>
      )}

      {/* PERSISTENT BOTTOM NAVIGATION */}
      <PortalMobileNav role="staff" onMap />
    </div>
  )
}
