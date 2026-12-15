"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, ArrowUpRight, Pause, Play, RotateCcw } from "lucide";
import { Icon } from "@/components/Icon";
import { Mark } from "@/components/Mark";
import { seedCampaignDraft } from "@/lib/campaignDraft";
import { budgetExamples, FLOOR } from "@/lib/advertisers";
import type { PublicStats } from "@/lib/publicStats";
import { AdvertiseLink } from "./AdvertiseLink";
import { ReachHeadline } from "./NetworkStats";
import { PlacementPreview } from "./PlacementPreview";

const example = { brand: "Tracewell", headline: "Find the commit that broke production." };
const duration = 4000;

export function CampaignPreview({ initial }: { initial: PublicStats | null }) {
  const [brand, setBrand] = useState(example.brand);
  const [headline, setHeadline] = useState(example.headline);
  const [budget, setBudget] = useState(25);
  const [review, setReview] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [playing, setPlaying] = useState(false);
  const preview = useRef<HTMLDivElement>(null);
  const brandInput = useRef<HTMLInputElement>(null);
  const headlineInput = useRef<HTMLTextAreaElement>(null);
  const name = brand.trim(),
    message = headline.trim();
  const valid = !!name && !!message;
  const finished = elapsed >= duration;
  const estimate = budgetExamples([budget])[0]?.views.toLocaleString("en-US");
  const action = playing ? "Pause" : finished ? "Replay" : elapsed ? "Resume" : "Play 4s preview";
  useEffect(() => {
    if (!playing) return;
    const start = performance.now() - elapsed;
    const timer = setInterval(() => {
      const t = Math.min(performance.now() - start, duration);
      setElapsed(t);
      if (t === duration) setPlaying(false);
    }, 100);
    const pause = () => {
      if (document.hidden) setPlaying(false);
    };
    const observer =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver(([entry]) => {
            if (entry && !entry.isIntersecting) setPlaying(false);
          });
    if (preview.current) observer?.observe(preview.current);
    document.addEventListener("visibilitychange", pause);
    window.addEventListener("blur", pausePlayback);
    function pausePlayback() {
      setPlaying(false);
    }
    return () => {
      clearInterval(timer);
      observer?.disconnect();
      document.removeEventListener("visibilitychange", pause);
      window.removeEventListener("blur", pausePlayback);
    };
  }, [playing]);
  function reset() {
    setPlaying(false);
    setElapsed(0);
    setReview(false);
  }
  function reviewCard() {
    if (!name) return brandInput.current?.focus();
    if (!message) return headlineInput.current?.focus();
    setPlaying(false);
    setReview(true);
    requestAnimationFrame(() => document.getElementById("ad-review")?.focus());
  }
  function changeBudget(value: number) {
    setBudget(value);
    setReview(false);
  }
  function carryDraft() {
    try {
      seedCampaignDraft({
        budget: String(budget),
        ...(name !== example.brand ? { brand: name } : {}),
        ...(message !== example.headline ? { headline: message } : {}),
      });
    } catch {
      /* A visitor who blocks session storage can still use the campaign builder. */
    }
  }
  return (
    <>
      <div className="ac">
        <section className="ac-wrap sub ad-planner" id="adv-hero">
          <ReachHeadline initial={initial} />
          <p className="deck">
            {FLOOR.block} per {FLOOR.views} verified views in the editor.
          </p>
          <div className="adgrid" id="build">
            <div className="adcopy" id="try">
              <label>
                <span className="between">
                  Brand <small>{brand.length}/40</small>
                </span>
                <input
                  ref={brandInput}
                  value={brand}
                  maxLength={40}
                  autoComplete="off"
                  onChange={(e) => {
                    setBrand(e.target.value);
                    reset();
                  }}
                  aria-invalid={!name}
                  aria-describedby="errorAd"
                  placeholder="Your company"
                />
              </label>
              <label>
                <span className="between">
                  Headline <small>{headline.length}/80</small>
                </span>
                <textarea
                  ref={headlineInput}
                  value={headline}
                  maxLength={80}
                  rows={2}
                  onChange={(e) => {
                    setHeadline(e.target.value);
                    reset();
                  }}
                  aria-invalid={!message}
                  aria-describedby="errorAd"
                  placeholder="What does your tool do?"
                />
              </label>
              <span id="errorAd" role="alert" hidden={valid}>
                {!name ? "Enter a brand name." : !message ? "Add a headline." : ""}
              </span>
            </div>
            <div className="placement" id="format">
              <div id="ghost" aria-label="Example placement in the editor">
                <div className="ghostbar ac-row">
                  <Mark />
                  <b>ADCode</b>
                  <span>/</span> Atlas
                </div>
                <div className="editorbg" aria-hidden="true">
                  <s>1</s> <strong>import</strong> {"{ useState }"} <strong>from</strong>{" "}
                  <em>&apos;react&apos;</em>
                  <br />
                  <s>2</s>
                  <br />
                  <s>3</s> <strong>export function</strong> <b>Traffic</b>
                  {"({ visits }) {"}
                  <br />
                  <s>4</s> const [days, setDays] = useState(7)
                  <br />
                  <s>5</s> const data = visits.slice(-days)
                  <br />
                  <s>6</s> return {"<Chart data={data} />"}
                  <br />
                  <s>7</s> {"}"}
                </div>
                <div className="adunit" ref={preview}>
                  <div className="between">
                    <span className="ac-row">
                      <b id="letterAd">{Array.from(name)[0]?.toUpperCase() ?? "?"}</b>
                      <strong id="brandRead">{name || "Your company"}</strong>
                    </span>
                    <small>Sponsored</small>
                  </div>
                  <p>{message || "Your headline"}</p>
                  <span className="adcta ac-row">
                    Visit site <Icon node={ArrowUpRight} />
                  </span>
                  <div className="timerTrack">
                    <i id="clockbar" style={{ transform: "scaleX(" + elapsed / duration + ")" }} />
                  </div>
                </div>
              </div>
              <div className="between stopwatch">
                <button
                  disabled={!valid}
                  className="textbtn"
                  onClick={() => {
                    if (finished) setElapsed(0);
                    setPlaying(!playing);
                  }}
                >
                  <Icon node={playing ? Pause : finished ? RotateCcw : Play} />
                  {action}
                </button>
                <span aria-live="off">
                  {finished
                    ? "Example verified"
                    : elapsed || playing
                      ? (elapsed / 1000).toFixed(1) + " / 4s"
                      : ""}
                </span>
                <span className="sr" role="status">
                  {finished
                    ? "Four-second example complete."
                    : playing
                      ? "Playing preview."
                      : elapsed
                        ? "Preview paused."
                        : ""}
                </span>
              </div>
            </div>
          </div>
          <div id="pricing" className="budget">
            <div className="between">
              <label htmlFor="budget">Budget</label>
              <span>Estimated views</span>
            </div>
            <div className="between">
              <strong>${budget}</strong>
              <strong>{estimate}</strong>
            </div>
            <input
              type="range"
              id="budget"
              min={1}
              max={250}
              value={budget}
              aria-valuetext={"$" + budget + ", up to " + estimate + " verified views"}
              onChange={(e) => changeBudget(e.target.valueAsNumber)}
              style={{ ["--f" as string]: (100 * (budget - 1)) / 249 + "%" }}
            />
            <div className="stops">
              {[1, 25, 50, 100, 250].map((v) => (
                <button key={v} aria-pressed={budget === v} onClick={() => changeBudget(v)}>
                  ${v}
                </button>
              ))}
            </div>
          </div>
          {review ? (
            <div id="ad-review" tabIndex={-1} className="review ac-enter">
              <div className="between">
                <b>Campaign draft</b>
                <button
                  className="textbtn"
                  onClick={() => {
                    setReview(false);
                    brandInput.current?.focus();
                  }}
                >
                  Edit
                </button>
              </div>
              <p>
                {name} · {message}
              </p>
              <p>
                ${budget} for up to {estimate} verified views. You can choose the audience and add a
                destination before submitting.
              </p>
              {name === example.brand || message === example.headline ? (
                <p>Example text stays here. Fill in your own copy in the builder.</p>
              ) : null}
              <div className="ac-links">
                <AdvertiseLink
                  placement="advertisers-steps"
                  className="ac-btn"
                  href="/portal/campaigns/new"
                  onClick={carryDraft}
                >
                  Continue to campaign <Icon node={ArrowRight} />
                </AdvertiseLink>
              </div>
            </div>
          ) : (
            <div className="final between" id="trust">
              <p>
                Four seconds on screen in a focused editor count as one view. Delivery depends on
                availability.
              </p>
              <button className="ac-btn" onClick={reviewCard}>
                Review draft <Icon node={ArrowRight} />
              </button>
            </div>
          )}
        </section>
      </div>
      <div className="ac-notes placement-check">
        <details>
          <summary>Preview your card in the desktop and browser editors</summary>
          <PlacementPreview
            card={{
              brand: name || "Your company",
              headline: message || "Your headline",
              body: "",
              logo: null,
            }}
          />
        </details>
      </div>
    </>
  );
}
