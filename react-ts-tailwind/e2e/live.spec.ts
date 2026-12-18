import { expect, test as base, type Page } from '@playwright/test'
import { ADMIN, FakeSupabase, SHARE_TOKEN } from './fakeSupabase'

const test = base.extend<{ fake: FakeSupabase }>({
  // auto：沒用到 fake 的測試也要攔截請求，否則會連不到資料
  fake: [
    async ({ context }, provide) => {
      const fake = new FakeSupabase()
      const at = '2026-10-01T00:00:00.000Z'
      fake.players = ['阿明', '小美', '老王', '阿華'].map((name) => ({ name, last_used: at, created_at: at }))
      fake.venues = [{ name: '樹窩', last_used: at, created_at: at }]
      await fake.attach(context)
      await fake.signIn(context, ADMIN)
      await provide(fake)
    },
    { auto: true },
  ],
})

const nav = (page: Page) => page.getByRole('navigation')

/** 管理員登入後進新增紀錄頁 */
async function openNew(page: Page) {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '總覽' })).toBeVisible()
  await nav(page).getByRole('button', { name: '新增紀錄' }).click()
  await expect(page.getByRole('heading', { name: '新增紀錄' })).toBeVisible()
}

const recordMode = (page: Page, name: '只記結果' | '逐把計台') =>
  page.getByRole('radiogroup', { name: '記錄方式' }).getByRole('radio', { name: new RegExp(`^${name}`) })

/** 牌局畫面下方的分頁 */
async function liveTab(page: Page, name: '目前牌局' | '牌局紀錄' | '數據統計') {
  await page.getByRole('navigation', { name: '牌局分頁' }).getByRole('button', { name }).click()
}

/** 逐把計台從新增紀錄頁選「逐把計台」進去 */
async function startNewGame(page: Page) {
  await nav(page).getByRole('button', { name: '新增紀錄' }).click()
  await recordMode(page, '逐把計台').click()
}

const openPlayingGame = (page: Page) =>
  page.getByRole('button', { name: /牌局進行中/ }).first().click()

async function openLiveSetup(page: Page) {
  await openNew(page)
  await startNewGame(page)
}

const dialog = (page: Page, name: string) => page.getByRole('dialog', { name })

/** 進行中牌桌上某人的座位 */
const seatCard = (page: Page, name: string) =>
  page.getByRole('button', { name: new RegExp(`^記一把：.家 ${name}(（莊）)?$`) })

/** 牌桌上點某個門風的空位，從名單選人（或輸入新名字） */
async function seatAt(page: Page, wind: string, name: string, isNew = false) {
  await page.getByRole('button', { name: new RegExp(`^座位：${wind}家 空位`) }).click()
  const picker = dialog(page, '請選擇玩家')
  if (isNew) {
    await picker.getByRole('button', { name: '＋ 新增玩家' }).click()
    await picker.getByLabel('新玩家名字').fill(name)
  } else {
    await picker.getByRole('radio', { name }).click()
  }
  await picker.getByRole('button', { name: '確認' }).click()
  await expect(picker).toHaveCount(0)
}

/** 起莊在上方：上東（阿明）、左南（小美）、下西（老王）、右北（阿華） */
async function seatEveryone(page: Page) {
  await seatAt(page, '東', '阿明')
  await seatAt(page, '南', '小美')
  await seatAt(page, '西', '老王')
  await seatAt(page, '北', '阿華')
}

const nextStep = (page: Page) => page.getByRole('button', { name: '下一步：安排座位' }).click()

test.describe('逐把計台：開局', () => {
  test('先設定規則，再到牌桌上加入玩家、設定莊家後開局', async ({ page, fake }) => {
    await openLiveSetup(page)
    await expect(page.locator('#live-venue')).toHaveValue('樹窩')
    await page.locator('#live-base').fill('50')
    await page.locator('#live-tai').fill('10')
    await page.getByRole('radio', { name: '每將抽東' }).click()
    await page.locator('#live-fee-amount').fill('100')
    await page.locator('#live-fee-times').fill('3')
    await page.getByRole('radio', { name: '允許多響' }).click()
    await nextStep(page)

    await expect(page.getByRole('button', { name: '還差 4 位玩家' })).toBeDisabled()
    await seatEveryone(page)
    // 已經坐下的人不會再出現在名單；也可以輸入新名字
    await page.getByRole('button', { name: /^座位：西家 老王/ }).click()
    await expect(dialog(page, '請選擇玩家').getByRole('radio', { name: '阿明' })).toHaveCount(0)
    await dialog(page, '請選擇玩家').getByRole('button', { name: '取消' }).click()

    // 調整位置：把小美設為莊家 → 小美變東，逆時針依序南西北
    await page.getByRole('button', { name: '調整位置' }).click()
    const adjust = dialog(page, '調整位置')
    await adjust.getByRole('button', { name: /調整位置：南家 小美/ }).click()
    await adjust.getByRole('button', { name: '設為莊家' }).click()
    await adjust.getByRole('button', { name: '儲存變更' }).click()
    await expect(page.getByRole('button', { name: '座位：東家 小美（莊）' })).toBeVisible()
    await expect(page.getByRole('button', { name: '座位：南家 老王' })).toBeVisible()
    await expect(page.getByRole('button', { name: '座位：北家 阿明' })).toBeVisible()

    await page.getByRole('button', { name: '開始牌局' }).click()
    await expect(page.getByRole('heading', { name: '牌局進行中' })).toBeVisible()
    await expect(page.getByTestId('live-position')).toHaveText('第 1 將 東起')
    await expect(page.getByLabel('牌局狀態')).toContainText('莊：小美')
    await expect(page.getByLabel('牌局狀態')).toContainText('本將東錢 已收 0 / 3 次')

    expect(fake.liveGames).toHaveLength(1)
    expect(fake.liveGames[0]).toMatchObject({
      venue: '樹窩',
      seats: ['阿明', '小美', '老王', '阿華'],
      first_dealer: 1,
      base_amount: 50,
      tai_amount: 10,
      house_fee_mode: 'per_jiang',
      house_fee_amount: 100,
      house_fee_times: 3,
      allow_multi_win: true,
    })
  })

  test('牌桌與選人名單顯示頭像；新玩家可以選頭像，馬上存進名單', async ({ page, fake }) => {
    fake.players[0].avatar = 'lucky-cat'
    await openLiveSetup(page)
    await nextStep(page)
    await page.getByRole('button', { name: /^座位：東家 空位/ }).click()
    const picker = dialog(page, '請選擇玩家')
    await expect(picker.getByRole('radio', { name: '阿明' }).locator('img[data-avatar="lucky-cat"]')).toBeVisible()
    await picker.getByRole('radio', { name: '阿明' }).click()
    await picker.getByRole('button', { name: '確認' }).click()
    await expect(page.getByRole('button', { name: '座位：東家 阿明（莊）' }).locator('img[data-avatar="lucky-cat"]')).toBeVisible()

    await page.getByRole('button', { name: /^座位：南家 空位/ }).click()
    await picker.getByRole('button', { name: '＋ 新增玩家' }).click()
    await picker.getByLabel('新玩家名字').fill('小陳')
    await picker.getByRole('button', { name: '選擇新玩家的頭像' }).click()
    const avatars = dialog(page, '選擇「小陳」的頭像')
    await avatars.getByRole('radio', { name: '鑽石' }).click()
    await avatars.getByRole('button', { name: '確定' }).click()
    await picker.getByRole('button', { name: '確認' }).click()
    await expect(page.getByRole('button', { name: '座位：南家 小陳' }).locator('img[data-avatar="lucky-diamond"]')).toBeVisible()
    await expect.poll(() => fake.players.find((p) => p.name === '小陳')?.avatar).toBe('lucky-diamond')
  })

  test('規則沒填好不能下一步；新玩家名字不能和桌上重複', async ({ page, fake }) => {
    await openLiveSetup(page)
    await page.locator('#live-tai').fill('0')
    await nextStep(page)
    await expect(page.getByRole('alert')).toContainText('每台必須是正整數')

    await page.locator('#live-tai').fill('20')
    await nextStep(page)
    await seatAt(page, '東', '阿明')
    await page.getByRole('button', { name: /^座位：南家 空位/ }).click()
    const picker = dialog(page, '請選擇玩家')
    await picker.getByRole('button', { name: '＋ 新增玩家' }).click()
    await picker.getByLabel('新玩家名字').fill(' 阿明 ')
    await picker.getByRole('button', { name: '確認' }).click()
    await expect(picker.getByRole('alert')).toHaveText('阿明已經在桌上')
    await picker.getByLabel('新玩家名字').fill('小陳')
    await picker.getByRole('button', { name: '確認' }).click()
    await expect(page.getByRole('button', { name: '座位：南家 小陳' })).toBeVisible()

    // 回去改規則，坐好的人還在
    await page.getByRole('button', { name: '‹ 修改規則' }).click()
    await nextStep(page)
    await expect(page.getByRole('button', { name: '座位：南家 小陳' })).toBeVisible()
    await expect(page.getByRole('button', { name: '還差 2 位玩家' })).toBeDisabled()
    expect(fake.rpcCalls).not.toContain('start_live_game')
  })

  test('記住上次的設定；有進行中的牌局可以繼續', async ({ page }) => {
    await openLiveSetup(page)
    await page.locator('#live-base').fill('30')
    await nextStep(page)
    await seatEveryone(page)
    await page.getByRole('button', { name: '開始牌局' }).click()
    await expect(page.getByRole('heading', { name: '牌局進行中' })).toBeVisible()

    // 返回回到新增紀錄：上方看得到進行中的牌局，預設又是只記結果；再開新牌局時記得上次的設定
    await page.getByRole('button', { name: '返回' }).click()
    await expect(page.getByRole('heading', { name: '新增紀錄' })).toBeVisible()
    await expect(page.getByRole('button', { name: /牌局進行中/ })).toBeVisible()
    await expect(recordMode(page, '只記結果')).toHaveAttribute('aria-checked', 'true')
    await recordMode(page, '逐把計台').click()
    await expect(page.locator('#live-base')).toHaveValue('30')

    await nav(page).getByRole('button', { name: '總覽' }).click()
    await openPlayingGame(page)
    await expect(page.getByRole('heading', { name: '牌局進行中' })).toBeVisible()
    await expect(page.getByLabel('牌局狀態')).toContainText('莊：阿明')
  })

})

/** 直接放一場還沒記任何一把的牌局：每將抽東 2 次、每次 100，允許多響，阿明起莊 */
function seedGame(fake: FakeSupabase, patch: Partial<FakeSupabase['liveGames'][number]> = {}) {
  fake.liveGames.push({
    id: 'live-seeded',
    date: '2026-12-15',
    venue: '樹窩',
    base_amount: 100,
    tai_amount: 20,
    first_dealer: 0,
    seats: ['阿明', '小美', '老王', '阿華'],
    house_fee_mode: 'per_jiang',
    house_fee_amount: 100,
    house_fee_times: 2,
    allow_multi_win: true,
    status: 'playing',
    created_at: '2026-12-15T10:00:00.000Z',
    updated_at: '2026-12-15T10:00:00.000Z',
    live_game_hands: [],
    ...patch,
  })
}

async function openSeededGame(page: Page) {
  await openNew(page)
  await nav(page).getByRole('button', { name: '總覽' }).click()
  await openPlayingGame(page)
  await expect(page.getByRole('heading', { name: '牌局進行中' })).toBeVisible()
}

/** 點牌桌上的人，打開計算分數對話框 */
async function scoreFor(page: Page, name: string) {
  await seatCard(page, name).click()
  return dialog(page, '計算分數')
}

const method = (d: ReturnType<typeof dialog>, name: '胡牌' | '自摸' | '詐胡') =>
  d.getByRole('radiogroup', { name: '胡牌方式' }).getByRole('radio', { name }).click()

test.describe('逐把計台：即時同步', () => {
  test.beforeEach(({ fake }) => seedGame(fake))

  test('另一支手機記一把、刪一把，牌局畫面不用重新整理就更新', async ({ page, fake }) => {
    await openSeededGame(page)
    await expect.poll(() => fake.liveWatchers()).toBeGreaterThan(0)

    const other = await page.context().newPage()
    await other.goto('/')
    await openPlayingGame(other)
    await expect(other.getByRole('heading', { name: '牌局進行中' })).toBeVisible()
    const d = await scoreFor(other, '小美')
    await method(d, '自摸')
    await d.getByLabel('小美的台數', { exact: true }).fill('2')
    await d.getByRole('button', { name: '確定' }).click()
    await expect(d).toHaveCount(0)

    // 原本那支手機自動更新
    await expect(page.getByTestId('live-position')).toHaveText('第 1 將 東二')
    await expect(seatCard(page, '小美')).toContainText('+340')
    await expect(page.getByLabel('牌局狀態')).toContainText('莊：小美')

    // 刪掉這一把，也會同步
    await liveTab(other, '牌局紀錄')
    await other.getByRole('button', { name: '第 1 把：小美 2 台 自摸' }).click()
    await dialog(other, '修改第 1 把').getByRole('button', { name: '刪除' }).click()
    await other.getByRole('alertdialog').getByRole('button', { name: '刪除' }).click()
    await expect(page.getByTestId('live-position')).toHaveText('第 1 將 東起')
    await other.close()
  })

  test('看板連結沒登入不訂閱', async ({ browser, fake }) => {
    const ctx = await browser.newContext({ baseURL: test.info().project.use.baseURL })
    await fake.attach(ctx)
    const viewer = await ctx.newPage()
    await viewer.goto(`/s/${SHARE_TOKEN}`)
    await expect(viewer.getByRole('heading', { name: '總覽' })).toBeVisible()
    await viewer.waitForTimeout(500)
    expect(fake.liveWatchers()).toBe(0)
    await ctx.close()
  })
})

test.describe('逐把計台：數據統計', () => {
  test.beforeEach(({ fake }) => seedGame(fake))

  test('玩家表格與牌局數據、玩家表現、分數走勢，可以只看某一將', async ({ page }) => {
    await openSeededGame(page)
    // 小美自摸 2 台；阿明放槍給阿華 1 台
    let d = await scoreFor(page, '小美')
    await method(d, '自摸')
    await d.getByLabel('小美的台數', { exact: true }).fill('2')
    await d.getByRole('button', { name: '確定' }).click()
    await expect(d).toHaveCount(0)
    d = await scoreFor(page, '阿華')
    await d.getByRole('radiogroup', { name: '放槍人' }).getByRole('radio', { name: '阿明' }).click()
    await d.getByLabel('阿華的台數', { exact: true }).fill('1')
    await d.getByRole('button', { name: '確定' }).click()
    await expect(d).toHaveCount(0)

    await liveTab(page, '數據統計')
    const table = page.getByRole('table', { name: '玩家數據' })
    // 欄位照座位：阿明、小美、老王、阿華
    await expect(table.getByRole('row').first().getByRole('columnheader')).toHaveText(['項目', /阿明$/, /小美$/, /老王$/, /阿華$/])
    const row = (label: string) => table.getByRole('row').filter({ has: page.getByRole('rowheader', { name: new RegExp(`^${label}`) }) })
    await expect(row('勝率').getByRole('cell')).toHaveText(['0%', '50%', '0%', '50%'])
    await expect(row('淨勝率').getByRole('cell')).toHaveText(['-100%', '50%', '-50%', '0%'])
    await expect(row('摸魚率').getByRole('cell')).toHaveText(['0%', '50%', '50%', '0%'])
    await expect(row('自摸').getByRole('cell')).toHaveText(['0(0%)', '1(50%)', '0(0%)', '0(0%)'])
    await expect(row('放槍').getByRole('cell')).toHaveText(['1(50%)', '0(0%)', '0(0%)', '0(0%)'])

    await page.getByRole('tablist', { name: '數據統計' }).getByRole('tab', { name: '牌局' }).click()
    const data = page.getByRole('region', { name: '牌局數據' })
    await expect(data).toContainText('自摸1 次(50%)')
    await expect(data).toContainText('共 2 把')
    const awards = page.getByRole('region', { name: '玩家表現' })
    await expect(awards).toContainText('自摸王1 次小美')
    await expect(awards).toContainText('放槍王1 次阿明')
    await expect(awards).toContainText('最高台數2 台小美')
    await expect(page.getByRole('img', { name: /^分數走勢：阿明 -\d+/ })).toBeVisible()
    await page.getByRole('radiogroup', { name: '走勢單位' }).getByRole('radio', { name: '將數' }).click()
    await expect(page.getByRole('radio', { name: '將數' })).toHaveAttribute('aria-checked', 'true')

    // 只有第 1 將
    await expect(page.getByLabel('數據區間').locator('option')).toHaveText(['全部牌局', '第 1 將'])
    // 結算還在
    await expect(page.getByRole('region', { name: '誰付誰' })).toBeVisible()
  })
})

test.describe('逐把計台：記一把', () => {
  test.beforeEach(({ fake }) => seedGame(fake))

  test('點人記自摸、雙響放槍，再修改與刪除', async ({ page, fake }) => {
    await openSeededGame(page)

    // 第 1 把：小美自摸 2 台，阿明是莊（莊家多付 1 台）
    let d = await scoreFor(page, '小美')
    await expect(d.getByText('小美', { exact: true })).toBeVisible()
    await method(d, '自摸')
    await d.getByLabel('小美的台數', { exact: true }).fill('2')
    await expect(d.getByTestId('score-formula')).toHaveText('每家付　底 100 ＋ 台 40（莊家另加莊 20） ＝ 140')
    await expect(d.getByLabel('這一把金額')).toContainText('+340')
    await expect(d.getByLabel('這一把金額')).toContainText('東錢100')
    await expect(d).toContainText('本將已累積 0 / 2 次')
    await d.getByRole('button', { name: '確定' }).click()
    await expect(d).toHaveCount(0)

    await expect(page.getByTestId('live-position')).toHaveText('第 1 將 東二')
    await expect(page.getByLabel('牌局狀態')).toContainText('莊：小美')
    await expect(page.getByLabel('牌局狀態')).toContainText('已收 1 / 2 次')
    await liveTab(page, '牌局紀錄')
    await expect(page.getByRole('button', { name: '第 1 把：小美 2 台 自摸' })).toBeVisible()
    await liveTab(page, '目前牌局')

    // 第 2 把：阿明放槍，老王 0 台、阿華 1 台（雙響）
    d = await scoreFor(page, '老王')
    await expect(d.getByRole('radio', { name: '胡牌' })).toHaveAttribute('aria-checked', 'true')
    await d.getByRole('button', { name: '確定' }).click()
    await expect(d.getByRole('alert')).toHaveText('請選擇放槍者')
    await d.getByRole('radiogroup', { name: '放槍人' }).getByRole('radio', { name: '阿明' }).click()
    await d.getByRole('button', { name: '＋ 雙響' }).click()
    await d.getByLabel('選擇胡牌者').getByRole('button', { name: '阿華' }).click()
    await d.getByRole('button', { name: '阿華的台數加一台' }).click()
    await expect(d.getByLabel('阿華的台數', { exact: true })).toHaveValue('1')
    await d.getByRole('button', { name: '確定' }).click()
    await expect(d).toHaveCount(0)

    await expect(page.getByTestId('live-position')).toHaveText('第 1 將 東三')
    await expect(seatCard(page, '阿明')).toContainText('-380')
    await expect(seatCard(page, '阿華')).toContainText('-20')
    // 座位上顯示整場的自摸、胡牌、放槍次數
    await expect(seatCard(page, '小美').getByTestId('seat-stats')).toHaveText('摸 1胡 0槍 0')
    await expect(seatCard(page, '阿明').getByTestId('seat-stats')).toHaveAccessibleName('自摸 0 次、胡牌 0 次、放槍 1 次')
    await expect(seatCard(page, '老王').getByTestId('seat-stats')).toHaveText('摸 0胡 1槍 0')
    await expect(seatCard(page, '阿華').getByTestId('seat-stats')).toHaveText('摸 0胡 1槍 0')
    // 莊家換成老王：老王是東，逆時針阿華南、阿明西、小美北
    await expect(seatCard(page, '老王')).toHaveAccessibleName('記一把：東家 老王（莊）')
    await expect(seatCard(page, '阿明')).toHaveAccessibleName('記一把：西家 阿明')
    // 切換成只看上一把
    await page.getByRole('button', { name: '顯示模式：累計' }).click()
    await expect(seatCard(page, '阿明')).toContainText('-220')
    await page.getByRole('button', { name: '顯示模式：上一把' }).click()
    expect(fake.liveGames[0].live_game_hands[1]).toMatchObject({
      result: 'discard',
      loser_seat: 0,
      winner_seats: [2, 3],
      tais: [0, 1],
    })

    // 修改第 1 把成 3 台
    await liveTab(page, '牌局紀錄')
    await page.getByRole('button', { name: /第 1 把：/ }).click()
    const edit = dialog(page, '修改第 1 把')
    await edit.getByLabel('小美的台數', { exact: true }).fill('3')
    await edit.getByRole('button', { name: '確定' }).click()
    await expect(page.getByRole('button', { name: '第 1 把：小美 3 台 自摸' })).toBeVisible()
    await liveTab(page, '目前牌局')
    await expect(seatCard(page, '小美')).toContainText('+400')
    await liveTab(page, '牌局紀錄')

    // 刪除第 2 把
    await page.getByRole('button', { name: /第 2 把：/ }).click()
    await dialog(page, '修改第 2 把').getByRole('button', { name: '刪除' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: '刪除' }).click()
    await expect(page.getByText('已記 1 把')).toBeVisible()
    await expect(page.getByTestId('live-position')).toHaveText('第 1 將 東二')
    expect(fake.liveGames[0].live_game_hands).toHaveLength(1)
  })

  test('莊家胡牌台數不夠不能存，改了前面一把讓後面不合法也不能存', async ({ page, fake }) => {
    await openSeededGame(page)
    // 第 1 把：小美自摸 0 台，換小美坐莊
    let d = await scoreFor(page, '小美')
    await method(d, '自摸')
    await d.getByRole('button', { name: '確定' }).click()
    await expect(page.getByLabel('牌局狀態')).toContainText('莊：小美')

    // 第 2 把：點莊家小美，預設帶入含莊台的 1 台；改成 0 台就不夠
    d = await scoreFor(page, '小美')
    await method(d, '自摸')
    await expect(d.getByLabel('小美的台數', { exact: true })).toHaveValue('1')
    await d.getByRole('button', { name: '小美的台數減一台' }).click()
    await expect(d.getByRole('alert')).toHaveText('莊家胡牌的台數不能少於 1 台（含莊台）')
    await d.getByRole('button', { name: '確定' }).click()
    expect(fake.liveGames[0].live_game_hands).toHaveLength(1)

    // 點錯人：換成阿明（閒家）自摸 0 台
    await d.getByRole('button', { name: '換人' }).click()
    await d.getByLabel('選擇胡牌者').getByRole('button', { name: '阿明' }).click()
    await expect(d.getByLabel('阿明的台數', { exact: true })).toHaveValue('0')
    await d.getByRole('button', { name: '確定' }).click()
    await expect(page.getByText('已記 2 把')).toBeVisible()

    // 第 1 把改成小美詐胡：阿明連莊，第 2 把變成莊家胡 0 台
    await liveTab(page, '牌局紀錄')
    await page.getByRole('button', { name: /第 1 把：/ }).click()
    const edit = dialog(page, '修改第 1 把')
    await method(edit, '詐胡')
    await expect(edit.getByRole('alert')).toHaveText(
      '這樣改會讓後面的第 2 把：莊家胡牌的台數不能少於 3 台（含莊台）',
    )
    await edit.getByRole('button', { name: '確定' }).click()
    expect(fake.rpcCalls.filter((c) => c === 'save_hand')).toHaveLength(2)
    await edit.getByRole('button', { name: '取消' }).click()
    await expect(page.getByRole('button', { name: '第 1 把：小美 0 台 自摸' })).toBeVisible()
  })

  test('牌桌中間的流局、復原操作與旋轉視角', async ({ page, fake }) => {
    await openSeededGame(page)
    await expect(page.getByRole('button', { name: '復原操作' })).toBeDisabled()

    await page.getByRole('button', { name: /^流\s*局$/ }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: '流局' }).click()
    await expect(page.getByTestId('live-position')).toHaveText('第 1 將 東起連一')
    expect(fake.liveGames[0].live_game_hands[0].result).toBe('draw')

    await page.getByRole('button', { name: '復原操作' }).click()
    await expect(page.getByRole('alertdialog')).toContainText('復原：刪除第 1 把？')
    await page.getByRole('alertdialog').getByRole('button', { name: '刪除' }).click()
    await expect(page.getByText('已記 0 把')).toBeVisible()
    expect(fake.liveGames[0].live_game_hands).toHaveLength(0)

    // 旋轉視角：原本在上方的阿明轉到左邊（只改畫面，不改座位）
    const top = () => page.getByRole('button', { name: /^記一把：/ }).first()
    await expect(top()).toHaveAccessibleName('記一把：東家 阿明（莊）')
    await page.getByRole('button', { name: '旋轉視角' }).click()
    await expect(top()).toHaveAccessibleName('記一把：北家 阿華')
    await expect(page.getByTestId('house-fee-total')).toContainText('0')
  })

  test('閒家詐胡賠三家、賠莊家另加莊台、莊家連莊；補東算進本將東錢次數', async ({ page, fake }) => {
    await openSeededGame(page)
    const d = await scoreFor(page, '老王')
    await method(d, '詐胡')
    await expect(d.getByRole('radiogroup', { name: '放槍人' })).toHaveCount(0)
    await d.getByLabel('老王的台數', { exact: true }).fill('1')
    await expect(d.getByTestId('score-formula')).toHaveText('每家　底 100 ＋ 台 20（莊家另加莊 20） ＝ 120')
    await d.getByRole('button', { name: '＋ 補東' }).click()
    await d.getByLabel('阿華補東').fill('200')
    // 小美、阿華各 120，莊家阿明 120 ＋ 莊台 20
    await expect(d.getByLabel('這一把金額')).toContainText('-380')
    await expect(d.getByLabel('這一把金額')).toContainText('+140')
    await d.getByRole('button', { name: '確定' }).click()

    await expect(page.getByTestId('live-position')).toHaveText('第 1 將 東起連一')
    await expect(page.getByLabel('牌局狀態')).toContainText('已收 2 / 2 次')
    await expect(seatCard(page, '老王')).toContainText('-380')
    await expect(seatCard(page, '阿明')).toContainText('+140')
    await expect(seatCard(page, '阿華')).toContainText('-80')
    await liveTab(page, '牌局紀錄')
    await expect(page.getByRole('button', { name: /第 1 把：老王 1 台 詐胡（賠三家）/ })).toContainText('東錢 200')
    expect(fake.liveGames[0].live_game_hands[0]).toMatchObject({
      result: 'false_win',
      winner_seats: [2],
      tais: [1],
      loser_seat: null,
      top_up: [0, 0, 0, 200],
    })
  })

  test('罰台：喊碰不碰賠被喊碰的那家 1 台，不算一把；可以修改、刪除', async ({ page, fake }) => {
    await openSeededGame(page)
    await page.getByRole('button', { name: '罰台' }).click()
    const d = dialog(page, '罰台（喊碰不碰）')
    await d.getByRole('radiogroup', { name: '喊碰不碰的人' }).getByRole('radio', { name: '老王' }).click()
    // 被罰的人不能同時是被喊碰的人
    await expect(d.getByRole('radiogroup', { name: '被喊碰的人' }).getByRole('radio', { name: '老王' })).toBeDisabled()
    await d.getByRole('radiogroup', { name: '被喊碰的人' }).getByRole('radio', { name: '阿明' }).click()
    await expect(d.getByTestId('penalty-formula')).toContainText('罰 1 台 × 每台 20 ＝ 20')
    await expect(d.getByLabel('罰台金額')).toContainText('-20')
    await d.getByRole('button', { name: '確定' }).click()

    // 不算一把：局數、莊家不變
    await expect(page.getByTestId('live-position')).toHaveText('第 1 將 東起')
    await expect(page.getByLabel('牌局狀態')).toContainText('已記 0 把・罰台 1 次')
    await expect(seatCard(page, '老王')).toContainText('-20')
    await expect(seatCard(page, '阿明')).toContainText('+20')
    await expect(seatCard(page, '老王').getByTestId('seat-stats')).toContainText('罰 1')
    expect(fake.liveGames[0].live_game_hands[0]).toMatchObject({
      result: 'penalty',
      winner_seats: [0],
      tais: [1],
      loser_seat: 2,
      top_up: [0, 0, 0, 0],
    })

    // 修改：改賠給小美
    await liveTab(page, '牌局紀錄')
    await page.getByRole('button', { name: '罰台：老王喊碰不碰 → 賠阿明 1 台' }).click()
    const edit = dialog(page, '修改罰台')
    await edit.getByRole('radiogroup', { name: '被喊碰的人' }).getByRole('radio', { name: '小美' }).click()
    await edit.getByRole('button', { name: '確定' }).click()
    await expect(page.getByRole('button', { name: '罰台：老王喊碰不碰 → 賠小美 1 台' })).toBeVisible()
    expect(fake.liveGames[0].live_game_hands[0].winner_seats).toEqual([1])

    // 刪除
    await page.getByRole('button', { name: /^罰台：/ }).click()
    await dialog(page, '修改罰台').getByRole('button', { name: '刪除' }).click()
    await expect(page.getByRole('alertdialog')).toContainText('刪除罰台？')
    await page.getByRole('alertdialog').getByRole('button', { name: '刪除' }).click()
    await expect(page.getByText('還沒有記任何一把')).toBeVisible()
    expect(fake.liveGames[0].live_game_hands).toHaveLength(0)
  })

  test('罰台之後記的一把仍是第 1 把，莊家照原本計算', async ({ page }) => {
    await openSeededGame(page)
    await page.getByRole('button', { name: '罰台' }).click()
    const d = dialog(page, '罰台（喊碰不碰）')
    await d.getByRole('radiogroup', { name: '喊碰不碰的人' }).getByRole('radio', { name: '小美' }).click()
    await d.getByRole('radiogroup', { name: '被喊碰的人' }).getByRole('radio', { name: '阿華' }).click()
    await d.getByRole('button', { name: '確定' }).click()
    await expect(page.getByLabel('牌局狀態')).toContainText('罰台 1 次')

    await page.getByRole('button', { name: /^流\s*局$/ }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: '流局' }).click()
    await expect(page.getByTestId('live-position')).toHaveText('第 1 將 東起連一')
    await liveTab(page, '牌局紀錄')
    await expect(page.getByRole('button', { name: '第 1 把：流局' })).toBeVisible()
    await expect(page.getByRole('button', { name: /^罰台：小美喊碰不碰/ })).toBeVisible()
  })

  test('本場結果：成績統計、誰付誰，結束牌局產生紀錄', async ({ page, fake }) => {
    await openSeededGame(page)
    await expect(page.getByRole('button', { name: '統計/結算' })).toBeDisabled()

    // 小美自摸 2 台（抽東 100），再來老王胡阿明 0 台
    let d = await scoreFor(page, '小美')
    await method(d, '自摸')
    await d.getByLabel('小美的台數', { exact: true }).fill('2')
    await d.getByRole('button', { name: '確定' }).click()
    d = await scoreFor(page, '老王')
    await d.getByRole('radiogroup', { name: '放槍人' }).getByRole('radio', { name: '阿明' }).click()
    await d.getByRole('button', { name: '確定' }).click()
    await expect(page.getByText('已記 2 把')).toBeVisible()

    await page.getByRole('button', { name: '統計/結算' }).click()
    const result = dialog(page, '本場結果')
    const ranking = result.getByRole('list', { name: '成績統計' }).getByRole('listitem')
    await expect(ranking).toHaveText([
      /^1小美\+340把數 2自摸 1胡牌 0放槍 0$/,
      /^2老王-40把數 2自摸 0胡牌 1放槍 0$/,
      /^3阿華-140/,
      /^4阿明-260把數 2自摸 0胡牌 0放槍 1$/,
    ])

    await result.getByRole('tab', { name: '結算' }).click()
    await expect(result.getByRole('list', { name: '結算' }).getByRole('listitem')).toHaveText([
      '阿明260→小美',
      '阿華100→東錢',
      '老王40→小美',
      '阿華40→小美',
    ])

    await result.getByRole('button', { name: '結束牌局…' }).click()
    const finish = dialog(page, '結束牌局')
    await expect(finish.getByLabel('阿明的將數')).toHaveValue('1')
    await expect(finish).toContainText('共 100（計入加總）')
    await finish.getByLabel('阿明的將數').fill('')
    await finish.getByRole('button', { name: '存成紀錄' }).click()
    await expect(finish.getByRole('alert')).toHaveText('阿明：將數需為正整數')
    expect(fake.rpcCalls).not.toContain('finish_live_game')
    await finish.getByLabel('阿明的將數').fill('2')
    await finish.getByRole('button', { name: '存成紀錄' }).click()

    // 跳到產生的紀錄；總覽不再顯示進行中
    await expect(page.getByRole('heading', { name: '紀錄明細' })).toBeVisible()
    const record = fake.records.at(-1)!
    expect(record).toMatchObject({ date: '2026-12-15', venue: '樹窩', house_fee: 100, house_fee_in_total: true })
    expect(record.record_players.map((p) => [p.name, p.score, p.rounds])).toEqual([
      ['阿明', -260, 2],
      ['小美', 340, 1],
      ['老王', -40, 1],
      ['阿華', -140, 1],
    ])
    expect(fake.liveGames[0].status).toBe('finished')

    // 紀錄明細下方有逐把明細
    const detail = page.getByRole('region', { name: '逐把明細' })
    await expect(detail).toContainText('共 2 把・底 100・每台 20・每將抽東 2 次、每次 100・允許多響')
    const rows = detail.getByRole('button', { name: /^第 \d 把：/ })
    await expect(rows).toHaveCount(2)
    await expect(rows.first()).toHaveAccessibleName('第 2 把：阿明放槍 → 老王 0 台')
    await expect(rows.last()).toHaveAccessibleName('第 1 把：小美 2 台 自摸')
    await expect(detail.getByRole('button', { name: /^第 1 把：/ })).toBeDisabled()
    await expect(detail.getByRole('note')).toHaveCount(0)
    await detail.getByRole('tab', { name: '成績統計' }).click()
    await expect(detail.getByRole('listitem').first()).toHaveAccessibleName('第 1 名 小美')
    await detail.getByRole('tab', { name: '結算' }).click()
    await expect(detail.getByRole('listitem').first()).toHaveAccessibleName('阿明 付 小美 260')

    await nav(page).getByRole('button', { name: '總覽' }).click()
    await expect(page.getByRole('button', { name: /牌局進行中/ })).toHaveCount(0)
  })

  test('放棄這場牌局：確認後回總覽，不產生紀錄', async ({ page, fake }) => {
    await openSeededGame(page)
    const d = await scoreFor(page, '小美')
    await method(d, '自摸')
    await d.getByRole('button', { name: '確定' }).click()
    await expect(page.getByText('已記 1 把')).toBeVisible()

    // 放棄在數據統計分頁最下面；先取消一次，牌局還在
    await liveTab(page, '數據統計')
    await page.getByRole('button', { name: '放棄這場牌局' }).click()
    const confirm = page.getByRole('alertdialog')
    await expect(confirm).toContainText('放棄這場牌局？')
    await expect(confirm).toContainText('已記的 1 把會一起刪除，不會產生紀錄，也不會算進戰績。')
    await confirm.getByRole('button', { name: '取消' }).click()
    expect(fake.rpcCalls).not.toContain('abandon_live_game')

    await page.getByRole('button', { name: '放棄這場牌局' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: '放棄' }).click()
    await expect(page.getByRole('heading', { name: '總覽' })).toBeVisible()
    await expect(page.getByRole('button', { name: /牌局進行中/ })).toHaveCount(0)
    expect(fake.liveGames[0].status).toBe('abandoned')
    expect(fake.records).toHaveLength(0)
  })

  test('調整位置：更換玩家、交換座位從下一把生效，下桌的人保留輸贏', async ({ page, fake }) => {
    await openSeededGame(page)
    const d = await scoreFor(page, '阿華')
    await method(d, '自摸')
    await d.getByRole('button', { name: '確定' }).click()
    await expect(page.getByText('已記 1 把')).toBeVisible()

    await page.getByRole('button', { name: '調整位置' }).click()
    const adjust = dialog(page, '調整位置')
    // 開打後不能手動設莊家
    await adjust.getByRole('button', { name: /調整位置：.*阿華/ }).click()
    await expect(adjust.getByRole('button', { name: '設為莊家' })).toBeDisabled()

    // 阿華換成小陳；名單裡的人都在桌上，直接輸入新名字
    await adjust.getByRole('button', { name: '更換玩家' }).click()
    const picker = dialog(page, '更換玩家')
    await picker.getByLabel('新玩家名字').fill('阿明')
    await picker.getByRole('button', { name: '確認' }).click()
    await expect(picker.getByRole('alert')).toHaveText('阿明已經在桌上')
    await picker.getByLabel('新玩家名字').fill('小陳')
    await picker.getByRole('button', { name: '確認' }).click()

    // 阿明和老王交換座位
    await adjust.getByRole('button', { name: /調整位置：.*阿明/ }).click()
    await expect(adjust.getByTestId('swap-icon')).toHaveCount(0)
    await adjust.getByRole('button', { name: '交換座位' }).click()
    // 其他三個座位出現交換圖示，自己沒有
    await expect(adjust.getByTestId('swap-icon')).toHaveCount(3)
    await expect(adjust.getByRole('button', { name: /調整位置：.*阿明$/ })).toBeVisible()
    await expect(adjust.getByRole('button', { name: /調整位置：.*老王，可交換$/ })).toBeVisible()
    await adjust.getByRole('button', { name: /調整位置：.*老王/ }).click()
    await expect(adjust.getByTestId('swap-icon')).toHaveCount(0)
    await adjust.getByRole('button', { name: '儲存變更' }).click()
    await expect(page.getByText('已調整位置，下一把生效。')).toBeVisible()

    // 重新整理後仍記得
    await page.reload()
    await openPlayingGame(page)
    await expect(seatCard(page, '小陳')).toBeVisible()

    await page.getByRole('button', { name: /^流\s*局$/ }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: '流局' }).click()
    await expect(page.getByText('已記 2 把')).toBeVisible()
    await expect(page.getByText('已調整位置，下一把生效。')).toHaveCount(0)
    expect(fake.liveGames[0].live_game_hands[1].seats).toEqual(['老王', '小美', '阿明', '小陳'])
    await expect(page.getByTestId('benched')).toContainText('阿華')
    // 阿華自摸 0 台：阿明（莊）付 120、其餘各 100，扣東錢 100
    await expect(page.getByTestId('benched')).toContainText('+220')
  })
})

test.describe('逐把計台：規則', () => {
  test('截胡、東錢不計入：只能一位胡牌者；莊家連莊台數下限；結束時手填東錢只記錄', async ({ page, fake }) => {
    seedGame(fake, { allow_multi_win: false, house_fee_mode: 'none', house_fee_amount: null, house_fee_times: null })
    await openSeededGame(page)
    await expect(page.getByTestId('house-fee-total')).toHaveCount(0)

    // 第 1 把：小美放槍給莊家阿明，預設帶入莊台 1 台；截胡只能換人，不能雙響
    let d = await scoreFor(page, '阿明')
    await expect(d.getByLabel('阿明的台數', { exact: true })).toHaveValue('1')
    await expect(d.getByRole('button', { name: /雙響/ })).toHaveCount(0)
    await expect(d.getByRole('button', { name: '換人' })).toBeVisible()
    await expect(d.getByText('東錢')).toHaveCount(0)
    await d.getByRole('radiogroup', { name: '放槍人' }).getByRole('radio', { name: '小美' }).click()
    await d.getByRole('button', { name: '確定' }).click()
    await expect(page.getByTestId('live-position')).toHaveText('第 1 將 東起連一')

    // 第 2 把：莊家連一再胡，預設 3 台（2 × 連莊 ＋ 1），自摸不加莊
    d = await scoreFor(page, '阿明')
    await method(d, '自摸')
    await expect(d.getByLabel('阿明的台數', { exact: true })).toHaveValue('3')
    await expect(d.getByTestId('score-formula')).toHaveText('每家付　底 100 ＋ 台 60 ＝ 160')
    await d.getByRole('button', { name: '確定' }).click()
    await expect(page.getByTestId('live-position')).toHaveText('第 1 將 東起連二')

    await page.getByRole('button', { name: '統計/結算' }).click()
    await dialog(page, '本場結果').getByRole('button', { name: '結束牌局…' }).click()
    const finish = dialog(page, '結束牌局')
    await finish.getByLabel('東錢金額').fill('300')
    await finish.getByRole('button', { name: '存成紀錄' }).click()
    await expect(page.getByRole('heading', { name: '紀錄明細' })).toBeVisible()
    const record = fake.records.at(-1)!
    expect(record).toMatchObject({ house_fee: 300, house_fee_in_total: false })
    expect(record.record_players.map((p) => [p.name, p.score])).toEqual([
      ['阿明', 600],
      ['小美', -280],
      ['老王', -160],
      ['阿華', -160],
    ])
  })

  test('三響：莊家是其中一位胡牌者時連莊，最多三位', async ({ page, fake }) => {
    seedGame(fake)
    await openSeededGame(page)
    const d = await scoreFor(page, '小美')
    await d.getByRole('radiogroup', { name: '放槍人' }).getByRole('radio', { name: '阿華' }).click()
    await d.getByRole('button', { name: '＋ 雙響' }).click()
    await d.getByLabel('選擇胡牌者').getByRole('button', { name: '阿明（莊）' }).click()
    await expect(d.getByLabel('阿明的台數', { exact: true })).toHaveValue('1')
    await d.getByRole('button', { name: '＋ 三響' }).click()
    await d.getByLabel('選擇胡牌者').getByRole('button', { name: '老王' }).click()
    await expect(d.getByRole('button', { name: /響/ })).toHaveCount(0)
    await expect(d.getByLabel('這一把金額')).toContainText('-320')
    await d.getByRole('button', { name: '確定' }).click()

    await expect(page.getByTestId('live-position')).toHaveText('第 1 將 東起連一')
    await liveTab(page, '牌局紀錄')
    await expect(page.getByRole('button', { name: '第 1 把：阿華放槍 → 小美 0 台、阿明 1 台、老王 0 台' })).toBeVisible()
    expect(fake.liveGames[0].live_game_hands[0]).toMatchObject({ loser_seat: 3, winner_seats: [1, 0, 2], tais: [0, 1, 0] })
  })

  test('自摸抽東收滿 N 次後不再抽', async ({ page, fake }) => {
    seedGame(fake)
    await openSeededGame(page)
    for (const [k, tai] of [[1, '1'], [2, '3'], [3, '5']] as const) {
      const d = await scoreFor(page, '阿明')
      await method(d, '自摸')
      await expect(d.getByLabel('阿明的台數', { exact: true })).toHaveValue(tai)
      await expect(d).toContainText(`本將已累積 ${Math.min(k - 1, 2)} / 2 次`)
      if (k === 3) await expect(d.getByLabel('這一把金額')).not.toContainText('東錢')
      await d.getByRole('button', { name: '確定' }).click()
      await expect(page.getByText(`已記 ${k} 把`)).toBeVisible()
    }
    await expect(page.getByLabel('牌局狀態')).toContainText('已收 2 / 2 次')
    await expect(page.getByTestId('house-fee-total')).toContainText('200')
    await liveTab(page, '牌局紀錄')
    await expect(page.getByRole('button', { name: /^第 1 把：/ })).toContainText('東錢 100')
    await expect(page.getByRole('button', { name: /^第 3 把：/ })).not.toContainText('東錢')
  })

  test('北底打完進入第 2 將，東錢次數歸 0', async ({ page, fake }) => {
    // 16 把都是莊家的下家放槍給下下家，莊位每把往下輪；第 1 把小美自摸抽東
    const seats = ['阿明', '小美', '老王', '阿華']
    const hands = Array.from({ length: 16 }, (_, i) => {
      const dealer = i % 4
      return i === 0
        ? { hand_no: 1, seats, result: 'self_draw' as const, winner_seats: [1], tais: [0], loser_seat: null, top_up: [0, 0, 0, 0] }
        : { hand_no: i + 1, seats, result: 'discard' as const, winner_seats: [(dealer + 2) % 4], tais: [0], loser_seat: (dealer + 1) % 4, top_up: [0, 0, 0, 0] }
    })
    seedGame(fake, { live_game_hands: hands })
    await openSeededGame(page)
    await expect(page.getByTestId('live-position')).toHaveText('第 2 將 東起')
    await expect(page.getByLabel('牌局狀態')).toContainText('已收 0 / 2 次')
    await liveTab(page, '牌局紀錄')
    await expect(page.getByRole('button', { name: /^第 16 把：/ })).toContainText('第 1 將 北底')
  })

  test('記完北風北那一把跳出「第 1 將打完了」：可以繼續打或結束牌局', async ({ page, fake }) => {
    // 先放 15 把（莊位每把往下輪），第 16 把是北底，莊家阿華
    const seats = ['阿明', '小美', '老王', '阿華']
    const hands = Array.from({ length: 15 }, (_, i) => {
      const dealer = i % 4
      return { hand_no: i + 1, seats, result: 'discard' as const, winner_seats: [(dealer + 2) % 4], tais: [0], loser_seat: (dealer + 1) % 4, top_up: [0, 0, 0, 0] }
    })
    seedGame(fake, { live_game_hands: hands })
    await openSeededGame(page)
    await expect(page.getByTestId('live-position')).toHaveText('第 1 將 北底')

    // 莊家連莊（流局）還在北底，不跳提示
    await page.getByRole('button', { name: /^流\s*局$/ }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: '流局' }).click()
    await expect(page.getByTestId('live-position')).toHaveText('第 1 將 北底連一')
    await expect(page.getByRole('alertdialog')).toHaveCount(0)

    // 阿明放槍給小美，換莊進第 2 將
    const d = await scoreFor(page, '小美')
    await method(d, '胡牌')
    await d.getByRole('radiogroup', { name: '放槍人' }).getByRole('radio', { name: '阿明' }).click()
    await d.getByRole('button', { name: '確定' }).click()
    const prompt = page.getByRole('alertdialog')
    await expect(prompt).toContainText('第 1 將打完了')
    await expect(prompt).toContainText('接下來是第 2 將東起，莊：阿明')

    await prompt.getByRole('button', { name: '繼續打' }).click()
    await expect(prompt).toHaveCount(0)
    await expect(page.getByTestId('live-position')).toHaveText('第 2 將 東起')

    // 刪掉剛剛那把再記一次，這次選結束牌局
    await page.getByRole('button', { name: '復原操作' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: '刪除' }).click()
    await expect(page.getByTestId('live-position')).toHaveText('第 1 將 北底連一')
    const again = await scoreFor(page, '小美')
    await method(again, '胡牌')
    await again.getByRole('radiogroup', { name: '放槍人' }).getByRole('radio', { name: '阿明' }).click()
    await again.getByRole('button', { name: '確定' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: '結束牌局' }).click()
    await expect(dialog(page, '結束牌局')).toBeVisible()
    expect(fake.liveGames[0].live_game_hands).toHaveLength(17)
  })

  test('記一把、刪一把只重新抓牌局，不重新載入紀錄與名單', async ({ page, fake }) => {
    seedGame(fake)
    await openSeededGame(page)
    const reads: string[] = []
    page.on('request', (r) => {
      const m = /\/rest\/v1\/(\w+)/.exec(new URL(r.url()).pathname)
      if (r.method() === 'GET' && m) reads.push(m[1])
    })
    const d = await scoreFor(page, '小美')
    await method(d, '自摸')
    await d.getByRole('button', { name: '確定' }).click()
    await expect(page.getByText('已記 1 把')).toBeVisible()
    await page.getByRole('button', { name: '復原操作' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: '刪除' }).click()
    await expect(page.getByText('已記 0 把')).toBeVisible()
    await expect.poll(() => reads.filter((t) => t === 'live_games').length).toBe(2)
    expect(reads.filter((t) => t !== 'live_games')).toEqual([])
  })

  test('存檔失敗時對話框留著、顯示錯誤，沒有記進去', async ({ page, fake }) => {
    seedGame(fake)
    await openSeededGame(page)
    await page.route('**/rest/v1/rpc/save_hand', (route) => route.abort('failed'))
    const d = await scoreFor(page, '小美')
    await method(d, '自摸')
    await d.getByRole('button', { name: '確定' }).click()
    await expect(d.getByRole('alert')).toContainText('存檔失敗：')
    await expect(d).toBeVisible()
    expect(fake.liveGames[0].live_game_hands).toHaveLength(0)
    await expect(page.getByText('已記 0 把')).toBeVisible()

    // 恢復連線後再按一次就存進去
    await page.unroute('**/rest/v1/rpc/save_hand')
    await d.getByRole('button', { name: '確定' }).click()
    await expect(d).toHaveCount(0)
    await expect(page.getByText('已記 1 把')).toBeVisible()
  })
})

test.describe('逐把計台：切換', () => {
  test('逐把牌局讀不到時，原本的紀錄照常使用', async ({ page, fake }) => {
    await page.route('**/rest/v1/live_games*', (route) => route.abort('failed'))
    fake.records.push({
      id: 'rec-old',
      date: '2026-10-01',
      venue: '樹窩',
      house_fee: null,
      house_fee_in_total: false,
      created_at: '2026-10-01T00:00:00.000Z',
      updated_at: '2026-10-01T00:00:00.000Z',
      deleted_at: null,
      record_players: [
        { id: 'a', position: 1, name: '阿明', score: 100, rounds: 1 },
        { id: 'b', position: 2, name: '小美', score: -100, rounds: 1 },
      ],
    })
    await page.goto('/')
    await expect(page.getByRole('heading', { name: '總覽' })).toBeVisible()
    await expect(page.getByText('無法載入紀錄')).toHaveCount(0)
    await expect(page.getByText('阿明').first()).toBeVisible()
  })

  test('新增紀錄頁預設只記結果（原本的表單）；切到逐把計台再切回來，已填的內容還在', async ({ page }) => {
    await openNew(page)
    await expect(recordMode(page, '只記結果')).toHaveAttribute('aria-checked', 'true')
    await expect(page.getByLabel('第 1 位玩家名字')).toBeVisible()
    await expect(page.locator('#live-base')).toBeHidden()
    await page.getByLabel('第 1 位玩家名字').fill('阿明')

    await recordMode(page, '逐把計台').click()
    await expect(page.getByLabel('第 1 位玩家名字')).toBeHidden()
    await expect(page.locator('#live-base')).toBeVisible()

    await recordMode(page, '只記結果').click()
    await expect(page.getByLabel('第 1 位玩家名字')).toHaveValue('阿明')
    // 總覽不再有開新牌局的按鈕
    await nav(page).getByRole('button', { name: '總覽' }).click()
    await expect(page.getByRole('button', { name: /逐把計台/ })).toHaveCount(0)
  })

  test('唯讀時總覽看得到進行中的牌局，但不能開新牌局或記一把', async ({ page, fake }) => {
    seedGame(fake)
    await page.goto(`/s/${SHARE_TOKEN}`)
    await expect(page.getByRole('button', { name: '＋ 逐把計台（開新牌局）' })).toHaveCount(0)
    await openPlayingGame(page)
    await expect(page.getByRole('heading', { name: '牌局進行中' })).toBeVisible()
    // 座位不能點，不會打開計算分數
    await expect(page.getByRole('button', { name: /^記一把：/ })).toHaveCount(0)
    await expect(page.getByRole('group', { name: /^東家 阿明/ })).toBeVisible()
    await expect(page.getByRole('button', { name: /^流\s*局$/ })).toHaveCount(0)
    await liveTab(page, '數據統計')
    await expect(page.getByRole('button', { name: '放棄這場牌局' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: '結束牌局…' })).toHaveCount(0)
    await liveTab(page, '牌局紀錄')
    await expect(page.getByText('還沒有記任何一把')).toBeVisible()
    // 牌局裡看不到原本的導覽列；返回才出去
    await expect(page.getByRole('button', { name: '歷史紀錄' })).toHaveCount(0)
    await page.getByRole('button', { name: '返回' }).click()
    await expect(nav(page).getByRole('button', { name: '歷史紀錄' })).toBeVisible()
  })

  test('紀錄明細：唯讀也看得到逐把；紀錄改過會提示；手動新增的紀錄沒有逐把明細', async ({ page, fake }) => {
    const at = '2026-12-15T12:00:00.000Z'
    const players = (scores: [string, number][]) =>
      scores.map(([name, score], i) => ({ id: `p${i}`, position: i + 1, name, score, rounds: 1 }))
    seedGame(fake)
    Object.assign(fake.liveGames[0], {
      status: 'finished',
      record_id: 'rec-live',
      live_game_hands: [
        { hand_no: 1, seats: ['阿明', '小美', '老王', '阿華'], result: 'false_win', winner_seats: [2], tais: [1], loser_seat: null, top_up: [0, 0, 0, 0] },
      ],
    })
    // 老王詐胡 1 台賠三家各 120；紀錄事後被改成老王 -300、阿明 +60
    fake.records.push(
      {
        id: 'rec-live', date: '2026-12-15', venue: '樹窩', house_fee: 0, house_fee_in_total: true,
        created_at: at, updated_at: at, deleted_at: null,
        record_players: players([['阿明', 60], ['小美', 120], ['老王', -300], ['阿華', 120]]),
      },
      {
        id: 'rec-hand', date: '2026-12-01', venue: '樹窩', house_fee: null, house_fee_in_total: false,
        created_at: at, updated_at: at, deleted_at: null,
        record_players: players([['阿明', 100], ['小美', -100]]),
      },
    )

    await page.goto(`/s/${SHARE_TOKEN}`)
    await nav(page).getByRole('button', { name: '歷史紀錄' }).click()
    await page.getByTestId('record-card').first().click()
    await expect(page.getByRole('heading', { name: '紀錄明細' })).toBeVisible()
    const detail = page.getByRole('region', { name: '逐把明細' })
    await expect(detail.getByRole('button', { name: '第 1 把：老王 1 台 詐胡（賠三家）' })).toBeVisible()
    await expect(detail.getByRole('note')).toHaveText('這筆紀錄在結束牌局後修改過，下面是當時逐把計算的結果。')
    await detail.getByRole('tab', { name: '成績統計' }).click()
    await expect(detail.getByRole('listitem').last()).toContainText('詐胡 1')

    await nav(page).getByRole('button', { name: '歷史紀錄' }).click()
    await page.getByTestId('record-card').nth(1).click()
    await expect(page.getByRole('heading', { name: '紀錄明細' })).toBeVisible()
    await expect(page.getByText('阿明').first()).toBeVisible()
    await expect(page.getByRole('region', { name: '逐把明細' })).toHaveCount(0)
  })

  test('唯讀又沒有進行中的牌局時，總覽和原本一樣', async ({ page }) => {
    await page.goto(`/s/${SHARE_TOKEN}`)
    await expect(page.getByRole('heading', { name: '總覽' })).toBeVisible()
    await expect(page.getByLabel('逐把計台')).toHaveCount(0)
  })
})
