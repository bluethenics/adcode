"use client";

import { useId, useState } from "react";
import { ArrowRight } from "lucide";
import { Icon } from "@/components/Icon";
import { SponsoredToastPreview } from "@/components/SponsoredToastPreview";
import { seedCampaignDraft } from "@/lib/campaignDraft";
import { AdvertiseLink } from "./AdvertiseLink";

const LIMITS = { brand: 40, headline: 80, body: 160 } as const;

const EDITOR_LINES = [
  ["1", "export async function deploy(env: Env) {"],
  ["2", '  const build = await bundle("./src");'],
  ["3", "  await upload(build, env.bucket);"],
  ["4", "  return verify(env.url);"],
  ["5", "}"],
] as const;

/**
 * Write the card here, see it in the editor, take it into the builder.
 *
 * Not a form that submits anything: the builder is still where a campaign is made, and
 * this only seeds its draft (`seedCampaignDraft`), so the visitor arrives at step two with
 * their brand, line and link already in place. Typing a card is the first real piece of
 * work an advertiser does; letting them do it before any sign-up is the point.
 */
export function CardPlayground() {
  const id = useId();
  const [brand, setBrand] = useState("");
  const [headline, setHeadline] = useState("");
  const [body, setBody] = useState("");
  const [url, setUrl] = useState("");

  /* A real link: the draft is written as the click starts, before the builder reads it. */
  const carry = () => seedCampaignDraft({ brand, headline, body, url });

  const field = (name: keyof typeof LIMITS | "url", label: string, value: string, set: (next: string) => void, placeholder: string, hint?: string) => (
    <label className="adv-play-field" htmlFor={`${id}-${name}`}>
      <span className="adv-play-label">
        {label}
        {name !== "url" && <small aria-live="polite">{value.length}/{LIMITS[name]}</small>}
      </span>
      {name === "body" ? (
        <textarea id={`${id}-${name}`} rows={2} maxLength={LIMITS.body} value={value} placeholder={placeholder} onChange={(event) => set(event.target.value)} />
      ) : (
        <input
          id={`${id}-${name}`}
          type={name === "url" ? "url" : "text"}
          inputMode={name === "url" ? "url" : undefined}
          maxLength={name === "url" ? 2048 : LIMITS[name]}
          value={value}
          placeholder={placeholder}
          autoComplete={name === "brand" ? "organization" : name === "url" ? "url" : "off"}
          onChange={(event) => set(event.target.value)}
        />
      )}
      {hint !== undefined && <span className="adv-play-hint">{hint}</span>}
    </label>
  );

  return (
    <div className="adv-play">
      <div className="adv-play-fields" role="group" aria-label="Write a sample card">
        {field("brand", "Brand", brand, setBrand, "Tracewell")}
        {field("headline", "Your line", headline, setHeadline, "Find the line that broke prod")}
        {field("body", "One more sentence (optional)", body, setBody, "Error tracking that opens the failing commit for you.")}
        {field("url", "Where it links", url, setUrl, "https://example.com/?utm_source=adcode", "UTM parameters pass through untouched.")}
        <AdvertiseLink placement="card-playground" href="/portal/campaigns/new" className="adv-primary adv-play-go" onClick={carry}>
          Continue with this card <Icon node={ArrowRight} />
        </AdvertiseLink>
        <p className="adv-play-note">Opens the campaign builder with your card filled in. Nothing is saved or charged.</p>
      </div>
      <figure className="adv-play-stage" aria-label="Live preview of your card in the editor">
        <div className="adv-window" data-kind="desktop" aria-hidden="true">
          <div className="adv-window-bar"><i /><i /><i /><span>ADCode</span></div>
          <div className="adv-window-body">
            <pre>{EDITOR_LINES.map(([number, line]) => `${number.padStart(2, " ")}  ${line}`).join("\n")}</pre>
          </div>
        </div>
        <div className="adv-play-card">
          <SponsoredToastPreview brand={brand} headline={headline} body={body} logo={null} />
        </div>
        <figcaption>Live preview. The real card adds your logo, and draws itself in light and dark.</figcaption>
      </figure>
    </div>
  );
}
