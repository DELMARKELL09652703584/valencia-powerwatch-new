import L from 'leaflet'
import { useEffect, useRef, useState } from 'react'
import { MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import { supabase } from '../../lib/supabase'
import { fetchDrivingRoute, formatDistance, formatDuration, selectAlternativeRoute } from '../../lib/routing'
import { useLanguage } from '../../lib/i18n'
import { evaluateGpsState } from '../../lib/gpsStatus'
import { GpsStatusBanner } from '../common/GpsStatusBanner'
import { RouteGuidanceLayer } from '../common/RouteGuidanceLayer'

const icon = (color, label) => L.divIcon({ className: '', iconSize: [30, 30], iconAnchor: [15, 15], html: `<span style="display:grid;place-items:center;width:30px;height:30px;border:3px solid white;border-radius:50%;background:${color};color:white;font-size:12px;font-weight:bold;box-shadow:0 2px 8px #0008">${label}</span>` })
const staffIcon = icon('#16804c', 'S')
const reportIcon = icon('#24449a', 'R')

function FitRoute({ start, end }) {
  const map = useMap()
  const initialBounds = useRef([start, end])
  useEffect(() => { map.fitBounds(initialBounds.current, { padding: [35, 35], maxZoom: 16 }) }, [map])
  return null
}

export default function StaffTrackingMap({ report }) {
  const { t } = useLanguage()
  const [tracking, setTracking] = useState(false)
  const [location, setLocation] = useState(null)
  const [route, setRoute] = useState(null)
  const [error, setError] = useState('')
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!tracking || !supabase) return undefined
    let active = true
    const update = async () => {
      if (document.visibilityState !== 'visible') return
      const { data, error: requestError } = await supabase.rpc('resident_live_staff_locations', { p_reference: report.id })
      if (!active) return
      if (requestError) { setLocation(null); setRoute(null); setError(t('Live staff location is unavailable.')); return }
      const latest = Array.isArray(data) ? data.filter((row) => Date.now() - Date.parse(row.updated_at) < 120000).sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at))[0] : null
      if (!latest) { setLocation(null); setRoute(null); setError(''); return }
      setLocation(latest)
      setError('')
    }
    update()
    const timer = setInterval(() => { setNow(Date.now()); update() }, 10000)
    const onVisible = () => { if (document.visibilityState === 'visible') { setNow(Date.now()); update() } }
    document.addEventListener('visibilitychange', onVisible)
    return () => { active = false; clearInterval(timer); document.removeEventListener('visibilitychange', onVisible) }
  }, [tracking, report.id, t])

  useEffect(() => {
    if (!location || !report.coordinates) return undefined
    let active = true
    const from = [Number(location.latitude), Number(location.longitude)]
    const to = [report.coordinates.latitude, report.coordinates.longitude]
    fetchDrivingRoute(from, to).then((result) => { if (active) setRoute(result) }).catch(() => { if (active) setRoute(null) })
    return () => { active = false }
  }, [location, report.coordinates])

  const from = location && [Number(location.latitude), Number(location.longitude)]
  const destination = report.coordinates && [report.coordinates.latitude, report.coordinates.longitude]
  const gpsHealth = location
    ? evaluateGpsState({
        hasFix: Boolean(from && from.every(Number.isFinite)),
        accuracy: location.accuracy_m,
        updatedAt: location.updated_at,
        nowMs: now,
      })
    : null
  const valid = from && from.every(Number.isFinite) && now - Date.parse(location.updated_at) < 120000

  return (
    <section className="pw-card pw-fade-up p-4 sm:p-5" aria-label={t('Staff live location')}>
      <h2 className="text-sm font-extrabold text-brand-navy">{t('Staff live location')}</h2>
      <p className="mt-1 text-xs leading-5 text-brand-muted">{t('Available only when the assigned staff member chooses to share with you. Route estimates use an external routing service and do not include live traffic.')}</p>
      {!destination && <p className="mt-2 text-xs text-brand-muted">{t('A report location pin is required to show the route.')}</p>}
      {destination && <button type="button" onClick={() => { setTracking((value) => !value); setLocation(null); setRoute(null); setError('') }} className="pw-interactive mt-3 rounded-xl bg-brand-blue px-4 py-2 text-xs font-bold text-white hover:bg-brand-navy cursor-pointer">{t(tracking ? 'Stop viewing staff location' : 'View staff location and route')}</button>}
      {tracking && error && <p role="alert" className="pw-toast mt-3 text-xs text-red-700">{error}</p>}
      {tracking && !error && !valid && <p role="status" className="pw-fade-up mt-3 text-xs text-brand-muted">{t('No live location is currently shared for this report. The staff member may be offline or sharing may be off.')}</p>}
      {tracking && valid && destination && <>
        <div className="pw-fade-up mt-3 space-y-2">
          <GpsStatusBanner
            hasFix
            accuracy={location.accuracy_m}
            updatedAt={location.updated_at}
            nowMs={now}
            compact
          />
          <p className="text-xs font-semibold text-brand-ink">
            {t('Staff location updated at {time}', { time: new Date(location.updated_at).toLocaleTimeString() })} · {t('GPS accuracy')} ±{Math.round(location.accuracy_m)} m
            {gpsHealth?.state === 'stale' ? ` · ${t('Waiting for fresh signal')}` : ''}
          </p>
        </div>
        <p className="mt-1 text-xs text-brand-muted">{route ? `${formatDistance(route.distance)} · ${formatDuration(route.duration)} · ${t('estimated, no live traffic')}` : t('Route unavailable or loading.')}</p>
        <div className="mt-3 h-72 overflow-hidden rounded-xl border border-brand-line sm:h-96">
          <MapContainer center={from} zoom={13} className="h-full w-full" scrollWheelZoom={false}>
            <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="&copy; OpenStreetMap contributors" />
            <FitRoute start={from} end={destination} />
            <Marker position={from} icon={staffIcon}><Popup>{t('Assigned staff')}</Popup></Marker>
            <Marker position={destination} icon={reportIcon}><Popup>{t('Reported location')}</Popup></Marker>
            {route && (
              <RouteGuidanceLayer
                route={route}
                showOriginMarker={false}
                onSelectAlternative={(alt) => setRoute((current) => selectAlternativeRoute(current, alt))}
              />
            )}
          </MapContainer>
        </div>
        <p className="mt-2 text-[11px] text-brand-muted">S: {t('Staff')} · R: {t('Reported location')}</p>
      </>}
    </section>
  )
}
