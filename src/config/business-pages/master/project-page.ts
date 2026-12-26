import i18next from 'i18next'
import { createElement } from 'react'
import {
  DEFAULT_PRICE_CLOSED_SETTLE_DAYS,
  DEFAULT_PRICE_CLOSED_SETTLE_DIRECTION,
  DEFAULT_PRICE_DATE_BASIS,
  DEFAULT_PRICE_PERIOD_POLICY,
  DEFAULT_SCOPE_ENFORCEMENT,
  MAX_PRICE_CLOSED_SETTLE_DAYS,
  MAX_PRICE_DATE_OFFSET_DAYS,
  normalizePriceDateBasis,
  normalizePricePeriodPolicy,
  PRICE_PERIOD_OPTIONS,
} from '@/api/master/project-options'
import { STATUS } from '@/constants/status-constants'
import {
  getBrandOptions,
  getCustomerOptions,
  getQuoteRegionOptions,
  getSettlementCompanyOptions,
  materialGradeOptions,
} from '@/module-system/core/module-option-resolvers'
import type {
  ModuleFormFieldOption,
  ModulePageConfig,
} from '@/types/module-page'
import { asString } from '@/utils/type-narrowing'
import { ProjectOpeningBalanceDetailSection } from '@/views/modules/components/ProjectOpeningBalanceDetailSection'
import {
  PRICE_BASIS_LABEL_KEYS,
  PRICE_BASIS_OPTIONS,
  PRICE_CLOSED_SETTLE_DIRECTION_LABEL_KEYS,
  PRICE_CLOSED_SETTLE_DIRECTION_OPTIONS,
  PRICE_PERIOD_LABEL_KEYS,
  PRICE_PERIOD_POLICY_LABEL_KEYS,
  PRICE_PERIOD_POLICY_OPTIONS,
} from '@/views/modules/components/pricing-quote-labels'
import { ProjectPriceRulesField } from '@/views/modules/components/project-price-rules-field'
import {
  ProjectQuoteBrandCategoriesField,
  ProjectQuoteHrb400eFallbackField,
  ProjectQuoteProductsField,
} from '@/views/modules/components/project-quote-config-fields'
import { buildMasterOverview } from '../shared/shared'
import {
  buildEnabledStatusOptions,
  buildMasterActionSet,
  buildMasterStatusFilter,
  buildMasterStatusMap,
} from './master-shared'
import {
  projectCustomerFieldOptions,
  resolveProjectCustomerDisplay,
} from './project-page-utils'

/** 表单值里的字符串数组归一化（品牌矩阵要读同表单的「允许的品牌」）。 */
function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    const text = asString(item).trim()
    return text ? [text] : []
  })
}

/**
 * 允许品牌 / 允许材质的展示口径 —— 列表列与详情页**共用这一个出口**。
 * 空值统一显示 `'—'`。
 */
function formatProjectAllowedSpec(value: unknown): string {
  const values = Array.isArray(value)
    ? value.flatMap((item) => {
        const text = asString(item).trim()
        return text ? [text] : []
      })
    : []
  return values.length ? values.join('、') : '—'
}

export function createProjectPageConfig(): ModulePageConfig {
  const quoteSourceOptions: ModuleFormFieldOption[] = [
    {
      label: i18next.t('modules.pages.project.quoteSourceMysteel'),
      value: 'MYSTEEL',
    },
    {
      label: i18next.t('modules.pages.project.quoteSourceSteelx'),
      value: 'STEELX',
    },
  ]

  const scopeEnforcementOptions: ModuleFormFieldOption[] = [
    {
      label: i18next.t('modules.pages.project.scopeEnforcementWarn'),
      value: DEFAULT_SCOPE_ENFORCEMENT,
    },
    {
      label: i18next.t('modules.pages.project.scopeEnforcementBlock'),
      value: 'BLOCK',
    },
    {
      label: i18next.t('modules.pages.project.scopeEnforcementOff'),
      value: 'OFF',
    },
  ]

  const priceBasisFieldOptions: ModuleFormFieldOption[] =
    PRICE_BASIS_OPTIONS.map((value) => ({
      label: i18next.t(PRICE_BASIS_LABEL_KEYS[value]),
      value,
    }))

  const closedSettleDirectionFieldOptions: ModuleFormFieldOption[] =
    PRICE_CLOSED_SETTLE_DIRECTION_OPTIONS.map((value) => ({
      label: i18next.t(PRICE_CLOSED_SETTLE_DIRECTION_LABEL_KEYS[value]),
      value,
    }))

  const periodPolicyFieldOptions: ModuleFormFieldOption[] =
    PRICE_PERIOD_POLICY_OPTIONS.map((value) => ({
      label: i18next.t(PRICE_PERIOD_POLICY_LABEL_KEYS[value]),
      value,
    }))

  const periodFieldOptions: ModuleFormFieldOption[] = PRICE_PERIOD_OPTIONS.map(
    (value) => ({ label: i18next.t(PRICE_PERIOD_LABEL_KEYS[value]), value }),
  )

  const basicSection = i18next.t('modules.formSections.basic')
  const pricingSection = i18next.t('modules.pages.project.sectionPricing')
  const priceRuleSection = i18next.t('priceRule.title')
  const scopeSection = i18next.t('modules.pages.project.sectionScope')
  const quoteSection = i18next.t('modules.pages.project.sectionQuote')

  return {
    key: 'project',
    title: i18next.t('modules.pages.project.title'),
    kicker: 'Master Data',
    description: i18next.t('modules.pages.project.description'),
    primaryNoKey: 'projectCode',
    showGeneratedPrimaryNoOnCreate: true,
    actions: buildMasterActionSet(),
    // 显式声明 row: 1，避免 module-filter-rows 默认把 customerId 推到第 2 行导致顺序错位为「关键字→状态→客户」。
    filters: [
      {
        key: 'keyword',
        label: i18next.t('modules.filter.keyword'),
        type: 'input',
        placeholder: i18next.t('modules.pages.project.placeholderKeyword'),
        row: 1,
      },
      {
        key: 'customerId',
        label: i18next.t('modules.pages.project.customer'),
        type: 'select',
        options: getCustomerOptions,
        row: 1,
      },
      buildMasterStatusFilter(1),
    ],
    columns: [
      {
        title: i18next.t('modules.pages.project.projectCode'),
        dataIndex: 'projectCode',
        width: 140,
      },
      {
        title: i18next.t('modules.pages.project.projectName'),
        dataIndex: 'projectName',
        width: 200,
        flex: 1,
      },
      {
        title: i18next.t('modules.pages.project.projectNameAbbr'),
        dataIndex: 'projectNameAbbr',
        width: 140,
      },
      {
        title: i18next.t('modules.pages.project.customer'),
        dataIndex: 'customerCode',
        width: 180,
        render: (_value, record) =>
          resolveProjectCustomerDisplay(record, getCustomerOptions()),
      },
      {
        title: i18next.t('modules.pages.project.settlementCompany'),
        dataIndex: 'settlementCompanyName',
        width: 180,
      },
      {
        title: i18next.t('modules.pages.project.projectManager'),
        dataIndex: 'projectManager',
        width: 140,
      },
      {
        title: i18next.t('modules.pages.project.projectAddress'),
        dataIndex: 'projectAddress',
        width: 220,
      },
      {
        title: i18next.t('modules.pages.project.allowedBrands'),
        dataIndex: 'allowedBrands',
        width: 200,
        render: formatProjectAllowedSpec,
      },
      {
        title: i18next.t('modules.pages.project.allowedMaterials'),
        dataIndex: 'allowedMaterials',
        width: 200,
        render: formatProjectAllowedSpec,
      },
      {
        title: i18next.t('modules.columns.status'),
        dataIndex: 'status',
        width: 100,
        type: 'status',
        align: 'center',
      },
      {
        title: i18next.t('modules.columns.remark'),
        dataIndex: 'remark',
        width: 180,
      },
    ],
    defaultHiddenColumnKeys: [
      'projectNameAbbr',
      'projectAddress',
      'allowedBrands',
      'allowedMaterials',
      'remark',
    ],
    detailFields: [
      {
        label: i18next.t('modules.pages.project.projectCode'),
        key: 'projectCode',
      },
      {
        label: i18next.t('modules.pages.project.projectName'),
        key: 'projectName',
      },
      {
        label: i18next.t('modules.pages.project.projectNameAbbr'),
        key: 'projectNameAbbr',
      },
      {
        label: i18next.t('modules.pages.project.customer'),
        key: 'customerCode',
      },
      {
        label: i18next.t('modules.pages.project.settlementCompany'),
        key: 'settlementCompanyName',
      },
      {
        label: i18next.t('modules.pages.project.projectManager'),
        key: 'projectManager',
      },
      {
        label: i18next.t('modules.pages.project.projectAddress'),
        key: 'projectAddress',
      },
      {
        label: i18next.t('modules.pages.project.allowedBrands'),
        key: 'allowedBrands',
      },
      {
        label: i18next.t('modules.pages.project.allowedMaterials'),
        key: 'allowedMaterials',
      },
      {
        label: i18next.t('modules.pages.project.quoteLengthPremium'),
        key: 'quoteLengthPremium',
        type: 'amount',
      },
      {
        label: i18next.t('modules.columns.status'),
        key: 'status',
        type: 'status',
      },
      { label: i18next.t('modules.columns.remark'), key: 'remark' },
    ],
    detailColumnCount: 4,
    detailLayout: 'inline',
    detailInfoTitle: i18next.t('modules.detailCards.masterInfoTitle'),
    detailHeaderMeta: {
      label: `${i18next.t('modules.pages.project.projectName')}：`,
      key: 'projectName',
    },
    detailInfoHiddenKeys: ['projectCode', 'projectName'],
    renderDetailExtras: ({ record }) =>
      createElement(ProjectOpeningBalanceDetailSection, {
        projectId: record.id,
      }),
    formFields: [
      {
        key: 'projectCode',
        section: basicSection,
        label: i18next.t('modules.pages.project.projectCode'),
        type: 'input',
        maxLength: 64,
        required: true,
        disabled: true,
        placeholder: i18next.t(
          'modules.editorWorkspace.autoGeneratedPlaceholder',
        ),
        row: 1,
      },
      {
        key: 'projectName',
        section: basicSection,
        label: i18next.t('modules.pages.project.projectName'),
        type: 'input',
        maxLength: 200,
        required: true,
        row: 1,
      },
      {
        key: 'projectNameAbbr',
        section: basicSection,
        label: i18next.t('modules.pages.project.projectNameAbbr'),
        type: 'input',
        maxLength: 100,
        row: 1,
      },
      {
        key: 'customerId',
        section: basicSection,
        label: i18next.t('modules.pages.project.customer'),
        type: 'select',
        required: true,
        options: projectCustomerFieldOptions,
        masterOptionRequirements: { customers: true },
        row: 1,
      },
      {
        key: 'settlementCompanyId',
        section: basicSection,
        label: i18next.t('modules.pages.project.settlementCompany'),
        type: 'select',
        required: true,
        options: getSettlementCompanyOptions,
        masterOptionRequirements: { settlementCompanies: true },
        row: 2,
      },
      {
        key: 'projectManager',
        section: basicSection,
        label: i18next.t('modules.pages.project.projectManager'),
        type: 'input',
        maxLength: 32,
        row: 2,
      },
      {
        key: 'projectAddress',
        section: basicSection,
        label: i18next.t('modules.pages.project.projectAddress'),
        type: 'input',
        maxLength: 255,
        row: 2,
      },
      {
        key: 'status',
        section: basicSection,
        label: i18next.t('modules.columns.status'),
        type: 'select',
        required: true,
        allowClear: false,
        defaultValue: STATUS.NORMAL,
        options: buildEnabledStatusOptions(),
        row: 2,
      },
      {
        key: 'remark',
        section: basicSection,
        label: i18next.t('modules.columns.remark'),
        type: 'textarea',
        maxLength: 255,
        row: 3,
        fullRow: true,
      },
      {
        key: 'quoteSource',
        label: i18next.t('modules.pages.project.quoteSource'),
        type: 'select',
        defaultValue: 'MYSTEEL',
        options: quoteSourceOptions,
        row: 5,
        section: pricingSection,
      },
      {
        key: 'quoteRegion',
        label: i18next.t('modules.pages.project.quoteRegion'),
        type: 'select',
        options: getQuoteRegionOptions,
        allowClear: true,
        row: 5,
        section: pricingSection,
      },
      {
        key: 'priceDateBasis',
        label: i18next.t('modules.pages.project.priceDateBasis'),
        type: 'select',
        defaultValue: DEFAULT_PRICE_DATE_BASIS,
        options: priceBasisFieldOptions,
        tooltip: i18next.t('modules.pages.project.priceDateBasisHint'),
        extra: i18next.t('modules.pages.project.priceDateBasisHint'),
        row: 5,
        section: pricingSection,
      },
      {
        key: 'priceDateOffsetDays',
        label: i18next.t('modules.pages.project.priceDateOffsetDays'),
        type: 'number',
        defaultValue: 0,
        min: 0,
        max: MAX_PRICE_DATE_OFFSET_DAYS,
        precision: 0,
        step: 1,
        disabledWhen: (form) =>
          normalizePriceDateBasis(form?.priceDateBasis) !== 'ORDER',
        tooltip: i18next.t('modules.pages.project.priceDateOffsetDaysHint'),
        extra: i18next.t('modules.pages.project.priceDateOffsetDaysHint'),
        row: 5,
        section: pricingSection,
      },
      {
        key: 'priceClosedSettleDirection',
        label: i18next.t('modules.pages.project.priceClosedSettleDirection'),
        type: 'select',
        defaultValue: DEFAULT_PRICE_CLOSED_SETTLE_DIRECTION,
        options: closedSettleDirectionFieldOptions,
        disabledWhen: (form) =>
          normalizePriceDateBasis(form?.priceDateBasis) === 'MANUAL',
        tooltip: i18next.t(
          'modules.pages.project.priceClosedSettleDirectionHint',
        ),
        extra: i18next.t(
          'modules.pages.project.priceClosedSettleDirectionHint',
        ),
        row: 6,
        section: pricingSection,
      },
      {
        key: 'priceClosedSettleDays',
        label: i18next.t('modules.pages.project.priceClosedSettleDays'),
        type: 'number',
        defaultValue: DEFAULT_PRICE_CLOSED_SETTLE_DAYS,
        min: 0,
        max: MAX_PRICE_CLOSED_SETTLE_DAYS,
        precision: 0,
        step: 1,
        disabledWhen: (form) =>
          normalizePriceDateBasis(form?.priceDateBasis) === 'MANUAL',
        tooltip: i18next.t('modules.pages.project.priceClosedSettleDaysHint'),
        extra: i18next.t('modules.pages.project.priceClosedSettleDaysHint'),
        row: 6,
        section: pricingSection,
      },
      {
        key: 'pricePeriodPolicy',
        label: i18next.t('modules.pages.project.pricePeriodPolicy'),
        type: 'select',
        defaultValue: DEFAULT_PRICE_PERIOD_POLICY,
        options: periodPolicyFieldOptions,
        tooltip: i18next.t('modules.pages.project.pricePeriodPolicyHint'),
        extra: i18next.t('modules.pages.project.pricePeriodPolicyHint'),
        row: 6,
        section: pricingSection,
      },
      {
        key: 'pricePeriodFixed',
        label: i18next.t('modules.pages.project.pricePeriodFixed'),
        type: 'select',
        allowClear: true,
        options: periodFieldOptions,
        disabledWhen: (form) =>
          normalizePricePeriodPolicy(form?.pricePeriodPolicy) !== 'FIXED',
        validate: (value, form) =>
          normalizePricePeriodPolicy(form?.pricePeriodPolicy) === 'FIXED' &&
          !asString(value).trim()
            ? i18next.t('modules.pages.project.pricePeriodFixedRequired')
            : null,
        tooltip: i18next.t('modules.pages.project.pricePeriodFixedHint'),
        extra: i18next.t('modules.pages.project.pricePeriodFixedHint'),
        row: 6,
        section: pricingSection,
      },
      {
        key: 'priceRules',
        colSpan: 24,
        label: i18next.t('priceRule.title'),
        type: 'multiSelect',
        render: (context) =>
          createElement(ProjectPriceRulesField, {
            projectId: context.recordId,
            disabled: context.disabled,
            label: context.label,
          }),
        tooltip: i18next.t('priceRule.hint'),
        extra: i18next.t('priceRule.hint'),
        row: 7,
        section: priceRuleSection,
      },
      {
        key: 'allowedBrands',
        colSpan: 12,
        label: i18next.t('modules.pages.project.allowedBrands'),
        type: 'multiSelect',
        options: getBrandOptions,
        placeholder: i18next.t('modules.pages.project.allowedSpecPlaceholder'),
        tooltip: i18next.t('modules.pages.project.allowedSpecHint'),
        extra: i18next.t('modules.pages.project.allowedSpecHint'),
        row: 8,
        section: scopeSection,
      },
      {
        key: 'allowedBrandSeverity',
        colSpan: 12,
        label: i18next.t('modules.pages.project.scopeEnforcementBrand'),
        placeholder: i18next.t(
          'modules.pages.project.scopeEnforcementPlaceholder',
        ),
        type: 'select',
        defaultValue: DEFAULT_SCOPE_ENFORCEMENT,
        options: scopeEnforcementOptions,
        tooltip: i18next.t('modules.pages.project.scopeEnforcementHint'),
        extra: i18next.t('modules.pages.project.scopeEnforcementHint'),
        row: 8,
        section: scopeSection,
      },
      {
        key: 'allowedMaterials',
        colSpan: 12,
        label: i18next.t('modules.pages.project.allowedMaterials'),
        type: 'multiSelect',
        options: materialGradeOptions,
        placeholder: i18next.t('modules.pages.project.allowedSpecPlaceholder'),
        tooltip: i18next.t('modules.pages.project.allowedSpecHint'),
        extra: i18next.t('modules.pages.project.allowedSpecHint'),
        row: 9,
        section: scopeSection,
      },
      {
        key: 'allowedMaterialSeverity',
        colSpan: 12,
        label: i18next.t('modules.pages.project.scopeEnforcementMaterial'),
        placeholder: i18next.t(
          'modules.pages.project.scopeEnforcementPlaceholder',
        ),
        type: 'select',
        defaultValue: DEFAULT_SCOPE_ENFORCEMENT,
        options: scopeEnforcementOptions,
        tooltip: i18next.t('modules.pages.project.scopeEnforcementHint'),
        extra: i18next.t('modules.pages.project.scopeEnforcementHint'),
        row: 9,
        section: scopeSection,
      },
      {
        key: 'quoteBrandCategories',
        colSpan: 24,
        label: i18next.t('modules.pages.project.quoteBrandCategories'),
        type: 'multiSelect',
        render: (context) =>
          createElement(ProjectQuoteBrandCategoriesField, {
            brands: asStringArray(context.values.allowedBrands),
            disabled: context.disabled,
            label: context.label,
          }),
        tooltip: i18next.t('modules.pages.project.quoteBrandCategoriesHint'),
        extra: i18next.t('modules.pages.project.quoteBrandCategoriesHint'),
        row: 10,
        section: quoteSection,
      },
      {
        key: 'quoteProducts',
        colSpan: 24,
        label: i18next.t('modules.pages.project.quoteProducts'),
        type: 'multiSelect',
        render: (context) =>
          createElement(ProjectQuoteProductsField, {
            disabled: context.disabled,
            label: context.label,
          }),
        placeholder: i18next.t(
          'modules.pages.project.quoteProductsPlaceholder',
        ),
        tooltip: i18next.t('modules.pages.project.quoteProductsHint'),
        extra: i18next.t('modules.pages.project.quoteProductsHint'),
        row: 11,
        section: quoteSection,
      },
      {
        key: 'quoteLengthPremium',
        colSpan: 12,
        label: i18next.t('modules.pages.project.quoteLengthPremium'),
        type: 'number',
        min: 0,
        precision: 2,
        step: 1,
        tooltip: i18next.t('modules.pages.project.quoteLengthPremiumHint'),
        extra: i18next.t('modules.pages.project.quoteLengthPremiumHint'),
        row: 13,
        section: quoteSection,
      },
      {
        key: 'quoteHrb400eFallback',
        colSpan: 12,
        label: i18next.t('modules.pages.project.quoteHrb400eFallback'),
        type: 'segmented',
        defaultValue: false,
        render: (context) =>
          createElement(ProjectQuoteHrb400eFallbackField, {
            disabled: context.disabled,
          }),
        tooltip: i18next.t('modules.pages.project.quoteHrb400eFallbackHint'),
        extra: i18next.t('modules.pages.project.quoteHrb400eFallbackHint'),
        row: 13,
        section: quoteSection,
      },
    ],
    data: [],
    buildOverview: buildMasterOverview,
    statusMap: buildMasterStatusMap(),
    rowHighlightStatuses: [STATUS.DISABLED],
    saveFields: {
      scalar: [
        'projectCode',
        'projectName',
        'projectNameAbbr',
        'projectAddress',
        'projectManager',
        'customerId',
        'customerCode',
        'settlementCompanyId',
        'settlementCompanyName',
        'status',
        'priceFloatMode',
        'priceFloatValue',
        'quoteSource',
        'quoteRegion',
        'allowedBrands',
        'allowedMaterials',
        'allowedBrandSeverity',
        'allowedMaterialSeverity',
        'quoteProducts',
        'quoteBrandCategories',
        'quoteLengthPremium',
        'quoteHrb400eFallback',
        'priceDateBasis',
        'priceDateOffsetDays',
        'priceClosedSettleDirection',
        'priceClosedSettleDays',
        'pricePeriodPolicy',
        'pricePeriodFixed',
        'remark',
      ],
    },
  }
}

const projectPageConfig: ModulePageConfig = createProjectPageConfig()

export const masterProjectPageConfigs: Record<string, ModulePageConfig> = {
  [projectPageConfig.key]: projectPageConfig,
}
