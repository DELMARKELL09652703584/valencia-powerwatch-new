import L from 'leaflet'
import { LocateFixed, Search, X } from 'lucide-react'
import { MapContainer, Marker, TileLayer } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import { MapClickToPin, MapSizeFix } from '../../common/MapHelpers'
import { GpsStatusBanner } from '../../common/GpsStatusBanner'
import { useLanguage } from '../../../lib/i18n'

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
export function SubmitLocationMap({ pin, onPick, mapRef, expanded = false }) {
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
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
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
      <header className="flex items-center justify-between border-b border-brand-line bg-white px-4 py-3">
        <div>
          <h2 id="expanded-map-title" className="text-sm font-extrabold text-brand-navy">
            {t('Pick the report location')}
          </h2>
          <p className="text-[11px] text-brand-muted">{t('Tap the map, drag the pin, or search Barangay / Purok.')}</p>
        </div>
        <button
          ref={closeMapButtonRef}
          type="button"
          onClick={onClose}
          aria-label={t('Close expanded map')}
          className="grid size-9 place-items-center rounded-xl border border-brand-line bg-white text-brand-muted cursor-pointer"
        >
          <X className="size-4.5" />
        </button>
      </header>

      <div className="relative z-0 min-h-0 flex-1">
        <SubmitLocationMap pin={pinPosition} onPick={onPickPin} mapRef={expandedMapRef} expanded />
      </div>

      <div className="space-y-2 border-t border-brand-line bg-white p-4">
        <form onSubmit={handleSearch} className="flex items-center gap-2">
          <input
            type="text"
            value={pinnedLocation}
            onChange={(event) => setPinnedLocation?.(event.target.value)}
            placeholder={t('Search Barangay, Purok, or street…')}
            aria-label={t('Search Barangay, Purok, or street')}
            className="min-w-0 flex-1 rounded-xl border border-brand-line bg-brand-paper px-3 py-2 text-xs font-medium text-brand-navy placeholder:text-brand-muted focus:border-brand-blue focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            disabled={isSearchingPlace}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-brand-blue px-3 text-xs font-bold text-white shadow-xs hover:bg-brand-navy cursor-pointer disabled:opacity-60"
          >
            <Search className={`size-3.5 ${isSearchingPlace ? 'animate-pulse' : ''}`} />
            <span>{isSearchingPlace ? t('Locating…') : t('Locate')}</span>
          </button>
        </form>

        <button
          type="button"
          onClick={onUseCurrentLocation}
          disabled={isLocating}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-2xl border border-brand-line bg-white text-xs font-bold text-brand-blue shadow-xs hover:bg-brand-paper active:scale-[0.99] transition-all cursor-pointer disabled:cursor-wait disabled:opacity-70"
        >
          <LocateFixed className={`size-4 ${isLocating ? 'animate-spin' : ''}`} />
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
          <p className={`break-words text-[11px] leading-relaxed ${isLocationError ? 'text-brand-warning' : 'text-[#137a48]'}`}>
            {locationMessage}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-brand-muted">
          <span>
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
