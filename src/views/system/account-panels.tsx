import { LockOutlined, ReloadOutlined, SaveOutlined } from '@ant-design/icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { Button, Col, Form, Input, Row, Skeleton } from 'antd'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import {
  changeCurrentAccountPassword,
  getCurrentAccount,
  updateCurrentAccount,
} from '@/api/system/account'
import { AppResult } from '@/components/AppResult'
import { QUERY_KEYS } from '@/constants/query-keys'
import { useRequestError } from '@/hooks/useRequestError'
import type {
  CurrentAccountUpdate,
  PasswordChange,
} from '@/shared/schemas/current-account'
import { useAuthStore } from '@/stores/authStore'
import { message } from '@/utils/antd-app'
import {
  focusFirstInvalidField,
  readAntdFormValidationErrorFields,
} from '@/utils/form-control-a11y'

interface AccountProfileFormValues {
  userName: string
  mobile: string
  remark: string
}

interface PasswordFormValues {
  currentPassword: string
  newPassword: string
  confirmPassword: string
}

/**
 * 账户资料面板：登录账号只读，姓名/手机号/备注可维护。
 * 供「个人账号」路由页与右上角「个人设置」弹窗共用，数据经 React Query 缓存共享。
 */
export function AccountProfilePanel() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const { showError } = useRequestError()
  const updateUserProfile = useAuthStore((state) => state.updateUserProfile)
  const [profileForm] = Form.useForm<AccountProfileFormValues>()

  const accountQuery = useQuery({
    queryKey: QUERY_KEYS.currentAccount,
    queryFn: getCurrentAccount,
  })

  useEffect(() => {
    if (!accountQuery.data) {
      return
    }
    profileForm.setFieldsValue({
      userName: accountQuery.data.userName,
      mobile: accountQuery.data.mobile ?? '',
      remark: accountQuery.data.remark ?? '',
    })
  }, [accountQuery.data, profileForm])

  const profileMutation = useMutation({
    mutationFn: updateCurrentAccount,
    onSuccess: (account) => {
      queryClient.setQueryData(QUERY_KEYS.currentAccount, account)
      updateUserProfile(account.userName)
      message.success(t('system.account.profileSaved'))
    },
    onError: (error: Error) => {
      showError(error, t('system.account.profileSaveFailed'))
    },
  })

  const handleProfileFinish = (values: AccountProfileFormValues): void => {
    if (profileMutation.isPending) return
    const payload: CurrentAccountUpdate = {
      userName: values.userName,
      mobile: values.mobile,
      remark: values.remark,
    }
    profileMutation.mutate(payload)
  }

  const handleProfileFinishFailed = (errorInfo: unknown): void => {
    const errorFields = readAntdFormValidationErrorFields(errorInfo)
    if (errorFields) {
      focusFirstInvalidField(profileForm, errorFields)
    }
  }

  if (accountQuery.isPending) {
    return <Skeleton active paragraph={{ rows: 4 }} />
  }

  if (accountQuery.isError || !accountQuery.data) {
    return (
      <AppResult
        status="error"
        title={t('api.loadCurrentAccountFailed')}
        subTitle={t('result.error.subTitle')}
        extra={
          <Button
            type="primary"
            icon={<ReloadOutlined />}
            loading={accountQuery.isFetching}
            onClick={() => {
              void accountQuery.refetch()
            }}
          >
            {t('errorBoundary.retry')}
          </Button>
        }
      />
    )
  }

  return (
    <Form
      form={profileForm}
      layout="vertical"
      className="account-form"
      onFinish={handleProfileFinish}
      onFinishFailed={handleProfileFinishFailed}
    >
      <Row gutter={[24, 0]}>
        <Col span={12}>
          <Form.Item label={t('system.account.loginName')}>
            <Input value={accountQuery.data?.loginName ?? ''} disabled />
          </Form.Item>
        </Col>
        <Col span={12}>
          <Form.Item
            name="userName"
            label={t('system.account.userName')}
            rules={[{ required: true, whitespace: true }, { max: 64 }]}
          >
            <Input maxLength={64} />
          </Form.Item>
        </Col>
      </Row>
      <Row gutter={[24, 0]}>
        <Col span={12}>
          <Form.Item
            name="mobile"
            label={t('system.account.mobile')}
            rules={[{ max: 20 }, { pattern: /^$|^1\d{10}$/ }]}
          >
            <Input maxLength={20} />
          </Form.Item>
        </Col>
        <Col span={12}>
          <Form.Item
            name="remark"
            label={t('system.account.remark')}
            rules={[{ max: 255 }]}
          >
            <Input maxLength={255} />
          </Form.Item>
        </Col>
      </Row>
      <div className="account-form-actions">
        <Button
          type="primary"
          htmlType="submit"
          icon={<SaveOutlined />}
          loading={profileMutation.isPending}
        >
          {t('system.account.saveProfile')}
        </Button>
      </div>
    </Form>
  )
}

/** 修改密码面板：成功后登出并跳转登录页。 */
export function AccountPasswordPanel() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { showError } = useRequestError()
  const signOut = useAuthStore((state) => state.signOut)
  const [passwordForm] = Form.useForm<PasswordFormValues>()

  const passwordMutation = useMutation({
    mutationFn: changeCurrentAccountPassword,
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.currentAccount,
      })
      passwordForm.resetFields()
      message.success(t('system.account.passwordChanged'))
      await signOut()
      void navigate({ to: '/login', replace: true })
    },
    onError: (error: Error) => {
      showError(error, t('system.account.passwordChangeFailed'))
    },
  })

  const handlePasswordFinish = (values: PasswordFormValues): void => {
    if (passwordMutation.isPending) return
    if (values.newPassword !== values.confirmPassword) {
      passwordForm.setFields([
        {
          name: 'confirmPassword',
          errors: [t('system.account.passwordMismatch')],
        },
      ])
      passwordForm.focusField?.('confirmPassword')
      return
    }
    const payload: PasswordChange = {
      currentPassword: values.currentPassword,
      newPassword: values.newPassword,
    }
    passwordMutation.mutate(payload)
  }

  const handlePasswordFinishFailed = (errorInfo: unknown): void => {
    const errorFields = readAntdFormValidationErrorFields(errorInfo)
    if (errorFields) {
      focusFirstInvalidField(passwordForm, errorFields)
    }
  }

  return (
    <Form
      form={passwordForm}
      layout="vertical"
      className="account-form"
      onFinish={handlePasswordFinish}
      onFinishFailed={handlePasswordFinishFailed}
    >
      <Row gutter={[24, 0]}>
        <Col span={8}>
          <Form.Item
            name="currentPassword"
            label={t('system.account.currentPassword')}
            rules={[{ required: true }, { max: 128 }]}
          >
            <Input.Password autoComplete="current-password" />
          </Form.Item>
        </Col>
        <Col span={8}>
          <Form.Item
            name="newPassword"
            label={t('system.account.newPassword')}
            rules={[{ required: true }, { min: 8 }, { max: 128 }]}
          >
            <Input.Password autoComplete="new-password" />
          </Form.Item>
        </Col>
        <Col span={8}>
          <Form.Item
            name="confirmPassword"
            label={t('system.account.confirmPassword')}
            rules={[{ required: true }, { min: 8 }, { max: 128 }]}
          >
            <Input.Password autoComplete="new-password" />
          </Form.Item>
        </Col>
      </Row>
      <div className="account-form-actions">
        <Button
          type="primary"
          htmlType="submit"
          icon={<LockOutlined />}
          loading={passwordMutation.isPending}
        >
          {t('system.account.changePassword')}
        </Button>
      </div>
    </Form>
  )
}
