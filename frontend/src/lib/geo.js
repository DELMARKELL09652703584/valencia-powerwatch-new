import { normalizeText } from './formatters.js'

// Valencia City Center Coordinates (Poblacion)
export const VALENCIA_CENTER = [7.9042, 125.0961]

// Bounding box covering Valencia City, Bukidnon for bounded map search validation.
const VALENCIA_VIEWBOX = '124.92,8.14,125.32,7.68'
const VALENCIA_MIN_LAT = 7.70
const VALENCIA_MAX_LAT = 8.12
const VALENCIA_MIN_LNG = 124.94
const VALENCIA_MAX_LNG = 125.32

// Existing operational directory. See PANEL_REVISIONS.md for seed discrepancies.
// Reports without a captured pin are
// plotted (and routed) at their barangay center instead.
export const barangayCenters = [
  { name: 'Poblacion', lat: 7.9073, lng: 125.0920, households: 8420 },
  { name: 'Bagontapay', lat: 7.9210, lng: 125.1150, households: 3100 },
  { name: 'Batangan', lat: 7.8755, lng: 125.0890, households: 2850 },
  { name: 'Catumbalon', lat: 7.9305, lng: 125.0700, households: 2100 },
  { name: 'Colonia', lat: 7.8980, lng: 125.0600, households: 1950 },
  { name: 'Concepcion', lat: 7.9180, lng: 125.1050, households: 1800 },
  { name: 'Dagat-Kidavao', lat: 7.9400, lng: 125.0800, households: 1650 },
  { name: 'Guinoyuran', lat: 7.8900, lng: 125.0550, households: 2900 },
  { name: 'Laligan', lat: 7.9250, lng: 125.1200, households: 2200 },
  { name: 'Lilingayon', lat: 7.8700, lng: 125.0950, households: 2450 },
  { name: 'Lourdes', lat: 7.9150, lng: 125.0880, households: 3600 },
  { name: 'Lumbayao', lat: 7.9200, lng: 125.1100, households: 3100 },
  { name: 'Mailag', lat: 7.9350, lng: 125.0750, households: 2750 },
  { name: 'San Carlos', lat: 7.8950, lng: 125.0650, households: 2300 },
  { name: 'Sugod', lat: 7.9432, lng: 125.1189, households: 3200 },
  { name: 'Tongantongan', lat: 7.9089, lng: 125.1654, households: 2950 },
  { name: 'Bantuanon', lat: 7.8800, lng: 125.0850, households: 1500 },
  { name: 'Barobo', lat: 7.8850, lng: 125.0600, households: 1400 },
  { name: 'Datu Salumay', lat: 7.9380, lng: 125.0680, households: 1200 },
  { name: 'Kahaponan', lat: 7.9300, lng: 125.0900, households: 2400 },
  { name: 'Musuan', lat: 7.8705, lng: 125.0500, households: 1100 },
  { name: 'Lumbo', lat: 7.8971, lng: 125.0818, households: 1800 },
  { name: 'Tugaya', lat: 7.8930, lng: 125.1100, households: 1300 },
  { name: 'Sinayawan', lat: 7.9450, lng: 125.1150, households: 1250 },
  { name: 'Dampas', lat: 7.8680, lng: 125.0750, households: 980 },
  { name: 'San Isidro', lat: 7.9500, lng: 125.1000, households: 1600 },
  { name: 'Vintar', lat: 7.8600, lng: 125.0680, households: 850 },
  { name: 'Mt. Nebo', lat: 7.8550, lng: 125.0800, households: 750 },
  { name: 'Pinatilan', lat: 7.8881, lng: 125.1038, households: 2100 },
  { name: 'Lurugan', lat: 7.8780, lng: 125.0980, households: 1050 },
  { name: 'Mabuhay', lat: 7.9420, lng: 125.0920, households: 1350 },
]

// Official PSA Valencia City barangays outside the legacy seed names remain
// searchable for pin placement and map centering while resolving to the app directory.
const EXTRA_SEARCH_AREAS = [
  { name: 'Bagontaas', mappedBarangay: 'Bagontapay', lat: 7.9477, lng: 125.1009 },
  { name: 'Banlag', mappedBarangay: null, lat: 7.8340, lng: 125.1684 },
  { name: 'Maapag', mappedBarangay: null, lat: 7.8625, lng: 125.1090 },
  { name: 'Nabag-o', mappedBarangay: null, lat: 7.9649, lng: 125.1559 },
  { name: 'Sinabuagan', mappedBarangay: null, lat: 7.9444, lng: 125.2151 },
]

export const valenciaBarangays = barangayCenters.map((b) => b.name).sort()

const centerByBarangayName = Object.fromEntries(
  barangayCenters.map((barangay) => [normalizeText(barangay.name), barangay]),
)

// OSM Nominatim sometimes spells local barangays slightly differently.
export const BARANGAY_NAME_ALIASES = {
  guinyoran: 'Guinoyuran',
  ginoyuran: 'Guinoyuran',
  lurogan: 'Lurugan',
  mountnebo: 'Mt. Nebo',
  bagontaas: 'Bagontapay',
  kidavao: 'Dagat-Kidavao',
}

function normalizeLookupToken(value) {
  return (value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '')
}

function isWithinValenciaBounds(lat, lng) {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= VALENCIA_MIN_LAT &&
    lat <= VALENCIA_MAX_LAT &&
    lng >= VALENCIA_MIN_LNG &&
    lng <= VALENCIA_MAX_LNG
  )
}

/** Resolves a free-form barangay query/label against the official 31-barangay list. */
export function resolveBarangayName(raw, fallback = '') {
  const clean = String(raw || '').trim()
  if (!clean) return fallback
  const matched =
    valenciaBarangays.find((item) => item.toLowerCase() === clean.toLowerCase()) ||
    BARANGAY_NAME_ALIASES[normalizeLookupToken(clean)]
  return matched || fallback
}

/** Returns coordinates and directory name for any Valencia City barangay or search area. */
export function resolveBarangayCenter(name) {
  const resolved = resolveBarangayName(name)
  if (resolved) {
    const center = centerByBarangayName[normalizeText(resolved)]
    if (center) return { name: resolved, lat: center.lat, lng: center.lng }
  }

  const token = normalizeLookupToken(name)
  const extra = EXTRA_SEARCH_AREAS.find((area) => normalizeLookupToken(area.name) === token)
  if (extra) {
    return {
      name: extra.mappedBarangay || findNearestBarangay(extra.lat, extra.lng),
      displayName: extra.name,
      lat: extra.lat,
      lng: extra.lng,
    }
  }
  return null
}

/** Returns the nearest barangay name in `barangayNames` for a coordinate pair in Valencia City. */
export function findNearestBarangay(lat, lng, barangayNames = valenciaBarangays) {
  const parsedLat = Number(lat)
  const parsedLng = Number(lng)
  if (!Number.isFinite(parsedLat) || !Number.isFinite(parsedLng)) return null

  const pool = barangayCenters.filter((item) => barangayNames.includes(item.name))
  const candidates = pool.length > 0 ? pool : barangayCenters

  let bestName = null
  let bestDistSq = Infinity
  for (const center of candidates) {
    const dLat = parsedLat - center.lat
    const dLng = parsedLng - center.lng
    const distSq = dLat * dLat + dLng * dLng
    if (distSq < bestDistSq) {
      bestDistSq = distSq
      bestName = center.name
    }
  }
  return bestName
}

/** Extracts a leading Purok or Sitio mention from user-entered location text. */
export function extractPurokOrSitio(value) {
  const match = String(value || '').match(/\b((?:purok|prk\.?|sitio)\s+[a-z0-9-]+(?:\s+[a-z0-9-]+)?)/i)
  if (!match) return ''
  return match[1]
    .replace(/^prk\.?\s+/i, 'Purok ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Matches an OpenStreetMap Nominatim reverse-geocode payload against Valencia City's
 * 31-barangay list, checking structured address fields before falling back to display_name.
 */
export function matchBarangayFromGeocode(data, barangayNames = valenciaBarangays) {
  const address = data?.address ?? {}
  const candidates = [
    address.suburb,
    address.village,
    address.quarter,
    address.hamlet,
    address.neighbourhood,
    address.town,
    address.city_district,
  ].filter(Boolean)

  for (const candidate of candidates) {
    const normalized = normalizeLookupToken(candidate)
    if (BARANGAY_NAME_ALIASES[normalized]) return BARANGAY_NAME_ALIASES[normalized]
    const match = barangayNames.find((barangay) => normalizeLookupToken(barangay) === normalized)
    if (match) return match
  }

  const normalizedDisplay = normalizeLookupToken(data?.display_name ?? '')
  const alias = Object.entries(BARANGAY_NAME_ALIASES).find(([key]) =>
    normalizedDisplay.includes(key),
  )
  if (alias) return alias[1]
  return barangayNames.find((barangay) => normalizedDisplay.includes(normalizeLookupToken(barangay))) ?? null
}

/**
 * Builds a concise, human-readable Valencia City address string from a reverse-geocode
 * payload, keeping local Purok/street details while avoiding duplicate city/province noise.
 */
export function formatReverseGeocodeAddress(data, matchedBarangay, lat, lng) {
  const rawParts = (data?.display_name ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter(
      (part) =>
        Boolean(part) &&
        !/^(philippines|northern mindanao|bukidnon|\d{4})$/i.test(part),
    )

  const uniqueParts = []
  for (const part of rawParts) {
    if (!uniqueParts.some((existing) => normalizeText(existing) === normalizeText(part))) {
      uniqueParts.push(part)
    }
    if (uniqueParts.length >= 3) break
  }

  const base = uniqueParts.join(', ')
  if (base && matchedBarangay) {
    const mentionsBrgy = normalizeLookupToken(base).includes(normalizeLookupToken(matchedBarangay))
    return mentionsBrgy ? base : `${base}, Brgy. ${matchedBarangay}`
  }
  if (base) return base
  if (matchedBarangay) {
    return `Brgy. ${matchedBarangay} (${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)})`
  }
  return ''
}

function findMentionedArea(query) {
  const normalizedQuery = normalizeLookupToken(query)
  if (!normalizedQuery) return null

  const sortedExtras = [...EXTRA_SEARCH_AREAS].sort((a, b) => b.name.length - a.name.length)
  for (const area of sortedExtras) {
    if (normalizedQuery.includes(normalizeLookupToken(area.name))) {
      const directoryName = area.mappedBarangay || findNearestBarangay(area.lat, area.lng)
      return {
        areaName: area.name,
        barangay: directoryName,
        lat: area.lat,
        lng: area.lng,
      }
    }
  }

  const sortedCenters = [...barangayCenters].sort((a, b) => b.name.length - a.name.length)
  for (const center of sortedCenters) {
    if (normalizedQuery.includes(normalizeLookupToken(center.name))) {
      return {
        areaName: center.name,
        barangay: center.name,
        lat: center.lat,
        lng: center.lng,
      }
    }
  }

  for (const [aliasKey, targetName] of Object.entries(BARANGAY_NAME_ALIASES)) {
    if (normalizedQuery.includes(aliasKey)) {
      const center = centerByBarangayName[normalizeText(targetName)]
      if (center) {
        return {
          areaName: targetName,
          barangay: targetName,
          lat: center.lat,
          lng: center.lng,
        }
      }
    }
  }

  return null
}

/**
 * Generates interactive suggestions when the resident clicks or types inside Pinned location
 * so any Barangay or Purok across Valencia City can be located with one tap.
 */
export function suggestValenciaPlaces(query = '', activeBarangay = '') {
  const clean = String(query || '').trim()
  const purok = extractPurokOrSitio(clean)
  const mentioned = findMentionedArea(clean)
  const allSearchableNames = Array.from(
    new Set([...valenciaBarangays, ...EXTRA_SEARCH_AREAS.map((area) => area.name)]),
  ).sort()

  if (!clean) {
    return activeBarangay
      ? [{ label: `Brgy. ${activeBarangay}, Valencia City`, query: activeBarangay }]
      : []
  }

  const suggestions = []
  if (purok && !mentioned && activeBarangay) {
    suggestions.push({
      label: `${purok}, Brgy. ${activeBarangay}, Valencia City`,
      query: `${purok}, ${activeBarangay}`,
    })
  }

  const token = normalizeLookupToken(purok ? clean.replace(purok, '') : clean)
  if (token) {
    for (const name of allSearchableNames) {
      if (normalizeLookupToken(name).includes(token)) {
        const candidateLabel = purok ? `${purok}, Brgy. ${name}` : `Brgy. ${name}, Valencia City`
        if (!suggestions.some((item) => item.label === candidateLabel)) {
          suggestions.push({ label: candidateLabel, query: candidateLabel })
        }
      }
      if (suggestions.length >= 5) break
    }
  }

  return suggestions.slice(0, 5)
}

/**
 * Forward-geocodes a user-entered Barangay, Purok, Sitio, or street inside Valencia City.
 * Queries OpenStreetMap Nominatim within Valencia bounds first, falling back reliably to
 * local barangay centers so rural puroks and offline devices always drop a valid pin.
 */
export async function searchValenciaLocation(
  rawQuery,
  { fallbackBarangay = '', fetchImpl = globalThis.fetch, signal } = {},
) {
  const clean = String(rawQuery || '').trim()
  const mentioned = findMentionedArea(clean)
  const purok = extractPurokOrSitio(clean)
  const targetBarangay = mentioned?.barangay || resolveBarangayName(fallbackBarangay, 'Poblacion')

  const areaLabel = mentioned?.areaName || targetBarangay
  const formattedLocalLabel = clean
    ? mentioned || normalizeLookupToken(clean).includes(normalizeLookupToken(areaLabel))
      ? clean
      : `${clean}, Brgy. ${areaLabel}`
    : `Brgy. ${areaLabel}, Valencia City`

  if (clean && typeof fetchImpl === 'function') {
    const queryCandidates = []
    if (!/valencia/i.test(clean)) {
      if (purok && !mentioned && targetBarangay) {
        queryCandidates.push(`${purok}, ${targetBarangay}, Valencia City, Bukidnon, Philippines`)
      }
      queryCandidates.push(`${clean}, Valencia City, Bukidnon, Philippines`)
    } else {
      queryCandidates.push(clean)
    }

    for (const candidateQuery of queryCandidates) {
      try {
        const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(
          candidateQuery,
        )}&viewbox=${VALENCIA_VIEWBOX}&bounded=1&countrycodes=ph&addressdetails=1&limit=5&accept-language=en`
        const response = await fetchImpl(url, { signal })
        if (!response?.ok) continue

        const results = await response.json()
        if (!Array.isArray(results)) continue

        const validHit = results.find((item) =>
          isWithinValenciaBounds(Number(item?.lat), Number(item?.lon)),
        )
        if (!validHit) continue

        const lat = Number(validHit.lat)
        const lng = Number(validHit.lon)
        const resolvedBarangay =
          matchBarangayFromGeocode(validHit) ||
          mentioned?.barangay ||
          findNearestBarangay(lat, lng) ||
          targetBarangay

        let label = formatReverseGeocodeAddress(validHit, resolvedBarangay, lat, lng)
        if (purok && !normalizeLookupToken(label).includes(normalizeLookupToken(purok))) {
          label = label ? `${purok}, ${label}` : `${purok}, Brgy. ${resolvedBarangay}`
        }

        return {
          lat,
          lng,
          barangay: resolvedBarangay,
          label: label || formattedLocalLabel,
          source: 'nominatim',
          exact: true,
        }
      } catch (error) {
        if (error?.name === 'AbortError') throw error
        // Continue to next candidate or offline catalog fallback.
      }
    }
  }

  const center = mentioned
    ? { lat: mentioned.lat, lng: mentioned.lng, name: mentioned.barangay }
    : resolveBarangayCenter(targetBarangay) || {
        name: 'Poblacion',
        lat: VALENCIA_CENTER[0],
        lng: VALENCIA_CENTER[1],
      }

  return {
    lat: center.lat,
    lng: center.lng,
    barangay: center.name,
    label: formattedLocalLabel,
    source: 'catalog',
    exact: false,
  }
}

/** Resolves a report's map position: captured pin first, otherwise its barangay center. */
export function resolveReportCoordinates(report) {
  if (!report) return null
  if (
    report.coordinates &&
    Number.isFinite(report.coordinates.latitude) &&
    Number.isFinite(report.coordinates.longitude)
  ) {
    return {
      position: [report.coordinates.latitude, report.coordinates.longitude],
      approximate: false,
    }
  }

  const center = centerByBarangayName[normalizeText(report.barangay)]
  return center ? { position: [center.lat, center.lng], approximate: true } : null
}
