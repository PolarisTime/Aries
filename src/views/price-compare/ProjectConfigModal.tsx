import { Button, Empty, Flex, InputNumber, Modal, Typography } from 'antd'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useTabOpen } from '@/layouts/tabs/use-tab-open'
import { modal } from '@/utils/antd-app'
import {
  applyFreightDraft,
  createFreightDraft,
  DEFAULT_FREIGHT,
  type FreightDraft,
  isFreightDraftDirty,
} from './project-config-draft'
import type { ProjectConfig } from './types'

const { Text } = Typography

type Props = {
  open: boolean
  config: ProjectConfig
  onClose: () => void
  onSave: (config: ProjectConfig) => void
}

/**
 * 报单比价「项目配置」弹层 —— **只剩每品牌运费**。
 *
 * <p>2026-11-16 用户定稿：品牌、品种、规格、定尺加价、抗震牌号代取、指定品牌都在
 * 「基础数据 → 项目资料」维护；本弹层品牌**只读**（来自服务端由项目资料派生的配置），
 * 保存时 `PUT /quote-project-configs/{id}` **只发运费**（`{brands:[{brandName,freight}], remark?}`）。</p>
 *
 * <p>不在本弹层再放一套品牌增删/品类/商品控件：同一配置两处可改，必然出现两份互相打架的值。</p>
 */
export function ProjectConfigModal({ open, config, onClose, onSave }: Props) {
  const { t } = useTranslation()
  const openTab = useTabOpen()
  const [draft, setDraft] = useState<FreightDraft>(() =>
    createFreightDraft(config),
  )
  const wasOpenRef = useRef(false)

  // 仅在 open 由 false → true 时初始化草稿；打开期间 config 后台刷新不重置用户正在编辑的内容
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setDraft(createFreightDraft(config))
    }
    wasOpenRef.current = open
  }, [open, config])

  const setFreight = (brand: string, value: number | null) => {
    setDraft((current) => ({
      ...current,
      freightMap: {
        ...current.freightMap,
        [brand]: value === null ? null : value,
      },
    }))
  }

  const handleCancel = () => {
    if (!isFreightDraftDirty(config, draft)) {
      onClose()
      return
    }
    modal.confirm({
      title: t('priceCompare.config.discardTitle'),
      okText: t('priceCompare.config.abandon'),
      cancelText: t('priceCompare.config.continueEditing'),
      onOk: onClose,
    })
  }

  const handleGotoProject = () => {
    const go = () => {
      onClose()
      openTab({ pathname: '/project' })
    }
    if (!isFreightDraftDirty(config, draft)) {
      go()
      return
    }
    modal.confirm({
      title: t('priceCompare.config.discardTitle'),
      okText: t('priceCompare.config.abandon'),
      cancelText: t('priceCompare.config.continueEditing'),
      onOk: go,
    })
  }

  return (
    <Modal
      centered
      title={t('priceCompare.config.title')}
      open={open}
      width={560}
      destroyOnHidden
      mask={{ blur: true }}
      okText={t('common.save')}
      cancelText={t('common.cancel')}
      onOk={() => {
        onSave(applyFreightDraft(config, draft))
        onClose()
      }}
      onCancel={handleCancel}
      styles={{
        body: {
          maxHeight: '64vh',
          overflowY: 'auto',
          paddingTop: 8,
          paddingRight: 'var(--space-xs)',
        },
      }}
    >
      <Flex gap={12} vertical>
        <Flex gap={4} vertical>
          <Text type="secondary">
            {t('priceCompare.config.freightOnlyHint')}
          </Text>
          {/* 只有数字没有计量口径时，用户不知道「30」是运费、加价还是别的什么 */}
          <Flex align="center" justify="space-between" gap={8} wrap="wrap">
            <Text type="secondary">
              {t('priceCompare.config.freightIntro')}
            </Text>
            <Button
              className="price-compare-config-goto-project"
              size="small"
              type="link"
              onClick={handleGotoProject}
            >
              {t('priceCompare.config.gotoProject')}
            </Button>
          </Flex>
        </Flex>

        {draft.brands.length === 0 ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={t('priceCompare.config.noBrands')}
          />
        ) : (
          <div className="pc-freight-table">
            {/* 列头：品牌 / 运费(元/吨)。没有它，输入框里的 30.00 看不出是什么口径 */}
            <div className="pc-freight-head">
              <span>{t('priceCompare.config.freightColumnBrand')}</span>
              <span className="pc-freight-head-value">
                {t('priceCompare.config.freight')}
              </span>
            </div>
            {draft.brands.map((brand) => (
              <div className="pc-brand-row" key={brand}>
                <Text className="pc-brand-name" title={brand}>
                  {brand}
                </Text>
                <InputNumber
                  aria-label={`${brand} ${t('priceCompare.config.freight')}`}
                  className="pc-freight-input"
                  min={0}
                  placeholder="0"
                  precision={2}
                  step={1}
                  suffix={
                    <span className="pc-freight-unit">
                      {t('priceCompare.config.freightUnit')}
                    </span>
                  }
                  value={
                    draft.freightMap[brand] === undefined
                      ? DEFAULT_FREIGHT
                      : draft.freightMap[brand]
                  }
                  onChange={(value) => setFreight(brand, value)}
                />
              </div>
            ))}
          </div>
        )}
      </Flex>
    </Modal>
  )
}
