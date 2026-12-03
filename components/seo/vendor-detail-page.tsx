import { formatPrice } from "@/lib/pricing/pricing-model";
import { isListingIndexable } from "@/lib/pricing/pricing-validator";
/**
 * Shared L6 leaf detail page — `/{type-plural}/{city-slug}/{name-slug}-{id}`.
 *
 * Each per-vendor-type [vendorSlug] route in
 * `app/(main)/<type-slug>/[city]/[vendorSlug]/page.tsx` is a thin wrapper
 * that delegates here. Behavior:
 *   1. Parse the trailing -{id} from the URL slug.
 *   2. Fetch the vendor by id (ISR-cached 1h).
 *   3. 404 if not found.
 *   4. 301 to the canonical slug if the user typed a stale name-slug.
 *   5. 404 if the vendor's actual city or type doesn't match the URL.
 *   6. Render schema (LocalBusiness or EventVenue), breadcrumbs,
 *      gallery, packages, reviews, contact CTA.
 *
 * Reference: docs/seo/03-url-conventions-LOCKED.md §L6 +
 *            docs/seo/00-master-seo-playbook.md §9 schema.
 */

import { safeJsonLd } from "@/lib/seo/jsonld";
import Image from "next/image"
import { Phone, MessageCircle, MapPin, Car, ExternalLink, Check, ShieldCheck } from "lucide-react"
import Link from "next/link"
import type { Metadata } from "next"
import { notFound, redirect, permanentRedirect } from "next/navigation"
import { VenueSpaceSelector } from "@/components/booking/venue-space-selector"
import { ClaimListingCard } from "@/components/seo/claim-listing-card"
import { fetchVendorHasMultiSpace } from "@/lib/seo/fetch-vendor"
import VendorInquiryCta from "@/components/seo/vendor-inquiry-cta"
import { UnavailableButton, VenueUnavailableNotice } from "@/components/venue/venue-unavailable-notice"
import { readAvailabilityNotice } from "@/lib/plans/venue-availability"
import VendorOfferings from "@/components/seo/vendor-offerings"
import { VendorPhotoShowcase, VendorGalleryMosaic } from "@/components/seo/vendor-gallery-showcase"
import { SeoVendorSecondaryCtas } from "@/components/seo/seo-vendor-secondary-ctas"
import {
  CITIES,
  VENDOR_TYPES,
  SITE_NAME,
  SITE_URL,
  getCity,
  getVendorType,
  getBackendVendorType,
  backendToSeoSlug,
  buildPageMetadata,
  fitVendorTitle,
  vendorLD,
  venueLD,
  reviewLD,
  combineGraph,
  faqLD,
  type VendorTypeSlug,
} from "@/lib/seo"
import {
  fetchVendorByIdStrict,
  parseVendorSlugAndId,
  buildVendorCanonicalPath,
  slugifyName,
  type VendorDetail,
} from "@/lib/seo/fetch-vendor"
import { getVendorGuidance } from "@/lib/seo/vendor-type-guidance"
import { fetchCityVendors } from "@/lib/seo/fetch-vendors"
import { getVendorTypeGuidePillar } from "@/lib/seo/pricing-guide"
import { Breadcrumbs } from "@/components/seo/breadcrumbs"
import { getLocationImagery } from "@/lib/seo/location-imagery"
import { VenueAnswers } from "@/components/seo/venue-answers"
import { resolveAmenityLabels } from "@/lib/amenities"
import { StickyQuoteBar } from "@/components/seo/sticky-quote-bar"
import { cancellationDisplay } from "@/lib/cancellation-policy"

interface PageInput {
  typeSlug: VendorTypeSlug
  citySlug: string
  vendorSlug: string
}

export async function generateVendorDetailMetadata(
  input: PageInput,
): Promise<Metadata> {
  const vt = getVendorType(input.typeSlug)
  const city = getCity(input.citySlug)
  if (!vt || !city) return { title: `Wedding Vendors | ${SITE_NAME}` }

  const { id } = parseVendorSlugAndId(input.vendorSlug)
  if (!id) return { title: `${vt?.plural || "Vendors"} in ${city?.name || "Pakistan"} | ${SITE_NAME}` }

  // Strict: only a definitive 404 yields null. A backend failure throws (Next keeps the last good page / retries), instead
  // of caching a "vendor not found" page for an hour.
  const vendor = await fetchVendorByIdStrict(id)
  if (!vendor) {
    return {
      title: `${vt.plural} in ${city.name} | ${SITE_NAME}`,
      description: `Browse verified ${vt.plural.toLowerCase()} in ${city.name}, Pakistan on ${SITE_NAME}.`,
    }
  }

  let title = `${vendor.name} — ${vt.singular} in ${city.name}`
  let description = `${vendor.name} — ${vt.singular.toLowerCase()} in ${city.name}, Pakistan. Book on ${SITE_NAME}.`


  const priceDisplay = formatPrice(vendor.raw || vendor);
  const indexable = isListingIndexable(vendor.raw || vendor);
  const priceStr = (priceDisplay.metaPrice && priceDisplay.metaPrice !== "Price on request")
    ? priceDisplay.metaPrice
    : "2026 packages & per-head rates";

  let fullTitle = `${vendor.name} ${city.name}: 2026 Rates & Reviews`;

  switch (input.typeSlug) {
    case "wedding-venues":
      fullTitle = `${vendor.name} ${city.name} Booking Price: 2026 Rates & Photos`;
      if (fullTitle.length > 58) {
        fullTitle = `${vendor.name} ${city.name}: 2026 Rates & Photos`;
      }
      const capStr = vendor.raw?.maxCapacity ? ` (${vendor.raw.maxCapacity} guests)` : "";
      description = `Planning your event at ${vendor.name} in ${city.name}? ✅ 2026 per-head rates (${priceStr}) ✅ Hall photos & capacity${capStr}. View menus & book on ${SITE_NAME}!`.slice(0, 155);
      break;
    case "wedding-photographers":
      fullTitle = `${vendor.name} ${city.name}: 2026 Packages & Photos`;
      description = `Book ${vendor.name} in ${city.name}. ✅ 2026 packages (${priceStr}) ✅ Photo & video portfolio ✅ Verified reviews. Check dates & book on ${SITE_NAME}!`.slice(0, 155);
      break;
    case "caterers":
      fullTitle = `${vendor.name} ${city.name}: 2026 Catering Menu & Rates`;
      description = `Book ${vendor.name} in ${city.name}. ✅ 2026 per-head rates (${priceStr}) ✅ Live degh & BBQ menu ✅ One-dish packages. Get instant quotes on ${SITE_NAME}!`.slice(0, 155);
      break;
    case "bridal-makeup-artists":
      fullTitle = `${vendor.name} ${city.name}: 2026 Bridal Makeup Rates`;
      description = `Book ${vendor.name} in ${city.name}. ✅ 2026 bridal packages (${priceStr}) ✅ Real bride looks ✅ Salon address. Book your slot on ${SITE_NAME}!`.slice(0, 155);
      break;
    case "mehndi-artists":
      fullTitle = `${vendor.name} ${city.name}: 2026 Mehndi Rates & Henna`;
      description = `Book ${vendor.name} in ${city.name}. ✅ 2026 bridal mehndi rates (${priceStr}) ✅ Dulhan henna photos ✅ Home service available. Book on ${SITE_NAME}!`.slice(0, 155);
      break;
    case "wedding-decorators":
      fullTitle = `${vendor.name} ${city.name}: 2026 Stage Decor Rates`;
      description = `Book ${vendor.name} in ${city.name}. ✅ 2026 stage decor rates (${priceStr}) ✅ Floral backdrops, walkway & lights. Book on ${SITE_NAME}!`.slice(0, 155);
      break;
    case "bridal-wear":
      fullTitle = `${vendor.name} ${city.name}: 2026 Bridal Lehenga Prices`;
      description = `Explore ${vendor.name} in ${city.name}. ✅ 2026 bridal lehengas & sherwani collection (${priceStr}) ✅ Custom fittings on ${SITE_NAME}!`.slice(0, 155);
      break;
    case "wedding-cars":
      fullTitle = `${vendor.name} ${city.name}: 2026 Wedding Car Rental Rates`;
      description = `Rent wedding cars from ${vendor.name} in ${city.name}. ✅ 2026 rates (${priceStr}) ✅ Audi, Prado & Fortuner with driver on ${SITE_NAME}!`.slice(0, 155);
      break;
    case "wedding-planners":
      fullTitle = `${vendor.name} ${city.name}: 2026 Wedding Planner Rates`;
      description = `Plan your wedding with ${vendor.name} in ${city.name}. ✅ 2026 packages (${priceStr}) ✅ End-to-end event coordination on ${SITE_NAME}!`.slice(0, 155);
      break;
    case "nikah-khwan":
      fullTitle = `${vendor.name} ${city.name}: Registered Nikah Khwan`;
      description = `Book ${vendor.name} in ${city.name}. ✅ Union Council registered Nikah Khwan ✅ NADRA MRC compliance & Nikkahnama signing on ${SITE_NAME}!`.slice(0, 155);
      break;
    case "wedding-stationery":
      fullTitle = `${vendor.name} ${city.name}: 2026 Wedding Card Prices`;
      description = `Order shaadi cards from ${vendor.name} in ${city.name}. ✅ 2026 prices (${priceStr}) ✅ Custom Islamic calligraphy & e-cards on ${SITE_NAME}!`.slice(0, 155);
      break;
    case "wedding-cake-designers":
      fullTitle = `${vendor.name} ${city.name}: 2026 Wedding Cake Prices`;
      description = `Order wedding cakes from ${vendor.name} in ${city.name}. ✅ 2026 multi-tier cake prices (${priceStr}) ✅ Delivery to venue on ${SITE_NAME}!`.slice(0, 155);
      break;
    case "wedding-djs":
      fullTitle = `${vendor.name} ${city.name}: 2026 Wedding Sound & DJ Rates`;
      description = `Book ${vendor.name} in ${city.name}. ✅ 2026 sound & DJ rates (${priceStr}) ✅ Dholki, Mehndi & Qawwali sound systems on ${SITE_NAME}!`.slice(0, 155);
      break;
    case "wedding-generators":
      fullTitle = `${vendor.name} ${city.name}: 2026 Wedding Generator Rates`;
      description = `Rent backup generators from ${vendor.name} in ${city.name}. ✅ 2026 rental rates (${priceStr}) ✅ 50kVA-500kVA silent gensets on ${SITE_NAME}!`.slice(0, 155);
      break;
    case "wedding-mithai":
      fullTitle = `${vendor.name} ${city.name}: 2026 Mithai Box Prices`;
      description = `Order mithai from ${vendor.name} in ${city.name}. ✅ 2026 sweet box prices (${priceStr}) ✅ Custom shaadi packaging. Order on ${SITE_NAME}!`.slice(0, 155);
      break;
    default:
      fullTitle = `${vendor.name} ${city.name}: 2026 Rates & Packages`;
      description = `Planning your wedding with ${vendor.name} in ${city.name}? ✅ 2026 rates (${priceStr}) ✅ Verified portfolio & direct booking on ${SITE_NAME}!`.slice(0, 155);
      break;
  }
  // Keep the vendor's name but never repeat the city, and cut a very long business name cleanly (see fitVendorTitle).
  const nameCity = `${vendor.name} ${city.name}`
  if (fullTitle.startsWith(nameCity)) {
    fullTitle = fitVendorTitle(vendor.name, city.name, fullTitle.slice(nameCity.length))
  }

  return {
    ...buildPageMetadata({
      fullTitle,
      description,
      path: `/${vt.slug}/${city.slug}/${vendor.nameSlug}-${vendor.id}`,
      imageUrl: vendor.imageUrl,
      ogType: "profile",
    }),
    ...(!indexable ? { robots: { index: false, follow: true } } : {}),
  }
}

export async function VendorDetailPage(input: PageInput) {
  const vt = getVendorType(input.typeSlug)
  const city = getCity(input.citySlug)
  if (!vt || !city) {
    permanentRedirect("/wedding-venues")
  }

  const parsed = parseVendorSlugAndId(input.vendorSlug)
  if (!parsed.id) {
    permanentRedirect(`/${vt.slug}/${city.slug}`)
  }

  const vendor = await fetchVendorByIdStrict(parsed.id)
  if (!vendor) {
    // Definitively deleted / unknown vendor ID (the backend answered 404): 301 to the city category hub instead of 404.
    // A backend outage does NOT get here any more: it throws, so a healthy vendor page is never turned into a cached redirect.
    permanentRedirect(`/${vt.slug}/${city.slug}`)
  }
  const priceDisplay = formatPrice(vendor.raw || vendor)

  // Editorial stand-in for a vendor with no photos of their own. Category-
  // matched, never presented as theirs — see the caption on the image itself.
  const imagery = getLocationImagery(vt.slug)
  const fallbackImage = {
    src: imagery.hero ?? "/images/home/cities/lahore.jpg",
    alt: imagery.heroAlt ?? `${vt.singular} in ${city.name}`,
  }

  // Type / city sanity — if vendor category or city was reclassified, 301 redirect
  // to their real canonical profile URL instead of returning 404 to Google
  const actualTypeSlug = (vendor.vendorType && backendToSeoSlug(vendor.vendorType)) || vt.slug
  const actualCitySlug = slugifyName(vendor.city || city.slug)

  if (actualTypeSlug !== vt.slug || (city.slug !== "pakistan" && actualCitySlug !== city.slug)) {
    const targetCity = getCity(actualCitySlug) || city
    permanentRedirect(buildVendorCanonicalPath(actualTypeSlug, targetCity.slug, vendor))
  }

  // Canonicalization — if the user typed a stale slug, 301 to the
  // canonical URL. Compare against the slugified DB name.
  if (parsed.slug !== vendor.nameSlug) {
    permanentRedirect(buildVendorCanonicalPath(vt.slug, city.slug, vendor))
  }

  // Related vendors (same type + city) — internal-link flywheel + crawl depth.
  const expectedBackendType = getBackendVendorType(vt.slug)
  const related = (
    expectedBackendType
      ? await fetchCityVendors({
          city: city.slug,
          vendorType: expectedBackendType,
          limit: 7,
        })
      : []
  )
    .filter((v) => String(v.id) !== String(vendor.id))
    .slice(0, 4)
  const guidePillar = getVendorTypeGuidePillar(vt.slug)
  const otherTypes = VENDOR_TYPES.filter((t) => t.slug !== vt.slug).slice(0, 6)

  // Schema — venues use EventVenue, everything else uses LocalBusiness.
  /**
   * WW-AMENITIES — the vendor's ticked facilities.
   *
   * Reads `amenitiesJson` (canonical, machine keys) FIRST and falls back to the
   * legacy `amenities` label column. Reading only the legacy column would show
   * a vendor fewer facilities than they ticked — measured on production, 3
   * labels against 5 keys on the same row. See lib/amenities.ts.
   */
  const amenityList = resolveAmenityLabels(vendor.raw, vendor.amenities)

  const isVenue = vt.slug === "wedding-venues";
  const venuePhotos = (vendor.images && vendor.images.length > 0)
    ? vendor.images
    : (vendor.imageUrl ? [vendor.imageUrl] : []);

  const ldSchema = isVenue
    ? venueLD({
        id: vendor.id,
        name: vendor.name,
        slug: `${vendor.nameSlug}-${vendor.id}`,
        vendorType: vt.singular,
        vendorTypeSlug: vt.slug,
        description: vendor.description ?? "",
        imageUrl: vendor.imageUrl ?? "",
        citySlug: city.slug,
        cityName: city.name,
        regionName: city.region,
        addressLine: vendor.raw?.address || vendor.raw?.vendor?.officeAddress,
        postalCode: vendor.raw?.postalCode,
        latitude: vendor.raw?.latitude ? Number(vendor.raw.latitude) : undefined,
        longitude: vendor.raw?.longitude ? Number(vendor.raw.longitude) : undefined,
        capacity: vendor.raw?.maxCapacity
          ? { min: vendor.raw?.minCapacity, max: vendor.raw?.maxCapacity }
          : undefined,
        phone: vendor.phone || vendor.raw?.contactPhone,
        email: vendor.email || vendor.raw?.contactEmail,
        websiteUrl: vendor.websiteUrl || vendor.raw?.website || vendor.socialLinks?.instagram || vendor.socialLinks?.facebook,
        priceRange: priceDisplay.metaPrice !== "Price on request"
          ? priceDisplay.metaPrice
          : undefined,
        amenities: amenityList,
        photos: venuePhotos,
        rating:
          vendor.rating > 0 && vendor.reviewCount > 0
            ? { value: vendor.rating, count: vendor.reviewCount }
            : undefined,
      })
    : vendorLD({
        id: vendor.id,
        name: vendor.name,
        slug: `${vendor.nameSlug}-${vendor.id}`,
        vendorType: vt.singular,
        vendorTypeSlug: vt.slug,
        description: vendor.description ?? "",
        imageUrl: vendor.imageUrl ?? "",
        citySlug: city.slug,
        cityName: city.name,
        regionName: city.region,
        addressLine: vendor.raw?.address || vendor.raw?.vendor?.officeAddress,
        postalCode: vendor.raw?.postalCode,
        latitude: vendor.raw?.latitude ? Number(vendor.raw.latitude) : undefined,
        longitude: vendor.raw?.longitude ? Number(vendor.raw.longitude) : undefined,
        phone: vendor.phone || vendor.raw?.contactPhone,
        email: vendor.email || vendor.raw?.contactEmail,
        websiteUrl: vendor.websiteUrl || vendor.raw?.website || vendor.socialLinks?.instagram || vendor.socialLinks?.facebook,
        priceRange: priceDisplay.metaPrice !== "Price on request"
          ? priceDisplay.metaPrice
          : undefined,
        amenities: amenityList,
        photos: venuePhotos,
        rating:
          vendor.rating > 0 && vendor.reviewCount > 0
            ? { value: vendor.rating, count: vendor.reviewCount }
            : undefined,
      });

  const reviewLds = vendor.reviews.slice(0, 5).map((r: any) =>
    reviewLD({
      authorName: r?.author?.fullName ?? r?.authorName ?? "Verified Customer",
      rating: Number(r?.rating ?? 5),
      reviewBody: r?.comment ?? r?.review ?? "",
      datePublished: r?.createdAt ?? r?.datePublished ?? new Date().toISOString(),
      itemReviewedName: vendor.name,
      itemReviewedType: isVenue ? "EventVenue" : "LocalBusiness",
      itemReviewedUrl: `${SITE_URL}/${vt.slug}/${city.slug}/${vendor.nameSlug}-${vendor.id}`,
      itemReviewedImage: vendor.imageUrl,
    }),
  );

  const priceStr = (priceDisplay.metaPrice && priceDisplay.metaPrice !== "Price on request")
    ? priceDisplay.metaPrice
    : "2026 packages & per-head rates";


  // WP29: the policy as the refund engine will apply it (server summary), not only the registration label
  const cancelShown = cancellationDisplay(vendor)
  const venueFaqs = isVenue
    ? [
        {
          question: `What is the 2026 per-head price at ${vendor.name}?`,
          answer: `Per-head rates at ${vendor.name} in ${city.name} start from ${priceStr}. Packages include banquet hall seating, stage decor, ambient lighting, and one-dish or multi-course dinner menus.`,
        },
        {
          question: `What is the guest capacity of ${vendor.name}?`,
          answer: `${vendor.name} can accommodate up to ${vendor.raw?.maxCapacity || "500+"} guests, suitable for intimate Nikkah ceremonies as well as grand Barat and Walima receptions.`,
        },
      ]
    : [
        {
          question: `What are the 2026 packages and rates for ${vendor.name}?`,
          answer: `Packages for ${vendor.name} in ${city.name} start from ${priceStr}. View full service breakdown, photo portfolio, and real couple reviews on ${SITE_NAME}.`,
        },
      ];

  const faqs = [
    ...venueFaqs,
    {
      question: `How do I book ${vendor.name} through Wedding Wala?`,
      answer: `You can check live dates, request a direct quote, or message ${vendor.name} on WhatsApp directly through Wedding Wala with verified price transparency.`,
    },
    {
      question: `Where is ${vendor.name} located?`,
      answer: `${vendor.name} is located in ${city.name}, ${city.region}, Pakistan. Verified location, directions, and hall photos are available on ${SITE_NAME}.`,
    },
  ]

  // Per-type guidance + FAQ (true, keyword-rich) — rendered on the page AND
  // merged into the FAQPage schema. The SERP is feature-sparse in PK wedding
  // search, so structured FAQ + citable content is a cheap, early win.
  const guidance = getVendorGuidance(getBackendVendorType(vt.slug) ?? "")
  const fillCity = (s: string) => s.replace(/\{city\}/g, city.name)
  const allFaqs = guidance
    ? [
        ...faqs,
        ...guidance.faqs.map((f) => ({ question: fillCity(f.q), answer: fillCity(f.a) })),
      ]
    : faqs

  const ld = combineGraph(ldSchema, ...reviewLds, faqLD(allFaqs))

  // Decide server-side (ISR-cached 1h) whether to surface the space selector, and
  // only make the call at all when the feature is on — zero per-visitor cost.
  const hasMultiSpace = await fetchVendorHasMultiSpace(Number(vendor.id))
  // PLANS-SPEC contract 6: set while the venue's plan is paused. Null for every venue that is taking enquiries.
  const availabilityNotice = readAvailabilityNotice(vendor.raw)

  const heroPhotos =
    vendor.images && vendor.images.length > 0
      ? vendor.images
      : vendor.imageUrl
        ? [vendor.imageUrl]
        : []

  const fullAddress = String(vendor.raw?.address || vendor.raw?.vendor?.officeAddress || "").trim()
  const mapsHref = String(vendor.raw?.vendor?.officeGoogleLink || "").trim()
  const parkCap = Number(vendor.raw?.carParkingCapacity) || 0
  const hasParking = parkCap > 0 || vendor.raw?.parking === true
  const igHref = String(vendor.socialLinks?.instagram || "").trim()

  const hasCleanDesc = vendor.description && !/public records|unclaimed/i.test(vendor.description)
  const displayDesc = hasCleanDesc
    ? vendor.description!
    : `${vendor.name} is a premier ${vt.singular.toLowerCase()} in ${city.name}, offering exceptional event spaces and verified wedding packages for Barat, Walima, Mehndi, and intimate family celebrations. Managed with dedicated on-site support, reliable generator backup, and transparent booking management on Wedding Wala.`

  const policyMatch = displayDesc.match(/\n?\s*Venue Policies:\s*\n/i)
  const narrativeDesc = policyMatch && policyMatch.index !== undefined
    ? displayDesc.slice(0, policyMatch.index).trim()
    : displayDesc.trim()
  const policyBullets = policyMatch && policyMatch.index !== undefined
    ? displayDesc
        .slice(policyMatch.index + policyMatch[0].length)
        .split(/\r?\n/)
        .map((line) => line.replace(/^[\s•\-*]+/, "").trim())
        .filter(Boolean)
    : []

  const downPct = Number(vendor.raw?.downPayment) || 0
  const downType = String(vendor.raw?.downPaymentType || "").toLowerCase()
  const depositLabel =
    downPct > 0
      ? downType === "percentage"
        ? `${downPct}% booking advance`
        : `Rs ${Math.round(downPct).toLocaleString("en-PK")} advance`
      : null

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(ld) }}
      />

      <div className="container-responsive py-6 sm:py-10 space-y-10">
        <div>
          <Breadcrumbs
            items={[
              { name: vt.plural, href: `/${vt.slug}` },
              { name: city.name, href: `/${vt.slug}/${city.slug}` },
              {
                name: vendor.name,
                href: `/${vt.slug}/${city.slug}/${vendor.nameSlug}-${vendor.id}`,
              },
            ]}
            className="mb-5"
          />

          {/* Hero: Symmetric 12-column Showcase + Booking Card */}
          <header className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:gap-8 lg:items-start">
            <div className="lg:col-span-7">
              <VendorPhotoShowcase
                images={heroPhotos}
                vendorName={vendor.name}
                fallbackImage={fallbackImage}
              />
            </div>

            <div className="lg:col-span-5 rounded-2xl border border-bridal-beige bg-bridal-ivory/95 p-5 sm:p-6 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-bridal text-[10.5px] font-semibold uppercase tracking-[0.26em] text-bridal-gold-dark">
                  {vt.singular} · {city.name}
                </p>
                {vendor.rating > 0 && (
                  <p className="inline-flex items-center gap-1 rounded-full border border-bridal-beige bg-white px-2.5 py-0.5 font-bridal text-[12px] font-medium text-bridal-charcoal">
                    <span className="text-bridal-gold-dark">★</span>
                    <span>{vendor.rating.toFixed(1)}</span>
                    <span className="text-bridal-text-soft">
                      ({vendor.reviewCount})
                    </span>
                  </p>
                )}
              </div>

              <h1 className="mt-2 font-display italic text-[32px] sm:text-[38px] leading-[1.12] tracking-tight text-bridal-charcoal">
                {vendor.name}
              </h1>

              {/* SEO Master Plan Part 2.2 — Single source of truth price display */}
              <div className="mt-3.5 border-y border-bridal-beige/75 py-3.5">
                <p className="font-bridal text-[17px] sm:text-[18px] font-semibold leading-snug text-bridal-charcoal">
                  {priceDisplay.headline}
                </p>
                {priceDisplay.subtext && (
                  <p className="mt-0.5 font-bridal text-[12.5px] text-bridal-text-soft">
                    {priceDisplay.subtext}
                  </p>
                )}
                {priceDisplay.confirmationNote && (
                  <p className="mt-1.5 flex items-center gap-1.5 font-bridal text-[11.5px] text-bridal-gold-dark">
                    <span className="inline-block h-1.5 w-1.5 rounded-full bg-bridal-gold" />
                    <span>{priceDisplay.confirmationNote}</span>
                  </p>
                )}
              </div>

              {(fullAddress || hasParking || /^https?:\/\//i.test(mapsHref) || /^https?:\/\//i.test(igHref)) && (
                <div className="mt-4 space-y-2 rounded-xl border border-bridal-beige/80 bg-bridal-cream/45 px-3.5 py-3">
                  {fullAddress && (
                    <p className="flex items-start gap-2 font-bridal text-[13px] leading-snug text-bridal-text">
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-bridal-gold-dark" aria-hidden />
                      <span>{fullAddress}</span>
                    </p>
                  )}
                  {(hasParking || /^https?:\/\//i.test(mapsHref) || /^https?:\/\//i.test(igHref)) && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {hasParking && (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-bridal-beige bg-white px-2.5 py-1 font-bridal text-[11.5px] text-bridal-charcoal">
                          <Car className="h-3.5 w-3.5 text-bridal-gold-dark" aria-hidden />
                          <span>{parkCap > 0 ? `${parkCap.toLocaleString("en-PK")}-car parking` : "Parking available"}</span>
                        </span>
                      )}
                      {/^https?:\/\//i.test(mapsHref) && (
                        <a
                          href={mapsHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-full border border-bridal-gold/40 bg-white px-2.5 py-1 font-bridal text-[11.5px] font-medium text-bridal-gold-dark transition-all duration-150 hover:border-bridal-gold hover:bg-bridal-cream"
                        >
                          <ExternalLink className="h-3 w-3" aria-hidden />
                          <span>Google Maps Directions</span>
                        </a>
                      )}
                      {/^https?:\/\//i.test(igHref) && (
                        <a
                          href={igHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-full border border-bridal-beige bg-white px-2.5 py-1 font-bridal text-[11.5px] text-bridal-charcoal transition-all duration-150 hover:border-bridal-gold"
                        >
                          <ExternalLink className="h-3 w-3 text-bridal-gold-dark" aria-hidden />
                          <span>Instagram</span>
                        </a>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* WW-TEST-CASES 2.23 — the key answers that decide candidacy */}
              <div className="mt-1">
                <VenueAnswers raw={vendor.raw} />
              </div>

              {/* A venue whose plan is paused (PLANS-SPEC contract 6) */}
              {availabilityNotice && <VenueUnavailableNotice text={availabilityNotice.text} className="mt-4" />}

              <div className="mt-5 space-y-2.5">
                {availabilityNotice ? (
                  <div className="flex flex-wrap gap-2">
                    <UnavailableButton label={priceDisplay.primaryAmount ? "Check availability" : "Ask for a price"} />
                    <UnavailableButton label="Ask a question" />
                    <UnavailableButton label="Request a quote" />
                  </div>
                ) : (
                  <>
                    <Link
                      href={`/${vendor.id}/booking`}
                      className="inline-flex w-full items-center justify-center rounded-full bg-bridal-gold px-5 py-3 font-bridal text-[13.5px] font-semibold text-white shadow-sm transition-all duration-150 hover:bg-bridal-gold-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bridal-gold active:scale-[0.98]"
                    >
                      {priceDisplay.primaryAmount ? "Check availability" : "Ask for a price"}
                    </Link>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <a
                        href="tel:03274811220"
                        className="inline-flex items-center justify-center gap-1.5 rounded-full bg-emerald-800 px-3.5 py-2.5 font-bridal text-[12.5px] font-semibold text-white shadow-sm transition-all duration-150 hover:bg-emerald-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 active:scale-[0.98]"
                      >
                        <Phone className="h-3.5 w-3.5 shrink-0" />
                        <span>Call 0327-4811220</span>
                      </a>
                      <a
                        href={`https://wa.me/923274811220?text=${encodeURIComponent(`Hi Wedding Wala, I am interested in booking ${vendor.name} in ${city.name}. Can you share pricing and date availability?`)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-1.5 rounded-full bg-emerald-700 px-3.5 py-2.5 font-bridal text-[12.5px] font-semibold text-white shadow-sm transition-all duration-150 hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 active:scale-[0.98]"
                      >
                        <MessageCircle className="h-3.5 w-3.5 shrink-0" />
                        <span>WhatsApp Booking Desk</span>
                      </a>
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 pt-0.5">
                      <VendorInquiryCta
                        businessId={vendor.id}
                        vendorName={vendor.name}
                        className="w-full px-3 py-2 text-[12px] font-medium bg-white hover:bg-bridal-cream whitespace-nowrap"
                      />
                      <SeoVendorSecondaryCtas
                        businessId={vendor.id}
                        vendorName={vendor.name}
                        vendorType={vendor.vendorType}
                        compact
                      />
                    </div>
                  </>
                )}
              </div>
            </div>
          </header>
        </div>

        {/* Overview, Policies, What's Included & Cost Planning */}
        <section className="grid grid-cols-1 gap-6 border-t border-bridal-beige/70 pt-8 lg:grid-cols-12 lg:items-stretch">
          <div className="flex flex-col justify-between rounded-2xl border border-bridal-beige bg-bridal-ivory/75 p-5 sm:p-6 lg:col-span-7">
            <div>
              <h2 className="font-display italic text-[22px] sm:text-[24px] leading-tight tracking-tight text-bridal-charcoal">
                About {vendor.name}
              </h2>
              <p className="mt-3 whitespace-pre-line font-bridal text-[14.5px] leading-relaxed text-bridal-text">
                {narrativeDesc}
              </p>
            </div>

            {policyBullets.length > 0 && (
              <div className="mt-5 border-t border-bridal-beige/80 pt-4">
                <p className="font-bridal text-[10.5px] font-semibold uppercase tracking-[0.2em] text-bridal-gold-dark">
                  Venue Policies &amp; House Rules
                </p>
                <ul className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {policyBullets.map((rule, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2.5 rounded-xl border border-bridal-beige/75 bg-white/85 px-3.5 py-2.5 font-bridal text-[13px] leading-snug text-bridal-charcoal"
                    >
                      <span aria-hidden className="mt-[6px] h-1.5 w-1.5 shrink-0 rounded-full bg-bridal-gold" />
                      <span>{rule}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="flex flex-col justify-between gap-5 rounded-2xl border border-bridal-beige bg-bridal-cream/60 p-5 sm:p-6 lg:col-span-5">
            <div className="space-y-4">
              {amenityList.length > 0 && (
                <div>
                  <h2 className="font-display italic text-[22px] sm:text-[24px] leading-tight tracking-tight text-bridal-charcoal">
                    What&rsquo;s included
                  </h2>
                  <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {amenityList.map((a) => (
                      <li
                        key={a}
                        className="flex items-center gap-2 rounded-xl border border-bridal-beige/80 bg-white/90 px-3 py-2 font-bridal text-[13px] font-medium text-bridal-charcoal"
                      >
                        <Check className="h-3.5 w-3.5 shrink-0 text-bridal-gold-dark" aria-hidden />
                        <span className="truncate">{a}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {(cancelShown || depositLabel) && (
                <div className={amenityList.length > 0 ? "border-t border-bridal-beige/80 pt-4" : ""}>
                  <p className="font-bridal text-[10.5px] font-semibold uppercase tracking-[0.2em] text-bridal-gold-dark">
                    Booking &amp; Cancellation Terms
                  </p>
                  <div className="mt-2.5 space-y-2 rounded-xl border border-bridal-beige/75 bg-white/85 px-3.5 py-3">
                    {cancelShown && (
                      <div className="flex items-start gap-2 font-bridal text-[13px] text-bridal-charcoal">
                        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-bridal-gold-dark" aria-hidden />
                        <div>
                          <p className="font-medium leading-snug">Cancellation · {cancelShown.headline}</p>
                          {cancelShown.detail && (
                            <p className="mt-0.5 text-[12px] text-bridal-text-soft">{cancelShown.detail}</p>
                          )}
                        </div>
                      </div>
                    )}
                    {depositLabel && (
                      <p className="flex items-center gap-2 font-bridal text-[13px] text-bridal-charcoal">
                        <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full bg-bridal-gold" />
                        <span>Deposit to confirm date: <strong className="font-semibold">{depositLabel}</strong></span>
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Interactive Planning Tool Bridge for Vendor Intent */}
            <div className="mt-auto rounded-xl border border-bridal-gold/35 bg-white/95 p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
              <div className="flex items-start gap-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-bridal-cream text-lg">
                  {isVenue ? "🏛️" : vt.slug === "caterers" ? "🍲" : vt.slug === "nikah-khwan" ? "📜" : "💍"}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-bridal text-[10.5px] font-semibold uppercase tracking-[0.16em] text-bridal-gold-dark">
                    {isVenue
                      ? "Marquee Hidden Charges & AC Cost"
                      : vt.slug === "caterers"
                        ? "Degh & Catering Portion Calculator"
                        : vt.slug === "nikah-khwan"
                          ? "Nikkah Nama & Legal Clauses"
                          : "Free Pakistani Wedding Planning Tools"}
                  </p>
                  <p className="mt-1 font-bridal text-[13px] leading-relaxed text-bridal-text">
                    {isVenue ? (
                      <>
                        Calculate generator diesel fuel, AC surcharge &amp; PRA/SRB tax estimates for {vendor.name} with our{" "}
                        <Link
                          href="/planning-tools/marquee-hidden-cost-calculator-pakistan"
                          className="font-semibold text-bridal-gold-dark underline hover:text-bridal-charcoal"
                        >
                          Marquee Cost Calculator
                        </Link>
                        .
                      </>
                    ) : vt.slug === "caterers" ? (
                      <>
                        Calculate exact 12kg deghs of Biryani &amp; Qorma for your guest count with our{" "}
                        <Link
                          href="/planning-tools/degh-catering-calculator-pakistan"
                          className="font-semibold text-bridal-gold-dark underline hover:text-bridal-charcoal"
                        >
                          Degh Catering Calculator
                        </Link>
                        .
                      </>
                    ) : vt.slug === "nikah-khwan" ? (
                      <>
                        Review Column 18 right of divorce &amp; NADRA MRC registration requirements with our{" "}
                        <Link
                          href="/planning-tools/nikkah-nama-clauses-nadra-checklist-pakistan"
                          className="font-semibold text-bridal-gold-dark underline hover:text-bridal-charcoal"
                        >
                          Nikkah Nama Checklist
                        </Link>
                        .
                      </>
                    ) : (
                      <>
                        Plan your entire shaadi budget in PKR and track vendor allocations with our{" "}
                        <Link
                          href="/planning-tools/budget"
                          className="font-semibold text-bridal-gold-dark underline hover:text-bridal-charcoal"
                        >
                          Wedding Budget Calculator
                        </Link>
                        .
                      </>
                    )}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Zero-orphan full-width Gallery */}
        <VendorGalleryMosaic images={heroPhotos} vendorName={vendor.name} />

        {/* WW-CLAIM — unclaimed imports */}
        {vendor.claimable && (
          <ClaimListingCard businessId={Number(vendor.id)} businessName={vendor.name} />
        )}

        {/* WW-MEDIA — walkthrough clips */}
        {vendor.videos?.length > 0 && (
          <section className="border-t border-bridal-beige/70 pt-8">
            <h2 className="font-display italic text-[24px] sm:text-[26px] leading-tight tracking-tight text-bridal-charcoal mb-5">
              Videos
            </h2>
            <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {vendor.videos.slice(0, 6).map((src, i) => (
                <li key={i} className="overflow-hidden rounded-2xl border border-bridal-beige bg-black">
                  <video
                    src={src}
                    controls
                    preload="metadata"
                    playsInline
                    className="aspect-video w-full object-cover"
                    aria-label={`${vendor.name} — video ${i + 1}`}
                  />
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* WW-OFFERINGS — full-width packages & menus */}
        <VendorOfferings
          packages={vendor.packages}
          menus={vendor.menus}
          city={vendor.city ?? null}
          businessId={Number(vendor.id) || null}
        />

        {/* Hierarchical spaces (Hall->Floor->Partition) */}
        {hasMultiSpace && (
          <div className="border-t border-bridal-beige/70 pt-8">
            <VenueSpaceSelector businessId={Number(vendor.id)} hasMultiSpace />
          </div>
        )}

        {/* Reviews */}
        {vendor.reviews.length > 0 && (
          <section className="border-t border-bridal-beige/70 pt-8">
            <h2 className="font-display italic text-[24px] sm:text-[26px] leading-tight tracking-tight text-bridal-charcoal mb-5">
              Reviews ({vendor.reviewCount})
            </h2>
            <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {vendor.reviews.slice(0, 6).map((r: any, i: number) => (
                <li
                  key={r.id ?? i}
                  className="rounded-2xl border border-bridal-beige bg-bridal-ivory/80 p-5"
                >
                  <div className="flex items-center justify-between gap-3">
                    <p className="font-display italic text-[16px] text-bridal-charcoal">
                      {r?.author?.fullName ?? r?.authorName ?? "Customer"}
                    </p>
                    <span className="rounded-full border border-bridal-beige bg-white px-2.5 py-0.5 font-bridal text-[12px] font-medium text-bridal-charcoal">
                      ★ {Number(r?.rating ?? 5).toFixed(1)}
                    </span>
                  </div>
                  {r?.comment && (
                    <p className="mt-2.5 font-bridal text-[14px] text-bridal-text leading-relaxed">
                      {r.comment}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Category guidance — balanced 12-column grid */}
        {guidance && (
          <section className="grid grid-cols-1 gap-6 border-t border-bridal-beige/70 pt-8 lg:grid-cols-12 lg:items-stretch">
            <div className="flex flex-col justify-between space-y-5 lg:col-span-7">
              <div className="space-y-3">
                <h2 className="font-display italic text-[24px] sm:text-[26px] leading-tight tracking-tight text-bridal-charcoal">
                  Booking a {vt.singular.toLowerCase()} in {city.name}
                </h2>
                <p className="font-bridal text-[14.5px] text-bridal-text leading-relaxed">
                  {fillCity(guidance.intro)}
                </p>
              </div>

              <div className="rounded-2xl border border-bridal-beige bg-bridal-cream/60 p-5 space-y-3">
                <p className="font-bridal text-[10.5px] uppercase tracking-[0.2em] font-semibold text-bridal-gold-dark">
                  Important Guidelines for {city.name} Weddings
                </p>
                <div className="grid gap-3 sm:grid-cols-2 pt-1">
                  <div className="rounded-xl border border-bridal-beige/80 bg-white/85 p-3.5">
                    <p className="font-bridal text-[12.5px] font-semibold text-bridal-charcoal">
                      🕒 Closing Curfew &amp; Timings
                    </p>
                    <p className="mt-1 font-bridal text-[12px] text-bridal-text-soft leading-normal">
                      Venues in {city.name} adhere strictly to official 10:00 PM closing laws. Schedule stage entries and dinner buffet early to ensure a relaxed celebration.
                    </p>
                  </div>
                  <div className="rounded-xl border border-bridal-beige/80 bg-white/85 p-3.5">
                    <p className="font-bridal text-[12.5px] font-semibold text-bridal-charcoal">
                      ⚡ Generator &amp; AC Backup
                    </p>
                    <p className="mt-1 font-bridal text-[12px] text-bridal-text-soft leading-normal">
                      Confirm diesel generator fuel arrangements (typically PKR 6,000–12,000/hr) and ensure seamless AC load capacity throughout the function.
                    </p>
                  </div>
                  <div className="rounded-xl border border-bridal-beige/80 bg-white/85 p-3.5">
                    <p className="font-bridal text-[12.5px] font-semibold text-bridal-charcoal">
                      🍲 One-Dish Rule Compliance
                    </p>
                    <p className="mt-1 font-bridal text-[12px] text-bridal-text-soft leading-normal">
                      Verify that your menu complies with provincial One-Dish standards (1 meat item + 1 sweet) to avoid municipal inspection penalties.
                    </p>
                  </div>
                  <div className="rounded-xl border border-bridal-beige/80 bg-white/85 p-3.5">
                    <p className="font-bridal text-[12.5px] font-semibold text-bridal-charcoal">
                      🛡️ Dedicated Booking Manager
                    </p>
                    <p className="mt-1 font-bridal text-[12px] text-bridal-text-soft leading-normal">
                      Need immediate help booking {vendor.name}? Call our concierge desk directly at <strong className="text-bridal-charcoal">0327-4811220</strong> for instant date checks.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-col justify-between rounded-2xl border border-bridal-beige bg-bridal-cream/45 p-5 sm:p-6 lg:col-span-5">
              <div>
                <p className="font-bridal text-[11px] uppercase tracking-[0.22em] font-semibold text-bridal-gold-dark mb-4">
                  What to ask {vendor.name}
                </p>
                <ul className="space-y-3">
                  {guidance.ask.map((a, i) => (
                    <li
                      key={i}
                      className="rounded-xl border border-bridal-beige/70 bg-white/80 px-4 py-3 font-bridal text-[13.5px] text-bridal-text leading-relaxed"
                    >
                      {fillCity(a)}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        )}

        {/* FAQ — balanced card grid with flush final row */}
        <section className="border-t border-bridal-beige/70 pt-8">
          <h2 className="font-display italic text-[24px] sm:text-[26px] leading-tight tracking-tight text-bridal-charcoal mb-5">
            Frequently asked questions
          </h2>
          <dl className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {allFaqs.map((f, idx) => {
              const spanFull = allFaqs.length % 2 === 1 && idx === allFaqs.length - 1
              return (
                <div
                  key={f.question}
                  className={`rounded-2xl border border-bridal-beige/85 bg-bridal-ivory/65 p-5 ${spanFull ? "lg:col-span-2" : ""}`}
                >
                  <dt className="font-bridal text-[15px] font-semibold leading-snug text-bridal-charcoal">
                    {f.question}
                  </dt>
                  <dd className="mt-2 font-bridal text-[14px] text-bridal-text leading-relaxed">
                    {f.answer}
                  </dd>
                </div>
              )
            })}
          </dl>

          {guidePillar && (
            <p className="mt-5 font-bridal text-[14px] text-bridal-text">
              Planning ahead?{" "}
              <Link
                href={guidePillar.href}
                className="font-semibold text-bridal-gold-dark underline-offset-4 hover:underline"
              >
                {guidePillar.label} →
              </Link>
            </p>
          )}
        </section>

        {/* Related vendors — zero empty beige boxes */}
        {related.length > 0 && (
          <section className="border-t border-bridal-beige/70 pt-8">
            <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-display italic text-[24px] sm:text-[26px] leading-tight tracking-tight text-bridal-charcoal">
                More {vt.plural.toLowerCase()} in {city.name}
              </h2>
              <Link
                href={`/${vt.slug}/${city.slug}`}
                className="font-bridal text-[13px] font-medium text-bridal-gold-dark hover:underline"
              >
                View all in {city.name} →
              </Link>
            </div>
            <ul className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              {related.map((v) => (
                <li key={v.id}>
                  <Link
                    href={v.href ?? "#"}
                    className="group flex h-full flex-col overflow-hidden rounded-2xl border border-bridal-beige bg-bridal-ivory/80 transition-all duration-150 hover:border-bridal-gold hover:shadow-sm"
                  >
                    <div className="relative aspect-[4/3] overflow-hidden bg-bridal-cream">
                      {v.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={v.imageUrl}
                          alt={v.name}
                          loading="eager"
                          decoding="async"
                          className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                        />
                      ) : (
                        <>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={fallbackImage.src}
                            alt={`${v.name} — ${vt.singular} in ${city.name}`}
                            loading="eager"
                            decoding="async"
                            className="absolute inset-0 h-full w-full object-cover opacity-85 transition-transform duration-500 group-hover:scale-105"
                          />
                          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-bridal-charcoal/70 to-transparent px-3 py-2">
                            <span className="font-bridal text-[11px] text-white/90">
                              Photos on enquiry
                            </span>
                          </div>
                        </>
                      )}
                    </div>
                    <div className="flex flex-1 flex-col justify-between p-3.5">
                      <p className="font-display italic text-[16px] leading-snug text-bridal-charcoal transition-colors group-hover:text-bridal-gold-dark line-clamp-1">
                        {v.name}
                      </p>
                      <p className="mt-1 font-bridal text-[12px] text-bridal-text-soft">
                        {v.rating > 0 ? `★ ${v.rating.toFixed(1)} (${v.reviewCount})` : city.name}
                      </p>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Other vendor types in this city */}
        <section className="border-t border-bridal-beige/70 pt-8 pb-4">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="font-display italic text-[20px] leading-tight text-bridal-charcoal">
              Other wedding vendors in {city.name}
            </h2>
            <Link
              href={`/${vt.slug}/${city.slug}`}
              className="font-bridal text-[13.5px] font-medium text-bridal-gold-dark hover:underline"
            >
              ← Browse more {vt.plural.toLowerCase()} in {city.name}
            </Link>
          </div>
          <ul className="mt-4 flex flex-wrap gap-2">
            {otherTypes.map((t) => (
              <li key={t.slug}>
                <Link
                  href={`/${t.slug}/${city.slug}`}
                  className="inline-block rounded-full border border-bridal-beige bg-white/80 px-3.5 py-1.5 font-bridal text-[13px] text-bridal-text-soft transition-all duration-150 hover:border-bridal-gold hover:text-bridal-charcoal"
                >
                  {t.plural}
                </Link>
              </li>
            ))}
          </ul>
        </section>

        {/* WW-TEST-CASES 2.24 — sticky quote bar */}
        {!availabilityNotice && (
          <StickyQuoteBar
            raw={vendor.raw}
            vendorId={vendor.id}
            ctaLabel={priceDisplay.primaryAmount ? "Check availability" : "Ask for a price"}
          />
        )}
      </div>
    </>
  )
}
