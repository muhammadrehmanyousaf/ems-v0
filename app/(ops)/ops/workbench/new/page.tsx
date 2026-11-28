import type { Metadata } from "next"
import { Suspense } from "react"

import { Gate } from "@/components/ops/ops-shell"
import { WorkbenchView } from "@/components/ops/workbench-view"

export const metadata: Metadata = { title: "Live Call & Vendor Entry" }

export default function OpsWorkbenchNewPage() {
  return (
    <Suspense fallback={null}>
      <Gate permission={["ops_prospect_call", "ops_prospect_import"]}>
        <WorkbenchView prospectId={null} />
      </Gate>
    </Suspense>
  )
}
