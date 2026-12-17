import { useCallback, useEffect, useState } from 'react'

/** 網址路徑對應的畫面（見 docs/groups-design.md〈畫面〉） */
export type Route =
  | { name: 'home' }
  /**
   * record：進來直接看這筆紀錄（從個人戰績點進來，不放在網址）
   * askLink：剛加入，問「你是名單上的哪一位？」（不放在網址）
   */
  | { name: 'group'; id: string; record?: string; askLink?: boolean }
  | { name: 'me' }
  | { name: 'share'; token: string }
  | { name: 'join'; token: string }

export function parseRoute(pathname: string): Route {
  const [, kind, value] = pathname.split('/')
  if (kind === 'me' && !value) return { name: 'me' }
  if (value) {
    const v = decodeURIComponent(value)
    if (kind === 'g') return { name: 'group', id: v }
    if (kind === 's') return { name: 'share', token: v }
    if (kind === 'join') return { name: 'join', token: v }
  }
  return { name: 'home' }
}

export function routePath(route: Route): string {
  switch (route.name) {
    case 'group':
      return `/g/${encodeURIComponent(route.id)}`
    case 'share':
      return `/s/${encodeURIComponent(route.token)}`
    case 'join':
      return `/join/${encodeURIComponent(route.token)}`
    case 'me':
      return '/me'
    default:
      return '/'
  }
}

/** 目前的網址路徑；goTo 換頁（replace：不留在上一頁紀錄裡） */
export function useRoute() {
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.pathname))

  useEffect(() => {
    const onPop = () => setRoute(parseRoute(window.location.pathname))
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const goTo = useCallback((next: Route, { replace = false }: { replace?: boolean } = {}) => {
    const path = routePath(next)
    if (path !== window.location.pathname) {
      if (replace) window.history.replaceState(null, '', path)
      else window.history.pushState(null, '', path)
    }
    setRoute(next)
  }, [])

  return { route, goTo }
}

const LAST_GROUP = 'mjscore.lastGroup'

/** 上次看的牌群：打開首頁時直接進去 */
export function loadLastGroup(): string | null {
  try {
    return localStorage.getItem(LAST_GROUP)
  } catch {
    return null
  }
}

export function saveLastGroup(id: string): void {
  try {
    localStorage.setItem(LAST_GROUP, id)
  } catch {
    // 無法儲存就每次進第一個牌群
  }
}
