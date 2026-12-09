/**
 * 用户头像的**确定性与主题自适应**口径（唯一出口）。
 *
 * <p>为什么要抽出来：用户账号列表的首列、以及「分配角色 / 重置密码 / 编辑用户」弹层顶部的
 * 目标用户身份条，都要渲染同一个「首字圆头像」。三处各写一份哈希 + 各挑一次颜色，必然出现
 * 「同一个人在三处颜色不一样」的观感 bug。</p>
 *
 * <p>两个不可退让的约束：</p>
 * <ol>
 *   <li>**稳定**：只由 `loginName` 决定，不能用 `Math.random()` 或数组下标 —— 否则翻页、
 *       重新渲染、筛选后同一个人会换颜色，看起来像数据错乱。</li>
 *   <li>**跟随主题**：只返回 CSS 变量表达式（`var(--color-success-bg)` 之类），不返回十六进制。
 *       暗色主题下 `tokens.css` 会把同一批变量换成暗色取值，头像不必单独维护一套暗色表。</li>
 * </ol>
 */

export interface UserAvatarTone {
  /** 圆底背景色（浅色系，保证上面的文字对比度）。 */
  background: string
  /** 首字文字色（同色系深一档，满足 WCAG AA）。 */
  color: string
}

/**
 * 头像色板：六组浅底 + 同色系深字。
 *
 * <p>顺序固定、不要重排：重排会让**所有已存在用户的头像颜色整体变一次**。
 * 新增色板请追加到末尾。</p>
 */
const USER_AVATAR_TONES: readonly UserAvatarTone[] = [
  {
    background: 'var(--ant-color-primary-bg)',
    color: 'var(--theme-primary)',
  },
  {
    background: 'var(--color-success-bg)',
    color: 'var(--color-success-active)',
  },
  {
    background: 'var(--color-warning-bg)',
    color: 'var(--color-warning-active)',
  },
  { background: 'var(--color-info-bg)', color: 'var(--color-info-active)' },
  { background: 'var(--color-danger-bg)', color: 'var(--color-danger-active)' },
  {
    background: 'var(--ant-color-fill-secondary)',
    color: 'var(--ant-color-text-secondary)',
  },
]

/**
 * 稳定哈希（FNV-1a 32 位）。
 *
 * <p>不用 `String.prototype.charCodeAt` 求和：`admin` / `nima` 这类同字母异序串会撞同一个值。
 * FNV-1a 的分布足够把相邻登录名（`user1` / `user2`）打散到不同色板。</p>
 */
export function hashUserAvatarSeed(seed: string): number {
  let hash = 0x811c9dc5
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index)
    // 乘以 FNV 质数 16777619，用移位等价实现避免 32 位溢出丢精度
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

/**
 * 按种子（登录名）取一组头像配色。
 *
 * <p>空种子给色板首项：登录名尚未填写的草稿态也要能渲染，不留透明圆。</p>
 */
export function resolveUserAvatarTone(seed: string): UserAvatarTone {
  if (!seed) return USER_AVATAR_TONES[0]
  const index = hashUserAvatarSeed(seed) % USER_AVATAR_TONES.length
  return USER_AVATAR_TONES[index]
}

/**
 * 头像里显示的首字。
 *
 * <p>优先取姓名首字（管理员认识的名字），没有姓名时退回登录名首字；登录名可能以符号开头
 * （`_admin`），因此跳过前导非文字字符。都取不到时给 `?`，不留空圆圈。</p>
 */
export function resolveUserAvatarInitial(
  userName: string | null | undefined,
  loginName: string | null | undefined,
): string {
  const candidate = (userName ?? '').trim() || (loginName ?? '').trim()
  const match = candidate.match(/[\p{L}\p{N}]/u)
  return match ? match[0].toUpperCase() : '?'
}

/** 一次性拿到首字与配色（组件里少写两行）。 */
export function resolveUserAvatar(
  userName: string | null | undefined,
  loginName: string | null | undefined,
  seed?: string,
): { initial: string; tone: UserAvatarTone } {
  const initial = resolveUserAvatarInitial(userName, loginName)
  const toneSeed = (seed ?? loginName ?? '').trim()
  return { initial, tone: resolveUserAvatarTone(toneSeed) }
}
