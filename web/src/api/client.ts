const API = import.meta.env.VITE_API_URL || 'http://localhost:8000'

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
  const response = await fetch(`${API}${path}`, {
    method: options.method || (body ? 'POST' : 'GET'),
    headers,
    body,
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    const err = data?.error || {}
    throw new ApiError(err.code || 'http_error', err.message || 'Something went wrong.', response.status)
  }
  return data as T
}

export function apiUrl(path: string) {
  return `${API}${path}`
}
