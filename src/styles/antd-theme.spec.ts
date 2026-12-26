import { theme } from 'antd'
import { describe, expect, it } from 'vitest'
import { buildAntdTheme } from './antd-theme'

/**
 * 主题动效与密度契约。
 *
 * <p>展开类动效(下拉 / 气泡 / 浮层)走 antd 的 fast 与 mid 两档, antd 默认分别是 0.1s 与
 * 0.2s —— 0.2s 叠上 zoom 起手, 频繁开关时主观上是「慢半拍」。这里把两档收快并锁住,
 * 避免以后被无声改回默认。</p>
 *
 * <p>慢档(Modal 用的 slow)刻意**不覆盖**: 大面板展开幅度大, 收太快反而发飘。</p>
 */
describe('antd 主题动效', () => {
  it('展开类动效收快, 且不覆盖大面板的慢档', () => {
    const themeConfig = buildAntdTheme({ borderRadius: 6, fontSize: 14 })

    expect(themeConfig.token?.motionDurationFast).toBe('0.08s')
    expect(themeConfig.token?.motionDurationMid).toBe('0.12s')
    expect(themeConfig.token?.motionDurationSlow).toBeUndefined()
  })

  it('深色主题表面与次级边框色对齐 Aries 蓝灰暗色体系', () => {
    const darkTheme = buildAntdTheme({
      borderRadius: 6,
      fontSize: 14,
      darkMode: true,
    })

    expect(darkTheme.token?.colorBgLayout).toBe('#0f1419')
    expect(darkTheme.token?.colorBgContainer).toBe('#1a1f25')
    expect(darkTheme.token?.colorBgElevated).toBe('#1f2630')
    expect(darkTheme.token?.colorBorderSecondary).toBe('#2d3748')
  })
})

describe('antd v6 密度模式与组件令牌单一来源', () => {
  it('默认密度采用单一基础算法，紧凑密度组合 [baseAlgorithm, theme.compactAlgorithm]', () => {
    const lightDefault = buildAntdTheme({ borderRadius: 6, fontSize: 14 })
    expect(lightDefault.algorithm).toBe(theme.defaultAlgorithm)

    const lightCompact = buildAntdTheme({
      borderRadius: 6,
      fontSize: 14,
      density: 'compact',
    })
    expect(lightCompact.algorithm).toEqual([
      theme.defaultAlgorithm,
      theme.compactAlgorithm,
    ])

    const darkCompact = buildAntdTheme({
      borderRadius: 6,
      fontSize: 14,
      darkMode: true,
      density: 'compact',
    })
    expect(darkCompact.algorithm).toEqual([
      theme.darkAlgorithm,
      theme.compactAlgorithm,
    ])
  })

  it('紧凑密度经 compactAlgorithm 推导后保持 28 / 24 / 36（SM 不跌破 WCAG 24px）', () => {
    const compactConfig = buildAntdTheme({
      borderRadius: 6,
      fontSize: 14,
      density: 'compact',
    })
    const resolved = theme.getDesignToken(compactConfig)

    expect(resolved.controlHeight).toBe(28)
    expect(resolved.controlHeightSM).toBe(24)
    expect(resolved.controlHeightLG).toBe(36)
  })

  it('覆盖全站核心 AntD v6 组件令牌（浅色与深色均就绪）', () => {
    const requiredComponents = [
      'Layout',
      'Table',
      'Modal',
      'Form',
      'Card',
      'Input',
      'InputNumber',
      'Select',
      'DatePicker',
      'Button',
      'Tabs',
      'Tag',
      'Segmented',
      'Descriptions',
      'Tooltip',
      'Popover',
      'Pagination',
      'Dropdown',
      'Menu',
      'Alert',
      'Badge',
      'Divider',
    ] as const

    for (const darkMode of [false, true]) {
      const config = buildAntdTheme({ borderRadius: 6, fontSize: 14, darkMode })
      for (const componentName of requiredComponents) {
        expect(
          config.components?.[componentName],
          `darkMode=${darkMode} 缺少 components.${componentName}`,
        ).toBeDefined()
      }
      expect(config.components?.Table?.headerBg).toBe(
        darkMode ? '#1d222b' : '#f8fafc',
      )
      expect(config.components?.Modal?.borderRadiusLG).toBe(10)
      expect(config.components?.Button?.primaryShadow).toBe('none')
    }
  })
})
