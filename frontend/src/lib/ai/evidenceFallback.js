/**
 * Offline heuristic fallback and result normalization for evidence AI analysis.
 */

export const OUTAGE_TYPE_IDS = [
  'line-fault',
  'transformer-issue',
  'weather-disturbance',
  'power-supply-interruption',
  'equipment-related',
  'scheduled-maintenance',
  'unknown',
  'other',
]

export function toLocalIsoTime(date = new Date()) {
  const offset = date.getTimezoneOffset()
  return new Date(date.getTime() - offset * 60000).toISOString().slice(0, 16)
}

/** Local rule-based classification when Gemini API is offline or unconfigured. */
export function fallbackHeuristicAnalysis({ photos, isVideo, hasImages, exifData }) {
  const combinedNames = photos
    .map((item) => (item?.label || item?.file?.name || item?.sourceFile?.name || '').toLowerCase())
    .join(' ')

  const isPetOrFoodOrSelfie =
    combinedNames.includes('cat') ||
    combinedNames.includes('dog') ||
    combinedNames.includes('pet') ||
    combinedNames.includes('food') ||
    combinedNames.includes('selfie') ||
    combinedNames.includes('meme') ||
    combinedNames.includes('game')

  if (isPetOrFoodOrSelfie) {
    return {
      isPowerRelated: false,
      rejectionReason: 'Uploaded file name suggests non-utility media (e.g. pet, food, or selfie).',
      outageType: 'unknown',
      priority: 'low',
      confidence: 0.88,
      detectedComponents: [],
      hazardDetected: false,
      safetyWarning: null,
      description: 'Non-utility media provided. No electrical equipment detected.',
      suggestedLandmark: '',
      isWebOrStockImage: true,
      authenticityRating: 'unverifiable_screenshot',
      authenticityNote: 'Media does not appear to depict electrical infrastructure.',
      promptInjectionDetected: false,
      noticedAt: exifData.dateTimeOriginal || toLocalIsoTime(),
      coordinates: exifData.latitude && exifData.longitude ? { lat: exifData.latitude, lng: exifData.longitude } : null,
      isWithinValencia: exifData.isWithinValencia,
      isStale: Boolean(exifData.isStale),
      ageHours: exifData.ageHours || 0,
      hasCameraMetadata: Boolean(exifData.hasCameraMetadata),
      cameraDevice: [exifData.make, exifData.model].filter(Boolean).join(' ') || null,
    }
  }

  let outageType = 'line-fault'
  let priority = 'medium'
  let detectedComponents = ['overhead distribution line', 'utility post']
  let hazardDetected = false
  let safetyWarning = ''
  let description = 'Overhead line fault observed with localized power interruption.'

  if (
    combinedNames.includes('trans') ||
    combinedNames.includes('buto') ||
    combinedNames.includes('spark') ||
    combinedNames.includes('fire')
  ) {
    outageType = 'transformer-issue'
    priority = 'high'
    detectedComponents = ['pole transformer', 'cutout fuse', 'conductors']
    hazardDetected = true
    safetyWarning = 'Stand back at least 10 meters from the transformer pole due to fire or arcing risk.'
    description = 'Distribution transformer showing signs of arc failure or heavy heat damage with sudden outage.'
  } else if (
    combinedNames.includes('pole') ||
    combinedNames.includes('poste') ||
    combinedNames.includes('tumba') ||
    combinedNames.includes('broken')
  ) {
    outageType = 'equipment-related'
    priority = 'critical'
    detectedComponents = ['utility pole structure', 'primary crossarm', 'drooping wires']
    hazardDetected = true
    safetyWarning = 'Stay clear of the roadway. Fallen pole and hanging live conductors present severe electrocution hazard.'
    description = 'Damaged utility pole tilted or snapped, pulling down secondary cables across the area.'
  } else if (
    combinedNames.includes('tree') ||
    combinedNames.includes('kahoy') ||
    combinedNames.includes('sanga') ||
    combinedNames.includes('rain')
  ) {
    outageType = 'weather-disturbance'
    priority = 'high'
    detectedComponents = ['tree branch contact', 'high-voltage line']
    description = 'Vegetation and fallen branches tangled with power lines following weather disturbance.'
  } else if (isVideo) {
    outageType = 'line-fault'
    priority = 'high'
    detectedComponents = ['video clip evidence', 'flickering line']
    description = 'Video evidence submitted documenting active power interruption and line disruption.'
  }

  const isWebOrStock = Boolean(
    exifData.isWebOrStockImage ||
      combinedNames.includes('download') ||
      combinedNames.includes('image(') ||
      combinedNames.includes('stock') ||
      combinedNames.includes('screenshot'),
  )

  const videoOnly = isVideo && !hasImages
  const authenticityRating = isWebOrStock
    ? 'suspicious_web_image'
    : exifData.hasCameraMetadata || videoOnly
      ? 'verified_field_photo'
      : 'unverifiable_screenshot'
  const authenticityNote = isWebOrStock
    ? 'No device EXIF camera tags found. Likely downloaded from web or forwarded via messaging.'
    : videoOnly
      ? 'Video clip attached (offline heuristic pre-fill).'
      : 'Captured with device camera metadata.'

  return {
    isPowerRelated: true,
    rejectionReason: null,
    outageType,
    priority,
    confidence: 0.65,
    detectedComponents,
    hazardDetected,
    safetyWarning: safetyWarning || (priority === 'critical' ? 'Keep at least 10 meters away from fallen wires.' : null),
    description,
    suggestedLandmark: 'Near roadside utility line',
    isWebOrStockImage: isWebOrStock,
    authenticityRating,
    authenticityNote,
    promptInjectionDetected: false,
    noticedAt: exifData.dateTimeOriginal || toLocalIsoTime(),
    coordinates: exifData.latitude && exifData.longitude ? { lat: exifData.latitude, lng: exifData.longitude } : null,
    isWithinValencia: exifData.isWithinValencia,
    isStale: Boolean(exifData.isStale),
    ageHours: exifData.ageHours || 0,
    hasCameraMetadata: Boolean(exifData.hasCameraMetadata),
    cameraDevice: [exifData.make, exifData.model].filter(Boolean).join(' ') || null,
  }
}

/** Constrains AI output enums and maps AI "critical" severity to database "high". */
export function normalizeAnalysisResult(result) {
  const priority = result.priority === 'critical' ? 'high' : result.priority
  return {
    ...result,
    isPowerRelated: result.isPowerRelated !== false,
    outageType: OUTAGE_TYPE_IDS.includes(result.outageType) ? result.outageType : 'unknown',
    priority: ['low', 'medium', 'high'].includes(priority) ? priority : 'medium',
  }
}
