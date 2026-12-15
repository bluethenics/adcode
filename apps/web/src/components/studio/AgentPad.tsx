import { CornerDownLeft } from "lucide";
import { useRef, useState } from "react";
import { motionAllowed } from "@/components/ascii/motion";
import { Mark } from "@/components/Mark";
import { Icon } from "@/components/Icon";
import { demos } from "./demos";

type PadProps = {
  active: number;
  select: (index: number) => void;
  run: (keyboard: boolean) => void;
  label: string;
};

export function AgentPad({ active, select, run, label }: PadProps) {
  const [hover, setHover] = useState<number | null>(null);
  const drag = useRef<{ x: number; y: number; index: number; steps: number; moved: boolean } | null>(null);
  const frame = useRef<number | null>(null);
  const shown = demos[hover ?? active] ?? demos[0];
  return (
    <div
      className="hardware"
      onPointerMove={(event) => {
        if (event.pointerType !== "mouse" || event.buttons || frame.current !== null || !motionAllowed())
          return;
        const el = event.currentTarget;
        const { clientX, clientY } = event;
        frame.current = requestAnimationFrame(() => {
          frame.current = null;
          const rect = el.getBoundingClientRect();
          const x = (clientX - rect.left) / rect.width - 0.5,
            y = (clientY - rect.top) / rect.height - 0.5;
          el.style.transform = "perspective(1300px) rotateY(" + 7 * x + "deg) rotateX(" + -7 * y + "deg)";
        });
      }}
      onPointerLeave={(event) => {
        if (frame.current !== null) cancelAnimationFrame(frame.current);
        frame.current = null;
        event.currentTarget.style.transform = "";
        setHover(null);
      }}
    >
      <div className="machine" role="group" aria-label="Select an agent, then press Run">
        <div className="baseplate" />
        <div className="plate">
          <div className="padhead">
            <Mark size={38} />
            <div className="glass" aria-hidden="true">
              <span key={shown.icon} className="ac-enter">
                {shown.agent}
              </span>
              <div className="bars" key={active}>
                {[1, 3, 6, 4, 2, 5, 3, 1, 4].map((h, i) => (
                  <i key={i} style={{ height: h * 0.4 + "em", animationDelay: i * 32 + "ms" }} />
                ))}
              </div>
            </div>
            <button
              type="button"
              className="knob"
              aria-label="Next agent"
              title="Click or drag to change agents"
              onKeyDown={(e) => {
                if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                  e.preventDefault();
                  select((active + (e.key === "ArrowLeft" ? 3 : 1)) % 4);
                }
              }}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                drag.current = { x: e.clientX, y: e.clientY, index: active, steps: 0, moved: false };
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                const start = drag.current;
                if (!start || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
                const steps = Math.trunc((e.clientX - start.x - e.clientY + start.y) / 24);
                if (steps !== start.steps) {
                  start.steps = steps;
                  start.moved = true;
                  select((((start.index + steps) % 4) + 4) % 4);
                }
              }}
              onClick={(e) => {
                if (!drag.current?.moved || !e.detail) select((active + 1) % 4);
                drag.current = null;
              }}
            >
              <span className="knurl">
                <span className="dial" style={{ transform: "rotate(" + active * 90 + "deg)" }} />
              </span>
            </button>
          </div>
          <div className="bed">
            {demos.map((item, index) => (
              <button
                key={item.icon}
                type="button"
                className={"cap a" + index}
                aria-pressed={index === active}
                aria-label={`F${index + 1} Select ${item.agent}`}
                title={item.agent}
                onPointerEnter={(e) => {
                  if (e.pointerType === "mouse") setHover(index);
                }}
                onPointerLeave={() => setHover(null)}
                onClick={() => select(index)}
              >
                <span className="rim">
                  <span className="surface">
                    <span className="led" />
                    <img src={"/agents/" + item.icon + ".svg"} alt="" draggable={false} />
                    <span className="fn">F{index + 1}</span>
                  </span>
                </span>
              </button>
            ))}
            <button
              type="button"
              className="cap enter"
              onClick={(event) => run(!event.detail)}
              aria-label={label + " demo"}
              title={label + " demo"}
            >
              <span className="rim">
                <span className="surface">
                  <Icon node={CornerDownLeft} className="ic" />
                  <b>{label}</b>
                </span>
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
