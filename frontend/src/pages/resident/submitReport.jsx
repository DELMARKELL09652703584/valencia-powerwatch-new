import { Check, ChevronLeft, ChevronRight, Send, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { formatCoordinates, formatDateTime } from '../../lib/formatters'
import {
  addReportOrQueue,
  findMatchingResidentIncident,
  loadActiveResidentReports,
  loadPublicOutages,
} from '../../lib/reports'
import { useLanguage } from '../../lib/i18n'
import { formatErrorMessage, formatLocationError } from '../../lib/errors'
import { navigateTo } from '../../lib/offlineSession'
import { OfflineSyncBanner } from '../../components/common/OfflineSyncBanner'
import { SubmitReportSuccess } from '../../components/resident/submitReportSuccess'
import { analyzeEvidenceWithAI, getAiCooldownRemaining } from '../../lib/evidenceAiAnalyzer'
import {
  VERIFIED_PLACE_RADIUS_METERS,
  composeConfirmedPinnedLocation,
  distanceMetersBetween,
  findBarangayBoundaryMatch,
  findDirectoryPlaceMatch,
  findNearestBarangay,
  findNearestVerifiedPlace,
  findVerifiedPlaceMatch,
  resolveBarangayCenter,
  resolveBarangayName,
  resolveLocationFromCoordinates,
  searchValenciaLocation,
} from '../../lib/geo'
import {
  DEFAULT_PIN,
  outageTypes,
  MAX_VIDEO_BYTES,
  classifyEvidenceFile,
  toDateTimeLocalValue,
} from '../../components/resident/submit/evidenceUtils'
import { ExpandedLocationModal } from '../../components/resident/submit/SubmitLocationMap'
import {
  SubmitDetailsStep,
  SubmitEvidenceStep,
  SubmitLocationStep,
  SubmitReviewStep,
} from '../../components/resident/submit/SubmitReportSteps'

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
  const [issueTags, setIssueTags] = useState([])
  const [outageType, setOutageType] = useState(() => {
    const typeParam = new URLSearchParams(window.location.search).get('type') || ''
    return outageTypes.some((item) => item.id === typeParam) ? typeParam : ''
  })
  const [priority, setPriority] = useState('medium')
  const [noticedAt, setNoticedAt] = useState(() => toDateTimeLocalValue())
  const [latestNoticeTime, setLatestNoticeTime] = useState(() => toDateTimeLocalValue())
  const isNoticedAtValid = Date.parse(noticedAt) <= Date.parse(latestNoticeTime)
  const [description, setDescription] = useState('')

  const [barangay, setBarangay] = useState(() =>
    resolveBarangayName(new URLSearchParams(window.location.search).get('barangay'), 'Guinoyuran'),
  )
  const [purok, setPurok] = useState('')
  const [purokStatus, setPurokStatus] = useState('')
  const [landmark, setLandmark] = useState('')
  const [pinnedLocation, setPinnedLocation] = useState('')
  const [isResolvingLocation, setIsResolvingLocation] = useState(false)
  const [isSearchingPlace, setIsSearchingPlace] = useState(false)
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
  const [basemap, setBasemap] = useState('street')
  const [savedGpsFix, setSavedGpsFix] = useState(null)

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
  const placeSearchControllerRef = useRef(null)
  const gpsWatchIdRef = useRef(null)
  const gpsWatchTimerRef = useRef(null)
  const hasExplicitPinRef = useRef(false)
  const purokDirtyRef = useRef(false)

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

  const clearGpsWatch = () => {
    clearTimeout(gpsWatchTimerRef.current)
    gpsWatchTimerRef.current = null
    if (gpsWatchIdRef.current !== null && navigator.geolocation?.clearWatch) {
      navigator.geolocation.clearWatch(gpsWatchIdRef.current)
      gpsWatchIdRef.current = null
    }
  }

  useEffect(() => () => {
    clearTimeout(geocodeTimerRef.current)
    geocodeControllerRef.current?.abort()
    placeSearchControllerRef.current?.abort()
    clearGpsWatch()
  }, [])

  // Auto-fill verified barangay and purok from the pin without guessing neighboring puroks.
  const resolvePinnedLocation = (lat, lng, gpsAccuracy = null) => {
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
        const resolved = resolveLocationFromCoordinates({
          lat,
          lng,
          data,
          accuracy: gpsAccuracy,
          fallbackBarangay: barangay,
        })
        if (resolved.barangay) setBarangay(resolved.barangay)
        if (resolved.pinnedAddress) setPinnedLocation(resolved.pinnedAddress)

        if (!purokDirtyRef.current) {
          if (resolved.purokVerified) {
            setPurok(resolved.purok)
            setPurokStatus('verified')
          } else {
            setPurok('')
            setPurokStatus(resolved.isCoarseGps ? 'coarse_gps' : 'unverified')
          }
        }
      } catch (error) {
        if (error.name !== 'AbortError') {
          // Offline or lookup failure: preserve user's selected barangay cleanly and check only local verified places.
          if (!purokDirtyRef.current) {
            setPurokStatus('unverified')
          }
        }
      } finally {
        if (!controller.signal.aborted) setIsResolvingLocation(false)
      }
    }, 350)
  }

  const applyGpsFix = ({ coords, timestamp }, { fromFallback = false } = {}) => {
    const nextPin = { lat: coords.latitude, lng: coords.longitude }
    const accuracyMeters = Number.isFinite(Number(coords.accuracy)) ? Number(coords.accuracy) : null
    hasExplicitPinRef.current = true
    setIsLocating(false)
    setGpsUpdatedAt(timestamp || Date.now())
    setGpsClockMs(Date.now())
    setGpsErrorState('')
    setSavedGpsFix(null)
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
    resolvePinnedLocation(nextPin.lat, nextPin.lng, accuracyMeters)
    setLocationMessage(
      fromFallback || (accuracyMeters !== null && accuracyMeters > 150)
        ? t('Low GPS precision (±{meters} m). Adjust the pin on the map and confirm your Barangay and Purok below.', {
            meters: Math.round(accuracyMeters ?? 0),
          })
        : t('GPS location captured (±{meters} m). Confirm your Purok / Sitio and drag the pin if needed.', {
            meters: Math.round(accuracyMeters ?? 0),
          }),
    )
  }

  // Handle Current Location (high-accuracy GPS with short satellite refinement when initial fix is coarse, falling back indoors).
  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      setIsLocationError(true)
      setGpsErrorState('unavailable')
      setLocationMessage(t('Location is not available on this device. Place the pin on the map instead.'))
      return
    }

    clearGpsWatch()
    setIsLocating(true)
    setGpsErrorState('')
    setLocationMessage('')
    setIsLocationError(false)

    navigator.geolocation.getCurrentPosition(
      (position) => {
        applyGpsFix(position)
        let bestAccuracy = Number(position.coords?.accuracy ?? Infinity)
        // Indoors or on cold GNSS start, Chrome often emits an initial coarse fused estimate (>25m);
        // briefly listen on watchPosition so a tighter satellite lock replaces it automatically.
        if (bestAccuracy > 25 && typeof navigator.geolocation.watchPosition === 'function') {
          const watchId = navigator.geolocation.watchPosition(
            (refined) => {
              const acc = Number(refined.coords?.accuracy ?? Infinity)
              if (acc < bestAccuracy - 3) {
                bestAccuracy = acc
                applyGpsFix(refined)
                if (acc <= 20) clearGpsWatch()
              }
            },
            () => clearGpsWatch(),
            { enableHighAccuracy: true, timeout: 4000, maximumAge: 0 },
          )
          gpsWatchIdRef.current = watchId
          gpsWatchTimerRef.current = setTimeout(clearGpsWatch, 3500)
        }
      },
      (error) => {
        if (error.code !== error.PERMISSION_DENIED) {
          navigator.geolocation.getCurrentPosition(
            (fallbackPosition) => applyGpsFix(fallbackPosition, { fromFallback: true }),
            (fallbackError) => {
              setIsLocating(false)
              setIsLocationError(true)
              setGpsErrorState(fallbackError.code === fallbackError.PERMISSION_DENIED ? 'denied' : 'unavailable')
              setLocationMessage(t(locationErrorMessage(fallbackError)))
            },
            { enableHighAccuracy: false, timeout: 10000, maximumAge: 15000 },
          )
          return
        }
        setIsLocating(false)
        setIsLocationError(true)
        setGpsErrorState('denied')
        setLocationMessage(t(locationErrorMessage(error)))
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 },
    )
  }

  const handlePickPin = (lat, lng, source = 'manual') => {
    clearGpsWatch()
    hasExplicitPinRef.current = true
    clearTimeout(geocodeTimerRef.current)
    placeSearchControllerRef.current?.abort()
    setPinPosition({ lat, lng })
    setCoordinates({ latitude: lat, longitude: lng, accuracy: null })
    setPinSource(source)
    if (source !== 'gps') {
      setGpsUpdatedAt(null)
      setGpsErrorState('')
      setSavedGpsFix(null)
    }
    setLocationMessage('')
    setIsLocationError(false)
    mapRef.current?.panTo([lat, lng])
    resolvePinnedLocation(lat, lng)
  }

  const handleLocatePlace = async (rawQuery) => {
    clearGpsWatch()
    const query = String(rawQuery ?? pinnedLocation ?? '').trim() || barangay
    placeSearchControllerRef.current?.abort()
    const controller = new AbortController()
    placeSearchControllerRef.current = controller

    setIsSearchingPlace(true)
    setLocationMessage('')
    setIsLocationError(false)

    try {
      const result = await searchValenciaLocation(query, {
        fallbackBarangay: barangay,
        signal: controller.signal,
      })
      if (controller.signal.aborted) return

      hasExplicitPinRef.current = true
      clearTimeout(geocodeTimerRef.current)
      geocodeControllerRef.current?.abort()
      setIsResolvingLocation(false)

      const nextPin = { lat: result.lat, lng: result.lng }
      const zoomLevel = result.exact ? 16 : 15
      setPinPosition(nextPin)
      setCoordinates({ latitude: result.lat, longitude: result.lng, accuracy: null })
      setPinSource('manual')
      setGpsUpdatedAt(null)
      setGpsErrorState('')
      setSavedGpsFix(null)
      setPinnedLocation(result.label)
      if (result.barangay) setBarangay(result.barangay)
      if (result.purok) {
        purokDirtyRef.current = true
        setPurok(result.purok)
        setPurokStatus(result.purokVerified ? 'verified' : 'manual')
      } else if (!purokDirtyRef.current) {
        setPurok('')
        setPurokStatus('unverified')
      }

      mapRef.current?.flyTo([nextPin.lat, nextPin.lng], zoomLevel)
      expandedMapRef.current?.flyTo([nextPin.lat, nextPin.lng], zoomLevel)

      setLocationMessage(
        result.exact
          ? t('Located {place}. Drag the pin if you need to fine-tune the exact spot.', { place: result.label })
          : t('Centered on Brgy. {barangay}. Tap or drag the map pin to mark the exact purok or house.', {
              barangay: result.barangay,
            }),
      )
    } catch (error) {
      if (error?.name !== 'AbortError') {
        setIsLocationError(true)
        setLocationMessage(t('Could not search that place right now. Tap the map to place your pin instead.'))
      }
    } finally {
      if (!controller.signal.aborted) setIsSearchingPlace(false)
    }
  }

  const isPinInBarangay = (lat, lng, targetBarangay) => {
    if (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng)) || !targetBarangay) return false
    const boundary = findBarangayBoundaryMatch(lat, lng)
    if (boundary) return boundary === targetBarangay
    const nearby = findNearestVerifiedPlace(lat, lng, VERIFIED_PLACE_RADIUS_METERS)
    if (nearby) return nearby.barangay === targetBarangay
    return findNearestBarangay(lat, lng) === targetBarangay
  }

  const handleSelectBarangay = (nextBarangay) => {
    clearGpsWatch()
    const previousBarangay = barangay
    setBarangay(nextBarangay)
    if (previousBarangay && previousBarangay !== nextBarangay && purok) {
      const currentPurokInNext =
        findVerifiedPlaceMatch(`${purok}, ${nextBarangay}`, nextBarangay)?.barangay === nextBarangay ||
        findDirectoryPlaceMatch(purok, nextBarangay)?.barangay === nextBarangay
      if (!currentPurokInNext) {
        purokDirtyRef.current = false
        setPurok('')
        setPurokStatus('unverified')
      }
    } else if (!purokDirtyRef.current) {
      setPurok('')
      setPurokStatus('unverified')
    }
    const center = resolveBarangayCenter(nextBarangay)
    if (!center) return

    const pinAlreadyInTarget = isPinInBarangay(pinPosition.lat, pinPosition.lng, center.name)
    const gpsDistanceToTarget =
      pinSource === 'gps' && coordinates
        ? Math.round(distanceMetersBetween(coordinates.latitude, coordinates.longitude, center.lat, center.lng))
        : null
    const shouldMoveDistantGps =
      pinSource === 'gps' && !pinAlreadyInTarget && gpsDistanceToTarget !== null && gpsDistanceToTarget > 8000

    if ((pinSource !== 'gps' && (!hasExplicitPinRef.current || !pinAlreadyInTarget)) || shouldMoveDistantGps) {
      if (shouldMoveDistantGps) {
        setSavedGpsFix({ coords: coordinates, timestamp: gpsUpdatedAt })
      } else {
        setSavedGpsFix(null)
      }
      const nextPin = { lat: center.lat, lng: center.lng }
      setPinPosition(nextPin)
      setCoordinates({ latitude: center.lat, longitude: center.lng, accuracy: null })
      setPinSource('manual')
      setGpsUpdatedAt(null)
      setGpsErrorState('')
      setPinnedLocation(t('Brgy. {barangay}, Valencia City', { barangay: center.name }))
      mapRef.current?.flyTo([nextPin.lat, nextPin.lng], 14)
      expandedMapRef.current?.flyTo([nextPin.lat, nextPin.lng], 14)
      setIsLocationError(false)
      setLocationMessage(
        t('Centered on Brgy. {barangay}. Tap or drag the map pin to mark the exact purok or house.', {
          barangay: center.name,
        }),
      )
    } else if (previousBarangay && previousBarangay !== nextBarangay) {
      const updated = composeConfirmedPinnedLocation(purok, `Brgy. ${center.name}, Valencia City`, center.name)
      if (updated) setPinnedLocation(updated)
    }
  }

  const handleChangePurok = (nextValue) => {
    setPurok(nextValue)
    if (String(nextValue || '').trim()) {
      purokDirtyRef.current = true
      setPurokStatus('manual')
    } else {
      purokDirtyRef.current = false
      setPurokStatus('unverified')
    }
  }

  const handleSelectVerifiedPlaceChip = (place) => {
    if (!place) return
    clearGpsWatch()
    hasExplicitPinRef.current = true
    clearTimeout(geocodeTimerRef.current)
    geocodeControllerRef.current?.abort()
    placeSearchControllerRef.current?.abort()
    setIsResolvingLocation(false)

    purokDirtyRef.current = true
    setBarangay(place.barangay)
    setPurok(place.label)
    setPurokStatus('verified')

    const formatted = `${place.label}, Brgy. ${place.barangay}, Valencia City`
    setIsLocationError(false)

    const distanceToPlaceMeters =
      coordinates && Number.isFinite(Number(coordinates.latitude)) && Number.isFinite(Number(coordinates.longitude))
        ? Math.round(distanceMetersBetween(coordinates.latitude, coordinates.longitude, place.lat, place.lng))
        : null
    const isAlreadyInsidePlace =
      distanceToPlaceMeters !== null && distanceToPlaceMeters <= VERIFIED_PLACE_RADIUS_METERS

    // Preserve captured house GPS coordinates ONLY when the GPS pin is already inside/near that
    // verified place (<=450m). If the GPS pin is far away (e.g. indoor Wi-Fi/cell drift >450m),
    // move the pin onto the selected area and keep a 1-tap option to restore the GPS fix.
    if (pinSource === 'gps' && coordinates && isAlreadyInsidePlace) {
      setSavedGpsFix(null)
      setPinnedLocation(composeConfirmedPinnedLocation(place.label, pinnedLocation, place.barangay) || formatted)
      setLocationMessage(
        t('Confirmed {purok} at your captured GPS pin. Drag the pin if you need to fine-tune.', {
          purok: place.label,
        }),
      )
      return
    }

    const hadDistantGps = pinSource === 'gps' && coordinates
    if (hadDistantGps) {
      setSavedGpsFix({ coords: coordinates, timestamp: gpsUpdatedAt })
    } else {
      setSavedGpsFix(null)
    }

    const nextPin = { lat: place.lat, lng: place.lng }
    setPinPosition(nextPin)
    setCoordinates({ latitude: place.lat, longitude: place.lng, accuracy: null })
    setPinSource('manual')
    setGpsUpdatedAt(null)
    setGpsErrorState('')
    setPinnedLocation(formatted)
    mapRef.current?.flyTo([place.lat, place.lng], 16)
    expandedMapRef.current?.flyTo([place.lat, place.lng], 16)
    setLocationMessage(
      hadDistantGps && distanceToPlaceMeters !== null
        ? t('Moved pin to {place} ({meters} m from your GPS fix). Drag the pin to your exact spot.', {
            place: formatted,
            meters: distanceToPlaceMeters,
          })
        : t('Located {place}. Drag the pin if you need to fine-tune the exact spot.', { place: formatted }),
    )
  }

  const handleRestoreSavedGpsPin = () => {
    if (!savedGpsFix?.coords) return
    const { coords, timestamp } = savedGpsFix
    const nextPin = { lat: coords.latitude, lng: coords.longitude }
    hasExplicitPinRef.current = true
    setPinPosition(nextPin)
    setCoordinates(coords)
    setPinSource('gps')
    setGpsUpdatedAt(timestamp || Date.now())
    setGpsClockMs(Date.now())
    setGpsErrorState('')
    setSavedGpsFix(null)
    setIsLocationError(false)
    mapRef.current?.flyTo([nextPin.lat, nextPin.lng], 16)
    expandedMapRef.current?.flyTo([nextPin.lat, nextPin.lng], 16)
    if (purok) {
      const updated = composeConfirmedPinnedLocation(purok, `Brgy. ${barangay}, Valencia City`, barangay)
      if (updated) setPinnedLocation(updated)
      setLocationMessage(
        t('Confirmed {purok} at your captured GPS pin. Drag the pin if you need to fine-tune.', {
          purok,
        }),
      )
    } else {
      resolvePinnedLocation(nextPin.lat, nextPin.lng, coords.accuracy)
    }
  }

  const handleSelectDirectoryPurok = (label) => {
    const cleanLabel = String(label || '').trim()
    if (!cleanLabel) return

    // If this recorded area also has a verified OSM coordinate inside the current barangay,
    // use the verified handler (which snaps the map pin when GPS is absent or outside 450m).
    const verifiedMatch = findVerifiedPlaceMatch(`${cleanLabel}, ${barangay}`, barangay)
    if (verifiedMatch && verifiedMatch.barangay === barangay) {
      handleSelectVerifiedPlaceChip(verifiedMatch)
      return
    }

    purokDirtyRef.current = true
    setPurok(cleanLabel)
    setPurokStatus('manual')
    const center = resolveBarangayCenter(barangay)
    const pinAlreadyInBarangay = isPinInBarangay(pinPosition.lat, pinPosition.lng, barangay)
    const distantGpsMeters =
      pinSource === 'gps' && coordinates && center
        ? Math.round(distanceMetersBetween(coordinates.latitude, coordinates.longitude, center.lat, center.lng))
        : null
    const moveDistantGpsToBarangay =
      pinSource === 'gps' && !pinAlreadyInBarangay && distantGpsMeters !== null && distantGpsMeters > 8000

    let keepGpsPin = pinSource === 'gps' && Boolean(coordinates) && !moveDistantGpsToBarangay
    if (center && ((pinSource !== 'gps' && (!hasExplicitPinRef.current || !coordinates || !pinAlreadyInBarangay)) || moveDistantGpsToBarangay)) {
      if (moveDistantGpsToBarangay) {
        setSavedGpsFix({ coords: coordinates, timestamp: gpsUpdatedAt })
      } else {
        setSavedGpsFix(null)
      }
      hasExplicitPinRef.current = true
      setPinPosition({ lat: center.lat, lng: center.lng })
      setCoordinates({ latitude: center.lat, longitude: center.lng, accuracy: null })
      setPinSource('manual')
      setGpsUpdatedAt(null)
      setGpsErrorState('')
      mapRef.current?.flyTo([center.lat, center.lng], 14)
      expandedMapRef.current?.flyTo([center.lat, center.lng], 14)
      keepGpsPin = false
    }

    const updatedPinned = composeConfirmedPinnedLocation(cleanLabel, pinnedLocation, barangay)
    if (updatedPinned) setPinnedLocation(updatedPinned)
    setIsLocationError(false)
    setLocationMessage(
      keepGpsPin
        ? t('Confirmed {purok} at your captured GPS pin. Drag the pin if you need to fine-tune.', {
            purok: cleanLabel,
          })
        : t('Selected {purok} in Brgy. {barangay}. Tap or drag the map pin to mark the exact house.', {
            purok: cleanLabel,
            barangay,
          }),
    )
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
    if (!confirmed || !isNoticedAtValid || isSubmitting || isProcessingPhoto) return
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
        issueTags,
        priority,
        submittedAt: now.toISOString(),
        startedTime: formatDateTime(noticedAt, { locale, fallback: noticedAt }),
        notes: description.trim(),
        barangay,
        landmark: landmark.trim(),
        pinnedLocation: composeConfirmedPinnedLocation(purok, pinnedLocation, barangay) || pinnedLocation.trim(),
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
      setSubmitError({
        key: formatErrorMessage(error, 'We could not save this report. Check your connection and try again.'),
        signature: submissionSignature,
      })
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
      <header className="sticky top-0 z-20 border-b border-brand-line/90 bg-white/95 px-3.5 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)] backdrop-blur-lg sm:px-4">
        <div className="mx-auto flex max-w-md items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => (step > 1 ? setStep(step - 1) : navigateTo('/community'))}
            className="pw-interactive grid size-9 shrink-0 place-items-center rounded-xl border border-brand-line/80 bg-white text-brand-navy hover:bg-brand-paper cursor-pointer"
            aria-label={t('Back')}
          >
            <ChevronLeft className="size-4.5" aria-hidden="true" />
          </button>

          <div className="min-w-0 text-center">
            <h1 className="truncate text-[15px] font-bold tracking-tight text-brand-navy">
              {t('Report an interruption')}
            </h1>
            <p className="text-[11px] font-semibold text-brand-muted">
              {t('Step {step} of 4 · {title}', { step, title: t(stepTitles[step]) })}
            </p>
          </div>

          <a
            href="/community"
            className="pw-interactive grid size-9 shrink-0 place-items-center rounded-xl border border-brand-line/80 bg-white text-brand-muted hover:bg-brand-paper hover:text-brand-navy"
            aria-label={t('Close')}
          >
            <X className="size-4.5" aria-hidden="true" />
          </a>
        </div>

        {/* STEPPER PROGRESS BAR */}
        <div className="mx-auto max-w-md px-2 pt-3 pb-0.5">
          <div className="relative grid grid-cols-4 items-start">
            <div className="absolute left-[12.5%] right-[12.5%] top-3.5 h-[3px] overflow-hidden rounded-full bg-brand-line/80">
              <div
                className="h-full rounded-full bg-brand-blue transition-all duration-300 ease-out"
                style={{ width: `${((step - 1) / 3) * 100}%` }}
              />
            </div>

            {[1, 2, 3, 4].map((s) => {
              const isActive = step === s
              const isDone = step > s
              const circle = (
                <span
                  className={`relative z-10 grid size-7 place-items-center rounded-full text-xs font-bold transition-all duration-200 ease-out ${
                    isActive
                      ? 'scale-105 bg-brand-yellow text-brand-navy ring-4 ring-brand-yellow/25 shadow-xs font-extrabold'
                      : isDone
                      ? 'bg-brand-blue text-white shadow-2xs'
                      : 'border-2 border-brand-line bg-white text-brand-muted'
                  }`}
                >
                  {isDone ? <Check className="size-3.5 stroke-[3]" aria-hidden="true" /> : s}
                </span>
              )

              return isDone ? (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStep(s)}
                  className="flex flex-col items-center cursor-pointer focus-visible:outline-2 focus-visible:outline-brand-blue rounded-lg"
                >
                  {circle}
                  <span className="mt-1.5 text-[11px] font-bold text-brand-blue">
                    {t(stepTitles[s])}
                  </span>
                </button>
              ) : (
                <div
                  key={s}
                  aria-current={isActive ? 'step' : undefined}
                  className="flex flex-col items-center"
                >
                  {circle}
                  <span
                    className={`mt-1.5 text-[11px] ${
                      isActive ? 'font-bold text-brand-navy' : 'font-semibold text-brand-muted'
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

        {step === 1 && (
          <SubmitEvidenceStep
            photos={photos}
            isProcessingPhoto={isProcessingPhoto}
            isAnalyzingAi={isAnalyzingAi}
            photoError={photoError}
            aiError={aiError}
            cooldownSeconds={cooldownSeconds}
            isIrrelevantMedia={isIrrelevantMedia}
            rejectionReason={rejectionReason}
            cameraInputRef={cameraInputRef}
            videoInputRef={videoInputRef}
            fileInputRef={fileInputRef}
            onRemovePhoto={handleRemovePhoto}
            onRunAiAnalysis={handleRunAiAnalysis}
          />
        )}

        {step === 2 && (
          <SubmitDetailsStep
            aiAnalysisResult={aiAnalysisResult}
            isWebImageDetected={isWebImageDetected}
            isGeofenceWarning={isGeofenceWarning}
            isStalePhoto={isStalePhoto}
            safetyWarning={safetyWarning}
            outageType={outageType}
            setOutageType={setOutageType}
            issueTags={issueTags}
            setIssueTags={setIssueTags}
            alreadyReportedMatch={alreadyReportedMatch}
            priority={priority}
            setPriority={setPriority}
            noticedAt={noticedAt}
            setNoticedAt={setNoticedAt}
            latestNoticeTime={latestNoticeTime}
            setLatestNoticeTime={setLatestNoticeTime}
            isNoticedAtValid={isNoticedAtValid}
            description={description}
            setDescription={setDescription}
          />
        )}

        {step === 3 && (
          <SubmitLocationStep
            pinPosition={pinPosition}
            mapRef={mapRef}
            expandMapButtonRef={expandMapButtonRef}
            basemap={basemap}
            onToggleBasemap={() => setBasemap((b) => (b === 'street' ? 'satellite' : 'street'))}
            onPickPin={handlePickPin}
            onExpandMap={() => setIsMapExpanded(true)}
            onUseCurrentLocation={handleUseCurrentLocation}
            isLocating={isLocating}
            pinSource={pinSource}
            coordinates={coordinates}
            gpsUpdatedAt={gpsUpdatedAt}
            gpsErrorState={gpsErrorState}
            gpsClockMs={gpsClockMs}
            locationMessage={locationMessage}
            isLocationError={isLocationError}
            canRestoreGpsPin={Boolean(savedGpsFix?.coords)}
            onRestoreSavedGpsPin={handleRestoreSavedGpsPin}
            pinnedLocation={pinnedLocation}
            setPinnedLocation={setPinnedLocation}
            isResolvingLocation={isResolvingLocation}
            isSearchingPlace={isSearchingPlace}
            onLocatePlace={handleLocatePlace}
            barangay={barangay}
            onSelectBarangay={handleSelectBarangay}
            purok={purok}
            purokStatus={purokStatus}
            onChangePurok={handleChangePurok}
            onSelectVerifiedPlace={handleSelectVerifiedPlaceChip}
            onSelectDirectoryPurok={handleSelectDirectoryPurok}
            alreadyReportedMatch={alreadyReportedMatch}
            activeBarangayReportsCount={activeBarangayReportsCount}
            landmark={landmark}
            setLandmark={setLandmark}
          />
        )}

        {step === 4 && (
          <SubmitReviewStep
            outageType={outageType}
            issueTags={issueTags}
            priority={priority}
            noticedAt={noticedAt}
            description={description}
            barangay={barangay}
            purok={purok}
            pinnedLocation={composeConfirmedPinnedLocation(purok, pinnedLocation, barangay) || pinnedLocation}
            landmark={landmark}
            pinSource={pinSource}
            coordinates={coordinates}
            alreadyReportedMatch={alreadyReportedMatch}
            activeBarangayReportsCount={activeBarangayReportsCount}
            photos={photos}
            isWebImageDetected={isWebImageDetected}
            confirmed={confirmed}
            setConfirmed={setConfirmed}
            activeSubmitError={activeSubmitError}
            onEditStep={setStep}
          />
        )}
      </main>

      {/* STICKY FOOTER ACTIONS */}
      <footer className="sticky bottom-0 z-20 border-t border-brand-line/90 bg-white/95 px-4 pt-3 pb-[calc(0.8rem+env(safe-area-inset-bottom,0px))] shadow-[0_-6px_24px_rgba(20,38,92,0.06)] backdrop-blur-lg">
        <div className="mx-auto flex max-w-md items-center gap-2.5">
          <button
            type="button"
            onClick={() => (step > 1 ? setStep(step - 1) : navigateTo('/community'))}
            className="pw-interactive min-h-12 flex-[0.42] rounded-2xl border border-brand-line bg-white px-4 py-3 text-sm font-bold text-brand-navy hover:bg-brand-paper cursor-pointer"
          >
            {step === 1 ? t('Cancel') : t('Back')}
          </button>

          {step < 4 ? (
            <button
              type="button"
              onClick={() => setStep(step + 1)}
              disabled={
                isProcessingPhoto ||
                isAnalyzingAi ||
                (step === 2 && (!outageType || !isNoticedAtValid)) ||
                (step === 3 && (!pinnedLocation.trim()))
              }
              className="pw-interactive min-h-12 flex-[0.58] rounded-2xl bg-brand-blue px-4 py-3 text-sm font-bold text-white shadow-[0_6px_16px_-4px_rgba(36,68,154,0.34)] hover:bg-brand-navy cursor-pointer flex items-center justify-center gap-1.5 disabled:cursor-not-allowed disabled:opacity-55 disabled:shadow-none"
            >
              <span>{step === 1 && photos.length === 0 ? t('Skip photo') : t('Next')}</span>
              <ChevronRight className="size-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              disabled={!confirmed || isSubmitting || isProcessingPhoto}
              onClick={handleSubmit}
              className={`pw-interactive min-h-12 flex-[0.58] rounded-2xl px-4 py-3 text-sm font-extrabold transition-all cursor-pointer flex items-center justify-center gap-2 ${
                confirmed && !isSubmitting && !isProcessingPhoto
                  ? 'bg-brand-yellow text-brand-navy shadow-[0_6px_18px_-4px_rgba(234,179,8,0.45)] hover:bg-[#f2c800]'
                  : 'bg-brand-line text-brand-muted cursor-not-allowed'
              }`}
            >
              <Send className="size-3.5 fill-current" aria-hidden="true" />
              <span>
                {isSubmitting ? t('Submitting…') : t('Submit report')}
              </span>
            </button>
          )}
        </div>
      </footer>

      {isMapExpanded && (
        <ExpandedLocationModal
          pinPosition={pinPosition}
          expandedMapRef={expandedMapRef}
          closeMapButtonRef={closeMapButtonRef}
          basemap={basemap}
          onToggleBasemap={() => setBasemap((b) => (b === 'street' ? 'satellite' : 'street'))}
          onPickPin={handlePickPin}
          onClose={() => setIsMapExpanded(false)}
          onUseCurrentLocation={handleUseCurrentLocation}
          isLocating={isLocating}
          pinSource={pinSource}
          coordinates={coordinates}
          gpsUpdatedAt={gpsUpdatedAt}
          gpsErrorState={gpsErrorState}
          gpsClockMs={gpsClockMs}
          locationMessage={locationMessage}
          isLocationError={isLocationError}
          canRestoreGpsPin={Boolean(savedGpsFix?.coords)}
          onRestoreSavedGpsPin={handleRestoreSavedGpsPin}
          pinnedLocation={pinnedLocation}
          setPinnedLocation={setPinnedLocation}
          onLocatePlace={handleLocatePlace}
          isSearchingPlace={isSearchingPlace}
          barangay={barangay}
          purok={purok}
          purokStatus={purokStatus}
        />
      )}
    </div>
  )
}
