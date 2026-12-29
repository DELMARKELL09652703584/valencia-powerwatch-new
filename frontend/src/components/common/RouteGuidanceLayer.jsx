import L from 'leaflet'
import { Fragment, useMemo } from 'react'
import { Circle, Marker, Polyline, Popup } from 'react-leaflet'
import {
  formatDistance,
  formatDuration,
  pickRouteCalloutPoint,
} from '../../lib/routing'

function createOriginDotIcon(pulse = true) {
  const pulseRing = pulse
    ? '<span style="position:absolute;inset:-6px;border-radius:9999px;background:rgba(37,99,235,0.28);animation:ping 1.8s cubic-bezier(0,0,.2,1) infinite;"></span>'
    : ''
  return L.divIcon({
    className: 'pw-origin-dot-marker',
    iconSize: [22, 22],
    iconAnchor: [11, 11],
    html: `<div style="position:relative;width:22px;height:22px;display:flex;align-items:center;justify-content:center;">${pulseRing}<span style="position:relative;width:16px;height:16px;border-radius:9999px;background:#1d4ed8;border:3px solid #ffffff;box-shadow:0 2px 8px rgba(15,23,42,0.45);"></span></div>`,
  })
}

const staticOriginDotIcon = createOriginDotIcon(false)
const liveOriginDotIcon = createOriginDotIcon(true)

function createRouteCalloutIcon({ durationText, distanceText, primary, interactive = false }) {
  const bg = primary ? '#1d4ed8' : '#ffffff'
  const fg = primary ? '#ffffff' : '#14265c'
  const sub = primary ? '#dbeafe' : '#475569'
  const border = primary ? '2px solid #ffffff' : '1.5px solid #cbd5e1'
  const shadow = primary
    ? '0 8px 20px rgba(29,78,216,0.38)'
    : '0 6px 16px rgba(15,23,42,0.18)'
  const cursor = interactive && !primary ? 'cursor:pointer;' : ''

  return L.divIcon({
    className: 'pw-route-callout-icon',
    iconSize: [116, 46],
    iconAnchor: [58, 23],
    html: `
      <div style="display:inline-flex;flex-direction:column;align-items:center;justify-content:center;min-width:86px;max-width:128px;padding:5px 10px;border-radius:12px;background:${bg};color:${fg};border:${border};box-shadow:${shadow};${cursor}line-height:1.15;text-align:center;backdrop-filter:blur(4px);">
        <span style="font-size:12px;font-weight:800;white-space:nowrap;">${durationText}</span>
        <span style="margin-top:2px;font-size:10px;font-weight:700;color:${sub};white-space:nowrap;">${distanceText}</span>
      </div>
    `,
  })
}

/**
 * Shared Google-Maps-style route overlay for Leaflet:
 * draws alternative routes in gray with clickable white ETA callouts,
 * active primary route in blue with a vibrant blue ETA callout,
 * and an optional origin GPS dot with accuracy ring.
 */
export function RouteGuidanceLayer({
  route,
  activeGeometry = null,
  remainingDistance = null,
  remainingDuration = null,
  originPosition = null,
  originLabel = '',
  originAccuracy = null,
  showOriginMarker = true,
  pulseOrigin = true,
  showCallouts = true,
  onSelectAlternative = null,
}) {
  const primaryGeometry = activeGeometry?.length ? activeGeometry : route?.geometry || null
  const primaryDistance = remainingDistance ?? route?.distance ?? null
  const primaryDuration = remainingDuration ?? route?.duration ?? null

  const primaryCalloutPoint = useMemo(() => {
    if (!showCallouts || !primaryGeometry?.length) return null
    const endpoints = [primaryGeometry[0], primaryGeometry[primaryGeometry.length - 1]]
    return pickRouteCalloutPoint(primaryGeometry, endpoints)
  }, [primaryGeometry, showCallouts])

  const routeAlternatives = route?.alternatives
  const alternativeEntries = useMemo(() => {
    if (!routeAlternatives?.length) return []
    const avoid = [
      ...(primaryCalloutPoint ? [primaryCalloutPoint] : []),
      ...(primaryGeometry?.length ? [primaryGeometry[0], primaryGeometry[primaryGeometry.length - 1]] : []),
    ]
    return routeAlternatives
      .filter((alt) => Array.isArray(alt.geometry) && alt.geometry.length > 0)
      .map((alt) => {
        const calloutPoint = showCallouts ? pickRouteCalloutPoint(alt.geometry, avoid) : null
        if (calloutPoint) avoid.push(calloutPoint)
        return { route: alt, calloutPoint }
      })
  }, [primaryCalloutPoint, primaryGeometry, routeAlternatives, showCallouts])

  if (!primaryGeometry?.length) return null

  return (
    <>
      {/* Traveled / background full primary path faded slightly if live progress shortened activeGeometry */}
      {activeGeometry?.length && route?.geometry?.length && activeGeometry !== route.geometry && (
        <Polyline
          positions={route.geometry}
          pathOptions={{ color: '#cbd5e1', weight: 6, opacity: 0.75, dashArray: '6 6' }}
        />
      )}

      {/* Alternative driving routes in crisp Google-Maps gray */}
      {alternativeEntries.map(({ route: alt, calloutPoint }, index) => (
        <Fragment key={`alt-wrap-${index}`}>
          <Polyline
            positions={alt.geometry}
            pathOptions={{ color: '#ffffff', weight: 8, opacity: 0.9 }}
            eventHandlers={onSelectAlternative ? { click: () => onSelectAlternative(alt) } : undefined}
          />
          <Polyline
            positions={alt.geometry}
            pathOptions={{ color: '#94a3b8', weight: 5, opacity: 0.95 }}
            eventHandlers={onSelectAlternative ? { click: () => onSelectAlternative(alt) } : undefined}
          />
          {calloutPoint && (
            <Marker
              position={calloutPoint}
              icon={createRouteCalloutIcon({
                durationText: formatDuration(alt.duration) || 'Alt',
                distanceText: formatDistance(alt.distance),
                primary: false,
                interactive: Boolean(onSelectAlternative),
              })}
              eventHandlers={onSelectAlternative ? { click: () => onSelectAlternative(alt) } : undefined}
            />
          )}
        </Fragment>
      ))}

      {/* Active primary driving route in vibrant blue with white casing */}
      <Polyline
        positions={primaryGeometry}
        pathOptions={{ color: '#ffffff', weight: 10, opacity: 0.96 }}
      />
      <Polyline
        positions={primaryGeometry}
        pathOptions={{ color: '#1d4ed8', weight: 6, opacity: 0.98 }}
      />

      {primaryCalloutPoint && primaryDistance !== null && primaryDuration !== null && (
        <Marker
          position={primaryCalloutPoint}
          icon={createRouteCalloutIcon({
            durationText: formatDuration(primaryDuration) || 'Route',
            distanceText: formatDistance(primaryDistance),
            primary: true,
          })}
          zIndexOffset={450}
        />
      )}

      {/* Origin blue GPS dot + optional accuracy halo */}
      {showOriginMarker && originPosition && (
        <>
          {Number.isFinite(Number(originAccuracy)) && Number(originAccuracy) > 0 && (
            <Circle
              center={originPosition}
              radius={Number(originAccuracy)}
              pathOptions={{ color: '#2563eb', weight: 1, fillColor: '#3b82f6', fillOpacity: 0.14 }}
            />
          )}
          <Marker
            position={originPosition}
            icon={pulseOrigin ? liveOriginDotIcon : staticOriginDotIcon}
            zIndexOffset={500}
          >
            {originLabel && (
              <Popup>
                <div className="text-xs font-semibold text-brand-navy">{originLabel}</div>
              </Popup>
            )}
          </Marker>
        </>
      )}
    </>
  )
}
