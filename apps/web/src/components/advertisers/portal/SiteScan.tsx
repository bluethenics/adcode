"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion, type Variants } from "motion/react";
import { Check, Globe, RotateCcw } from "lucide";
import { Icon } from "@/components/Icon";
import { fetchSiteInfo, type SiteInfo } from "@/lib/siteInfo";

/*
 * Reading an advertiser's site, shown as it happens (lib/siteInfo.ts, GET /v1/site-info).
 *
 * The read takes a second or two. Spent on a blank field, that feels like nothing working;
 * spent watching "Opening the page, Finding your brand, Looking for your logo" tick off,
 * it feels like the product doing the work for them, which it is. The steps are paced, not
 * measured: the server does them in one request, so they advance on a timer and the last
 * one waits for the answer.
 */

export type FilledField = "brand" | "logo" | "message";

export type ScanState =
  | { status: "idle" }
  | { status: "scanning"; host: string }
  | { status: "done"; host: string; info: SiteInfo; filled: FilledField[] }
  | { status: "failed"; host: string; message: string };

const STEPS = ["Opening the page", "Finding your brand name", "Looking for your logo", "Drafting a first message"] as const;
const SPINNER = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"] as const;
const FAILED: Record<string, string> = {
  unreadable: "Couldn't read that site. Add your name and logo below; it takes a minute.",
  busy: "Too many reads just now. Wait a minute, or fill these in below.",
  invalid: "That address can't be read. It needs to be a public https site.",
  offline: "Couldn't reach the site from here. Fill these in below.",
};
const LABEL: Record<FilledField, string> = { brand: "Brand name", logo: "Logo", message: "First message" };
const SHORTEST_MS = 1_200;

const hostOf = (url: string) => {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; }
};

/**
 * Starts a read when the address settles, ignores the same address twice, and cancels a
 * read the advertiser has moved on from. `apply` fills the form and says what it changed.
 */
export function useSiteScan(apply: (info: SiteInfo) => Promise<FilledField[]>) {
  const [state, setState] = useState<ScanState>({ status: "idle" });
  const last = useRef<string | null>(null);
  const current = useRef<AbortController | null>(null);
  const applyRef = useRef(apply);
  applyRef.current = apply;

  const scan = useCallback(async (url: string) => {
    if (url === last.current) return;
    last.current = url;
    current.current?.abort();
    const controller = new AbortController();
    current.current = controller;
    const host = hostOf(url);
    setState({ status: "scanning", host });
    const started = performance.now();
    const result = await fetchSiteInfo(url, controller.signal);
    // Long enough to read the steps, never longer than the network took plus a beat.
    await new Promise((resolve) => setTimeout(resolve, Math.max(0, SHORTEST_MS - (performance.now() - started))));
    if (controller.signal.aborted) return;
    if (!result.ok) {
      if (result.reason !== "invalid") last.current = null; // worth another try later
      setState({ status: "failed", host, message: FAILED[result.reason] ?? FAILED["unreadable"]! });
      return;
    }
    const filled = await applyRef.current(result.info);
    if (!controller.signal.aborted) setState({ status: "done", host, info: result.info, filled });
  }, []);

  useEffect(() => () => current.current?.abort(), []);
  const dismiss = useCallback(() => setState({ status: "idle" }), []);
  return { state, scan, dismiss };
}

const list: Variants = { show: { transition: { staggerChildren: 0.09, delayChildren: 0.05 } } };
const item: Variants = {
  hidden: { opacity: 0, y: 6 },
  show: { opacity: 1, y: 0, transition: { type: "spring", stiffness: 420, damping: 32 } },
};

function Spinner() {
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => setFrame((value) => (value + 1) % SPINNER.length), 80);
    return () => window.clearInterval(timer);
  }, []);
  return <span className="site-scan-spinner" aria-hidden="true">{SPINNER[frame]}</span>;
}

function Scanning({ host }: { host: string }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setStep((value) => Math.min(value + 1, STEPS.length - 1)), 380);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <>
      <header className="site-scan-head">
        <Spinner />
        <p>Reading <strong>{host}</strong></p>
      </header>
      <motion.ol className="site-scan-steps" variants={list} initial="hidden" animate="show">
        {STEPS.map((label, index) => (
          <motion.li key={label} variants={item} data-state={index < step ? "done" : index === step ? "now" : "next"}>
            <span className="site-scan-mark" aria-hidden="true">{index < step ? <Icon node={Check} /> : index === step ? <Spinner /> : "·"}</span>
            {label}
          </motion.li>
        ))}
      </motion.ol>
      {/* The card that is about to be filled, with a light passing over it. */}
      <div className="site-scan-ghost" aria-hidden="true">
        <span className="site-scan-ghost-logo" />
        <span className="site-scan-ghost-lines"><span /><span /></span>
        <motion.span
          className="site-scan-sweep"
          initial={{ x: "-120%" }}
          animate={{ x: "220%" }}
          transition={{ duration: 1.3, ease: "easeInOut", repeat: Infinity, repeatDelay: 0.15 }}
        />
      </div>
    </>
  );
}

function Found({ host, info, filled, onUndo }: { host: string; info: SiteInfo; filled: FilledField[]; onUndo: () => void }) {
  return (
    <>
      <header className="site-scan-head">
        <motion.span className="site-scan-ok" initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 520, damping: 24 }} aria-hidden="true">
          <Icon node={Check} />
        </motion.span>
        <p>{filled.length > 0 ? <>Filled in from <strong>{host}</strong></> : <>Read <strong>{host}</strong>. Your own entries were kept.</>}</p>
        {filled.length > 0 && (
          <button type="button" className="site-scan-undo" onClick={onUndo}>
            <Icon node={RotateCcw} /> Undo
          </button>
        )}
      </header>
      <div className="site-scan-found">
        {info.logo !== null && (
          <motion.img
            src={info.logo.dataUrl}
            alt=""
            width={44}
            height={44}
            className="site-scan-logo"
            initial={{ scale: 0.6, opacity: 0, rotate: -8 }}
            animate={{ scale: 1, opacity: 1, rotate: 0 }}
            transition={{ type: "spring", stiffness: 360, damping: 18, delay: 0.08 }}
          />
        )}
        <motion.div className="site-scan-text" initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.14, duration: 0.3 }}>
          <strong>{info.brand ?? host}</strong>
          {info.description !== null && <span>{info.description}</span>}
        </motion.div>
      </div>
      {filled.length > 0 && (
        <motion.ul className="site-scan-chips" variants={list} initial="hidden" animate="show" aria-label="Filled in for you">
          {filled.map((field) => (
            <motion.li key={field} variants={item}><Icon node={Check} /> {LABEL[field]}</motion.li>
          ))}
        </motion.ul>
      )}
    </>
  );
}

/** The panel under the address field: nothing when idle, then the read, then what it found. */
export function SiteScan({ state, onUndo }: { state: ScanState; onUndo: () => void }) {
  return (
    <MotionConfig reducedMotion="user">
      <div aria-live="polite">
        <AnimatePresence mode="wait" initial={false}>
          {state.status !== "idle" && (
            <motion.section
              key={state.status === "scanning" ? `scan-${state.host}` : `${state.status}-${state.host}`}
              className="site-scan"
              data-status={state.status}
              initial={{ opacity: 0, height: 0, marginTop: 0 }}
              animate={{ opacity: 1, height: "auto", marginTop: 12 }}
              exit={{ opacity: 0, height: 0, marginTop: 0 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className="site-scan-inner">
                {state.status === "scanning" && <Scanning host={state.host} />}
                {state.status === "done" && <Found host={state.host} info={state.info} filled={state.filled} onUndo={onUndo} />}
                {state.status === "failed" && (
                  <header className="site-scan-head">
                    <span className="site-scan-fail" aria-hidden="true"><Icon node={Globe} /></span>
                    <p>{state.message}</p>
                  </header>
                )}
              </div>
            </motion.section>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
