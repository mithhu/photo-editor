import { useEffect, useState, useSyncExternalStore } from 'react'
import { getFaceToolsStatus, subscribeToFaceTools, type FaceToolsStatus } from '../utils/faceMesh'

export function useFaceToolsStatus(): FaceToolsStatus {
  return useSyncExternalStore(subscribeToFaceTools, getFaceToolsStatus)
}

/** Counts how often the face model came back after failing. Use it as an effect dependency to redo what was missed. */
export function useFaceToolsRecovery(): number {
  const status = useFaceToolsStatus()
  const [failed, setFailed] = useState<boolean>(false)
  const [recoveries, setRecoveries] = useState<number>(0)
  useEffect(() => {
    if (status === 'failed') setFailed(true)
    if (status === 'ready' && failed) {
      setFailed(false)
      setRecoveries((n) => n + 1)
    }
  }, [status, failed])
  return recoveries
}
