import {
  Compass,
  Focus,
  LocateFixed,
  Maximize2,
  Minimize2,
} from 'lucide-react'
import L from 'leaflet'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { MapContainer, Marker, Popup, TileLayer } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import AdminNavbar from '../../components/admin/navbar'
import AdminSidebar from '../../components/admin/sidebar'
import PageHeader from '../../components/common/pageHeader'
import { RouteGuidanceLayer } from '../../components/common/RouteGuidanceLayer'
import {
  SidebarInset,
  SidebarProvider,
} from '../../components/ui/sidebar'
import { loadAllReports } from '../../lib/reports'
import { evaluateGpsState, formatGpsTimestamp } from '../../lib/gpsStatus'
import { loadTeams } from '../../lib/teams'
import { supabase } from '../../lib/supabase'
import { VALENCIA_CENTER, barangayCenters, resolveReportCoordinates } from '../../lib/geo'
import {
  distanceMeters,
  fetchDrivingRoute,
  formatDistance,
  formatDuration,
  nearestRouteIndex,
  pointAlongRoute,
  routeProgress,
  selectAlternativeRoute,
} from '../../lib/routing'
import { icons } from '../../components/admin/mapData'
import { FlyToControl } from '../../components/admin/mapControls'
import TeamTrackingCard from '../../components/admin/TeamTrackingCard'
import ReportRouteMonitorCard from '../../components/admin/ReportRouteMonitorCard'
import {
  formatMapPingAge,
  groupActiveTeamReports,
  hasValidLocation,
  makeTeamIcon,
  reportIcons,
  STATUS_ORDER,
  statusMeta,
} from '../../components/admin/map/mapUtils'
import { ReportPopup, TeamPopup } from '../../components/admin/map/MapPopups'
import { AdminMapSidebar } from '../../components/admin/map/AdminMapSidebar'

const OFF_ROUTE_METERS = 120
const ROUTE_MOVE_THRESHOLD_METERS = 80
const REROUTE_COOLDOWN_MS = 15000
const LIVE_POLL_INTERVAL_MS = 10000
const SIM_TICK_MS = 140
const liveStaffIcon = L.divIcon({ className: '', iconSize: [28, 28], iconAnchor: [14, 14], html: '<div style="width:28px;height:28px;border:3px solid white;border-radius:50%;background:#16a34a;box-shadow:0 2px 8px #0008"></div>' })
const simUnitIcon = L.divIcon({
  className: 'pw-sim-crew-icon',
  iconSize: [34, 34],
  iconAnchor: [17, 17],
  html: '<div style="position:relative;width:34px;height:34px;display:flex;align-items:center;justify-content:center;"><span style="position:absolute;inset:-4px;border-radius:9999px;background:rgba(29,78,216,0.35);animation:ping 1.6s cubic-bezier(0,0,.2,1) infinite;"></span><div style="position:relative;width:28px;height:28px;border-radius:50%;background:#1d4ed8;border:3px solid #ffd500;box-shadow:0 4px 12px rgba(15,23,42,0.45);display:flex;align-items:center;justify-content:center;"><svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/></svg></div></div>',
})

export default function AdminMap() {
  const [reports, setReports] = useState([])
  const [teams, setTeams] = useState([])
  const [liveStaff, setLiveStaff] = useState([])
  const [liveStaffError, setLiveStaffError] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [sidebarTab, setSidebarTab] = useState(() =>
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('focusTeam')
      ? 'teams'
      : 'reports',
  )
  const [showTeams, setShowTeams] = useState(true)
  const [showReports, setShowReports] = useState(true)
  const [statusFilter, setStatusFilter] = useState(() =>
    Object.fromEntries(STATUS_ORDER.map((status) => [status, true])),
  )
  const [basemap, setBasemap] = useState('street')
  const [showBarangays, setShowBarangays] = useState(false)
  const [flyTarget, setFlyTarget] = useState(null)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [trackedTeamId, setTrackedTeamId] = useState(null)
  const [selectedTrackedJobId, setSelectedTrackedJobId] = useState(null)
  const [routeState, setRouteState] = useState(null)
  const [isFetchingRoute, setIsFetchingRoute] = useState(false)
  const [routeRetryKey, setRouteRetryKey] = useState(0)

  // Submitted report route monitoring, real-time admin GPS & route simulation
  const [monitoredReportId, setMonitoredReportId] = useState(null)
  const [reportOriginMode, setReportOriginMode] = useState('auto')
  const [adminGps, setAdminGps] = useState(null)
  const [adminGpsError, setAdminGpsError] = useState('')
  const [reportRouteState, setReportRouteState] = useState(null)
  const [isFetchingReportRoute, setIsFetchingReportRoute] = useState(false)
  const [reportRouteRetryKey, setReportRouteRetryKey] = useState(0)
  const [simPlaying, setSimPlaying] = useState(false)
  const [simProgress, setSimProgress] = useState(0)
  const [simSpeed, setSimSpeed] = useState(1)

  const mapRef = useRef(null)
  const mapContainerRef = useRef(null)
  const hasInitialFitRef = useRef(false)
  const lastRouteFetchRef = useRef({ key: '', from: null, at: 0, shouldFit: false })
  const refreshInFlightRef = useRef(false)
  const routeSessionRef = useRef(0)
  const reportRouteSessionRef = useRef(0)
  const adminGpsWatchRef = useRef(null)

  useEffect(() => {
    if (!supabase) return undefined
    let active = true
    const refresh = async () => {
      if (document.visibilityState !== 'visible') return
      const { data, error } = await supabase.rpc('admin_live_staff_locations')
      if (!active) return
      if (error) { setLiveStaffError('Live staff locations are unavailable.'); return }
      setLiveStaff(Array.isArray(data) ? data : [])
      setLiveStaffError('')
      setNowMs(Date.now())
    }
    refresh()
    const timer = setInterval(refresh, LIVE_POLL_INTERVAL_MS)
    const onVisible = () => { if (document.visibilityState === 'visible') refresh() }
    document.addEventListener('visibilitychange', onVisible)
    return () => { active = false; clearInterval(timer); document.removeEventListener('visibilitychange', onVisible) }
  }, [])
  const currentStaff = liveStaff.filter((staff) => Number.isFinite(Number(staff.latitude)) && Number.isFinite(Number(staff.longitude)) && nowMs - Date.parse(staff.updated_at) < 120000)

  const reload = () => {
    setLoadError('')
    setIsLoading(true)
    setReloadKey((value) => value + 1)
  }

  useEffect(() => {
    let active = true

    Promise.all([loadAllReports({ operations: true }), loadTeams()])
      .then(([reportRows, teamRows]) => {
        if (!active) return
        setReports(reportRows)
        setTeams(teamRows)
        setNowMs(Date.now())

        const focusTeamId = new URLSearchParams(window.location.search).get('focusTeam')
        if (focusTeamId && !hasInitialFitRef.current) {
          const targetTeam = teamRows.find((t) => t.id === focusTeamId)
          if (targetTeam && hasValidLocation(targetTeam)) {
            hasInitialFitRef.current = true
            const grouped = groupActiveTeamReports(teamRows, reportRows)
            const firstJob = (grouped[targetTeam.id] || [])[0] ?? null
            setTrackedTeamId(targetTeam.id)
            setSelectedTrackedJobId(firstJob?.id ?? null)
            const teamPos = [targetTeam.lastKnownLocation.latitude, targetTeam.lastKnownLocation.longitude]
            const target = resolveReportCoordinates(firstJob)
            if (target) {
              setIsFetchingRoute(true)
              lastRouteFetchRef.current.shouldFit = true
              mapRef.current?.fitBounds([teamPos, target.position], { padding: [56, 56], maxZoom: 15 })
            } else {
              setFlyTarget({
                id: targetTeam.id,
                lat: teamPos[0],
                lng: teamPos[1],
                zoom: 16,
                ts: Date.now(),
              })
            }
          }
        }
      })
      .catch(() => {
        if (!active) return
        setReports([])
        setTeams([])
        setLoadError('We could not load map data. Check your connection and try again.')
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })

    return () => {
      active = false
    }
  }, [reloadKey])

  const refreshSilently = useCallback(async () => {
    if (refreshInFlightRef.current) return
    refreshInFlightRef.current = true
    try {
      const [reportRows, teamRows] = await Promise.all([loadAllReports({ operations: true }), loadTeams()])
      setReports(reportRows)
      setTeams(teamRows)
      setNowMs(Date.now())
    } catch {
      // Preserve last snapshot if a background refresh fails transiently.
    } finally {
      refreshInFlightRef.current = false
    }
  }, [])

  // Keep field team GPS pins, ping ages, and routes updated in real time.
  useEffect(() => {
    const interval = setInterval(() => {
      setNowMs(Date.now())
      if (document.visibilityState === 'visible') {
        refreshSilently()
      }
    }, LIVE_POLL_INTERVAL_MS)

    let channel = null
    if (supabase) {
      channel = supabase
        .channel('admin-live-map')
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'teams' }, (payload) => {
          const updated = payload.new
          if (!updated?.id) return
          setTeams((current) =>
            current.map((team) =>
              team.id === updated.id
                ? {
                    ...team,
                    status: updated.status ?? team.status,
                    lastKnownLocation: updated.last_known_location ?? team.lastKnownLocation,
                    updatedAt: updated.updated_at ?? team.updatedAt,
                  }
                : team,
            ),
          )
          setNowMs(Date.now())
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'teams' }, (payload) => {
          if (payload.eventType !== 'UPDATE') refreshSilently()
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'reports' }, () => {
          refreshSilently()
        })
        .subscribe()
    }

    return () => {
      clearInterval(interval)
      if (channel && supabase) supabase.removeChannel(channel)
    }
  }, [refreshSilently])

  useEffect(() => {
    const onFullscreenChange = () => setIsFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onFullscreenChange)
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange)
  }, [])

  useEffect(() => {
    if (!isFullscreen) return undefined
    const timer = setTimeout(() => mapRef.current?.invalidateSize(), 150)
    return () => clearTimeout(timer)
  }, [isFullscreen])

  // Map teams that have valid coordinates
  const mappedTeams = useMemo(() => teams.filter(hasValidLocation), [teams])

  const teamMap = useMemo(
    () => Object.fromEntries(teams.map((t) => [t.id, t.name])),
    [teams],
  )

  const activeReportsByTeam = useMemo(
    () => groupActiveTeamReports(teams, reports),
    [teams, reports],
  )

  // Every report gets a pin: its captured coordinates, or its barangay center when no pin exists.
  const mappedReports = useMemo(
    () =>
      reports.flatMap((report) => {
        const resolved = resolveReportCoordinates(report)
        if (!resolved) return []
        return [{ ...report, position: resolved.position, approximate: resolved.approximate }]
      }),
    [reports],
  )

  const counts = useMemo(() => {
    const byStatus = Object.fromEntries(STATUS_ORDER.map((status) => [status, 0]))
    reports.forEach((report) => {
      if (byStatus[report.tone] !== undefined) byStatus[report.tone] += 1
    })
    return byStatus
  }, [reports])

  const visibleReports = useMemo(
    () => mappedReports.filter((report) => statusFilter[report.tone] !== false),
    [mappedReports, statusFilter],
  )

  const trackedTeam = useMemo(
    () => teams.find((team) => team.id === trackedTeamId) ?? null,
    [teams, trackedTeamId],
  )

  const trackedTeamPosition = useMemo(() => {
    if (!hasValidLocation(trackedTeam)) return null
    return [trackedTeam.lastKnownLocation.latitude, trackedTeam.lastKnownLocation.longitude]
  }, [trackedTeam])

  const trackedActiveJobs = useMemo(
    () => (trackedTeamId ? activeReportsByTeam[trackedTeamId] || [] : []),
    [activeReportsByTeam, trackedTeamId],
  )

  const trackedJob = useMemo(
    () => trackedActiveJobs.find((job) => job.id === selectedTrackedJobId) ?? trackedActiveJobs[0] ?? null,
    [trackedActiveJobs, selectedTrackedJobId],
  )

  const trackedTarget = useMemo(() => resolveReportCoordinates(trackedJob), [trackedJob])

  const activeRoute =
    routeState?.teamId === trackedTeamId && routeState?.jobId === trackedJob?.id
      ? routeState.route
      : null
  const activeRouteError =
    routeState?.teamId === trackedTeamId && routeState?.jobId === trackedJob?.id
      ? routeState.error
      : ''

  const trackedProgress = useMemo(
    () => (trackedTeamPosition && activeRoute ? routeProgress(activeRoute, trackedTeamPosition) : null),
    [activeRoute, trackedTeamPosition],
  )

  const trackedPolylinePositions = useMemo(() => {
    if (!activeRoute?.geometry?.length) return null
    if (!trackedTeamPosition) return activeRoute.geometry
    const { index } = nearestRouteIndex(activeRoute.geometry, trackedTeamPosition)
    const remaining = activeRoute.geometry.slice(index + 1)
    return remaining.length > 0
      ? [trackedTeamPosition, ...remaining]
      : [trackedTeamPosition, activeRoute.geometry[activeRoute.geometry.length - 1]]
  }, [activeRoute, trackedTeamPosition])

  // Monitored submitted report route guidance + origin resolution
  const monitoredReport = useMemo(
    () => (monitoredReportId ? reports.find((r) => r.id === monitoredReportId) ?? null : null),
    [monitoredReportId, reports],
  )
  const monitoredTarget = useMemo(() => resolveReportCoordinates(monitoredReport), [monitoredReport])
  const monitoredLiveStaffMatch = useMemo(() => {
    if (!monitoredReport) return null
    return (
      currentStaff.find((s) => s.report_reference === monitoredReport.id) ||
      currentStaff.find((s) => monitoredReport.assignedStaffId && s.staff_id === monitoredReport.assignedStaffId) ||
      null
    )
  }, [currentStaff, monitoredReport])
  const monitoredOrigin = useMemo(() => {
    if (reportOriginMode === 'my_gps' && adminGps) {
      return { kind: 'gps', position: [adminGps.lat, adminGps.lng], accuracy: adminGps.accuracy, label: 'Your Live GPS' }
    }
    if (reportOriginMode.startsWith('team:')) {
      const id = reportOriginMode.slice(5)
      const chosen = mappedTeams.find((t) => t.id === id)
      if (chosen) {
        return {
          kind: 'team',
          position: [chosen.lastKnownLocation.latitude, chosen.lastKnownLocation.longitude],
          accuracy: chosen.lastKnownLocation.accuracy ?? null,
          label: `${chosen.name} (Team GPS)`,
        }
      }
    }
    if (reportOriginMode === 'auto' && monitoredReport) {
      if (monitoredLiveStaffMatch) {
        return {
          kind: 'live_staff',
          position: [Number(monitoredLiveStaffMatch.latitude), Number(monitoredLiveStaffMatch.longitude)],
          accuracy: monitoredLiveStaffMatch.accuracy_m ?? null,
          label: `${monitoredLiveStaffMatch.staff_name} (Live GPS)`,
        }
      }
      const assigned = mappedTeams.find((t) => t.id === monitoredReport.assignedTeamId)
      if (assigned) {
        return {
          kind: 'team',
          position: [assigned.lastKnownLocation.latitude, assigned.lastKnownLocation.longitude],
          accuracy: assigned.lastKnownLocation.accuracy ?? null,
          label: `${assigned.name} (Team GPS)`,
        }
      }
    }
    return { kind: 'hq', position: VALENCIA_CENTER, accuracy: null, label: 'Operations HQ (Valencia City)' }
  }, [adminGps, mappedTeams, monitoredLiveStaffMatch, monitoredReport, reportOriginMode])

  const activeMonitoredRoute =
    reportRouteState?.reportId === monitoredReportId ? reportRouteState.route : null
  const activeMonitoredRouteError =
    reportRouteState?.reportId === monitoredReportId ? reportRouteState.error : ''

  const simulationRoute = trackedTeamId ? activeRoute : activeMonitoredRoute
  const simState = useMemo(() => {
    if (!simulationRoute?.geometry?.length || simProgress <= 0) return null
    return pointAlongRoute(simulationRoute, simProgress)
  }, [simProgress, simulationRoute])

  useEffect(() => {
    if (!simPlaying || !simulationRoute?.geometry?.length) return undefined
    const timer = setInterval(() => {
      setSimProgress((prev) => {
        const next = prev + 0.012 * simSpeed
        if (next >= 1) {
          setSimPlaying(false)
          return 1
        }
        return next
      })
    }, SIM_TICK_MS)
    return () => clearInterval(timer)
  }, [simPlaying, simSpeed, simulationRoute?.geometry?.length])

  useEffect(() => {
    return () => {
      if (adminGpsWatchRef.current !== null && navigator.geolocation?.clearWatch) {
        navigator.geolocation.clearWatch(adminGpsWatchRef.current)
        adminGpsWatchRef.current = null
      }
    }
  }, [])

  const monitoredOriginLat = monitoredOrigin.position?.[0]
  const monitoredOriginLng = monitoredOrigin.position?.[1]
  const monitoredDestLat = monitoredTarget?.position?.[0]
  const monitoredDestLng = monitoredTarget?.position?.[1]

  useEffect(() => {
    if (
      !monitoredReportId ||
      monitoredOriginLat == null ||
      monitoredOriginLng == null ||
      monitoredDestLat == null ||
      monitoredDestLng == null
    ) {
      return undefined
    }
    const session = ++reportRouteSessionRef.current
    const targetReportId = monitoredReportId
    const from = [monitoredOriginLat, monitoredOriginLng]
    const to = [monitoredDestLat, monitoredDestLng]

    const timer = setTimeout(() => {
      if (session !== reportRouteSessionRef.current) return
      setIsFetchingReportRoute(true)
      fetchDrivingRoute(from, to)
        .then((nextRoute) => {
          if (session !== reportRouteSessionRef.current) return
          setReportRouteState({ reportId: targetReportId, route: nextRoute, error: '' })
          setIsFetchingReportRoute(false)
          setSimPlaying(false)
          setSimProgress(0)
          if (nextRoute?.geometry?.length) {
            mapRef.current?.fitBounds(nextRoute.geometry, { padding: [56, 56], maxZoom: 15 })
          }
        })
        .catch(() => {
          if (session !== reportRouteSessionRef.current) return
          setReportRouteState({ reportId: targetReportId, route: null, error: 'Could not load driving route.' })
          setIsFetchingReportRoute(false)
        })
    }, 0)

    return () => {
      clearTimeout(timer)
      reportRouteSessionRef.current += 1
    }
  }, [monitoredDestLat, monitoredDestLng, monitoredOriginLat, monitoredOriginLng, monitoredReportId, reportRouteRetryKey])

  // Ensure the tracked or monitored incident destination marker stays visible while its blue route is shown.
  const mapReportPins = useMemo(() => {
    const basePins = showReports ? visibleReports : []
    const requiredIds = [trackedJob?.id, monitoredReportId].filter(Boolean)
    const missing = requiredIds
      .filter((id) => !basePins.some((report) => report.id === id))
      .map((id) => mappedReports.find((report) => report.id === id))
      .filter(Boolean)
    return missing.length > 0 ? [...basePins, ...missing] : basePins
  }, [mappedReports, monitoredReportId, showReports, trackedJob, visibleReports])

  const approximateCount = visibleReports.filter((report) => report.approximate).length
  const unmappedCount = reports.length - mappedReports.length

  useEffect(() => {
    if (hasInitialFitRef.current) return
    if (mappedReports.length === 0 && mappedTeams.length === 0) return
    hasInitialFitRef.current = true
    const points = [
      ...mappedReports.map((report) => report.position),
      ...mappedTeams.map((t) => [t.lastKnownLocation.latitude, t.lastKnownLocation.longitude]),
    ]
    mapRef.current?.fitBounds(points, { padding: [48, 48], maxZoom: 13 })
  }, [mappedReports, mappedTeams])

  useEffect(() => {
    if (!trackedTeamId || !trackedJob || !trackedTeamPosition || !trackedTarget) return

    const pairKey = `${trackedTeamId}:${trackedJob.id}:${trackedTarget.position[0].toFixed(5)},${trackedTarget.position[1].toFixed(5)}:r${routeRetryKey}`
    const samePair = lastRouteFetchRef.current.key === pairKey
    const elapsed = Date.now() - lastRouteFetchRef.current.at
    const hasRouteForPair =
      routeState?.teamId === trackedTeamId &&
      routeState?.jobId === trackedJob.id &&
      Boolean(routeState?.route)

    if (samePair && hasRouteForPair) {
      const offRoute =
        nearestRouteIndex(routeState.route.geometry, trackedTeamPosition).distance > OFF_ROUTE_METERS
      const startMoved = lastRouteFetchRef.current.from
        ? distanceMeters(lastRouteFetchRef.current.from, trackedTeamPosition) > ROUTE_MOVE_THRESHOLD_METERS
        : false
      if ((!offRoute && !startMoved) || elapsed < REROUTE_COOLDOWN_MS) return
    } else if (samePair && routeState?.error && elapsed < REROUTE_COOLDOWN_MS) {
      return
    }

    lastRouteFetchRef.current = {
      key: pairKey,
      from: trackedTeamPosition,
      at: Date.now(),
      shouldFit: !samePair || lastRouteFetchRef.current.shouldFit,
    }

    const session = ++routeSessionRef.current
    const targetTeamId = trackedTeamId
    const targetJobId = trackedJob.id

    fetchDrivingRoute(trackedTeamPosition, trackedTarget.position)
      .then((nextRoute) => {
        if (session !== routeSessionRef.current) return
        setRouteState({ teamId: targetTeamId, jobId: targetJobId, route: nextRoute, error: '' })
        setIsFetchingRoute(false)
        if (lastRouteFetchRef.current.shouldFit) {
          lastRouteFetchRef.current.shouldFit = false
          mapRef.current?.fitBounds(nextRoute.geometry, { padding: [56, 56], maxZoom: 15 })
        }
      })
      .catch(() => {
        if (session !== routeSessionRef.current) return
        setRouteState((prev) => ({
          teamId: targetTeamId,
          jobId: targetJobId,
          route: prev?.teamId === targetTeamId && prev?.jobId === targetJobId ? prev.route : null,
          error: 'Could not load driving route.',
        }))
        setIsFetchingRoute(false)
      })
  }, [
    routeRetryKey,
    routeState,
    trackedJob,
    trackedTarget,
    trackedTeamId,
    trackedTeamPosition,
  ])

  const handleTrackTeam = useCallback(
    (team) => {
      if (!team || !hasValidLocation(team)) return
      setMonitoredReportId(null)
      setReportRouteState(null)
      setSimPlaying(false)
      setSimProgress(0)
      setShowTeams(true)
      setTrackedTeamId(team.id)

      const teamJobs = activeReportsByTeam[team.id] || []
      const nextJob =
        team.id === trackedTeamId
          ? teamJobs.find((job) => job.id === selectedTrackedJobId) ?? teamJobs[0] ?? null
          : teamJobs[0] ?? null

      setSelectedTrackedJobId(nextJob?.id ?? null)
      const teamPos = [team.lastKnownLocation.latitude, team.lastKnownLocation.longitude]
      const target = resolveReportCoordinates(nextJob)

      if (target) {
        const sameActiveRoute =
          activeRoute && trackedTeamId === team.id && trackedJob?.id === nextJob?.id
        lastRouteFetchRef.current.shouldFit = true
        if (!sameActiveRoute) {
          setIsFetchingRoute(true)
          mapRef.current?.fitBounds([teamPos, target.position], { padding: [56, 56], maxZoom: 15 })
        } else {
          mapRef.current?.fitBounds(activeRoute.geometry, { padding: [56, 56], maxZoom: 15 })
        }
      } else {
        setIsFetchingRoute(false)
        setFlyTarget({
          id: team.id,
          lat: teamPos[0],
          lng: teamPos[1],
          zoom: 16,
          ts: Date.now(),
        })
      }
    },
    [activeReportsByTeam, activeRoute, selectedTrackedJobId, trackedJob, trackedTeamId],
  )

  const handleStopTracking = useCallback(() => {
    routeSessionRef.current += 1
    setTrackedTeamId(null)
    setSelectedTrackedJobId(null)
    setRouteState(null)
    setIsFetchingRoute(false)
    setSimPlaying(false)
    setSimProgress(0)
  }, [])

  const handleMonitorReport = useCallback((report) => {
    if (!report) return
    routeSessionRef.current += 1
    setTrackedTeamId(null)
    setSelectedTrackedJobId(null)
    setRouteState(null)
    setIsFetchingRoute(false)
    setSimPlaying(false)
    setSimProgress(0)
    setShowReports(true)
    if (monitoredReportId === report.id && activeMonitoredRoute?.geometry?.length) {
      mapRef.current?.fitBounds(activeMonitoredRoute.geometry, { padding: [56, 56], maxZoom: 15 })
      return
    }
    setMonitoredReportId(report.id)
  }, [activeMonitoredRoute, monitoredReportId])

  const handleStopMonitoringReport = useCallback(() => {
    reportRouteSessionRef.current += 1
    setMonitoredReportId(null)
    setReportRouteState(null)
    setIsFetchingReportRoute(false)
    setSimPlaying(false)
    setSimProgress(0)
  }, [])

  const handleToggleAdminGps = useCallback(() => {
    if (!navigator.geolocation) {
      setAdminGpsError('Device GPS is not available.')
      return
    }
    if (reportOriginMode === 'my_gps' && adminGpsWatchRef.current !== null) {
      navigator.geolocation.clearWatch(adminGpsWatchRef.current)
      adminGpsWatchRef.current = null
      setReportOriginMode('auto')
      setAdminGpsError('')
      return
    }
    setAdminGpsError('')
    if (adminGpsWatchRef.current !== null && navigator.geolocation.clearWatch) {
      navigator.geolocation.clearWatch(adminGpsWatchRef.current)
    }
    adminGpsWatchRef.current = navigator.geolocation.watchPosition(
      ({ coords, timestamp }) => {
        setAdminGps({
          lat: coords.latitude,
          lng: coords.longitude,
          accuracy: coords.accuracy,
          updatedAt: timestamp || Date.now(),
        })
        setReportOriginMode('my_gps')
        setAdminGpsError('')
      },
      () => setAdminGpsError('Allow browser location access to use live GPS.'),
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 10000 },
    )
  }, [reportOriginMode])

  const handleSelectReportOriginMode = useCallback((nextMode) => {
    if (nextMode === 'my_gps') {
      handleToggleAdminGps()
      return
    }
    if (adminGpsWatchRef.current !== null && navigator.geolocation?.clearWatch) {
      navigator.geolocation.clearWatch(adminGpsWatchRef.current)
      adminGpsWatchRef.current = null
    }
    setAdminGpsError('')
    setReportOriginMode(nextMode)
  }, [handleToggleAdminGps])

  const handleReframeMonitoredReport = useCallback(() => {
    if (activeMonitoredRoute?.geometry?.length) {
      mapRef.current?.fitBounds(activeMonitoredRoute.geometry, { padding: [56, 56], maxZoom: 15 })
    } else if (monitoredOrigin.position && monitoredTarget?.position) {
      mapRef.current?.fitBounds([monitoredOrigin.position, monitoredTarget.position], { padding: [56, 56], maxZoom: 15 })
    }
  }, [activeMonitoredRoute, monitoredOrigin.position, monitoredTarget])

  const handleSelectTrackedJob = useCallback(
    (jobId) => {
      setSelectedTrackedJobId(jobId)
      const nextJob = trackedActiveJobs.find((job) => job.id === jobId)
      const target = resolveReportCoordinates(nextJob)
      if (target && trackedTeamPosition) {
        setIsFetchingRoute(true)
        lastRouteFetchRef.current.shouldFit = true
        mapRef.current?.fitBounds([trackedTeamPosition, target.position], {
          padding: [56, 56],
          maxZoom: 15,
        })
      }
    },
    [trackedActiveJobs, trackedTeamPosition],
  )

  const handleReframeTracked = useCallback(() => {
    if (activeRoute?.geometry?.length) {
      mapRef.current?.fitBounds(activeRoute.geometry, { padding: [56, 56], maxZoom: 15 })
    } else if (trackedTeamPosition && trackedTarget) {
      mapRef.current?.fitBounds([trackedTeamPosition, trackedTarget.position], {
        padding: [56, 56],
        maxZoom: 15,
      })
    } else if (trackedTeamPosition && trackedTeamId) {
      setFlyTarget({
        id: trackedTeamId,
        lat: trackedTeamPosition[0],
        lng: trackedTeamPosition[1],
        zoom: 16,
        ts: Date.now(),
      })
    }
  }, [activeRoute, trackedTarget, trackedTeamId, trackedTeamPosition])

  const handleRetryRoute = useCallback(() => {
    lastRouteFetchRef.current = { key: '', from: null, at: 0, shouldFit: true }
    setIsFetchingRoute(true)
    setRouteRetryKey((value) => value + 1)
  }, [])

  const resetView = useCallback(() => {
    mapRef.current?.flyTo(VALENCIA_CENTER, 12, { duration: 0.8 })
    setFlyTarget(null)
  }, [])

  const locateMe = useCallback(() => {
    mapRef.current?.locate({ setView: true, maxZoom: 15 })
  }, [])

  const fitAllPoints = useCallback(() => {
    const points = []
    if (showReports) {
      visibleReports.forEach((r) => points.push(r.position))
    }
    if (showTeams) {
      mappedTeams.forEach((t) =>
        points.push([t.lastKnownLocation.latitude, t.lastKnownLocation.longitude]),
      )
    }

    if (points.length === 0) {
      resetView()
      return
    }
    mapRef.current?.fitBounds(points, { padding: [48, 48], maxZoom: 14 })
  }, [mappedTeams, resetView, showReports, showTeams, visibleReports])

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      mapContainerRef.current?.requestFullscreen()
    } else {
      document.exitFullscreen()
    }
  }

  const streetTiles = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'
  const satelliteTiles = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
  const tileUrl = basemap === 'satellite' ? satelliteTiles : streetTiles
  const tileAttribution =
    basemap === 'satellite'
      ? 'Tiles &copy; Esri'
      : '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'

  return (
    <SidebarProvider>
      <AdminSidebar activePath="/admin/map" />
      <SidebarInset className="flex h-screen flex-col overflow-hidden bg-brand-paper">
        <AdminNavbar title="Operations" section="Report & Team Location Map" />

        <main id="main-content" tabIndex={-1} className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6 lg:overflow-hidden">
          <h1 className="sr-only">Incident map</h1>
          <div className="mx-auto flex h-full max-w-[1600px] flex-col gap-4">
            <PageHeader
              title="Report & Field Team Map"
              description="Real-time incident pins and live field team positions ('Aha na sila')."
            />

            <section aria-label="Live staff navigation" className="rounded-xl border border-brand-line bg-white px-4 py-2 text-xs text-brand-ink">
              <strong>Staff sharing live location: {currentStaff.length}</strong>
              <span className="ml-2 text-brand-muted">Updates about every 10 seconds; sharing requires staff consent and an open navigation screen.</span>
              {liveStaffError && <span role="alert" className="ml-2 text-red-700">{liveStaffError}</span>}
              <div className="mt-1 flex flex-wrap gap-2">
                {currentStaff.map((staff) => <button key={staff.staff_id} type="button" onClick={() => setFlyTarget({ id: staff.staff_id, lat: Number(staff.latitude), lng: Number(staff.longitude), zoom: 16, ts: Date.now() })} className="rounded-lg bg-green-50 px-2 py-1 font-bold text-green-800">{staff.staff_name} · {staff.report_reference} · {formatMapPingAge(staff.updated_at, nowMs)}</button>)}
              </div>
            </section>

            <div className="flex min-h-0 flex-1 flex-col gap-4 lg:flex-row">
              <div
                ref={mapContainerRef}
                className="pw-card relative min-h-[420px] flex-1 overflow-hidden lg:min-h-0"
              >
                <MapContainer
                  ref={mapRef}
                  center={VALENCIA_CENTER}
                  zoom={12}
                  className="h-full w-full"
                  zoomControl
                  attributionControl
                >
                  <TileLayer url={tileUrl} attribution={tileAttribution} />
                  <FlyToControl target={flyTarget} />

                  {currentStaff.map((staff) => {
                    const gps = evaluateGpsState({
                      hasFix: true,
                      updatedAt: staff.updated_at,
                      accuracy: staff.accuracy_m,
                      nowMs,
                    })
                    return (
                      <Marker key={`staff-${staff.staff_id}`} position={[Number(staff.latitude), Number(staff.longitude)]} icon={liveStaffIcon}>
                        <Popup>
                          <div className="space-y-1 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <strong>{staff.staff_name}</strong>
                              <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${gps.state === 'stale' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>
                                {gps.badge}
                              </span>
                            </div>
                            <p>{staff.team_name} · {staff.report_reference}</p>
                            <p>Updated: {formatGpsTimestamp(gps.timeMs) || formatMapPingAge(staff.updated_at, nowMs)} ({formatMapPingAge(staff.updated_at, nowMs)})</p>
                            <p>GPS accuracy: ±{Math.round(staff.accuracy_m)} m</p>
                          </div>
                        </Popup>
                      </Marker>
                    )
                  })}

                  {/* Tracked field team driving route with alternatives & inline ETA callouts */}
                  {trackedTeamId && activeRoute && (
                    <RouteGuidanceLayer
                      route={activeRoute}
                      activeGeometry={simState?.remainingGeometry || trackedPolylinePositions}
                      remainingDistance={simState?.remainingDistanceMeters ?? trackedProgress?.remaining ?? null}
                      remainingDuration={simState?.etaSeconds ?? trackedProgress?.etaSeconds ?? null}
                      showOriginMarker={false}
                      onSelectAlternative={(alt) => {
                        setRouteState((prev) =>
                          prev?.route ? { ...prev, route: selectAlternativeRoute(prev.route, alt) } : prev,
                        )
                        setSimProgress(0)
                        setSimPlaying(false)
                      }}
                    />
                  )}

                  {/* Monitored submitted report route guidance (blue primary + gray alternatives + ETA callouts) */}
                  {monitoredReportId && activeMonitoredRoute && (
                    <RouteGuidanceLayer
                      route={activeMonitoredRoute}
                      activeGeometry={simState?.remainingGeometry || null}
                      remainingDistance={simState?.remainingDistanceMeters ?? null}
                      remainingDuration={simState?.etaSeconds ?? null}
                      originPosition={monitoredOrigin.position}
                      originLabel={monitoredOrigin.label}
                      originAccuracy={monitoredOrigin.accuracy}
                      showOriginMarker={monitoredOrigin.kind !== 'team'}
                      pulseOrigin={monitoredOrigin.kind === 'gps' || monitoredOrigin.kind === 'live_staff'}
                      onSelectAlternative={(alt) => {
                        setReportRouteState((prev) =>
                          prev?.route ? { ...prev, route: selectAlternativeRoute(prev.route, alt) } : prev,
                        )
                        setSimProgress(0)
                        setSimPlaying(false)
                      }}
                    />
                  )}

                  {/* Animated simulation unit moving along the selected OSRM route */}
                  {simState?.position && (
                    <Marker position={simState.position} icon={simUnitIcon} zIndexOffset={650}>
                      <Popup>
                        <div className="space-y-0.5 text-xs text-brand-ink">
                          <strong className="text-brand-navy">Simulated Crew Progress</strong>
                          <p>Remaining: {formatDistance(simState.remainingDistanceMeters)}</p>
                          <p>ETA: {simState.arrived ? 'Arrived on site' : formatDuration(simState.etaSeconds)}</p>
                        </div>
                      </Popup>
                    </Marker>
                  )}

                  {/* Barangay Centers Layer */}
                  {showBarangays &&
                    barangayCenters.map((barangay) => (
                      <Marker key={barangay.name} position={[barangay.lat, barangay.lng]} icon={icons.barangay}>
                        <Popup>
                          <div className="text-xs text-brand-ink">
                            <strong className="block text-brand-navy">Brgy. {barangay.name}</strong>
                            <span className="text-brand-muted">
                              {barangay.households.toLocaleString()} households
                            </span>
                          </div>
                        </Popup>
                      </Marker>
                    ))}

                  {/* Field Team Markers ("Aha na sila") */}
                  {showTeams &&
                    mappedTeams.map((team) => {
                      const isTracked = trackedTeamId === team.id
                      return (
                        <Marker
                          key={`team-${team.id}`}
                          position={[team.lastKnownLocation.latitude, team.lastKnownLocation.longitude]}
                          icon={makeTeamIcon(team, isTracked)}
                        >
                          <Popup>
                            <TeamPopup
                              team={team}
                              assignedReports={activeReportsByTeam[team.id] || []}
                              nowMs={nowMs}
                              isTracked={isTracked}
                              onTrackTeam={handleTrackTeam}
                            />
                          </Popup>
                        </Marker>
                      )
                    })}

                  {/* Incident Report Markers */}
                  {mapReportPins.map((report) => (
                    <Marker
                      key={`report-${report.id}`}
                      position={report.position}
                      icon={reportIcons[report.tone] ?? reportIcons.pending}
                    >
                      <Popup>
                        <ReportPopup
                          report={report}
                          teamName={teamMap[report.assignedTeamId]}
                          isMonitored={monitoredReportId === report.id}
                          onMonitorReport={handleMonitorReport}
                        />
                      </Popup>
                    </Marker>
                  ))}
                </MapContainer>

                {trackedTeam && (
                  <TeamTrackingCard
                    team={trackedTeam}
                    activeJobs={trackedActiveJobs}
                    selectedJob={trackedJob}
                    isTargetApproximate={Boolean(trackedTarget?.approximate)}
                    progress={trackedProgress}
                    route={activeRoute}
                    isFetchingRoute={isFetchingRoute}
                    routeError={activeRouteError}
                    lastPingLabel={formatMapPingAge(trackedTeam.lastKnownLocation?.updated_at, nowMs)}
                    simPlaying={simPlaying}
                    simProgress={simProgress}
                    simSpeed={simSpeed}
                    simState={simState}
                    onToggleSim={() => {
                      if (simProgress >= 1) setSimProgress(0)
                      setSimPlaying((p) => !p)
                    }}
                    onToggleSimSpeed={() => setSimSpeed((s) => (s === 1 ? 3 : 1))}
                    onResetSim={() => {
                      setSimPlaying(false)
                      setSimProgress(0)
                    }}
                    onSelectJob={handleSelectTrackedJob}
                    onReframe={handleReframeTracked}
                    onRetryRoute={handleRetryRoute}
                    onStop={handleStopTracking}
                    nowMs={nowMs}
                  />
                )}

                {!trackedTeam && monitoredReport && (
                  <ReportRouteMonitorCard
                    report={monitoredReport}
                    originLabel={monitoredOrigin.label}
                    originMode={reportOriginMode}
                    onSelectOriginMode={handleSelectReportOriginMode}
                    onToggleAdminGps={handleToggleAdminGps}
                    adminGpsActive={Boolean(adminGps)}
                    adminGpsError={adminGpsError}
                    liveStaffMatch={monitoredLiveStaffMatch}
                    teamsWithGps={mappedTeams}
                    route={activeMonitoredRoute}
                    isFetchingRoute={isFetchingReportRoute}
                    routeError={activeMonitoredRouteError}
                    simPlaying={simPlaying}
                    simProgress={simProgress}
                    simSpeed={simSpeed}
                    simState={simState}
                    onToggleSim={() => {
                      if (simProgress >= 1) setSimProgress(0)
                      setSimPlaying((p) => !p)
                    }}
                    onToggleSimSpeed={() => setSimSpeed((s) => (s === 1 ? 3 : 1))}
                    onResetSim={() => {
                      setSimPlaying(false)
                      setSimProgress(0)
                    }}
                    onReframe={handleReframeMonitoredReport}
                    onRetryRoute={() => setReportRouteRetryKey((v) => v + 1)}
                    onClose={handleStopMonitoringReport}
                  />
                )}

                {/* Map Legend */}
                <div className="pw-fade-up pointer-events-none absolute bottom-4 left-4 z-[1000] hidden rounded-xl border border-brand-line bg-white/95 px-3 py-2 shadow-md backdrop-blur sm:block">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-brand-muted">Map Legend</p>
                  <div className="mt-1.5 grid grid-cols-2 gap-x-4 gap-y-1">
                    {STATUS_ORDER.map((status) => (
                      <span key={status} className="flex items-center gap-1.5 text-[10px] font-semibold text-brand-muted">
                        <span className="size-2 rounded-full" style={{ background: statusMeta[status].color }} />
                        {statusMeta[status].label}
                      </span>
                    ))}
                    <span className="flex items-center gap-1.5 text-[10px] font-semibold text-brand-blue col-span-2 pt-1 border-t border-brand-line">
                      <span className="size-2.5 rounded-full bg-blue-600 ring-2 ring-blue-300" />
                      Field Team (GPS Truck)
                    </span>
                    {(activeRoute || activeMonitoredRoute) && (
                      <span className="flex items-center gap-1.5 text-[10px] font-semibold text-[#1d4ed8] col-span-2">
                        <span className="h-1.5 w-3.5 rounded-full bg-[#1d4ed8] ring-1 ring-[#1d4ed8]/25" />
                        Active Route · Gray Alt
                      </span>
                    )}
                  </div>
                </div>

                {/* Quick Map Controls */}
                <div className="pw-fade-up absolute right-4 top-4 z-[1000] flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={fitAllPoints}
                    className="pw-interactive grid size-10 place-items-center rounded-xl border border-brand-line bg-white text-brand-ink shadow-md hover:bg-brand-paper cursor-pointer"
                    title="Fit all markers"
                  >
                    <Focus className="size-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={resetView}
                    className="pw-interactive grid size-10 place-items-center rounded-xl border border-brand-line bg-white text-brand-ink shadow-md hover:bg-brand-paper cursor-pointer"
                    title="Reset view"
                  >
                    <Compass className="size-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={locateMe}
                    className="pw-interactive grid size-10 place-items-center rounded-xl border border-brand-line bg-white text-brand-ink shadow-md hover:bg-brand-paper cursor-pointer"
                    title="My location"
                  >
                    <LocateFixed className="size-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={toggleFullscreen}
                    className="pw-interactive grid size-10 place-items-center rounded-xl border border-brand-line bg-white text-brand-ink shadow-md hover:bg-brand-paper cursor-pointer"
                    title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                  >
                    {isFullscreen ? (
                      <Minimize2 className="size-4" aria-hidden="true" />
                    ) : (
                      <Maximize2 className="size-4" aria-hidden="true" />
                    )}
                  </button>
                </div>

                {isLoading && (
                  <div className="absolute inset-0 z-[1100] grid place-items-center bg-white/70 backdrop-blur-sm">
                    <p className="rounded-xl bg-white px-4 py-2 text-xs font-bold text-brand-muted shadow-sm">
                      Loading map and live team positions…
                    </p>
                  </div>
                )}

                {!isLoading && loadError && (
                  <div className="absolute inset-0 z-[1100] grid place-items-center bg-white/80 p-6 backdrop-blur-sm">
                    <div className="max-w-sm rounded-xl border border-brand-line bg-white p-4 text-center shadow-sm">
                      <p className="text-sm font-bold text-[#b42318]">{loadError}</p>
                      <button
                        type="button"
                        onClick={reload}
                        className="mt-2 text-xs font-bold text-brand-blue underline underline-offset-4 cursor-pointer"
                      >
                        Try again
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Sidebar Panel with Tabs: Reports & Field Teams */}
              <AdminMapSidebar
                sidebarTab={sidebarTab}
                setSidebarTab={setSidebarTab}
                visibleReports={visibleReports}
                mappedTeams={mappedTeams}
                statusFilter={statusFilter}
                setStatusFilter={setStatusFilter}
                counts={counts}
                basemap={basemap}
                setBasemap={setBasemap}
                showTeams={showTeams}
                setShowTeams={setShowTeams}
                showBarangays={showBarangays}
                setShowBarangays={setShowBarangays}
                showReports={showReports}
                setShowReports={setShowReports}
                flyTarget={flyTarget}
                setFlyTarget={setFlyTarget}
                teamMap={teamMap}
                isLoading={isLoading}
                loadError={loadError}
                reports={reports}
                approximateCount={approximateCount}
                unmappedCount={unmappedCount}
                teams={teams}
                activeReportsByTeam={activeReportsByTeam}
                trackedTeamId={trackedTeamId}
                monitoredReportId={monitoredReportId}
                nowMs={nowMs}
                onTrackTeam={handleTrackTeam}
                onStopTracking={handleStopTracking}
                onMonitorReport={handleMonitorReport}
              />
            </div>
          </div>
        </main>
      </SidebarInset>
    </SidebarProvider>
  )
}
