import { useEffect } from 'react'
import { useMap, useMapEvents } from 'react-leaflet'

/** Attaches a click handler on a Leaflet map to select `[lat, lng]` pin coordinates. */
export function MapClickToPin({ onPick }) {
  useMapEvents({
    click(event) {
      onPick(event.latlng.lat, event.latlng.lng)
    },
  })
  return null
}

/**
 * Forces Leaflet to recalculate viewport tiles after modal or tab animations
 * and optionally recenters onto `[lat, lng]`.
 */
export function MapSizeFix({ lat = null, lng = null, zoom = 15, delayMs = 200 } = {}) {
  const map = useMap()
  useEffect(() => {
    map.invalidateSize()
    if (lat == null && lng == null && delayMs <= 0) return undefined

    const timer = setTimeout(() => {
      map.invalidateSize()
      if (lat != null && lng != null) {
        map.setView([lat, lng], zoom, { animate: false })
      }
    }, delayMs)
    return () => clearTimeout(timer)
  }, [map, lat, lng, zoom, delayMs])
  return null
}

/** Smoothly animates the Leaflet camera toward a target coordinate pair. */
export function MapController({ targetCoord, zoom = 14, duration = 1.2 }) {
  const map = useMap()
  useEffect(() => {
    if (targetCoord) {
      map.flyTo(targetCoord, zoom, { duration })
    }
  }, [targetCoord, zoom, duration, map])
  return null
}
