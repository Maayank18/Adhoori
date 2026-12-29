const API = import.meta.env.VITE_API_URL || 'http://localhost:8000'

const DEFAULT_TIMEOUT_MS = 35_000
const LONG_TIMEOUT_MS = 95_000
const SLOW_NOTICE_MS = 3_800
const TRANSIENT_STATUSES = new Set([502, 503, 504])

export const SERVER_STATUS_EVENT = 'adhoori:server-status'

export type ServerStatusDetail = {
  state: 'idle' | 'waking' | 'retrying'
  message?: string
}

export class ApiError extends Error {
  code: string
  status: number

  constructor(code: string, message: string, status: number) {
    super(message)
    this.code = code
    this.status = status
  }
}

type Options = {
  method?: string
  token?: string | null
  body?: unknown
  form?: FormData
  timeoutMs?: number
  retries?: number
}

let pendingSlowCount = 0

function emitStatus(detail: ServerStatusDetail) {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent<ServerStatusDetail>(SERVER_STATUS_EVENT, { detail }))
}

function isSlowAiOrUploadPath(path: string, hasForm: boolean): boolean {
  if (hasForm) return true
  return /\/(translate|translate-speak|translate-speak-audio|read-aloud|transcribe|voice-command|cut|answer|consent|retry|turn)$/.test(path)
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

let wakeStarted = false

/**
 * Silent early ping so Render free-tier instances begin waking immediately
 * on app load instead of timing out the user's first tap.
 */
export function wakeServer(): void {
  if (wakeStarted || typeof window === 'undefined') return
  wakeStarted = true
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), 55_000)
  void fetch(`${API}/health`, { method: 'GET', signal: controller.signal, cache: 'no-store' })
    .catch(() => undefined)
    .finally(() => window.clearTimeout(timer))
}

export async function api<T>(path: string, options: Options = {}): Promise<T> {
  const headers: Record<string, string> = {}
  if (options.token) headers.Authorization = `Bearer ${options.token}`

  let body: BodyInit | undefined
  if (options.form) {
    body = options.form
  } else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(options.body)
  }

  const method = (options.method || (body ? 'POST' : 'GET')).toUpperCase()
  const isIdempotent = method === 'GET' || method === 'HEAD'
  const timeoutMs =
    options.timeoutMs ?? (isSlowAiOrUploadPath(path, Boolean(options.form)) ? LONG_TIMEOUT_MS : DEFAULT_TIMEOUT_MS)
  const maxRetries = options.retries ?? (isIdempotent ? 2 : 0)

  let markedSlow = false
  const slowTimer =
    typeof window !== 'undefined'
      ? window.setTimeout(() => {
          markedSlow = true
          pendingSlowCount += 1
          emitStatus({
            state: 'waking',
            message: options.form
              ? 'Uploading media… slow networks can take a moment.'
              : 'Waking up Adhoori server… first load can take ~30s.',
          })
        }, SLOW_NOTICE_MS)
      : undefined

  try {
    let lastError: unknown = null
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      const controller = new AbortController()
      const timer =
        typeof window !== 'undefined'
          ? window.setTimeout(() => controller.abort(), timeoutMs)
          : undefined

      try {
        const response = await fetch(`${API}${path}`, {
          method,
          headers,
          body,
          signal: controller.signal,
        })
        if (timer !== undefined) window.clearTimeout(timer)

        if (!response.ok && TRANSIENT_STATUSES.has(response.status) && attempt < maxRetries) {
          emitStatus({
            state: 'retrying',
            message: 'Server is warming up — retrying automatically…',
          })
          await sleep(1400 * (attempt + 1))
          continue
        }

        const data = await response.json().catch(() => ({}))
        if (!response.ok) {
          const err = data?.error || {}
          if (response.status === 504) {
            throw new ApiError(
              err.code || 'timeout',
              err.message || 'The request timed out while waiting for the server. Please tap Retry.',
              504,
            )
          }
          if (response.status === 502 || response.status === 503) {
            throw new ApiError(
              err.code || 'server_waking',
              err.message || 'The server is briefly unavailable or waking up. Please try again in a few seconds.',
              response.status,
            )
          }
          throw new ApiError(err.code || 'http_error', err.message || 'Something went wrong.', response.status)
        }
        return data as T
      } catch (err) {
        if (timer !== undefined) window.clearTimeout(timer)
        lastError = err

        if (err instanceof ApiError) {
          throw err
        }

        const isAbort = err instanceof DOMException && err.name === 'AbortError'
        const isNetwork = err instanceof TypeError

        if ((isAbort || isNetwork) && attempt < maxRetries) {
          emitStatus({
            state: 'retrying',
            message: 'Connection is slow — retrying automatically…',
          })
          await sleep(1400 * (attempt + 1))
          continue
        }

        if (isAbort) {
          throw new ApiError(
            'timeout',
            options.form
              ? 'Upload took too long and timed out. Check your connection and tap Retry.'
              : 'The server took too long to respond (it may be waking up). Please tap Retry in a moment.',
            504,
          )
        }
        if (isNetwork) {
          throw new ApiError(
            'network_error',
            'Could not reach Adhoori right now. The server may still be waking up — please retry in a few seconds.',
            0,
          )
        }
        throw err
      }
    }
    throw lastError instanceof Error ? lastError : new ApiError('timeout', 'Request timed out. Please retry.', 504)
  } finally {
    if (slowTimer !== undefined) window.clearTimeout(slowTimer)
    if (markedSlow) {
      pendingSlowCount = Math.max(0, pendingSlowCount - 1)
      if (pendingSlowCount === 0) emitStatus({ state: 'idle' })
    }
  }
}

export function apiUrl(path: string) {
  return `${API}${path}`
}
