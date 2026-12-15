"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { resetTasteTags, saveTasteTags } from "@/lib/actions/admin-taste";
import type { StyleAttributes } from "@/lib/taste/attributes";

const field =
  "w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:border-ring focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";
const labelCls = "mb-1 block text-xs font-medium text-foreground";

function TagField({
  label,
  value,
  onChange,
  suggestions,
  disabled,
}: {
  label: string;
  value: string[];
  onChange: (v: string[]) => void;
  suggestions: readonly string[];
  disabled: boolean;
}) {
  const [text, setText] = useState(value.join(", "));
  const set = (list: string[]) => {
    onChange(list);
    setText(list.join(", "));
  };
  const has = (s: string) => value.some((v) => v.toLowerCase() === s.toLowerCase());
  return (
    <div>
      <label className={labelCls}>{label}</label>
      <input
        value={text}
        disabled={disabled}
        onChange={(e) => {
          setText(e.target.value);
          onChange(
            e.target.value
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean),
          );
        }}
        className={field}
        placeholder="comma, separated"
      />
      <div className="mt-1.5 flex flex-wrap gap-1">
        {suggestions.map((s) => (
          <button
            key={s}
            type="button"
            disabled={disabled}
            onClick={() => set(has(s) ? value.filter((v) => v.toLowerCase() !== s.toLowerCase()) : [...value, s])}
            className={
              has(s)
                ? "rounded-full bg-primary px-2 py-0.5 text-[11px] text-primary-foreground"
                : "rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground hover:text-foreground"
            }
          >
            {s}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Taste tags for one style: what the taste model uses to learn WHY people
 * like it. Starts from guesses based on the name; saving makes them stick.
 */
export function TasteTagsEditor({
  productId,
  initial,
  releaseYear,
  savedByStaff,
  suggestions,
  readOnly,
}: {
  productId: string;
  initial: StyleAttributes;
  releaseYear: number | null;
  savedByStaff: boolean;
  suggestions: { colors: readonly string[]; materials: readonly string[]; story: readonly string[]; style: readonly string[] };
  readOnly: boolean;
}) {
  const [silhouette, setSilhouette] = useState(initial.silhouette ?? "");
  const [cut, setCut] = useState<"" | "low" | "mid" | "high">(initial.cut ?? "");
  const [colors, setColors] = useState(initial.colors);
  const [materials, setMaterials] = useState(initial.materials);
  const [collaborator, setCollaborator] = useState(initial.collaborator ?? "");
  const [story, setStory] = useState(initial.story.filter((s) => s !== "collab"));
  const [style, setStyle] = useState(initial.style);
  const [year, setYear] = useState(releaseYear ? String(releaseYear) : "");
  const [staff, setStaff] = useState(savedByStaff);
  const [pending, start] = useTransition();

  const save = () =>
    start(async () => {
      const y = year.trim() ? Number(year) : null;
      const res = await saveTasteTags(productId, {
        silhouette: silhouette.trim() || null,
        cut: cut || null,
        colors,
        materials,
        collaborator: collaborator.trim() || null,
        story_tags: story,
        style_tags: style,
        release_year: y != null && Number.isFinite(y) ? Math.round(y) : null,
      });
      if (res.ok) {
        setStaff(true);
        toast.success("Taste tags saved.");
      } else toast.error(res.message ?? "Couldn't save.");
    });

  const reset = () =>
    start(async () => {
      const res = await resetTasteTags(productId);
      if (res.ok) {
        setStaff(false);
        toast.success("Back to guessing from the name. Reload to see the guesses.");
      } else toast.error(res.message ?? "Couldn't reset.");
    });

  return (
    <section className="space-y-4 rounded-xl border border-border bg-card p-4">
      <div>
        <h2 className="font-display text-sm uppercase tracking-widest text-foreground">Taste tags</h2>
        <p className="text-xs text-muted-foreground">
          Used to learn why customers like things (colors, materials, collab, story) instead of just the brand.{" "}
          {staff ? "Saved by staff." : "Guessed from the name and colorway. Fix anything wrong and save."}
        </p>
      </div>
      <fieldset disabled={readOnly || pending} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-4">
          <div className="sm:col-span-2">
            <label className={labelCls}>Silhouette</label>
            <input value={silhouette} onChange={(e) => setSilhouette(e.target.value)} className={field} placeholder="Jordan 1, Dunk, Samba, Hoodie" />
          </div>
          <div>
            <label className={labelCls}>Cut</label>
            <select value={cut} onChange={(e) => setCut(e.target.value as typeof cut)} className={field}>
              <option value="">—</option>
              <option value="low">Low</option>
              <option value="mid">Mid</option>
              <option value="high">High</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Release year</label>
            <input value={year} onChange={(e) => setYear(e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" className={field} placeholder="2024" />
          </div>
          <div className="sm:col-span-2">
            <label className={labelCls}>Collab</label>
            <input value={collaborator} onChange={(e) => setCollaborator(e.target.value)} className={field} placeholder="Travis Scott, Union, sacai… blank if none" />
          </div>
        </div>
        <TagField label="Colors" value={colors} onChange={setColors} suggestions={suggestions.colors} disabled={readOnly || pending} />
        <TagField label="Materials" value={materials} onChange={setMaterials} suggestions={suggestions.materials} disabled={readOnly || pending} />
        <TagField label="Story" value={story} onChange={setStory} suggestions={suggestions.story.filter((s) => s !== "collab")} disabled={readOnly || pending} />
        <TagField label="Aesthetic" value={style} onChange={setStyle} suggestions={suggestions.style} disabled={readOnly || pending} />
        {!readOnly && (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={save} className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
              Save tags
            </button>
            {staff && (
              <button type="button" onClick={reset} className="rounded-md border border-border px-4 py-2 text-sm text-foreground">
                Go back to guessing
              </button>
            )}
          </div>
        )}
      </fieldset>
    </section>
  );
}
