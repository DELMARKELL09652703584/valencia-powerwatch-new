import {
  Compass,
  ExternalLink,
  Focus,
  Layers,
  LocateFixed,
  Navigation,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Route as RouteIcon,
  X,
} from 'lucide-react'
import L from 'leaflet'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { MapContainer, Marker, Popup, TileLayer } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import { VALENCIA_CENTER, barangayCenters } from '../../../lib/geo'
import { normalizeText as normalizeName } from '../../../lib/formatters'
import { REPORT_STAGE_META, REPORT_STAGE_ORDER } from '../../../lib/reportStages'
import {
  distanceMeters,
  fetchDrivingRoute,
  formatDistance,
  formatDuration,
  pointAlongRoute,
  selectAlternativeRoute,
} from '../../../lib/routing'
import { supabase } from '../../../lib/supabase'
import { MapSizeFix } from '../../common/MapHelpers'
import { RouteGuidanceLayer } from '../../common/RouteGuidanceLayer'

const STATUS_ORDER = REPORT_STAGE_ORDER
const statusMeta = REPORT_STAGE_META
const LIVE_POLL_INTERVAL_MS = 10000
const SIM_TICK_MS = 140

function makeReportIcon(color) {
  return L.divIcon({
    className: '',
    iconSize: [18, 18],
    iconAnchor: [9, 9],
    popupAnchor: [0, -10],
    html: `<div style="width:18px;height:18px;border-radius:50%;background:${color};border:2.5px solid #fff;box-shadow:0 2px 7px rgba(15,23,42,.42);"></div>`,
  })
}

const reportIcons = Object.fromEntries(
  STATUS_ORDER.map((status) => [status, makeReportIcon(statusMeta[status].color)]),
)

const crewUnitIcon = L.divIcon({
  className: 'pw-crew-unit-icon',
  iconSize: [34, 34],
  iconAnchor: [17, 17],
  html: `
    <div style="position:relative;width:34px;height:34px;display:flex;align-items:center;justify-content:center;">
      <span style="position:absolute;inset:-4px;border-radius:9999px;background:rgba(37,99,235,0.35);animation:ping 1.6s cubic-bezier(0,0,.2,1) infinite;"></span>
      <div style="position:relative;width:30px;height:30px;border-radius:50%;background:#1d4ed8;border:3px solid #ffd500;box-shadow:0 4px 12px rgba(15,23,42,0.45);display:flex;align-items:center;justify-content:center;">
        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/></svg>
      </div>
    </div>
  `,
})

function ReportPopup({ report, approximate }) {
  const meta = statusMeta[report.tone] ?? statusMeta.submitted

  return (
    <div className="min-w-[190px] space-y-1 text-xs text-brand-ink">
      <div className="flex items-center justify-between gap-3">
        <strong className="text-brand-navy">{report.id}</strong>
        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${meta.badgeClass}`}>
          {meta.label}
        </span>
      </div>
      <p className="font-bold text-brand-ink">{report.outageType}</p>
      <p className="text-brand-muted">
        {report.barangay ? `Brgy. ${report.barangay}` : 'Barangay not provided'}
      </p>
      <p className="text-brand-muted">
        Reported by {report.residentName || 'Unknown resident'}
      </p>
      <p className="text-brand-muted">
        {report.pinnedLocation || report.landmark || 'No landmark provided'}
      </p>
      {approximate && (
        <p className="font-semibold text-brand-warning">
          No pin captured — plotted at the barangay center.
        </p>
      )}
    </div>
  )
}

function hasTeamGps(team) {
  const loc = team?.lastKnownLocation
  return Boolean(loc && Number.isFinite(Number(loc.latitude)) && Number.isFinite(Number(loc.longitude)))
}

export function ReportLocationMap({ report, teams = [], fill = false }) {
  const mapRef = useRef(null)
  const routeSessionRef = useRef(0)
  const gpsWatchRef = useRef(null)
  const [basemap, setBasemap] = useState('street')
  const [showRouteOverlay, setShowRouteOverlay] = useState(Boolean(fill))
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false)
  const [originMode, setOriginMode] = useState('auto') // 'auto' | 'hq' | 'my_gps' | `team:${id}`
  const [adminGps, setAdminGps] = useState(null) // { lat, lng, accuracy, updatedAt }
  const [adminGpsError, setAdminGpsError] = useState('')
  const [liveStaff, setLiveStaff] = useState([])
  const [route, setRoute] = useState(null)
  const [isFetchingRoute, setIsFetchingRoute] = useState(false)
  const [routeError, setRouteError] = useState('')
  const [routeRetryKey, setRouteRetryKey] = useState(0)

  // Simulation playback state along the active driving route (client-side monitor preview)
  const [simPlaying, setSimPlaying] = useState(false)
  const [simProgress, setSimProgress] = useState(0)
  const [simSpeed, setSimSpeed] = useState(1)

  const centerByBarangay = useMemo(
    () =>
      Object.fromEntries(
        barangayCenters.map((barangay) => [normalizeName(barangay.name), barangay]),
      ),
    [],
  )

  const { position, approximate } = useMemo(() => {
    if (report.coordinates) {
      return {
        position: [report.coordinates.latitude, report.coordinates.longitude],
        approximate: false,
      }
    }
    const center = centerByBarangay[normalizeName(report.barangay)]
    if (center) {
      return { position: [center.lat, center.lng], approximate: true }
    }
    return { position: null, approximate: false }
  }, [centerByBarangay, report.barangay, report.coordinates])

  // Real-time live crew GPS polling while reviewing a report
  useEffect(() => {
    if (!fill || !supabase) return undefined
    let active = true
    const refreshLiveStaff = async () => {
      if (document.visibilityState !== 'visible') return
      try {
        const { data, error } = await supabase.rpc('admin_live_staff_locations')
        if (!active || error || !Array.isArray(data)) return
        const fresh = data.filter(
          (row) =>
            Number.isFinite(Number(row.latitude)) &&
            Number.isFinite(Number(row.longitude)) &&
            Date.now() - Date.parse(row.updated_at) < 120000,
        )
        setLiveStaff(fresh)
      } catch {
        // Silently preserve existing coordinates if RPC is temporarily unavailable.
      }
    }
    refreshLiveStaff()
    const timer = setInterval(refreshLiveStaff, LIVE_POLL_INTERVAL_MS)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [fill, report.id])

  // Cleanup browser GPS watch when unmounting or leaving My GPS mode
  useEffect(() => {
    return () => {
      if (gpsWatchRef.current !== null && navigator.geolocation?.clearWatch) {
        navigator.geolocation.clearWatch(gpsWatchRef.current)
        gpsWatchRef.current = null
      }
    }
  }, [])

  const teamsWithGps = useMemo(() => teams.filter(hasTeamGps), [teams])

  const matchingLiveStaff = useMemo(() => {
    return (
      liveStaff.find((s) => s.report_reference === report.id) ||
      liveStaff.find((s) => report.assignedStaffId && s.staff_id === report.assignedStaffId) ||
      null
    )
  }, [liveStaff, report.assignedStaffId, report.id])

  const assignedTeamWithGps = useMemo(() => {
    const teamIds = new Set([
      ...(Array.isArray(report.teamIds) ? report.teamIds : []),
      ...(report.assignedTeamId ? [report.assignedTeamId] : []),
    ])
    return teamsWithGps.find((t) => teamIds.has(t.id)) || null
  }, [report.assignedTeamId, report.teamIds, teamsWithGps])

  const selectedOrigin = useMemo(() => {
    if (originMode === 'my_gps' && adminGps) {
      return {
        kind: 'gps',
        position: [adminGps.lat, adminGps.lng],
        accuracy: adminGps.accuracy,
        label: 'Your Live GPS',
      }
    }
    if (originMode.startsWith('team:')) {
      const id = originMode.slice(5)
      const chosen = teamsWithGps.find((t) => t.id === id)
      if (chosen) {
        return {
          kind: 'team',
          position: [Number(chosen.lastKnownLocation.latitude), Number(chosen.lastKnownLocation.longitude)],
          accuracy: chosen.lastKnownLocation.accuracy ?? null,
          label: `${chosen.name} (Team GPS)`,
        }
      }
    }
    if (originMode === 'auto') {
      if (matchingLiveStaff) {
        return {
          kind: 'live_staff',
          position: [Number(matchingLiveStaff.latitude), Number(matchingLiveStaff.longitude)],
          accuracy: matchingLiveStaff.accuracy_m ?? null,
          label: `${matchingLiveStaff.staff_name || 'Field Staff'} (Live GPS)`,
        }
      }
      if (assignedTeamWithGps) {
        return {
          kind: 'team',
          position: [
            Number(assignedTeamWithGps.lastKnownLocation.latitude),
            Number(assignedTeamWithGps.lastKnownLocation.longitude),
          ],
          accuracy: assignedTeamWithGps.lastKnownLocation.accuracy ?? null,
          label: `${assignedTeamWithGps.name} (Team GPS)`,
        }
      }
    }
    return {
      kind: 'hq',
      position: VALENCIA_CENTER,
      accuracy: null,
      label: 'Operations Dispatch HQ (Valencia)',
    }
  }, [adminGps, assignedTeamWithGps, matchingLiveStaff, originMode, teamsWithGps])

  // Fetch OSRM driving route + alternatives whenever origin/report or route mode changes
  const originLat = selectedOrigin.position?.[0]
  const originLng = selectedOrigin.position?.[1]
  const destLat = position?.[0]
  const destLng = position?.[1]

  useEffect(() => {
    if (!showRouteOverlay || originLat == null || originLng == null || destLat == null || destLng == null) {
      return undefined
    }
    const session = ++routeSessionRef.current
    const from = [originLat, originLng]
    const to = [destLat, destLng]

    const timer = setTimeout(() => {
      if (session !== routeSessionRef.current) return
      setIsFetchingRoute(true)
      setRouteError('')

      fetchDrivingRoute(from, to)
        .then((nextRoute) => {
          if (session !== routeSessionRef.current) return
          setRoute(nextRoute)
          setRouteError('')
          setIsFetchingRoute(false)
          setSimPlaying(false)
          setSimProgress(0)
          if (fill && nextRoute?.geometry?.length) {
            mapRef.current?.fitBounds(nextRoute.geometry, { padding: [44, 44], maxZoom: 15 })
          }
        })
        .catch(() => {
          if (session !== routeSessionRef.current) return
          setRoute(null)
          setIsFetchingRoute(false)
          setRouteError('Road route unavailable right now.')
        })
    }, 0)

    return () => {
      clearTimeout(timer)
      routeSessionRef.current += 1
    }
  }, [destLat, destLng, fill, originLat, originLng, routeRetryKey, showRouteOverlay])

  // Smooth on-map crew dispatch simulation ticker
  useEffect(() => {
    if (!simPlaying || !route?.geometry?.length) return undefined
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
  }, [route?.geometry?.length, simPlaying, simSpeed])

  const simState = useMemo(() => {
    if (!route?.geometry?.length || simProgress <= 0) return null
    return pointAlongRoute(route, simProgress)
  }, [route, simProgress])

  const handleToggleMyGps = () => {
    if (!navigator.geolocation) {
      setAdminGpsError('Device GPS is not available.')
      return
    }
    if (originMode === 'my_gps' && gpsWatchRef.current !== null) {
      navigator.geolocation.clearWatch(gpsWatchRef.current)
      gpsWatchRef.current = null
      setOriginMode('auto')
      setAdminGpsError('')
      return
    }
    setAdminGpsError('')
    setShowRouteOverlay(true)
    if (gpsWatchRef.current !== null && navigator.geolocation.clearWatch) {
      navigator.geolocation.clearWatch(gpsWatchRef.current)
    }
    gpsWatchRef.current = navigator.geolocation.watchPosition(
      ({ coords, timestamp }) => {
        setAdminGps({
          lat: coords.latitude,
          lng: coords.longitude,
          accuracy: coords.accuracy,
          updatedAt: timestamp || Date.now(),
        })
        setOriginMode('my_gps')
        setAdminGpsError('')
      },
      () => {
        setAdminGpsError('Allow location access to route from your live GPS.')
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 10000 },
    )
  }

  const handleSelectOriginMode = (nextMode) => {
    if (nextMode === 'my_gps') {
      handleToggleMyGps()
      return
    }
    if (gpsWatchRef.current !== null && navigator.geolocation?.clearWatch) {
      navigator.geolocation.clearWatch(gpsWatchRef.current)
      gpsWatchRef.current = null
    }
    setAdminGpsError('')
    setOriginMode(nextMode)
  }

  const focusPin = useCallback(() => {
    const target = position ?? VALENCIA_CENTER
    mapRef.current?.flyTo(target, position ? 15 : 12, { duration: 0.7 })
  }, [position])

  const fitRouteOrReset = useCallback(() => {
    if (showRouteOverlay && route?.geometry?.length) {
      mapRef.current?.fitBounds(route.geometry, { padding: [44, 44], maxZoom: 15 })
      return
    }
    mapRef.current?.flyTo(VALENCIA_CENTER, 12, { duration: 0.7 })
  }, [route, showRouteOverlay])

  const streetTiles = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'
  const satelliteTiles =
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
  const tileUrl = basemap === 'satellite' ? satelliteTiles : streetTiles
  const tileAttribution =
    basemap === 'satellite'
      ? 'Tiles &copy; Esri'
      : '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'

  const googleMapsUrl = position
    ? `https://www.google.com/maps/dir/?api=1&destination=${position[0]},${position[1]}`
    : null

  const straightLineMeters =
    selectedOrigin.position && position ? distanceMeters(selectedOrigin.position, position) : null

  return (
    <div
      className={
        fill
          ? 'relative h-full w-full overflow-hidden bg-white'
          : 'mt-2.5 overflow-hidden rounded-xl border border-brand-line'
      }
    >
      <MapContainer
        ref={mapRef}
        center={position ?? VALENCIA_CENTER}
        zoom={position ? 15 : 12}
        scrollWheelZoom
        doubleClickZoom
        zoomControl
        attributionControl
        className="h-full w-full"
        style={fill ? { height: '100%', width: '100%' } : { height: '240px', width: '100%' }}
      >
        <TileLayer url={tileUrl} attribution={tileAttribution} />
        <MapSizeFix lat={position?.[0]} lng={position?.[1]} />

        {showRouteOverlay && route && (
          <RouteGuidanceLayer
            route={route}
            activeGeometry={simState?.remainingGeometry || null}
            remainingDistance={simState?.remainingDistanceMeters ?? null}
            remainingDuration={simState?.etaSeconds ?? null}
            originPosition={selectedOrigin.position}
            originLabel={selectedOrigin.label}
            originAccuracy={selectedOrigin.accuracy}
            showOriginMarker={selectedOrigin.kind !== 'team'}
            pulseOrigin={selectedOrigin.kind === 'gps' || selectedOrigin.kind === 'live_staff'}
            onSelectAlternative={(alt) => {
              setRoute((current) => selectAlternativeRoute(current, alt))
              setSimProgress(0)
              setSimPlaying(false)
            }}
          />
        )}

        {showRouteOverlay && simState?.position && (
          <Marker position={simState.position} icon={crewUnitIcon} zIndexOffset={650}>
            <Popup>
              <div className="space-y-0.5 text-xs text-brand-ink">
                <strong className="text-brand-navy">Simulated Crew Unit</strong>
                <p>Remaining: {formatDistance(simState.remainingDistanceMeters)}</p>
                <p>ETA: {simState.arrived ? 'Arrived on site' : formatDuration(simState.etaSeconds)}</p>
              </div>
            </Popup>
          </Marker>
        )}

        {showRouteOverlay && selectedOrigin.kind === 'team' && selectedOrigin.position && (
          <Marker position={selectedOrigin.position} icon={crewUnitIcon} zIndexOffset={550}>
            <Popup>
              <div className="text-xs font-bold text-brand-navy">{selectedOrigin.label}</div>
            </Popup>
          </Marker>
        )}

        {position && (
          <Marker
            position={position}
            icon={reportIcons[report.tone] ?? reportIcons.submitted}
            zIndexOffset={600}
          >
            <Popup>
              <ReportPopup report={report} approximate={approximate} />
            </Popup>
          </Marker>
        )}
      </MapContainer>

      {/* Bottom-left status legend matching AdminMap */}
      <div className="pointer-events-none absolute bottom-4 left-4 z-[1000] hidden rounded-xl border border-brand-line bg-white/95 px-3 py-2 shadow-md backdrop-blur sm:block">
        <p className="text-[10px] font-bold uppercase tracking-wider text-brand-muted">
          Legend
        </p>
        <div className="mt-1.5 grid grid-cols-2 gap-x-4 gap-y-1">
          {STATUS_ORDER.map((status) => (
            <span
              key={status}
              className="flex items-center gap-1.5 text-[10px] font-semibold text-brand-muted"
            >
              <span
                className="size-2 rounded-full"
                style={{ background: statusMeta[status].color }}
              />
              {statusMeta[status].label}
            </span>
          ))}
        </div>
      </div>

      {/* Top-right floating controls matching AdminMap */}
      <div className="absolute right-14 top-4 z-[1000] flex flex-row items-end gap-1 md:right-4 md:flex-col md:gap-2">
        <button
          type="button"
          onClick={focusPin}
          className="grid size-10 place-items-center rounded-xl border border-brand-line bg-white text-brand-ink shadow-md transition-colors hover:bg-brand-paper cursor-pointer"
          title="Focus report pin"
        >
          <Focus className="size-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={fitRouteOrReset}
          className="grid size-10 place-items-center rounded-xl border border-brand-line bg-white text-brand-ink shadow-md transition-colors hover:bg-brand-paper cursor-pointer"
          title={showRouteOverlay && route ? 'Fit route overview' : 'Reset Valencia view'}
        >
          <Compass className="size-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() =>
            setBasemap((current) => (current === 'street' ? 'satellite' : 'street'))
          }
          className="grid size-10 place-items-center rounded-xl border border-brand-line bg-white text-brand-ink shadow-md transition-colors hover:bg-brand-paper cursor-pointer"
          title={basemap === 'street' ? 'Switch to satellite view' : 'Switch to street view'}
        >
          <Layers className="size-4" aria-hidden="true" />
        </button>
        {googleMapsUrl && (
          <a
            href={googleMapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="grid size-10 place-items-center rounded-xl border border-brand-line bg-white text-brand-blue shadow-md transition-colors hover:bg-brand-navy hover:text-white"
            title="Open in Google Maps"
          >
            <ExternalLink className="size-4" aria-hidden="true" />
          </a>
        )}
      </div>

      {/* Compact mobile toggle pill (keeps 25dvh mobile map clean; opens monitor drawer on tap) */}
      {fill && position && (
        <button
          type="button"
          onClick={() => {
            setShowRouteOverlay(true)
            setMobilePanelOpen((open) => !open)
          }}
          className="pw-interactive absolute bottom-2.5 left-2.5 z-[1010] inline-flex items-center gap-1.5 rounded-full border border-brand-line bg-white/95 px-3 py-1.5 text-[11px] font-bold text-brand-navy shadow-md backdrop-blur sm:hidden cursor-pointer"
        >
          <RouteIcon className="size-3.5 text-[#1d4ed8]" aria-hidden="true" />
          <span>
            {route
              ? `${formatDuration(simState?.etaSeconds ?? route.duration)} · ${formatDistance(simState?.remainingDistanceMeters ?? route.distance)}`
              : 'Route & Monitor'}
          </span>
        </button>
      )}

      {/* Route Guidance, Live GPS Tracking & Simulation Control Card */}
      {fill && position && (
        <div
          className={`pw-fade-up pointer-events-auto absolute z-[1020] rounded-2xl border border-brand-line bg-white/95 p-3 shadow-xl backdrop-blur-md ${
            mobilePanelOpen
              ? 'inset-x-2.5 bottom-11 block sm:inset-x-auto sm:left-auto sm:right-4 sm:bottom-4 sm:w-[320px]'
              : 'hidden sm:block sm:right-4 sm:bottom-4 sm:w-[320px]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-blue-50 text-[#1d4ed8]">
                <Navigation className="size-3.5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-[11px] font-extrabold text-brand-navy">
                  Route Guidance &amp; Monitor
                </p>
                <p className="truncate text-[10px] font-medium text-brand-muted">
                  {matchingLiveStaff
                    ? `Live GPS: ${matchingLiveStaff.staff_name}`
                    : selectedOrigin.label}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleToggleMyGps}
                title="Use my live device GPS as route origin"
                className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[10px] font-bold cursor-pointer ${
                  originMode === 'my_gps'
                    ? 'border-[#1d4ed8] bg-[#1d4ed8] text-white'
                    : 'border-brand-line bg-white text-brand-blue hover:bg-brand-paper'
                }`}
              >
                <LocateFixed className="size-3" aria-hidden="true" />
                <span>My GPS</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (mobilePanelOpen) {
                    setMobilePanelOpen(false)
                  } else {
                    setShowRouteOverlay((on) => !on)
                  }
                }}
                aria-label={mobilePanelOpen ? 'Minimize route panel' : showRouteOverlay ? 'Hide route' : 'Show route'}
                className="grid size-7 place-items-center rounded-lg border border-brand-line bg-white text-brand-muted hover:text-brand-navy cursor-pointer"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {showRouteOverlay && (
            <div className="mt-2.5 space-y-2 border-t border-brand-line/80 pt-2">
              <div className="flex items-center gap-1.5">
                <select
                  aria-label="Route starting point"
                  value={originMode}
                  onChange={(event) => handleSelectOriginMode(event.target.value)}
                  className="h-7 min-w-0 flex-1 rounded-lg border border-brand-line bg-brand-paper/60 px-2 text-[11px] font-semibold text-brand-navy focus:border-[#1d4ed8] focus:outline-none cursor-pointer"
                >
                  <option value="auto">
                    {matchingLiveStaff
                      ? `Live GPS: ${matchingLiveStaff.staff_name}`
                      : assignedTeamWithGps
                        ? `Assigned: ${assignedTeamWithGps.name}`
                        : 'Auto (Operations HQ)'}
                  </option>
                  <option value="hq">Operations HQ (Valencia City)</option>
                  {adminGps && <option value="my_gps">My Live GPS</option>}
                  {teamsWithGps.map((team) => (
                    <option key={team.id} value={`team:${team.id}`}>
                      Team GPS: {team.name}
                    </option>
                  ))}
                </select>
                {route && (
                  <button
                    type="button"
                    onClick={fitRouteOrReset}
                    className="h-7 shrink-0 rounded-lg border border-brand-line bg-white px-2 text-[10px] font-bold text-brand-blue hover:bg-brand-paper cursor-pointer"
                  >
                    Fit
                  </button>
                )}
              </div>

              {adminGpsError && (
                <p className="text-[10px] font-semibold text-amber-800">{adminGpsError}</p>
              )}

              {route ? (
                <>
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-blue-50/80 px-2.5 py-1.5 text-[11px]">
                    <div className="min-w-0">
                      <p className="font-extrabold text-[#1d4ed8]">
                        {simState?.arrived
                          ? 'Arrived at reported pin'
                          : `${formatDuration(simState?.etaSeconds ?? route.duration)} · ${formatDistance(simState?.remainingDistanceMeters ?? route.distance)}`}
                      </p>
                      <p className="truncate text-[10px] text-brand-muted">
                        {simState?.nextStep?.instruction ||
                          (route.alternatives?.length
                            ? `${route.alternatives.length} alt route(s) · click gray line to switch`
                            : 'Driving route ready')}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-md bg-white px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-brand-navy border border-blue-200/80">
                      {Math.round(simProgress * 100)}%
                    </span>
                  </div>

                  {/* Direct on-map route simulation playback controls */}
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        if (simProgress >= 1) setSimProgress(0)
                        setSimPlaying((p) => !p)
                      }}
                      className="inline-flex h-7 flex-1 items-center justify-center gap-1 rounded-lg bg-[#1d4ed8] px-2.5 text-[11px] font-bold text-white hover:bg-brand-navy cursor-pointer"
                    >
                      {simPlaying ? (
                        <>
                          <Pause className="size-3" aria-hidden="true" />
                          <span>Pause</span>
                        </>
                      ) : (
                        <>
                          <Play className="size-3 fill-current" aria-hidden="true" />
                          <span>{simProgress > 0 && simProgress < 1 ? 'Resume' : 'Simulate route'}</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSimSpeed((s) => (s === 1 ? 3 : 1))}
                      title="Toggle simulation speed"
                      className="h-7 rounded-lg border border-brand-line bg-white px-2 text-[10px] font-bold text-brand-navy hover:bg-brand-paper cursor-pointer"
                    >
                      {simSpeed}x
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSimPlaying(false)
                        setSimProgress(0)
                      }}
                      disabled={simProgress === 0 && !simPlaying}
                      title="Reset route simulation"
                      aria-label="Reset simulation"
                      className="grid size-7 place-items-center rounded-lg border border-brand-line bg-white text-brand-muted hover:text-brand-navy disabled:opacity-45 cursor-pointer"
                    >
                      <RotateCcw className="size-3" aria-hidden="true" />
                    </button>
                  </div>
                </>
              ) : isFetchingRoute ? (
                <p className="text-[11px] font-semibold text-[#1d4ed8]">
                  Loading Google-style road route &amp; alternatives…
                </p>
              ) : routeError ? (
                <div className="flex items-center justify-between gap-2 text-[11px] text-brand-muted">
                  <span>
                    {straightLineMeters !== null
                      ? `~${formatDistance(straightLineMeters)} direct distance (${routeError})`
                      : routeError}
                  </span>
                  <button
                    type="button"
                    onClick={() => setRouteRetryKey((v) => v + 1)}
                    className="inline-flex shrink-0 items-center gap-1 font-bold text-[#1d4ed8] hover:underline cursor-pointer"
                  >
                    <RefreshCw className="size-3" aria-hidden="true" />
                    Retry
                  </button>
                </div>
              ) : null}
            </div>
          )}
        </div>
      )}

      {fill && !showRouteOverlay && position && (
        <button
          type="button"
          onClick={() => setShowRouteOverlay(true)}
          className="pw-interactive absolute bottom-4 right-4 z-[1010] hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-brand-line bg-white/95 px-3 py-2 text-xs font-bold text-[#1d4ed8] shadow-lg backdrop-blur hover:bg-white cursor-pointer"
        >
          <RouteIcon className="size-3.5" aria-hidden="true" />
          <span>Show Route Guidance</span>
        </button>
      )}
    </div>
  )
}
