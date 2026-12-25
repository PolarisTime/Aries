import { Button, Divider, Popconfirm } from 'antd'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

export interface ActionItem {
  key: string
  label: string
  icon?: ReactNode
  danger?: boolean
  confirm?: string
  visible?: boolean
  disabled?: boolean
  onClick: () => void
}

interface Props {
  items: ActionItem[]
  maxVisible?: number
}

export function TableActions({ items, maxVisible }: Props) {
  const { t } = useTranslation()
  const visible = items.filter((item) => item.visible !== false)
  if (visible.length === 0) {
    return <span className="table-action-empty">--</span>
  }

  const displayItems = maxVisible ? visible.slice(0, maxVisible) : visible

  return (
    <div className="table-action-group">
      {displayItems.map((item, index) => {
        const buttonClassName = [
          'table-action-btn',
          item.danger ? 'table-action-danger' : '',
          item.disabled ? 'table-action-disabled' : '',
        ]
          .filter(Boolean)
          .join(' ')

        return (
          <span key={item.key}>
            {index > 0 && <Divider vertical />}
            {item.confirm ? (
              <Popconfirm
                title={item.confirm}
                disabled={item.disabled}
                onConfirm={item.onClick}
                okText={t('common.ok')}
                cancelText={t('common.cancel')}
              >
                <Button
                  type="link"
                  danger={item.danger}
                  disabled={item.disabled}
                  icon={item.icon}
                  className={buttonClassName}
                  size="small"
                >
                  {item.label}
                </Button>
              </Popconfirm>
            ) : (
              <Button
                type="link"
                danger={item.danger}
                disabled={item.disabled}
                icon={item.icon}
                onClick={item.onClick}
                className={buttonClassName}
                size="small"
              >
                {item.label}
              </Button>
            )}
          </span>
        )
      })}
    </div>
  )
}
