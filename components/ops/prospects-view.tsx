"use client"

// The prospect list: tabs with live counts, search, filters, bulk reassign (leads), export (managers), add by hand.
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useEffect, useMemo, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Download, Eye, ExternalLink, Image as ImageIcon, MessageCircle, Phone, Plus, Trash2, Users, Video } from "lucide-react"

import { useOps } from "@/components/ops/ops-shell"
import { PhoneActions, StatusBadge, dueLabel, fmtPhone } from "@/components/ops/prospect-bits"
import { toWaNumber } from "@/lib/ops/whatsapp"
import { Btn, Card, Empty, ErrorState, Field, Input, Modal, Notice, PageHead, Pager, SearchBox, Select, SkelRows, Status, TabBar, Textarea, fmtWhen, useOpsToast } from "@/components/ops/ops-ui"
import { opsApi, opsErrorMessage } from "@/lib/api/ops"
import { prospectsApi, type ProspectQuery, type ProspectRow, type ProspectView } from "@/lib/api/ops-prospects"
import { VENDOR_TYPES } from "@/lib/vendor-types"

const JUNK_DISH_RE = /^(detail[-_\s]*icon|icon[-_\s]*detail)$/i
const SKIP_EXTRA_KEYS = new Set([
  "name", "ownerName", "phoneNumber", "whatsappNumber", "email", "city", "subArea",
  "officeAddress", "officeGoogleLink", "description", "minimumPrice", "maxCapacity",
  "subBusinessType", "packages", "menus", "halls", "socialLinks",
])

function fmtPkrVal(raw: unknown): string {
  if (raw === undefined || raw === null || raw === "") return "—"
  const cleaned = String(raw).replace(/pkr|rs\.?|,/gi, "").trim()
  const n = Number(cleaned)
  if (!Number.isFinite(n)) return String(raw)
  return `PKR ${n.toLocaleString("en-PK")}`
}
function cleanFeatureStr(raw: unknown): string {
  const s = Array.isArray(raw) ? raw.map((x) => String(x || "")).join(", ") : String(raw || "")
  return s
    .replace(/\b(?:detail[-_\s]*icon|icon[-_\s]*detail|icon)\b/gi, ", ")
    .replace(/\s*,(?!\d)/g, ", ")
    .replace(/(?:,\s*){2,}/g, ", ")
    .replace(/^(?:,\s*)+|(?:,\s*)+$/g, "")
    .replace(/\s+/g, " ")
    .trim()
}

function ProspectFactSheetModal({
  prospectId,
  onClose,
  canDelete,
  onDeleteRequest,
}: {
  prospectId: number | null
  onClose: () => void
  canDelete: boolean
  onDeleteRequest: (p: { id: number; name: string; status: string; businessId?: number | null }) => void
}) {
  const q = useQuery({
    queryKey: ["ops", "prospect", prospectId],
    queryFn: () => prospectsApi.get(prospectId!),
    enabled: prospectId !== null,
    staleTime: 10_000,
  })
  const d = q.data
  const p = d?.prospect
  const sum = (p?.vendorSummary && typeof p.vendorSummary === "object" ? p.vendorSummary : {}) as Record<string, unknown>
  const draft = (p?.draftData && typeof p.draftData === "object" ? p.draftData : {}) as Record<string, unknown>
  const hallsRaw = Array.isArray(p?.subVenues) && p.subVenues.length
    ? p.subVenues.map((s) => ({ name: s.name, capacity: s.comfortCapacity, price: s.basePricePkr }))
    : Array.isArray(draft.halls) && draft.halls.length
      ? (draft.halls as Record<string, unknown>[])
      : Array.isArray(sum.halls)
        ? (sum.halls as Record<string, unknown>[])
        : []
  const packagesRaw = Array.isArray(draft.packages) && draft.packages.length
    ? (draft.packages as Record<string, unknown>[])
    : Array.isArray(sum.packages)
      ? (sum.packages as Record<string, unknown>[])
      : []
  const menusRaw = Array.isArray(draft.menus) && draft.menus.length
    ? (draft.menus as Record<string, unknown>[])
    : Array.isArray(sum.menus)
      ? (sum.menus as Record<string, unknown>[])
      : []
  const images = Array.isArray(p?.images) && p.images.length ? p.images : (Array.isArray(sum.images) ? (sum.images as string[]) : [])
  const videos = Array.isArray(p?.videos) ? p.videos : []
  const mediaLinks = Array.isArray(p?.mediaLinks) && p.mediaLinks.length ? p.mediaLinks : (Array.isArray(sum.mediaLinks) ? (sum.mediaLinks as { url: string; kind: string; label?: string }[]) : [])
  const extraPairs = Object.entries(draft).filter(([k, v]) => {
    if (SKIP_EXTRA_KEYS.has(k)) return false
    if (v === undefined || v === null || v === "") return false
    if (Array.isArray(v) && v.length === 0) return false
    return true
  })

  return (
    <Modal
      open={prospectId !== null}
      onClose={onClose}
      size="wide"
      title={p ? `${p.name} — Complete Vendor Sheet` : "Loading vendor sheet…"}
      description={p ? [p.vendorType, p.cityName, p.area].filter(Boolean).join(" · ") || "Complete stored vendor information" : undefined}
      footer={
        p ? (
          <>
            {canDelete && p.status !== "live" && (
              <Btn variant="danger" icon={<Trash2 size={14} aria-hidden />} onClick={() => onDeleteRequest({ id: p.id, name: p.name, status: p.status, businessId: p.businessId })}>
                Delete
              </Btn>
            )}
            <Link href={`/ops/workbench/${p.id}`} className="btn btn-primary" onClick={onClose}>
              Open Full Workbench Form
            </Link>
          </>
        ) : <Btn onClick={onClose}>Close</Btn>
      }
    >
      {q.isLoading ? (
        <SkelRows rows={6} />
      ) : q.isError || !p ? (
        <ErrorState message={opsErrorMessage(q.error, "Could not load full vendor sheet.")} onRetry={() => q.refetch()} />
      ) : (
        <div className="stack" style={{ gap: 14 }}>
          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <StatusBadge status={p.status} />
            {p.usesGenericPhone && <Status tone="acc">Generic # (0327-4811220)</Status>}
            {p.startingPricePkr != null && <Status tone="ok">From {fmtPkrVal(p.startingPricePkr)}</Status>}
            {p.capacity != null && <Status tone="info">{p.capacity} Guests</Status>}
            <Status tone={images.length + videos.length + mediaLinks.length > 0 ? "ok" : "warn"}>
              {images.length} photos · {videos.length} videos{mediaLinks.length ? ` · ${mediaLinks.length} links` : ""}
            </Status>
          </div>

          <div className="grid2">
            <div className="card" style={{ padding: 12 }}>
              <div className="td-name" style={{ fontSize: 13, marginBottom: 6 }}>Contact &amp; Location</div>
              <dl className="kv">
                <dt>Owner / Contact</dt><dd>{p.contactPerson || String(draft.ownerName || "—")}</dd>
                <dt>Phones</dt><dd>{p.phones.map((x) => x.raw).join(" / ") || "—"}</dd>
                <dt>Original # (Team Only)</dt>
                <dd>
                  {p.internalPhone ? (
                    <span className="row" style={{ gap: 6 }}>
                      <span className="strong num">{p.internalPhone}</span>
                      <a className="btn btn-ghost sm" href={`tel:${p.internalPhone.replace(/[^\d+]/g, "")}`} title="Call Original Number"><Phone size={13} aria-hidden />Call</a>
                      {toWaNumber(p.internalPhone) && <a className="btn btn-ghost sm" href={`https://wa.me/${toWaNumber(p.internalPhone)}`} target="_blank" rel="noopener noreferrer" title="WhatsApp Original Number"><MessageCircle size={13} aria-hidden />WA</a>}
                    </span>
                  ) : "—"}
                </dd>
                <dt>WhatsApp</dt><dd>{p.whatsapp || String(draft.whatsappNumber || "—")}</dd>
                <dt>Email</dt><dd>{p.email || "—"}</dd>
                <dt>Address</dt><dd>{p.address || String(draft.officeAddress || "—")}</dd>
                {p.website && <><dt>Website</dt><dd><a href={p.website} target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent-ink)" }}>{p.website}</a></dd></>}
                {p.mapsUrl && <><dt>Google Maps</dt><dd><a href={p.mapsUrl} target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent-ink)" }}>Open map</a></dd></>}
                {p.notes && <><dt>Notes</dt><dd style={{ whiteSpace: "pre-wrap" }}>{p.notes}</dd></>}
              </dl>
            </div>

            <div className="card" style={{ padding: 12 }}>
              <div className="td-name" style={{ fontSize: 13, marginBottom: 6 }}>Halls / Lawns ({hallsRaw.length})</div>
              {hallsRaw.length === 0 ? (
                <p className="small muted" style={{ margin: 0 }}>No individual halls/lawns entered yet.</p>
              ) : (
                <div className="stack" style={{ gap: 6 }}>
                  {hallsRaw.map((h, i) => (
                    <div key={i} className="row between" style={{ padding: "6px 8px", borderRadius: 6, background: "var(--surface-2)", border: "1px solid var(--border)" }}>
                      <span className="strong small">{String(h.name || `Hall ${i + 1}`)}</span>
                      <span className="small num">
                        {[
                          h.capacity != null && h.capacity !== "" ? `${String(h.capacity)} guests` : null,
                          h.price != null && h.price !== "" ? fmtPkrVal(h.price) : null,
                        ].filter(Boolean).join(" · ") || "—"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Packages & Food Menus */}
          <div className="grid2">
            <div className="card" style={{ padding: 12 }}>
              <div className="td-name" style={{ fontSize: 13, marginBottom: 6 }}>Packages ({packagesRaw.length})</div>
              {packagesRaw.length === 0 ? (
                <p className="small muted" style={{ margin: 0 }}>No packages added.</p>
              ) : (
                <div className="stack" style={{ gap: 6 }}>
                  {packagesRaw.map((pk, i) => (
                    <div key={i} style={{ paddingBottom: 6, borderBottom: "1px solid var(--border)" }}>
                      <div className="row between">
                        <span className="strong small">{String(pk.name || `Package ${i + 1}`)}</span>
                        <span className="num strong small" style={{ color: "var(--accent-ink)" }}>{fmtPkrVal(pk.price)}</span>
                      </div>
                      {cleanFeatureStr(pk.features) ? <div className="small muted">{cleanFeatureStr(pk.features)}</div> : null}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="card" style={{ padding: 12 }}>
              <div className="td-name" style={{ fontSize: 13, marginBottom: 6 }}>Menus ({menusRaw.length})</div>
              {menusRaw.length === 0 ? (
                <p className="small muted" style={{ margin: 0 }}>No menus added.</p>
              ) : (
                <div className="stack" style={{ gap: 6 }}>
                  {menusRaw.map((mn, i) => {
                    const dishes = (Array.isArray(mn.items) ? mn.items : [])
                      .map((x) => String(x || "").trim())
                      .filter((x) => x && !JUNK_DISH_RE.test(x))
                    return (
                      <div key={i} style={{ paddingBottom: 6, borderBottom: "1px solid var(--border)" }}>
                        <div className="row between">
                          <span className="strong small">{String(mn.title || mn.name || `Menu ${i + 1}`)}</span>
                          <span className="num strong small" style={{ color: "var(--accent-ink)" }}>
                            {mn.price !== "" && mn.price != null ? `${fmtPkrVal(mn.price)}/head` : "Price not set"}
                          </span>
                        </div>
                        {dishes.length > 0 && <div className="small muted">{dishes.join(" · ")}</div>}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Media: Photos, Videos & Links */}
          <div className="card" style={{ padding: 12 }}>
            <div className="row between" style={{ marginBottom: 8 }}>
              <span className="td-name" style={{ fontSize: 13 }}>Photos, Videos &amp; Media Links</span>
              <Link href={`/ops/workbench/${p.id}`} className="btn btn-link sm" onClick={onClose}>Add / Upload Media</Link>
            </div>
            {images.length === 0 && videos.length === 0 && mediaLinks.length === 0 ? (
              <p className="small muted" style={{ margin: 0 }}>No photos, videos, or media links attached yet. Open the Workbench Form to upload photos/videos or paste Drive/Reel URLs.</p>
            ) : (
              <div className="stack" style={{ gap: 10 }}>
                {(images.length > 0 || videos.length > 0) && (
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(96px, 1fr))", gap: 8 }}>
                    {images.map((u, i) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img key={u + i} src={u} alt={`Vendor photo ${i + 1}`} style={{ width: "100%", aspectRatio: "1/1", objectFit: "cover", borderRadius: 8, border: "1px solid var(--border)" }} />
                    ))}
                    {videos.map((u, i) => (
                      <video key={u + i} src={u} controls preload="metadata" style={{ width: "100%", aspectRatio: "1/1", objectFit: "cover", borderRadius: 8, border: "1px solid var(--border)" }} />
                    ))}
                  </div>
                )}
                {mediaLinks.length > 0 && (
                  <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                    {mediaLinks.map((ml, idx) => (
                      <a key={ml.url + idx} href={ml.url} target="_blank" rel="noopener noreferrer" className="btn btn-ghost sm">
                        {ml.kind}: {ml.label || ml.url.slice(0, 36)} <ExternalLink size={12} aria-hidden />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* All Remaining Category Variables & Facilities */}
          {extraPairs.length > 0 && (
            <div className="card" style={{ padding: 12 }}>
              <div className="td-name" style={{ fontSize: 13, marginBottom: 6 }}>Facilities &amp; Category Variables ({extraPairs.length})</div>
              <div className="chips">
                {extraPairs.map(([k, v]) => (
                  <span key={k} className="chip on">
                    {k.replace(/([A-Z])/g, " $1").trim()}: {typeof v === "boolean" ? (v ? "Yes" : "No") : Array.isArray(v) ? v.join(", ") : String(v)}
                  </span>
                ))}
              </div>
            </div>
          )}

          {d?.calls && d.calls.length > 0 && (
            <div className="card" style={{ padding: 12 }}>
              <div className="td-name" style={{ fontSize: 13, marginBottom: 6 }}>Latest Call Log ({d.calls.length})</div>
              <div className="small muted">{d.calls[0].disposition} · {fmtWhen(d.calls[0].at)} — {d.calls[0].note || "No note"}</div>
            </div>
          )}
        </div>
      )}
    </Modal>
  )
}

const TABS: { value: ProspectView; label: string; perm?: string | string[] }[] = [
  { value: "all", label: "All Vendors" },
  { value: "done", label: "Done (Saved)" },
  { value: "generic", label: "Generic # (0327...)" },
  { value: "mine", label: "My Queue" },
  { value: "callbacks", label: "Callbacks Due" },
  { value: "never", label: "To Call" },
  { value: "interested", label: "Interested" },
  { value: "claim_assist", label: "On Website" },
  { value: "stale", label: "Needs Review", perm: "ops_prospect_reassign" },
  { value: "closed", label: "Closed" },
]

export function AddProspectModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useOpsToast()
  const router = useRouter()
  const { me } = useOps()
  const cities = useQuery({ queryKey: ["ops", "cities"], queryFn: opsApi.cities, enabled: open })
  const vendorTeams = me.memberships.filter((m) => m.kind === "vendor_outreach")
  const allTeams = useQuery({ queryKey: ["ops", "teams"], queryFn: opsApi.teams, enabled: open && me.scope.all })
  const teamOptions = me.scope.all ? (allTeams.data?.teams ?? []).filter((t) => t.kind === "vendor_outreach" && t.active).map((t) => ({ id: t.id, name: t.name })) : vendorTeams.map((t) => ({ id: t.teamId, name: t.teamName }))
  const [f, setF] = useState({ name: "", phone: "", whatsapp: "", internalPhone: "", sameWa: false, usesGenericPhone: false, vendorType: "Wedding venue", city: "", area: "", contactPerson: "", notes: "", teamId: "" })
  const [dup, setDup] = useState<{ prospectId: number; name?: string } | null>(null)
  const [mode, setMode] = useState<"queue" | "workbench" | "done">("workbench")
  useEffect(() => {
    if (open) { setDup(null) }
    if (open && !f.teamId && teamOptions.length === 1) setF((s) => ({ ...s, teamId: String(teamOptions[0].id) }))
  }, [open, teamOptions.length]) // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k: Exclude<keyof typeof f, "sameWa" | "usesGenericPhone">) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF((s) => ({ ...s, [k]: e.target.value }))
  const create = useMutation({
    mutationFn: (actionMode: "queue" | "workbench" | "done") => {
      setMode(actionMode)
      const effectivePhone = f.usesGenericPhone ? (f.phone.trim() || "03274811220") : f.phone.trim()
      return prospectsApi.create({
        name: f.name,
        phone: effectivePhone,
        whatsapp: (f.sameWa && !f.usesGenericPhone ? effectivePhone : f.whatsapp) || undefined,
        internalPhone: f.internalPhone.trim() || undefined,
        usesGenericPhone: f.usesGenericPhone,
        vendorType: f.vendorType || undefined,
        city: f.city || undefined,
        area: f.area || undefined,
        contactPerson: f.contactPerson || undefined,
        notes: f.notes || undefined,
        teamId: f.teamId ? Number(f.teamId) : undefined,
        sourceType: actionMode === "done" ? "done_sheet" : "manual",
        assignToMe: true,
        markDone: actionMode === "done",
        startOnboarding: actionMode === "workbench",
      })
    },
    onSuccess: (r, actionMode) => {
      qc.invalidateQueries({ queryKey: ["ops", "prospects"] })
      qc.invalidateQueries({ queryKey: ["ops", "home-summary"] })
      qc.invalidateQueries({ queryKey: ["ops", "summary"] })
      onClose()
      if (actionMode === "done") {
        toast({ title: "Saved in Done Vendors Sheet" })
        router.push(`/ops/workbench/${r.prospect.id}`)
      } else {
        toast({ title: "Opening 1-Page Call & Vendor Form" })
        router.push(`/ops/workbench/${r.prospect.id}`)
      }
    },
    onError: (e) => {
      const data = (e as { response?: { data?: { data?: { prospectId?: number; name?: string } } } })?.response?.data?.data
      setDup(data?.prospectId ? { prospectId: data.prospectId, name: data.name } : null)
      toast({ title: "Couldn't add vendor", body: opsErrorMessage(e), tone: "bad" })
    },
  })
  const canSubmit = !!f.name.trim() && (f.usesGenericPhone || !!f.phone.trim()) && !create.isPending
  return (
    <Modal open={open} onClose={onClose} title="Quick Add Vendor (Live Call)" description="Add with personal mobile OR WeddingWala's shared generic number (0327-4811220). Opens the 1-page form right away."
      footer={
        <>
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn loading={create.isPending && mode === "done"} disabled={!canSubmit} onClick={() => create.mutate("done")}>
            Mark Done in Sheet
          </Btn>
          <Btn variant="primary" loading={create.isPending && mode === "workbench"} disabled={!canSubmit} onClick={() => create.mutate("workbench")}>
            Save &amp; Open Full Form &rarr;
          </Btn>
        </>
      }>
      {dup && (
        <Notice tone="warn">
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <span>Already in the list{dup.name ? ` as “${dup.name}”` : ""}.</span>
            <span className="row" style={{ gap: 8 }}>
              <Link href={`/ops/workbench/${dup.prospectId}`} className="btn btn-primary sm" onClick={onClose}>Open 1-Page Form &rarr;</Link>
            </span>
          </div>
        </Notice>
      )}
      <Field label="Business name" htmlFor="ap-name" required><Input id="ap-name" value={f.name} onChange={set("name")} placeholder="e.g. Shahi Taj Marquee" /></Field>
      <div style={{ padding: 10, borderRadius: 8, background: f.usesGenericPhone ? "var(--accent-wash)" : "var(--surface-2)", border: "1px solid var(--border)" }}>
        <label className="check" style={{ fontWeight: 600 }}>
          <input
            type="checkbox"
            checked={f.usesGenericPhone}
            onChange={(e) => {
              const checked = e.target.checked
              setF((s) => ({
                ...s,
                usesGenericPhone: checked,
                phone: checked ? (s.phone || "03274811220") : (s.phone === "03274811220" ? "" : s.phone),
              }))
            }}
          />
          Uses WeddingWala Generic Desk Number (0327-4811220) — safely allowed for multiple vendors
        </label>
      </div>
      <div className="form-grid">
        <Field label="Phone" htmlFor="ap-phone" required={!f.usesGenericPhone}><Input id="ap-phone" value={f.phone} onChange={set("phone")} placeholder="03274811220 or 0300..." inputMode="tel" /></Field>
        <Field label="WhatsApp number" htmlFor="ap-wa" hint={<label className="check" style={{ marginTop: 2 }}><input type="checkbox" checked={f.sameWa} onChange={(e) => setF((s) => ({ ...s, sameWa: e.target.checked }))} />Same as phone</label>}>
          <Input id="ap-wa" value={f.sameWa ? f.phone : f.whatsapp} disabled={f.sameWa} onChange={set("whatsapp")} placeholder="0300 1234567" inputMode="tel" />
        </Field>
        <Field label="Vendor Original Direct # (Team Only)" htmlFor="ap-internal" className="full" hint="Real owner/manager number for internal outreach (stays off public website if Generic # is selected).">
          <Input id="ap-internal" value={f.internalPhone} onChange={set("internalPhone")} placeholder="0300 1234567" inputMode="tel" />
        </Field>
      </div>
      <div className="form-grid">
        <Field label="Category" htmlFor="ap-type"><Select id="ap-type" value={f.vendorType} onChange={set("vendorType")}><option value="">Choose later</option>{Object.values(VENDOR_TYPES).map((t) => <option key={t} value={t}>{t}</option>)}</Select></Field>
        <Field label="City" htmlFor="ap-city"><Select id="ap-city" value={f.city} onChange={set("city")}><option value="">Not set</option>{(cities.data?.cities ?? []).filter((c) => c.active).map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}</Select></Field>
        <Field label="Area / Sub-area" htmlFor="ap-area"><Input id="ap-area" value={f.area} onChange={set("area")} placeholder="e.g. Gulberg III, DHA" /></Field>
        <Field label="Contact person" htmlFor="ap-cp"><Input id="ap-cp" value={f.contactPerson} onChange={set("contactPerson")} placeholder="Owner or manager name" /></Field>
      </div>
      {teamOptions.length !== 1 && <Field label="Team" htmlFor="ap-team" required><Select id="ap-team" value={f.teamId} onChange={set("teamId")}><option value="">Choose…</option>{teamOptions.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></Field>}
      <Field label="Notes" htmlFor="ap-notes"><Textarea id="ap-notes" value={f.notes} onChange={set("notes")} placeholder="Anything helpful from the call..." /></Field>
    </Modal>
  )
}

function ReassignModal({ open, onClose, ids, onDone }: { open: boolean; onClose: () => void; ids: number[]; onDone: () => void }) {
  const toast = useOpsToast()
  const teams = useQuery({ queryKey: ["ops", "teams"], queryFn: opsApi.teams, enabled: open })
  const [to, setTo] = useState("")
  const people = useMemo(() => {
    const out = new Map<number, string>()
    for (const t of teams.data?.teams ?? []) if (t.kind === "vendor_outreach") for (const m of t.members ?? []) if (m.active && m.user) out.set(m.userId, m.user.fullName)
    return [...out.entries()].sort((a, b) => a[1].localeCompare(b[1]))
  }, [teams.data])
  const go = useMutation({
    mutationFn: () => prospectsApi.reassign(ids, to === "pool" ? null : Number(to)),
    onSuccess: (r) => { toast({ title: `${r.moved} prospect${r.moved === 1 ? "" : "s"} moved`, body: r.notVisible ? `${r.notVisible} were not visible to you and were left alone.` : undefined }); onClose(); onDone() },
    onError: (e) => toast({ title: "Couldn't reassign", body: opsErrorMessage(e), tone: "bad" }),
  })
  return (
    <Modal open={open} onClose={onClose} title={`Move ${ids.length} prospect${ids.length === 1 ? "" : "s"}`} description="Open callbacks move with them."
      footer={<><Btn onClick={onClose}>Cancel</Btn><Btn variant="primary" loading={go.isPending} disabled={!to} onClick={() => go.mutate()}>Move</Btn></>}>
      <Field label="Give to" htmlFor="ra-to">
        <Select id="ra-to" value={to} onChange={(e) => setTo(e.target.value)}>
          <option value="">Choose…</option>
          <option value="pool">Back to the team pool (anyone can take it)</option>
          {people.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </Select>
      </Field>
    </Modal>
  )
}

export function ProspectsView() {
  const { can, me } = useOps()
  const router = useRouter()
  const pathname = usePathname() ?? "/ops/prospects"
  const sp = useSearchParams()
  const qc = useQueryClient()
  const toast = useOpsToast()

  const tabs = TABS.filter((t) => !t.perm || can(t.perm))
  const defaultView: ProspectView = "all"
  const [view, setView] = useState<ProspectView>((sp?.get("view") as ProspectView) || defaultView)
  const [tabChosen, setTabChosen] = useState(() => !!sp?.get("view"))
  const [search, setSearch] = useState(sp?.get("q") ?? "")
  const [qDebounced, setQDebounced] = useState(search)
  const [cityId, setCityId] = useState(sp?.get("city") ?? "")
  const [vendorType, setVendorType] = useState(sp?.get("type") ?? "")
  const [owner, setOwner] = useState(sp?.get("owner") ?? "")
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [adding, setAdding] = useState(false)
  const [moving, setMoving] = useState(false)
  const [inspectId, setInspectId] = useState<number | null>(null)
  const [deletingOne, setDeletingOne] = useState<{ id: number; name: string; status: string; businessId?: number | null } | null>(null)
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false)
  const [deleteReason, setDeleteReason] = useState("")
  const batchId = sp?.get("batch") ?? ""

  useEffect(() => { const t = window.setTimeout(() => { setQDebounced(search); setPage(1) }, 300); return () => window.clearTimeout(t) }, [search])
  useEffect(() => {
    const p = new URLSearchParams()
    if (view !== defaultView) p.set("view", view)
    if (qDebounced) p.set("q", qDebounced)
    if (cityId) p.set("city", cityId)
    if (vendorType) p.set("type", vendorType)
    if (owner) p.set("owner", owner)
    if (batchId) p.set("batch", batchId)
    const qs = p.toString()
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
  }, [view, qDebounced, cityId, vendorType, owner, batchId]) // eslint-disable-line react-hooks/exhaustive-deps

  const filters: ProspectQuery = { q: qDebounced || undefined, cityId: cityId || undefined, vendorType: vendorType || undefined, owner: owner || undefined, batchId: batchId ? Number(batchId) : undefined }
  const facets = useQuery({ queryKey: ["ops", "prospects", "facets"], queryFn: prospectsApi.facets })
  const counts = useQuery({ queryKey: ["ops", "prospects", "counts", filters], queryFn: () => prospectsApi.counts(filters), refetchInterval: 60_000 })
  const list = useQuery({ queryKey: ["ops", "prospects", "list", view, filters, page], queryFn: () => prospectsApi.list({ ...filters, view, page, pageSize: 25 }), placeholderData: (prev) => prev })

  const rows = list.data?.prospects ?? []
  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r.id))
  const toggle = (id: number) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const lead = can("ops_prospect_reassign")
  const canDeletePerm = can(["ops_prospect_call", "ops_prospect_import", "ops_prospect_reassign"])
  const canSelectRows = lead || canDeletePerm
  const canDeleteRow = (r: ProspectRow) => {
    if (!canDeletePerm || r.status === "live") return false
    if (lead || me.scope.all || can(["ops_prospect_view_team", "ops_prospect_view_all"])) return true
    return !r.ownerUserId || r.ownerUserId === me.user.id
  }
  const onView = (v: ProspectView) => { setTabChosen(true); setView(v); setPage(1); setSelected(new Set()) }

  const deleteMut = useMutation({
    mutationFn: () => prospectsApi.remove(deletingOne!.id, deleteReason.trim() || undefined),
    onSuccess: () => {
      const removedId = deletingOne!.id
      setDeletingOne(null); setDeleteReason(""); setInspectId((cur) => (cur === removedId ? null : cur))
      setSelected((s) => { const n = new Set(s); n.delete(removedId); return n })
      qc.invalidateQueries({ queryKey: ["ops", "prospects"] })
      qc.invalidateQueries({ queryKey: ["ops", "summary"] })
      qc.invalidateQueries({ queryKey: ["ops", "home-summary"] })
      toast({ title: "Vendor deleted from My Vendor Sheet" })
    },
    onError: (e) => toast({ title: "Could not delete", body: opsErrorMessage(e), tone: "bad" }),
  })

  const bulkDeleteMut = useMutation({
    mutationFn: () => prospectsApi.bulkRemove([...selected], deleteReason.trim() || undefined),
    onSuccess: (r) => {
      setBulkDeleteOpen(false); setDeleteReason(""); setSelected(new Set())
      qc.invalidateQueries({ queryKey: ["ops", "prospects"] })
      qc.invalidateQueries({ queryKey: ["ops", "summary"] })
      qc.invalidateQueries({ queryKey: ["ops", "home-summary"] })
      toast({
        title: `${r.deleted} vendor${r.deleted === 1 ? "" : "s"} deleted`,
        body: r.skippedLive ? `${r.skippedLive} live vendor${r.skippedLive === 1 ? "" : "s"} were kept safely on website.` : undefined,
      })
    },
    onError: (e) => toast({ title: "Could not delete selected", body: opsErrorMessage(e), tone: "bad" }),
  })

  useEffect(() => {
    const cnt = counts.data?.counts
    if (!tabChosen && cnt && view === "mine" && cnt.mine === 0 && cnt.never > 0) {
      setView("never")
    }
  }, [counts.data, tabChosen, view])

  const exportCsv = useMutation({
    mutationFn: async () => {
      const blob = await prospectsApi.exportCsv({ ...filters, view })
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url; a.download = `prospects-${new Date().toISOString().slice(0, 10)}.csv`; a.click()
      URL.revokeObjectURL(url)
    },
    onSuccess: () => toast({ title: "Export downloaded", body: "This export is logged." }),
    onError: (e) => toast({ title: "Couldn't export", body: opsErrorMessage(e), tone: "bad" }),
  })

  const c = counts.data?.counts
  const clearFilters = () => { setSearch(""); setCityId(""); setVendorType(""); setOwner("") }
  const hasFilters = !!(search || cityId || vendorType || owner || batchId)

  const rowCells = (r: ProspectRow) => {
    const next = dueLabel(r.nextActionAt)
    const phone = r.phones.find((p) => p.status !== "wrong" && p.status !== "dead") ?? r.phones[0]
    return { next, phone }
  }

  return (
    <>
      <PageHead
        title="My Vendor Sheet"
        sub="Your complete vendor records (Done sheet, generic desk # vendors, and calling queue). Click any vendor to edit or publish live on one screen."
        actions={<>
          {can("ops_export") && <Btn icon={<Download aria-hidden />} loading={exportCsv.isPending} onClick={() => exportCsv.mutate()}>Export Excel/CSV</Btn>}
          {can("ops_prospect_import") && <Link href="/ops/import?mode=done_sheet" className="btn btn-ghost">Upload Excel</Link>}
          {can(["ops_prospect_import", "ops_prospect_call"]) && <Link href="/ops/workbench/new" className="btn btn-primary"><Plus aria-hidden size={15} />Live Call / Add Vendor</Link>}
          {can("ops_prospect_call") && <Link href="/ops/call" className="btn btn-ghost">Auto-Call Next</Link>}
        </>}
      />
      {batchId && <div style={{ marginBottom: 12 }}><Notice tone="info">Showing only the prospects from import #{batchId}. <Link href="/ops/prospects" style={{ textDecoration: "underline" }}>Show all</Link></Notice></div>}

      <div className="toolbar">
        <TabBar value={view} onChange={onView} label="Prospect views" tabs={tabs.map((t) => ({ value: t.value, label: t.label, count: c ? c[t.value] : undefined }))} />
        <div className="filters">
          <SearchBox value={search} onChange={setSearch} placeholder="Name, phone or area" label="Search prospects" />
          <select className="fsel sel" style={{ width: "auto" }} value={cityId} onChange={(e) => { setCityId(e.target.value); setPage(1) }} aria-label="City"><option value="">All cities</option>{(facets.data?.cities ?? []).map((x) => <option key={x.id} value={x.id}>{x.name} ({x.n})</option>)}</select>
          <select className="fsel sel" style={{ width: "auto" }} value={vendorType} onChange={(e) => { setVendorType(e.target.value); setPage(1) }} aria-label="Category"><option value="">All categories</option>{(facets.data?.vendorTypes ?? []).map((x) => <option key={x.value} value={x.value}>{x.value} ({x.n})</option>)}</select>
          {(can(["ops_prospect_view_team", "ops_prospect_view_all"])) && <select className="fsel sel" style={{ width: "auto" }} value={owner} onChange={(e) => { setOwner(e.target.value); setPage(1) }} aria-label="Owner"><option value="">Everyone</option><option value="me">Mine</option><option value="none">Unassigned</option>{(facets.data?.owners ?? []).filter((o) => o.id !== me.user.id).map((o) => <option key={o.id} value={o.id}>{o.name} ({o.n})</option>)}</select>}
          {hasFilters && <Btn size="sm" variant="link" onClick={clearFilters}>Clear</Btn>}
        </div>
      </div>

      {canSelectRows && selected.size > 0 && (
        <div className="notice info" style={{ marginBottom: 12, alignItems: "center", justifyContent: "space-between" }}>
          <span><b>{selected.size}</b> selected</span>
          <span className="row">
            {lead && <Btn size="sm" variant="primary" icon={<Users aria-hidden />} onClick={() => setMoving(true)}>Move to…</Btn>}
            {canDeletePerm && <Btn size="sm" variant="danger" icon={<Trash2 size={14} aria-hidden />} onClick={() => { setDeleteReason(""); setBulkDeleteOpen(true) }}>Delete selected</Btn>}
            <Btn size="sm" onClick={() => setSelected(new Set())}>Clear selection</Btn>
          </span>
        </div>
      )}

      <Card flush>
        {list.isLoading ? <SkelRows rows={8} />
          : list.isError ? <ErrorState message={opsErrorMessage(list.error)} onRetry={() => list.refetch()} />
          : rows.length === 0 ? (
            <Empty icon={<Users />} title={hasFilters ? "No prospects match" : view === "mine" ? "Your queue is empty" : "Nothing here"}
              action={hasFilters ? <Btn onClick={clearFilters}>Clear filters</Btn> : can("ops_prospect_import") ? <Link href="/ops/import" className="btn btn-primary">Import a sheet</Link> : undefined}>
              {hasFilters ? "Try different words or clear the filters." : view === "mine" ? "Press Start calling to be handed the next vendor, or ask your lead to assign you some." : "Prospects appear here once a sheet is imported."}
            </Empty>
          ) : (
            <>
              <div className="tbl-wrap hide-sm">
                <table className="tbl">
                  <thead><tr>
                    {canSelectRows && <th style={{ width: 36 }}><input type="checkbox" aria-label="Select all on this page" checked={allSelected} onChange={() => setSelected(allSelected ? new Set() : new Set(rows.map((r) => r.id)))} /></th>}
                    <th>Vendor &amp; Details</th><th>Phone / Contact</th><th>Packages, Halls &amp; Media</th><th>Status</th><th>Next / Owner</th><th />
                  </tr></thead>
                  <tbody>
                    {rows.map((r) => {
                      const { next, phone } = rowCells(r)
                      const sum = (r.vendorSummary && typeof r.vendorSummary === "object" ? r.vendorSummary : {}) as Record<string, unknown>
                      const pkgCount = Number(sum.packagesCount || (Array.isArray(sum.packages) ? sum.packages.length : 0) || 0)
                      const menuCount = Number(sum.menusCount || (Array.isArray(sum.menus) ? sum.menus.length : 0) || 0)
                      const hallList = Array.isArray(sum.halls) ? (sum.halls as Record<string, unknown>[]) : []
                      const hallCount = Number(sum.hallsCount || hallList.length || 0)
                      const imgCount = Number(r.imagesCount ?? sum.imagesCount ?? (Array.isArray(r.images) ? r.images.length : 0) ?? 0)
                      const vidCount = Number(r.videosCount ?? sum.videosCount ?? (Array.isArray(r.videos) ? r.videos.length : 0) ?? 0)
                      const linkCount = Number((Array.isArray(r.mediaLinks) ? r.mediaLinks.length : 0) || sum.mediaLinksCount || 0)
                      const facilities = Array.isArray(sum.facilities) ? (sum.facilities as string[]).slice(0, 3) : []
                      const thumbUrl = (Array.isArray(r.images) && r.images[0]) || (Array.isArray(sum.images) && (sum.images as string[])[0]) || null
                      const rateParts = [
                        r.startingPricePkr != null ? `PKR ${Number(r.startingPricePkr).toLocaleString("en-PK")}` : null,
                        r.capacity != null ? `${r.capacity} guests` : null,
                      ].filter(Boolean)
                      const hallPreview = hallList.length
                        ? hallList.slice(0, 2).map((h) => `${String(h.name || "Hall")}${h.price ? ` (PKR ${Number(String(h.price).replace(/,/g, "")).toLocaleString("en-PK")})` : ""}`).join(", ")
                        : null
                      return (
                        <tr key={r.id} className="click" onClick={() => router.push(`/ops/workbench/${r.id}`)}>
                          {canSelectRows && <td onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label={`Select ${r.name}`} checked={selected.has(r.id)} onChange={() => toggle(r.id)} /></td>}
                          <td style={{ minWidth: 230 }}>
                            <div className="td-name"><Link href={`/ops/workbench/${r.id}`} onClick={(e) => e.stopPropagation()}>{r.name}</Link> {r.matchKind === "phone" && <Status tone="acc">On Website</Status>}{r.matchKind === "name_possible" && <Status tone="warn">Check match</Status>}</div>
                            <div className="td-sub">{[r.vendorType, r.cityName, r.area].filter(Boolean).join(" · ") || "—"}</div>
                            {facilities.length > 0 && <div className="td-sub">{facilities.join(" · ")}</div>}
                          </td>
                          <td className="nw num" onClick={(e) => e.stopPropagation()}>
                            <div className="stack" style={{ gap: 2 }}>
                              {phone ? <span className="row" style={{ gap: 6, flexWrap: "nowrap" }}>{fmtPhone(phone)}<PhoneActions phone={phone} compact /></span> : "—"}
                              {r.internalPhone && (
                                <span className="row" style={{ gap: 4, flexWrap: "nowrap", fontSize: 11.5 }}>
                                  <span style={{ color: "var(--accent-ink)", fontWeight: 600 }}>Orig: {r.internalPhone}</span>
                                  <a className="ibtn" style={{ width: 22, height: 22 }} href={`tel:${r.internalPhone.replace(/[^\d+]/g, "")}`} title="Call Original Number"><Phone size={12} aria-hidden /></a>
                                  {toWaNumber(r.internalPhone) && <a className="ibtn" style={{ width: 22, height: 22 }} href={`https://wa.me/${toWaNumber(r.internalPhone)}`} target="_blank" rel="noopener noreferrer" title="WhatsApp Original Number"><MessageCircle size={12} aria-hidden /></a>}
                                </span>
                              )}
                              {r.contactPerson && <div className="td-sub">{r.contactPerson}</div>}
                              {r.usesGenericPhone && <span><Status tone="acc">Generic #</Status></span>}
                            </div>
                          </td>
                          <td style={{ minWidth: 210 }}>
                            <div className="stack" style={{ gap: 4 }}>
                              {rateParts.length ? <span className="strong small num">{rateParts.join(" · ")}</span> : <span className="muted small">Rate not set</span>}
                              <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                                {(pkgCount > 0 || menuCount > 0 || hallCount > 0) && (
                                  <span className="small muted">
                                    {[
                                      pkgCount > 0 ? `${pkgCount} pkg` : null,
                                      menuCount > 0 ? `${menuCount} menu` : null,
                                      hallCount > 0 ? `${hallCount} hall${hallCount === 1 ? "" : "s"}` : null,
                                    ].filter(Boolean).join(" · ")}
                                  </span>
                                )}
                                <span className="row" style={{ gap: 4, fontSize: 11.5, color: imgCount + vidCount + linkCount > 0 ? "var(--ok, var(--accent-ink))" : "var(--ink-3)" }}>
                                  {thumbUrl && (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img src={thumbUrl} alt="" style={{ width: 18, height: 18, objectFit: "cover", borderRadius: 4, border: "1px solid var(--border)" }} />
                                  )}
                                  <ImageIcon size={12} aria-hidden /> {imgCount}
                                  <Video size={12} aria-hidden /> {vidCount}
                                  {linkCount > 0 && <span>+{linkCount} link</span>}
                                </span>
                              </div>
                              {hallPreview && <div className="td-sub" style={{ maxWidth: 240, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{hallPreview}</div>}
                            </div>
                          </td>
                          <td><StatusBadge status={r.status} />{r.reviewReason && <> <Status tone="warn">Review</Status></>}</td>
                          <td className="nw">
                            <div className="small">{r.nextActionAt ? <Status tone={next.due ? next.tone : "mut"}>{next.text}</Status> : (r.doneAt ? "Saved" : "—")}</div>
                            <div className="td-sub">{r.ownerName ?? "Pool"}</div>
                          </td>
                          <td className="r nw" onClick={(e) => e.stopPropagation()}>
                            <div className="row" style={{ gap: 4, justifyContent: "flex-end", flexWrap: "nowrap" }}>
                              <Btn size="sm" variant="ghost" icon={<Eye size={13} aria-hidden />} onClick={() => setInspectId(r.id)}>
                                Sheet
                              </Btn>
                              <Link href={`/ops/workbench/${r.id}`} className="btn btn-ghost sm">Open Form</Link>
                              {canDeleteRow(r) && (
                                <button
                                  type="button"
                                  aria-label={`Delete ${r.name}`}
                                  title="Delete from My Vendor Sheet"
                                  className="btn btn-ghost sm"
                                  style={{ color: "var(--bad)", paddingInline: 8 }}
                                  onClick={() => { setDeleteReason(""); setDeletingOne({ id: r.id, name: r.name, status: r.status, businessId: r.businessId }) }}
                                >
                                  <Trash2 size={14} aria-hidden />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              <div className="show-sm">
                {rows.map((r) => {
                  const { next, phone } = rowCells(r)
                  const imgCount = Number(r.imagesCount ?? 0)
                  const vidCount = Number(r.videosCount ?? 0)
                  return (
                    <div key={r.id} className="list-row click" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }} onClick={() => router.push(`/ops/workbench/${r.id}`)}>
                      <div className="row between"><div className="td-name">{r.name}</div><StatusBadge status={r.status} /></div>
                      <div className="td-sub">{[r.vendorType, r.cityName, r.area].filter(Boolean).join(" · ") || "—"}</div>
                      <div className="row between" onClick={(e) => e.stopPropagation()}>
                        <span className="num">{phone ? fmtPhone(phone) : ""} {r.usesGenericPhone && <Status tone="acc">Generic #</Status>}</span>
                        {phone && <PhoneActions phone={phone} compact />}
                      </div>
                      <div className="row between" onClick={(e) => e.stopPropagation()}>
                        <div className="small muted">{r.startingPricePkr ? `PKR ${Number(r.startingPricePkr).toLocaleString("en-PK")} · ` : ""}{imgCount} img · {vidCount} vid{r.nextActionAt ? ` · next ${next.text}` : ""} · {r.ownerName ?? "Pool"}</div>
                        <div className="row" style={{ gap: 4 }}>
                          <Btn size="sm" variant="ghost" onClick={() => setInspectId(r.id)}>Sheet</Btn>
                          {canDeleteRow(r) && (
                            <Btn size="sm" variant="ghost" style={{ color: "var(--bad)" }} aria-label={`Delete ${r.name}`} onClick={() => { setDeleteReason(""); setDeletingOne({ id: r.id, name: r.name, status: r.status, businessId: r.businessId }) }}>
                              <Trash2 size={13} aria-hidden />
                            </Btn>
                          )}
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
              <Pager page={page} pageSize={25} total={list.data?.total ?? 0} onPage={(p) => { setPage(p); setSelected(new Set()) }} />
            </>
          )}
      </Card>

      <AddProspectModal open={adding} onClose={() => setAdding(false)} />
      <ReassignModal open={moving} onClose={() => setMoving(false)} ids={[...selected]} onDone={() => { setSelected(new Set()); qc.invalidateQueries({ queryKey: ["ops", "prospects"] }) }} />
      <ProspectFactSheetModal
        prospectId={inspectId}
        onClose={() => setInspectId(null)}
        canDelete={canDeletePerm}
        onDeleteRequest={(p) => { setDeleteReason(""); setDeletingOne(p) }}
      />
      <Modal
        open={!!deletingOne}
        onClose={() => setDeletingOne(null)}
        title={`Delete "${deletingOne?.name ?? "vendor"}"?`}
        description={
          deletingOne?.businessId
            ? `Note: this vendor has a website draft (#${deletingOne.businessId}). Deleting removes this row from My Vendor Sheet and keeps Website Vendors intact.`
            : "This removes the vendor record from My Vendor Sheet and cancels any pending callbacks."
        }
        footer={<>
          <Btn onClick={() => setDeletingOne(null)}>Cancel</Btn>
          <Btn variant="danger" loading={deleteMut.isPending} onClick={() => deleteMut.mutate()}>Delete Vendor</Btn>
        </>}
      >
        <Field label="Reason (optional)" htmlFor="p-del-reason">
          <Input id="p-del-reason" value={deleteReason} onChange={(e) => setDeleteReason(e.target.value)} placeholder="e.g. Duplicate row, test entry, wrong vendor" />
        </Field>
      </Modal>
      <Modal
        open={bulkDeleteOpen}
        onClose={() => setBulkDeleteOpen(false)}
        title={`Delete ${selected.size} selected prospect${selected.size === 1 ? "" : "s"}?`}
        description="Selected rows will be removed from My Vendor Sheet. Any vendors already live on WeddingWala.pk are kept safely untouched."
        footer={<>
          <Btn onClick={() => setBulkDeleteOpen(false)}>Cancel</Btn>
          <Btn variant="danger" loading={bulkDeleteMut.isPending} onClick={() => bulkDeleteMut.mutate()}>Delete {selected.size} Selected</Btn>
        </>}
      >
        <Field label="Reason (optional)" htmlFor="p-bdel-reason">
          <Input id="p-bdel-reason" value={deleteReason} onChange={(e) => setDeleteReason(e.target.value)} placeholder="e.g. Cleaning up duplicate batch rows" />
        </Field>
      </Modal>
    </>
  )
}
