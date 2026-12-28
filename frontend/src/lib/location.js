/** Returns whether a latitude/longitude pair is a valid geographic coordinate. */
export function isValidCoordinates(latitude, longitude) {
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    Math.abs(latitude) <= 90 &&
    Math.abs(longitude) <= 180
  )
}

/** Reads a browser GeolocationPosition without accepting malformed coordinates. */
export function normalizeGpsPosition(position) {
  const { latitude, longitude, accuracy } = position?.coords ?? {}
  if (!isValidCoordinates(latitude, longitude)) return null

  return {
    latitude,
    longitude,
    accuracy: Number.isFinite(accuracy) && accuracy >= 0 ? accuracy : null,
    timestamp: Number.isFinite(position?.timestamp) ? position.timestamp : Date.now(),
  }
}
