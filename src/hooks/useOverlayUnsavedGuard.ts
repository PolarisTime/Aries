import { useEffect, useId, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useOptionalEditorSession } from '@/layouts/editor-session/EditorSessionGuard'
import { modal } from '@/utils/antd-app'

export interface OverlayUnsavedGuardOptions {
  open: boolean
  dirty: boolean
  saving: boolean
  moduleKey: string
  mode: 'create' | 'edit'
  recordId?: string
  onClose: () => void
}

/**
 * 独立表单弹层 / 沉浸式编辑页的统一未保存离开守卫（单一实现出口）。
 *
 * <p>在多标签页容器内时自动接入 {@link useOptionalEditorSession}，同时拦截弹窗关闭、
 * 标签切换、路由跳转与浏览器刷新；在独立渲染/单测场景无容器时退化为相同的
 * `modal.confirm` 与 `beforeunload` 提示，不强依赖外层 Provider。</p>
 */
export function useOverlayUnsavedGuard({
  open,
  dirty,
  saving,
  moduleKey,
  mode,
  recordId,
  onClose,
}: OverlayUnsavedGuardOptions) {
  const { t } = useTranslation()
  const editorSession = useOptionalEditorSession()
  const hadSessionRef = useRef(false)
  const sentinelId = useId()

  useEffect(() => {
    if (!editorSession) return
    if (!open) {
      if (hadSessionRef.current) {
        hadSessionRef.current = false
        editorSession.endSession()
      }
      return
    }
    hadSessionRef.current = true
    editorSession.beginSession({
      moduleKey,
      mode,
      ...(recordId ? { recordId } : {}),
    })
    return () => {
      if (document.getElementById(sentinelId)) {
        return
      }
      hadSessionRef.current = false
      editorSession.endSession()
    }
  }, [editorSession, mode, moduleKey, open, recordId, sentinelId])

  useEffect(() => {
    if (!editorSession || !open) return
    editorSession.setSessionStatus(
      saving ? 'submitting' : dirty ? 'dirty' : 'clean',
    )
  }, [dirty, editorSession, open, saving])

  useEffect(() => {
    if (editorSession || !open || (!dirty && !saving)) return
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload)
    }
  }, [dirty, editorSession, open, saving])

  const closeImmediately = () => {
    hadSessionRef.current = false
    editorSession?.endSession()
    onClose()
  }

  const handleRequestClose = () => {
    if (editorSession) {
      editorSession.requestClose(onClose)
      return
    }
    if (saving) {
      modal.info({
        title: t('common.saveInProgressTitle'),
        content: t('common.saveInProgressContent'),
        okText: t('common.confirm'),
      })
      return
    }
    if (!dirty) {
      onClose()
      return
    }
    modal.confirm({
      title: t('common.unsavedChangesTitle'),
      content: t('common.unsavedChangesContent'),
      okText: t('common.discardChanges'),
      cancelText: t('common.cancel'),
      mask: { closable: false },
      keyboard: false,
      onOk: () => {
        onClose()
      },
    })
  }

  return {
    sentinelId,
    handleRequestClose,
    closeImmediately,
  }
}
