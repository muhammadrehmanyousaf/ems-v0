// Unified 1-page Call & Done-Vendor Workbench API client (/api/v1/ops/prospects/:id/workbench & /workbench/quick-vendor).
import api from "@/lib/axiosConfig"
import type { ListingView, MediaList, OnboardingDraft, Sheet, SheetData } from "@/lib/api/ops-onboarding"
import type { AuditEventRow, CallChannel, CallLogRow, CallOutcome, ListingMatch, ProspectFull, TaskRow } from "@/lib/api/ops-prospects"

async function unwrap<T>(p: Promise<{ data: { data: T } }>): Promise<T> {
  const res = await p
  return res.data.data
}

const BASE = "/api/v1/ops"

export type WorkbenchAction = "save" | "done" | "callback" | "create_listing" | "publish"

import type { ProspectMediaLink } from "@/lib/api/ops-prospects"

export interface WorkbenchPayload {
  prospect: ProspectFull
  calls: CallLogRow[]
  tasks: TaskRow[]
  listing: ListingMatch | null
  events: AuditEventRow[]
  sheet: Sheet
  draft: OnboardingDraft
  liveListing: ListingView | null
  media: (MediaList & { mediaLinks?: ProspectMediaLink[] }) | null
  genericPhone: { defaultPhone: string; keys: string[] }
}

export interface WorkbenchSaveBody {
  action?: WorkbenchAction
  basic?: {
    name?: string
    vendorType?: string | null
    cityId?: number | string | null
    city?: string | null
    area?: string | null
    address?: string | null
    mapsUrl?: string | null
    website?: string | null
    email?: string | null
    contactPerson?: string | null
    phone?: string
    whatsapp?: string
    internalPhone?: string | null
    usesGenericPhone?: boolean
    notes?: string | null
    mediaLinks?: ProspectMediaLink[]
    socialLinks?: { platform?: string; url: string }[]
  }
  sheetData?: SheetData
  call?: {
    outcome?: CallOutcome
    disposition?: string
    channel?: CallChannel
    note?: string
    nextActionAt?: string
    forceLog?: boolean
  }
  consentAgreed?: boolean
  consentNote?: string
}

export interface WorkbenchSaveResult {
  saved: boolean
  action: WorkbenchAction
  workbench: WorkbenchPayload
  listingOutcome: { businessId: number; status: string } | null
  publishedOutcome: { businessId: number; status: string } | null
  listingWarning: { code?: string; message?: string; gaps?: string[] } | null
}

export const workbenchApi = {
  sheetSchema: (vendorType?: string | null): Promise<{ vendorType: string | null; sheet: Sheet; supportedTypes: string[] }> =>
    unwrap(api.get(`${BASE}/sheets`, { params: vendorType ? { vendorType } : undefined })),
  get: (prospectId: number): Promise<WorkbenchPayload> => unwrap(api.get(`${BASE}/prospects/${prospectId}/workbench`)),
  save: (prospectId: number, body: WorkbenchSaveBody): Promise<WorkbenchSaveResult> =>
    unwrap(api.put(`${BASE}/prospects/${prospectId}/workbench`, body)),
  quickCreate: (body: WorkbenchSaveBody): Promise<WorkbenchSaveResult> =>
    unwrap(api.post(`${BASE}/workbench/quick-vendor`, body)),
}
