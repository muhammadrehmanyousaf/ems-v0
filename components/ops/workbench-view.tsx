"use client"

// Unified 1-Page Live Call & Done-Vendor Workbench (/ops/workbench/new & /ops/workbench/[id]).
// Designed for non-technical Team A agents (Rubab) on a live phone call:
//   - Toggle Personal Phone vs WeddingWala Generic Desk Number (03274811220) with ZERO duplicate blocks
//   - Fill vendor info, rates, capacity, halls, packages & menus on ONE clean page
//   - "Save Progress" or "Mark Done (Keep in Sheet)" anytime with ZERO required email/photo blockers
//   - Optionally create Website Listing + record Consent + upload Photos + Publish Live without ever leaving this page.
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useMemo, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  ArrowLeft, Building2, CalendarClock, CheckCircle2, ChevronDown, ChevronUp,
  ExternalLink, Globe, KeyRound, MessageCircle, Phone, Plus, Save, ShieldCheck, Sparkles, Store, Trash2, UploadCloud,
} from "lucide-react"

import { MediaManager } from "@/components/ops/media-manager"
import { useOps } from "@/components/ops/ops-shell"
import {
  Btn, Card, Check_, ErrorState, Field, IconBtn, Input, Modal, Notice, PageHead, Select, SkelRows, Status, Textarea,
  fmtWhen, useOpsToast,
} from "@/components/ops/ops-ui"
import { StatusBadge, dueLabel } from "@/components/ops/prospect-bits"
import { SheetFields } from "@/components/ops/sheet-form"
import { opsApi, opsErrorMessage } from "@/lib/api/ops"
import { listingApi, opsErrorData, prospectMediaApi, type GoLiveGap } from "@/lib/api/ops-onboarding"
import { prospectsApi, type ProspectMediaLink } from "@/lib/api/ops-prospects"
import { workbenchApi, type WorkbenchAction, type WorkbenchPayload } from "@/lib/api/ops-workbench"
import { VENDOR_TYPES } from "@/lib/vendor-types"

const GENERIC_DEFAULT = "03274811220"
const CORE_KEYS = new Set([
  "name", "ownerName", "phoneNumber", "whatsappNumber", "email", "city", "subArea",
  "officeAddress", "officeGoogleLink", "venueType", "subBusinessType", "minimumPrice",
  "maxCapacity", "description", "packages", "menus", "halls",
])

const VENUE_TYPES = [
  { value: "marquee", label: "Marquee" },
  { value: "marriage_hall", label: "Marriage Hall" },
  { value: "banquet_hall", label: "Banquet Hall" },
  { value: "wedding_lawn", label: "Wedding Lawn" },
  { value: "farmhouse", label: "Farmhouse" },
  { value: "four_star", label: "4-Star Hotel" },
  { value: "five_star", label: "5-Star Hotel" },
  { value: "rooftop", label: "Rooftop" },
  { value: "beach", label: "Beach" },
  { value: "private_estate", label: "Private Estate" },
  { value: "masjid", label: "Masjid (Nikah)" },
]

const GAP_PLAIN: Record<string, string> = {
  name: "Vendor name",
  vendorType: "Category",
  city: "City",
  area: "Area / Locality",
  phone: "Phone number",
  ownerName: "Owner / manager name",
  subBusinessType: "Venue type / sub-type",
  image: "At least 1 photo",
  capacity: "Guest capacity",
  priceOrMenu: "Starting price, package, or menu",
  email: "Owner email",
  consent: "Vendor agreement (Consent)",
  logo: "Brand logo",
  description: "Description",
  whatsapp: "WhatsApp number",
}

interface PkgRow { name: string; price: string; features: string; _extra?: Record<string, unknown> }
interface MenuRow { title: string; price: string; itemsText: string }
interface HallRow { id?: number; name: string; kind?: string; capacity: string; price: string }

const JUNK_DISH_RE = /^(detail[-_\s]*icon|icon[-_\s]*detail)$/i
function parsePkrStr(raw: unknown): string {
  if (raw === undefined || raw === null || raw === "") return ""
  if (typeof raw === "number") return Number.isFinite(raw) ? String(raw) : ""
  const s = String(raw).replace(/(\d),(\d)/g, "$1$2").trim()
  if (!s) return ""
  if (/^-?\d+(?:\.\d+)?$/.test(s)) return s
  const cur = /(?:pkr|rs\.?|rupees?)\s*(\d+(?:\.\d+)?)/i.exec(s)
  if (cur) return cur[1]
  const off = /\d+(?:\.\d+)?\s+off\s+(\d+(?:\.\d+)?)/i.exec(s)
  if (off) return off[1]
  const nums = [...s.matchAll(/(\d+(?:\.\d+)?)/g)].map((m) => m[1])
  if (!nums.length) return ""
  if (nums.length > 1 && Number(nums[0]) < 100 && nums.some((x) => Number(x) >= 100)) {
    return nums.find((x) => Number(x) >= 100) || nums[0]
  }
  return nums[0]
}
function cleanPkgFeaturesStr(raw: unknown): string {
  const s = Array.isArray(raw) ? raw.map((x) => String(x || "")).join(", ") : String(raw || "")
  return s
    .replace(/\b(?:detail[-_\s]*icon|icon[-_\s]*detail|icon)\b/gi, ", ")
    .replace(/\s*,(?!\d)/g, ", ")
    .replace(/(?:,\s*){2,}/g, ", ")
    .replace(/^(?:,\s*)+|(?:,\s*)+$/g, "")
    .replace(/\s+/g, " ")
    .trim()
}
function cleanDishLines(items: unknown): string {
  const arr = Array.isArray(items) ? items : String(items || "").split(/\r?\n/)
  return arr.map((x) => String(x || "").trim()).filter((x) => x && !JUNK_DISH_RE.test(x)).join("\n")
}

function toWaHref(raw: string): string | null {
  const d = raw.replace(/\D/g, "")
  if (d.length < 10) return null
  const num = d.startsWith("92") ? d : d.startsWith("0") ? `92${d.slice(1)}` : `92${d}`
  return `https://wa.me/${num}`
}

export function WorkbenchView({ prospectId }: { prospectId: number | null }) {
  const { can } = useOps()
  const router = useRouter()
  const qc = useQueryClient()
  const toast = useOpsToast()
  const isNew = prospectId === null

  const citiesQ = useQuery({ queryKey: ["ops", "cities"], queryFn: opsApi.cities, staleTime: 120_000 })
  const wbQ = useQuery({
    queryKey: ["ops", "workbench", prospectId],
    queryFn: () => workbenchApi.get(prospectId!),
    enabled: !isNew && !!prospectId,
    staleTime: 10_000,
  })

  // Basic contact & business state
  const [name, setName] = useState("")
  const [vendorType, setVendorType] = useState("")
  const [cityId, setCityId] = useState("")
  const [area, setArea] = useState("")
  const [contactPerson, setContactPerson] = useState("")
  const [usesGenericPhone, setUsesGenericPhone] = useState(true)
  const [phone, setPhone] = useState(GENERIC_DEFAULT)
  const [whatsapp, setWhatsapp] = useState("")
  const [internalPhone, setInternalPhone] = useState("")
  const [email, setEmail] = useState("")
  const [address, setAddress] = useState("")
  const [mapsUrl, setMapsUrl] = useState("")
  const [website, setWebsite] = useState("")
  const [notes, setNotes] = useState("")

  // Rates, Capacity, Sub-type & Summary
  const [startingPrice, setStartingPrice] = useState("")
  const [capacity, setCapacity] = useState("")
  const [venueType, setVenueType] = useState("")
  const [subTypes, setSubTypes] = useState("")
  const [description, setDescription] = useState("")
  const [packages, setPackages] = useState<PkgRow[]>([])
  const [menus, setMenus] = useState<MenuRow[]>([])
  const [halls, setHalls] = useState<HallRow[]>([])

  // Media staging for brand new entries + External links + Delete state
  const [stagedLinks, setStagedLinks] = useState<ProspectMediaLink[]>([])
  const [newLinkUrl, setNewLinkUrl] = useState("")
  const [newLinkKind, setNewLinkKind] = useState<ProspectMediaLink["kind"]>("photo")
  const [newLinkLabel, setNewLinkLabel] = useState("")
  const [stagedImages, setStagedImages] = useState<File[]>([])
  const [stagedVideos, setStagedVideos] = useState<File[]>([])
  const [stagedRights, setStagedRights] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleteReason, setDeleteReason] = useState("")

  // Extra dynamic fields from sheet + call note / callback + consent
  const [extraData, setExtraData] = useState<Record<string, unknown>>({})
  const [showExtras, setShowExtras] = useState(true)
  const [callNote, setCallNote] = useState("")
  const [callbackAt, setCallbackAt] = useState("")
  const [consentAgreed, setConsentAgreed] = useState(false)
  const [ownerEmailDraft, setOwnerEmailDraft] = useState("")
  const [pwdLink, setPwdLink] = useState<string | null>(null)
  const [lastWarning, setLastWarning] = useState<{ message?: string; gaps?: string[] } | null>(null)
  const [initializedFor, setInitializedFor] = useState<number | "new" | null>(null)

  const sheetSchemaQ = useQuery({
    queryKey: ["ops", "sheet", vendorType],
    queryFn: () => workbenchApi.sheetSchema(vendorType),
    enabled: !!vendorType,
    staleTime: 300_000,
  })

  // Hydrate once per prospect load
  useEffect(() => {
    if (isNew) {
      if (initializedFor !== "new") {
        setInitializedFor("new")
      }
      return
    }
    const wb = wbQ.data
    if (!wb || initializedFor === wb.prospect.id) return
    hydrateFromPayload(wb)
    setInitializedFor(wb.prospect.id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isNew, wbQ.data, initializedFor])

  function hydrateFromPayload(wb: WorkbenchPayload) {
    const p = wb.prospect
    const d = wb.draft.data || {}
    setName(p.name || String(d.name || ""))
    setVendorType(p.vendorType || "")
    setCityId(p.cityId ? String(p.cityId) : "")
    setArea(p.area || String(d.subArea || ""))
    setContactPerson(p.contactPerson || String(d.ownerName || ""))
    const isGen = !!p.usesGenericPhone || (p.primaryPhoneKey === "3274811220")
    setUsesGenericPhone(isGen)
    const firstPh = p.phones?.[0]?.raw || (isGen ? GENERIC_DEFAULT : "")
    setPhone(firstPh)
    setWhatsapp(p.whatsapp || String(d.whatsappNumber || ""))
    setInternalPhone(p.internalPhone || "")
    setEmail(p.email || String(d.email || ""))
    setOwnerEmailDraft(p.email || String(d.email || ""))
    setAddress(p.address || String(d.officeAddress || ""))
    setMapsUrl(p.mapsUrl || String(d.officeGoogleLink || ""))
    setWebsite(p.website || "")
    setNotes(p.notes || "")
    setStartingPrice(
      d.minimumPrice != null ? String(d.minimumPrice) : p.startingPricePkr != null ? String(Number(p.startingPricePkr)) : "",
    )
    setCapacity(d.maxCapacity != null ? String(d.maxCapacity) : p.capacity != null ? String(p.capacity) : "")
    setVenueType(String(d.venueType || ""))
    setSubTypes(Array.isArray(d.subBusinessType) ? (d.subBusinessType as string[]).join(", ") : "")
    setDescription(String(d.description || ""))
    setPackages(
      Array.isArray(d.packages)
        ? (d.packages as Record<string, unknown>[]).map((pk) => {
            const { name: _n, title: _t, price: _p, features: _f, ...rest } = pk
            void _n; void _t; void _p; void _f
            return {
              name: String(pk.name ?? pk.title ?? ""),
              price: parsePkrStr(pk.price),
              features: cleanPkgFeaturesStr(pk.features),
              ...(Object.keys(rest).length ? { _extra: rest } : {}),
            }
          })
        : [],
    )
    setMenus(
      Array.isArray(d.menus)
        ? (d.menus as Record<string, unknown>[]).map((mn) => ({
            title: String(mn.title || mn.name || ""),
            price: parsePkrStr(mn.price ?? mn.pricePerHead),
            itemsText: cleanDishLines(mn.items),
          }))
        : [],
    )
    setHalls(
      Array.isArray(d.halls)
        ? (d.halls as Record<string, unknown>[]).map((hl) => ({
            ...(hl.id ? { id: Number(hl.id) } : {}),
            ...(hl.kind ? { kind: String(hl.kind) } : {}),
            name: String(hl.name || ""),
            capacity: parsePkrStr(hl.capacity ?? hl.comfortCapacity),
            price: parsePkrStr(hl.price ?? hl.basePricePkr),
          }))
        : [],
    )
    setStagedLinks(Array.isArray(wb.media?.mediaLinks) ? wb.media.mediaLinks : Array.isArray(p.mediaLinks) ? p.mediaLinks : [])
    setExtraData({ ...d })
    setConsentAgreed(!!wb.liveListing?.consents?.some((c) => c.kind !== "withdrawn"))
  }

  const cities = (citiesQ.data?.cities ?? []).filter((c) => c.active)
  const activeSheet = (vendorType && vendorType === wbQ.data?.sheet?.type ? wbQ.data.sheet : null) ?? sheetSchemaQ.data?.sheet ?? wbQ.data?.sheet ?? null
  const extraSteps = useMemo(() => {
    const steps = activeSheet?.steps ?? []
    return steps
      .map((st) => ({ ...st, fields: st.fields.filter((f) => !CORE_KEYS.has(f.key) && !f.destination.startsWith("list.")) }))
      .filter((st) => st.fields.length > 0)
  }, [activeSheet])

  function buildPayload(action: WorkbenchAction) {
    const cityObj = cities.find((c) => String(c.id) === cityId)
    const cleanPackages = packages
      .filter((p) => p.name.trim())
      .map((p) => {
        const parsed = parsePkrStr(p.price)
        return {
          ...(p._extra || {}),
          name: p.name.trim(),
          price: parsed !== "" ? Number(parsed) : p.price.trim(),
          features: cleanPkgFeaturesStr(p.features),
        }
      })
    const cleanMenus = menus
      .filter((m) => m.title.trim())
      .map((m) => ({
        title: m.title.trim(),
        price: m.price ? Number(parsePkrStr(m.price)) || m.price : "",
        items: cleanDishLines(m.itemsText).split(/\r?\n/).filter(Boolean),
      }))
    const cleanHalls = halls
      .filter((h) => h.name.trim())
      .map((h) => {
        const capStr = parsePkrStr(h.capacity)
        const priceStr = parsePkrStr(h.price)
        return {
          ...(h.id ? { id: h.id } : {}),
          ...(h.kind ? { kind: h.kind } : {}),
          name: h.name.trim(),
          capacity: capStr ? Number(capStr) || "" : "",
          price: priceStr !== "" ? Number(priceStr) : "",
        }
      })
    const parsedSub = subTypes
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)

    const sheetData: Record<string, unknown> = {
      ...extraData,
      name: name.trim(),
      ownerName: contactPerson.trim() || undefined,
      phoneNumber: usesGenericPhone ? (phone.trim() || GENERIC_DEFAULT) : phone.trim(),
      whatsappNumber: usesGenericPhone ? undefined : (whatsapp.trim() || undefined),
      email: email.trim() || undefined,
      city: cityObj?.name || undefined,
      subArea: area.trim() || undefined,
      officeAddress: address.trim() || undefined,
      officeGoogleLink: mapsUrl.trim() || undefined,
      description: description.trim() || undefined,
      minimumPrice: startingPrice.trim() ? Number(startingPrice.replace(/,/g, "")) : undefined,
      maxCapacity: capacity.trim() ? Number(capacity.replace(/,/g, "")) : undefined,
      venueType: vendorType === "Wedding venue" && venueType ? venueType : undefined,
      subBusinessType: parsedSub.length ? parsedSub : (vendorType && vendorType !== "Wedding venue" && vendorType !== "Car rental" ? [vendorType] : undefined),
      packages: cleanPackages.length ? cleanPackages : undefined,
      menus: cleanMenus.length ? cleanMenus : undefined,
      halls: cleanHalls.length ? cleanHalls : undefined,
    }
    for (const k of Object.keys(sheetData)) {
      if (sheetData[k] === undefined) delete sheetData[k]
    }

    return {
      action,
      basic: {
        name: name.trim(),
        vendorType: vendorType || null,
        cityId: cityId ? Number(cityId) : null,
        city: cityObj?.name || null,
        area: area.trim() || null,
        address: address.trim() || null,
        mapsUrl: mapsUrl.trim() || null,
        website: website.trim() || null,
        email: email.trim() || null,
        contactPerson: contactPerson.trim() || null,
        phone: usesGenericPhone ? (phone.trim() || GENERIC_DEFAULT) : phone.trim(),
        whatsapp: whatsapp.trim(),
        internalPhone: internalPhone.trim() || null,
        usesGenericPhone,
        notes: notes.trim() || null,
        ...(isNew ? { mediaLinks: stagedLinks } : {}),
      },
      sheetData,
      call: (callNote.trim() || (action === "callback" && callbackAt))
        ? {
            outcome: "spoke" as const,
            disposition: action === "callback" ? "busy_callback" : "interested",
            channel: "call" as const,
            note: callNote.trim() || undefined,
            nextActionAt: action === "callback" && callbackAt ? new Date(callbackAt).toISOString() : undefined,
            forceLog: !!callNote.trim(),
          }
        : undefined,
      consentAgreed,
      consentNote: consentAgreed ? "Vendor agreed verbally during live Team A call" : undefined,
    }
  }

  const saveMut = useMutation({
    mutationFn: async (action: WorkbenchAction) => {
      if (!name.trim()) throw new Error("Please enter the vendor / business name first.")
      if (action === "callback" && !callbackAt) throw new Error("Choose callback date & time first.")
      const payload = buildPayload(action)
      const res = isNew ? await workbenchApi.quickCreate(payload) : await workbenchApi.save(prospectId!, payload)
      if (isNew && res.workbench.prospect.id && stagedRights && (stagedImages.length || stagedVideos.length)) {
        try {
          if (stagedImages.length) await prospectMediaApi.upload(res.workbench.prospect.id, stagedImages, "image", true)
          if (stagedVideos.length) await prospectMediaApi.upload(res.workbench.prospect.id, stagedVideos, "video", true)
          const freshWb = await workbenchApi.get(res.workbench.prospect.id).catch(() => null)
          if (freshWb) res.workbench = freshWb
        } catch (err) {
          return { ...res, _mediaUploadErr: opsErrorMessage(err) }
        }
      }
      return { ...res, _mediaUploadErr: null as string | null }
    },
    onSuccess: (res, action) => {
      setLastWarning(null)
      if (isNew && (stagedImages.length || stagedVideos.length) && !res._mediaUploadErr) {
        setStagedImages([]); setStagedVideos([]); setStagedRights(false)
      }
      if (res._mediaUploadErr) {
        toast({ title: "Vendor saved, but media upload had an issue", body: res._mediaUploadErr, tone: "warn" })
      }
      const wb = res.workbench
      hydrateFromPayload(wb)
      qc.invalidateQueries({ queryKey: ["ops", "prospects"] })
      qc.invalidateQueries({ queryKey: ["ops", "summary"] })
      qc.invalidateQueries({ queryKey: ["ops", "home-summary"] })

      if (res.publishedOutcome) {
        toast({ title: "Vendor is LIVE on WeddingWala!" })
      } else if (res.listingWarning) {
        setLastWarning(res.listingWarning)
        toast({
          title: "Saved safely in My Vendor Sheet",
          body: res.listingWarning.gaps?.length
            ? `Website go-live still needs: ${res.listingWarning.gaps.map((g) => GAP_PLAIN[g] || g).join(", ")}`
            : res.listingWarning.message,
          tone: "warn",
        })
      } else if (action === "done") {
        toast({ title: "Marked Done & saved in Ops Sheet" })
      } else if (action === "create_listing") {
        toast({ title: "Website listing prepared — upload photos & click Go Live below" })
      } else if (action === "callback") {
        toast({ title: "Saved & callback scheduled" })
      } else {
        toast({ title: "Progress saved" })
      }

      if (isNew && wb.prospect.id) {
        router.replace(`/ops/workbench/${wb.prospect.id}`)
      } else {
        qc.setQueryData(["ops", "workbench", wb.prospect.id], wb)
      }
    },
    onError: (e) => {
      const data = opsErrorData<{ errors?: { field: string; reason: string }[] }>(e)
      const detail = data?.errors?.[0] ? `${data.errors[0].field}: ${data.errors[0].reason}` : opsErrorMessage(e)
      toast({ title: "Could not save", body: detail, tone: "bad" })
    },
  })

  const deleteMut = useMutation({
    mutationFn: () => prospectsApi.remove(prospectId!, deleteReason.trim() || undefined),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ops", "prospects"] })
      qc.invalidateQueries({ queryKey: ["ops", "summary"] })
      qc.invalidateQueries({ queryKey: ["ops", "home-summary"] })
      toast({ title: "Vendor removed from My Vendor Sheet" })
      router.push("/ops/prospects")
    },
    onError: (e) => toast({ title: "Could not delete", body: opsErrorMessage(e), tone: "bad" }),
  })

  const attachEmailMut = useMutation({
    mutationFn: () => listingApi.ownerEmail(wbQ.data!.liveListing!.business.id, ownerEmailDraft.trim()),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ops", "workbench", prospectId] })
      toast({ title: "Owner email attached" })
    },
    onError: (e) => toast({ title: "Could not save email", body: opsErrorMessage(e), tone: "bad" }),
  })

  const pwdLinkMut = useMutation({
    mutationFn: () => listingApi.passwordLink(wbQ.data!.liveListing!.business.id),
    onSuccess: (r) => {
      setPwdLink(r.url)
      toast({ title: "Password setup link created" })
    },
    onError: (e) => toast({ title: "Could not create link", body: opsErrorMessage(e), tone: "bad" }),
  })

  const toggleGenericMode = (nextGeneric: boolean) => {
    setUsesGenericPhone(nextGeneric)
    if (nextGeneric) {
      const cleanDigits = phone.replace(/\D/g, "")
      if (cleanDigits.length >= 10 && cleanDigits.slice(-10) !== "3274811220" && !internalPhone.trim()) {
        setInternalPhone(phone.trim())
      }
      if (!phone.trim() || cleanDigits.length < 7 || cleanDigits.slice(-10) !== "3274811220") setPhone(GENERIC_DEFAULT)
    } else if (phone.replace(/\D/g, "").slice(-10) === "3274811220") {
      setPhone(internalPhone.trim() || "")
    }
  }

  if (!isNew && wbQ.isLoading) return <><PageHead title="Opening vendor form…" /><Card flush><SkelRows rows={8} /></Card></>
  if (!isNew && (wbQ.isError || !wbQ.data)) {
    return <Card><ErrorState message={opsErrorMessage(wbQ.error, "Could not open this vendor.")} onRetry={() => wbQ.refetch()} /></Card>
  }

  const p = wbQ.data?.prospect
  const liveListing = wbQ.data?.liveListing
  const businessId = liveListing?.business.id || p?.businessId || null
  const isVenue = vendorType === "Wedding venue"
  const showMenus = vendorType === "Wedding venue" || vendorType === "Catering"
  const waDirect = toWaHref(whatsapp || (usesGenericPhone ? internalPhone : phone))
  const callHref = phone.replace(/\D/g, "").length >= 7 ? `tel:${phone.replace(/\s+/g, "")}` : null
  const internalCallHref = internalPhone.replace(/\D/g, "").length >= 7 ? `tel:${internalPhone.replace(/\s+/g, "")}` : null
  const internalWaHref = toWaHref(internalPhone)
  const pending = saveMut.isPending

  return (
    <>
      <div style={{ marginBottom: 10 }} className="row between">
        <Link href="/ops/prospects" className="btn btn-link" style={{ paddingLeft: 0 }}>
          <ArrowLeft size={15} aria-hidden />Back to My Vendor Sheet
        </Link>
        {p?.id && (
          <div className="row" style={{ gap: 8 }}>
            {businessId && (
              <Link href={`/ops/find/${businessId}`} className="btn btn-ghost sm">
                <Store size={14} aria-hidden />Website listing #{businessId}
              </Link>
            )}
            <Link href={`/ops/prospects/${p.id}`} className="btn btn-link sm muted">Classic call view</Link>
            {p.status !== "live" && can(["ops_prospect_call", "ops_prospect_import", "ops_prospect_reassign"]) && (
              <Btn size="sm" variant="danger" icon={<Trash2 size={14} aria-hidden />} onClick={() => setConfirmDelete(true)}>
                Delete
              </Btn>
            )}
          </div>
        )}
      </div>

      <PageHead
        title={isNew ? "Live Call & Vendor Entry Form" : (name || p?.name || "Vendor")}
        sub={
          <span className="row" style={{ gap: 8 }}>
            {p && <StatusBadge status={p.status} />}
            {usesGenericPhone && <Status tone="acc">Generic Desk # (0327-4811220)</Status>}
            {liveListing?.business.status === "approved" && liveListing.business.slug && (
              <a href={`/vendors/${liveListing.business.slug}`} target="_blank" rel="noopener noreferrer" className="small" style={{ color: "var(--accent-ink)", fontWeight: 600 }}>
                Live on WeddingWala <ExternalLink size={12} style={{ display: "inline", verticalAlign: "-1px" }} />
              </a>
            )}
            {!p && <span>Fill details while speaking to the vendor on call — save anytime, even without email or personal phone.</span>}
          </span>
        }
        actions={
          <div className="row" style={{ gap: 8 }}>
            {can("ops_prospect_call") && (
              <Btn icon={<Save size={15} aria-hidden />} loading={pending && saveMut.variables === "save"} disabled={pending} onClick={() => saveMut.mutate("save")}>
                Save Progress
              </Btn>
            )}
            {can("ops_prospect_call") && (
              <Btn variant="primary" icon={<CheckCircle2 size={15} aria-hidden />} loading={pending && saveMut.variables === "done"} disabled={pending} onClick={() => saveMut.mutate("done")}>
                Save as Done (Keep in Ops)
              </Btn>
            )}
            {can("ops_onboard_direct") && (
              <Btn icon={<Globe size={15} aria-hidden />} loading={pending && saveMut.variables === "publish"} disabled={pending} onClick={() => saveMut.mutate("publish")}>
                Save &amp; Put on Website
              </Btn>
            )}
          </div>
        }
      />

      {lastWarning && (
        <div style={{ marginBottom: 14 }}>
          <Notice tone="warn">
            <strong>Your vendor data is saved safely in Ops!</strong>{" "}
            {lastWarning.gaps?.length
              ? `Before making it live on weddingwala.pk, just add: ${lastWarning.gaps.map((g) => GAP_PLAIN[g] || g).join(", ")}.`
              : lastWarning.message}
          </Notice>
        </div>
      )}

      <div className="cols-main">
        <div className="stack">
          {/* 1. BASIC CALL & CONTACT DETAILS */}
          <Card title="1. Call &amp; Contact Information" sub="Fill while talking. Multiple vendors can safely share WeddingWala's generic number.">
            <div className="stack" style={{ gap: 14 }}>
              <div className="grid2">
                <Field label="Business / Vendor Name" htmlFor="wb-name" required>
                  <Input id="wb-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Royal Palm Marquee" />
                </Field>
                <Field label="Category" htmlFor="wb-type" hint="Choosing a category unlocks category packages & facilities.">
                  <Select id="wb-type" value={vendorType} onChange={(e) => setVendorType(e.target.value)}>
                    <option value="">Choose category…</option>
                    {Object.values(VENDOR_TYPES).map((vt) => <option key={vt} value={vt}>{vt}</option>)}
                  </Select>
                </Field>
              </div>

              <div className="grid2">
                <Field label="City" htmlFor="wb-city">
                  <Select id="wb-city" value={cityId} onChange={(e) => setCityId(e.target.value)}>
                    <option value="">Select city…</option>
                    {cities.map((c) => <option key={c.id} value={String(c.id)}>{c.name}</option>)}
                  </Select>
                </Field>
                <Field label="Area / Society / Road" htmlFor="wb-area">
                  <Input id="wb-area" value={area} onChange={(e) => setArea(e.target.value)} placeholder="e.g. Johar Town, DHA Phase 5, Gulberg" />
                </Field>
              </div>

              {/* Phone Mode Switcher — solves the #1 blocker cleanly */}
              <div style={{ padding: 12, borderRadius: 10, border: "1px solid var(--border)", background: usesGenericPhone ? "var(--accent-wash)" : "var(--surface-2)" }}>
                <div className="row between" style={{ marginBottom: 10, gap: 8 }}>
                  <span className="lbl" style={{ margin: 0 }}>Phone Number Option</span>
                  <div className="row" style={{ gap: 6 }}>
                    <Btn size="sm" variant={usesGenericPhone ? "primary" : "ghost"} onClick={() => toggleGenericMode(true)}>
                      WeddingWala Generic # (0327-4811220)
                    </Btn>
                    <Btn size="sm" variant={!usesGenericPhone ? "primary" : "ghost"} onClick={() => toggleGenericMode(false)}>
                      Vendor&apos;s Own Mobile #
                    </Btn>
                  </div>
                </div>

                <div className="grid2">
                  <Field
                    label={usesGenericPhone ? "Desk Number (Shared Generic Allowed)" : "Vendor Mobile / PTCL"}
                    htmlFor="wb-phone"
                    hint={usesGenericPhone ? "Stored cleanly in Ops tables even if used for many vendors." : "Pakistani number like 0300-1234567"}
                  >
                    <div className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
                      <Input id="wb-phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={GENERIC_DEFAULT} inputMode="tel" />
                      {callHref && <a className="btn btn-ghost sm" href={callHref} title="Call"><Phone size={14} /></a>}
                    </div>
                  </Field>
                  <Field label="WhatsApp Number (Optional)" htmlFor="wb-wa" hint={usesGenericPhone ? "Internal notes only when Generic Desk # is active" : "If they have a separate WhatsApp"}>
                    <div className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
                      <Input id="wb-wa" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} placeholder="03xx xxxxxxx" inputMode="tel" />
                      {waDirect && <a className="btn btn-ghost sm" href={waDirect} target="_blank" rel="noopener noreferrer" title="Open WhatsApp Web"><MessageCircle size={14} /></a>}
                    </div>
                  </Field>
                </div>

                <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px dashed var(--border)" }}>
                  <Field
                    label="Vendor&apos;s Original Direct # (Vendor &amp; Client Team Only — Never Shown on Website)"
                    htmlFor="wb-internal-phone"
                    hint={
                      usesGenericPhone
                        ? "Private direct contact so Vendor &amp; Client teams can call or WhatsApp this vendor directly. When live on weddingwala.pk, ONLY 0327-4811220 will appear."
                        : "Optional private backup owner/manager mobile for internal team coordination."
                    }
                  >
                    <div className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
                      <Input
                        id="wb-internal-phone"
                        value={internalPhone}
                        onChange={(e) => setInternalPhone(e.target.value)}
                        placeholder="Owner or manager real mobile/PTCL e.g. 0300-1234567"
                        inputMode="tel"
                      />
                      {internalCallHref && <a className="btn btn-ghost sm" href={internalCallHref} title="Call Original Number"><Phone size={14} aria-hidden />Call</a>}
                      {internalWaHref && <a className="btn btn-ghost sm" href={internalWaHref} target="_blank" rel="noopener noreferrer" title="WhatsApp Original Number"><MessageCircle size={14} aria-hidden />WA</a>}
                    </div>
                  </Field>
                </div>
              </div>

              <div className="grid2">
                <Field label="Owner / Manager Name" htmlFor="wb-owner">
                  <Input id="wb-owner" value={contactPerson} onChange={(e) => setContactPerson(e.target.value)} placeholder="Person you spoke with" />
                </Field>
                <Field label="Email (Optional — Needed Only to Publish Live)" htmlFor="wb-email">
                  <Input id="wb-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="owner@example.com" />
                </Field>
              </div>

              <div className="grid2">
                <Field label="Street Address" htmlFor="wb-addr">
                  <Input id="wb-addr" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Full address" />
                </Field>
                <Field label="Google Maps Link" htmlFor="wb-maps">
                  <Input id="wb-maps" value={mapsUrl} onChange={(e) => setMapsUrl(e.target.value)} placeholder="https://maps.google.com/..." />
                </Field>
              </div>

              <div className="grid2">
                <Field label="Website / Portfolio URL" htmlFor="wb-web">
                  <Input id="wb-web" value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://vendorwebsite.pk" inputMode="url" />
                </Field>
                <Field label="Internal Remarks / Notes" htmlFor="wb-notes">
                  <Textarea id="wb-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Commission terms, busy dates, manager attitude…" />
                </Field>
              </div>
            </div>
          </Card>

          {/* 2. RATES, CAPACITY, PACKAGES & MENUS */}
          <Card title="2. Pricing, Capacity, Packages &amp; Menus" sub="Enter whatever rates the vendor tells you on call.">
            <div className="stack" style={{ gap: 16 }}>
              <div className="grid2">
                <Field label="Starting Price (PKR)" htmlFor="wb-price" hint="Minimum booking or per-head base price">
                  <Input id="wb-price" inputMode="numeric" value={startingPrice} onChange={(e) => setStartingPrice(e.target.value)} placeholder="e.g. 1500000" />
                </Field>
                <Field label={isVenue ? "Max Guest Capacity" : "Capacity / Scale (Optional)"} htmlFor="wb-cap">
                  <Input id="wb-cap" inputMode="numeric" value={capacity} onChange={(e) => setCapacity(e.target.value)} placeholder="e.g. 800" />
                </Field>
              </div>

              <div className="grid2">
                {isVenue ? (
                  <Field label="Venue Type" htmlFor="wb-vtype">
                    <Select id="wb-vtype" value={venueType} onChange={(e) => setVenueType(e.target.value)}>
                      <option value="">Choose venue type…</option>
                      {VENUE_TYPES.map((vt) => <option key={vt.value} value={vt.value}>{vt.label}</option>)}
                    </Select>
                  </Field>
                ) : (
                  <Field label="Sub-types / Tags" htmlFor="wb-sub">
                    <Input id="wb-sub" value={subTypes} onChange={(e) => setSubTypes(e.target.value)} placeholder={vendorType || "e.g. Bridal, Barat, Outdoor"} />
                  </Field>
                )}
                <Field label="Short Public Description" htmlFor="wb-desc">
                  <Textarea id="wb-desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Paragraph summary, capacity highlights &amp; venue details for customers" />
                </Field>
              </div>

              {/* Packages builder */}
              <div style={{ borderTop: "1px solid var(--border)", paddingTop: 14 }}>
                <div className="row between" style={{ marginBottom: 8 }}>
                  <span className="lbl" style={{ margin: 0 }}>Packages ({packages.length})</span>
                  <Btn size="sm" icon={<Plus size={14} />} onClick={() => setPackages((prev) => [...prev, { name: "", price: "", features: "" }])}>
                    Add Package
                  </Btn>
                </div>
                {packages.length === 0 ? (
                  <p className="small muted" style={{ margin: 0 }}>No packages added yet — click Add Package to list Gold/Silver/Standard packages.</p>
                ) : (
                  <div className="stack" style={{ gap: 8 }}>
                    {packages.map((pk, idx) => (
                      <div key={idx} style={{ display: "grid", gap: 8, gridTemplateColumns: "1fr 140px 1.4fr auto", alignItems: "end", padding: 10, borderRadius: 8, background: "var(--surface-2)", border: "1px solid var(--border)" }}>
                        <Field label="Name"><Input value={pk.name} onChange={(e) => setPackages((p2) => p2.map((x, i) => i === idx ? { ...x, name: e.target.value } : x))} placeholder="Gold Package" /></Field>
                        <Field label="Price (PKR)"><Input inputMode="numeric" value={pk.price} onChange={(e) => setPackages((p2) => p2.map((x, i) => i === idx ? { ...x, price: e.target.value } : x))} placeholder="1500000" /></Field>
                        <Field label="Included"><Input value={pk.features} onChange={(e) => setPackages((p2) => p2.map((x, i) => i === idx ? { ...x, features: e.target.value } : x))} placeholder="Hall, AC, Sound, Stage" /></Field>
                        <IconBtn label="Remove package" onClick={() => setPackages((p2) => p2.filter((_, i) => i !== idx))}><Trash2 size={14} /></IconBtn>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Menus builder (Venue / Catering) */}
              {showMenus && (
                <div style={{ borderTop: "1px solid var(--border)", paddingTop: 14 }}>
                  <div className="row between" style={{ marginBottom: 8 }}>
                    <span className="lbl" style={{ margin: 0 }}>Per-Head Menus ({menus.length})</span>
                    <Btn size="sm" icon={<Plus size={14} />} onClick={() => setMenus((prev) => [...prev, { title: "", price: "", itemsText: "" }])}>
                      Add Menu
                    </Btn>
                  </div>
                  {menus.length === 0 ? (
                    <p className="small muted" style={{ margin: 0 }}>No food menus added yet.</p>
                  ) : (
                    <div className="stack" style={{ gap: 8 }}>
                      {menus.map((mn, idx) => (
                        <div key={idx} style={{ display: "grid", gap: 8, gridTemplateColumns: "1fr 140px 1.4fr auto", alignItems: "start", padding: 10, borderRadius: 8, background: "var(--surface-2)", border: "1px solid var(--border)" }}>
                          <Field label="Menu Name"><Input value={mn.title} onChange={(e) => setMenus((p2) => p2.map((x, i) => i === idx ? { ...x, title: e.target.value } : x))} placeholder="Standard Menu" /></Field>
                          <Field label="Per Head (PKR)"><Input inputMode="numeric" value={mn.price} onChange={(e) => setMenus((p2) => p2.map((x, i) => i === idx ? { ...x, price: e.target.value } : x))} placeholder="2200" /></Field>
                          <Field label="Dishes (1 per line)"><Textarea rows={2} value={mn.itemsText} onChange={(e) => setMenus((p2) => p2.map((x, i) => i === idx ? { ...x, itemsText: e.target.value } : x))} placeholder={"Chicken Karahi\nBiryani\nKheer"} /></Field>
                          <div style={{ paddingTop: 22 }}><IconBtn label="Remove menu" onClick={() => setMenus((p2) => p2.filter((_, i) => i !== idx))}><Trash2 size={14} /></IconBtn></div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Halls builder (Venue) */}
              {isVenue && (
                <div style={{ borderTop: "1px solid var(--border)", paddingTop: 14 }}>
                  <div className="row between" style={{ marginBottom: 8 }}>
                    <span className="lbl" style={{ margin: 0 }}>Halls / Lawns ({halls.length})</span>
                    <Btn size="sm" icon={<Plus size={14} />} onClick={() => setHalls((prev) => [...prev, { name: "", capacity: "", price: "" }])}>
                      Add Hall
                    </Btn>
                  </div>
                  {halls.length > 0 && (
                    <div className="stack" style={{ gap: 8 }}>
                      {halls.map((hl, idx) => (
                        <div key={idx} style={{ display: "grid", gap: 8, gridTemplateColumns: "1fr 120px 150px auto", alignItems: "end", padding: 10, borderRadius: 8, background: "var(--surface-2)", border: "1px solid var(--border)" }}>
                          <Field label="Hall / Lawn Name"><Input value={hl.name} onChange={(e) => setHalls((p2) => p2.map((x, i) => i === idx ? { ...x, name: e.target.value } : x))} placeholder="Main Marquee" /></Field>
                          <Field label="Guests"><Input inputMode="numeric" value={hl.capacity} onChange={(e) => setHalls((p2) => p2.map((x, i) => i === idx ? { ...x, capacity: e.target.value } : x))} placeholder="600" /></Field>
                          <Field label="Price (PKR)"><Input inputMode="numeric" value={hl.price} onChange={(e) => setHalls((p2) => p2.map((x, i) => i === idx ? { ...x, price: e.target.value } : x))} placeholder="500000" /></Field>
                          <IconBtn label="Remove hall" onClick={() => setHalls((p2) => p2.filter((_, i) => i !== idx))}><Trash2 size={14} /></IconBtn>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </Card>

          {/* 3. FACILITIES & CATEGORY VARIABLES (Always visible once a category is selected — even on new entry!) */}
          {extraSteps.length > 0 ? (
            <Card
              title="3. Facilities &amp; Category Variables"
              sub="Every variable for this vendor category (capacities, AC, parking, policies, specialty details). All optional — fill what the vendor shares."
              actions={
                <Btn size="sm" icon={showExtras ? <ChevronUp size={14} /> : <ChevronDown size={14} />} onClick={() => setShowExtras((s) => !s)}>
                  {showExtras ? "Collapse" : `Show ${extraSteps.reduce((a, s) => a + s.fields.length, 0)} Fields`}
                </Btn>
              }
            >
              {showExtras ? (
                <div className="stack" style={{ gap: 20 }}>
                  {extraSteps.map((st) => (
                    <div key={st.id} style={{ borderBottom: "1px solid var(--border)", paddingBottom: 14 }}>
                      <h4 style={{ margin: "0 0 10px", fontSize: 13.5, fontWeight: 700 }}>{st.title}</h4>
                      <SheetFields fields={st.fields} data={extraData} errors={[]} onChange={(k, v) => setExtraData((prev) => ({ ...prev, [k]: v }))} />
                    </div>
                  ))}
                </div>
              ) : (
                <p className="small muted" style={{ margin: 0 }}>Collapsed — click Show Fields to fill category facilities and policies.</p>
              )}
            </Card>
          ) : (
            <Card title="3. Facilities &amp; Category Variables" sub="Choose a Category in Section 1 above (Wedding venue, Photographer, Makeup artist, etc.) to unlock all category-specific fields, halls, and facilities." />
          )}
        </div>

        {/* RIGHT RAIL: CALL RESULT, WEBSITE GO-LIVE, PHOTOS & TIMELINE */}
        <div className="stack">
          {/* Quick Call Log / Callback */}
          <Card title="Call Note &amp; Follow-up" sub="Log what happened on this call or set a reminder.">
            <div className="stack" style={{ gap: 10 }}>
              <Field label="Call Summary Note" htmlFor="wb-callnote">
                <Textarea id="wb-callnote" rows={2} value={callNote} onChange={(e) => setCallNote(e.target.value)} placeholder="e.g. Owner shared rates; asked to call tomorrow for photos" />
              </Field>
              <Field label="Need a Callback? Pick Date &amp; Time" htmlFor="wb-cb">
                <Input id="wb-cb" type="datetime-local" value={callbackAt} onChange={(e) => setCallbackAt(e.target.value)} />
              </Field>
              {can("ops_prospect_call") && (
                <Btn icon={<CalendarClock size={14} />} disabled={!callbackAt || pending} loading={pending && saveMut.variables === "callback"} onClick={() => saveMut.mutate("callback")}>
                  Save &amp; Set Callback
                </Btn>
              )}
            </div>
          </Card>

          {/* Website Listing & Go-Live Card */}
          <Card
            title="Website Status (Optional)"
            sub={
              businessId
                ? liveListing?.business.status === "approved"
                  ? "Visible to couples on WeddingWala.pk!"
                  : "Hidden draft created — add photo, email & consent to publish live."
                : "Data stays safely in Ops Tables when saved as Done. Prepare a listing whenever ready for the website."
            }
          >
            <div className="stack" style={{ gap: 12 }}>
              <Check_ checked={consentAgreed} onChange={setConsentAgreed}>
                <b>Vendor agreed on call</b> to show their listing &amp; prices on WeddingWala.
              </Check_>

              {liveListing && liveListing.readiness.gaps.length > 0 && (
                <Notice tone="warn">
                  <strong>To go live on WeddingWala.pk, complete:</strong>
                  <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
                    {liveListing.readiness.gaps.map((g: GoLiveGap) => (
                      <li key={g}>{GAP_PLAIN[g] || g}</li>
                    ))}
                  </ul>
                </Notice>
              )}

              {liveListing?.owner.emailIsPlaceholder && (
                <div style={{ padding: 10, borderRadius: 8, background: "var(--surface-2)", border: "1px solid var(--border)" }}>
                  <div className="row" style={{ gap: 8, alignItems: "flex-end" }}>
                    <Field label="Attach Owner Email for Login / Website" htmlFor="wb-ownemail" className="grow">
                      <Input id="wb-ownemail" type="email" value={ownerEmailDraft} onChange={(e) => setOwnerEmailDraft(e.target.value)} placeholder="owner@business.com" />
                    </Field>
                    <Btn size="sm" variant="primary" loading={attachEmailMut.isPending} disabled={!ownerEmailDraft.trim()} onClick={() => attachEmailMut.mutate()}>
                      Save Email
                    </Btn>
                  </div>
                </div>
              )}

              {can("ops_onboard_direct") && (
                <div className="row" style={{ gap: 8 }}>
                  {!businessId ? (
                    <Btn icon={<Building2 size={14} />} loading={pending && saveMut.variables === "create_listing"} disabled={pending} onClick={() => saveMut.mutate("create_listing")}>
                      Save &amp; Create Draft Listing
                    </Btn>
                  ) : liveListing?.business.status !== "approved" ? (
                    <Btn variant="primary" icon={<Sparkles size={14} />} loading={pending && saveMut.variables === "publish"} disabled={pending} onClick={() => saveMut.mutate("publish")}>
                      Publish Live Now
                    </Btn>
                  ) : (
                    <Status tone="ok">Published Live (#{businessId})</Status>
                  )}
                  {liveListing && !liveListing.owner.emailIsPlaceholder && (
                    <Btn size="sm" icon={<KeyRound size={14} />} loading={pwdLinkMut.isPending} onClick={() => pwdLinkMut.mutate()}>
                      Owner Password Link
                    </Btn>
                  )}
                </div>
              )}

              {pwdLink && (
                <Field label="One-time Set-Password Link">
                  <Input readOnly value={pwdLink} onFocus={(e) => e.currentTarget.select()} />
                </Field>
              )}
            </div>
          </Card>

          {/* Inline Photos, Videos & Media Links — ALWAYS available (even for Done-in-Ops vendors without a Website Listing!) */}
          {can("ops_media_upload") && (
            !isNew && p?.id ? (
              <MediaManager
                mode="prospect"
                prospectId={p.id}
                listingId={businessId ?? undefined}
                businessName={name || p.name || "Vendor"}
                ownerName={contactPerson || null}
                ownerPhone={phone || null}
                onChanged={() => qc.invalidateQueries({ queryKey: ["ops", "workbench", prospectId] })}
              />
            ) : (
              <Card title="Photos, Videos &amp; Media Links" sub="Attach vendor photos/videos OR paste Instagram Reels, YouTube, or Google Drive links right on this call.">
                <div className="stack" style={{ gap: 12 }}>
                  <div className="grid2">
                    <Field label={`Select Photos (${stagedImages.length} chosen)`} htmlFor="new-img-files">
                      <label className="btn btn-ghost sm" style={{ justifyContent: "center", cursor: "pointer", width: "100%" }}>
                        <UploadCloud size={14} aria-hidden />Choose Photos
                        <input id="new-img-files" type="file" hidden multiple accept="image/jpeg,image/png,image/webp" onChange={(e) => setStagedImages(Array.from(e.target.files ?? []).slice(0, 10))} />
                      </label>
                    </Field>
                    <Field label={`Select Videos (${stagedVideos.length} chosen)`} htmlFor="new-vid-files">
                      <label className="btn btn-ghost sm" style={{ justifyContent: "center", cursor: "pointer", width: "100%" }}>
                        <UploadCloud size={14} aria-hidden />Choose Videos
                        <input id="new-vid-files" type="file" hidden multiple accept="video/mp4,video/quicktime,video/webm" onChange={(e) => setStagedVideos(Array.from(e.target.files ?? []).slice(0, 5))} />
                      </label>
                    </Field>
                  </div>

                  {(stagedImages.length > 0 || stagedVideos.length > 0) && (
                    <Check_ checked={stagedRights} onChange={setStagedRights}>
                      Vendor confirmed these photos/videos are theirs to show (uploaded automatically when you Save).
                    </Check_>
                  )}

                  <div style={{ borderTop: "1px solid var(--border)", paddingTop: 10 }}>
                    <div className="lbl" style={{ marginBottom: 6 }}>Photo / Video / Reel / Drive URLs ({stagedLinks.length})</div>
                    {stagedLinks.length > 0 && (
                      <div className="stack" style={{ gap: 6, marginBottom: 8 }}>
                        {stagedLinks.map((ml, idx) => (
                          <div key={ml.url + idx} className="row between" style={{ padding: "6px 8px", borderRadius: 8, background: "var(--surface-2)", border: "1px solid var(--border)", gap: 6 }}>
                            <span className="small" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              <b>{ml.kind}</b>: {ml.label || ml.url}
                            </span>
                            <IconBtn label="Remove link" onClick={() => setStagedLinks((prev) => prev.filter((_, i) => i !== idx))}><Trash2 size={13} /></IconBtn>
                          </div>
                        ))}
                      </div>
                    )}
                    <div style={{ display: "grid", gap: 6, gridTemplateColumns: "95px 1fr auto", alignItems: "end" }}>
                      <Field label="Type" htmlFor="new-ml-k">
                        <Select id="new-ml-k" value={newLinkKind} onChange={(e) => setNewLinkKind(e.target.value as ProspectMediaLink["kind"])}>
                          <option value="photo">Photo</option>
                          <option value="video">Video</option>
                          <option value="reel">Reel</option>
                          <option value="drive">Drive</option>
                          <option value="social">Social</option>
                        </Select>
                      </Field>
                      <Field label="Media URL" htmlFor="new-ml-u">
                        <Input id="new-ml-u" value={newLinkUrl} onChange={(e) => setNewLinkUrl(e.target.value)} placeholder="https://instagram.com/... or drive.google.com/..." />
                      </Field>
                      <Btn size="sm" icon={<Plus size={14} />} disabled={!newLinkUrl.trim()} onClick={() => {
                        setStagedLinks((prev) => [...prev, { url: newLinkUrl.trim(), kind: newLinkKind, ...(newLinkLabel.trim() ? { label: newLinkLabel.trim() } : {}) }])
                        setNewLinkUrl(""); setNewLinkLabel("")
                      }}>Add</Btn>
                    </div>
                  </div>
                </div>
              </Card>
            )
          )}

          {/* Call History */}
          {wbQ.data && (
            <Card title="Recent Call History" sub={`${wbQ.data.calls.length} logged calls`}>
              {wbQ.data.calls.length === 0 ? (
                <p className="small muted" style={{ margin: 0 }}>No calls logged yet.</p>
              ) : (
                <div className="stack" style={{ gap: 8 }}>
                  {wbQ.data.calls.slice(0, 8).map((c) => (
                    <div key={c.id} style={{ paddingBottom: 8, borderBottom: "1px solid var(--border)" }}>
                      <div className="row between">
                        <span className="strong small">{c.disposition || c.outcome}</span>
                        <span className="small muted">{fmtWhen(c.at)}</span>
                      </div>
                      {c.note && <p className="small" style={{ margin: "2px 0 0" }}>{c.note}</p>}
                      {c.nextActionAt && <div className="small muted">Callback: {dueLabel(c.nextActionAt).text}</div>}
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}
        </div>
      </div>

      {/* Bottom Sticky Action Reminder Bar on mobile / long screens */}
      <div className="card" style={{ marginTop: 18, padding: 14 }}>
        <div className="row between" style={{ gap: 10 }}>
          <div className="small muted">
            <ShieldCheck size={14} style={{ display: "inline", verticalAlign: "-2px", marginRight: 6 }} />
            Saved data is kept safely in Ops Tables even if the vendor shares generic desk number <b>0327-4811220</b> or has no email yet.
          </div>
          <div className="row" style={{ gap: 8 }}>
            {can("ops_prospect_call") && (
              <Btn icon={<Save size={15} />} loading={pending && saveMut.variables === "save"} disabled={pending} onClick={() => saveMut.mutate("save")}>
                Save Progress
              </Btn>
            )}
            {can("ops_prospect_call") && (
              <Btn variant="primary" icon={<CheckCircle2 size={15} />} loading={pending && saveMut.variables === "done"} disabled={pending} onClick={() => saveMut.mutate("done")}>
                Save as Done (Keep in Ops)
              </Btn>
            )}
          </div>
        </div>
      </div>
      <Modal
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={`Delete "${name || p?.name || "vendor"}" from My Vendor Sheet?`}
        description={p?.businessId ? `Note: this vendor also has a website listing (#${p.businessId}). Deleting here only removes this Sheet entry and keeps Website Vendors intact.` : "This removes the vendor record from My Vendor Sheet and cancels pending callbacks."}
        footer={<>
          <Btn onClick={() => setConfirmDelete(false)}>Cancel</Btn>
          <Btn variant="danger" loading={deleteMut.isPending} onClick={() => deleteMut.mutate()}>Delete Vendor</Btn>
        </>}
      >
        <Field label="Reason (optional)" htmlFor="wb-del-reason">
          <Input id="wb-del-reason" value={deleteReason} onChange={(e) => setDeleteReason(e.target.value)} placeholder="e.g. Duplicate entry, wrong vendor, test row" />
        </Field>
      </Modal>
    </>
  )
}
