import { type ThemeConfig, theme } from 'antd'
import { getPersonalControlHeights } from '@/layouts/usePersonalSettings'
import type { UiDensity } from '@/stores/uiSettingsStore'

/**
 * 与 variables.css 的 --app-font-family 保持一致: 首选捆绑/本机苹方, 其后是各平台中文黑体,
 * 避免未安装苹方的环境落到浏览器默认字体后字宽漂移(列宽/截断按苹方基准标定)。
 */
export const ANT_DESIGN_FONT_FAMILY =
  '"PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", "Source Han Sans SC", system-ui, sans-serif'

interface BuildAntdThemeOptions {
  borderRadius: number
  cssVarKey?: string
  fontSize: number
  darkMode?: boolean
  density?: UiDensity
}

/**
 * 正文级语义文字色（浅色主题），每项都对其对应 `colorXxxBg` 底色实测 ≥4.5:1。
 *
 * <p><b>为什么必须显式覆盖、不能再依赖 antd 的 `colorXxxText`</b>：antd 6 的
 * `genColorMapToken` 里 `colorWarningText = warningColors[9]`，而默认主题的
 * `generateColorPalettes` 把 `9` 映射回 `colors[5]` —— 也就是**基础色本身**
 * （`8`/`9`/`10` 全部取自 `colors[4]/[5]/[6]`）。v5 中 `*Text` 表示"同色系更深一档、
 * 可作正文"，v6 已退化为基础色。</p>
 *
 * <p>后果：`var(--ant-color-warning-text)` 实测解析为 `#faad14`（而不是历史兜底
 * `#874d00`），金标签文字对 `#fffbe6` 底只有 **1.82:1**；`StatusTag` 原本正是靠这个
 * token 做对比度修复，因此 inline style 写进去的就是基础色，修复被静默废掉。</p>
 *
 * <p>取值依据（WCAG 相对亮度公式实测，底色取 antd 的 `colorXxxBg`）：
 * warning `#874d00`/`#fffbe6` = 6.53:1；success `#237804`/`#f6ffed` = 5.44:1；
 * error `#b32430`/`#fff2f0` = 5.98:1；info `#0958d9`/`#e6f4ff` = 5.50:1。</p>
 */
const STATUS_TEXT_COLORS_LIGHT = {
  colorWarningText: '#874d00',
  colorSuccessText: '#237804',
  colorErrorText: '#b32430',
  colorInfoText: '#0958d9',
} as const

/** 深色主题：底色为深色，文字反向提亮（与 variables.css 暗色变量保持一致）。 */
const STATUS_TEXT_COLORS_DARK = {
  colorWarningText: '#ffc53d',
  colorSuccessText: '#73d13d',
  colorErrorText: '#ff7875',
  colorInfoText: '#69b1ff',
} as const

/**
 * antd preset filled Tag 的文字色（取全局 token 的 `${colorKey}7`）。
 *
 * <p>上游默认值本身不达 AA：gold-7 `#d48806` 对 `#fffbe6` 仅 **2.76:1**、
 * green-7 `#389e0d` 对 `#f6ffed` 仅 **3.37:1**、orange-7 `#d46b08` 对 `#fff7e6` 仅
 * **3.34:1**。这里把常用 preset 全部锁到"对其 `*Bg` 底 ≥4.5:1"的实际取值，
 * 使全站 `Tag color="gold|green|red|...` 的 filled 变体一次达标，
 * 不必每个调用点再传 `style`。</p>
 */
export const TAG_TEXT_COLOR_OVERRIDES = {
  light: {
    blue7: '#0958d9',
    cyan7: '#006d75',
    green7: '#237804',
    gold7: '#874d00',
    lime7: '#3f6600',
    orange7: '#ad4e00',
    red7: '#b32430',
    volcano7: '#ad2102',
    yellow7: '#876800',
  },
  dark: {
    blue7: '#69b1ff',
    cyan7: '#5cdbd3',
    green7: '#73d13d',
    gold7: '#ffc53d',
    lime7: '#d3f261',
    orange7: '#ffa940',
    red7: '#ff7875',
    volcano7: '#ff9c6e',
    yellow7: '#fff566',
  },
} as const

export function buildAntdTheme(options: BuildAntdThemeOptions): ThemeConfig {
  const dark = Boolean(options.darkMode)
  const isCompact = options.density === 'compact'
  const baseAlgorithm = dark ? theme.darkAlgorithm : theme.defaultAlgorithm
  const algorithm = isCompact
    ? [baseAlgorithm, theme.compactAlgorithm]
    : baseAlgorithm

  const statusTextColors = dark
    ? STATUS_TEXT_COLORS_DARK
    : STATUS_TEXT_COLORS_LIGHT
  const tagTextColors = dark
    ? TAG_TEXT_COLOR_OVERRIDES.dark
    : TAG_TEXT_COLOR_OVERRIDES.light

  const baseHeights = getPersonalControlHeights(options.fontSize)
  const controlHeightTokens = isCompact
    ? {
        /*
         * compactAlgorithm 会自动把 seed token `controlHeight` 减 4px（32→28）；
         * `controlHeightSM`/`controlHeightLG` 为 map token，显式锁定 SM ≥24px（WCAG 2.5.8）
         * 并同步收紧 LG（40→36），使紧凑密度下三档高度与 `--app-control-height*` 精确对齐。
         */
        controlHeight: baseHeights.controlHeight,
        controlHeightSM: Math.max(24, baseHeights.controlHeightSM),
        controlHeightLG: Math.max(36, baseHeights.controlHeightLG - 4),
      }
    : baseHeights

  const primaryColor = dark ? '#1f6feb' : '#0958d9'
  const primaryHover = dark ? '#388bfd' : '#0d63d6'
  const primarySoft = dark ? '#1e3a5f' : '#e6f4ff'
  const primarySoftHover = dark ? '#2a4a6f' : '#d6ebff'
  const focusOutline = dark
    ? '0 0 0 2px rgba(31, 111, 235, 0.25)'
    : '0 0 0 2px rgba(9, 88, 217, 0.14)'
  const focusOutlineColor = dark
    ? 'rgba(31, 111, 235, 0.25)'
    : 'rgba(9, 88, 217, 0.14)'
  const linkColor = dark ? '#85b3ff' : '#0958d9'
  const linkHoverColor = dark ? '#a8c8ff' : '#0d63d6'
  const linkActiveColor = dark ? '#6ba3ff' : '#003eb3'

  const surfaceLayout = dark ? '#0f1419' : '#f5f5f5'
  const surfaceContainer = dark ? '#1a1f25' : '#ffffff'
  const surfaceElevated = dark ? '#1f2630' : '#ffffff'
  const borderColor = dark ? '#364152' : '#d9dfe8'
  const borderSecondary = dark ? '#2d3748' : '#eef1f6'
  const tableHeaderBg = dark ? '#1d222b' : '#f8fafc'
  const tableHeaderColor = dark ? '#e2e8f0' : '#2b3444'
  const tableGridColor = dark ? '#30363d' : '#e3e7ee'
  const tableRowHoverBg = dark ? '#222936' : '#f1f5fb'
  const textPrimary = dark ? '#e2e8f0' : 'rgba(0, 0, 0, 0.88)'
  const textSecondary = dark ? '#a8b6c7' : 'rgba(0, 0, 0, 0.72)'
  const textTertiary = dark ? '#8896a8' : 'rgba(0, 0, 0, 0.58)'
  const textPlaceholder = dark ? '#6c7b8e' : 'rgba(0, 0, 0, 0.46)'

  return {
    ...(options.cssVarKey ? { cssVar: { key: options.cssVarKey } } : {}),
    algorithm,
    token: {
      /*
       * 统一主色：浅色直接采用满足 WCAG 1.4.3 AA 的 #0958d9（白底/白字均 6.16:1），
       * 深色采用 #1f6feb（白字 4.63:1），消除 #1677ff 与 #0958d9 双蓝割裂。
       */
      colorPrimary: primaryColor,
      colorInfo: primaryColor,
      borderRadius: options.borderRadius,
      borderRadiusLG: 8,
      borderRadiusSM: 4,
      fontSize: options.fontSize,
      fontFamily: ANT_DESIGN_FONT_FAMILY,
      fontFamilyCode: ANT_DESIGN_FONT_FAMILY,
      /*
       * 展开类动效提速: antd 默认 fast=.1s / mid=.2s, 下拉、气泡、浮层都走 mid ——
       * 0.2s 再叠上 zoom 起手, 频繁开关时主观上是"慢半拍"。这里只收快 fast/mid 两档,
       * Modal 用的 slow 保持默认: 大面板的展开幅度大, 收太快反而发飘。
       */
      motionDurationFast: '0.08s',
      motionDurationMid: '0.12s',
      /*
       * 文本灰阶清晰分层（与 variables.css 同源）：
       *   正文 0.88 (16.48:1) > 二级 0.72 (9.29:1) > 三级/说明 0.58 (5.33:1, AA ≥4.5:1) > 占位符 0.46 (3.47:1)。
       * 避免原 0.65/0.65/0.65/0.55 挤在同一档导致空输入框占位符读起来像已填值。
       */
      colorTextSecondary: textSecondary,
      colorTextPlaceholder: textPlaceholder,
      /*
       * 链接色与主色同源：浅色 #0958d9（6.16:1），深色 #85b3ff（7.81:1）。
       * 页签激活态、`Typography.Link`、表格单号链接都经过这个 token。
       */
      colorLink: linkColor,
      colorLinkHover: linkHoverColor,
      colorLinkActive: linkActiveColor,
      /*
       * 三级/描述性文字：0.58 alpha（白底 5.33:1，满足 WCAG 1.4.3 AA ≥4.5:1），
       * 与二级文字（0.72）及占位符（0.46）都拉开清晰视觉阶梯。
       */
      colorTextTertiary: textTertiary,
      colorTextDescription: textTertiary,
      /* 深色表面与边框对齐 Aries 蓝灰暗色体系（与 variables.css 同源），消除 Card/Table/Modal 偏纯黑的割裂感 */
      ...(dark
        ? {
            colorText: textPrimary,
            colorBgLayout: surfaceLayout,
            colorBgContainer: surfaceContainer,
            colorBgElevated: surfaceElevated,
            colorBorder: borderColor,
            colorBorderSecondary: borderSecondary,
          }
        : {
            colorBgLayout: surfaceLayout,
            colorBgContainer: surfaceContainer,
            colorBgElevated: surfaceElevated,
            colorBorder: borderColor,
            colorBorderSecondary: borderSecondary,
          }),
      ...statusTextColors,
      ...controlHeightTokens,
    },
    components: {
      Layout: {
        bodyBg: surfaceLayout,
        headerBg: surfaceContainer,
        headerColor: textPrimary,
        headerHeight: 52,
        headerPadding: 0,
        siderBg: surfaceContainer,
        lightSiderBg: surfaceContainer,
        footerBg: 'transparent',
        footerPadding: '8px 16px',
      },
      Table: {
        headerBg: tableHeaderBg,
        headerColor: tableHeaderColor,
        headerSplitColor: tableGridColor,
        borderColor: tableGridColor,
        rowHoverBg: tableRowHoverBg,
        rowSelectedBg: dark ? '#1a2744' : '#e6f4ff',
        rowSelectedHoverBg: dark ? '#22355c' : '#d6ebff',
        footerBg: tableHeaderBg,
        headerBorderRadius: 6,
        cellPaddingBlock: isCompact ? 6 : 10,
        cellPaddingInline: isCompact ? 8 : 12,
        cellPaddingBlockMD: isCompact ? 6 : 8,
        cellPaddingInlineMD: isCompact ? 8 : 12,
        cellPaddingBlockSM: isCompact ? 4 : 6,
        cellPaddingInlineSM: isCompact ? 6 : 8,
        cellFontSize: options.fontSize,
        cellFontSizeMD: options.fontSize,
        cellFontSizeSM: Math.max(12, options.fontSize - 1),
      },
      Modal: {
        borderRadiusLG: 10,
        headerBg: surfaceElevated,
        contentBg: surfaceElevated,
        footerBg: 'transparent',
        titleFontSize: Math.max(15, options.fontSize + 2),
        titleColor: textPrimary,
        titleLineHeight: 1.4,
      },
      Form: {
        labelColor: textSecondary,
        labelFontSize: options.fontSize,
        itemMarginBottom: isCompact ? 12 : 16,
        verticalLabelPadding: isCompact ? '0 0 2px' : '0 0 4px',
        labelColonMarginInlineEnd: 8,
      },
      Card: {
        headerBg: 'transparent',
        headerFontSize: Math.max(14, options.fontSize + 1),
        headerFontSizeSM: options.fontSize,
        headerHeight: isCompact ? 40 : 48,
        headerHeightSM: isCompact ? 34 : 38,
        paddingLG: isCompact ? 12 : 16,
        bodyPadding: isCompact ? 12 : 16,
        bodyPaddingSM: isCompact ? 8 : 12,
        headerPadding: isCompact ? 12 : 16,
        headerPaddingSM: isCompact ? 8 : 12,
        borderRadiusLG: 8,
      },
      Input: {
        activeBorderColor: primaryColor,
        hoverBorderColor: primaryHover,
        activeShadow: focusOutline,
        paddingInline: isCompact ? 8 : 11,
        addonBg: tableHeaderBg,
      },
      InputNumber: {
        activeBorderColor: primaryColor,
        hoverBorderColor: primaryHover,
        activeShadow: focusOutline,
        handleBg: tableHeaderBg,
        handleBorderColor: tableGridColor,
        handleHoverColor: linkColor,
        paddingInline: isCompact ? 8 : 11,
      },
      Select: {
        selectorBg: surfaceContainer,
        optionSelectedBg: primarySoft,
        optionSelectedColor: linkColor,
        optionSelectedFontWeight: 500,
        optionActiveBg: tableRowHoverBg,
        hoverBorderColor: primaryHover,
        activeBorderColor: primaryColor,
        activeOutlineColor: focusOutlineColor,
      },
      DatePicker: {
        activeBorderColor: primaryColor,
        hoverBorderColor: primaryHover,
        activeShadow: focusOutline,
        cellHoverBg: tableRowHoverBg,
        cellActiveWithRangeBg: primarySoft,
        cellHoverWithRangeBg: primarySoftHover,
        cellRangeBorderColor: dark ? '#388bfd' : '#69b1ff',
      },
      Button: {
        primaryShadow: 'none',
        defaultShadow: 'none',
        dangerShadow: 'none',
        fontWeight: 500,
        paddingInline: isCompact ? 10 : 14,
        paddingInlineSM: isCompact ? 6 : 8,
        defaultBorderColor: borderColor,
        defaultHoverBorderColor: primaryHover,
        defaultHoverColor: linkColor,
      },
      /*
       * 页签激活文字 / 选中菜单项：antd 这两个组件的 `itemSelectedColor` 都直接取
       * `colorPrimary`，浅色用 #0958d9（6.16:1）、深色用 #85b3ff（7.81:1）确保稳守 AA。
       */
      Tabs: {
        itemSelectedColor: linkColor,
        itemHoverColor: linkHoverColor,
        itemActiveColor: linkActiveColor,
        itemColor: textSecondary,
        inkBarColor: linkColor,
        horizontalItemPadding: isCompact ? '8px 0' : '10px 0',
        horizontalItemGutter: isCompact ? 20 : 24,
        horizontalMargin: '0 0 12px 0',
      },
      Tag: {
        ...tagTextColors,
        defaultBg: dark ? '#252b33' : '#f5f7fa',
        defaultColor: dark ? '#e2e8f0' : 'rgba(0, 0, 0, 0.78)',
      },
      Segmented: {
        trackBg: dark ? '#141920' : '#f0f3f7',
        trackPadding: 2,
        itemColor: textSecondary,
        itemHoverColor: textPrimary,
        itemHoverBg: dark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.04)',
        itemSelectedBg: dark ? '#253142' : '#ffffff',
        itemSelectedColor: linkColor,
      },
      Descriptions: {
        labelBg: tableHeaderBg,
        labelColor: textSecondary,
        contentColor: textPrimary,
        titleColor: textPrimary,
        itemPaddingBottom: isCompact ? 6 : 10,
        titleMarginBottom: isCompact ? 8 : 12,
      },
      Tooltip: {
        colorBgSpotlight: dark ? '#252f3d' : '#1f2630',
        colorTextLightSolid: '#ffffff',
        borderRadius: 6,
      },
      Popover: {
        colorBgElevated: surfaceElevated,
        titleMinWidth: 160,
        borderRadiusLG: 8,
      },
      Pagination: {
        itemBg: 'transparent',
        itemActiveBg: primarySoft,
        itemActiveColor: linkColor,
        itemActiveColorHover: linkHoverColor,
        itemSize: isCompact ? 26 : 30,
        itemSizeSM: 24,
      },
      Dropdown: {
        paddingBlock: isCompact ? 4 : 5,
        controlItemBgHover: tableRowHoverBg,
        colorBgElevated: surfaceElevated,
        borderRadiusLG: 8,
      },
      Menu: {
        itemBg: 'transparent',
        subMenuItemBg: 'transparent',
        popupBg: surfaceElevated,
        itemColor: textPrimary,
        itemHoverColor: linkHoverColor,
        itemHoverBg: dark ? '#252b33' : '#f5f5f5',
        itemSelectedColor: linkColor,
        itemSelectedBg: primarySoft,
        subMenuItemSelectedColor: linkColor,
        horizontalItemSelectedColor: linkColor,
        horizontalItemSelectedBg: primarySoft,
        horizontalItemHoverColor: linkHoverColor,
        horizontalItemHoverBg: dark ? 'rgba(79, 142, 255, 0.12)' : '#f5f5f5',
        horizontalItemBorderRadius: 6,
        activeBarWidth: 0,
        activeBarHeight: 0,
        activeBarBorderWidth: 0,
        itemBorderRadius: 6,
        itemHeight: isCompact ? 36 : 40,
        itemMarginInline: 8,
        itemMarginBlock: 3,
        iconSize: Math.max(14, options.fontSize + 1),
        iconMarginInlineEnd: 10,
      },
      Alert: {
        containerBorderRadius: 8,
        defaultPadding: isCompact ? '6px 10px' : '8px 12px',
        withDescriptionPadding: isCompact ? '12px 14px' : '16px 20px',
      },
      Badge: {
        textFontSize: Math.max(11, options.fontSize - 2),
        textFontSizeSM: Math.max(10, options.fontSize - 3),
        dotSize: 6,
        statusSize: 6,
      },
      Divider: {
        colorSplit: borderSecondary,
        textPaddingInline: '0.8em',
        verticalMarginInline: 8,
      },
    },
  }
}
