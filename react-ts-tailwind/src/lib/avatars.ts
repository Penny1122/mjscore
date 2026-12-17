/**
 * 牌咖頭像：圖在 public/avatars/<id>.svg（由手繪風格的 SVG 產生，跟吉祥物「紅中」同一個畫風）。
 * 代號存在資料庫 known_players.avatar；這裡沒有的代號一律當作沒選。
 */

export type AvatarGroup = { title: string; items: { id: string; label: string }[] }

export const AVATAR_GROUPS: AvatarGroup[] = [
  {
    title: '吉祥物',
    items: [
      { id: 'lucky-ingot', label: '元寶' },
      { id: 'lucky-dice', label: '骰子' },
      { id: 'lucky-clover', label: '四葉草' },
      { id: 'lucky-bag', label: '福袋' },
      { id: 'lucky-cat', label: '招財貓' },
      { id: 'lucky-daruma', label: '達摩' },
      { id: 'lucky-koi', label: '錦鯉' },
      { id: 'lucky-star', label: '星星' },
      { id: 'lucky-redpacket', label: '紅包' },
      { id: 'lucky-diamond', label: '鑽石' },
      { id: 'lucky-crystal', label: '水晶' },
      { id: 'lucky-fire', label: '火焰' },
      { id: 'rabbit-carrot', label: '紅蘿蔔兔' },
      { id: 'rabbit-tile', label: '拿牌兔' },
      { id: 'tree-oak', label: '大橡樹' },
      { id: 'tree-cherry', label: '櫻花樹' },
    ],
  },
  {
    title: '萬子',
    items: [
      { id: 'man-1', label: '一萬' },
      { id: 'man-2', label: '二萬' },
      { id: 'man-3', label: '三萬' },
      { id: 'man-4', label: '四萬' },
      { id: 'man-5', label: '伍萬' },
      { id: 'man-6', label: '六萬' },
      { id: 'man-7', label: '七萬' },
      { id: 'man-8', label: '八萬' },
      { id: 'man-9', label: '九萬' },
    ],
  },
  {
    title: '筒子',
    items: [
      { id: 'pin-1', label: '1筒' },
      { id: 'pin-2', label: '2筒' },
      { id: 'pin-3', label: '3筒' },
      { id: 'pin-4', label: '4筒' },
      { id: 'pin-5', label: '5筒' },
      { id: 'pin-6', label: '6筒' },
      { id: 'pin-7', label: '7筒' },
      { id: 'pin-8', label: '8筒' },
      { id: 'pin-9', label: '9筒' },
    ],
  },
  {
    title: '索子',
    items: [
      { id: 'sou-1', label: '1索' },
      { id: 'sou-2', label: '2索' },
      { id: 'sou-3', label: '3索' },
      { id: 'sou-4', label: '4索' },
      { id: 'sou-5', label: '5索' },
      { id: 'sou-6', label: '6索' },
      { id: 'sou-7', label: '7索' },
      { id: 'sou-8', label: '8索' },
      { id: 'sou-9', label: '9索' },
    ],
  },
  {
    title: '字牌',
    items: [
      { id: 'honor-east', label: '東' },
      { id: 'honor-south', label: '南' },
      { id: 'honor-west', label: '西' },
      { id: 'honor-north', label: '北' },
      { id: 'honor-red', label: '中' },
      { id: 'honor-green', label: '發' },
      { id: 'honor-white', label: '白' },
    ],
  },
]

const LABELS = new Map(AVATAR_GROUPS.flatMap((g) => g.items.map((i) => [i.id, i.label] as const)))

export const isAvatarId = (id: string | null | undefined): id is string => !!id && LABELS.has(id)

export const avatarLabel = (id: string) => LABELS.get(id) ?? id

export const avatarUrl = (id: string) => `/avatars/${id}.svg`

/** 麻將牌是直的，顯示時不裁切 */
export const isTileAvatar = (id: string) => /^(man|pin|sou|honor)-/.test(id)
