"use client";

import { TARGET_GROUPS } from "@/lib/advertisers";

export function TagPicker({
  selected,
  onChange,
  emptyHint = "No project filter. This campaign can reach anyone eligible in your selected regions.",
}: {
  selected: string[];
  onChange: (next: string[]) => void;
  /** What an empty selection means where this picker is used. */
  emptyHint?: string;
}) {
  const toggle = (tag: string) => {
    onChange(selected.includes(tag) ? selected.filter((t) => t !== tag) : [...selected, tag]);
  };

  return (
    <>
      <p className="field-hint">
        {selected.length === 0
          ? emptyHint
          : `${selected.length} selected. A project needs to match any one selection. Region filters also apply.`}
      </p>

      {TARGET_GROUPS.map((group) => (
        <div key={group.group} style={{ marginTop: 12 }}>
          <span className="stat-label">{group.group}</span>
          <div className="tag-grid" style={{ maxHeight: "none", marginTop: 6 }}>
            {group.tags.map(([tag, label]) => (
              <label key={tag} className="tag-check">
                <input
                  type="checkbox"
                  checked={selected.includes(tag)}
                  onChange={() => toggle(tag)}
                />
                {label}
              </label>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}
