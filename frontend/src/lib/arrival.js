import { distanceMeters } from './routing.js'

export const ARRIVAL_RADIUS_METERS = 150
export const MAX_GPS_ACCURACY_METERS = 50

// A fresh browser fix supports the confirmation; it is not tamper-proof proof.
export function validateArrivalPosition(position, destination) {
  const { latitude, longitude, accuracy } = position.coords
  if (!Number.isFinite(position.timestamp) || Math.abs(Date.now() - position.timestamp) > 30000) {
    throw new Error('Your GPS location is out of date. Try again.')
  }
  if (![latitude, longitude, accuracy, ...destination].every(Number.isFinite) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180 || Math.abs(destination[0]) > 90 || Math.abs(destination[1]) > 180 || accuracy < 0 || accuracy > MAX_GPS_ACCURACY_METERS) {
    throw new Error('A current GPS fix with accuracy of 50 metres or better is required.')
  }
  if (distanceMeters([latitude, longitude], destination) + accuracy > ARRIVAL_RADIUS_METERS) {
    throw new Error('Move closer to the reported pin before confirming arrival.')
  }
  return { latitude, longitude, accuracy }
}

/** Send pre-validated GPS arrival coordinates to Supabase RPC. */
export async function submitArrivalCoords(client, reportId, coords) {
  const { data, error } = await client.rpc('confirm_report_arrival', {
    p_reference: reportId,
    p_latitude: coords.latitude,
    p_longitude: coords.longitude,
    p_accuracy: coords.accuracy,
  })
  if (error) {
    if (error.code === 'PGRST202' || error.code === '42883') {
      throw new Error('Arrival confirmation is not set up yet. Contact the administrator.')
    }
    throw error
  }
  if (!data) throw new Error('Arrival confirmation could not be saved.')
  return data
}

export async function confirmArrival(client, reportId, position, destination) {
  const coords = validateArrivalPosition(position, destination)
  return submitArrivalCoords(client, reportId, coords)
}
