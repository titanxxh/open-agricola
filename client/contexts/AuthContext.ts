import { createContext, useContext } from 'react'

export type AuthUser = {
  id: string
  username: string
  displayName: string
  displayNameIsDefault?: boolean
  isAdmin?: boolean
  betaAccess?: boolean
}

export type RegisterPasswordInput = {
  username: string
  email: string
  password: string
  confirmPassword: string
  displayName?: string
  inviteCode?: string
}

export type AuthResultMessage = { ok: boolean; code?: string; error?: string }

export type ResetPasswordInput = {
  token: string
  password: string
  confirmPassword: string
}

export type AuthState = {
  user: AuthUser | null
  loading: boolean
}

export type AuthContextValue = AuthState & {
  login: (username: string, password: string) => Promise<{ ok: boolean; code?: string; error?: string }>
  registerWithPassword: (input: RegisterPasswordInput) => Promise<
    { ok: true; status: 'verification_required' } | { ok: false; code?: string; error?: string }
  >
  resendVerification: (email: string) => Promise<AuthResultMessage>
  requestPasswordReset: (identifier: string) => Promise<AuthResultMessage>
  resetPassword: (input: ResetPasswordInput) => Promise<AuthResultMessage>
  logout: () => Promise<void>
  logoutAll: () => Promise<void>
  refreshSession: () => Promise<void>
  apiFetch: (path: string, init?: RequestInit) => Promise<Response>
  oauthStartUrl: (
    provider: 'github' | 'google',
    intent: 'login' | 'register' | 'link',
    opts?: { inviteCode?: string },
  ) => string
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
