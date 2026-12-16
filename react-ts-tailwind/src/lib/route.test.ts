import { describe, expect, it } from 'vitest'
import { parseRoute, routePath } from './route'

describe('parseRoute', () => {
  it('看得懂牌群、看板、邀請；其他都是首頁', () => {
    expect(parseRoute('/g/abc')).toEqual({ name: 'group', id: 'abc' })
    expect(parseRoute('/s/tok')).toEqual({ name: 'share', token: 'tok' })
    expect(parseRoute('/join/xyz')).toEqual({ name: 'join', token: 'xyz' })
    expect(parseRoute('/')).toEqual({ name: 'home' })
    expect(parseRoute('/g/')).toEqual({ name: 'home' })
    expect(parseRoute('/other/thing')).toEqual({ name: 'home' })
  })

  it('來回轉換一致', () => {
    for (const r of [
      { name: 'group', id: 'a b' },
      { name: 'share', token: 't' },
      { name: 'join', token: 'j' },
      { name: 'home' },
    ] as const) {
      expect(parseRoute(routePath(r))).toEqual(r)
    }
  })
})
