import { describe, expect, it } from 'vitest'
import type { KnownPlayer } from '../types'
import { guessPlayer, unlinkedPlayers } from './linkPrompt'

const p = (name: string, userId?: string): KnownPlayer => ({ name, lastPlayedAt: null, userId: userId ?? null })

describe('猜是哪一位牌咖', () => {
  const players = [p('阿明'), p('小美'), p('Wei'), p('老王')]

  it('名字一樣（忽略大小寫、空白、全半形）', () => {
    expect(guessPlayer('阿明', players)).toBe('阿明')
    expect(guessPlayer(' wei ', players)).toBe('Wei')
    expect(guessPlayer('ＷＥＩ', players)).toBe('Wei')
  })

  it('互相包含且只有一位符合', () => {
    expect(guessPlayer('陳小美', players)).toBe('小美')
    expect(guessPlayer('Wei Chen', players)).toBe('Wei')
  })

  it('猜不到或不只一位符合時不猜', () => {
    expect(guessPlayer('大樹', players)).toBeNull()
    expect(guessPlayer('', players)).toBeNull()
    expect(guessPlayer('阿明小美', players)).toBeNull()
    expect(guessPlayer('阿明', [p('阿明'), p('阿明 ')])).toBeNull()
  })

  it('一個字的牌咖名字不拿來比包含', () => {
    expect(guessPlayer('王大明', [p('王'), p('李')])).toBeNull()
    expect(guessPlayer('王', [p('王'), p('李')])).toBe('王')
  })

  it('只列出還沒被連結的牌咖', () => {
    expect(unlinkedPlayers([p('阿明', 'u1'), p('小美')]).map((x) => x.name)).toEqual(['小美'])
  })
})
