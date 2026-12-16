import {
  AlertTriangle,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Image as ImageIcon,
  Info,
  LocateFixed,
  MapPinOff,
  Maximize2,
  Plus,
  Send,
  Sparkles,
  Video,
  X,
} from 'lucide-react'
import L from 'leaflet'
import { useEffect, useRef, useState } from 'react'
import { MapContainer, Marker, TileLayer, useMapEvents } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import {
  addReportOrQueue,
  findMatchingResidentIncident,
  loadActiveResidentReports,
  loadPublicOutages,
  priorityLabels,
  reportPriorities,
} from '../../lib/reports'
import { useLanguage } from '../../lib/i18n'
import { formatErrorMessage, formatLocationError } from '../../lib/errors'
import { navigateTo } from '../../lib/offlineSession'
import { GpsStatusBanner } from '../../components/common/GpsStatusBanner'
import { OfflineSyncBanner } from '../../components/common/OfflineSyncBanner'
import { VALENCIA_CENTER } from '../../components/resident/mapData'
import { AlreadyReportedBanner } from '../../components/resident/reportView'
import { SubmitReportSuccess } from '../../components/resident/submitReportSuccess'
import { analyzeEvidenceWithAI, getAiCooldownRemaining } from '../../lib/evidenceAiAnalyzer'

const valenciaBarangays = [
  'Guinoyuran',
  'Poblacion',
  'Bagontapay',
  'Bantuanon',
  'Barobo',
  'Batangan',
  'Catumbalon',
  'Colonia',
  'Concepcion',
  'Dagat-Kidavao',
  'Dampas',
  'Datu Salumay',
  'Kahaponan',
  'Laligan',
  'Lilingayon',
  'Lourdes',
  'Lumbayao',
  'Lumbo',
  'Lurugan',
  'Mabuhay',
  'Mailag',
  'Mt. Nebo',
  'Musuan',
  'Pinatilan',
  'San Carlos',
  'San Isidro',
  'Sinayawan',
  'Sugod',
  'Tongantongan',
  'Tugaya',
  'Vintar',
]

// OSM sometimes spells these differently from the barangay list.
const barangayAliases = {
  guinyoran: 'Guinoyuran',
  lurogan: 'Lurugan',
}

const outageTypes = [
  { id: 'line-fault', label: 'Line Fault' },
  { id: 'transformer-issue', label: 'Transformer Issue' },
  { id: 'weather-disturbance', label: 'Weather Disturbance' },
  { id: 'power-supply-interruption', label: 'Power Supply Interruption' },
  { id: 'equipment-related', label: 'Equipment-related' },
  { id: 'scheduled-maintenance', label: 'Scheduled Maintenance' },
  { id: 'unknown', label: 'Unknown' },
  { id: 'other', label: 'Other' },
]

const MAX_VIDEO_BYTES = 25 * 1024 * 1024
const MAX_INLINE_AI_VIDEO_BYTES = 14 * 1024 * 1024

const VIDEO_EXT_MIME = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  mov: 'video/quicktime',
  qt: 'video/quicktime',
  webm: 'video/webm',
  '3gp': 'video/3gpp',
  mpeg: 'video/mpeg',
  mpg: 'video/mpg',
  avi: 'video/avi',
}

function classifyEvidenceFile(file) {
  if (file.type?.startsWith('image/')) return { kind: 'image', mimeType: file.type }
  if (file.type?.startsWith('video/')) return { kind: 'video', mimeType: file.type }

  const ext = file.name?.split('.').pop()?.toLowerCase() || ''
  if (VIDEO_EXT_MIME[ext]) return { kind: 'video', mimeType: VIDEO_EXT_MIME[ext] }
  if (['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'].includes(ext)) {
    return { kind: 'image', mimeType: `image/${ext === 'jpg' ? 'jpeg' : ext}` }
  }
  return null
}

function toDateTimeLocalValue(date = new Date()) {
  const offset = date.getTimezoneOffset()
  return new Date(date.getTime() - offset * 60000).toISOString().slice(0, 16)
}

function formatNoticedAt(value, locale) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value

  return date.toLocaleString(locale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

function normalizeName(value) {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '')
}

function matchBarangay(address = {}, displayName = '') {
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
    const normalized = normalizeName(candidate)
    const alias = barangayAliases[normalized]
    if (alias) return alias

    const match = valenciaBarangays.find((barangay) => normalizeName(barangay) === normalized)
    if (match) return match
  }

  const normalizedDisplay = normalizeName(displayName)
  const displayAlias = Object.entries(barangayAliases).find(([alias]) => normalizedDisplay.includes(alias))
  if (displayAlias) return displayAlias[1]

  return valenciaBarangays.find((barangay) => normalizedDisplay.includes(normalizeName(barangay))) ?? null
}

function formatCoordinates(lat, lng) {
  return `${lat.toFixed(5)}, ${lng.toFixed(5)}`
}

const DEFAULT_PIN = { lat: VALENCIA_CENTER[0], lng: VALENCIA_CENTER[1] }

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

function MapClickToPin({ onPick }) {
  useMapEvents({
    click(event) {
      onPick(event.latlng.lat, event.latlng.lng)
    },
  })
  return null
}

function LocationMap({ pin, onPick, mapRef, expanded = false }) {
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

function readPhoto(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()

    reader.onload = () => {
      const image = new Image()
      image.onload = () => {
        const scale = Math.min(1, 1200 / Math.max(image.width, image.height))
        const canvas = document.createElement('canvas')
        canvas.width = Math.round(image.width * scale)
        canvas.height = Math.round(image.height * scale)

        const context = canvas.getContext('2d')
        if (!context) {
          reject(new Error('Canvas is unavailable'))
          return
        }

        context.drawImage(image, 0, 0, canvas.width, canvas.height)
        resolve(canvas.toDataURL('image/jpeg', 0.72))
      }
      image.onerror = () => reject(new Error('Image could not be decoded'))
      image.src = reader.result
    }

    reader.onerror = () => reject(new Error('File could not be read'))
    reader.readAsDataURL(file)
  })
}

function locationErrorMessage(error) {
  return formatLocationError(error)
}

export default function SubmitReport() {
  const { t, locale } = useLanguage()
  const [step, setStep] = useState(1) // 1, 2, 3, 4, or 5 (success)

  // Form State (supports optional pre-fill query params from ResidentAssistant)
  const [outageType, setOutageType] = useState(() => {
    const typeParam = new URLSearchParams(window.location.search).get('type') || ''
    return outageTypes.some((item) => item.id === typeParam) ? typeParam : ''
  })
  const [priority, setPriority] = useState('medium')
  const [noticedAt, setNoticedAt] = useState(() => toDateTimeLocalValue())
  const [latestNoticeTime, setLatestNoticeTime] = useState(() => toDateTimeLocalValue())
  const isNoticedAtValid = Date.parse(noticedAt) <= Date.parse(latestNoticeTime)
  const [description, setDescription] = useState('')

  const [barangay, setBarangay] = useState(() => {
    const raw = (new URLSearchParams(window.location.search).get('barangay') || '').trim()
    if (!raw) return 'Guinoyuran'
    const matched =
      valenciaBarangays.find((item) => item.toLowerCase() === raw.toLowerCase()) ||
      barangayAliases[raw.toLowerCase()]
    return matched || 'Guinoyuran'
  })
  const [landmark, setLandmark] = useState('')
  const [pinnedLocation, setPinnedLocation] = useState('')
  const [isResolvingLocation, setIsResolvingLocation] = useState(false)
  const [pinPosition, setPinPosition] = useState(DEFAULT_PIN)
  const [pinSource, setPinSource] = useState('manual')
  const [coordinates, setCoordinates] = useState(null)
  const [isLocating, setIsLocating] = useState(false)
  const [gpsUpdatedAt, setGpsUpdatedAt] = useState(null)
  const [gpsErrorState, setGpsErrorState] = useState('')
  const [gpsClockMs, setGpsClockMs] = useState(() => Date.now())
  const [locationMessage, setLocationMessage] = useState('')
  const [isLocationError, setIsLocationError] = useState(false)
  const [isMapExpanded, setIsMapExpanded] = useState(false)

  const [photos, setPhotos] = useState([])
  const [photoError, setPhotoError] = useState('')
  const [isProcessingPhoto, setIsProcessingPhoto] = useState(false)
  const fileInputRef = useRef(null)
  const cameraInputRef = useRef(null)
  const videoInputRef = useRef(null)
  const mapRef = useRef(null)
  const expandedMapRef = useRef(null)
  const expandMapButtonRef = useRef(null)
  const closeMapButtonRef = useRef(null)
  const geocodeControllerRef = useRef(null)
  const geocodeTimerRef = useRef(null)

  const [confirmed, setConfirmed] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState(null)
  const [reportReference, setReportReference] = useState('')
  const [isOfflineQueued, setIsOfflineQueued] = useState(false)
  const [isAnalyzingAi, setIsAnalyzingAi] = useState(false)
  const [aiAnalysisResult, setAiAnalysisResult] = useState(null)
  const [aiError, setAiError] = useState('')
  const [isWebImageDetected, setIsWebImageDetected] = useState(false)
  const [safetyWarning, setSafetyWarning] = useState('')
  const [isIrrelevantMedia, setIsIrrelevantMedia] = useState(false)
  const [rejectionReason, setRejectionReason] = useState('')
  const [isGeofenceWarning, setIsGeofenceWarning] = useState(false)
  const [isStalePhoto, setIsStalePhoto] = useState(false)
  const [cooldownSeconds, setCooldownSeconds] = useState(0)
  const [publicOutages, setPublicOutages] = useState([])
  const [activeResidentReports, setActiveResidentReports] = useState([])
  const [blockedSubmission, setBlockedSubmission] = useState(null)

  useEffect(() => {
    let active = true
    Promise.all([
      loadPublicOutages().catch(() => []),
      loadActiveResidentReports().catch(() => []),
    ]).then(([outages, myActive]) => {
      if (!active) return
      setPublicOutages(outages || [])
      setActiveResidentReports(myActive || [])
    })
    return () => {
      active = false
    }
  }, [])

  const submissionSignature = `${outageType}|${barangay}|${coordinates?.latitude ?? ''}|${coordinates?.longitude ?? ''}`
  const blockedExistingReference =
    blockedSubmission?.signature === submissionSignature ? blockedSubmission.reference : ''
  const activeSubmitError =
    submitError && (!submitError.signature || submitError.signature === submissionSignature)
      ? submitError
      : null

  const activeResidentRefs = new Set(activeResidentReports.map((report) => report.id))
  const activeBarangayReportsCount = publicOutages.filter(
    (o) =>
      !activeResidentRefs.has(o.reference) &&
      (o.barangay || '').trim().toLowerCase() === (barangay || '').trim().toLowerCase() &&
      o.tone !== 'resolved',
  ).length

  const alreadyReportedMatch = findMatchingResidentIncident(activeResidentReports, {
    barangay,
    outageTypeId: outageType,
    coordinates,
  })
  const isDuplicateBlocked = Boolean(alreadyReportedMatch || blockedExistingReference)

  useEffect(() => {
    if (cooldownSeconds <= 0) return
    const timer = setTimeout(() => {
      setCooldownSeconds((prev) => Math.max(0, prev - 1))
    }, 1000)
    return () => clearTimeout(timer)
  }, [cooldownSeconds])

  const stepTitles = {
    1: 'Evidence',
    2: 'Details',
    3: 'Location',
    4: 'Review',
  }

  useEffect(() => {
    if (!isMapExpanded) return

    closeMapButtonRef.current?.focus()
    const expandButton = expandMapButtonRef.current
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setIsMapExpanded(false)
    }
    window.addEventListener('keydown', closeOnEscape)

    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', closeOnEscape)
      expandButton?.focus()
    }
  }, [isMapExpanded])

  useEffect(() => {
    if (step !== 3 && !isMapExpanded) return undefined
    const timer = setInterval(() => setGpsClockMs(Date.now()), 5000)
    return () => clearInterval(timer)
  }, [step, isMapExpanded])

  useEffect(() => () => {
    clearTimeout(geocodeTimerRef.current)
    geocodeControllerRef.current?.abort()
  }, [])

  // Auto-fill the pinned location and barangay from the map pin.
  // shortcut: public Nominatim lookup; cache or self-host the geocoder for high-volume production.
  const resolvePinnedLocation = (lat, lng) => {
    setPinnedLocation(formatCoordinates(lat, lng))
    setIsResolvingLocation(true)
    clearTimeout(geocodeTimerRef.current)
    geocodeControllerRef.current?.abort()

    geocodeTimerRef.current = setTimeout(async () => {
      const controller = new AbortController()
      geocodeControllerRef.current = controller

      try {
        const response = await fetch(
          `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1&accept-language=en`,
          { signal: controller.signal },
        )
        if (!response.ok) throw new Error('Address lookup failed')

        const data = await response.json()
        const shortAddress = (data.display_name ?? '')
          .split(',')
          .map((part) => part.trim())
          .filter(Boolean)
          .slice(0, 4)
          .join(', ')
        if (shortAddress) setPinnedLocation(shortAddress)

        const matchedBarangay = matchBarangay(data.address, data.display_name)
        if (matchedBarangay) setBarangay(matchedBarangay)
      } catch (error) {
        if (error.name !== 'AbortError') {
          // Offline or lookup failure: the coordinate fallback stays filled in.
        }
      } finally {
        if (!controller.signal.aborted) setIsResolvingLocation(false)
      }
    }, 500)
  }

  // Handle Current Location
  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      setIsLocationError(true)
      setGpsErrorState('unavailable')
      setLocationMessage(t('Location is not available on this device. Place the pin on the map instead.'))
      return
    }

    setIsLocating(true)
    setGpsErrorState('')
    setLocationMessage('')
    setIsLocationError(false)

    navigator.geolocation.getCurrentPosition(
      ({ coords, timestamp }) => {
        const nextPin = { lat: coords.latitude, lng: coords.longitude }
        setIsLocating(false)
        setGpsUpdatedAt(timestamp || Date.now())
        setGpsClockMs(Date.now())
        setGpsErrorState('')
        setCoordinates({
          latitude: coords.latitude,
          longitude: coords.longitude,
          accuracy: coords.accuracy,
        })
        setPinPosition(nextPin)
        setPinSource('gps')
        setIsLocationError(false)
        mapRef.current?.flyTo([nextPin.lat, nextPin.lng], 16)
        expandedMapRef.current?.flyTo([nextPin.lat, nextPin.lng], 16)
        resolvePinnedLocation(nextPin.lat, nextPin.lng)
        setLocationMessage(t('Location captured to about {meters} m. Adjust the pin if it looks off.', { meters: Math.round(coords.accuracy) }))
      },
      (error) => {
        setIsLocating(false)
        setIsLocationError(true)
        setGpsErrorState(error.code === error.PERMISSION_DENIED ? 'denied' : 'unavailable')
        setLocationMessage(t(locationErrorMessage(error)))
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    )
  }

  const handlePickPin = (lat, lng, source = 'manual') => {
    setPinPosition({ lat, lng })
    setCoordinates({ latitude: lat, longitude: lng, accuracy: null })
    setPinSource(source)
    if (source !== 'gps') {
      setGpsUpdatedAt(null)
      setGpsErrorState('')
    }
    setLocationMessage('')
    setIsLocationError(false)
    resolvePinnedLocation(lat, lng)
  }

  // Handle evidence upload (photo or video)
  const handleAddEvidence = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''

    if (!file || isProcessingPhoto) return
    if (photos.length >= 3) {
      setPhotoError('You can attach up to 3 photos or videos.')
      return
    }

    const classified = classifyEvidenceFile(file)

    if (!classified) {
      setPhotoError('Choose a photo or video file.')
      return
    }

    const isImage = classified.kind === 'image'
    const isVideo = classified.kind === 'video'

    if (isVideo && file.size > MAX_VIDEO_BYTES) {
      setPhotoError('Choose a video under 25 MB.')
      return
    }

    setIsProcessingPhoto(true)
    setPhotoError('')
    setAiError('')
    setIsIrrelevantMedia(false)
    setRejectionReason('')

    try {
      if (isImage) {
        const dataUrl = await readPhoto(file)
        setPhotos((current) => (
          current.length >= 3
            ? current
            : [...current, { id: `${Date.now()}-${current.length}`, label: file.name, type: 'image/jpeg', kind: 'image', sourceFile: file, dataUrl, previewUrl: dataUrl }]
        ))
      } else {
        const previewUrl = URL.createObjectURL(file)
        setPhotos((current) => (
          current.length >= 3
            ? current
            : [...current, { id: `${Date.now()}-${current.length}`, label: file.name, type: classified.mimeType, kind: 'video', file, previewUrl }]
        ))
      }
    } catch {
      setPhotoError('That file could not be read. Try a different one.')
    } finally {
      setIsProcessingPhoto(false)
    }
  }

  const handleRemovePhoto = (id) => {
    const photo = photos.find((item) => item.id === id)
    if (photo?.kind === 'video') URL.revokeObjectURL(photo.previewUrl)
    setPhotos((current) => current.filter((item) => item.id !== id))
    setAiError('')
    setIsIrrelevantMedia(false)
    setRejectionReason('')
  }

  // AI Analysis of uploaded evidence (photos or video)
  const handleRunAiAnalysis = async () => {
    if (photos.length === 0 || isAnalyzingAi) return
    const remaining = getAiCooldownRemaining()
    if (remaining > 0) {
      setCooldownSeconds(remaining)
      return
    }

    setIsAnalyzingAi(true)
    setAiError('')
    setAiAnalysisResult(null)
    setIsIrrelevantMedia(false)
    setRejectionReason('')
    setIsWebImageDetected(false)
    setSafetyWarning('')
    setIsGeofenceWarning(false)
    setIsStalePhoto(false)

    try {
      const result = await analyzeEvidenceWithAI({
        photos,
        userLocation: barangay,
      })

      if (result) {
        setAiAnalysisResult(result)
        setCooldownSeconds(5)

        // Security check: If media is not related to electrical utilities, flag it
        if (result.isPowerRelated === false) {
          setIsIrrelevantMedia(true)
          setRejectionReason(result.rejectionReason || '')
          return
        }

        if (result.outageType && result.outageType !== 'unknown') setOutageType(result.outageType)
        if (result.priority) setPriority(result.priority)
        if (result.noticedAt) setNoticedAt(result.noticedAt)
        if (result.description) setDescription(result.description)
        if (result.suggestedLandmark && !landmark) setLandmark(result.suggestedLandmark)
        if (result.isWebOrStockImage) setIsWebImageDetected(true)
        if (result.safetyWarning) setSafetyWarning(result.safetyWarning)

        if (result.isWithinValencia === false) {
          setIsGeofenceWarning(true)
        }
        if (result.isStale) {
          setIsStalePhoto(true)
        }

        if (result.coordinates?.lat && result.coordinates?.lng) {
          handlePickPin(result.coordinates.lat, result.coordinates.lng, 'gps')
        }

        setStep(2)
      }
    } catch (err) {
      setAiError(formatErrorMessage(err, 'Could not complete AI scan. You can continue filling details manually.'))
    } finally {
      setIsAnalyzingAi(false)
    }
  }

  // Handle Submission
  const handleSubmit = async (event) => {
    event.preventDefault()
    if (!confirmed || !isNoticedAtValid || isSubmitting || isProcessingPhoto || isDuplicateBlocked) return
    if (!outageType || !noticedAt || !pinnedLocation) return

    setIsSubmitting(true)
    setSubmitError(null)

    const typeLabel = t(outageTypes.find((type) => type.id === outageType)?.label ?? 'Power interruption')
    const now = new Date()

    try {
      const submission = await addReportOrQueue({
        title: t('{type} in Brgy. {barangay}', { type: typeLabel, barangay }),
        location: t('Brgy. {barangay}', { barangay }),
        status: 'Submitted',
        tone: 'submitted',
        progress: 1,
        description: t('Reported at {time}. Waiting for verification.', {
          time: now.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' }),
        }),
        outageType: typeLabel,
        outageTypeId: outageType,
        priority,
        submittedAt: now.toISOString(),
        startedTime: formatNoticedAt(noticedAt, locale),
        notes: description.trim(),
        barangay,
        landmark: landmark.trim(),
        pinnedLocation: pinnedLocation.trim(),
        // pin_x/pin_y are legacy columns; the real map position is in `coordinates`.
        pin: { x: 50, y: 50 },
        pinSource,
        coordinates,
        photos,
        aiVerification: aiAnalysisResult ? {
          isPowerRelated: aiAnalysisResult.isPowerRelated,
          rejectionReason: aiAnalysisResult.rejectionReason,
          confidence: aiAnalysisResult.confidence,
          outageType: aiAnalysisResult.outageType,
          priority: aiAnalysisResult.priority,
          isWebOrStockImage: aiAnalysisResult.isWebOrStockImage,
          authenticityRating: aiAnalysisResult.authenticityRating,
          authenticityNote: aiAnalysisResult.authenticityNote,
          hazardDetected: aiAnalysisResult.hazardDetected,
          safetyWarning: aiAnalysisResult.safetyWarning,
          detectedComponents: aiAnalysisResult.detectedComponents,
          promptInjectionDetected: aiAnalysisResult.promptInjectionDetected,
          hasCameraMetadata: aiAnalysisResult.hasCameraMetadata,
          cameraDevice: aiAnalysisResult.cameraDevice,
          isWithinValencia: aiAnalysisResult.isWithinValencia,
          isStale: aiAnalysisResult.isStale,
          ageHours: aiAnalysisResult.ageHours,
          analysisMode: aiAnalysisResult.analysisMode,
          analyzedCount: aiAnalysisResult.analyzedCount,
          scannedAt: new Date().toISOString(),
        } : null,
      })

      setIsOfflineQueued(Boolean(submission.queued))
      setReportReference(submission.report?.id ?? submission.queueItem?.offlineReference ?? 'OFFLINE')
      setStep(5)
    } catch (error) {
      if (error?.code === 'ALREADY_REPORTED') {
        const ref = error.existingReference || ''
        if (ref) setBlockedSubmission({ reference: ref, signature: submissionSignature })
        loadActiveResidentReports()
          .then((rows) => setActiveResidentReports(rows || []))
          .catch(() => {})
        setSubmitError(
          ref
            ? {
                key: 'You already reported this incident ({reference}). Duplicate submissions are not allowed.',
                values: { reference: ref },
                signature: submissionSignature,
              }
            : {
                key: 'You already reported this incident. Duplicate submissions are not allowed.',
                signature: submissionSignature,
              },
        )
      } else {
        setSubmitError({
          key: formatErrorMessage(error, 'We could not save this report. Check your connection and try again.'),
          signature: submissionSignature,
        })
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  // SUCCESS SCREEN
  if (step === 5) {
    return (
      <SubmitReportSuccess
        reportReference={reportReference}
        outageType={t(outageTypes.find((type) => type.id === outageType)?.label)}
        barangay={barangay}
        isOfflineQueued={isOfflineQueued}
      />
    )
  }

  return (
    <div className="min-h-dvh w-full overflow-x-clip bg-brand-paper text-brand-navy flex flex-col justify-between">
      {/* Hidden File Inputs */}
      <input
        type="file"
        ref={fileInputRef}
        accept="image/*,video/*"
        onChange={handleAddEvidence}
        className="hidden"
      />
      <input
        type="file"
        ref={cameraInputRef}
        accept="image/*"
        capture="environment"
        onChange={handleAddEvidence}
        className="hidden"
      />
      <input
        type="file"
        ref={videoInputRef}
        accept="video/*"
        capture="environment"
        onChange={handleAddEvidence}
        className="hidden"
      />

      {/* TOP HEADER */}
      <header className="sticky top-0 z-20 border-b border-brand-line bg-white/95 px-4 py-3 backdrop-blur-md">
        <div className="mx-auto flex max-w-md items-center justify-between">
          <button
            type="button"
            onClick={() => (step > 1 ? setStep(step - 1) : navigateTo('/community'))}
            className="grid size-9 place-items-center rounded-xl text-brand-muted hover:bg-[#e5e9f6] cursor-pointer"
            aria-label={t('Back')}
          >
            <ChevronLeft className="size-5" />
          </button>

          <div className="text-center">
            <h1 className="text-sm font-extrabold text-brand-navy">{t('Report an interruption')}</h1>
            <p className="text-[11px] font-semibold text-brand-muted">
              {t('Step {step} of 4 · {title}', { step, title: t(stepTitles[step]) })}
            </p>
          </div>

          <a
            href="/community"
            className="grid size-9 place-items-center rounded-xl text-brand-muted hover:bg-[#e5e9f6] hover:text-brand-muted"
            aria-label={t('Close')}
          >
            <X className="size-5" />
          </a>
        </div>

        {/* STEPPER PROGRESS BAR */}
        <div className="mx-auto max-w-md pt-3 pb-1 px-3">
          <div className="relative flex items-center justify-between">
            {/* Connecting Track Line from center of first step (14px) to center of last step (14px from right) */}
            <div className="absolute left-3.5 right-3.5 top-3.5 h-[2px] overflow-hidden bg-brand-line">
              <div
                className="h-full bg-brand-blue transition-all duration-300"
                style={{ width: `${((step - 1) / 3) * 100}%` }}
              />
            </div>

            {[1, 2, 3, 4].map((s) => {
              const isActive = step === s
              const isDone = step > s

              return (
                <div key={s} className="relative z-10 flex flex-col items-center">
                  <div
                    className={`grid size-7 place-items-center rounded-full text-xs font-bold transition-all duration-200 ease-out ${
                      isActive
                        ? 'bg-brand-yellow text-brand-navy ring-2 ring-white shadow-xs scale-110 font-extrabold'
                        : isDone
                        ? 'bg-brand-blue text-white'
                        : 'bg-white border-2 border-brand-line text-brand-muted'
                    }`}
                  >
                    {isDone ? <Check className="size-3.5 stroke-[3]" /> : s}
                  </div>
                  <span
                    className={`mt-1 text-[10px] font-bold ${
                      isActive ? 'text-brand-navy' : isDone ? 'text-brand-blue' : 'text-brand-muted'
                    }`}
                  >
                    {t(stepTitles[s])}
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      </header>

      {/* FORM CONTENT CONTAINER */}
      <main className="mx-auto w-full min-w-0 max-w-md px-3 py-5 flex-1 sm:px-4">
        <OfflineSyncBanner compact className="mb-4" />
        {/* STEP 1: EVIDENCE */}
        {step === 1 && (
          <div key="step-1" className="pw-fade-up space-y-4">
            <p className="text-xs text-brand-muted leading-relaxed">
              {t('Photos or a short video help the team verify your report faster. This step is optional.')}
            </p>

            {/* Action Buttons */}
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                disabled={isProcessingPhoto || isAnalyzingAi || photos.length >= 3}
                className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-brand-line bg-white p-5 text-center transition-all hover:bg-brand-paper active:scale-[0.98] cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
              >
                <div className="grid size-10 place-items-center rounded-xl bg-[#e5e9f6] text-brand-blue">
                  <Camera className="size-5" />
                </div>
                <span className="text-xs font-bold text-brand-blue">{t('Take photo')}</span>
              </button>

              <button
                type="button"
                onClick={() => videoInputRef.current?.click()}
                disabled={isProcessingPhoto || isAnalyzingAi || photos.length >= 3}
                className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-brand-line bg-white p-5 text-center transition-all hover:bg-brand-paper active:scale-[0.98] cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
              >
                <div className="grid size-10 place-items-center rounded-xl bg-[#e5e9f6] text-brand-blue">
                  <Video className="size-5" />
                </div>
                <span className="text-xs font-bold text-brand-blue">{t('Record video')}</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isProcessingPhoto || isAnalyzingAi || photos.length >= 3}
                className="col-span-2 flex h-12 items-center justify-center gap-2 rounded-2xl border border-dashed border-brand-line bg-white text-xs font-bold text-brand-blue transition-all hover:bg-brand-paper active:scale-[0.99] cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
              >
                <ImageIcon className="size-4" />
                {t('Upload photo or video')}
              </button>
            </div>

            {photoError && <p className="text-[11px] font-semibold text-[#b42318]">{t(photoError)}</p>}
            {aiError && <p className="text-[11px] font-semibold text-brand-warning">{t(aiError)}</p>}

            {/* Added Evidence Grid */}
            <section>
              <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-brand-muted">
                {t('Added ({count} of 3)', { count: photos.length })}{isProcessingPhoto ? ` · ${t('Processing…')}` : ''}
              </h2>
              <div className="flex flex-wrap items-center gap-3">
                {photos.map((photo) => (
                  <div
                    key={photo.id}
                    className="pw-pop-in relative flex size-20 items-center justify-center rounded-2xl border border-brand-line bg-[#e5e9f6] text-brand-blue shadow-xs"
                  >
                    {photo.kind === 'video' ? (
                      <>
                        <video
                          src={photo.previewUrl}
                          muted
                          playsInline
                          preload="metadata"
                          className="size-full rounded-2xl object-cover"
                        />
                        <span className="pointer-events-none absolute inset-0 grid place-items-center rounded-2xl bg-black/25">
                          <Video className="size-5 text-white" />
                        </span>
                      </>
                    ) : (
                      <img
                        src={photo.previewUrl}
                        alt={photo.label || t('Uploaded evidence')}
                        className="size-full rounded-2xl object-cover"
                      />
                    )}

                    {/* Remove Evidence Button */}
                    <button
                      type="button"
                      onClick={() => handleRemovePhoto(photo.id)}
                      className="absolute -right-1.5 -top-1.5 z-10 grid size-5 place-items-center rounded-full border border-brand-line bg-white text-brand-muted shadow-xs hover:bg-red-50 hover:text-red-600"
                      aria-label={photo.label ? t('Remove {label}', { label: photo.label }) : t('Remove attachment')}
                    >
                      <X className="size-3" />
                    </button>
                  </div>
                ))}

                {/* Add Another Slot */}
                {photos.length < 3 && (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isProcessingPhoto}
                    className="grid size-20 place-items-center rounded-2xl border-2 border-dashed border-brand-line text-brand-blue hover:bg-brand-paper cursor-pointer disabled:cursor-wait disabled:opacity-50"
                    aria-label={t('Add photo or video')}
                  >
                    <Plus className="size-6" />
                  </button>
                )}
              </div>
            </section>

            {/* AI auto-fill card (shown once evidence is attached) */}
            {photos.length > 0 && (
              <div className="rounded-2xl border border-brand-yellow/60 bg-brand-yellow/10 p-3.5 shadow-xs">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl bg-brand-yellow text-brand-navy shadow-xs">
                    <Sparkles className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-black text-brand-navy">{t('Auto-fill report details with AI')}</p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-brand-muted">
                      {t('AI will scan your evidence to detect the interruption type, priority, time and location. You can review and edit everything.')}
                    </p>
                    {photos.some((item) => item.kind === 'video') && (
                      <p className="mt-1 text-[11px] font-semibold text-brand-blue">
                        {photos.some((item) => item.kind === 'video' && (item.file?.size || 0) > MAX_INLINE_AI_VIDEO_BYTES)
                          ? t('Videos over 14 MB are scanned via sampled keyframes.')
                          : t('Video clips up to 14 MB are analyzed with full motion and audio.')}
                      </p>
                    )}
                    <button
                      type="button"
                      onClick={handleRunAiAnalysis}
                      disabled={isAnalyzingAi || isProcessingPhoto || cooldownSeconds > 0}
                      className="mt-2.5 inline-flex items-center gap-1.5 rounded-xl bg-brand-navy px-3.5 py-2 text-xs font-black text-white shadow-xs transition-all hover:bg-brand-blue cursor-pointer disabled:cursor-wait disabled:opacity-60"
                    >
                      <Sparkles className={`size-3.5 text-brand-yellow ${isAnalyzingAi ? 'animate-pulse' : ''}`} />
                      <span>
                        {isAnalyzingAi
                          ? t('Analyzing evidence…')
                          : cooldownSeconds > 0
                          ? t('Wait {seconds}s', { seconds: cooldownSeconds })
                          : t('Analyze with AI')}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Irrelevant Media Alert */}
            {isIrrelevantMedia && (
              <div className="flex items-start gap-2.5 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900 shadow-xs">
                <AlertTriangle className="size-4 shrink-0 text-amber-600 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <p className="font-bold">{t('No electrical infrastructure detected')}</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-amber-800">
                    {rejectionReason || t('The uploaded evidence does not appear to show power lines, poles, transformers, or an outage scene. Please upload a clear photo or video of the electrical issue, or report without attachments.')}
                  </p>
                </div>
              </div>
            )}

            {/* AI Error Alert */}
            {aiError && (
              <div className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 p-3 text-xs text-red-900 shadow-xs">
                <AlertTriangle className="size-4 shrink-0 text-red-600 mt-0.5" />
                <span className="text-[11px] leading-relaxed">{t(aiError)}</span>
              </div>
            )}

            {/* Privacy Guidance Box */}
            <div className="flex items-start gap-2.5 rounded-2xl border border-brand-line bg-[#e5e9f6] p-3.5 text-[11px] leading-relaxed text-brand-blue">
              <Info className="size-4 shrink-0 text-brand-blue mt-0.5" />
              <span>
                {t('Show the transformer, lines or your meter if you can. Avoid faces and license plates.')}
              </span>
            </div>
          </div>
        )}

        {/* STEP 2: DETAILS */}
        {step === 2 && (
          <div key="step-2" className="pw-fade-up space-y-5">
            {/* AI result banner */}
            {aiAnalysisResult && (
              <div
                className={`rounded-2xl border p-3 shadow-xs ${
                  aiAnalysisResult.usedFallback
                    ? 'border-amber-200 bg-amber-50'
                    : 'border-brand-blue/30 bg-[#f4f7ff]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-black ${
                      aiAnalysisResult.usedFallback ? 'text-amber-900' : 'text-brand-blue'
                    }`}
                  >
                    <Sparkles
                      className={`size-3.5 ${aiAnalysisResult.usedFallback ? 'text-amber-600' : 'text-[#b88a00]'}`}
                    />
                    {aiAnalysisResult.usedFallback
                      ? t('Offline quick fill — please verify')
                      : t('Filled in by AI — please review')}
                  </span>
                  {!aiAnalysisResult.usedFallback && (
                    <span className="rounded-full bg-brand-blue/10 px-2 py-0.5 text-[10px] font-extrabold text-brand-blue">
                      {t('{percent}% match', { percent: Math.round((aiAnalysisResult.confidence || 0.9) * 100) })}
                    </span>
                  )}
                </div>
                {aiAnalysisResult.usedFallback ? (
                  <p className="mt-1 text-[11px] text-amber-800">
                    {t('AI could not be reached, so fields were pre-filled from basic offline rules.')}
                  </p>
                ) : (
                  aiAnalysisResult.analysisMode && aiAnalysisResult.analysisMode !== 'images' && (
                    <p className="mt-1 text-[11px] font-semibold text-brand-blue">
                      {aiAnalysisResult.analysisMode === 'full_video'
                        ? t('Full video motion and audio analyzed.')
                        : aiAnalysisResult.analysisMode === 'video_keyframes'
                          ? t('Video analyzed from sampled keyframes.')
                          : t('All attached photos and video analyzed.')}
                    </p>
                  )
                )}
                {aiAnalysisResult.skippedUnreadableCount > 0 && (
                  <p className="mt-1 text-[11px] text-amber-800">
                    {t('{count} attachment(s) could not be decoded and were skipped.', {
                      count: aiAnalysisResult.skippedUnreadableCount,
                    })}
                  </p>
                )}
                {aiAnalysisResult.detectedComponents?.length > 0 && (
                  <p className="mt-1 text-[11px] text-brand-muted">
                    {t('Detected:')} {aiAnalysisResult.detectedComponents.join(', ')}
                  </p>
                )}
              </div>
            )}

            {/* Web / stock image notice */}
            {isWebImageDetected && (
              <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-[11px] leading-relaxed text-amber-900">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
                <span>
                  <strong>{t('Possible internet image.')}</strong>{' '}
                  {t('This photo has no camera details. If it is safe, a live photo of the actual damage helps crews verify faster.')}
                </span>
              </div>
            )}

            {/* Location Geofence Warning */}
            {isGeofenceWarning && (
              <div className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 p-3 text-[11px] leading-relaxed text-red-900">
                <MapPinOff className="mt-0.5 size-4 shrink-0 text-red-600" />
                <div>
                  <p className="font-bold">{t('Location discrepancy detected')}</p>
                  <p className="text-red-800">
                    {t('This photo appears to have been taken outside Valencia City bounds. Please confirm your selected barangay and pin.')}
                  </p>
                </div>
              </div>
            )}

            {/* Stale Evidence Warning */}
            {isStalePhoto && (
              <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-[11px] leading-relaxed text-amber-900">
                <Clock className="mt-0.5 size-4 shrink-0 text-amber-600" />
                <div>
                  <p className="font-bold">{t('Stale evidence advisory')}</p>
                  <p className="text-amber-800">
                    {t('This photo was captured over 24 hours ago. Please confirm it reflects the current ongoing outage.')}
                  </p>
                </div>
              </div>
            )}

            {/* AI safety warning */}
            {safetyWarning && (
              <div className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 p-3 text-[11px] font-bold leading-relaxed text-red-900">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-red-600" />
                <span>{safetyWarning}</span>
              </div>
            )}

            {/* Interruption Type */}
            <section>
              <label htmlFor="interruption-type" className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-brand-muted">
                {t('Interruption type')}
              </label>
              <div className="relative">
                <select
                  id="interruption-type"
                  value={outageType}
                  onChange={(e) => setOutageType(e.target.value)}
                  required
                  className="box-border w-full min-w-0 max-w-full appearance-none rounded-2xl border border-brand-line bg-white px-3.5 py-2.5 pr-9 text-xs font-bold text-brand-navy shadow-xs focus:border-brand-blue focus:outline-none cursor-pointer"
                >
                  <option value="" disabled>{t('Select a type')}</option>
                  {outageTypes.map((type) => (
                    <option key={type.id} value={type.id}>{t(type.label)}</option>
                  ))}
                </select>
                <ChevronRight className="pointer-events-none absolute right-3.5 top-1/2 size-4 -translate-y-1/2 rotate-90 text-brand-muted" />
              </div>
              {!outageType && (
                <p className="mt-1.5 text-[11px] text-brand-warning">{t('Choose the type that best matches what happened.')}</p>
              )}
            </section>

            {alreadyReportedMatch && (
              <AlreadyReportedBanner match={alreadyReportedMatch} allowLocationChangeHint />
            )}

            {/* Priority */}
            <section>
              <label htmlFor="report-priority" className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-brand-muted">
                {t('Priority')}
              </label>
              <div className="relative">
                <select
                  id="report-priority"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value)}
                  className="w-full appearance-none rounded-2xl border border-brand-line bg-white px-3.5 py-2.5 text-xs font-bold text-brand-navy shadow-xs focus:border-brand-blue focus:outline-none cursor-pointer"
                >
                  {reportPriorities.map((option) => (
                    <option key={option} value={option}>{t(priorityLabels[option])}</option>
                  ))}
                </select>
                <ChevronRight className="pointer-events-none absolute right-3.5 top-1/2 size-4 -translate-y-1/2 rotate-90 text-brand-muted" />
              </div>
              <p className="mt-1.5 text-[11px] text-brand-muted">{t('High = whole house out; Medium = one room or appliance; Low = minor flicker.')}</p>
            </section>

            {/* Date and Time Noticed */}
            <section>
              <label htmlFor="noticed-at" className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-brand-muted">
                {t('Date and time noticed')}
              </label>
              <input
                id="noticed-at"
                type="datetime-local"
                value={noticedAt}
                max={latestNoticeTime}
                onChange={(e) => {
                  setNoticedAt(e.target.value)
                  setLatestNoticeTime(toDateTimeLocalValue())
                }}
                required
                aria-invalid={Boolean(noticedAt) && !isNoticedAtValid}
                aria-describedby={noticedAt && !isNoticedAtValid ? 'noticed-at-error' : undefined}
                className="box-border w-full min-w-0 max-w-full rounded-2xl border border-brand-line bg-white px-3.5 py-2.5 text-xs font-bold text-brand-navy shadow-xs focus:border-brand-blue focus:outline-none"
              />
              {noticedAt && !isNoticedAtValid && (
                <p id="noticed-at-error" role="alert" className="mt-1.5 text-[11px] text-red-700">
                  {t('Enter the date and time you noticed the outage. It cannot be in the future.')}
                </p>
              )}
            </section>

            {/* Description Textarea */}
            <section>
              <label htmlFor="report-description" className="mb-2 block text-xs font-bold uppercase tracking-wider text-brand-muted">
                {t('Description (Optional)')}
              </label>
              <textarea
                id="report-description"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t('Add details that help the response team')}
                className="w-full rounded-2xl border border-brand-line bg-white p-3.5 text-xs text-brand-ink placeholder:text-brand-muted focus:border-brand-blue focus:outline-none"
              />
            </section>

            {/* Safety Caution Box */}
            <div className="flex items-start gap-2.5 rounded-2xl border border-[#fff1a8] bg-[#fff1a8] p-3.5 text-[11px] leading-relaxed text-[#744210]">
              <AlertTriangle className="size-4 shrink-0 text-[#b45309] mt-0.5" />
              <span>
                {t('Fallen wire or sparks? Keep away from it and call your local emergency number.')}
              </span>
            </div>
          </div>
        )}

        {/* STEP 3: LOCATION */}
        {step === 3 && (
          <div key="step-3" className="pw-fade-up space-y-4">
            {/* Real OpenStreetMap location picker */}
            <div className="relative z-0 h-44 w-full overflow-hidden rounded-2xl border border-brand-line bg-[#e5e9f6] shadow-inner">
              <LocationMap pin={pinPosition} onPick={handlePickPin} mapRef={mapRef} />

              <span className="pointer-events-none absolute left-2 top-2 z-[1000] max-w-[calc(100%-3.5rem)] truncate rounded-full bg-white/95 px-2.5 py-1 text-[10px] font-bold text-brand-navy shadow-sm backdrop-blur-xs">
                {t('Tap the map or drag the pin')}
              </span>

              <button
                ref={expandMapButtonRef}
                type="button"
                onClick={() => setIsMapExpanded(true)}
                aria-label={t('Expand map')}
                className="absolute right-2 top-2 z-[1000] grid size-9 place-items-center rounded-xl border border-brand-line bg-white/95 text-brand-blue shadow-sm backdrop-blur-xs transition-colors hover:bg-white cursor-pointer"
              >
                <Maximize2 className="size-4" />
              </button>
            </div>

            {/* Use My Current Location Button */}
            <button
              type="button"
              onClick={handleUseCurrentLocation}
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
              <p className={`break-words text-[11px] leading-relaxed ${isLocationError ? 'text-brand-warning' : 'text-[#137a48]'}`}>{locationMessage}</p>
            )}

            {/* Pinned Location */}
            <section>
              <label htmlFor="pinned-location" className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-brand-muted">
                {t('Pinned location')}
              </label>
              <input
                id="pinned-location"
                type="text"
                value={pinnedLocation}
                onChange={(e) => setPinnedLocation(e.target.value)}
                placeholder={t('Tap the map to fill this')}
                required
                className="w-full rounded-2xl border border-brand-line bg-white px-3.5 py-2.5 text-xs text-brand-navy shadow-xs placeholder:text-brand-muted focus:border-brand-blue focus:outline-none font-medium"
              />
              {isResolvingLocation && (
                <p className="mt-1.5 text-[11px] text-brand-muted">{t('Finding the address…')}</p>
              )}
            </section>

            {/* Barangay Dropdown */}
            <section>
              <label htmlFor="report-barangay" className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-brand-muted">
                {t('Barangay')}
              </label>
              <div className="relative">
                <select
                  id="report-barangay"
                  value={barangay}
                  onChange={(e) => setBarangay(e.target.value)}
                  required
                  className="box-border w-full min-w-0 max-w-full appearance-none rounded-2xl border border-brand-line bg-white px-3.5 py-2.5 pr-9 text-xs font-bold text-brand-navy shadow-xs focus:border-brand-blue focus:outline-none cursor-pointer"
                >
                  {valenciaBarangays.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
                <ChevronRight className="pointer-events-none absolute right-3.5 top-1/2 size-4 -translate-y-1/2 rotate-90 text-brand-muted" />
              </div>
              <p className="mt-1.5 text-[11px] text-brand-muted">{t('Auto-filled from the pin when it can be matched.')}</p>

              {alreadyReportedMatch ? (
                <div className="pw-fade-up mt-3">
                  <AlreadyReportedBanner match={alreadyReportedMatch} />
                </div>
              ) : activeBarangayReportsCount > 0 && (
                <div className="pw-fade-up mt-3 flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/90 p-3 text-amber-900 shadow-xs">
                  <AlertTriangle className="size-4 shrink-0 text-amber-600 mt-0.5" />
                  <div className="text-xs leading-relaxed">
                    <p className="font-semibold">
                      {t('{count} other report(s) are already logged for Brgy. {barangay}. Utility dispatchers are aware of this area.', {
                        count: activeBarangayReportsCount,
                        barangay,
                      })}
                    </p>
                    <p className="text-[11px] text-amber-700/90 mt-0.5">
                      {t('You can still submit your report if your specific street or issue is different.')}
                    </p>
                  </div>
                </div>
              )}
            </section>

            {/* Street or Landmark Input */}
            <section>
              <label htmlFor="report-landmark" className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-brand-muted">
                {t('Street or landmark')}
              </label>
              <input
                id="report-landmark"
                type="text"
                value={landmark}
                onChange={(e) => setLandmark(e.target.value)}
                placeholder={t('e.g., near the chapel, Purok 3')}
                className="w-full rounded-2xl border border-brand-line bg-white px-3.5 py-2.5 text-xs text-brand-navy shadow-xs placeholder:text-brand-muted focus:border-brand-blue focus:outline-none font-medium"
              />
            </section>

            {/* GPS Accuracy Notice */}
            <div className="flex items-start gap-1.5 text-[11px] text-brand-muted leading-relaxed">
              <Info className="size-3.5 shrink-0 text-brand-muted mt-0.5" />
              <span>
                {t('The pin is approximate. Drag it or tap the map to match the reported spot.')}
              </span>
            </div>
          </div>
        )}

        {/* STEP 4: REVIEW */}
        {step === 4 && (
          <div key="step-4" className="pw-fade-up space-y-4">
            {/* Details Summary Card */}
            <div className="rounded-2xl border border-brand-line bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between border-b border-brand-line pb-2">
                <h3 className="text-sm font-extrabold text-brand-navy">{t('Details')}</h3>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="text-xs font-bold text-brand-blue hover:underline"
                >
                  {t('Edit')}
                </button>
              </div>
              <div className="mt-2.5 space-y-1.5 text-xs">
                <div className="flex justify-between gap-3">
                  <span className="text-brand-muted">{t('Type')}</span>
                  <strong className="text-right text-brand-ink">
                    {outageType
                      ? t(outageTypes.find((type) => type.id === outageType)?.label)
                      : t('Not selected')}
                  </strong>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-brand-muted">{t('Priority')}</span>
                  <strong className="text-right text-brand-ink">{t(priorityLabels[priority] ?? priority)}</strong>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-brand-muted">{t('Noticed')}</span>
                  <strong className="text-right text-brand-ink">{formatNoticedAt(noticedAt, locale)}</strong>
                </div>
                <div className="flex items-start justify-between gap-3">
                  <span className="shrink-0 text-brand-muted">{t('Notes')}</span>
                  <span className="min-w-0 flex-1 break-words text-right font-semibold text-brand-ink">
                    {description || t('No notes added')}
                  </span>
                </div>
              </div>
            </div>

            {/* Location Summary Card */}
            <div className="rounded-2xl border border-brand-line bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between border-b border-brand-line pb-2">
                <h3 className="text-sm font-extrabold text-brand-navy">{t('Location')}</h3>
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="text-xs font-bold text-brand-blue hover:underline"
                >
                  {t('Edit')}
                </button>
              </div>
              <div className="mt-2.5 space-y-1.5 text-xs">
                <div className="flex items-start justify-between gap-3">
                  <span className="shrink-0 text-brand-muted">{t('Barangay')}</span>
                  <strong className="min-w-0 flex-1 break-words text-right text-brand-ink">{barangay}</strong>
                </div>
                <div className="flex items-start justify-between gap-3">
                  <span className="shrink-0 text-brand-muted">{t('Pinned location')}</span>
                  <strong className="min-w-0 flex-1 break-words text-right text-brand-ink">
                    {pinnedLocation || t('Not pinned')}
                  </strong>
                </div>
                <div className="flex items-start justify-between gap-3">
                  <span className="shrink-0 text-brand-muted">{t('Landmark')}</span>
                  <strong className="min-w-0 flex-1 break-words text-right text-brand-ink">
                    {landmark || t('Not provided')}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-brand-muted">{t('Pin')}</span>
                  <strong className="text-brand-ink">
                    {pinSource === 'gps'
                      ? (coordinates?.accuracy
                          ? t('GPS, about {meters} m', { meters: Math.round(coordinates.accuracy) })
                          : t('GPS'))
                      : t('Placed manually')}
                  </strong>
                </div>
              </div>
            </div>

            {isDuplicateBlocked ? (
              <AlreadyReportedBanner
                match={alreadyReportedMatch}
                fallbackReference={blockedExistingReference}
              />
            ) : activeBarangayReportsCount > 0 && (
              <div className="pw-fade-up flex items-start gap-2 rounded-2xl border border-amber-200/80 bg-amber-50/70 p-3 text-amber-900 text-xs shadow-xs">
                <AlertTriangle className="size-4 shrink-0 text-amber-600 mt-0.5" />
                <div className="leading-relaxed">
                  <span className="font-semibold">
                    {t('{count} other report(s) are already logged for Brgy. {barangay}. Utility dispatchers are aware of this area.', {
                      count: activeBarangayReportsCount,
                      barangay,
                    })}
                  </span>
                </div>
              </div>
            )}

            {/* Evidence Summary Card */}
            <div className="rounded-2xl border border-brand-line bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between border-b border-brand-line pb-2">
                <h3 className="flex items-center gap-2 text-sm font-extrabold text-brand-navy">
                  {t('Evidence')}
                  {isWebImageDetected && (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-800">
                      {t('Internet image?')}
                    </span>
                  )}
                </h3>
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="text-xs font-bold text-brand-blue hover:underline"
                >
                  {t('Edit')}
                </button>
              </div>
              <div className="mt-3 flex items-center gap-2">
                <div className="flex items-center gap-1.5">
                  {photos.map((photo) => (
                    <div key={photo.id} className="grid size-9 place-items-center overflow-hidden rounded-xl bg-[#e5e9f6] text-brand-blue">
                      {photo.kind === 'video' ? (
                        <Video className="size-4" aria-hidden="true" />
                      ) : (
                        <img src={photo.previewUrl} alt="" className="size-full object-cover" />
                      )}
                    </div>
                  ))}
                </div>
                <span className="text-xs font-semibold text-brand-muted">
                  {photos.length === 0
                    ? t('No evidence attached')
                    : photos.length === 1
                      ? t('{count} attachment attached', { count: photos.length })
                      : t('{count} attachments attached', { count: photos.length })}
                </span>
              </div>
            </div>

            {/* Confirmation Checkbox */}
            <label className="flex items-start gap-2.5 pt-2 text-xs font-medium text-brand-ink cursor-pointer">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
                className="size-4 rounded border-brand-line text-brand-blue accent-brand-blue mt-0.5 cursor-pointer"
              />
              <span>{t('I confirm this information is accurate to the best of my knowledge.')}</span>
            </label>

            {activeSubmitError && (
              <p className="text-[11px] font-semibold text-[#b42318]">
                {typeof activeSubmitError === 'string'
                  ? t(activeSubmitError)
                  : t(activeSubmitError.key, activeSubmitError.values)}
              </p>
            )}
          </div>
        )}
      </main>

      {/* STICKY FOOTER ACTIONS */}
      <footer className="sticky bottom-0 z-20 border-t border-brand-line bg-white/95 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] backdrop-blur-md">
        <div className="mx-auto flex max-w-md items-center gap-3">
          {/* Back or Cancel Button */}
          <button
            type="button"
            onClick={() => (step > 1 ? setStep(step - 1) : navigateTo('/community'))}
            className="min-h-12 flex-1 rounded-2xl border border-brand-line bg-white py-3 text-sm font-bold text-brand-navy hover:bg-brand-paper active:scale-[0.99] transition-all cursor-pointer"
          >
            {step === 1 ? t('Cancel') : t('Back')}
          </button>

          {/* Next or Submit Button */}
          {step < 4 ? (
            <button
              type="button"
              onClick={() => setStep(step + 1)}
              disabled={
                isProcessingPhoto ||
                isAnalyzingAi ||
                (step === 2 && (!outageType || !isNoticedAtValid)) ||
                (step === 3 && (!pinnedLocation.trim() || Boolean(alreadyReportedMatch)))
              }
              className="min-h-12 flex-1 rounded-2xl bg-brand-blue py-3 text-sm font-bold text-white shadow-xs hover:bg-brand-navy active:scale-[0.99] transition-all cursor-pointer flex items-center justify-center gap-1 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span>{step === 1 && photos.length === 0 ? t('Skip photo') : t('Next')}</span>
              <ChevronRight className="size-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={!confirmed || isSubmitting || isProcessingPhoto || isDuplicateBlocked}
              onClick={handleSubmit}
              className={`min-h-12 flex-1 rounded-2xl py-3 text-sm font-black shadow-xs transition-all cursor-pointer flex items-center justify-center gap-2 ${
                confirmed && !isSubmitting && !isProcessingPhoto && !isDuplicateBlocked
                  ? 'bg-brand-yellow text-brand-navy hover:bg-brand-yellow active:scale-[0.99]'
                  : 'bg-brand-line text-brand-muted cursor-not-allowed'
              }`}
            >
              <Send className="size-3.5 fill-current" />
              <span>
                {isSubmitting ? t('Submitting…') : isDuplicateBlocked ? t('Already reported') : t('Submit report')}
              </span>
            </button>
          )}
        </div>
      </footer>

      {isMapExpanded && (
        <div
          className="fixed inset-0 z-[2000] flex flex-col bg-brand-paper"
          role="dialog"
          aria-modal="true"
          aria-labelledby="expanded-map-title"
        >
          <header className="flex items-center justify-between border-b border-brand-line bg-white px-4 py-3">
            <div>
              <h2 id="expanded-map-title" className="text-sm font-extrabold text-brand-navy">{t('Pick the report location')}</h2>
              <p className="text-[11px] text-brand-muted">{t('Tap the map or drag the pin.')}</p>
            </div>
            <button
              ref={closeMapButtonRef}
              type="button"
              onClick={() => setIsMapExpanded(false)}
              aria-label={t('Close expanded map')}
              className="grid size-9 place-items-center rounded-xl border border-brand-line bg-white text-brand-muted cursor-pointer"
            >
              <X className="size-4.5" />
            </button>
          </header>

          <div className="relative z-0 min-h-0 flex-1">
            <LocationMap pin={pinPosition} onPick={handlePickPin} mapRef={expandedMapRef} expanded />
          </div>

            <div className="space-y-2 border-t border-brand-line bg-white p-4">
              <button
                type="button"
                onClick={handleUseCurrentLocation}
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
                <p className={`break-words text-[11px] leading-relaxed ${isLocationError ? 'text-brand-warning' : 'text-[#137a48]'}`}>{locationMessage}</p>
              )}
            <p className="text-[11px] text-brand-muted">
              {t('Pin: {lat}, {lng}', { lat: pinPosition.lat.toFixed(5), lng: pinPosition.lng.toFixed(5) })}
            </p>
          </div>
        </div>
      )}
    </div>
  )
}

