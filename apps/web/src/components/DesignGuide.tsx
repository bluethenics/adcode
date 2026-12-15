"use client";

import { useState } from "react";
import { ArrowLeft, ArrowRight, Check, Copy, Monitor, Smartphone } from "lucide";
import { Icon } from "./Icon";

const projects = [
  {
    name: "Analytics dashboard",
    goal: "compare this week’s visits with last week’s",
    title: "12,480 visits",
    action: "Compare weeks",
  },
  {
    name: "Product page",
    goal: "try the product before deciding to install it",
    title: "Explore the editor",
    action: "Try the demo",
  },
  {
    name: "Signup form",
    goal: "join a waitlist with an email address",
    title: "Get early access",
    action: "Join waitlist",
  },
];
const criteria = [
  "The main action is clear at a glance.",
  "The phone layout fits without horizontal scrolling.",
  "Keyboard focus is visible on every control.",
  "Errors explain how to fix the problem.",
  "The task works with reduced motion.",
];

export function DesignGuide() {
  const [step, setStep] = useState(0);
  const [index, setIndex] = useState(0);
  const [audience, setAudience] = useState("developers");
  const [phone, setPhone] = useState(false);
  const [done, setDone] = useState<number[]>([]);
  const [copy, setCopy] = useState("");
  const project = projects[index]!;
  const brief = `Design a ${project.name.toLowerCase()} for ${audience} who need to ${project.goal}. Make “${project.action}” the primary action. Reuse my project’s components and type scale. Show the loading, empty, success and error states. Test at 360px and 1280px with a keyboard and reduced motion.`;
  async function copyBrief() {
    try {
      await navigator.clipboard.writeText(brief);
      setCopy("Copied");
    } catch {
      setCopy("Select the prompt above to copy it manually.");
    }
  }
  function resetReview() {
    setDone([]);
    setCopy("");
  }
  return (
    <section className="ac design-guide" aria-label="Interactive design brief">
      <div className="sub">
        <div className="guidebar">
          <div className="toggle" role="group" aria-label="Guide step">
            {["Brief", "Preview", "Review"].map((label, i) => (
              <button type="button" key={label} aria-pressed={step === i} onClick={() => setStep(i)}>
                {label}
              </button>
            ))}
          </div>
          <span id="steps" role="status">
            {step + 1} / 3
          </span>
        </div>
        <div className="guidepanel" key={step}>
          {step === 0 ? (
            <>
              <div className="options">
                <label>
                  Project
                  <select
                    value={index}
                    onChange={(e) => {
                      setIndex(Number(e.target.value));
                      resetReview();
                    }}
                  >
                    {projects.map((item, i) => (
                      <option key={item.name} value={i}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Audience
                  <select
                    value={audience}
                    onChange={(e) => {
                      setAudience(e.target.value);
                      resetReview();
                    }}
                  >
                    {["developers", "designers", "advertisers"].map((name) => (
                      <option key={name}>{name}</option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="paper">
                <div className="between">
                  <b>Prompt</b>
                  <button type="button" className="textbtn" onClick={copyBrief}>
                    <Icon node={copy === "Copied" ? Check : Copy} /> Copy
                  </button>
                </div>
                <p>{brief}</p>
                <span role="status">{copy}</span>
              </div>
            </>
          ) : step === 1 ? (
            <>
              <div className="between smallhead">
                <b>Example</b>
                <div className="toggle" role="group" aria-label="Example size">
                  <button
                    type="button"
                    aria-label="Desktop"
                    aria-pressed={!phone}
                    onClick={() => setPhone(false)}
                  >
                    <Icon node={Monitor} />
                  </button>
                  <button
                    type="button"
                    aria-label="Phone"
                    aria-pressed={phone}
                    onClick={() => setPhone(true)}
                  >
                    <Icon node={Smartphone} />
                  </button>
                </div>
              </div>
              <div className="scene">
                <div id="layout" className={phone ? "phonePreview" : ""}>
                  <div className="between sampleHead">
                    <b>Atlas</b>
                    <span>{project.name}</span>
                  </div>
                  <div id="sampleContent">
                    <div>
                      <p>For {audience}</p>
                      <strong>{project.title}</strong>
                    </div>
                    {index === 0 && (
                      <svg viewBox="0 0 220 90" role="img" aria-label="Example visits trend">
                        <path
                          d="M0 72 40 66 80 44 114 52 162 26 190 36 220 8"
                          stroke="#ff7946"
                          strokeWidth="4"
                          strokeLinejoin="round"
                          fill="none"
                        />
                      </svg>
                    )}
                    {index === 2 && <span className="sample-field">you@example.com</span>}
                    <span className="sampleCta">{project.action}</span>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="between smallhead">
                <b>Before you ship</b>
                <span id="countCheck" role="status">
                  {done.length} / {criteria.length} checked
                </span>
              </div>
              <div id="meter">
                <i style={{ width: (100 * done.length) / criteria.length + "%" }} />
              </div>
              {criteria.map((line, i) => (
                <label className="tick" key={line}>
                  <input
                    type="checkbox"
                    checked={done.includes(i)}
                    onChange={() =>
                      setDone((items) => (items.includes(i) ? items.filter((x) => x !== i) : [...items, i]))
                    }
                  />
                  <span>{line}</span>
                </label>
              ))}
              <button
                type="button"
                className="textbtn clear-checks"
                disabled={!done.length}
                onClick={() => setDone([])}
              >
                Reset checklist
              </button>
            </>
          )}
        </div>
        <div className="between navguide">
          <button type="button" className="textbtn" disabled={step === 0} onClick={() => setStep(step - 1)}>
            <Icon node={ArrowLeft} /> Back
          </button>
          <button type="button" className="ac-btn" onClick={() => setStep((step + 1) % 3)}>
            {["See example", "Review design", "Edit brief"][step]} <Icon node={ArrowRight} />
          </button>
        </div>
      </div>
    </section>
  );
}
