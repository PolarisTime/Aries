import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { z } from 'zod'

const { apiGetMock, apiPostMock } = vi.hoisted(() => ({
  apiGetMock: vi.fn(),
  apiPostMock: vi.fn(),
}))

vi.mock('@/api/core/client', () => ({
  apiGet: (url: string, schema: z.ZodType, config?: unknown) => {
    const raw = apiGetMock(url, config)
    return Promise.resolve(schema.parse(raw))
  },
  apiPost: (
    url: string,
    schema: z.ZodType,
    data?: unknown,
    config?: unknown,
  ) => {
    const raw = apiPostMock(url, data, config)
    return Promise.resolve(schema.parse(raw))
  },
  apiPut: vi.fn(),
  downloadGet: vi.fn(),
}))

import { getAttachmentBindings } from './business-attachments'

describe('business-attachments schema nullish 契约（C9）', () => {
  beforeEach(() => {
    apiGetMock.mockReset()
    apiPostMock.mockReset()
  })

  it('非图片/PDF 附件（.xlsx/.docx/.zip）返回 previewUrl: null 时不触发契约异常', async () => {
    apiGetMock.mockReturnValueOnce({
      moduleKey: 'sales-order',
      recordId: '10001',
      attachments: [
        {
          id: '20001',
          name: '报价明细.xlsx',
          fileName: 'stored.xlsx',
          originalFileName: '报价明细.xlsx',
          contentType:
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          fileSize: 2048,
          sourceType: 'PAGE_UPLOAD',
          uploader: null,
          uploadTime: '2026-12-25T05:00:00',
          previewSupported: false,
          previewType: 'none',
          previewUrl: null,
          downloadUrl:
            '/api/v2.0/attachments/20001/content?disposition=attachment',
          storageType: 'local',
          storageLabel: '本机存储',
        },
      ],
    })

    const result = await getAttachmentBindings('sales-order', '10001')

    expect(result.attachments).toHaveLength(1)
    expect(result.attachments[0].id).toBe('20001')
    expect(result.attachments[0].previewUrl).toBeUndefined()
    expect(result.attachments[0].uploader).toBeUndefined()
  })
})
