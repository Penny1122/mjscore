import { describe, expect, it } from 'vitest'
import { externalBrowserUrl, isLineInApp, stripExternalParam } from './inAppBrowser'

describe('LINE 內建瀏覽器', () => {
  it('看 User-Agent 的 Line/ 判斷', () => {
    expect(
      isLineInApp('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari Line/14.1.0'),
    ).toBe(true)
    expect(isLineInApp('Mozilla/5.0 (Linux; Android 14) Chrome/126.0 Mobile Safari/537.36 Line/14.2.1/IAB')).toBe(true)
    expect(isLineInApp('Mozilla/5.0 (Linux; Android 14) Chrome/126.0 Mobile Safari/537.36')).toBe(false)
    // 名字裡有 line 的其他 App 不算
    expect(isLineInApp('Mozilla/5.0 Onlineshop/2.0')).toBe(false)
  })

  it('加上與拿掉 openExternalBrowser=1，保留其他參數', () => {
    expect(externalBrowserUrl('https://x.app/join/abc')).toBe('https://x.app/join/abc?openExternalBrowser=1')
    expect(externalBrowserUrl('https://x.app/s/t?a=1')).toBe('https://x.app/s/t?a=1&openExternalBrowser=1')
    expect(stripExternalParam('https://x.app/join/abc?openExternalBrowser=1')).toBe('https://x.app/join/abc')
    expect(stripExternalParam('https://x.app/s/t?a=1&openExternalBrowser=1')).toBe('https://x.app/s/t?a=1')
    expect(stripExternalParam('https://x.app/s/t?a=1')).toBeNull()
  })
})
