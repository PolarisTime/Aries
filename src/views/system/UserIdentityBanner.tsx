import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { resolveUserAvatar } from '@/views/system/user-avatar-utils'

export interface UserIdentityBannerProps {
  /** 登录账号（唯一必填：它是操作对象的稳定标识，且决定头像配色）。 */
  loginName: string
  /** 用户姓名；没有时身份条主行退回登录名。 */
  userName?: string | null
  /** 右侧状态节点（由调用方决定用 `StatusTag` 还是普通 `Tag`，本组件不猜语义）。 */
  status?: ReactNode
  /** 状态节点之外的补充说明（如「当前登录账号」）。 */
  extra?: ReactNode
  className?: string
}

/**
 * 「分配角色 / 重置密码 / 编辑用户」弹层顶部的**目标用户身份条**。
 *
 * <p>解决的问题：改造前这些弹窗只有一句标题文案「分配角色 - 张三」，标题一旦被工具栏
 * 或滚动挤走，用户就不知道自己正在改谁的角色 —— 尤其是连续操作几个人时容易改错对象。
 * 身份条把「头像 + 姓名 + 登录账号 + 状态」钉在弹层内容最上方。</p>
 *
 * <p>与列表首列共用 {@link resolveUserAvatar}：同一个人在三处的头像颜色与首字完全一致。</p>
 *
 * <p>无障碍：整条是带 `aria-label` 的 `<section>`（地标区域 + 可访问名），读屏会念
 * 「用户身份：张三（zhangsan）」，而不是把头像上的单个字符与状态标签串成一句无意义的话。
 * 可访问名走 i18n（`system.userAccount.identityBannerLabel*`），切语言不会仍播报中文。</p>
 */
export function UserIdentityBanner({
  loginName,
  userName,
  status,
  extra,
  className,
}: UserIdentityBannerProps) {
  const { t } = useTranslation()
  const { initial, tone } = resolveUserAvatar(userName, loginName, loginName)
  const primary = (userName ?? '').trim() || loginName
  const showSecondary = Boolean(loginName) && primary !== loginName
  /*
   * 可访问名走 i18n（切英文时不能仍播报中文），且只在「姓名 ≠ 登录号」时把两个都念出来；
   * 否则会出现「admin_prod（admin_prod）」这种重复播报。
   */
  const accessibleName = showSecondary
    ? t('system.userAccount.identityBannerLabel', {
        primary,
        secondary: loginName,
      })
    : t('system.userAccount.identityBannerLabelSingle', { primary })

  return (
    <section
      className={`user-identity-banner${className ? ` ${className}` : ''}`}
      aria-label={accessibleName}
    >
      <span
        aria-hidden
        className="user-identity-banner__avatar"
        style={{ background: tone.background, color: tone.color }}
      >
        {initial}
      </span>
      <span className="user-identity-banner__text">
        <span className="user-identity-banner__primary" title={primary}>
          {primary}
        </span>
        {showSecondary ? (
          <span className="user-identity-banner__secondary" title={loginName}>
            {loginName}
          </span>
        ) : null}
      </span>
      {/*
       * extra（手机号等）与 status（状态标签）必须**共用一个**右对齐容器。
       * 各自带 `margin-inline-start: auto` 时会平分剩余空间，把手机号挤到条幅正中央、
       * 与右侧状态标签断开。
       */}
      {extra || status ? (
        <span className="user-identity-banner__aside">
          {extra}
          {status}
        </span>
      ) : null}
    </section>
  )
}
