// 预注水主题：在首帧渲染前根据本地设置写入 data-theme，避免暗色模式刷新闪白。
// 存储结构与 uiSettingsStore（zustand persist + user-settings-sync 按账号隔离）保持一致。
;(() => {
  try {
    let userKey = 'anonymous'
    try {
      const persistenceMode =
        localStorage.getItem('aries-auth-persistence') ||
        sessionStorage.getItem('aries-auth-persistence')
      let rawUser = null
      if (persistenceMode === 'session') {
        rawUser = sessionStorage.getItem('aries-user')
      } else if (persistenceMode === 'local') {
        rawUser = localStorage.getItem('aries-user')
      } else {
        rawUser =
          sessionStorage.getItem('aries-user') ||
          localStorage.getItem('aries-user')
      }
      if (rawUser) {
        const user = JSON.parse(rawUser)
        const id = user && user.id != null ? String(user.id).trim() : ''
        const loginName =
          user && typeof user.loginName === 'string'
            ? user.loginName.trim()
            : ''
        userKey = id || loginName || 'anonymous'
      }
    } catch {
      /* 读取用户信息失败时按匿名处理 */
    }

    const baseKey = 'aries-personal-settings'
    const raw =
      localStorage.getItem(`${baseKey}:${userKey}`) ||
      localStorage.getItem(baseKey)
    const parsed = raw ? JSON.parse(raw) : null
    const settings = (parsed && parsed.state && parsed.state.settings) || parsed
    let mode = (settings && settings.themeMode) || 'system'
    if (mode !== 'light' && mode !== 'dark') {
      mode = window.matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light'
    }
    document.documentElement.setAttribute('data-theme', mode)
  } catch {
    /* 读取失败时保持默认亮色 */
  }
})()
