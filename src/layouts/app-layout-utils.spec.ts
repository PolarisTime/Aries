import dayjs from 'dayjs'
import { describe, expect, it } from 'vitest'
import {
  buildAppLayoutStyles,
  buildClockDisplay,
} from '@/layouts/app-layout-utils'

describe('app-layout-utils', () => {
  it('顶栏时钟采用 HH:mm 静态分钟精度，不再逐秒跳动', () => {
    const sample = dayjs('2026-12-25 09:05:42')
    const display = buildClockDisplay(sample)

    expect(display.dateText).toBe('2026年12月25日')
    expect(display.timeText).toBe('09:05')
    expect(display.timeText).not.toContain('秒')
    expect(display.timeText).not.toContain('42')
  })

  it('根据导航模式与折叠态生成壳层布局样式', () => {
    const sideOpen = buildAppLayoutStyles({
      appliedFontSize: 14,
      collapsed: false,
      isTopNavigationLayout: false,
    })
    expect(sideOpen.mainStyle).toEqual({ paddingLeft: '180px' })
    expect(sideOpen.fixedWidthStyle).toEqual({ width: 'calc(100% - 180px)' })

    const topNav = buildAppLayoutStyles({
      appliedFontSize: 16,
      collapsed: true,
      isTopNavigationLayout: true,
    })
    expect(topNav.mainStyle).toBeUndefined()
    expect(topNav.fixedWidthStyle).toEqual({ width: '100%' })
    expect(topNav.shellFontStyle).toEqual({ fontSize: '16px' })
  })
})
