import { act, renderHook, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { getOperatorIdentity } from "@/api/plugins"
import { useOperatorIdentity } from "@/hooks/useOperatorIdentity"
import type { OperatorIdentityResponse } from "@/types/plugin"

vi.mock("@/api/plugins", () => ({
  getOperatorIdentity: vi.fn(),
}))

interface Deferred<T> {
  promise: Promise<T>
  resolve: (value: T) => void
  reject: (reason: unknown) => void
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((fulfill, fail) => {
    resolve = fulfill
    reject = fail
  })
  return { promise, resolve, reject }
}

afterEach(() => {
  vi.resetAllMocks()
})

describe("useOperatorIdentity", () => {
  it("fetches and returns the operator identity on mount", async () => {
    const identity: OperatorIdentityResponse = {
      identity: "alice@example.com",
      source: "proxy",
      role: "operator",
      groups: ["sre-operators"],
    }
    vi.mocked(getOperatorIdentity).mockResolvedValue(identity)

    const { result } = renderHook(() => useOperatorIdentity())
    expect(result.current).toBeNull()

    await waitFor(() => expect(result.current).toEqual(identity))
    expect(getOperatorIdentity).toHaveBeenCalledWith(expect.any(AbortSignal))
  })

  it("falls back to null when the identity request fails with 404 or network error", async () => {
    vi.mocked(getOperatorIdentity).mockRejectedValue({
      isAxiosError: true,
      response: { status: 404 },
    })

    const { result } = renderHook(() => useOperatorIdentity())
    await waitFor(() => expect(getOperatorIdentity).toHaveBeenCalledOnce())
    await act(async () => Promise.resolve())

    expect(result.current).toBeNull()
  })

  it("falls back to null when getOperatorIdentity is missing in a partial mock", async () => {
    vi.resetModules()
    vi.doMock("@/api/plugins", () => ({
      getOperatorIdentity: undefined,
    }))
    const { useOperatorIdentity: useHookWithPartialMock } = await import("@/hooks/useOperatorIdentity")

    const { result } = renderHook(() => useHookWithPartialMock())
    await act(async () => Promise.resolve())

    expect(result.current).toBeNull()
  })

  it("aborts in-flight fetch on unmount without updating state after unmount", async () => {
    const request = deferred<OperatorIdentityResponse>()
    let capturedSignal: AbortSignal | undefined
    vi.mocked(getOperatorIdentity).mockImplementation((signal) => {
      capturedSignal = signal
      return request.promise
    })
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined)

    const { result, unmount } = renderHook(() => useOperatorIdentity())
    await waitFor(() => expect(getOperatorIdentity).toHaveBeenCalledOnce())
    expect(capturedSignal?.aborted).toBe(false)

    unmount()
    expect(capturedSignal?.aborted).toBe(true)

    request.resolve({
      identity: "late@example.com",
      source: "proxy",
      role: "admin",
      groups: ["sre-admin"],
    })
    await act(async () => request.promise.then(() => undefined))

    expect(result.current).toBeNull()
    expect(consoleErrorSpy).not.toHaveBeenCalled()
  })
})
