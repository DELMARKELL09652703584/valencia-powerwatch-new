// Driving routes and turn instructions from the public OSRM server. The demo
// server is fine for a small field crew; self-host OSRM if usage grows.
const OSRM_ROUTE_URL = 'https://router.project-osrm.org/route/v1/driving'
const EARTH_RADIUS_M = 6371000

const toRadians = (degrees) => (degrees * Math.PI) / 180

export function distanceMeters([lat1, lng1], [lat2, lng2]) {
  const dLat = toRadians(lat2 - lat1)
  const dLng = toRadians(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(a))
}

// Nearest point on the route line, used to measure progress and detect a
// driver who left the route.
export function nearestRouteIndex(geometry, position) {
  let index = 0
  let distance = Infinity

  geometry.forEach((point, pointIndex) => {
    const nextDistance = distanceMeters(point, position)
    if (nextDistance < distance) {
      distance = nextDistance
      index = pointIndex
    }
  })

  return { index, distance }
}

const TURN_TEXT = {
  left: 'Turn left',
  right: 'Turn right',
  'slight left': 'Keep left',
  'slight right': 'Keep right',
  'sharp left': 'Turn sharp left',
  'sharp right': 'Turn sharp right',
  straight: 'Continue straight',
  uturn: 'Make a U-turn',
}

function instructionFor({ maneuver, name }) {
  const road = name ? ` onto ${name}` : ''
  const turn = TURN_TEXT[maneuver.modifier] ?? 'Continue'

  switch (maneuver.type) {
    case 'depart':
      return name ? `Head out on ${name}` : 'Start driving'
    case 'arrive':
      return 'Arrive at your destination'
    case 'roundabout':
    case 'rotary':
      return maneuver.exit
        ? `Take exit ${maneuver.exit} at the roundabout${road}`
        : `Enter the roundabout${road}`
    case 'merge':
      return `Merge ${maneuver.modifier ?? 'ahead'}${road}`
    case 'fork':
      return `Keep ${maneuver.modifier ?? 'straight'}${road}`
    case 'end of road':
      return `${turn} at the end of the road${road}`
    case 'new name':
    case 'continue':
      return `Continue${road}`
    default:
      return `${turn}${road}`
  }
}

export async function fetchDrivingRoute(from, to) {
  if (!from || !to) throw new Error('Missing route coordinates.')

  const url = `${OSRM_ROUTE_URL}/${from[1]},${from[0]};${to[1]},${to[0]}?overview=full&geometries=geojson&steps=true&alternatives=2`
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Routing request failed (${response.status}).`)

  const data = await response.json()
  if (data.code !== 'Ok' || !data.routes?.length) throw new Error('No driving route found.')

  const routes = data.routes.map((route) => {
    const geometry = route.geometry.coordinates.map(([lng, lat]) => [lat, lng])
    const steps = route.legs
      .flatMap((leg) => leg.steps)
      .map((step) => ({
        instruction: instructionFor(step),
        distance: step.distance,
        type: step.maneuver.type,
        modifier: step.maneuver.modifier ?? '',
        routeIndex: nearestRouteIndex(geometry, [
          step.maneuver.location[1],
          step.maneuver.location[0],
        ]).index,
      }))
    return { geometry, distance: route.distance, duration: route.duration, steps }
  })

  return { ...routes[0], alternatives: routes.slice(1) }
}

// Remaining distance, next maneuver and whether the crew has arrived.
export function routeProgress(route, position) {
  const { index } = nearestRouteIndex(route.geometry, position)
  let remaining = 0
  for (let point = index; point < route.geometry.length - 1; point += 1) {
    remaining += distanceMeters(route.geometry[point], route.geometry[point + 1])
  }

  const step = route.steps.find((candidate) => candidate.routeIndex > index + 1) ?? null
  let toNext = null
  if (step) {
    toNext = 0
    for (let point = index; point < Math.min(step.routeIndex, route.geometry.length - 1); point += 1) {
      toNext += distanceMeters(route.geometry[point], route.geometry[point + 1])
    }
  }

  const destination = route.geometry[route.geometry.length - 1]
  return {
    remaining,
    toNext,
    step,
    arrived: destination ? distanceMeters(position, destination) <= 25 : false,
    etaSeconds: route.distance > 0 ? (route.duration * remaining) / route.distance : 0,
  }
}

export function formatDistance(meters) {
  if (!Number.isFinite(meters)) return ''
  if (meters >= 1000) return `${(meters / 1000).toFixed(1)} km`
  return `${Math.max(10, Math.round(meters / 10) * 10)} m`
}

export function formatDuration(seconds) {
  if (!Number.isFinite(seconds)) return ''
  const minutes = Math.max(1, Math.round(seconds / 60))
  if (minutes < 60) return `${minutes} min`
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`
}

/** Promotes a clicked alternative route to active primary while keeping prior primary as an alternative. */
export function selectAlternativeRoute(route, alternative) {
  if (!route || !alternative) return route
  const { geometry, distance, duration, steps } = route
  const others = [
    { geometry, distance, duration, steps },
    ...(route.alternatives || []).filter((candidate) => candidate !== alternative),
  ]
  return { ...alternative, alternatives: others }
}

/** Computes cumulative `[lat, lng]` interpolation along a route at `fraction` (`0..1`). */
export function pointAlongRoute(route, fraction = 0) {
  const geometry = route?.geometry || []
  if (geometry.length === 0) return null
  if (geometry.length === 1) {
    return {
      position: geometry[0],
      remainingGeometry: geometry,
      remainingDistanceMeters: 0,
      etaSeconds: 0,
      arrived: true,
      nextStep: null,
      toNextMeters: null,
    }
  }

  const clamped = Math.min(1, Math.max(0, Number(fraction) || 0))
  const cumulative = [0]
  let total = 0
  for (let i = 0; i < geometry.length - 1; i += 1) {
    total += distanceMeters(geometry[i], geometry[i + 1])
    cumulative.push(total)
  }

  const targetDist = total * clamped
  let segIndex = 0
  while (segIndex < cumulative.length - 2 && cumulative[segIndex + 1] < targetDist) {
    segIndex += 1
  }

  const segStart = cumulative[segIndex]
  const segEnd = cumulative[segIndex + 1]
  const segLen = segEnd - segStart
  const localT = segLen > 0 ? Math.min(1, Math.max(0, (targetDist - segStart) / segLen)) : 0
  const p1 = geometry[segIndex]
  const p2 = geometry[segIndex + 1]
  const position = [
    p1[0] + (p2[0] - p1[0]) * localT,
    p1[1] + (p2[1] - p1[1]) * localT,
  ]

  const remainingGeometry = clamped >= 1 ? [geometry[geometry.length - 1]] : [position, ...geometry.slice(segIndex + 1)]
  const remainingDistanceMeters = Math.max(0, total - targetDist)
  const routeDistance = Number(route.distance) > 0 ? Number(route.distance) : total
  const routeDuration = Number(route.duration) > 0 ? Number(route.duration) : 0
  const etaSeconds = routeDistance > 0 ? (routeDuration * remainingDistanceMeters) / routeDistance : 0

  const steps = Array.isArray(route.steps) ? route.steps : []
  const nextStep = steps.find((step) => step.routeIndex > segIndex + 1) ?? steps[steps.length - 1] ?? null
  const toNextMeters =
    nextStep && Number.isFinite(nextStep.routeIndex) && nextStep.routeIndex > segIndex + 1
      ? Math.max(0, (cumulative[Math.min(nextStep.routeIndex, cumulative.length - 1)] ?? total) - targetDist)
      : null

  return {
    position,
    remainingGeometry,
    totalDistanceMeters: total,
    remainingDistanceMeters,
    etaSeconds,
    arrived: remainingDistanceMeters <= 25 || clamped >= 1,
    nextStep,
    toNextMeters,
  }
}

/**
 * Picks a mid-span coordinate along `geometry` that maximizes distance from `avoidPoints`
 * so primary blue and gray alternative ETA/distance callouts sit cleanly on separate branches.
 */
export function pickRouteCalloutPoint(geometry = [], avoidPoints = []) {
  if (!Array.isArray(geometry) || geometry.length === 0) return null
  if (geometry.length <= 2) return geometry[Math.floor(geometry.length / 2)]

  const startIdx = Math.max(1, Math.floor(geometry.length * 0.22))
  const endIdx = Math.min(geometry.length - 2, Math.ceil(geometry.length * 0.78))
  const cleanAvoid = (avoidPoints || []).filter(
    (pt) => Array.isArray(pt) && Number.isFinite(Number(pt[0])) && Number.isFinite(Number(pt[1])),
  )

  if (cleanAvoid.length === 0) {
    return geometry[Math.floor(geometry.length * 0.48)]
  }

  let bestPoint = geometry[Math.floor((startIdx + endIdx) / 2)]
  let bestScore = -Infinity
  const stride = Math.max(1, Math.floor((endIdx - startIdx + 1) / 24))
  for (let i = startIdx; i <= endIdx; i += stride) {
    const candidate = geometry[i]
    let minAvoid = Infinity
    for (const avoid of cleanAvoid) {
      const dist = distanceMeters(candidate, avoid)
      if (dist < minAvoid) minAvoid = dist
    }
    if (minAvoid > bestScore) {
      bestScore = minAvoid
      bestPoint = candidate
    }
  }
  return bestPoint
}
