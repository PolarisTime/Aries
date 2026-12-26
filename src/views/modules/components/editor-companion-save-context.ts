import { createContext, useContext, useEffect, useRef } from 'react'

export interface CompanionSaveOutcome {
  ok: boolean
  error?: string
  /** 验证失败时可指示宿主跳转/聚焦到的字段 key（例如 project 编辑器的 priceRules 标签）。 */
  fieldKey?: string
}

export interface CompanionSaveHandler {
  /** 子编辑器当前是否存在未落库变更。 */
  isDirty: () => boolean
  /**
   * 主记录保存前的同步校验：不通过时直接阻断主记录保存并切到对应页签，避免主记录保存后
   * 附属资源因表单校验失败而落库不一致。
   */
  validate?: () => CompanionSaveOutcome
  /**
   * 主记录落库后调用，把子编辑器未保存改动持久化到对应 `recordId` 下。
   * 未修改时应直接返回 `{ ok: true }`。
   */
  save: (recordId: string) => Promise<CompanionSaveOutcome>
}

export interface EditorCompanionSaveRegistry {
  register: (key: string, handler: CompanionSaveHandler) => () => void
}

export const EditorCompanionSaveContext =
  createContext<EditorCompanionSaveRegistry | null>(null)

/**
 * 在模块编辑器内注册附属资源子编辑器的联动保存回调（如项目资料 → 价格规定）。
 *
 * <p>当用户修改了附属资源后直接点弹层主按钮「保存」或按 `Ctrl+S`，编辑器提交链路会自动：
 * 1) 先校验附属资源；2) 保存主记录；3) 顺序保存附属资源，彻底消除双轨保存导致的静默丢改。</p>
 *
 * <p>脱离编辑器独立渲染（如单测）时 Context 为 null，Hook 安全退化为 no-op。</p>
 */
export function useRegisterCompanionSave(
  key: string,
  handler: CompanionSaveHandler,
) {
  const registry = useContext(EditorCompanionSaveContext)
  const handlerRef = useRef(handler)

  useEffect(() => {
    handlerRef.current = handler
  })

  useEffect(() => {
    if (!registry) {
      return
    }
    return registry.register(key, {
      isDirty: () => handlerRef.current.isDirty(),
      validate: () =>
        handlerRef.current.validate
          ? handlerRef.current.validate()
          : { ok: true },
      save: (recordId: string) => handlerRef.current.save(recordId),
    })
  }, [key, registry])
}
