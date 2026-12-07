/*
 * The owner's case for advertising, in one line: a card is not a promise of a sale, it is
 * how a developer learns the product exists before the day they need it. It answers the
 * question that stops most first campaigns ("will this get me customers?") by changing it.
 */
export const ADVERTISER_QUOTE = {
  lead: "Advertising isn't about guaranteed customers.",
  rest: "It's about making sure that when someone needs what you make, they already know you exist.",
  by: "The ADCode team",
} as const;

/** The quote as one plain sentence, for metadata, print and tests. */
export const ADVERTISER_QUOTE_TEXT = `${ADVERTISER_QUOTE.lead} ${ADVERTISER_QUOTE.rest}`;

/**
 * The quote, set as the page's centrepiece (`spotlight`), large (`feature`), or as a line
 * inside another section (`compact`).
 *
 * Each word is its own span so the quote can brighten word by word, at reading pace, as it
 * scrolls into view (`data-reveal`, ascii.css). With motion off, or before scripts run, it
 * is simply there: the words are in the markup from the start.
 */
export function AdvertiserQuote({ variant = "feature", className }: { variant?: "spotlight" | "feature" | "compact"; className?: string }) {
  let index = 0;
  const words = (text: string, strong: boolean) =>
    text.split(" ").map((word) => {
      const position = index++;
      return (
        <span key={position} className={strong ? "adv-quote-word adv-quote-lead" : "adv-quote-word"} style={{ ["--w" as string]: position }}>
          {word}{" "}
        </span>
      );
    });

  return (
    <figure className={["adv-quote", `adv-quote-${variant}`, className].filter(Boolean).join(" ")} data-reveal>
      {variant !== "compact" && (
        <pre className="adv-quote-mark" aria-hidden="true">{"▄▄▄  ▄▄▄\n███  ███\n ▀█   ▀█\n  ▀    ▀"}</pre>
      )}
      <blockquote>
        <p>{words(ADVERTISER_QUOTE.lead, true)}{words(ADVERTISER_QUOTE.rest, false)}</p>
      </blockquote>
      <figcaption><span aria-hidden="true">{"// "}</span>{ADVERTISER_QUOTE.by}</figcaption>
    </figure>
  );
}
