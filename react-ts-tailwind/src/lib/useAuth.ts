import { useEffect, useState } from 'react'
import type { Provider, SupabaseClient, User } from '@supabase/supabase-js'
import type { SignIn } from '../components/SignInButtons'

type Auth = SupabaseClient['auth']

export type AuthState = {
  /** 還在讀取這台裝置存的登入狀態 */
  loading: boolean
  user: User | null
  /** 導到 Google 或 LINE 登入，登入完回到目前的網址 */
  signIn: SignIn
  signOut: () => Promise<string | null>
}

/** 目前登入的帳號；auth 為 null（沒設定 Supabase）時永遠是未登入 */
export function useAuth(auth: Auth | null): AuthState {
  const [loading, setLoading] = useState(auth !== null)
  const [user, setUser] = useState<User | null>(null)

  useEffect(() => {
    if (!auth) return
    let active = true
    void auth.getSession().then(({ data }) => {
      if (!active) return
      setUser(data.session?.user ?? null)
      setLoading(false)
    })
    const { data } = auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
      setLoading(false)
    })
    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [auth])

  return {
    loading,
    user,
    signIn: async (provider) => {
      if (!auth) return '尚未設定 Supabase'
      const { error } = await auth.signInWithOAuth({
        // LINE 是 Supabase 的自訂供應商，識別碼 custom:line
        provider: (provider === 'line' ? 'custom:line' : 'google') as Provider,
        options: { redirectTo: window.location.origin + window.location.pathname },
      })
      return error?.message ?? null
    },
    signOut: async () => {
      if (!auth) return null
      const { error } = await auth.signOut()
      return error?.message ?? null
    },
  }
}
