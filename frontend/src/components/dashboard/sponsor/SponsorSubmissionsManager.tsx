"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LuGift, LuMegaphone, LuMessageSquare, LuPencil, LuPlus, LuTrash2 } from "react-icons/lu";
import { appealSponsorItemAction } from "@/app/actions/sponsorDeals";
import {
  createSponsorGiveawayAction,
  createSponsorOfferAction,
  deleteSponsorGiveawayAction,
  deleteSponsorOfferAction,
  updateSponsorGiveawayAction,
  updateSponsorOfferAction,
} from "@/app/actions/groupOps";
import type { ApiSponsorGiveaway, ApiSponsorOffer, SponsorSubmissionStatus } from "@/lib/api";
import { Badge, Button, Field, Modal, Notice, Select, TextInput, Textarea, type BadgeTone } from "@/components/ui";

const OFFER_CATEGORIES = [
  "Hydration & Nutrition",
  "Gear & Merchandise",
  "On-Course Activation",
  "Cash / Title Support",
  "Media & Digital",
  "Recovery & Medical",
  "Custom Offer",
  "Others",
] as const;

const GIVEAWAY_CHANNELS = [
  { value: "KIT_BAG", label: "Runner Kit Bag Insert" },
  { value: "PODIUM_PRIZE", label: "Winner / Podium Prize" },
  { value: "EXPO_SAMPLE", label: "Expo Booth Sampling" },
  { value: "LUCKY_DRAW", label: "Lucky Draw / Raffle" },
  { value: "DIGITAL_PERK", label: "Digital Perk / Coupon Code" },
  { value: "OTHER", label: "Others" },
] as const;

const STATUS_BADGE: Record<SponsorSubmissionStatus, { label: string; tone: BadgeTone }> = {
  PENDING: { label: "Pending Review", tone: "warning" },
  IN_DISCUSSION: { label: "In Discussion", tone: "brand" },
  APPROVED: { label: "Approved", tone: "success" },
  REJECTED: { label: "Rejected", tone: "error" },
};

/** What asking the organisers means for an item in this status. */
function appealLabel(status: string) {
  return status === "REJECTED" ? "Appeal decision" : status === "APPROVED" ? "Ask for a change" : "Ask the organisers";
}

function channelLabel(value: string) {
  return GIVEAWAY_CHANNELS.find((c) => c.value === value)?.label ?? value;
}

export function SponsorSubmissionsManager({
  initialOffers,
  initialGiveaways,
}: {
  initialOffers: ApiSponsorOffer[];
  initialGiveaways: ApiSponsorGiveaway[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [tab, setTab] = useState<"offers" | "giveaways">("offers");
  const [appeal, setAppeal] = useState<{ kind: "offer" | "giveaway"; id: string; title: string; status: string } | null>(null);
  const [appealText, setAppealText] = useState("");
  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  // Offer Modal State
  const [offerModalOpen, setOfferModalOpen] = useState(false);
  const [editingOffer, setEditingOffer] = useState<ApiSponsorOffer | null>(null);
  const [offerTitle, setOfferTitle] = useState("");
  const [offerCategory, setOfferCategory] = useState<string>(OFFER_CATEGORIES[0]);
  const [offerCategoryOther, setOfferCategoryOther] = useState("");
  const [offerValue, setOfferValue] = useState("");
  const [offerDesc, setOfferDesc] = useState("");

  // Giveaway Modal State
  const [giveawayModalOpen, setGiveawayModalOpen] = useState(false);
  const [editingGiveaway, setEditingGiveaway] = useState<ApiSponsorGiveaway | null>(null);
  const [gTitle, setGTitle] = useState("");
  const [gChannel, setGChannel] = useState<string>("KIT_BAG");
  const [gChannelOther, setGChannelOther] = useState("");
  const [gQuantity, setGQuantity] = useState("");
  const [gAudience, setGAudience] = useState("");
  const [gCode, setGCode] = useState("");
  const [gDesc, setGDesc] = useState("");

  function openNewOffer() {
    setEditingOffer(null);
    setOfferTitle("");
    setOfferCategory(OFFER_CATEGORIES[0]);
    setOfferCategoryOther("");
    setOfferValue("");
    setOfferDesc("");
    setFeedback(null);
    setOfferModalOpen(true);
  }

  function openEditOffer(offer: ApiSponsorOffer) {
    setEditingOffer(offer);
    setOfferTitle(offer.title);
    const isPreset = (OFFER_CATEGORIES as readonly string[]).includes(offer.offerCategory);
    setOfferCategory(isPreset ? offer.offerCategory : "Others");
    setOfferCategoryOther(isPreset ? "" : offer.offerCategory);
    setOfferValue(offer.estimatedValue ?? "");
    setOfferDesc(offer.description);
    setFeedback(null);
    setOfferModalOpen(true);
  }

  function submitOffer(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const resolvedCategory =
        offerCategory === "Others" && offerCategoryOther.trim() ? offerCategoryOther.trim() : offerCategory;
      const payload = {
        title: offerTitle,
        offerCategory: resolvedCategory,
        description: offerDesc,
        estimatedValue: offerValue || undefined,
      };
      const res = editingOffer
        ? await updateSponsorOfferAction(editingOffer.id, payload)
        : await createSponsorOfferAction(payload);

      if (!res.success) {
        setFeedback({ tone: "error", text: res.error ?? "Could not save offer." });
        return;
      }
      setOfferModalOpen(false);
      setFeedback({
        tone: "success",
        text: editingOffer ? "Offer updated and sent for Admin review." : "Offer appeal submitted to Admin.",
      });
      router.refresh();
    });
  }

  function submitAppeal() {
    if (!appeal) return;
    const text = appealText.trim();
    if (text.length < 5) {
      setFeedback({ tone: "error", text: "Write a few words for the organisers." });
      return;
    }
    const target = appeal;
    setFeedback(null);
    startTransition(async () => {
      const res = await appealSponsorItemAction(target.kind, target.id, text);
      setAppeal(null);
      setAppealText("");
      if (!res.success) {
        setFeedback({ tone: "error", text: res.error ?? "Could not send your request." });
        return;
      }
      setFeedback({
        tone: "success",
        text: res.data?.reopened
          ? `"${target.title}" is back with the organisers for review. They have been told why.`
          : `Sent to the organisers. Their reply will appear in Deal & Messages.`,
      });
      router.refresh();
    });
  }

  function handleDeleteOffer(offer: ApiSponsorOffer) {
    if (!window.confirm(`Delete offer "${offer.title}"?`)) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await deleteSponsorOfferAction(offer.id);
      if (!res.success) {
        setFeedback({ tone: "error", text: res.error ?? "Could not delete offer." });
        return;
      }
      setFeedback({ tone: "success", text: `Deleted offer "${offer.title}".` });
      router.refresh();
    });
  }

  function openNewGiveaway() {
    setEditingGiveaway(null);
    setGTitle("");
    setGChannel("KIT_BAG");
    setGChannelOther("");
    setGQuantity("");
    setGAudience("");
    setGCode("");
    setGDesc("");
    setFeedback(null);
    setGiveawayModalOpen(true);
  }

  function openEditGiveaway(g: ApiSponsorGiveaway) {
    setEditingGiveaway(g);
    setGTitle(g.title);
    const isPreset = GIVEAWAY_CHANNELS.some((c) => c.value === g.distributionChannel);
    setGChannel(isPreset ? g.distributionChannel : "OTHER");
    setGChannelOther(isPreset ? "" : g.distributionChannel);
    setGQuantity(g.quantity);
    setGAudience(g.targetAudience ?? "");
    setGCode(g.couponCode ?? "");
    setGDesc(g.description);
    setFeedback(null);
    setGiveawayModalOpen(true);
  }

  function submitGiveaway(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const resolvedChannel = gChannel === "OTHER" && gChannelOther.trim() ? gChannelOther.trim() : gChannel;
      const payload = {
        title: gTitle,
        distributionChannel: resolvedChannel,
        quantity: gQuantity,
        targetAudience: gAudience || undefined,
        couponCode: gCode || undefined,
        description: gDesc,
      };
      const res = editingGiveaway
        ? await updateSponsorGiveawayAction(editingGiveaway.id, payload)
        : await createSponsorGiveawayAction(payload);

      if (!res.success) {
        setFeedback({ tone: "error", text: res.error ?? "Could not save giveaway." });
        return;
      }
      setGiveawayModalOpen(false);
      setFeedback({
        tone: "success",
        text: editingGiveaway ? "Giveaway updated and sent for Admin approval." : "Giveaway submitted for Admin approval.",
      });
      router.refresh();
    });
  }

  function handleToggleGiveawayActive(g: ApiSponsorGiveaway) {
    setFeedback(null);
    startTransition(async () => {
      const res = await updateSponsorGiveawayAction(g.id, { isActive: !g.isActive });
      if (!res.success) {
        setFeedback({ tone: "error", text: res.error ?? "Could not update status." });
        return;
      }
      setFeedback({ tone: "success", text: `"${g.title}" marked ${!g.isActive ? "active" : "paused"}.` });
      router.refresh();
    });
  }

  function handleDeleteGiveaway(g: ApiSponsorGiveaway) {
    if (!window.confirm(`Delete giveaway "${g.title}"?`)) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await deleteSponsorGiveawayAction(g.id);
      if (!res.success) {
        setFeedback({ tone: "error", text: res.error ?? "Could not delete giveaway." });
        return;
      }
      setFeedback({ tone: "success", text: `Deleted giveaway "${g.title}".` });
      router.refresh();
    });
  }

  return (
    <div className="space-y-5">
      {feedback && (
        <Notice tone={feedback.tone === "success" ? "success" : "error"} title={feedback.tone === "success" ? "Updated" : "Action failed"}>
          {feedback.text}
        </Notice>
      )}

      {/* Tabs + Create Action */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-charcoal-200 pb-3">
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant={tab === "offers" ? "primary" : "secondary"}
            icon={LuMegaphone}
            onClick={() => setTab("offers")}
          >
            Offers &amp; Appeals ({initialOffers.length})
          </Button>
          <Button
            type="button"
            size="sm"
            variant={tab === "giveaways" ? "primary" : "secondary"}
            icon={LuGift}
            onClick={() => setTab("giveaways")}
          >
            Giveaways &amp; Perks ({initialGiveaways.length})
          </Button>
        </div>

        {tab === "offers" ? (
          <Button type="button" size="sm" variant="primary" icon={LuPlus} onClick={openNewOffer}>
            New Offer / Appeal
          </Button>
        ) : (
          <Button type="button" size="sm" variant="primary" icon={LuPlus} onClick={openNewGiveaway}>
            New Giveaway
          </Button>
        )}
      </div>

      {/* Offers List */}
      {tab === "offers" && (
        <div className="space-y-3">
          {initialOffers.length === 0 ? (
            <div className="rounded-card border border-dashed border-charcoal-300 bg-surface-soft p-6 text-center text-sm text-charcoal-600">
              No offers submitted yet. Click <strong>New Offer / Appeal</strong> to propose what your brand would like to offer for Rajgir Marathon 2027.
            </div>
          ) : (
            initialOffers.map((offer) => {
              const badge = STATUS_BADGE[offer.status] ?? { label: offer.status, tone: "neutral" as BadgeTone };
              const locked = offer.status === "APPROVED";
              return (
                <div key={offer.id} className="rounded-card border border-charcoal-200 bg-white p-4 sm:p-5 shadow-2xs space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-barlow text-lg font-bold text-charcoal-900">{offer.title}</h3>
                        <Badge tone={badge.tone}>{badge.label}</Badge>
                        <Badge tone="neutral">{offer.offerCategory}</Badge>
                      </div>
                      {offer.estimatedValue && (
                        <p className="text-xs font-medium text-charcoal-600">Estimated Value / Volume: {offer.estimatedValue}</p>
                      )}
                    </div>

                    {!locked && (
                      <div className="flex flex-wrap gap-2">
                        <Button type="button" size="sm" variant="secondary" icon={LuPencil} disabled={pending} onClick={() => openEditOffer(offer)}>
                          Edit
                        </Button>
                        <Button type="button" size="sm" variant="secondary" icon={LuTrash2} disabled={pending} onClick={() => handleDeleteOffer(offer)}>
                          Delete
                        </Button>
                      </div>
                    )}
                  </div>

                  <p className="text-sm text-charcoal-700 whitespace-pre-line">{offer.description}</p>

                  {offer.adminNote && (
                    <div className="rounded-btn border border-charcoal-200 bg-surface-soft px-3 py-2 text-xs text-charcoal-700">
                      <span className="font-semibold text-charcoal-900">Admin Note:</span> {offer.adminNote}
                    </div>
                  )}
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      size="sm"
                      variant="tertiary"
                      icon={LuMessageSquare}
                      disabled={pending}
                      onClick={() => (setAppealText(""), setAppeal({ kind: "offer", id: offer.id, title: offer.title, status: offer.status }))}
                    >
                      {appealLabel(offer.status)}
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Giveaways List */}
      {tab === "giveaways" && (
        <div className="space-y-3">
          {initialGiveaways.length === 0 ? (
            <div className="rounded-card border border-dashed border-charcoal-300 bg-surface-soft p-6 text-center text-sm text-charcoal-600">
              No giveaways submitted yet. Click <strong>New Giveaway</strong> to propose runner kit inserts, podium prizes, samples, or digital discount codes for Admin approval.
            </div>
          ) : (
            initialGiveaways.map((g) => {
              const badge = STATUS_BADGE[g.status] ?? { label: g.status, tone: "neutral" as BadgeTone };
              const locked = g.status === "APPROVED";
              return (
                <div key={g.id} className="rounded-card border border-charcoal-200 bg-white p-4 sm:p-5 shadow-2xs space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-barlow text-lg font-bold text-charcoal-900">{g.title}</h3>
                        <Badge tone={badge.tone}>{badge.label}</Badge>
                        <Badge tone="neutral">{channelLabel(g.distributionChannel)}</Badge>
                        {locked && <Badge tone={g.isActive ? "success" : "neutral"}>{g.isActive ? "Active" : "Paused"}</Badge>}
                      </div>
                      <p className="text-xs text-charcoal-600">
                        Quantity: <strong>{g.quantity}</strong>
                        {g.targetAudience ? ` • Audience: ${g.targetAudience}` : ""}
                        {g.couponCode ? ` • Code: ${g.couponCode}` : ""}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {locked ? (
                        <Button type="button" size="sm" variant="secondary" disabled={pending} onClick={() => handleToggleGiveawayActive(g)}>
                          {g.isActive ? "Pause" : "Activate"}
                        </Button>
                      ) : (
                        <>
                          <Button type="button" size="sm" variant="secondary" icon={LuPencil} disabled={pending} onClick={() => openEditGiveaway(g)}>
                            Edit
                          </Button>
                          <Button type="button" size="sm" variant="secondary" icon={LuTrash2} disabled={pending} onClick={() => handleDeleteGiveaway(g)}>
                            Delete
                          </Button>
                        </>
                      )}
                    </div>
                  </div>

                  <p className="text-sm text-charcoal-700 whitespace-pre-line">{g.description}</p>

                  {g.adminNote && (
                    <div className="rounded-btn border border-charcoal-200 bg-surface-soft px-3 py-2 text-xs text-charcoal-700">
                      <span className="font-semibold text-charcoal-900">Admin Note:</span> {g.adminNote}
                    </div>
                  )}
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      size="sm"
                      variant="tertiary"
                      icon={LuMessageSquare}
                      disabled={pending}
                      onClick={() => (setAppealText(""), setAppeal({ kind: "giveaway", id: g.id, title: g.title, status: g.status }))}
                    >
                      {appealLabel(g.status)}
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Offer Create / Edit Modal */}
      <Modal
        open={offerModalOpen}
        onClose={() => !pending && setOfferModalOpen(false)}
        title={editingOffer ? "Edit Sponsorship Offer" : "Submit Sponsorship Offer / Appeal"}
      >
        <form onSubmit={submitOffer} className="space-y-4">
          <Field label="Offer Title" required>
            <TextInput
              value={offerTitle}
              onChange={(e) => setOfferTitle(e.target.value)}
              placeholder="e.g., Hydration Support at KM 10 & KM 15"
              required
              disabled={pending}
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Offer Category" required>
              <Select value={offerCategory} onChange={(e) => setOfferCategory(e.target.value)} disabled={pending}>
                {OFFER_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Estimated Value / Volume" hint="Optional">
              <TextInput
                value={offerValue}
                onChange={(e) => setOfferValue(e.target.value)}
                placeholder="e.g., ₹1,50,000 or 2,000 bottles"
                disabled={pending}
              />
            </Field>
          </div>

          {offerCategory === "Others" && (
            <Field label="Specify Other Category" hint="Optional">
              <TextInput
                value={offerCategoryOther}
                onChange={(e) => setOfferCategoryOther(e.target.value)}
                placeholder="e.g., Volunteer Kits, Stage Branding"
                maxLength={64}
                disabled={pending}
              />
            </Field>
          )}

          <Field label="What are you offering?" hint="Describe everything your brand wants to contribute and any expectations." required>
            <Textarea
              rows={4}
              value={offerDesc}
              onChange={(e) => setOfferDesc(e.target.value)}
              placeholder="Write down full details of your offer..."
              minLength={10}
              required
              disabled={pending}
            />
          </Field>

          <div className="flex justify-end gap-2 pt-2 border-t border-charcoal-200">
            <Button type="button" variant="secondary" onClick={() => setOfferModalOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={pending} disabled={pending}>
              {editingOffer ? "Save Changes" : "Submit to Admin"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Giveaway Create / Edit Modal */}
      <Modal
        open={giveawayModalOpen}
        onClose={() => !pending && setGiveawayModalOpen(false)}
        title={editingGiveaway ? "Edit Giveaway" : "Submit Giveaway for Admin Approval"}
      >
        <form onSubmit={submitGiveaway} className="space-y-4">
          <Field label="Giveaway Title" required>
            <TextInput
              value={gTitle}
              onChange={(e) => setGTitle(e.target.value)}
              placeholder="e.g., Energy Gel Pack in Every Runner Kit"
              required
              disabled={pending}
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Distribution Channel" required>
              <Select value={gChannel} onChange={(e) => setGChannel(e.target.value)} disabled={pending}>
                {GIVEAWAY_CHANNELS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Quantity / Prizes" required>
              <TextInput
                value={gQuantity}
                onChange={(e) => setGQuantity(e.target.value)}
                placeholder="e.g., 1,500 units or Top 3 winners"
                required
                disabled={pending}
              />
            </Field>
          </div>

          {gChannel === "OTHER" && (
            <Field label="Specify Other Distribution Channel" hint="Optional">
              <TextInput
                value={gChannelOther}
                onChange={(e) => setGChannelOther(e.target.value)}
                placeholder="e.g., Finish Line Lounge, Volunteer Kits"
                maxLength={48}
                disabled={pending}
              />
            </Field>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Target Audience" hint="Optional">
              <TextInput
                value={gAudience}
                onChange={(e) => setGAudience(e.target.value)}
                placeholder="e.g., All 21.1 KM & 42.2 KM runners"
                disabled={pending}
              />
            </Field>
            <Field label="Promo / Coupon Code" hint="Optional (for digital perks)">
              <TextInput
                value={gCode}
                onChange={(e) => setGCode(e.target.value.toUpperCase())}
                placeholder="e.g., RAJGIR20"
                disabled={pending}
              />
            </Field>
          </div>

          <Field label="Giveaway Details & Logistics" hint="Explain what runners receive and how it will be delivered/redeemed." required>
            <Textarea
              rows={4}
              value={gDesc}
              onChange={(e) => setGDesc(e.target.value)}
              placeholder="Describe the giveaway items, eligibility, or redemption steps..."
              minLength={10}
              required
              disabled={pending}
            />
          </Field>

          <div className="flex justify-end gap-2 pt-2 border-t border-charcoal-200">
            <Button type="button" variant="secondary" onClick={() => setGiveawayModalOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={pending} disabled={pending}>
              {editingGiveaway ? "Save Changes" : "Submit for Approval"}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={appeal !== null}
        onClose={() => setAppeal(null)}
        title={appeal ? `${appealLabel(appeal.status)}: ${appeal.title}` : ""}
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setAppeal(null)} disabled={pending}>
              Cancel
            </Button>
            <Button type="button" onClick={submitAppeal} loading={pending} disabled={pending}>
              Send
            </Button>
          </div>
        }
      >
        {appeal ? (
          <Field
            label={appeal.status === "REJECTED" ? "Why should the organisers reconsider?" : appeal.status === "APPROVED" ? "What would you like to change?" : "Your question"}
            htmlFor="appeal-text"
            hint={
              appeal.status === "REJECTED"
                ? "The item goes back to the organisers for review."
                : appeal.status === "APPROVED"
                  ? "The approved terms stay as they are until the organisers agree to the change."
                  : "Sent to the organisers with this item attached."
            }
          >
            <Textarea id="appeal-text" rows={4} maxLength={1000} value={appealText} onChange={(e) => setAppealText(e.target.value)} />
          </Field>
        ) : null}
      </Modal>
    </div>
  );
}
