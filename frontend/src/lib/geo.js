import { normalizeText } from './formatters.js'
import {
  BARANGAY_NAME_ALIASES,
  MAX_PUROK_GPS_ACCURACY_METERS,
  VALENCIA_CENTER,
  VALENCIA_MAX_LAT,
  VALENCIA_MAX_LNG,
  VALENCIA_MIN_LAT,
  VALENCIA_MIN_LNG,
  VALENCIA_VIEWBOX,
  VERIFIED_BARANGAY_BOUNDARIES,
  VERIFIED_PLACE_RADIUS_METERS,
  VERIFIED_VALENCIA_BARANGAYS,
  VERIFIED_VALENCIA_PLACES,
  distanceMetersBetween,
  isPointInPolygon,
} from './valenciaGeoCatalog.js'

import {
  BARANGAY_PUROK_DIRECTORY,
  getBarangayDirectoryOptions,
} from './valenciaPurokDirectory.js'

export {
  BARANGAY_NAME_ALIASES,
  BARANGAY_PUROK_DIRECTORY,
  MAX_PUROK_GPS_ACCURACY_METERS,
  VALENCIA_CENTER,
  VERIFIED_PLACE_RADIUS_METERS,
  VERIFIED_VALENCIA_PLACES,
  distanceMetersBetween,
  getBarangayDirectoryOptions,
  isPointInPolygon,
}

// Re-export the verified 31 official Valencia City barangay centers for map/assistant consumers.
export const barangayCenters = VERIFIED_VALENCIA_BARANGAYS

export const valenciaBarangays = barangayCenters.map((b) => b.name).sort()

const centerByBarangayName = Object.fromEntries(
  barangayCenters.map((barangay) => [normalizeText(barangay.name), barangay]),
)

const GENERIC_AREA_TOKENS = new Set([
  'valencia',
  'valencia city',
  'city of valencia',
  'bukidnon',
  'northern mindanao',
  'region x',
  'philippines',
  'unnamed road',
])

function normalizeLookupToken(value) {
  return (value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '')
}

/** Strips leading administrative labels (`Purok`, `Sitio`, `Brgy.`) for OSM name matching. */
export function stripAdministrativePrefix(value) {
  return String(value || '')
    .trim()
    .replace(/^(?:purok|prk\.?|sitio|zone|brgy\.?|barangay)\s+/i, '')
    .trim()
}

function stripTrailingPlaceBeforeNumberedPurok(value) {
  const match = String(value || '')
    .trim()
    .match(/^(?:(?:purok|prk\.?|zone)\s*\d+[a-z]?|p[-.]?\s*\d+[a-z]?)(?:\s*,\s*|\s+)+([a-z].+)$/i)
  return match ? match[1].trim() : ''
}

export function isWithinValenciaBounds(lat, lng) {
  const numLat = Number(lat)
  const numLng = Number(lng)
  return (
    Number.isFinite(numLat) &&
    Number.isFinite(numLng) &&
    numLat >= VALENCIA_MIN_LAT &&
    numLat <= VALENCIA_MAX_LAT &&
    numLng >= VALENCIA_MIN_LNG &&
    numLng <= VALENCIA_MAX_LNG
  )
}

/** Resolves a free-form barangay query/label against the official 31-barangay list. */
export function resolveBarangayName(raw, fallback = '') {
  const clean = String(raw || '').trim()
  if (!clean) return fallback
  const withoutPrefix = clean.replace(/^(?:brgy\.?|barangay)\s+/i, '').trim()
  const matched =
    valenciaBarangays.find((item) => item.toLowerCase() === withoutPrefix.toLowerCase()) ||
    BARANGAY_NAME_ALIASES[normalizeLookupToken(withoutPrefix)] ||
    valenciaBarangays.find((item) => normalizeLookupToken(item) === normalizeLookupToken(withoutPrefix))
  return matched || fallback
}

/** Checks verified OSM `admin_level=10` polygon boundaries currently mapped for Valencia City. */
export function findBarangayBoundaryMatch(lat, lng) {
  const numLat = Number(lat)
  const numLng = Number(lng)
  if (!Number.isFinite(numLat) || !Number.isFinite(numLng)) return ''
  const hit = VERIFIED_BARANGAY_BOUNDARIES.find((entry) => isPointInPolygon(numLat, numLng, entry.ring))
  return hit?.barangay || ''
}

/** Returns nearest verified sub-barangay OSM place (purok/hamlet/village) within `maxDistanceMeters`. */
export function findNearestVerifiedPlace(lat, lng, maxDistanceMeters = VERIFIED_PLACE_RADIUS_METERS) {
  const numLat = Number(lat)
  const numLng = Number(lng)
  if (!Number.isFinite(numLat) || !Number.isFinite(numLng)) return null

  let best = null
  let bestMeters = Infinity
  for (const place of VERIFIED_VALENCIA_PLACES) {
    const meters = distanceMetersBetween(numLat, numLng, place.lat, place.lng)
    if (meters <= maxDistanceMeters && meters < bestMeters) {
      best = { ...place, distanceMeters: Math.round(meters) }
      bestMeters = meters
    }
  }
  return best
}

/** Returns coordinates and official name for a barangay or verified sub-barangay place. */
export function resolveBarangayCenter(name) {
  const resolved = resolveBarangayName(name)
  if (resolved) {
    const center = centerByBarangayName[normalizeText(resolved)]
    if (center) return { name: resolved, lat: center.lat, lng: center.lng }
  }

  const verifiedPlace = findVerifiedPlaceMatch(name)
  if (verifiedPlace) {
    return { name: verifiedPlace.barangay, lat: verifiedPlace.lat, lng: verifiedPlace.lng }
  }

  return null
}

/** Finds the closest official barangay center using equirectangular meter distance. */
export function findNearestBarangay(lat, lng, barangayNames = valenciaBarangays) {
  const numLat = Number(lat)
  const numLng = Number(lng)
  if (!Number.isFinite(numLat) || !Number.isFinite(numLng)) return barangayNames[0] || 'Poblacion'

  const pool = barangayCenters.filter((item) => barangayNames.includes(item.name))
  const candidates = pool.length > 0 ? pool : barangayCenters

  let nearest = candidates[0]
  let bestDistance = Infinity
  for (const item of candidates) {
    const dist = distanceMetersBetween(numLat, numLng, item.lat, item.lng)
    if (dist < bestDistance) {
      bestDistance = dist
      nearest = item
    }
  }
  return nearest.name
}

const BARANGAY_STRIP_CANDIDATES = [
  ...barangayCenters.map((b) => b.name),
  ...Object.keys(BARANGAY_NAME_ALIASES).filter((k) => k !== 'valencia'),
].sort((a, b) => b.length - a.length)

function stripTrailingBarangaySuffix(value) {
  let clean = String(value || '')
    .trim()
    .replace(/,\s*(?:valencia(?:\s+city)?|valecia(?:\s+city)?|bukidnon|northern mindanao|philippines).*$/i, '')
    .trim()

  for (const name of BARANGAY_STRIP_CANDIDATES) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const stripped = clean.replace(new RegExp(`(?:,|\\s+)+(?:brgy\\.?|barangay)?\\s*${escaped}$`, 'i'), '').trim()
    if (stripped !== clean) {
      clean = stripped
      break
    }
  }
  return clean
}

/** Extracts an explicit Purok/Prk/Sitio designator from free-form query/address text. */
export function extractPurokOrSitio(value) {
  const clean = stripTrailingBarangaySuffix(value)

  const match = clean.match(/\b(?:purok|prk\.?|sitio|zone)\s+([a-z0-9.-]+(?:\s+[a-z0-9.-]+){0,2})/i)
  if (match) {
    return match[0].trim().replace(/\s+(?:in|of|sa|brgy\.?|barangay).*$/i, '').trim()
  }

  const shortMatch = clean.match(/^\s*p[-.]?\s*(\d+[a-z]?)(?:\s+([a-z0-9.-]+(?:\s+[a-z0-9.-]+){0,2}))?/i)
  if (!shortMatch) return ''
  const tail = shortMatch[2]
    ? shortMatch[2].trim().replace(/\s+(?:in|of|sa|brgy\.?|barangay).*$/i, '').trim()
    : ''
  return tail ? `Purok ${shortMatch[1]} ${tail}` : `Purok ${shortMatch[1]}`
}

/**
 * Finds a verified OSM sub-barangay place matching a search query such as
 * `"Purok Magsal, Guinoyuran"` or `"Magsal"`. Handles both with and without `"Purok"` prefixes.
 */
export function findVerifiedPlaceMatch(rawQuery, preferredBarangay = '') {
  const clean = String(rawQuery || '').trim()
  if (!clean) return null

  const parts = clean
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)

  let explicitBarangay = ''
  const nonBarangayParts = []
  for (const part of parts) {
    const brgy = resolveBarangayName(part)
    if (brgy && parts.length > 1) {
      explicitBarangay = brgy
    } else {
      nonBarangayParts.push(part)
    }
  }

  if (!explicitBarangay) {
    const tokens = clean.split(/\s+/).filter(Boolean)
    for (let i = tokens.length - 1; i >= 0; i -= 1) {
      const candidate = resolveBarangayName(tokens[i])
      if (candidate && normalizeLookupToken(tokens[i]) !== 'valencia') {
        explicitBarangay = candidate
        break
      }
    }
  }
  if (!explicitBarangay) {
    const sorted = [...barangayCenters].sort((a, b) => b.name.length - a.name.length)
    const tokenClean = normalizeLookupToken(clean)
    for (const item of sorted) {
      const bareName = normalizeLookupToken(item.name)
      const isWholeWord = new RegExp(`(?:^|[^a-z0-9])${item.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[^a-z0-9])`, 'i').test(clean)
      if (isWholeWord || tokenClean === bareName) {
        explicitBarangay = item.name
        break
      }
    }
  }

  const targetBarangay = explicitBarangay || resolveBarangayName(preferredBarangay)
  const rawSegment = nonBarangayParts[0] || parts[0] || clean
  const placeSegment = parts.length === 1 ? stripTrailingBarangaySuffix(rawSegment) : rawSegment
  const strippedTarget = normalizeLookupToken(stripAdministrativePrefix(placeSegment))
  const fullTarget = normalizeLookupToken(placeSegment)
  const trailingSubplaceToken = normalizeLookupToken(stripTrailingPlaceBeforeNumberedPurok(placeSegment))
  if (!strippedTarget) return null

  // Do not match if the query was only a barangay name itself.
  if (explicitBarangay && strippedTarget === normalizeLookupToken(explicitBarangay)) {
    return null
  }

  const isGenericNumberedPurok =
    !trailingSubplaceToken &&
    (/^(?:purok|prk\.?|zone|p[-.]?)\s*\d+/i.test(placeSegment) || /^\d+[a-z]?$/i.test(placeSegment))
  const matchesPlaceToken = (place, token, exactFull) => {
    const tokens = [
      place.name,
      place.label,
      stripAdministrativePrefix(place.label),
      ...(place.aliases || []),
    ].map((t) => normalizeLookupToken(t))
    return (
      tokens.includes(token) ||
      (exactFull && tokens.includes(exactFull)) ||
      (trailingSubplaceToken && tokens.includes(trailingSubplaceToken))
    )
  }
  const matchingAcrossAll = VERIFIED_VALENCIA_PLACES.filter((place) =>
    matchesPlaceToken(place, strippedTarget, fullTarget),
  )

  let candidates
  if (explicitBarangay) {
    candidates = VERIFIED_VALENCIA_PLACES.filter((place) => place.barangay === explicitBarangay)
  } else if (targetBarangay) {
    const inTarget = VERIFIED_VALENCIA_PLACES.filter((place) => place.barangay === targetBarangay)
    const hasMatchInTarget = inTarget.some((place) => matchesPlaceToken(place, strippedTarget, fullTarget))
    if (hasMatchInTarget) {
      candidates = inTarget
    } else if (isGenericNumberedPurok || matchingAcrossAll.length > 1) {
      // Never hijack another barangay for generic numbered puroks like "Purok 2" when barangay is already set.
      return null
    } else {
      candidates = VERIFIED_VALENCIA_PLACES
    }
  } else {
    candidates = isGenericNumberedPurok && matchingAcrossAll.length > 1 ? [] : VERIFIED_VALENCIA_PLACES
  }

  const scoreMatch = (place) => {
    const candidateTokens = [
      place.name,
      stripAdministrativePrefix(place.label),
      ...(place.aliases || []),
    ]
      .map((t) => normalizeLookupToken(t))
      .filter(Boolean)
    const labelToken = normalizeLookupToken(place.label)
    let score = 0
    if (
      candidateTokens.includes(strippedTarget) ||
      labelToken === fullTarget ||
      (trailingSubplaceToken && candidateTokens.includes(trailingSubplaceToken))
    ) {
      score = 100
    } else if (
      strippedTarget.length >= 4 &&
      candidateTokens.some((tok) => tok.startsWith(strippedTarget) || strippedTarget.startsWith(tok))
    ) {
      score = 60
    }
    if (score > 0 && targetBarangay && place.barangay === targetBarangay) {
      score += 20
    }
    return score
  }

  let best = null
  let bestScore = 0
  for (const place of candidates) {
    const s = scoreMatch(place)
    if (s > bestScore) {
      best = place
      bestScore = s
    }
  }
  return bestScore >= 60 ? best : null
}

/** Matches an official barangay from a Nominatim reverse/forward JSON payload. */
export function matchBarangayFromGeocode(data, barangayNames = valenciaBarangays) {
  const addr = data?.address || {}
  const candidates = [
    addr.village,
    addr.suburb,
    addr.quarter,
    addr.town,
    addr.city_district,
    addr.neighbourhood,
    addr.hamlet,
    addr.road,
    ...(data?.display_name ? String(data.display_name).split(',').map((s) => s.trim()) : []),
  ].filter(Boolean)

  for (const candidate of candidates) {
    const exact = resolveBarangayName(candidate)
    if (exact && barangayNames.includes(exact)) return exact

    const token = normalizeLookupToken(candidate)
    if (token === 'poblacionvalencia' || token === 'valenciapoblacion') {
      if (barangayNames.includes('Poblacion')) return 'Poblacion'
    }
    for (const brgy of barangayNames) {
      if (token.includes(normalizeLookupToken(brgy)) && normalizeLookupToken(brgy).length >= 4) {
        return brgy
      }
    }
  }
  return ''
}

function cleanRoadName(road) {
  const text = String(road || '').trim()
  if (!text) return ''
  return GENERIC_AREA_TOKENS.has(normalizeText(text)) ? '' : text
}

function isOutsideBarangayRadius(candidateName, lat, lng, resolvedBarangay) {
  const known = findVerifiedPlaceMatch(candidateName, resolvedBarangay) || findVerifiedPlaceMatch(candidateName)
  if (!known) return false
  return distanceMetersBetween(lat, lng, known.lat, known.lng) > VERIFIED_PLACE_RADIUS_METERS
}

/**
 * Formats a clean display address from reverse-geocode data without emitting
 * unverified or distant neighboring hamlets/puroks (such as Tambulan when far away).
 */
export function formatReverseGeocodeAddress(data, matchedBarangay, lat, lng) {
  const addr = data?.address || {}
  const nearbyVerified =
    Number.isFinite(Number(lat)) && Number.isFinite(Number(lng))
      ? findNearestVerifiedPlace(lat, lng, VERIFIED_PLACE_RADIUS_METERS)
      : null

  const barangay = nearbyVerified?.barangay || resolveBarangayName(matchedBarangay) || matchedBarangay || ''
  if (nearbyVerified) {
    return `${nearbyVerified.label}, Brgy. ${barangay}, Valencia City`
  }

  const road = cleanRoadName(addr.road)
  const building = cleanRoadName(addr.amenity || addr.building)

  // Reject any named hamlet/neighbourhood in Nominatim when its verified location is >450m away,
  // and do NOT guess unmapped rural puroks from road-nearest Nominatim hamlet tags.
  if (building && !isOutsideBarangayRadius(building, lat, lng, barangay)) {
    return barangay ? `${building}, Brgy. ${barangay}, Valencia City` : `${building}, Valencia City`
  }
  if (road) {
    return barangay ? `${road}, Brgy. ${barangay}, Valencia City` : `${road}, Valencia City`
  }
  if (barangay) {
    return `Brgy. ${barangay}, Valencia City`
  }
  return Number.isFinite(Number(lat)) && Number.isFinite(Number(lng))
    ? `${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}`
    : 'Valencia City'
}

/**
 * Resolves verified Barangay + Purok/Sitio + confirmation state from coordinates and optional
 * Nominatim payload. Enforces strict GPS accuracy and distance checks so nearby puroks
 * (like Tambulan) are never auto-assigned when the pin/user is in Magsal or an unmapped area.
 */
export function resolveLocationFromCoordinates({
  lat,
  lng,
  data = null,
  accuracy = null,
  fallbackBarangay = '',
} = {}) {
  const numLat = Number(lat)
  const numLng = Number(lng)
  const parsedAccuracy = Number.isFinite(Number(accuracy)) && Number(accuracy) > 0 ? Number(accuracy) : null
  const isCoarseGps = parsedAccuracy !== null && parsedAccuracy > MAX_PUROK_GPS_ACCURACY_METERS

  const nearbyVerified =
    !isCoarseGps && Number.isFinite(numLat) && Number.isFinite(numLng)
      ? findNearestVerifiedPlace(numLat, numLng, VERIFIED_PLACE_RADIUS_METERS)
      : null

  const boundaryBarangay = findBarangayBoundaryMatch(numLat, numLng)
  const geocodeBarangay = data ? matchBarangayFromGeocode(data) : ''

  // Priority: verified close subplace (handles OSM village mis-tagging like Magsal -> Lourdes),
  // then verified OSM boundary polygon, then Nominatim address, then nearest barangay centroid.
  let barangay = nearbyVerified?.barangay || boundaryBarangay || geocodeBarangay
  if (!barangay) {
    barangay = data ? findNearestBarangay(numLat, numLng) : resolveBarangayName(fallbackBarangay) || findNearestBarangay(numLat, numLng)
  }

  let purok = ''
  let purokVerified = false
  let unverifiedReason = ''

  if (isCoarseGps) {
    unverifiedReason = 'coarse_gps'
  } else if (nearbyVerified) {
    purok = nearbyVerified.label
    purokVerified = true
  } else {
    unverifiedReason = data ? 'unverified_area' : 'offline'
  }

  const road = data ? cleanRoadName(data?.address?.road) : ''
  const landmarkHint = data ? cleanRoadName(data?.address?.amenity || data?.address?.building) : ''
  const pinnedAddress = purokVerified
    ? `${purok}, Brgy. ${barangay}, Valencia City`
    : formatReverseGeocodeAddress(data, barangay, numLat, numLng)

  return {
    barangay,
    purok,
    purokVerified,
    isCoarseGps,
    unverifiedReason,
    road,
    landmarkHint,
    pinnedAddress,
    distanceToVerifiedMeters: nearbyVerified?.distanceMeters ?? null,
  }
}

/** Combines confirmed Purok/Sitio, street/pinned address, and Barangay cleanly without duplication. */
export function composeConfirmedPinnedLocation(purok = '', pinnedLocation = '', barangay = '') {
  const cleanPurok = String(purok || '').trim()
  const cleanPinned = String(pinnedLocation || '').trim()
  const cleanBarangay = resolveBarangayName(barangay) || String(barangay || '').trim()

  const brgyFallback = cleanBarangay ? `Brgy. ${cleanBarangay}, Valencia City` : ''
  const pinnedBrgyMatch = cleanPinned.match(/Brgy\.\s*([^,]+)/i)
  const pinnedBrgy = pinnedBrgyMatch ? resolveBarangayName(pinnedBrgyMatch[1]) || pinnedBrgyMatch[1].trim() : ''
  const belongsToOtherBarangay = Boolean(cleanBarangay && pinnedBrgy && normalizeLookupToken(pinnedBrgy) !== normalizeLookupToken(cleanBarangay))
  const startsWithOtherPurokOrSitio =
    Boolean(cleanPurok && cleanPinned) &&
    (/^(?:purok|prk\.?|sitio|zone)\s+/i.test(cleanPinned) ||
      Boolean(findVerifiedPlaceMatch(cleanPinned.split(',')[0], cleanBarangay)))

  const parts = []
  if (cleanPurok) {
    parts.push(cleanPurok)
  }
  if (cleanPinned && !belongsToOtherBarangay) {
    const pinnedToken = normalizeLookupToken(cleanPinned)
    const purokToken = normalizeLookupToken(cleanPurok)
    const strippedPurokToken = normalizeLookupToken(stripAdministrativePrefix(cleanPurok))
    const alreadyStartsWithPurok =
      purokToken &&
      (pinnedToken.startsWith(purokToken) || (strippedPurokToken && pinnedToken.startsWith(strippedPurokToken)))

    if (alreadyStartsWithPurok) {
      parts.length = 0
      parts.push(cleanPinned)
    } else if (
      !cleanPurok ||
      (!startsWithOtherPurokOrSitio &&
        normalizeLookupToken(cleanPinned) !== normalizeLookupToken(`Brgy. ${cleanBarangay}, Valencia City`))
    ) {
      // Avoid duplicating or stacking a different Purok/Sitio in front of another Purok/Sitio.
      parts.push(cleanPinned)
    } else if (brgyFallback) {
      parts.push(brgyFallback)
    }
  } else if (brgyFallback) {
    parts.push(brgyFallback)
  }

  return parts.join(', ').replace(/,\s*,+/g, ', ').trim()
}

function extractBarangayHintFromQuery(query) {
  const clean = String(query || '').trim()
  if (!clean) return ''

  const parts = clean
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)
  for (let i = parts.length - 1; i >= 0; i -= 1) {
    const resolved = resolveBarangayName(parts[i])
    if (resolved) return resolved
  }

  const sorted = [...barangayCenters].sort((a, b) => b.name.length - a.name.length)
  for (const item of sorted) {
    const escaped = item.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    if (new RegExp(`\\b${escaped}\\b`, 'i').test(clean)) return item.name
  }

  const words = clean.split(/[\s,]+/).filter(Boolean)
  for (let i = words.length - 1; i >= 0; i -= 1) {
    const token = normalizeLookupToken(words[i])
    if (token !== 'valencia' && BARANGAY_NAME_ALIASES[token]) {
      return BARANGAY_NAME_ALIASES[token]
    }
  }
  return ''
}

/** Suggests instant barangay & verified purok/hamlet completions for the Locate search box. */
export function suggestValenciaPlaces(query = '', activeBarangay = '') {
  const clean = String(query || '').trim()
  const purok = extractPurokOrSitio(clean)
  const mentionedBarangay = extractBarangayHintFromQuery(clean)
  const targetBarangay = mentionedBarangay || resolveBarangayName(activeBarangay) || ''

  const suggestions = []
  const seen = new Set()
  const push = (entry) => {
    const key = normalizeLookupToken(entry.label)
    if (!entry.label || seen.has(key)) return
    seen.add(key)
    suggestions.push(entry)
  }

  // Put verified OSM places matching query cleanly at the top (e.g. Magsal, Tambulan, Kibalaan, Patag, etc.).
  const rawFirst = clean.split(',')[0] || clean
  const firstSegment = clean.includes(',') ? rawFirst : stripTrailingBarangaySuffix(rawFirst) || rawFirst
  const needle = normalizeLookupToken(
    stripTrailingPlaceBeforeNumberedPurok(firstSegment) || stripAdministrativePrefix(firstSegment),
  )
  if (needle.length >= 2) {
    for (const place of VERIFIED_VALENCIA_PLACES) {
      const placeTokens = [place.name, place.label, ...(place.aliases || [])].map((t) => normalizeLookupToken(t))
      if (
        placeTokens.some((tok) => tok.includes(needle)) ||
        (mentionedBarangay && place.barangay === mentionedBarangay)
      ) {
        push({
          label: `${place.label}, Brgy. ${place.barangay}, Valencia City`,
          barangay: place.barangay,
          purok: place.label,
          verified: true,
          lat: place.lat,
          lng: place.lng,
        })
      }
    }
  }

  if (purok && targetBarangay) {
    const exactCatalogMatch = findVerifiedPlaceMatch(`${purok}, ${targetBarangay}`, targetBarangay)
    push({
      label: `${exactCatalogMatch ? exactCatalogMatch.label : purok}, Brgy. ${targetBarangay}, Valencia City`,
      barangay: targetBarangay,
      purok: exactCatalogMatch ? exactCatalogMatch.label : purok,
      verified: Boolean(exactCatalogMatch),
      lat: exactCatalogMatch?.lat,
      lng: exactCatalogMatch?.lng,
    })
  }

  // Match recorded Sitios & Puroks from the 31-barangay city directory (useful even before OSM coordinates exist).
  if (needle.length >= 2) {
    const scopedBarangays = targetBarangay ? [targetBarangay] : valenciaBarangays
    for (const brgy of scopedBarangays) {
      const dir = getBarangayDirectoryOptions(brgy)
      for (const item of [...dir.sitios, ...dir.puroks]) {
        const tokens = [item.label, item.name, item.number, item.note, ...(item.aliases || [])]
          .filter(Boolean)
          .map((t) => normalizeLookupToken(t))
        if (tokens.some((tok) => tok.includes(needle))) {
          const verifiedMatch = findVerifiedPlaceMatch(`${item.label}, ${brgy}`, brgy)
          push({
            label: `${item.label}, Brgy. ${brgy}, Valencia City`,
            barangay: brgy,
            purok: item.label,
            verified: Boolean(verifiedMatch),
            lat: verifiedMatch?.lat,
            lng: verifiedMatch?.lng,
          })
        }
      }
    }
  }

  if (!clean && targetBarangay) {
    const brgyCenter = resolveBarangayCenter(targetBarangay)
    push({
      label: `Brgy. ${targetBarangay}, Valencia City`,
      barangay: targetBarangay,
      verified: true,
      lat: brgyCenter?.lat,
      lng: brgyCenter?.lng,
    })
    VERIFIED_VALENCIA_PLACES.filter((place) => place.barangay === targetBarangay)
      .slice(0, 6)
      .forEach((place) => {
        push({
          label: `${place.label}, Brgy. ${place.barangay}, Valencia City`,
          barangay: place.barangay,
          purok: place.label,
          verified: true,
          lat: place.lat,
          lng: place.lng,
        })
      })
  }

  const allBarangays = [...valenciaBarangays]
  const matchingBarangays = clean
    ? allBarangays.filter((name) => {
        const lowerName = normalizeLookupToken(name)
        const lowerClean = normalizeLookupToken(clean)
        return lowerName.includes(lowerClean) || (mentionedBarangay && name === mentionedBarangay)
      })
    : allBarangays.slice(0, 6)

  for (const name of matchingBarangays) {
    const center = resolveBarangayCenter(name)
    push({
      label: `Brgy. ${name}, Valencia City`,
      barangay: name,
      verified: true,
      lat: center?.lat,
      lng: center?.lng,
    })
  }

  return suggestions.slice(0, 8)
}

async function queryNominatimBounded(searchString, fetchImpl, signal) {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=5&countrycodes=ph&viewbox=${VALENCIA_VIEWBOX}&bounded=1&q=${encodeURIComponent(
    `${searchString}, Valencia City, Bukidnon, Philippines`,
  )}`
  const res = await fetchImpl(url, { signal, headers: { Accept: 'application/json' } })
  if (!res.ok) return []
  const hits = await res.json()
  return Array.isArray(hits) ? hits : []
}

/** Matches a recorded Sitio or Purok from the 31-barangay Valencia directory (names only). */
export function findDirectoryPlaceMatch(rawQuery, preferredBarangay = '') {
  const clean = String(rawQuery || '').trim()
  if (!clean) return null
  const mentionedBarangay = extractBarangayHintFromQuery(clean)
  const fallbackBrgy = resolveBarangayName(preferredBarangay)
  const scopedBarangays = mentionedBarangay
    ? [mentionedBarangay]
    : fallbackBrgy
      ? [fallbackBrgy]
      : valenciaBarangays

  const hasComma = clean.includes(',')
  const rawHead = clean.split(',')[0] || clean
  const cleanedHead = hasComma ? rawHead : stripTrailingBarangaySuffix(rawHead)
  const shortPurokMatch = cleanedHead.trim().match(/^p[-.]?\s*(\d+[a-z]?)$/i)
  const expandedHead = shortPurokMatch ? `Purok ${shortPurokMatch[1]}` : cleanedHead

  const segment = stripAdministrativePrefix(expandedHead)
  const token = normalizeLookupToken(segment)
  const fullToken = normalizeLookupToken(expandedHead)
  if (!token || token.length < 1) return null

  for (const brgy of scopedBarangays) {
    const dir = getBarangayDirectoryOptions(brgy)
    for (const item of [...dir.sitios, ...dir.puroks]) {
      const matchTokens = [
        item.label,
        stripAdministrativePrefix(item.label),
        item.name,
        item.number,
        ...(item.aliases || []),
      ]
        .filter(Boolean)
        .map((t) => normalizeLookupToken(t))
      if (matchTokens.includes(token) || (fullToken && matchTokens.includes(fullToken))) {
        return { barangay: brgy, label: item.label, kind: item.kind }
      }
    }
  }
  return null
}

/**
 * Searches a typed Barangay / Purok / street inside Valencia City.
 * Resolves verified OSM sub-barangay places directly (so `"Purok Magsal, Guinoyuran"` works
 * cleanly online or offline) and falls back to bounded Nominatim queries with and without `"Purok"`.
 */
export async function searchValenciaLocation(
  rawQuery,
  { fallbackBarangay = '', fetchImpl = typeof fetch === 'function' ? fetch : null, signal } = {},
) {
  const clean = String(rawQuery || '').trim()
  if (!clean) return null

  const extractedPurok = extractPurokOrSitio(clean)
  const mentionedBarangay = extractBarangayHintFromQuery(clean)
  const directoryHit = findDirectoryPlaceMatch(clean, mentionedBarangay || fallbackBarangay)

  // Bare barangay queries (such as "Guinoyuran" or "Brgy. Guinoyuran, Valencia City" from
  // Quick Locate or "Pin Brgy. center") resolve straight to the verified barangay center
  // rather than letting Nominatim match a random clinic/hall inside the barangay.
  if (!extractedPurok && !directoryHit) {
    const queryWithoutCitySuffix = clean
      .replace(/(?:,\s*(?:valencia(?:\s+city)?|bukidnon|northern mindanao|philippines))+$/gi, '')
      .trim()
    const bareBarangay = resolveBarangayName(queryWithoutCitySuffix)
    if (bareBarangay) {
      const center = resolveBarangayCenter(bareBarangay)
      if (center) {
        return {
          lat: center.lat,
          lng: center.lng,
          barangay: center.name,
          purok: '',
          purokVerified: false,
          label: `Brgy. ${center.name}, Valencia City`,
          exact: false,
          source: 'verified-osm',
        }
      }
    }
  }

  // 1. Check verified OSM sub-barangay catalog directly first (fixes "Purok Magsal, Guinoyuran"
  //    where OSM tags node "Magsal" without "Purok" and reverse-geocodes its school as "Lourdes").
  const verifiedPlace = findVerifiedPlaceMatch(clean, mentionedBarangay || fallbackBarangay)
  if (verifiedPlace) {
    const displayPurok = extractedPurok || verifiedPlace.label
    return {
      lat: verifiedPlace.lat,
      lng: verifiedPlace.lng,
      barangay: verifiedPlace.barangay,
      purok: displayPurok,
      purokVerified: true,
      label: `${displayPurok}, Brgy. ${verifiedPlace.barangay}, Valencia City`,
      exact: true,
      source: 'verified-osm',
    }
  }

  // 2. If online, query Nominatim with the full string and (if prefixed with Purok/Sitio) stripped form too.
  if (fetchImpl) {
    try {
      const bareQuery = clean.replace(/\b(?:purok|prk\.?|sitio)\s+/gi, '').trim()
      const queries = bareQuery && bareQuery.toLowerCase() !== clean.toLowerCase() ? [clean, bareQuery] : [clean]

      const mentionedCenter = mentionedBarangay ? resolveBarangayCenter(mentionedBarangay) : null
      const isGenericNumberedQuery = Boolean(extractedPurok && /^(?:purok|prk\.?|zone)\s+\d+/i.test(extractedPurok))
      let validHit = null
      for (const candidateQuery of queries) {
        const hits = await queryNominatimBounded(candidateQuery, fetchImpl, signal)
        validHit = hits.find((hit) => {
          const lat = Number(hit.lat)
          const lng = Number(hit.lon)
          if (!isWithinValenciaBounds(lat, lng)) return false
          // Prevent generic "Purok 3" queries in one barangay from snapping 15km away to another barangay's Purok 3.
          if (isGenericNumberedQuery && mentionedCenter) {
            return distanceMetersBetween(lat, lng, mentionedCenter.lat, mentionedCenter.lng) <= 7500
          }
          return true
        })
        if (validHit) break
      }

      if (validHit) {
        const lat = Number(validHit.lat)
        const lng = Number(validHit.lon)
        const resolution = resolveLocationFromCoordinates({
          lat,
          lng,
          data: validHit,
          fallbackBarangay: mentionedBarangay || fallbackBarangay,
        })
        const resolvedBarangay = mentionedBarangay || directoryHit?.barangay || resolution.barangay
        const resolvedPurok = extractedPurok || resolution.purok || directoryHit?.label || ''
        const label = resolvedPurok
          ? `${resolvedPurok}, Brgy. ${resolvedBarangay}, Valencia City`
          : resolution.pinnedAddress

        return {
          lat,
          lng,
          barangay: resolvedBarangay,
          purok: resolvedPurok,
          purokVerified: Boolean(extractedPurok || resolution.purokVerified),
          label,
          exact: true,
          source: 'nominatim',
        }
      }
    } catch (error) {
      if (error?.name === 'AbortError') throw error
    }
  }

  // 3. Recorded directory & barangay fallback: preserve recorded Sitio/Purok even without OSM coordinates,
  //    or center on the verified Barangay center while letting the user confirm exact house position.
  const matchedBarangay =
    mentionedBarangay || directoryHit?.barangay || resolveBarangayName(clean) || resolveBarangayName(fallbackBarangay)
  if (!matchedBarangay) return null

  const center = resolveBarangayCenter(matchedBarangay)
  if (!center) return null

  const recordedLabel = extractedPurok || directoryHit?.label || ''

  return {
    lat: center.lat,
    lng: center.lng,
    barangay: center.name,
    purok: recordedLabel,
    purokVerified: false,
    label: recordedLabel
      ? `${recordedLabel}, Brgy. ${center.name}, Valencia City`
      : `Brgy. ${center.name}, Valencia City`,
    exact: false,
    source: directoryHit ? 'directory' : 'catalog',
  }
}

/** Resolves display coordinates `[lat, lng]` for any report (exact pin or verified barangay center). */
export function resolveReportCoordinates(report) {
  if (!report) return null
  const coords = report.coordinates
  if (coords && Number.isFinite(Number(coords.latitude)) && Number.isFinite(Number(coords.longitude))) {
    return { position: [Number(coords.latitude), Number(coords.longitude)], approximate: false }
  }
  const subplace = report.pinnedLocation
    ? findVerifiedPlaceMatch(report.pinnedLocation, report.barangay)
    : null
  if (subplace) {
    return { position: [subplace.lat, subplace.lng], approximate: true }
  }
  const center = resolveBarangayCenter(report.barangay)
  if (center) {
    return { position: [center.lat, center.lng], approximate: true }
  }
  return null
}
