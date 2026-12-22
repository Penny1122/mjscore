import { devices, expect, test as base, type Page } from '@playwright/test'
import { ADMIN, FakeSupabase, GROUP_ID, GROUP_NAME, MEMBER, NEWBIE, SHARE_TOKEN, VIEWER } from './fakeSupabase'

const test = base.extend<{ fake: FakeSupabase; signedInAs: string | null }>({
  /** 一打開就是誰登入；null 是沒登入 */
  signedInAs: [ADMIN, { option: true }],
  // auto：沒用到 fake 的測試也要攔截請求、放好登入狀態
  fake: [
    async ({ context, signedInAs }, provide) => {
      const fake = new FakeSupabase()
      await fake.attach(context)
      if (signedInAs) await fake.signIn(context, signedInAs)
      await provide(fake)
    },
    { auto: true },
  ],
})

type Row = { name: string; score: string; rounds: string }

async function fillRow(page: Page, index: number, row: Row) {
  const n = index + 1
  await page.getByLabel(`第 ${n} 位玩家名字`).fill(row.name)
  await page.getByLabel(`第 ${n} 位玩家金額`).fill(row.score)
  await page.getByLabel(`第 ${n} 位玩家打幾將`).fill(row.rounds)
}

/** 已登入時從總覽進新增紀錄頁 */
async function openNew(page: Page) {
  await expect(page.getByRole('heading', { name: '總覽' })).toBeVisible()
  await page.getByRole('navigation').getByRole('button', { name: '新增紀錄' }).click()
}

const FIVE: Row[] = [
  { name: '阿明', score: '1200', rounds: '2' },
  { name: '小美', score: '-300', rounds: '2' },
  { name: '老王', score: '-500', rounds: '1' },
  { name: '阿華', score: '-600', rounds: '2' },
  { name: '小陳', score: '200', rounds: '1' },
]

/** 場地必填：還沒選場地時填一個 */
async function ensureVenue(page: Page, venue = '樹窩') {
  const input = page.locator('#record-venue')
  if (!(await input.inputValue())) await input.fill(venue)
}

async function createFivePlayerRecord(page: Page) {
  await ensureVenue(page)
  await page.getByRole('button', { name: '＋ 新增玩家' }).click()
  for (const [i, row] of FIVE.entries()) await fillRow(page, i, row)
  await page.locator('#house-fee').fill('400')
  await expect(page.getByTestId('total')).toContainText('平衡')
  await page.getByRole('button', { name: '存檔' }).click()
}

async function createAndOpen(page: Page) {
  await createFivePlayerRecord(page)
  await expect(page.getByRole('heading', { name: '紀錄明細' })).toBeVisible()
}

const nav = (page: Page) => page.getByRole('navigation')

test.describe('登入與牌群', () => {
  test('登入後打開首頁直接進牌群，網址是 /g/<id>', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { name: '總覽' })).toBeVisible()
    await expect(page).toHaveURL(new RegExp(`/g/${GROUP_ID}$`))
    await expect(page.getByTestId('group-name')).toHaveText(GROUP_NAME)
    await expect(nav(page).getByRole('button', { name: '新增紀錄' })).toBeVisible()
    await expect(page.getByText('唯讀', { exact: true })).toHaveCount(0)
    // 沒有密碼、解鎖
    await expect(page.getByRole('button', { name: /解鎖/ })).toHaveCount(0)
  })

  test('帳號選單：顯示名字與牌群，可以登出', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('button', { name: '帳號與牌群' }).click()
    const menu = page.getByRole('dialog', { name: '帳號與牌群' })
    await expect(menu.getByTestId('account-name')).toHaveText('管理員小明')
    await expect(menu.getByRole('button', { name: new RegExp(GROUP_NAME) })).toHaveAttribute('aria-current', 'true')
    await expect(menu.getByRole('button', { name: new RegExp(GROUP_NAME) })).toContainText('管理員')
    await menu.getByRole('button', { name: '登出' }).click()
    await expect(page.getByRole('button', { name: '用 Google 登入' })).toBeVisible()
    await page.reload()
    await expect(page.getByRole('button', { name: '用 Google 登入' })).toBeVisible()
  })

  test('建立第二個牌群並切換，資料各自分開', async ({ page }) => {
    await page.goto('/')
    await openNew(page)
    await createAndOpen(page)

    await page.getByRole('button', { name: '帳號與牌群' }).click()
    await page.getByRole('button', { name: '＋ 建立牌群' }).click()
    await page.getByLabel('牌群名稱').fill('週五牌咖')
    await page.getByRole('button', { name: '建立' }).click()
    await expect(page.getByTestId('group-name')).toHaveText('週五牌咖')
    await expect(page.getByText('還沒有任何紀錄')).toBeVisible()

    await page.getByRole('button', { name: '帳號與牌群' }).click()
    await page.getByRole('button', { name: new RegExp(GROUP_NAME) }).click()
    await expect(page.getByTestId('group-name')).toHaveText(GROUP_NAME)
    await expect(page.getByTestId('standing').first()).toContainText('阿明')

    // 重新打開首頁：回到上次看的牌群
    await page.goto('/')
    await expect(page.getByTestId('group-name')).toHaveText(GROUP_NAME)
  })

  test('不是成員的牌群網址：說明並可回到自己的牌群', async ({ page }) => {
    await page.goto('/g/someone-else')
    await expect(page.getByText('你不是這個牌群的成員')).toBeVisible()
    await page.getByRole('button', { name: '回到我的牌群' }).click()
    await expect(page.getByTestId('group-name')).toHaveText(GROUP_NAME)
  })

  test.describe('唯讀成員', () => {
    test.use({ signedInAs: VIEWER })

    test('看得到資料，沒有新增，也不能改名單', async ({ page, fake }) => {
      fake.records.push(seedRecord('r1', '阿明'))
      await page.goto('/')
      await expect(page.getByTestId('standing').first()).toContainText('阿明')
      await expect(page.getByText('唯讀', { exact: true })).toBeVisible()
      await expect(nav(page).getByRole('button', { name: '新增紀錄' })).toHaveCount(0)
      await nav(page).getByRole('button', { name: '名單' }).click()
      await expect(page.getByLabel('新增牌咖')).toHaveCount(0)
    })
  })

  test.describe('一般成員', () => {
    test.use({ signedInAs: MEMBER })

    test('可以記帳，紀錄算自己記的', async ({ page, fake }) => {
      await page.goto('/')
      await openNew(page)
      await createAndOpen(page)
      expect(fake.records).toHaveLength(1)
      expect(fake.records[0].created_by).toBe(MEMBER)
      expect(fake.records[0].group_id).toBe(GROUP_ID)
    })

    test('自己記的可以改、刪；別人記的和舊紀錄只能看，顯示記錄者', async ({ page, fake }) => {
      fake.records.push(
        { ...seedRecord('mine', '我記的'), date: '2026-09-03', created_by: MEMBER },
        { ...seedRecord('theirs', '別人記的'), date: '2026-09-02', created_by: ADMIN },
        { ...seedRecord('old', '舊的'), date: '2026-09-01', created_by: null },
      )
      await page.goto('/')
      await nav(page).getByRole('button', { name: '歷史紀錄' }).click()

      const open = async (i: number) => {
        await nav(page).getByRole('button', { name: '歷史紀錄' }).click()
        await page.getByTestId('record-card').nth(i).click()
        await expect(page.getByRole('heading', { name: '紀錄明細' })).toBeVisible()
      }

      await open(0)
      await expect(page.getByTestId('recorded-by')).toHaveText('記錄者：成員小美')
      await expect(page.getByRole('button', { name: '編輯' })).toBeVisible()
      await expect(page.getByRole('button', { name: '刪除' })).toBeVisible()

      await open(1)
      await expect(page.getByTestId('recorded-by')).toHaveText('記錄者：管理員小明')
      await expect(page.getByRole('button', { name: '編輯' })).toHaveCount(0)
      await expect(page.getByRole('button', { name: '刪除' })).toHaveCount(0)
      await expect(page.getByText('只有記錄者和管理員能修改或刪除這筆紀錄')).toBeVisible()

      await open(2)
      await expect(page.getByTestId('recorded-by')).toHaveText('記錄者：舊紀錄（沒有記錄者）')
      await expect(page.getByRole('button', { name: '編輯' })).toHaveCount(0)
    })

    test('名單只能看，不能新增、改名、刪除', async ({ page, fake }) => {
      fake.players.push({ name: '阿明', last_used: null, created_at: '2026-09-01' })
      await page.goto('/')
      await nav(page).getByRole('button', { name: '名單' }).click()
      await expect(page.getByText('阿明')).toBeVisible()
      await expect(page.getByLabel('新增牌咖')).toHaveCount(0)
      await expect(page.getByRole('button', { name: /^刪除/ })).toHaveCount(0)
    })

    test('牌局：大家都能記一把，放棄只有開局的人', async ({ page, fake }) => {
      const game = (id: string, createdBy: string, date: string) => ({
        id,
        created_by: createdBy,
        date,
        venue: '樹窩',
        base_amount: 100,
        tai_amount: 20,
        first_dealer: 0,
        seats: ['阿明', '小美', '老王', '阿華'],
        house_fee_mode: 'none' as const,
        house_fee_amount: null,
        house_fee_times: null,
        allow_multi_win: true,
        status: 'playing' as const,
        created_at: `${date}T10:00:00.000Z`,
        updated_at: `${date}T10:00:00.000Z`,
        live_game_hands: [],
      })
      fake.liveGames.push(game('admins', ADMIN, '2026-12-15'), game('mine', MEMBER, '2026-12-14'))
      await page.goto('/')

      const openGame = async (i: number) => {
        await page.getByRole('button', { name: /牌局進行中/ }).nth(i).click()
        await expect(page.getByRole('heading', { name: '牌局進行中' })).toBeVisible()
      }
      const statsTab = () =>
        page.getByRole('navigation', { name: '牌局分頁' }).getByRole('button', { name: '數據統計' }).click()

      await openGame(0)
      await expect(page.getByRole('button', { name: /^記一把：/ }).first()).toBeVisible()
      await statsTab()
      await expect(page.getByRole('button', { name: '放棄這場牌局' })).toHaveCount(0)
      await page.getByRole('button', { name: '返回' }).click()

      await openGame(1)
      await statsTab()
      await expect(page.getByRole('button', { name: '放棄這場牌局' })).toBeVisible()
    })
  })

  test('管理員：別人記的、舊紀錄都能改、刪', async ({ page, fake }) => {
    fake.records.push({ ...seedRecord('r1', '阿明'), created_by: MEMBER }, { ...seedRecord('r2', '小美'), created_by: null })
    await page.goto('/')
    for (const i of [0, 1]) {
      await nav(page).getByRole('button', { name: '歷史紀錄' }).click()
      await page.getByTestId('record-card').nth(i).click()
      await expect(page.getByRole('button', { name: '編輯' })).toBeVisible()
      await expect(page.getByRole('button', { name: '刪除' })).toBeVisible()
      await expect(page.getByText('只有記錄者和管理員')).toHaveCount(0)
    }
  })

  test.describe('沒登入', () => {
    test.use({ signedInAs: null })

    test('首頁顯示登入，按 Google 登入後進到牌群', async ({ page, fake }) => {
      fake.nextSignIn = ADMIN
      await page.goto('/')
      await expect(page.getByRole('heading', { name: '麻將記分' })).toBeVisible()
      await page.getByRole('button', { name: '用 Google 登入' }).click()
      await expect(page.getByTestId('group-name')).toHaveText(GROUP_NAME)
      await expect(page).toHaveURL(new RegExp(`/g/${GROUP_ID}$`))
    })

    test('牌群網址沒登入：請他登入，登入後回到同一個牌群', async ({ page, fake }) => {
      fake.groups.push({ id: 'g2', name: '第二群', share_token: null })
      fake.addMember(ADMIN, 'member', 'g2')
      await page.goto('/g/g2')
      await expect(page.getByText('登入後查看這個牌群')).toBeVisible()
      await page.getByRole('button', { name: '用 Google 登入' }).click()
      await expect(page.getByTestId('group-name')).toHaveText('第二群')
    })

    test('看板連結：不用登入就能看，唯讀', async ({ page, fake }) => {
      fake.records.push(seedRecord('r1', '阿明'))
      await page.goto(`/s/${SHARE_TOKEN}`)
      await expect(page.getByTestId('group-name')).toHaveText(GROUP_NAME)
      await expect(page.getByTestId('standing').first()).toContainText('阿明')
      await expect(page.getByText('唯讀', { exact: true })).toBeVisible()
      await expect(nav(page).getByRole('button', { name: '新增紀錄' })).toHaveCount(0)
      await expect(page.getByRole('button', { name: '登入' })).toBeVisible()

      await nav(page).getByRole('button', { name: '歷史紀錄' }).click()
      await page.getByTestId('record-card').click()
      await expect(page.getByRole('button', { name: '編輯' })).toHaveCount(0)
      await expect(page.getByRole('button', { name: '刪除' })).toHaveCount(0)
      await nav(page).getByRole('button', { name: '名單' }).click()
      await expect(page.getByLabel('新增牌咖')).toHaveCount(0)
    })

    test('看板連結關閉或錯誤：顯示說明', async ({ page }) => {
      await page.goto('/s/wrong-token')
      await expect(page.getByRole('alert')).toContainText('看板連結無效或已關閉')
    })

    test('沒登入也讀不到牌群資料（只有看板連結可以）', async ({ page, fake }) => {
      fake.records.push(seedRecord('r1', '阿明'))
      await page.goto('/')
      await expect(page.getByRole('button', { name: '用 Google 登入' })).toBeVisible()
      const res = await page.evaluate(async (url) => {
        const r = await fetch(`${url}/rest/v1/records?select=id`, { headers: { apikey: 'anon' } })
        return r.json()
      }, 'https://fake.supabase.test')
      expect(res).toEqual([])
    })

    test('邀請連結：顯示牌群與角色，登入後加入成為一般成員', async ({ page, fake }) => {
      const token = fake.addInvite('member')
      fake.nextSignIn = NEWBIE
      await page.goto(`/join/${token}`)
      await expect(page.getByTestId('invite-group')).toHaveText(GROUP_NAME)
      await expect(page.getByText('角色：一般成員')).toBeVisible()
      await page.getByRole('button', { name: '用 Google 登入後加入' }).click()
      // 登入回來還在邀請頁，按加入
      await page.getByRole('button', { name: '加入' }).click()
      await expect(page.getByTestId('group-name')).toHaveText(GROUP_NAME)
      await expect(nav(page).getByRole('button', { name: '新增紀錄' })).toBeVisible()
      expect(fake.members).toContainEqual(expect.objectContaining({ user_id: NEWBIE, role: 'member' }))
    })

    test('邀請連結過期：說明並可回首頁', async ({ page, fake }) => {
      const token = fake.addInvite('member', GROUP_ID, { expired: true })
      await page.goto(`/join/${token}`)
      await expect(page.getByRole('alert')).toContainText('邀請連結無效或已過期')
    })
  })

  test.describe('沒有牌群的新帳號', () => {
    test.use({ signedInAs: NEWBIE })

    test('先建立牌群，自己是管理員', async ({ page, fake }) => {
      await page.goto('/')
      await expect(page.getByText('你還沒有加入任何牌群')).toBeVisible()
      await page.getByRole('button', { name: '建立' }).click()
      await expect(page.getByRole('alert')).toContainText('1 到 30 個字')
      await page.getByLabel('牌群名稱').fill('新朋友的牌局')
      await page.getByRole('button', { name: '建立' }).click()
      await expect(page.getByTestId('group-name')).toHaveText('新朋友的牌局')
      await expect(page.getByText('還沒有任何紀錄')).toBeVisible()
      await expect(nav(page).getByRole('button', { name: '新增紀錄' })).toBeVisible()
      const group = fake.groups.find((g) => g.name === '新朋友的牌局')!
      expect(fake.members).toContainEqual(expect.objectContaining({ group_id: group.id, user_id: NEWBIE, role: 'admin' }))
    })
  })

  test.describe('已經是成員時打開邀請', () => {
    test.use({ signedInAs: VIEWER })

    test('角色不變，直接進入牌群', async ({ page, fake }) => {
      const token = fake.addInvite('admin')
      await page.goto(`/join/${token}`)
      await expect(page.getByRole('status')).toContainText('你已經是這個牌群的唯讀成員')
      await page.getByRole('button', { name: '進入牌群' }).click()
      await expect(page.getByTestId('group-name')).toHaveText(GROUP_NAME)
      expect(fake.members.find((m) => m.user_id === VIEWER)?.role).toBe('viewer')
    })
  })

  test('底色：看板連結也能換，重新整理後記住，換回深色', async ({ page }) => {
    await page.goto(`/s/${SHARE_TOKEN}`)
    await expect(page.getByRole('heading', { name: '總覽' })).toBeVisible()
    const html = page.locator('html')
    await expect(html).not.toHaveAttribute('data-theme')

    await page.getByRole('button', { name: '選擇底色' }).click()
    await expect(page.getByRole('radio', { name: '深色' })).toHaveAttribute('aria-checked', 'true')
    await page.getByRole('radio', { name: '淺藍' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(html).toHaveAttribute('data-theme', 'sky')
    await expect(page.locator('body')).toHaveCSS('color-scheme', 'light')

    await page.reload()
    await expect(html).toHaveAttribute('data-theme', 'sky')
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#e8f2fb')

    await page.getByRole('button', { name: '選擇底色' }).click()
    await expect(page.getByRole('radio', { name: '淺藍' })).toHaveAttribute('aria-checked', 'true')
    await page.getByRole('radio', { name: '深色' }).click()
    await expect(html).not.toHaveAttribute('data-theme')
    await page.reload()
    await expect(html).not.toHaveAttribute('data-theme')
  })

})

test.describe('底色同步到帳號', () => {
  test('選的主題存到帳號；換一台裝置登入會套用帳號的主題', async ({ page, fake, browser }) => {
    await page.goto('/')
    await expect(page.getByTestId('group-name')).toBeVisible()
    await page.getByRole('button', { name: '選擇底色' }).click()
    await page.getByRole('radio', { name: '牌桌綠' }).click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'felt')
    await expect.poll(() => fake.users.find((u) => u.id === ADMIN)?.theme).toBe('felt')

    // 另一台裝置：新的瀏覽器環境，沒有存過主題
    const other = await browser.newContext({ ...devices['Pixel 7'], baseURL: 'http://localhost:5199' })
    await fake.attach(other)
    await fake.signIn(other, ADMIN)
    const page2 = await other.newPage()
    await page2.goto('/')
    await expect(page2.getByTestId('group-name')).toBeVisible()
    await expect(page2.locator('html')).toHaveAttribute('data-theme', 'felt')
    await page2.getByRole('button', { name: '選擇底色' }).click()
    await expect(page2.getByRole('radio', { name: '牌桌綠' })).toHaveAttribute('aria-checked', 'true')
    await other.close()
  })

  test('帳號還沒存主題時，把這台選過的存上去', async ({ page, fake }) => {
    await page.addInitScript(() => localStorage.setItem('mjscore.theme', 'milktea'))
    await page.goto('/')
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'milktea')
    await expect.poll(() => fake.users.find((u) => u.id === ADMIN)?.theme).toBe('milktea')
  })

  test.describe('沒登入', () => {
    test.use({ signedInAs: null })
    test('看板連結換主題只記在這台裝置', async ({ page, fake }) => {
    await page.goto(`/s/${SHARE_TOKEN}`)
    await page.getByRole('button', { name: '選擇底色' }).click()
    await page.getByRole('radio', { name: '計分王' }).click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'scoreking')
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#376b3e')
    expect(fake.users.some((u) => u.theme)).toBe(false)
    })
  })
})

test.describe('LINE 登入與 LINE 內建瀏覽器', () => {
  test.use({ signedInAs: null })

  test('用 LINE 登入：走 custom:line 供應商，登入後進牌群', async ({ page, fake }) => {
    await page.goto('/')
    await page.getByRole('button', { name: '用 LINE 登入' }).click()
    await expect(page.getByTestId('group-name')).toHaveText(GROUP_NAME)
    expect(fake.signInProviders).toEqual(['custom:line'])
  })

  test('看板連結右上角的登入：開出 LINE 與 Google 兩個選擇', async ({ page, fake }) => {
    await page.goto(`/s/${SHARE_TOKEN}`)
    await page.getByRole('button', { name: '登入', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: '登入' })
    await expect(dialog.getByRole('button', { name: '用 LINE 登入' })).toBeVisible()
    await dialog.getByRole('button', { name: '用 Google 登入' }).click()
    await expect(page.getByRole('button', { name: '帳號與牌群' })).toBeVisible()
    expect(fake.signInProviders).toEqual(['google'])
  })

  test.describe('在 LINE 裡打開', () => {
    test.use({
      userAgent:
        'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36 Line/14.2.1/IAB',
    })

    test('按 Google 登入改用外部瀏覽器開同一頁（網址加 openExternalBrowser=1），不會去 Google', async ({ page, fake }) => {
      const token = fake.addInvite('member')
      await page.goto(`/join/${token}`)
      await expect(page.getByTestId('line-browser-hint')).toBeVisible()
      await page.getByRole('button', { name: '用 Google 登入後加入' }).click()
      await page.waitForURL(/openExternalBrowser=1/)
      expect(new URL(page.url()).pathname).toBe(`/join/${token}`)
      expect(fake.signInProviders).toEqual([])
    })
  })

  test('登入失敗被導回來：顯示原因，網址上的錯誤參數拿掉', async ({ page }) => {
    await page.goto('/?error=server_error&error_description=Error+getting+user+profile#error=server_error&error_description=Error+getting+user+profile')
    await expect(page.getByRole('alert')).toContainText('登入失敗：Error getting user profile')
    expect(page.url()).toBe('http://localhost:5199/')
  })

  test('外部瀏覽器打開後，網址上的 openExternalBrowser 會拿掉', async ({ page }) => {
    await page.goto(`/s/${SHARE_TOKEN}?openExternalBrowser=1`)
    await expect(page.getByTestId('group-name')).toHaveText(GROUP_NAME)
    expect(page.url()).not.toContain('openExternalBrowser')
    await expect(page.getByTestId('line-browser-hint')).toHaveCount(0)
  })
})

test.describe('紀錄', () => {
  test.beforeEach(async ({ page, fake }) => {
    void fake
    await page.goto('/')
    await openNew(page)
    await expect(page.getByRole('heading', { name: '新增紀錄' })).toBeVisible()
  })

  test('新增超過 4 人的紀錄，存到資料庫', async ({ page, fake }) => {
    await createAndOpen(page)

    const items = page.locator('main ol li')
    await expect(items).toHaveCount(5)
    await expect(items.first()).toContainText('阿明')
    await expect(items.first()).toContainText('+1200')
    await expect(page.getByText('400 元')).toBeVisible()
    await expect(page.getByText('不計入加總')).toBeVisible()
    // 總將數為最高將數（2, 2, 1, 2, 1 → 2）
    await expect(page.locator('dl')).toContainText('總將數2 將')

    expect(fake.records).toHaveLength(1)
    expect(fake.records[0]).toMatchObject({ house_fee: 400, house_fee_in_total: false })
    expect(fake.records[0].record_players.map((p) => p.name)).toEqual(FIVE.map((r) => r.name))

    await page.reload()
    await nav(page).getByRole('button', { name: '歷史紀錄' }).click()
    const card = page.getByTestId('record-card')
    await expect(card).toHaveCount(1)
    await expect(card).toContainText('東錢 400')
    await expect(card).toContainText('5 人')
  })

  test('總和不為 0 時無法存檔，也不會送到資料庫', async ({ page, fake }) => {
    await fillRow(page, 0, { name: 'A', score: '100', rounds: '1' })
    await fillRow(page, 1, { name: 'B', score: '-50', rounds: '1' })
    await fillRow(page, 2, { name: 'C', score: '0', rounds: '1' })
    await fillRow(page, 3, { name: 'D', score: '0', rounds: '1' })
    await expect(page.getByTestId('total')).toContainText('+50，需為 0')

    await page.getByRole('button', { name: '存檔' }).click()
    await expect(page.getByRole('alert')).toContainText('分數總和需為 0')
    await expect(page.getByRole('heading', { name: '新增紀錄' })).toBeVisible()
    expect(fake.rpcCalls).not.toContain('save_record')
  })

  test('東錢計入加總時，玩家金額 + 東錢 = 0 才能存', async ({ page, fake }) => {
    await ensureVenue(page)
    await fillRow(page, 0, { name: 'A', score: '800', rounds: '3' })
    await fillRow(page, 1, { name: 'B', score: '-400', rounds: '3' })
    await fillRow(page, 2, { name: 'C', score: '-300', rounds: '3' })
    await fillRow(page, 3, { name: 'D', score: '-500', rounds: '3' })
    await page.locator('#house-fee').fill('400')
    await expect(page.getByTestId('total')).toContainText('-400，需為 0')

    const toggle = page.getByRole('switch', { name: '東錢計入加總' })
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-checked', 'true')
    await expect(page.getByTestId('total')).toContainText('玩家 -400 ＋ 東錢 400')
    await expect(page.getByTestId('total')).toContainText('平衡')

    await page.getByRole('button', { name: '存檔' }).click()
    await expect(page.getByRole('heading', { name: '紀錄明細' })).toBeVisible()
    await expect(page.getByText('計入加總', { exact: true })).toBeVisible()
    await expect(page.locator('dl')).toContainText('總將數3 將')
    expect(fake.records[0].house_fee_in_total).toBe(true)

    await page.getByRole('button', { name: '編輯' }).click()
    await expect(page.getByRole('switch', { name: '東錢計入加總' })).toHaveAttribute(
      'aria-checked',
      'true',
    )
  })

  test('± 按鈕切換負號', async ({ page }) => {
    const score = page.getByLabel('第 1 位玩家金額')
    await score.fill('300')
    await page.getByRole('button', { name: '切換正負號' }).first().click()
    await expect(score).toHaveValue('-300')
  })

  test('牌咖名單可點選帶入', async ({ page }) => {
    await createAndOpen(page)
    await nav(page).getByRole('button', { name: '新增紀錄' }).click()

    await page.getByLabel('第 1 位玩家名字').click()
    const chips = page.getByLabel('牌咖名單', { exact: true }).getByRole('button')
    await expect(chips).toHaveCount(5)
    await chips.filter({ hasText: '小美' }).click()
    await expect(page.getByLabel('第 1 位玩家名字')).toHaveValue('小美')
    await expect(page.getByLabel('第 1 位玩家金額')).toBeFocused()

    await page.getByLabel('第 2 位玩家名字').click()
    await expect(chips).toHaveCount(4)
    await expect(chips.filter({ hasText: '小美' })).toHaveCount(0)
    await page.getByLabel('第 2 位玩家名字').fill('阿')
    await expect(chips).toHaveCount(2)
  })

  test('牌咖名單用手指點也能帶入', async ({ page }) => {
    await createAndOpen(page)
    await nav(page).getByRole('button', { name: '新增紀錄' }).click()

    await page.getByLabel('第 1 位玩家名字').tap()
    const chips = page.getByLabel('牌咖名單', { exact: true }).getByRole('button')
    await chips.filter({ hasText: '小美' }).tap()
    await expect(page.getByLabel('第 1 位玩家名字')).toHaveValue('小美')
  })

  test('名字欄位先失焦（iPhone Safari 點按鈕時會這樣）仍可點牌咖帶入', async ({ page }) => {
    await createAndOpen(page)
    await nav(page).getByRole('button', { name: '新增紀錄' }).click()

    const name = page.getByLabel('第 1 位玩家名字')
    await name.tap()
    await name.evaluate((el) => (el as HTMLInputElement).blur())
    const chips = page.getByLabel('牌咖名單', { exact: true }).getByRole('button')
    await chips.filter({ hasText: '小美' }).tap()
    await expect(name).toHaveValue('小美')
    await expect(page.getByLabel('第 1 位玩家金額')).toBeFocused()
    await expect(chips).toHaveCount(0)

    // 點名字區以外的地方會收起名單
    await page.getByLabel('第 2 位玩家名字').tap()
    await expect(chips).not.toHaveCount(0)
    await page.getByRole('heading', { name: /玩家（/ }).tap()
    await expect(chips).toHaveCount(0)
  })

  test('注音選字中點牌咖，名字不會被選字結果蓋掉', async ({ page }) => {
    await createAndOpen(page)
    await nav(page).getByRole('button', { name: '新增紀錄' }).click()

    await page.getByLabel('第 2 位玩家名字').tap()
    // 模擬輸入法還在組字（字下面有底線、還沒按確定）
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Input.imeSetComposition', { text: '小', selectionStart: 1, selectionEnd: 1 })
    const chips = page.getByLabel('牌咖名單', { exact: true }).getByRole('button')
    await chips.filter({ hasText: '小美' }).tap()
    await expect(page.getByLabel('第 2 位玩家名字')).toHaveValue('小美')
  })

  test('刪除牌咖', async ({ page, fake }) => {
    await createAndOpen(page)
    await nav(page).getByRole('button', { name: '名單' }).click()
    await page.getByRole('button', { name: '小美 的選項' }).click()
    await page.getByRole('button', { name: '刪除 小美' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: '移除' }).click()
    await expect(page.getByText('小美')).toHaveCount(0)
    expect(fake.players.map((p) => p.name)).not.toContain('小美')
  })

  test('編輯紀錄後資料正確', async ({ page, fake }) => {
    await createAndOpen(page)
    await page.getByRole('button', { name: '編輯' }).click()
    await expect(page.getByLabel('第 1 位玩家名字')).toHaveValue('阿明')

    await page.getByRole('button', { name: '移除第 5 位玩家' }).click()
    await page.getByLabel('第 1 位玩家金額').fill('1400')
    await page.locator('#house-fee').fill('')
    await page.getByRole('button', { name: '儲存修改' }).click()

    await expect(page.getByRole('heading', { name: '紀錄明細' })).toBeVisible()
    await expect(page.locator('main ol li')).toHaveCount(4)
    await expect(page.locator('main ol li').first()).toContainText('+1400')
    await expect(page.getByText('修改：')).toBeVisible()
    expect(fake.records).toHaveLength(1)
    expect(fake.records[0]).toMatchObject({ house_fee: null })
    expect(fake.records[0].record_players).toHaveLength(4)
  })

  test('取消編輯不變動資料', async ({ page, fake }) => {
    await createAndOpen(page)
    await page.getByRole('button', { name: '編輯' }).click()
    await page.getByLabel('第 1 位玩家金額').fill('9999')
    await page.getByRole('button', { name: '取消' }).click()
    await expect(page.locator('main ol li').first()).toContainText('+1200')
    expect(fake.rpcCalls.filter((c) => c === 'save_record')).toHaveLength(1)
  })

  test('刪除需確認，資料庫為軟刪除', async ({ page, fake }) => {
    await createAndOpen(page)
    await page.getByRole('button', { name: '刪除' }).click()
    const dialog = page.getByRole('alertdialog')
    await expect(dialog).toBeVisible()

    await dialog.getByRole('button', { name: '取消' }).click()
    await expect(dialog).toBeHidden()
    expect(fake.rpcCalls).not.toContain('delete_record')

    await page.getByRole('button', { name: '刪除' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: '刪除' }).click()
    await expect(page.getByText('還沒有任何紀錄')).toBeVisible()
    expect(fake.records[0].deleted_at).not.toBeNull()
  })

  test('名單：新增牌咖與場地，記錄時可以點選', async ({ page, fake }) => {
    await nav(page).getByRole('button', { name: '名單' }).click()
    await expect(page.getByRole('heading', { name: '牌咖與場地' })).toBeVisible()

    await page.getByLabel('新增牌咖').fill('  阿明 ')
    await page.getByRole('button', { name: '新增', exact: true }).click()
    await expect(page.getByLabel('新增牌咖')).toHaveValue('')
    await expect(page.getByText('尚未上桌')).toBeVisible()
    expect(fake.players.map((p) => p.name)).toEqual(['阿明'])

    // 重複的名字在前端就擋下
    await page.getByLabel('新增牌咖').fill('阿明')
    await page.getByRole('button', { name: '新增', exact: true }).click()
    await expect(page.getByText('「阿明」已在名單中')).toBeVisible()

    await page.getByRole('tab', { name: /場地/ }).click()
    await expect(page.getByText('還沒有場地')).toBeVisible()
    await page.getByLabel('新增場地').fill('阿明家')
    await page.getByRole('button', { name: '新增', exact: true }).click()
    await expect(page.getByText('阿明家')).toBeVisible()
    await page.getByLabel('新增場地').fill('麻將館')
    await page.getByRole('button', { name: '新增', exact: true }).click()
    await expect(page.getByRole('tab', { name: '場地（2）' })).toBeVisible()
    expect(fake.venues.map((v) => v.name)).toEqual(['阿明家', '麻將館'])

    // 新增紀錄：沒用過的場地不會預設帶入；點選後存檔
    await nav(page).getByRole('button', { name: '新增紀錄' }).click()
    await expect(page.locator('#record-venue')).toHaveValue('')
    const venueChips = page.getByLabel('場地名單').getByRole('button')
    await expect(venueChips).toHaveCount(2)
    await venueChips.filter({ hasText: '麻將館' }).click()
    await expect(page.locator('#record-venue')).toHaveValue('麻將館')
    await expect(venueChips.filter({ hasText: '麻將館' })).toHaveAttribute('aria-pressed', 'true')

    await page.getByLabel('第 1 位玩家名字').click()
    await page.getByLabel('牌咖名單', { exact: true }).getByRole('button', { name: '阿明' }).click()
    await expect(page.getByLabel('第 1 位玩家名字')).toHaveValue('阿明')
    await fillRow(page, 0, { name: '阿明', score: '300', rounds: '1' })
    await fillRow(page, 1, { name: 'B', score: '-100', rounds: '1' })
    await fillRow(page, 2, { name: 'C', score: '-100', rounds: '1' })
    await fillRow(page, 3, { name: 'D', score: '-100', rounds: '1' })
    await page.getByRole('button', { name: '存檔' }).click()

    await expect(page.getByRole('heading', { name: '紀錄明細' })).toBeVisible()
    await expect(page.getByText('📍 麻將館')).toBeVisible()
    expect(fake.records[0].venue).toBe('麻將館')

    // 下一筆預設帶入最近用過的場地
    await nav(page).getByRole('button', { name: '新增紀錄' }).click()
    await expect(page.locator('#record-venue')).toHaveValue('麻將館')

    await nav(page).getByRole('button', { name: '歷史紀錄' }).click()
    await expect(page.getByTestId('record-card')).toContainText('📍 麻將館')
  })

  test('名單：牌咖改名會更新紀錄，名字已存在時合併', async ({ page, fake }) => {
    await createAndOpen(page)
    await nav(page).getByRole('button', { name: '名單' }).click()

    const dialog = page.getByRole('dialog')
    await page.getByRole('button', { name: '阿明 的選項' }).click()
    await page.getByRole('button', { name: '幫 阿明 改名' }).click()
    await expect(dialog.getByLabel('新名字')).toHaveValue('阿明')
    await expect(dialog.getByRole('button', { name: '改名' })).toBeDisabled()
    await dialog.getByLabel('新名字').fill(' 大明 ')
    await dialog.getByRole('button', { name: '改名' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(page.getByRole('button', { name: '大明 的選項' })).toBeVisible()
    await expect(page.getByRole('button', { name: '阿明 的選項' })).toHaveCount(0)
    expect(fake.records[0].record_players.map((p) => p.name)).toContain('大明')

    // 同一筆紀錄裡有這兩個人，不能合併
    await page.getByRole('button', { name: '小陳 的選項' }).click()
    await page.getByRole('button', { name: '幫 小陳 改名' }).click()
    await dialog.getByLabel('新名字').fill('老王')
    await expect(dialog).toContainText('兩人的紀錄會合併')
    await dialog.getByRole('button', { name: '合併' }).click()
    await expect(page.getByRole('alert')).toContainText('不能合併')
    expect(fake.records[0].record_players.map((p) => p.name)).toContain('小陳')

    // 沒有共同紀錄的兩個名字可以合併
    await page.getByLabel('新增牌咖').fill('新來的')
    await page.getByRole('button', { name: '新增', exact: true }).click()
    await expect(page.getByRole('tab', { name: '牌咖（6）' })).toBeVisible()
    await page.getByRole('button', { name: '新來的 的選項' }).click()
    await page.getByRole('button', { name: '幫 新來的 改名' }).click()
    await dialog.getByLabel('新名字').fill('老王')
    await dialog.getByRole('button', { name: '合併' }).click()
    await expect(page.getByRole('tab', { name: '牌咖（5）' })).toBeVisible()
    expect(fake.players.map((p) => p.name)).not.toContain('新來的')
  })

  test('場地必填：沒選場地不能存', async ({ page, fake }) => {
    await fillRow(page, 0, { name: 'A', score: '100', rounds: '1' })
    await fillRow(page, 1, { name: 'B', score: '-100', rounds: '1' })
    await fillRow(page, 2, { name: 'C', score: '0', rounds: '1' })
    await fillRow(page, 3, { name: 'D', score: '0', rounds: '1' })
    await expect(page.getByTestId('total')).toContainText('平衡')
    await page.getByRole('button', { name: '存檔' }).click()
    await expect(page.getByRole('alert')).toContainText('請選擇場地')
    expect(fake.rpcCalls).not.toContain('save_record')

    await page.locator('#record-venue').fill('樹窩')
    await page.getByRole('button', { name: '存檔' }).click()
    await expect(page.getByRole('heading', { name: '紀錄明細' })).toBeVisible()
  })

  test('記錄時輸入新場地會自動加入名單；清除場地後不能存', async ({ page, fake }) => {
    await page.locator('#record-venue').fill('公司')
    await expect(page.getByText('新場地，存檔後會加入場地名單')).toBeVisible()
    await createAndOpen(page)
    expect(fake.venues.map((v) => v.name)).toEqual(['公司'])

    // 編輯時清除場地
    await page.getByRole('button', { name: '編輯' }).click()
    await expect(page.locator('#record-venue')).toHaveValue('公司')
    await page.getByRole('button', { name: '清除場地' }).click()
    await page.getByRole('button', { name: '儲存修改' }).click()
    await expect(page.getByRole('alert')).toContainText('請選擇場地')
    await expect(page.getByRole('heading', { name: '編輯紀錄' })).toBeVisible()
    expect(fake.records[0].venue).toBe('公司')
  })

  test('刪除場地不影響已存的紀錄', async ({ page, fake }) => {
    await page.locator('#record-venue').fill('阿明家')
    await createAndOpen(page)
    await nav(page).getByRole('button', { name: '名單' }).click()
    await page.getByRole('tab', { name: /場地/ }).click()
    await page.getByRole('button', { name: '刪除 阿明家' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: '移除' }).click()
    await expect(page.getByText('還沒有場地')).toBeVisible()
    expect(fake.venues).toHaveLength(0)

    await nav(page).getByRole('button', { name: '歷史紀錄' }).click()
    await expect(page.getByTestId('record-card')).toContainText('📍 阿明家')
  })

  test('少於 4 人時不能移除玩家', async ({ page }) => {
    await expect(page.getByTestId('player-row')).toHaveCount(4)
    await expect(page.getByRole('button', { name: '移除第 1 位玩家' })).toBeDisabled()
  })

  test('頁面沒有橫向捲動', async ({ page }) => {
    await page.getByRole('button', { name: '＋ 新增玩家' }).click()
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(overflow).toBeLessThanOrEqual(0)
  })
})

test('其他裝置用看板連結可以看到同一份紀錄（唯讀）', async ({ page, fake, browser }) => {
  await page.goto('/')
  await openNew(page)
  await createAndOpen(page)

  const other = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await fake.attach(other)
  const viewer = await other.newPage()
  await viewer.goto(`/s/${SHARE_TOKEN}`)
  await expect(viewer.getByTestId('standing').first()).toContainText('阿明')
  await viewer.getByRole('navigation').getByRole('button', { name: '歷史紀錄' }).click()
  await expect(viewer.getByTestId('record-card')).toContainText('阿明')
  await expect(viewer.getByText('唯讀', { exact: true })).toBeVisible()
  await other.close()
})

test('載入失敗時可以重試', async ({ page, fake }) => {
  fake.failReads = true
  await page.goto('/')
  // supabase-js 讀取失敗會自動重試 3 次（約 7 秒）才回報錯誤
  await expect(page.getByText('無法載入紀錄')).toBeVisible({ timeout: 15_000 })
  fake.failReads = false
  await page.getByRole('button', { name: '重試' }).click()
  await expect(page.getByText('還沒有任何紀錄')).toBeVisible()
})

test('總覽：戰績排行與牌咖、場地標籤', async ({ page, fake }) => {
  await page.goto('/')
  await openNew(page)
  await expect(page.getByRole('heading', { name: '新增紀錄' })).toBeVisible()

  const save = async (venue: string, rows: Row[]) => {
    await nav(page).getByRole('button', { name: '新增紀錄' }).click()
    await page.locator('#record-venue').fill(venue)
    for (const [i, row] of rows.entries()) await fillRow(page, i, row)
    await page.getByRole('button', { name: '存檔' }).click()
    await expect(page.getByRole('heading', { name: '紀錄明細' })).toBeVisible()
  }
  await save('樹窩', [
    { name: '阿明', score: '1200', rounds: '2' },
    { name: '小美', score: '-300', rounds: '2' },
    { name: '老王', score: '-500', rounds: '2' },
    { name: '阿華', score: '-400', rounds: '2' },
  ])
  await save('樹窩', [
    { name: '阿明', score: '-200', rounds: '3' },
    { name: '小美', score: '600', rounds: '3' },
    { name: '老王', score: '-100', rounds: '1' },
    { name: '阿華', score: '-300', rounds: '3' },
  ])
  // 手動加一個還沒上過桌的牌咖、一個還沒用過的場地
  await nav(page).getByRole('button', { name: '名單' }).click()
  await page.getByLabel('新增牌咖').fill('小陳')
  await page.getByRole('button', { name: '新增', exact: true }).click()
  await expect(page.getByText('尚未上桌')).toBeVisible()
  await page.getByRole('tab', { name: /場地/ }).click()
  await page.getByLabel('新增場地').fill('公司')
  await page.getByRole('button', { name: '新增', exact: true }).click()
  await expect(page.getByText('尚未使用')).toBeVisible()

  await nav(page).getByRole('button', { name: '總覽' }).click()
  await expect(page.getByRole('heading', { name: '總覽' })).toBeVisible()
  await expect(page.locator('dl').first()).toContainText('總場數2 場')
  await expect(page.locator('dl').first()).toContainText('總將數5 將')

  const rows = page.getByTestId('standing')
  await expect(rows).toHaveCount(4)
  await expect(rows.nth(0)).toContainText('阿明')
  await expect(rows.nth(0)).toContainText('+1000')
  await expect(rows.nth(0)).toContainText('場數2')
  await expect(rows.nth(0)).toContainText('總將數5')
  await expect(rows.nth(0)).toContainText('勝率50%（1/2）')
  await expect(rows.nth(0)).toContainText('每將+200')
  await expect(rows.nth(1)).toContainText('小美')
  await expect(rows.nth(1)).toContainText('+300')
  await expect(rows.nth(3)).toContainText('阿華')
  await expect(rows.nth(3)).toContainText('-700')
  await expect(rows.nth(3)).toContainText('勝率0%（0/2）')

  // 連勝／連敗：阿華、老王兩場都輸 → 2 連敗；阿明最近一場輸、只連 1 場 → 不顯示
  await expect(rows.nth(3).getByTestId('streak')).toHaveText('❄️ 2 連敗')
  await expect(rows.filter({ hasText: '老王' }).getByTestId('streak')).toHaveText('❄️ 2 連敗')
  await expect(rows.nth(0).getByTestId('streak')).toHaveCount(0)
  await expect(rows.nth(1).getByTestId('streak')).toHaveCount(0)

  // 稱號
  const titlesOf = (i: number) => rows.nth(i).getByTestId('title')
  // 阿明有 6 個稱號：先顯示 4 個，其他收在 +2 裡（老王只打 3 將，總將數不是大家都一樣，所以有耐力王）
  await expect(titlesOf(0)).toHaveText([
    '👑 牌王',
    '🏆 冠軍收集者 ×1',
    '🏠 地頭蛇・樹窩',
    '💰 每將最賺',
  ])
  await rows.nth(0).getByRole('button', { name: '顯示其他 2 個稱號' }).click()
  await expect(titlesOf(0)).toHaveCount(6)
  await expect(titlesOf(0).nth(4)).toHaveText('🚀 單場爆發 +1200')
  await expect(titlesOf(0).nth(5)).toHaveText('⏳ 耐力王')
  // 小美只有 1 個，不需要收合
  await expect(rows.nth(1).getByRole('button', { name: /稱號/ })).toHaveCount(0)
  await expect(titlesOf(1)).toContainText(['🏆 冠軍收集者 ×1'])
  await expect(rows.filter({ hasText: '老王' }).getByTestId('title')).toContainText([
    '💣 單場重傷 -500',
  ])
  await expect(titlesOf(3)).toContainText(['💸 慈善家'])
  // 大家場數一樣，不頒全勤獎
  await expect(page.getByTestId('title').filter({ hasText: '全勤獎' })).toHaveCount(0)

  await page.getByText('稱號說明').click()
  await expect(page.getByText('超過 30 天沒上桌')).toBeVisible()

  const players = page.getByLabel('牌咖標籤')
  await expect(players.getByRole('listitem')).toHaveCount(5)
  await expect(players.getByRole('listitem').filter({ hasText: '阿明' })).toContainText('2 場')
  await expect(players.getByRole('listitem').filter({ hasText: '小陳' })).toContainText('0 場')
  const venues = page.getByLabel('場地標籤')
  await expect(venues.getByRole('listitem').filter({ hasText: '樹窩' })).toContainText('2 場')
  await expect(venues.getByRole('listitem').filter({ hasText: '公司' })).toContainText('0 場')
  void fake
})

test('稱號超過 4 個時收成 +N，可以展開與收合', async ({ page, fake }) => {
  const mk = (id: string, date: string, venue: string | null, ps: Record<string, number>) => ({
    id,
    date,
    venue,
    house_fee: null,
    house_fee_in_total: false,
    created_at: date,
    updated_at: date,
    deleted_at: null,
    record_players: Object.entries(ps).map(([name, score], i) => ({
      id: `${id}${i}`,
      position: i + 1,
      name,
      score,
      rounds: 1,
    })),
  })
  // 大樹幾乎每場都贏，會拿到 9 個稱號
  fake.records = [
    mk('a', '2026-08-01', null, { 大樹: 100, 小美: -100, 阿明: 0, 老王: 0 }),
    mk('b', '2026-09-01', '樹窩', { 大樹: 500, 小美: -200, 老王: -200, 阿華: -100 }),
    mk('c', '2026-09-02', '樹窩', { 大樹: 300, 小美: -100, 老王: -100, 阿華: -100 }),
    mk('d', '2026-09-03', null, { 大樹: -100, 小美: 300, 老王: -100, 阿華: -100 }),
    mk('e', '2026-09-04', null, { 大樹: 400, 小美: -100, 老王: -200, 阿華: -100 }),
    mk('f', '2026-09-05', null, { 大樹: 200, 小美: 0, 老王: -100, 阿華: -100 }),
    mk('g', '2026-09-06', null, { 大樹: 100, 小美: -100, 老王: 0, 阿華: 100, 小陳: -100 }),
  ]
  await page.goto('/')
  const top = page.getByTestId('standing').first()
  await expect(top).toContainText('大樹')
  await expect(top.getByTestId('title')).toHaveCount(4)
  await expect(top.getByTestId('title').first()).toHaveText('👑 牌王')

  const more = top.getByRole('button', { name: '顯示其他 5 個稱號' })
  await expect(more).toHaveText('+5')
  await more.click()
  await expect(top.getByTestId('title')).toHaveCount(9)
  await expect(top.getByTestId('title').last()).toHaveText('🎢 雲霄飛車')

  await top.getByRole('button', { name: '收合稱號' }).click()
  await expect(top.getByTestId('title')).toHaveCount(4)
})

test.describe('牌群成員與設定', () => {
  async function openGroupPage(page: Page) {
    await page.goto('/')
    await page.getByRole('button', { name: '帳號與牌群' }).click()
    await page.getByRole('button', { name: '牌群成員與設定' }).click()
    await expect(page.getByRole('heading', { name: '牌群成員與設定' })).toBeVisible()
  }
  const confirmWith = (page: Page, label: string) =>
    page.getByRole('alertdialog').getByRole('button', { name: label }).click()

  test('成員超過 6 位時先收合，只顯示 5 位（自己一定在），可以展開與收合', async ({ page, fake }) => {
    for (let i = 1; i <= 6; i++) fake.addMember(`u-extra${i}`, 'viewer')
    await openGroupPage(page)
    const section = page.getByRole('region', { name: '成員（9）' })
    await expect(section.getByTestId('member')).toHaveCount(5)
    await expect(section.getByTestId('member').first()).toContainText('（你）')
    await section.getByRole('button', { name: '顯示全部 9 位成員 ▾' }).click()
    await expect(section.getByTestId('member')).toHaveCount(9)
    await section.getByRole('button', { name: '收合成員 ▴' }).click()
    await expect(section.getByTestId('member')).toHaveCount(5)
  })

  test('管理員：看到成員與 email，改角色、移除成員', async ({ page, fake }) => {
    await openGroupPage(page)
    await expect(page.getByTestId('member')).toHaveCount(3)
    await expect(page.getByTestId('member').first()).toContainText('管理員小明（你）')
    await expect(page.getByTestId('member').first()).toContainText('admin@example.com')

    await page.getByLabel('唯讀老王的角色').selectOption('member')
    await expect(page.getByRole('status')).toContainText('已把 唯讀老王 改成一般成員')
    expect(fake.members.find((m) => m.user_id === VIEWER)?.role).toBe('member')

    await page.getByRole('button', { name: '移除 成員小美' }).click()
    await confirmWith(page, '移除')
    await expect(page.getByTestId('member')).toHaveCount(2)
    expect(fake.members.some((m) => m.user_id === MEMBER)).toBe(false)
  })

  test('唯一的管理員不能把自己降級或退出', async ({ page, fake }) => {
    await openGroupPage(page)
    await page.getByLabel('管理員小明的角色').selectOption('viewer')
    await confirmWith(page, '改角色')
    await expect(page.getByRole('alert')).toContainText('牌群至少要有一位管理員')
    await expect(page.getByLabel('管理員小明的角色')).toHaveValue('admin')

    await page.getByRole('button', { name: '退出牌群' }).click()
    await expect(page.getByRole('alertdialog')).toContainText('你是唯一的管理員')
    await confirmWith(page, '退出')
    await expect(page.getByRole('alert')).toContainText('牌群至少要有一位管理員')
    expect(fake.members.find((m) => m.user_id === ADMIN)?.role).toBe('admin')
  })

  test('邀請：選角色產生連結、列出、作廢', async ({ page, fake }) => {
    await openGroupPage(page)
    await page.getByRole('radiogroup', { name: '邀請的角色' }).getByRole('radio', { name: /^唯讀成員/ }).click()
    await page.getByRole('button', { name: '產生唯讀成員邀請連結' }).click()
    const link = page.getByLabel('新的邀請連結')
    await expect(link).toContainText('/join/')
    const invite = fake.invites.at(-1)!
    expect(invite.role).toBe('viewer')
    await expect(link).toHaveText(`http://localhost:5199/join/${invite.token}`)
    await expect(page.getByTestId('invite')).toHaveCount(1)
    await expect(page.getByTestId('invite')).toContainText('唯讀成員')

    await page.getByTestId('invite').getByRole('button', { name: '作廢' }).click()
    await confirmWith(page, '作廢')
    await expect(page.getByTestId('invite')).toHaveCount(0)
    await expect(page.getByLabel('新的邀請連結')).toHaveCount(0)
    expect(invite.revoked).toBe(true)
  })

  test('改牌群名稱，頁首與選單跟著變', async ({ page, fake }) => {
    await openGroupPage(page)
    await page.getByRole('textbox', { name: '牌群名稱' }).fill('樹兔姆聯盟 2')
    await page.getByRole('button', { name: '儲存' }).click()
    await expect(page.getByRole('status')).toContainText('已更新牌群名稱')
    expect(fake.groups[0].name).toBe('樹兔姆聯盟 2')
    await page.getByRole('button', { name: '返回' }).click()
    await expect(page.getByTestId('group-name')).toHaveText('樹兔姆聯盟 2')
  })

  test('看板連結：關閉後舊連結失效，重新開啟是新的連結', async ({ page, fake, browser }) => {
    await openGroupPage(page)
    await expect(page.getByLabel('看板連結網址')).toHaveText(`http://localhost:5199/s/${SHARE_TOKEN}`)
    await page.getByRole('button', { name: '關閉連結' }).click()
    await confirmWith(page, '關閉')
    await expect(page.getByRole('button', { name: '開啟看板連結' })).toBeVisible()
    expect(fake.groups[0].share_token).toBeNull()

    await page.getByRole('button', { name: '開啟看板連結' }).click()
    const token = fake.groups[0].share_token!
    expect(token).not.toBe(SHARE_TOKEN)
    await expect(page.getByLabel('看板連結網址')).toHaveText(`http://localhost:5199/s/${token}`)

    const other = await browser.newContext()
    await fake.attach(other)
    const viewer = await other.newPage()
    await viewer.goto(`/s/${SHARE_TOKEN}`)
    await expect(viewer.getByRole('alert')).toContainText('看板連結無效或已關閉')
    await viewer.goto(`/s/${token}`)
    await expect(viewer.getByTestId('group-name')).toHaveText(GROUP_NAME)
    await other.close()
  })

  test.describe('一般成員', () => {
    test.use({ signedInAs: MEMBER })

    test('只看得到成員名單（沒有 email），可以退出牌群', async ({ page, fake }) => {
      await openGroupPage(page)
      await expect(page.getByTestId('member')).toHaveCount(3)
      await expect(page.getByTestId('member').first()).not.toContainText('@')
      await expect(page.getByLabel(/的角色$/)).toHaveCount(0)
      await expect(page.getByRole('button', { name: /^移除/ })).toHaveCount(0)
      await expect(page.getByRole('radiogroup', { name: '邀請的角色' })).toHaveCount(0)
      await expect(page.getByLabel('看板連結網址')).toHaveCount(0)

      await page.getByRole('button', { name: '退出牌群' }).click()
      await confirmWith(page, '退出')
      // 沒有其他牌群：回到建立牌群
      await expect(page.getByText('你還沒有加入任何牌群')).toBeVisible()
      expect(fake.members.some((m) => m.user_id === MEMBER)).toBe(false)
    })
  })
})

test.describe('總覽的賽季', () => {
  test('戰績排行預設看本賽季（今年），可以切到去年或全部', async ({ page, fake }) => {
    await page.clock.setFixedTime(new Date('2026-12-16T12:00:00+08:00'))
    fake.records.push(
      { ...seedRecord('y26', '今年贏家'), date: '2026-03-01', created_at: '2026-03-01' },
      { ...seedRecord('y25', '去年贏家'), date: '2025-06-01', created_at: '2025-06-01' },
    )
    await page.goto('/')
    const season = page.getByLabel('賽季')
    await expect(season).toHaveValue('2026')
    await expect(season.locator('option:checked')).toHaveText('2026 賽季（本賽季）')
    const names = page.getByTestId('standing')
    await expect(names.first()).toContainText('今年贏家')
    await expect(page.getByRole('list', { name: '戰績排行' })).not.toContainText('去年贏家')

    await season.selectOption('2025')
    await expect(names.first()).toContainText('去年贏家')
    await expect(page.getByRole('list', { name: '戰績排行' })).not.toContainText('今年贏家')

    await season.selectOption('all')
    await expect(page.getByRole('list', { name: '戰績排行' })).toContainText('今年贏家')
    await expect(page.getByRole('list', { name: '戰績排行' })).toContainText('去年贏家')
  })

  test('新的一年還沒紀錄時，本賽季顯示還沒有紀錄', async ({ page, fake }) => {
    await page.clock.setFixedTime(new Date('2027-01-02T12:00:00+08:00'))
    fake.records.push({ ...seedRecord('y26', '今年贏家'), date: '2026-03-01', created_at: '2026-03-01' })
    await page.goto('/')
    await expect(page.getByLabel('賽季')).toHaveValue('2027')
    await expect(page.getByText('這個賽季還沒有紀錄')).toBeVisible()
    await page.getByLabel('賽季').selectOption('2026')
    await expect(page.getByTestId('standing').first()).toContainText('今年贏家')
  })
})

test.describe('頭像選單的邀請朋友', () => {
  test('管理員點「邀請朋友」直接到邀請區塊，可以產生連結', async ({ page, fake }) => {
    await page.goto('/')
    await page.getByRole('button', { name: '帳號與牌群' }).click()
    await page.getByRole('dialog', { name: '帳號與牌群' }).getByRole('button', { name: '邀請朋友' }).click()
    await expect(page.getByRole('heading', { name: '牌群成員與設定' })).toBeVisible()
    const invite = page.getByRole('region', { name: '邀請朋友' })
    await expect(invite).toBeInViewport()
    await invite.getByRole('button', { name: /^產生.*邀請連結$/ }).click()
    await expect(page.getByText(/\/join\/inv-member-/).first()).toBeVisible()
    expect(fake.invites).toHaveLength(1)
  })

  test.describe('一般成員', () => {
    test.use({ signedInAs: MEMBER })

    test('沒有「邀請朋友」', async ({ page }) => {
      await page.goto('/')
      await page.getByRole('button', { name: '帳號與牌群' }).click()
      const menu = page.getByRole('dialog', { name: '帳號與牌群' })
      await expect(menu.getByRole('button', { name: '牌群成員與設定' })).toBeVisible()
      await expect(menu.getByRole('button', { name: '邀請朋友' })).toHaveCount(0)
    })
  })
})

test.describe('權限在使用中改變與其他情況', () => {
  const liveGame = (id: string, createdBy: string) => ({
    id,
    created_by: createdBy,
    date: '2026-12-15',
    venue: '樹窩',
    base_amount: 100,
    tai_amount: 20,
    first_dealer: 0,
    seats: ['阿明', '小美', '老王', '阿華'],
    house_fee_mode: 'none' as const,
    house_fee_amount: null,
    house_fee_times: null,
    allow_multi_win: true,
    status: 'playing' as const,
    created_at: '2026-12-15T10:00:00.000Z',
    updated_at: '2026-12-15T10:00:00.000Z',
    live_game_hands: [] as FakeSupabase['liveGames'][number]['live_game_hands'],
  })

  test.describe('一般成員', () => {
    test.use({ signedInAs: MEMBER })

    test('在別處被改成唯讀：存檔被擋下，畫面變成唯讀', async ({ page, fake }) => {
      await page.goto('/')
      await openNew(page)
      await ensureVenue(page)
      for (const [i, row] of FIVE.slice(0, 4).entries()) await fillRow(page, i, row)
      await page.getByLabel('第 4 位玩家金額').fill('-400')
      fake.members.find((m) => m.user_id === MEMBER)!.role = 'viewer'
      await page.getByRole('button', { name: '存檔' }).click()
      await expect(page.getByRole('alert')).toContainText('你沒有權限做這件事')
      await expect(page.getByText('你在這個牌群是唯讀成員')).toBeVisible()
      await expect(nav(page).getByRole('button', { name: '新增紀錄' })).toHaveCount(0)
      expect(fake.records).toHaveLength(0)
    })

    test('在別處被移出牌群：寫入被擋下，離開這個牌群', async ({ page, fake }) => {
      fake.records.push({ ...seedRecord('r1', '阿明'), created_by: MEMBER })
      await page.goto('/')
      await nav(page).getByRole('button', { name: '歷史紀錄' }).click()
      await page.getByTestId('record-card').click()
      fake.members = fake.members.filter((m) => m.user_id !== MEMBER)
      await page.getByRole('button', { name: '刪除' }).click()
      await page.getByRole('alertdialog').getByRole('button', { name: '刪除' }).click()
      // 沒有其他牌群：回到建立牌群
      await expect(page.getByText('你還沒有加入任何牌群')).toBeVisible()
      expect(fake.records[0].deleted_at).toBeNull()
    })

    test('編輯自己記的紀錄可以存', async ({ page, fake }) => {
      fake.records.push({ ...seedRecord('r1', '阿明'), created_by: MEMBER })
      await page.goto('/')
      await nav(page).getByRole('button', { name: '歷史紀錄' }).click()
      await page.getByTestId('record-card').click()
      await page.getByRole('button', { name: '編輯' }).click()
      await page.getByLabel('第 1 位玩家金額').fill('200')
      await page.getByLabel('第 2 位玩家金額').fill('0')
      await page.getByRole('button', { name: '儲存修改' }).click()
      await expect(page.getByRole('heading', { name: '紀錄明細' })).toBeVisible()
      expect(fake.records[0].record_players.map((p) => p.score)).toEqual([200, 0, -100, -100])
      expect(fake.records[0].created_by).toBe(MEMBER)
    })
  })

  test.describe('唯讀成員', () => {
    test.use({ signedInAs: VIEWER })

    test('進行中的牌局只能看', async ({ page, fake }) => {
      fake.liveGames.push(liveGame('g-live', ADMIN))
      await page.goto('/')
      await page.getByRole('button', { name: /牌局進行中/ }).click()
      await expect(page.getByRole('heading', { name: '牌局進行中' })).toBeVisible()
      await expect(page.getByRole('button', { name: /^記一把：/ })).toHaveCount(0)
      await page.getByRole('navigation', { name: '牌局分頁' }).getByRole('button', { name: '數據統計' }).click()
      await expect(page.getByRole('button', { name: '結束牌局…' })).toHaveCount(0)
      await expect(page.getByRole('button', { name: '放棄這場牌局' })).toHaveCount(0)
    })
  })

  test('管理員結束一般成員開的牌局：紀錄算開局的人記的', async ({ page, fake }) => {
    const game = liveGame('g-live', MEMBER)
    game.live_game_hands = [
      { hand_no: 1, seats: game.seats, result: 'self_draw', winner_seats: [1], tais: [1], loser_seat: null, top_up: [0, 0, 0, 0] },
    ]
    fake.liveGames.push(game)
    await page.goto('/')
    await page.getByRole('button', { name: /牌局進行中/ }).click()
    await page.getByRole('button', { name: '統計/結算' }).click()
    await page.getByRole('dialog', { name: '本場結果' }).getByRole('button', { name: '結束牌局…' }).click()
    const finish = page.getByRole('dialog', { name: '結束牌局' })
    await finish.getByLabel('東錢金額').fill('100')
    await finish.getByRole('button', { name: '存成紀錄' }).click()
    await expect(page.getByRole('heading', { name: '紀錄明細' })).toBeVisible()
    await expect(page.getByTestId('recorded-by')).toHaveText('記錄者：成員小美')
    expect(fake.records.at(-1)?.created_by).toBe(MEMBER)
  })

  test('瀏覽器上一頁可以回到前一個牌群', async ({ page, fake }) => {
    fake.groups.push({ id: 'g2', name: '第二群', share_token: null })
    fake.addMember(ADMIN, 'member', 'g2')
    await page.goto('/')
    await expect(page.getByTestId('group-name')).toHaveText(GROUP_NAME)
    await page.getByRole('button', { name: '帳號與牌群' }).click()
    await page.getByRole('button', { name: /第二群/ }).click()
    await expect(page.getByTestId('group-name')).toHaveText('第二群')
    await expect(page).toHaveURL(/\/g\/g2$/)
    await page.goBack()
    await expect(page.getByTestId('group-name')).toHaveText(GROUP_NAME)
  })

  test.describe('新帳號', () => {
    test.use({ signedInAs: NEWBIE })

    test('邀請在打開後被作廢：按加入顯示原因', async ({ page, fake }) => {
      const token = fake.addInvite('member')
      await page.goto(`/join/${token}`)
      await expect(page.getByTestId('invite-group')).toHaveText(GROUP_NAME)
      fake.invites.find((i) => i.token === token)!.revoked = true
      await page.getByRole('button', { name: '加入' }).click()
      await expect(page.getByRole('alert')).toContainText('邀請連結無效或已過期')
      expect(fake.members.some((m) => m.user_id === NEWBIE)).toBe(false)
    })
  })
})

/** 一筆四人紀錄，第一位是 winner */
function seedRecord(id: string, winner: string) {
  return {
    id,
    date: '2026-09-01',
    venue: '樹窩',
    house_fee: null,
    house_fee_in_total: false,
    created_at: '2026-09-01',
    updated_at: '2026-09-01',
    deleted_at: null,
    record_players: [winner, '路人甲', '路人乙', '路人丙'].map((name, i) => ({
      id: `${id}${i}`,
      position: i + 1,
      name,
      score: i === 0 ? 300 : -100,
      rounds: 1,
    })),
  }
}

/** 直接在假的資料庫放 7 筆紀錄：大樹幾乎都贏 */
function seedSeason(fake: FakeSupabase) {
  const mk = (id: string, date: string, venue: string | null, ps: Record<string, number>) => ({
    id,
    date,
    venue,
    house_fee: null,
    house_fee_in_total: false,
    created_at: date,
    updated_at: date,
    deleted_at: null,
    record_players: Object.entries(ps).map(([name, score], i) => ({
      id: `${id}${i}`,
      position: i + 1,
      name,
      score,
      rounds: 1,
    })),
  })
  fake.records = [
    mk('a', '2026-08-01', null, { 大樹: 100, 小美: -100, 阿明: 0, 老王: 0 }),
    mk('b', '2026-09-01', '樹窩', { 大樹: 500, 小美: -200, 老王: -200, 阿華: -100 }),
    mk('c', '2026-09-02', '樹窩', { 大樹: 300, 小美: -100, 老王: -100, 阿華: -100 }),
    mk('d', '2026-09-03', '公司', { 大樹: -100, 小美: 300, 老王: -100, 阿華: -100 }),
    mk('e', '2026-09-04', null, { 大樹: 400, 小美: -100, 老王: -200, 阿華: -100 }),
    mk('f', '2026-09-05', null, { 大樹: 200, 小美: 0, 老王: -100, 阿華: -100 }),
    mk('g', '2026-09-06', null, { 大樹: 100, 小美: -100, 老王: 0, 阿華: 100, 小陳: -100 }),
  ]
  fake.players = ['大樹', '小美', '老王', '阿華', '小陳', '阿明'].map((name) => ({
    name,
    last_used: '2026-09-06',
    created_at: '2026-08-01',
  }))
  fake.players.push({ name: '新來的', last_used: null, created_at: '2026-09-10' })
}

test('戰績排行顯示剋星與提款機', async ({ page, fake }) => {
  seedSeason(fake)
  await page.goto('/')
  // 用名字按鈕找列，避免「剋星：大樹」這種標籤文字也被比對到
  const row = (name: string) =>
    page
      .getByTestId('standing')
      .filter({ has: page.getByRole('button', { name: `查看 ${name} 的個人數據` }) })
  // 大樹對老王 6 勝 0 負 1 平，淨勝最多
  await expect(row('大樹').getByTestId('atm')).toHaveText('🏧 提款機：老王')
  await expect(row('大樹').getByTestId('nemesis')).toHaveCount(0)
  // 小美對大樹 1 勝 6 負
  await expect(row('小美').getByTestId('nemesis')).toHaveText('😈 剋星：大樹')
  // 小陳只打 1 場，同桌不到 3 場
  await expect(row('小陳').getByTestId('nemesis')).toHaveCount(0)
  await expect(row('小陳').getByTestId('atm')).toHaveCount(0)
})

test('個人頁：數據、名次分布、最近場次、對戰、場地、每月', async ({ page, fake }) => {
  seedSeason(fake)
  await page.goto('/')
  await page.getByRole('button', { name: '查看 大樹 的個人數據' }).click()
  await expect(page.getByRole('heading', { level: 1, name: '大樹' })).toBeVisible()
  await expect(nav(page).getByRole('button', { name: '總覽' })).toHaveAttribute('aria-current', 'page')

  // A. 頁首：稱號全部展開，不收合
  const header = page.getByRole('region', { name: '個人總覽' })
  await expect(header).toContainText('+1500')
  await expect(header).toContainText('第 1 名')
  await expect(header.getByTestId('streak')).toHaveText('🔥 3 連勝')
  await expect(header.getByTestId('title')).toHaveCount(9)
  await expect(header.getByRole('button', { name: /稱號/ })).toHaveCount(0)
  await expect(header.getByTestId('atm')).toHaveText('🏧 提款機：老王')

  // B. 數據格
  const stats = page.getByLabel('個人數據')
  await expect(stats).toContainText('場數7')
  await expect(stats).toContainText('冠軍6 次')
  await expect(stats).toContainText('單場最高+500')
  await expect(stats).toContainText('單場最低-100')
  await expect(stats).toContainText('平均名次1.1')

  // C. 名次分布
  const ranks = page.getByLabel('名次分布')
  await expect(ranks.getByRole('listitem').nth(0)).toContainText('6 次')
  await expect(ranks.getByRole('listitem').nth(1)).toContainText('1 次')

  // D. 走勢圖
  await expect(page.getByRole('img', { name: /共 7 場，目前 \+1500/ })).toBeVisible()

  // F. 對戰分析
  const h2h = (name: string) => page.getByTestId('h2h').filter({ hasText: name })
  await expect(h2h('小美')).toContainText('6 勝 1 負')
  await expect(h2h('老王')).toContainText('6 勝 0 負 1 平')
  await expect(h2h('老王')).toContainText('🏧')

  // G. 場地：樹窩 2 場 +800 是主場；公司只有 1 場，不算客場魔咒
  await expect(page.getByTestId('home')).toHaveText('🏠 主場：樹窩')
  await expect(page.getByTestId('away')).toHaveCount(0)
  await expect(page.getByTestId('venue-stat').filter({ hasText: '樹窩' })).toContainText('+800')

  // H. 每月
  const months = page.getByLabel('每月表現')
  await expect(months.getByRole('listitem').nth(0)).toContainText('2026/08')
  await expect(months.getByRole('listitem').nth(0)).toContainText('+100')
  await expect(months.getByRole('listitem').nth(1)).toContainText('+1400')
  await expect(months.getByRole('listitem').nth(1)).toContainText('6 場')
})

test('個人頁：點最近場次、點對手，返回鍵回到上一頁', async ({ page, fake }) => {
  seedSeason(fake)
  await page.goto('/')
  await page.getByRole('button', { name: '查看 大樹 的個人數據' }).click()

  // E. 最近場次，新到舊
  const recent = page.getByLabel('最近場次').getByRole('button')
  await expect(recent).toHaveCount(7)
  await expect(recent.first()).toContainText('2026/09/06')
  await recent.first().click()
  await expect(page.getByRole('heading', { name: '紀錄明細' })).toBeVisible()
  await page.getByRole('button', { name: '返回' }).click()
  await expect(page.getByRole('heading', { level: 1, name: '大樹' })).toBeVisible()

  // 點對手進對手的個人頁，再返回
  await page.getByTestId('h2h').filter({ hasText: '小美' }).getByRole('button').click()
  await expect(page.getByRole('heading', { level: 1, name: '小美' })).toBeVisible()
  await expect(page.getByRole('region', { name: '個人總覽' }).getByTestId('nemesis')).toHaveText(
    '😈 剋星：大樹',
  )
  await page.getByRole('button', { name: '返回' }).click()
  await expect(page.getByRole('heading', { level: 1, name: '大樹' })).toBeVisible()
  await page.getByRole('button', { name: '返回' }).click()
  await expect(page.getByRole('heading', { name: '總覽' })).toBeVisible()
})

test('從名單和總覽標籤都能進個人頁；沒上過桌的不能點', async ({ page, fake }) => {
  seedSeason(fake)
  await page.goto('/')
  await page.getByLabel('牌咖標籤').getByRole('button', { name: /老王/ }).click()
  await expect(page.getByRole('heading', { level: 1, name: '老王' })).toBeVisible()

  await nav(page).getByRole('button', { name: '名單' }).click()
  await expect(page.getByRole('button', { name: '查看 新來的 的個人數據' })).toHaveCount(0)
  await page.getByRole('button', { name: '查看 阿華 的個人數據' }).click()
  await expect(page.getByRole('heading', { level: 1, name: '阿華' })).toBeVisible()
  await expect(nav(page).getByRole('button', { name: '名單' })).toHaveAttribute('aria-current', 'page')
  await page.getByRole('button', { name: '返回' }).click()
  await expect(page.getByRole('heading', { name: '牌咖與場地' })).toBeVisible()
})

/** 一筆紀錄：分數依序給 names */
function linkRecord(id: string, groupId: string, date: string, scores: Record<string, number>) {
  return {
    id,
    group_id: groupId,
    date,
    venue: groupId === GROUP_ID ? '樹窩' : '公司',
    house_fee: null,
    house_fee_in_total: false,
    created_at: date,
    updated_at: date,
    deleted_at: null,
    record_players: Object.entries(scores).map(([name, score], i) => ({
      id: `${id}-${i}`,
      position: i + 1,
      name,
      score,
      rounds: 2,
    })),
  }
}

/** 兩個牌群：樹兔姆聯盟的 AA、公司牌群的小明都是管理員 */
function seedTwoGroups(fake: FakeSupabase) {
  fake.groups.push({ id: 'g2', name: '公司牌群', share_token: null })
  fake.members.push({
    group_id: 'g2',
    user_id: ADMIN,
    role: 'member',
    joined_at: '2026-02-01T00:00:00Z',
  })
  fake.players.push(
    {
      name: 'AA',
      last_used: '2026-12-15',
      created_at: '2026-01-01',
      group_id: GROUP_ID,
      user_id: ADMIN,
    },
    {
      name: 'BB',
      last_used: '2026-12-15',
      created_at: '2026-01-01',
      group_id: GROUP_ID,
    },
    {
      name: '小明',
      last_used: '2026-11-02',
      created_at: '2026-01-01',
      group_id: 'g2',
      user_id: ADMIN,
    },
  )
  fake.records.push(
    linkRecord('a1', GROUP_ID, '2026-12-14', {
      AA: -140,
      BB: 100,
      CC: 40,
      DD: 0,
    }),
    linkRecord('a2', GROUP_ID, '2026-12-15', { AA: 0, BB: 0, CC: 0, DD: 0 }),
    linkRecord('b1', 'g2', '2026-11-02', { 小明: 300, BB: -300, X: 0, Y: 0 }),
    linkRecord('a0', GROUP_ID, '2026-10-01', {
      BB: 100,
      CC: -100,
      DD: 0,
      EE: 0,
    }),
  )
}

async function openMe(page: Page) {
  await page.getByRole('button', { name: '帳號與牌群' }).click()
  await page.getByRole('dialog', { name: '帳號與牌群' }).getByRole('button', { name: '我的戰績' }).click()
  await expect(page.getByRole('heading', { name: '我的戰績' })).toBeVisible()
}

test.describe('牌咖頭像', () => {
  const roster = async (page: Page) => {
    await page.goto('/')
    await nav(page).getByRole('button', { name: '名單' }).click()
  }
  const pick = (page: Page, label: string) =>
    page.getByRole('dialog', { name: /頭像/ }).getByRole('radio', { name: label }).click()
  const confirm = (page: Page) => page.getByRole('dialog', { name: /頭像/ }).getByRole('button', { name: '確定' }).click()
  const avatarOf = (fake: FakeSupabase, name: string) => fake.players.find((p) => p.name === name)?.avatar ?? null

  test.describe('管理員', () => {
    test.use({ signedInAs: ADMIN })

    test('新增牌咖時選頭像；名單上點頭像可以換、可以取消', async ({ page, fake }) => {
      await roster(page)
      await page.getByRole('button', { name: '選擇新牌咖的頭像' }).click()
      await pick(page, '招財貓')
      await confirm(page)
      await page.getByLabel('新增牌咖').fill('阿明')
      await page.getByRole('button', { name: '新增', exact: true }).click()
      const list = page.getByRole('list', { name: '牌咖名單' })
      await expect(list.locator('img[data-avatar="lucky-cat"]')).toBeVisible()
      expect(avatarOf(fake, '阿明')).toBe('lucky-cat')

      await page.getByRole('button', { name: '幫 阿明 換頭像' }).click()
      await expect(page.getByRole('dialog', { name: '選擇「阿明」的頭像' })).toBeVisible()
      await pick(page, '一萬')
      await confirm(page)
      await expect(list.locator('img[data-avatar="man-1"]')).toBeVisible()
      expect(avatarOf(fake, '阿明')).toBe('man-1')

      // 再點一次選到的取消，顯示名字第一個字
      await page.getByRole('button', { name: '幫 阿明 換頭像' }).click()
      await pick(page, '一萬')
      await confirm(page)
      await expect(list.locator('img[data-avatar]')).toHaveCount(0)
      expect(avatarOf(fake, '阿明')).toBeNull()
    })
  })

  test.describe('唯讀成員', () => {
    test.use({ signedInAs: VIEWER })

    test('只能換連結到自己的牌咖的頭像', async ({ page, fake }) => {
      fake.players.push(
        { name: 'AA', last_used: null, created_at: '2026-01-01', group_id: GROUP_ID, user_id: VIEWER },
        { name: 'BB', last_used: null, created_at: '2026-01-02', group_id: GROUP_ID, avatar: 'tree-oak' },
      )
      await roster(page)
      await expect(page.getByRole('button', { name: '幫 BB 換頭像' })).toHaveCount(0)
      await expect(page.getByRole('list', { name: '牌咖名單' }).locator('img[data-avatar="tree-oak"]')).toBeVisible()
      await page.getByRole('button', { name: '幫 AA 換頭像' }).click()
      await pick(page, '紅包')
      await confirm(page)
      await expect(page.getByRole('list', { name: '牌咖名單' }).locator('img[data-avatar="lucky-redpacket"]')).toBeVisible()
      expect(avatarOf(fake, 'AA')).toBe('lucky-redpacket')
    })
  })
})

test.describe('引導連結牌咖', () => {
  const addPlayers = (fake: FakeSupabase, names: string[]) =>
    fake.players.push(...names.map((name) => ({ name, last_used: null, created_at: '2026-01-01', group_id: GROUP_ID })))
  const linkedTo = (fake: FakeSupabase, userId: string) => fake.players.find((p) => p.user_id === userId)?.name

  test.describe('剛加入', () => {
    test.use({ signedInAs: NEWBIE })

    test('加入後問是哪一位；名字跟帳號一樣時直接問「你是 X 嗎？」', async ({ page, fake }) => {
      addPlayers(fake, ['阿明', '新朋友', '老王'])
      const token = fake.addInvite('member')
      await page.goto(`/join/${token}`)
      await page.getByRole('button', { name: '加入' }).click()
      const dialog = page.getByRole('dialog', { name: '你是名單上的哪一位？' })
      await expect(dialog.getByTestId('link-guess')).toContainText('你是 新朋友 嗎？')
      await dialog.getByRole('button', { name: '對，這是我' }).click()
      // 連結好接著選頭像
      const avatar = page.getByRole('dialog', { name: '幫自己選個頭像' })
      await expect(avatar.getByTestId('link-done')).toContainText('已連結「新朋友」')
      expect(linkedTo(fake, NEWBIE)).toBe('新朋友')
      await expect(avatar.getByRole('button', { name: '用這個頭像' })).toBeDisabled()
      await avatar.getByRole('radio', { name: '招財貓' }).click()
      await expect(avatar.getByTestId('link-done').locator('img[data-avatar="lucky-cat"]')).toBeVisible()
      await avatar.getByRole('button', { name: '用這個頭像' }).click()
      await expect(avatar).toHaveCount(0)
      await expect.poll(() => fake.players.find((p) => p.name === '新朋友')?.avatar).toBe('lucky-cat')
      await expect(page.getByTestId('link-banner')).toHaveCount(0)
    })

    test('猜不到就從清單選；我不在名單上之後不再提醒', async ({ page, fake }) => {
      addPlayers(fake, ['阿明', '老王'])
      const token = fake.addInvite('viewer')
      await page.goto(`/join/${token}`)
      await page.getByRole('button', { name: '加入' }).click()
      const dialog = page.getByRole('dialog', { name: '你是名單上的哪一位？' })
      await expect(dialog.getByTestId('link-guess')).toHaveCount(0)
      await expect(dialog.getByRole('list', { name: '選擇你的牌咖' })).toContainText('阿明')
      await dialog.getByRole('button', { name: '我不在名單上' }).click()
      await expect(dialog).toHaveCount(0)
      await expect(page.getByTestId('link-banner')).toHaveCount(0)
      await page.reload()
      await expect(page.getByTestId('group-name')).toBeVisible()
      await expect(page.getByTestId('link-banner')).toHaveCount(0)
      expect(linkedTo(fake, NEWBIE)).toBeUndefined()
    })
  })

  test.describe('已經是成員', () => {
    test.use({ signedInAs: MEMBER })

    test('總覽提醒：按選擇從清單連結，提醒消失', async ({ page, fake }) => {
      addPlayers(fake, ['阿明', '小美'])
      await page.goto('/')
      const banner = page.getByTestId('link-banner')
      await expect(banner).toContainText('連結你的牌咖')
      await banner.getByRole('button', { name: '選擇' }).click()
      // 帳號名字「成員小美」包含「小美」
      const dialog = page.getByRole('dialog', { name: '你是名單上的哪一位？' })
      await expect(dialog.getByTestId('link-guess')).toContainText('小美')
      await dialog.getByRole('button', { name: '阿明' }).click()
      // 先不選頭像
      const avatar = page.getByRole('dialog', { name: '幫自己選個頭像' })
      await avatar.getByRole('button', { name: '之後再選' }).click()
      await expect(avatar).toHaveCount(0)
      await expect(banner).toHaveCount(0)
      expect(linkedTo(fake, MEMBER)).toBe('阿明')
      expect(fake.players.find((p) => p.name === '阿明')?.avatar ?? null).toBeNull()
    })

    test('總覽提醒按 ✕ 之後不再出現；之後再說只關掉視窗', async ({ page, fake }) => {
      addPlayers(fake, ['阿明'])
      await page.goto('/')
      const banner = page.getByTestId('link-banner')
      await banner.getByRole('button', { name: '選擇' }).click()
      await page.getByRole('button', { name: '之後再說' }).click()
      await expect(banner).toBeVisible()
      await page.getByRole('button', { name: '不再提醒連結牌咖' }).click()
      await expect(banner).toHaveCount(0)
      await page.reload()
      await expect(page.getByTestId('group-name')).toBeVisible()
      await expect(banner).toHaveCount(0)
    })

    test('我的戰績沒連結時：直接選牌群裡的牌咖，選完看到戰績', async ({ page, fake }) => {
      addPlayers(fake, ['阿明', '老王'])
      await page.goto('/me')
      await page.getByTestId('link-empty').getByRole('button', { name: `選擇我在「${GROUP_NAME}」的牌咖 ›` }).click()
      await page.getByRole('dialog', { name: '你是名單上的哪一位？' }).getByRole('button', { name: '老王' }).click()
      const avatar = page.getByRole('dialog', { name: '幫自己選個頭像' })
      await avatar.getByRole('radio', { name: '大橡樹' }).click()
      await avatar.getByRole('button', { name: '用這個頭像' }).click()
      await expect(avatar).toHaveCount(0)
      await expect(page.getByTestId('my-player')).toHaveText('牌咖：老王')
      expect(fake.players.find((p) => p.name === '老王')?.avatar).toBe('tree-oak')
      await expect(page.getByTestId('link-empty')).toHaveCount(0)
      expect(linkedTo(fake, MEMBER)).toBe('老王')
    })
  })
})

test.describe('牌咖連結與個人戰績', () => {
  test.describe('唯讀成員', () => {
    test.use({ signedInAs: VIEWER })

    test('在名單按「這是我」連結自己，名字旁顯示「我」；按「不是我」取消', async ({ page, fake }) => {
      fake.players.push(
        {
          name: 'AA',
          last_used: null,
          created_at: '2026-01-01',
          group_id: GROUP_ID,
        },
        {
          name: 'BB',
          last_used: null,
          created_at: '2026-01-02',
          group_id: GROUP_ID,
          user_id: MEMBER,
        },
      )
      await page.goto('/')
      await nav(page).getByRole('button', { name: '名單' }).click()
      await expect(page.getByTestId('link-hint')).toContainText('這是我')
      // 已連結別人的不能選，顯示連到誰
      await expect(page.getByRole('button', { name: 'BB 的選項' })).toHaveCount(0)
      await expect(page.getByRole('list', { name: '牌咖名單' })).toContainText('（成員小美）')

      await page.getByRole('button', { name: 'AA 的選項' }).click()
    await page.getByRole('button', { name: 'AA是我' }).click()
      await page.getByRole('alertdialog').getByRole('button', { name: '這是我' }).click()
      await expect(page.getByTestId('me-badge')).toBeVisible()
      await expect(page.getByTestId('link-hint')).toContainText('你是「AA」')
      expect(fake.players.find((p) => p.name === 'AA')?.user_id).toBe(VIEWER)
      // 已經連結了，其他人旁邊不再出現「這是我」
      await expect(page.getByRole('button', { name: /的選項$/ })).toHaveCount(1)

      await page.getByRole('button', { name: 'AA 的選項' }).click()
    await page.getByRole('button', { name: 'AA不是我' }).click()
      await expect(page.getByTestId('me-badge')).toHaveCount(0)
      expect(fake.players.find((p) => p.name === 'AA')?.user_id).toBeNull()
    })
  })

  test('管理員在名單解除別人的連結：先確認，取消就不變', async ({ page, fake }) => {
    fake.players.push(
      { name: 'AA', last_used: null, created_at: '2026-01-01', group_id: GROUP_ID },
      { name: 'BB', last_used: null, created_at: '2026-01-02', group_id: GROUP_ID, user_id: MEMBER },
    )
    const linked = () => fake.players.find((p) => p.name === 'BB')?.user_id
    await page.goto('/')
    await nav(page).getByRole('button', { name: '名單' }).click()
    const list = page.getByRole('list', { name: '牌咖名單' })
    await expect(list).toContainText('（成員小美）')

    // 沒連結的牌咖沒有這個選項
    await page.getByRole('button', { name: 'AA 的選項' }).click()
    await expect(page.getByRole('button', { name: '幫 AA 改名' })).toBeVisible()
    await expect(page.getByRole('button', { name: '解除 AA 的連結' })).toHaveCount(0)
    await page.getByRole('button', { name: '取消' }).click()

    const confirm = page.getByRole('alertdialog')
    await page.getByRole('button', { name: 'BB 的選項' }).click()
    await page.getByRole('button', { name: '解除 BB 的連結' }).click()
    await expect(confirm).toContainText('成員小美的個人戰績不會再算進這位牌咖的紀錄')
    await confirm.getByRole('button', { name: '取消' }).click()
    await expect(confirm).toHaveCount(0)
    expect(linked()).toBe(MEMBER)

    await page.getByRole('button', { name: 'BB 的選項' }).click()
    await page.getByRole('button', { name: '解除 BB 的連結' }).click()
    await confirm.getByRole('button', { name: '解除連結' }).click()
    await expect(list).not.toContainText('（成員小美）')
    await expect(list).toContainText('BB')
    expect(linked()).toBeNull()
  })

  test('管理員在成員頁改成員對應的牌咖；已連結別人的牌咖不能選', async ({ page, fake }) => {
    fake.players.push(
      {
        name: 'AA',
        last_used: null,
        created_at: '2026-01-01',
        group_id: GROUP_ID,
      },
      {
        name: 'BB',
        last_used: null,
        created_at: '2026-01-02',
        group_id: GROUP_ID,
        user_id: VIEWER,
      },
    )
    await page.goto('/')
    await page.getByRole('button', { name: '帳號與牌群' }).click()
    await page.getByRole('button', { name: '牌群成員與設定' }).click()
    const select = page.getByLabel('成員小美對應的牌咖')
    await expect(select.locator('option', { hasText: 'BB（唯讀老王）' })).toBeDisabled()
    await select.selectOption('AA')
    await expect(page.getByText('成員小美 對應到牌咖「AA」')).toBeVisible()
    expect(fake.players.find((p) => p.name === 'AA')?.user_id).toBe(MEMBER)

    await select.selectOption('')
    await expect(page.getByText('已取消 成員小美 的牌咖連結')).toBeVisible()
    expect(fake.players.find((p) => p.name === 'AA')?.user_id).toBeNull()
  })

  test.describe('一般成員', () => {
    test.use({ signedInAs: MEMBER })

    test('不能解除別人的連結', async ({ page, fake }) => {
      fake.players.push({ name: 'BB', last_used: null, created_at: '2026-01-02', group_id: GROUP_ID, user_id: VIEWER })
      await page.goto('/')
      await nav(page).getByRole('button', { name: '名單' }).click()
      await page.getByRole('button', { name: 'BB 的選項' }).click()
      await expect(page.getByRole('button', { name: 'BB 換頭像', exact: true })).toBeVisible()
      await expect(page.getByRole('button', { name: '解除 BB 的連結' })).toHaveCount(0)
    })

    test('在成員頁看到每個人對應的牌咖', async ({ page, fake }) => {
      fake.players.push({
        name: 'AA',
        last_used: null,
        created_at: '2026-01-01',
        group_id: GROUP_ID,
        user_id: ADMIN,
      })
      await page.goto('/')
      await page.getByRole('button', { name: '帳號與牌群' }).click()
      await page.getByRole('button', { name: '牌群成員與設定' }).click()
      const players = page.getByTestId('member-player')
      await expect(players.first()).toHaveText('牌咖：AA')
      await expect(players.nth(1)).toHaveText('還沒連結牌咖')
    })
  })

  test('我的戰績：跨牌群合計、可只看一個牌群、日曆、最近牌局', async ({ page, fake }) => {
    seedTwoGroups(fake)
    await page.goto('/')
    await openMe(page)
    await expect(page).toHaveURL(/\/me$/)

    const mine = page.getByTestId('my-player')
    await expect(mine).toHaveText(['牌咖：AA', '牌咖：小明'])

    const overview = page.getByRole('region', { name: '總覽' })
    await expect(page.getByTestId('my-total')).toHaveText('+160')
    await expect(overview).toContainText('3 場')
    // 打平不算勝敗：1 勝 1 敗
    await expect(overview.getByText('勝場數').locator('..')).toContainText('1')
    await expect(overview.getByText('勝場率').locator('..')).toContainText('50')

    // 日曆從最近一場的月份開始
    await expect(page.getByTestId('calendar-title')).toHaveText('2026 年 12 月')
    await expect(page.getByLabel('2026-12-14 -140')).toBeVisible()
    await page.getByRole('button', { name: '上個月' }).click()
    await expect(page.getByLabel('2026-11-02 +300')).toBeVisible()
    await page.getByRole('tab', { name: '年' }).click()
    await expect(page.getByRole('button', { name: '12 月 -140' })).toBeVisible()

    const recent = page.getByRole('region', { name: '最近牌局' })
    await expect(recent.getByRole('button')).toHaveCount(3)
    await expect(recent.getByRole('button').first()).toContainText('樹窩 · 樹兔姆聯盟')

    // 只看公司牌群
    await page.getByLabel('範圍').selectOption({ label: '公司牌群' })
    await expect(page.getByTestId('my-total')).toHaveText('+300')
    await expect(recent.getByRole('button')).toHaveCount(1)
    await expect(recent.getByRole('button').first()).not.toContainText('公司牌群')
  })

  test('我的戰績：點最近牌局進到那個牌群的紀錄明細；詳細數據沿用個人頁', async ({ page, fake }) => {
    seedTwoGroups(fake)
    await page.goto('/me')
    await expect(page.getByRole('heading', { name: '我的戰績' })).toBeVisible()

    await page.getByRole('button', { name: '詳細數據 ›' }).click()
    await expect(page.getByRole('heading', { name: '詳細數據' })).toBeVisible()
    await expect(page.getByRole('region', { name: '對戰分析' })).toContainText('BB（公司牌群）')
    await page.getByRole('button', { name: '返回' }).click()

    await page.getByRole('region', { name: '最近牌局' }).getByRole('button').nth(2).click()
    await expect(page.getByRole('heading', { name: '紀錄明細' })).toBeVisible()
    await expect(page).toHaveURL(/\/g\/g2$/)
    await expect(page.getByRole('heading', { name: '紀錄明細' })).toBeVisible()
    // 返回到這個牌群的歷史紀錄
    await page.getByRole('button', { name: '返回' }).click()
    await expect(page.getByRole('heading', { name: '歷史紀錄' })).toBeVisible()
  })

  test('還沒連結時說明怎麼連結，「去連結」直接開出選擇牌咖的視窗', async ({ page }) => {
    await page.goto('/me')
    await expect(page.getByText('還沒有連結任何牌咖')).toBeVisible()
    await page.getByRole('button', { name: '去連結 ›' }).click()
    await expect(page.getByRole('dialog', { name: '你是名單上的哪一位？' })).toBeVisible()
    await page.getByRole('button', { name: '之後再說' }).click()
    await expect(page).toHaveURL(/\/me$/)
  })
})
