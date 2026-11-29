import { useEffect, useState } from "react"
import { getOperatorIdentity } from "@/api/plugins"
import type { OperatorIdentityResponse } from "@/types/plugin"

/**
 * Fetches the authenticated operator's identity and RBAC role on mount.
 * Returns null while loading or whenever the identity endpoint is unavailable.
 */
export function useOperatorIdentity(): OperatorIdentityResponse | null {
  const [identity, setIdentity] = useState<OperatorIdentityResponse | null>(null)

  useEffect(() => {
    if (typeof getOperatorIdentity !== "function") return
    const controller = new AbortController()
    let active = true

    const loadIdentity = async () => {
      try {
        const result = await getOperatorIdentity(controller.signal)
        if (active && !controller.signal.aborted) {
          setIdentity(result ?? null)
        }
      } catch {
        if (active && !controller.signal.aborted) {
          setIdentity(null)
        }
      }
    }

    void loadIdentity()

    return () => {
      active = false
      controller.abort()
    }
  }, [])

  return identity
}
