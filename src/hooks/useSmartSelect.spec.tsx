// @vitest-environment jsdom

import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import { STORAGE_KEYS } from '@/constants/storage'

const getUserAccountSettingsMock = vi.hoisted(() => vi.fn())
const saveUserAccountSettingsMock = vi.hoisted(() => vi.fn())

vi.mock('@/api/system/user-preferences', () => ({
  getUserAccountSettings: getUserAccountSettingsMock,
  saveUserAccountSettings: saveUserAccountSettingsMock,
}))
vi.mock('@/utils/antd-app', () => ({
  message: {
    warning: vi.fn(),
    error: vi.fn(),
    success: vi.fn(),
    info: vi.fn(),
  },
}))
vi.mock('@/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn() },
}))

import {
  type UseSmartSelectParams,
  type UseSmartSelectResult,
  useSmartSelect,
} from '@/hooks/useSmartSelect'
import {
  getDomainUsageScores,
  resetSelectUsageStoreForTests,
} from '@/services/select-usage-store'
import {
  installUserSettingsBindings,
  resetUserSettingsBindingsForTests,
} from '@/services/user-settings-bindings'
import {
  activateUserSettingsSync,
  bootstrapUserSettings,
  readSection,
  resetUserSettingsSyncForTests,
} from '@/services/user-settings-sync'
import { useUiSettingsStore } from '@/stores/uiSettingsStore'
import {
  SELECT_USAGE_SECTION,
  type SelectUsageSectionValue,
} from '@/utils/select-usage-model'
import type {
  SmartSelectBaseOption,
  SmartSelectOptionGroup,
} from '@/utils/smart-select-sort'

const CUSTOMER_OPTIONS: SmartSelectBaseOption[] = [
  { label: '杭州甲公司', value: 'c1' },
  { label: '宁波乙公司', value: 'c2' },
  { label: '温州丙公司', value: 'c3' },
  { label: '嘉兴丁公司', value: 'c4' },
  { label: '绍兴戊公司', value: 'c5' },
  { label: '台州己公司', value: 'c6' },
  { label: '浙江申源建设', value: 'c7' },
]

function signIn(id: string) {
  window.localStorage.setItem(
    STORAGE_KEYS.user,
    JSON.stringify({ id, loginName: id }),
  )
}

describe('useSmartSelect —— 两段分组、打开冻结、搜索平铺与云端漫游', () => {
  let container: HTMLDivElement
  let root: Root
  let latest: UseSmartSelectResult<SmartSelectBaseOption>

  function Harness(props: UseSmartSelectParams<SmartSelectBaseOption>) {
    latest = useSmartSelect(props)
    return null
  }

  async function mount(props: UseSmartSelectParams<SmartSelectBaseOption>) {
    await act(async () => {
      root.render(createElement(Harness, props))
      await Promise.resolve()
    })
  }

  beforeEach(() => {
    vi.useFakeTimers()
    ;(
      globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true
    window.localStorage.clear()
    useUiSettingsStore.getState().clearSettings()
    resetSelectUsageStoreForTests()
    resetUserSettingsBindingsForTests()
    resetUserSettingsSyncForTests()
    getUserAccountSettingsMock.mockReset()
    saveUserAccountSettingsMock.mockReset()
    getUserAccountSettingsMock.mockResolvedValue({
      version: 2,
      sections: {},
      pages: {},
    })
    saveUserAccountSettingsMock.mockResolvedValue({
      version: 2,
      sections: {},
      pages: {},
    })
    signIn('u1')
    activateUserSettingsSync('u1')
    installUserSettingsBindings()

    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    useUiSettingsStore.getState().clearSettings()
    resetSelectUsageStoreForTests()
    resetUserSettingsBindingsForTests()
    resetUserSettingsSyncForTests()
    vi.useRealTimers()
  })

  it('选中后生成「最近常用 + 全部」分组，且打开面板期间冻结排序不跳动', async () => {
    await bootstrapUserSettings()
    await mount({ domain: 'customer', options: CUSTOMER_OPTIONS })

    // 冷启动无记录：保持平铺
    expect(latest.isGrouped).toBe(false)
    expect(latest.options).toEqual(CUSTOMER_OPTIONS)

    // 打开面板后连续选择 c7 与 c6（模拟多选连点）：打开期间排序必须冻结，不跳动
    act(() => {
      latest.onOpenChange(true)
    })
    act(() => {
      latest.onSelect('c7', CUSTOMER_OPTIONS[6])
      latest.onSelect('c6', CUSTOMER_OPTIONS[5])
    })
    expect(latest.isGrouped).toBe(false)
    expect(latest.options).toEqual(CUSTOMER_OPTIONS)

    // 关闭面板后解除冻结：c6 / c7 立即进入「最近常用」，其余去重留在「全部」
    act(() => {
      latest.onOpenChange(false)
    })
    expect(latest.isGrouped).toBe(true)
    const [recentGroup, allGroup] = latest.options as [
      SmartSelectOptionGroup,
      SmartSelectOptionGroup,
    ]
    expect(recentGroup.label).toBe('最近常用')
    expect(recentGroup.options.map((o) => o.value)).toContain('c7')
    expect(recentGroup.options.map((o) => o.value)).toContain('c6')
    expect(allGroup.label).toBe('全部')
    expect(allGroup.options.map((o) => o.value)).toEqual([
      'c1',
      'c2',
      'c3',
      'c4',
      'c5',
    ])

    // 1s 防抖后漫游至服务端 selectUsage 分片
    await vi.advanceTimersByTimeAsync(1000)
    expect(saveUserAccountSettingsMock).toHaveBeenCalledTimes(1)
    const sent = saveUserAccountSettingsMock.mock.calls[0]?.[0] as Record<
      string,
      { value: SelectUsageSectionValue }
    >
    expect(sent[SELECT_USAGE_SECTION]?.value.domains.customer?.c7?.s).toBe(1)
    expect(sent[SELECT_USAGE_SECTION]?.value.domains.customer?.c6?.s).toBe(1)
  })

  it('搜索态自动平铺并按相关性排序，关闭下拉后复位为两段分组', async () => {
    await bootstrapUserSettings()
    await mount({ domain: 'customer', options: CUSTOMER_OPTIONS })

    act(() => {
      latest.onSelect('c7', CUSTOMER_OPTIONS[6])
    })
    expect(latest.isGrouped).toBe(true)

    act(() => {
      latest.showSearch.onSearch('zjsy')
    })
    expect(latest.isGrouped).toBe(false)
    expect(latest.showSearch.filterOption('zjsy', CUSTOMER_OPTIONS[6])).toBe(
      true,
    )
    expect(latest.showSearch.filterOption('zjsy', CUSTOMER_OPTIONS[0])).toBe(
      false,
    )

    act(() => {
      latest.onOpenChange(false)
    })
    expect(latest.isGrouped).toBe(true)
  })

  it('置顶「全部」、置底快捷新增与禁用项绝不记入个人常用记录', async () => {
    await bootstrapUserSettings()
    const pinnedTop = [{ label: '全部', value: '__all__' }]
    const pinnedBottom = [{ label: '+ 新增费用', value: '__quick_create__' }]
    const disabledOption: SmartSelectBaseOption = {
      label: '已停用项',
      value: 'disabled-1',
      disabled: true,
    }
    await mount({
      domain: 'customer',
      options: [...CUSTOMER_OPTIONS, disabledOption],
      pinnedTopOptions: pinnedTop,
      pinnedBottomOptions: pinnedBottom,
    })

    act(() => {
      latest.onSelect('__all__', pinnedTop[0])
      latest.onSelect('__quick_create__', pinnedBottom[0])
      latest.onSelect('disabled-1', disabledOption)
    })

    expect(getDomainUsageScores('customer').size).toBe(0)
    expect(readSection(SELECT_USAGE_SECTION)).toBeNull()
  })

  it('云端漫游启动合并与账号切换隔离：远端记录落地且换号不串号', async () => {
    const now = Date.now()
    getUserAccountSettingsMock.mockResolvedValue({
      version: 2,
      sections: {
        [SELECT_USAGE_SECTION]: {
          value: {
            v: 1,
            domains: {
              customer: {
                c5: { s: 6, t: now - 1000 },
              },
            },
          },
          clientUpdatedAt: new Date(now - 1000).toISOString(),
        },
      },
      pages: {},
    })

    await mount({ domain: 'customer', options: CUSTOMER_OPTIONS })
    // 启动前本地选了 c3，启动拉回远端 c5 ⇒ 两者应无损合并同时进入「最近常用」
    act(() => {
      latest.onSelect('c3', CUSTOMER_OPTIONS[2])
    })

    await act(async () => {
      await bootstrapUserSettings()
      await vi.advanceTimersByTimeAsync(0)
    })

    expect(latest.isGrouped).toBe(true)
    const recentGroup = latest.options[0] as SmartSelectOptionGroup
    expect(recentGroup.options.map((o) => o.value)).toEqual(['c5', 'c3'])

    // 切换到新账号 u2：必须与 u1 完全隔离，恢复平铺
    signIn('u2')
    await act(async () => {
      activateUserSettingsSync('u2')
      root.render(
        createElement(Harness, {
          domain: 'customer',
          options: CUSTOMER_OPTIONS,
        }),
      )
      await Promise.resolve()
    })
    expect(latest.isGrouped).toBe(false)
    expect(getDomainUsageScores('customer').size).toBe(0)
  })

  it('个人设置关闭「下拉最近常用」后立即恢复原排序且不再记录，重新开启保留历史记录', async () => {
    await bootstrapUserSettings()
    await mount({ domain: 'customer', options: CUSTOMER_OPTIONS })

    act(() => {
      latest.onSelect('c7', CUSTOMER_OPTIONS[6])
    })
    expect(latest.isGrouped).toBe(true)
    expect(latest.showSearch.filterSort).toBeTypeOf('function')

    // 关闭开关：立即恢复平铺原顺序、搜索态不重排、选中新项不再写入记录
    act(() => {
      useUiSettingsStore.getState().setSettings({ selectRecentEnabled: false })
    })
    expect(latest.isGrouped).toBe(false)
    expect(latest.options).toEqual(CUSTOMER_OPTIONS)
    expect(latest.showSearch.filterSort).toBeUndefined()

    act(() => {
      latest.onSelect('c5', CUSTOMER_OPTIONS[4])
    })
    expect(getDomainUsageScores('customer').get('c5')).toBeUndefined()
    expect(getDomainUsageScores('customer').get('c7')).toBe(1)

    // 重新开启：保留原有历史记录并恢复分组与 filterSort
    act(() => {
      useUiSettingsStore.getState().setSettings({ selectRecentEnabled: true })
    })
    expect(latest.isGrouped).toBe(true)
    expect(latest.showSearch.filterSort).toBeTypeOf('function')
    const recentGroup = latest.options[0] as SmartSelectOptionGroup
    expect(recentGroup.options.map((o) => o.value)).toEqual(['c7'])
  })
})
