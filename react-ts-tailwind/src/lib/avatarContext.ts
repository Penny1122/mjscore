import { createContext, useContext } from 'react'

/** 牌咖名字 → 頭像代號；牌群畫面最外層提供，牌桌、名單直接用名字查 */
export const AvatarContext = createContext<ReadonlyMap<string, string>>(new Map())

export const useAvatarOf = (name: string): string | null => useContext(AvatarContext).get(name) ?? null

/**
 * 選人時新增的牌咖還沒存進名單（開局、記一把之後才會），先記住選的頭像；
 * 牌群畫面看到名單出現這個名字時再存頭像。avatar 為 null 是不記了。
 */
export const RememberAvatarContext = createContext<(name: string, avatar: string | null) => void>(() => undefined)

export const useRememberAvatar = () => useContext(RememberAvatarContext)
