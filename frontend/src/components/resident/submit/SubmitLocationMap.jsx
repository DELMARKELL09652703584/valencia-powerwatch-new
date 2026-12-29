import L from 'leaflet'
import { Layers, LocateFixed, Search, X } from 'lucide-react'
import { MapContainer, Marker, TileLayer } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import { MapClickToPin, MapSizeFix } from '../../common/MapHelpers'
import { GpsStatusBanner } from '../../common/GpsStatusBanner'
import { useLanguage } from '../../../lib/i18n'

const STREET_TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'
const STREET_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
const SATELLITE_TILE_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
const SATELLITE_ATTRIBUTION = 'Tiles &copy; Esri'

const reportPinIcon = L.divIcon({
  className: '',
  iconSize: [36, 36],
  iconAnchor: [18, 18],
  html: `
    <div style="width:36px;height:36px;border-radius:50%;background:#ffd500;border:3px solid #172b68;box-shadow:0 4px 12px rgba(23,43,104,.3);display:flex;align-items:center;justify-content:center;">
      <div style="width:10px;height:10px;border-radius:50%;background:#172b68;"></div>
    </div>
  `,
})

/** Interactive Leaflet pin picker used both inline in Step 3 and in the full-screen modal. */
export function SubmitLocationMap({ pin, onPick, mapRef, expanded = false, basemap = 'street' }) {
  const isSatellite = basemap === 'satellite'
  return (
    <MapContainer
      ref={mapRef}
      center={[pin.lat, pin.lng]}
      zoom={15}
      zoomControl={expanded}
      scrollWheelZoom={expanded}
      className="h-full w-full"
    >
      <TileLayer
        key={basemap}
        url={isSatellite ? SATELLITE_TILE_URL : STREET_TILE_URL}
        attribution={isSatellite ? SATELLITE_ATTRIBUTION : STREET_ATTRIBUTION}
      />
      <MapSizeFix delayMs={150} />
      <MapClickToPin onPick={onPick} />
      <Marker
        position={[pin.lat, pin.lng]}
        icon={reportPinIcon}
        draggable
        eventHandlers={{
          dragend: (event) => {
            const { lat, lng } = event.target.getLatLng()
            onPick(lat, lng)
          },
        }}
      />
    </MapContainer>
  )
}

/** Full-screen map modal for precise pin search and manual adjustments on small mobile screens. */
export function ExpandedLocationModal({
  pinPosition,
  expandedMapRef,
  closeMapButtonRef,
  basemap = 'street',
  onToggleBasemap,
  onPickPin,
  onClose,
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
  onLocatePlace,
  isSearchingPlace,
  barangay,
  purok,
  purokStatus,
}) {
  const { t } = useLanguage()

  const handleSearch = (event) => {
    event?.preventDefault()
    const clean = (pinnedLocation || '').trim()
    onLocatePlace?.(clean || barangay)
  }

  return (
    <div
      className="fixed inset-0 z-[2000] flex flex-col bg-brand-paper"
      role="dialog"
      aria-modal="true"
      aria-labelledby="expanded-map-title"
    >
      <header className="flex items-center justify-between gap-3 border-b border-brand-line bg-white/95 px-4 py-3 backdrop-blur-lg">
        <div className="min-w-0">
          <h2 id="expanded-map-title" className="truncate text-sm font-bold text-brand-navy">
            {t('Pick the report location')}
          </h2>
          <p className="truncate text-xs text-brand-muted">{t('Tap the map, drag the pin, or search Barangay / Purok.')}</p>
        </div>
        <button
          ref={closeMapButtonRef}
          type="button"
          onClick={onClose}
          aria-label={t('Close expanded map')}
          className="pw-interactive grid size-9 shrink-0 place-items-center rounded-xl border border-brand-line bg-white text-brand-navy hover:bg-brand-paper cursor-pointer"
        >
          <X className="size-4.5" aria-hidden="true" />
        </button>
      </header>

      <div className="relative z-0 min-h-0 flex-1">
        <SubmitLocationMap pin={pinPosition} onPick={onPickPin} mapRef={expandedMapRef} expanded basemap={basemap} />
        {onToggleBasemap && (
          <button
            type="button"
            onClick={onToggleBasemap}
            className="pw-interactive absolute right-3 top-3 z-[1000] inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-brand-line bg-white/95 px-2.5 text-[11px] font-bold text-brand-navy shadow-sm backdrop-blur-xs hover:bg-white cursor-pointer"
          >
            <Layers className="size-3.5 text-brand-blue" aria-hidden="true" />
            <span>{basemap === 'street' ? t('Satellite') : t('Street')}</span>
          </button>
        )}
      </div>

      <div className="space-y-2.5 rounded-t-3xl border-t border-brand-line bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] shadow-[0_-10px_30px_rgba(20,38,92,0.12)]">
        <form onSubmit={handleSearch} className="flex items-center gap-2">
          <input
            type="text"
            value={pinnedLocation}
            onChange={(event) => setPinnedLocation?.(event.target.value)}
            placeholder={t('Search Barangay, Purok, or street…')}
            aria-label={t('Search Barangay, Purok, or street')}
            className="min-h-11 min-w-0 flex-1 rounded-xl border border-brand-line bg-brand-paper/60 px-3.5 py-2 text-sm font-medium text-brand-navy placeholder:text-brand-muted focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/15 focus:outline-none"
          />
          <button
            type="submit"
            disabled={isSearchingPlace}
            className="pw-interactive inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-brand-blue px-3.5 text-xs font-bold text-white shadow-xs hover:bg-brand-navy cursor-pointer disabled:opacity-60"
          >
            <Search className={`size-3.5 ${isSearchingPlace ? 'animate-pulse' : ''}`} aria-hidden="true" />
            <span>{isSearchingPlace ? t('Locating…') : t('Locate')}</span>
          </button>
        </form>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onUseCurrentLocation}
            disabled={isLocating}
            className="pw-interactive flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-brand-blue/25 bg-brand-tint/60 px-3 text-xs font-bold text-brand-blue hover:bg-brand-tint cursor-pointer disabled:cursor-wait disabled:opacity-70"
          >
            <LocateFixed className={`size-4 ${isLocating ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{isLocating ? t('Locating…') : t('Use my current location')}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="pw-interactive min-h-11 shrink-0 rounded-xl bg-brand-navy px-4 text-xs font-bold text-white shadow-xs hover:bg-brand-blue cursor-pointer"
          >
            {t('Done')}
          </button>
        </div>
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
          <div className="space-y-1">
            <p className={`break-words text-xs font-medium leading-relaxed ${isLocationError ? 'text-brand-warning' : 'text-[#137a48]'}`}>
              {locationMessage}
            </p>
            {canRestoreGpsPin && onRestoreSavedGpsPin && (
              <button
                type="button"
                onClick={onRestoreSavedGpsPin}
                className="text-xs font-bold text-brand-blue underline underline-offset-2 hover:text-brand-navy cursor-pointer"
              >
                {t('Keep my GPS pin instead')}
              </button>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-brand-line/70 pt-2 text-[11px] text-brand-muted">
          <span className="tabular-nums">
            {t('Pin: {lat}, {lng}', { lat: pinPosition.lat.toFixed(5), lng: pinPosition.lng.toFixed(5) })}
          </span>
          <span className="font-semibold text-brand-navy">
            {purok
              ? `${purok} · Brgy. ${barangay}`
              : purokStatus === 'coarse_gps' || purokStatus === 'unverified'
              ? `Brgy. ${barangay} (${t('Confirm your Purok / Sitio')})`
              : `Brgy. ${barangay}`}
          </span>
        </div>
      </div>
    </div>
  )
}
