import { expect, it } from "vitest"
import { mapWithdrawalCatalog, mapWithdrawalDetail } from "./withdrawals"

it("mapWithdrawalCatalog fills pendingPolicy and arrays when API omits them", () => {
  const catalog = mapWithdrawalCatalog({})
  expect(catalog.pendingPolicy.note.length).toBeGreaterThan(0)
  expect(catalog.pendingPolicy.minAmountPending).toBe(true)
  expect(catalog.pendingPolicy.feePolicyPending).toBe(true)
  expect(catalog.pendingPolicy.autoPayoutPending).toBe(true)
  expect(catalog.modules.length).toBeGreaterThan(0)
  expect(catalog.statuses.length).toBeGreaterThan(0)
  expect(Array.isArray(catalog.audit)).toBe(true)
  expect(catalog.payoutGapNote.length).toBeGreaterThan(0)
  expect(catalog.mockOnly).toBe(false)
})

it("mapWithdrawalDetail fills audit/notes when nested application is flat", () => {
  const detail = mapWithdrawalDetail({ id: "wd-1", amount: 100.5, status: "PENDING_REVIEW" })
  expect(detail.application.withdrawalId).toBe("wd-1")
  expect(detail.application.amount).toBe(100.5)
  expect(Array.isArray(detail.audit)).toBe(true)
  expect(detail.balanceNote.length).toBeGreaterThan(0)
  expect(detail.application.allowedActions).toEqual(["approve", "reject"])
})

it("mapWithdrawalApplication keeps API yuan amounts as-is (no /100 or *100)", async () => {
  const { mapWithdrawalApplication } = await import("./withdrawals")
  const row = mapWithdrawalApplication({
    id: "wd-api-1",
    redemptionNo: "RN-API-1",
    accountId: "p1",
    amount: 1000,
    netAmount: 1000,
    fee: 0,
    status: "PENDING_REVIEW",
    createdAt: "2024-11-05T01:45:19.129Z",
  })
  expect(row.amount).toBe(1000)
  expect(row.netAmount).toBe(1000)
  expect(row.fee).toBe(0)
  expect(row.accountId).toBe("p1")
  expect(row.redemptionNo).toBe("RN-API-1")
  expect(row.withdrawalId).toBe("wd-api-1")
})

it("mapWithdrawalApplication falls back redemptionNo to empty when API omits it", async () => {
  const { mapWithdrawalApplication } = await import("./withdrawals")
  const row = mapWithdrawalApplication({ id: "wd-2", amount: 1, status: "PENDING_REVIEW" })
  expect(row.redemptionNo).toBe("")
  expect(row.withdrawalId).toBe("wd-2")
})

it("maps backend redemption DTO id/status/actions onto the withdrawals page shape", async () => {
  const { mapWithdrawalApplication, mapWithdrawalDetail } = await import("./withdrawals")
  const row = mapWithdrawalApplication({
    redemptionId: "rdp_ssc7tgzw",
    redemptionNo: "rdp_ssc7tgzw",
    points: 200,
    amount: 200,
    netAmount: 200,
    fee: 0,
    status: "APPROVED",
    identity: "partner",
    identityLabel: "合伙人",
    applicantName: "测试用户",
    applicantPhone: "13900000001",
    accountId: "u1",
    version: 2,
    allowedActions: ["confirm-settled"],
  })
  expect(row.withdrawalId).toBe("rdp_ssc7tgzw")
  expect(row.redemptionNo).toBe("rdp_ssc7tgzw")
  expect(row.status).toBe("PROCESSING")
  expect(row.allowedActions).toEqual(["register-receipt"])
  expect(row.accountName).toBe("测试用户")
  expect(row.phone).toBe("13900000001")

  const detail = mapWithdrawalDetail({
    redemption: {
      redemptionId: "rdp_ssc7tgzw",
      status: "APPROVED",
      allowedActions: ["confirm-settled"],
      version: 2,
    },
    audit: [],
  })
  expect(detail.application.withdrawalId).toBe("rdp_ssc7tgzw")
  expect(detail.application.status).toBe("PROCESSING")
  expect(detail.application.allowedActions).toEqual(["register-receipt"])
})

it("maps SETTLED to SUCCEEDED and catalog APPROVED to PROCESSING", async () => {
  const { mapWithdrawalApplication, mapWithdrawalCatalog } = await import("./withdrawals")
  const row = mapWithdrawalApplication({ redemptionId: "rdp_done", status: "SETTLED", allowedActions: [] })
  expect(row.withdrawalId).toBe("rdp_done")
  expect(row.status).toBe("SUCCEEDED")
  expect(row.allowedActions).toEqual([])
  const catalog = mapWithdrawalCatalog({
    statuses: [
      { value: "PENDING_REVIEW", label: "待审核" },
      { value: "APPROVED", label: "已通过" },
      { value: "SETTLED", label: "已结算" },
      { value: "REJECTED", label: "已驳回" },
    ],
  })
  expect(catalog.statuses.map((s) => s.value)).toEqual([
    "PENDING_REVIEW",
    "PROCESSING",
    "SUCCEEDED",
    "REJECTED",
  ])
})
