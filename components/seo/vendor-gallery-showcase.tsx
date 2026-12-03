"use client"

import * as React from "react"
import Image from "next/image"
import { ChevronLeft, ChevronRight, Expand, Images, X } from "lucide-react"

interface FallbackImage {
  src: string
  alt: string
}

/** Shared keyboard-accessible gallery lightbox modal. */
function PhotoLightbox({
  images,
  vendorName,
  activeIdx,
  onSelect,
  onClose,
}: {
  images: string[]
  vendorName: string
  activeIdx: number
  onSelect: (idx: number) => void
  onClose: () => void
}) {
  const total = images.length
  const safeIdx = ((activeIdx % total) + total) % total

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
      else if (e.key === "ArrowLeft") onSelect((safeIdx - 1 + total) % total)
      else if (e.key === "ArrowRight") onSelect((safeIdx + 1) % total)
    }
    window.addEventListener("keydown", onKey)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      window.removeEventListener("keydown", onKey)
      document.body.style.overflow = prevOverflow
    }
  }, [safeIdx, total, onSelect, onClose])

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${vendorName} photo gallery`}
      className="fixed inset-0 z-50 flex flex-col justify-between bg-bridal-charcoal/95 p-4 sm:p-6"
      onClick={onClose}
    >
      <div
        className="flex items-center justify-between gap-4 text-white"
        onClick={(e) => e.stopPropagation()}
      >
        <p className="font-bridal text-[13px] tracking-wide text-white/90">
          {vendorName} · <span className="tabular-nums font-semibold">{safeIdx + 1} / {total}</span>
        </p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close gallery"
          className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white transition-all duration-150 hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bridal-gold"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div
        className="relative mx-auto my-4 flex w-full max-w-5xl flex-1 items-center justify-center"
        onClick={(e) => e.stopPropagation()}
      >
        {total > 1 && (
          <button
            type="button"
            onClick={() => onSelect((safeIdx - 1 + total) % total)}
            aria-label="Previous photo"
            className="absolute left-2 z-10 inline-flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-bridal-charcoal/75 text-white backdrop-blur-sm transition-all duration-150 hover:bg-bridal-charcoal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bridal-gold active:scale-[0.96]"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
        )}

        <div className="relative h-[58vh] w-full max-h-[680px] overflow-hidden rounded-2xl bg-black/40 sm:h-[68vh]">
          <Image
            src={images[safeIdx]}
            alt={`${vendorName} — photo ${safeIdx + 1}`}
            fill
            sizes="100vw"
            className="object-contain"
          />
        </div>

        {total > 1 && (
          <button
            type="button"
            onClick={() => onSelect((safeIdx + 1) % total)}
            aria-label="Next photo"
            className="absolute right-2 z-10 inline-flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-bridal-charcoal/75 text-white backdrop-blur-sm transition-all duration-150 hover:bg-bridal-charcoal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bridal-gold active:scale-[0.96]"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        )}
      </div>

      {total > 1 && (
        <div
          className="mx-auto flex max-w-4xl items-center gap-2 overflow-x-auto pb-1"
          onClick={(e) => e.stopPropagation()}
        >
          {images.map((src, idx) => {
            const active = idx === safeIdx
            return (
              <button
                key={`${src}-${idx}`}
                type="button"
                onClick={() => onSelect(idx)}
                aria-label={`View photo ${idx + 1}`}
                className={`relative h-14 w-20 shrink-0 overflow-hidden rounded-lg transition-all duration-150 ${
                  active ? "ring-2 ring-bridal-gold opacity-100" : "opacity-55 hover:opacity-90"
                }`}
              >
                <Image
                  src={src}
                  alt={`${vendorName} thumbnail ${idx + 1}`}
                  fill
                  sizes="80px"
                  className="object-cover"
                />
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

/**
 * Interactive Hero showcase stage + thumbnail filmstrip.
 * Fills the hero left rail symmetrically with zero orphan whitespace.
 */
export function VendorPhotoShowcase({
  images,
  vendorName,
  fallbackImage,
}: {
  images: string[]
  vendorName: string
  fallbackImage: FallbackImage
}) {
  const validImages = React.useMemo(
    () => (Array.isArray(images) ? images.filter((u) => typeof u === "string" && u.trim().length > 0) : []),
    [images],
  )
  const [activeIdx, setActiveIdx] = React.useState(0)
  const [lightboxOpen, setLightboxOpen] = React.useState(false)

  if (validImages.length === 0) {
    return (
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-bridal-beige bg-bridal-cream shadow-sm">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={fallbackImage.src}
          alt={fallbackImage.alt}
          loading="eager"
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-bridal-charcoal/75 to-transparent p-4">
          <p className="font-bridal text-[12px] text-white/95">
            Photos coming soon — ask {vendorName} to share theirs
          </p>
        </div>
      </div>
    )
  }

  const total = validImages.length
  const currentIdx = Math.min(activeIdx, total - 1)
  const previewThumbs = validImages.slice(0, 4)
  const thumbCols =
    previewThumbs.length === 2
      ? "grid-cols-2"
      : previewThumbs.length === 3
        ? "grid-cols-3"
        : "grid-cols-4"

  return (
    <div>
      <div className="group relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-bridal-beige bg-bridal-cream shadow-sm">
        <button
          type="button"
          onClick={() => setLightboxOpen(true)}
          aria-label={`Open photo gallery for ${vendorName}`}
          className="relative block h-full w-full cursor-pointer text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bridal-gold"
        >
          <Image
            src={validImages[currentIdx]}
            alt={currentIdx === 0 ? vendorName : `${vendorName} — photo ${currentIdx + 1}`}
            fill
            priority
            fetchPriority="high"
            loading="eager"
            sizes="(min-width: 1024px) 58vw, 100vw"
            className="object-cover transition-transform duration-300 group-hover:scale-[1.015]"
          />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-bridal-charcoal/70 via-bridal-charcoal/20 to-transparent px-4 py-3 text-white">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-bridal-charcoal/65 px-3 py-1 font-bridal text-[11.5px] font-medium backdrop-blur-sm">
              <Images className="h-3.5 w-3.5 text-bridal-gold" aria-hidden />
              <span className="tabular-nums">
                {currentIdx + 1} / {total} photos
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1 font-bridal text-[11.5px] font-medium text-bridal-charcoal shadow-sm transition-colors group-hover:bg-white">
              <Expand className="h-3 w-3 text-bridal-gold-dark" aria-hidden />
              <span>View full gallery</span>
            </span>
          </div>
        </button>

        {total > 1 && (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                setActiveIdx((currentIdx - 1 + total) % total)
              }}
              aria-label="Previous photo"
              className="absolute left-3 top-1/2 -translate-y-1/2 inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-bridal-charcoal/65 text-white backdrop-blur-sm transition-all duration-150 hover:bg-bridal-charcoal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bridal-gold active:scale-[0.95] lg:opacity-0 lg:group-hover:opacity-100"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                setActiveIdx((currentIdx + 1) % total)
              }}
              aria-label="Next photo"
              className="absolute right-3 top-1/2 -translate-y-1/2 inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-bridal-charcoal/65 text-white backdrop-blur-sm transition-all duration-150 hover:bg-bridal-charcoal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bridal-gold active:scale-[0.95] lg:opacity-0 lg:group-hover:opacity-100"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </>
        )}
      </div>

      {previewThumbs.length > 1 && (
        <ul className={`mt-3 grid ${thumbCols} gap-2.5`}>
          {previewThumbs.map((src, idx) => {
            const isActive = idx === currentIdx
            const isOverflowTile = idx === previewThumbs.length - 1 && total > previewThumbs.length
            return (
              <li key={`${src}-${idx}`}>
                <button
                  type="button"
                  onClick={() => {
                    if (isOverflowTile) {
                      setActiveIdx(idx)
                      setLightboxOpen(true)
                    } else {
                      setActiveIdx(idx)
                    }
                  }}
                  aria-label={isOverflowTile ? `View all ${total} photos` : `Select photo ${idx + 1}`}
                  className={`group/thumb relative block aspect-[16/10] w-full overflow-hidden rounded-xl border transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bridal-gold active:scale-[0.98] ${
                    isActive
                      ? "border-bridal-gold ring-2 ring-bridal-gold/40 shadow-sm"
                      : "border-bridal-beige hover:border-bridal-gold/65"
                  }`}
                >
                  <Image
                    src={src}
                    alt={`${vendorName} — preview ${idx + 1}`}
                    fill
                    loading="eager"
                    sizes="(min-width: 1024px) 14vw, 25vw"
                    className="object-cover transition-transform duration-200 group-hover/thumb:scale-[1.04]"
                  />
                  {isOverflowTile && (
                    <span className="absolute inset-0 flex items-center justify-center bg-bridal-charcoal/55 font-bridal text-[12px] font-semibold text-white backdrop-blur-[1px] transition-colors group-hover/thumb:bg-bridal-charcoal/65">
                      +{total - previewThumbs.length} more
                    </span>
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {lightboxOpen && (
        <PhotoLightbox
          images={validImages}
          vendorName={vendorName}
          activeIdx={currentIdx}
          onSelect={setActiveIdx}
          onClose={() => setLightboxOpen(false)}
        />
      )}
    </div>
  )
}

/**
 * Adaptive 12-column span calculation so every row of the Gallery grid finishes
 * edge-to-edge flush with zero orphan gaps for counts 5..12.
 */
function mosaicSpanClass(idx: number, total: number): string {
  const mobile =
    total % 2 === 1 && idx === 0
      ? "col-span-2 sm:col-span-2"
      : "col-span-1"

  if (total % 4 === 0) return `${mobile} lg:col-span-3`
  if (total % 3 === 0) return `${mobile} lg:col-span-4`
  if (total === 5) return `${mobile} ${idx < 2 ? "lg:col-span-6" : "lg:col-span-4"}`
  if (total === 7) return `${mobile} ${idx < 3 ? "lg:col-span-4" : "lg:col-span-3"}`
  if (total === 10) return `${mobile} ${idx < 4 ? "lg:col-span-3" : "lg:col-span-4"}`
  if (total === 11) return `${mobile} ${idx < 8 ? "lg:col-span-3" : "lg:col-span-4"}`
  return `${mobile} lg:col-span-3`
}

/** Full-width symmetric photo mosaic with lightbox inspection. */
export function VendorGalleryMosaic({
  images,
  vendorName,
}: {
  images: string[]
  vendorName: string
}) {
  const validImages = React.useMemo(
    () => (Array.isArray(images) ? images.filter((u) => typeof u === "string" && u.trim().length > 0).slice(0, 12) : []),
    [images],
  )
  const [lightboxIdx, setLightboxIdx] = React.useState<number | null>(null)

  if (validImages.length <= 4) return null

  return (
    <section className="border-t border-bridal-beige/70 pt-8">
      <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display italic text-[24px] sm:text-[26px] leading-tight tracking-tight text-bridal-charcoal">
          Gallery
        </h2>
        <button
          type="button"
          onClick={() => setLightboxIdx(0)}
          className="inline-flex items-center gap-1.5 rounded-full border border-bridal-beige bg-bridal-cream/70 px-3 py-1 font-bridal text-[12px] font-medium text-bridal-charcoal transition-all duration-150 hover:border-bridal-gold hover:bg-bridal-ivory focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bridal-gold"
        >
          <Images className="h-3.5 w-3.5 text-bridal-gold-dark" aria-hidden />
          <span>All {validImages.length} photos</span>
        </button>
      </div>

      <ul className="grid grid-cols-2 lg:grid-cols-12 gap-3">
        {validImages.map((src, i) => (
          <li key={`${src}-${i}`} className={mosaicSpanClass(i, validImages.length)}>
            <button
              type="button"
              onClick={() => setLightboxIdx(i)}
              aria-label={`Inspect ${vendorName} gallery photo ${i + 1}`}
              className="group relative block aspect-[4/3] w-full overflow-hidden rounded-xl border border-bridal-beige/80 bg-bridal-cream focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bridal-gold active:scale-[0.99]"
            >
              <Image
                src={src}
                alt={`${vendorName} — gallery ${i + 1}`}
                fill
                loading="eager"
                sizes="(min-width: 1024px) 25vw, 50vw"
                className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
              />
            </button>
          </li>
        ))}
      </ul>

      {lightboxIdx !== null && (
        <PhotoLightbox
          images={validImages}
          vendorName={vendorName}
          activeIdx={lightboxIdx}
          onSelect={setLightboxIdx}
          onClose={() => setLightboxIdx(null)}
        />
      )}
    </section>
  )
}
