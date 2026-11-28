import type { Metadata } from "next"
import { Suspense } from "react"
import { notFound } from "next/navigation"

import { Gate } from "@/components/ops/ops-shell"
import { WorkbenchView } from "@/components/ops/workbench-view"

export const metadata: Metadata = { title: "Vendor Call & Form" }

export default function OpsWorkbenchDetailPage({ params }: { params: { id: string } }) {
  const id = Number(params.id)
  if (!Number.isInteger(id) || id <= 0) notFound()
  return (
    <Suspense fallback={null}>
      <Gate permission={["ops_prospect_call", "ops_prospect_view_team", "ops_prospect_view_all"]}>
        <WorkbenchView prospectId={id} />
      </Gate>
    </Suspense>
  )
}
