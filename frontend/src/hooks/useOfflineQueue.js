import { useSyncExternalStore } from 'react'
import { getOfflineQueueState, subscribeToOfflineQueue } from '../lib/offlineQueue'

export function useOfflineQueue() {
  return useSyncExternalStore(subscribeToOfflineQueue, getOfflineQueueState)
}
