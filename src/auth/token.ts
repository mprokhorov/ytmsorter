import { signal } from '@preact/signals'
import { CLIENT_ID, SCOPE } from '../config'
import { load, save } from '../state/storage'

export type AuthStatus = 'unconfigured' | 'loading' | 'signed-out' | 'active'

export class AuthCancelledError extends Error {
  constructor() {
    super('')
  }
}

interface StoredToken {
  value: string
  expiresAt: number
}

const TOKEN_KEY = 'ytms.token'
const SESSION_KEY = 'ytms.session'
const MARGIN_MS = 60_000

function valid(t: StoredToken | null): t is StoredToken {
  return !!t && t.expiresAt - MARGIN_MS > Date.now()
}

const stored = CLIENT_ID ? load<StoredToken | null>(TOKEN_KEY, null) : null

let client: google.accounts.oauth2.TokenClient | null = null
let token: StoredToken | null = valid(stored) ? stored : null
let requesting = false
let hadSession = !!CLIENT_ID && load<boolean>(SESSION_KEY, false)
const waiters: Array<{ resolve: (t: string) => void; reject: (e: Error) => void }> = []

export const authStatus = signal<AuthStatus>(!CLIENT_ID ? 'unconfigured' : token || hadSession ? 'active' : 'loading')
export const authError = signal<string | null>(null)
export const renewalPrompt = signal(false)
export const gisReady = signal(false)

function remember(next: StoredToken | null) {
  token = next
  save(TOKEN_KEY, next)
}

function loadScript(): Promise<void> {
  if (typeof google !== 'undefined' && google.accounts?.oauth2) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = 'https://accounts.google.com/gsi/client'
    s.async = true
    s.onload = () => resolve()
    s.onerror = () => reject(new Error('Не удалось загрузить Google Identity Services'))
    document.head.appendChild(s)
  })
}

function settle(value: string | Error) {
  const list = waiters.splice(0)
  for (const w of list) {
    if (typeof value === 'string') w.resolve(value)
    else w.reject(value)
  }
}

function onToken(r: google.accounts.oauth2.TokenResponse) {
  requesting = false
  if (r.error || !r.access_token) {
    authError.value = r.error_description ?? r.error ?? 'Авторизация не удалась'
    if (waiters.length > 0) renewalPrompt.value = true
    return
  }
  if (!google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) {
    authError.value = 'Нужно разрешить доступ к YouTube'
    if (waiters.length > 0) renewalPrompt.value = true
    return
  }
  const next = { value: r.access_token, expiresAt: Date.now() + r.expires_in * 1000 }
  remember(next)
  hadSession = true
  save(SESSION_KEY, true)
  authError.value = null
  renewalPrompt.value = false
  authStatus.value = 'active'
  settle(next.value)
}

function onError(e: google.accounts.oauth2.ClientConfigError) {
  requesting = false
  if (e.type === 'popup_closed') {
    if (!renewalPrompt.value && waiters.length > 0) settle(new AuthCancelledError())
    return
  }
  authError.value = e.type === 'popup_failed_to_open' ? 'Браузер заблокировал окно входа — нажмите кнопку ещё раз' : e.message ?? 'Ошибка входа'
  if (waiters.length > 0) renewalPrompt.value = true
}

export async function initAuth(): Promise<void> {
  if (!CLIENT_ID) return
  try {
    await loadScript()
  } catch (e) {
    authError.value = (e as Error).message
    if (authStatus.value === 'loading') authStatus.value = 'signed-out'
    return
  }
  client = google.accounts.oauth2.initTokenClient({ client_id: CLIENT_ID, scope: SCOPE, callback: onToken, error_callback: onError })
  gisReady.value = true
  if (authStatus.value === 'loading') authStatus.value = 'signed-out'
}

export function hasValidToken(): boolean {
  return valid(token)
}

export function requestToken(force = false): void {
  if (!client || (requesting && !force)) return
  requesting = true
  authError.value = null
  client.requestAccessToken({ prompt: '' })
}

export function dismissRenewal(): void {
  requesting = false
  authError.value = null
  renewalPrompt.value = false
  settle(new AuthCancelledError())
}

export function getToken(): Promise<string> {
  if (valid(token)) return Promise.resolve(token.value)
  return new Promise((resolve, reject) => {
    waiters.push({ resolve, reject })
    if (client) requestToken()
    else renewalPrompt.value = true
  })
}

export function invalidateToken(used: string): void {
  if (token?.value === used) remember(null)
}

export function signOut(): void {
  if (token && typeof google !== 'undefined') google.accounts.oauth2.revoke(token.value)
  remember(null)
  hadSession = false
  save(SESSION_KEY, null)
  renewalPrompt.value = false
  authError.value = null
  authStatus.value = 'signed-out'
  settle(new Error('Выход из аккаунта'))
}
