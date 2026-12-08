import type { SVGProps } from "react";

/**
 * The ADCode mark: a dollar sign between two angle brackets. The file keeps its upstream name
 * so imports (and merges from upstream) stay untouched; only the artwork is ADCode's.
 */
export function T3Wordmark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...props} viewBox="120 280 784 464" xmlns="http://www.w3.org/2000/svg">
      <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
        <path d="M320 348L140 512L320 676" strokeWidth="96" />
        <path d="M704 348L884 512L704 676" strokeWidth="96" />
        <path d="M512 296V388" strokeWidth="64" />
        <path d="M512 636V728" strokeWidth="64" />
        <path
          d="M584 405C563 374 531 356 494 356C446 356 413 383 413 423C413 463 444 484 505 500C569 517 606 541 606 590C606 641 565 671 511 671C466 671 429 651 405 619"
          strokeWidth="92"
        />
      </g>
    </svg>
  );
}
