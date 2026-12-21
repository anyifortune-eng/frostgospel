import { ArrowUpRight, Sliders } from "lucide-react";
import { useMemo, useState } from "react";
import { EXPLORE_TEMPLATES } from "../data/presets";
import type { ExploreTemplate } from "../types";
import { CoverImage } from "./CoverImage";

interface ExploreViewProps {
  onUseTemplate: (template: ExploreTemplate) => void;
  onStartInStudio?: (template: ExploreTemplate) => void;
}

export function ExploreView({ onUseTemplate, onStartInStudio }: ExploreViewProps) {
  const [genreFilter, setGenreFilter] = useState("All");

  const genres = useMemo(() => {
    const unique = Array.from(new Set(EXPLORE_TEMPLATES.map((t) => t.genre)));
    return ["All", ...unique];
  }, []);

  const visible = useMemo(() => {
    if (genreFilter === "All") return EXPLORE_TEMPLATES;
    return EXPLORE_TEMPLATES.filter((t) => t.genre === genreFilter);
  }, [genreFilter]);

  const lead = genreFilter === "All" ? visible[0] : null;
  const gridItems = lead ? visible.slice(1) : visible;

  return (
    <div className="p-6 lg:p-8 max-w-6xl mx-auto space-y-7">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-2 max-w-2xl">
          <h1 className="text-2xl lg:text-3xl font-display font-semibold tracking-tight text-white [text-wrap:balance]">
            Style blueprints ready to produce
          </h1>
          <p className="text-sm text-slate-400 leading-relaxed">
            Pick any template to load structured lyrics and tags into the Song Composer, or open its tempo and vibe directly in the Multitrack Studio.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0E1219] border border-white/[0.08] overflow-x-auto shrink-0">
          {genres.map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setGenreFilter(g)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                genreFilter === g
                  ? "bg-[#192230] text-white"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {g}
            </button>
          ))}
        </div>
      </div>

      {/* Featured Lead Blueprint */}
      {lead && (
        <section className="grid grid-cols-1 lg:grid-cols-12 rounded-xl overflow-hidden bg-[#10141C] border border-white/[0.08] items-stretch">
          <div className="lg:col-span-5 relative min-h-[260px]">
            <CoverImage
              src={lead.coverUrl}
              alt={lead.title}
              className="w-full h-full lg:absolute lg:inset-0 rounded-none"
            />
          </div>
          <div className="lg:col-span-7 p-6 lg:p-8 flex flex-col justify-between gap-6">
            <div className="space-y-3">
              <div className="text-xs text-slate-400 flex items-center gap-2 font-mono tabular-nums">
                <span className="font-sans text-[#7DD3FC]">{lead.genre}</span>
                <span aria-hidden="true">·</span>
                <span className="font-sans">{lead.mood}</span>
                <span aria-hidden="true">·</span>
                <span>{lead.bpm} BPM</span>
              </div>
              <h2 className="text-2xl font-display font-semibold text-white">
                {lead.title}
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed max-w-xl">
                {lead.description}
              </p>
              <p className="text-xs text-slate-400 leading-relaxed pt-1">
                {lead.stylePrompt}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-white/[0.06]">
              <span className="text-xs text-slate-500">
                Includes full choir metatags & lyrics
              </span>
              <div className="flex items-center gap-2">
                {onStartInStudio && (
                  <button
                    type="button"
                    onClick={() => onStartInStudio(lead)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] text-slate-100 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                  >
                    <Sliders className="w-3.5 h-3.5 text-[#7DD3FC]" />
                    Arrange in Studio
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onUseTemplate(lead)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#7DD3FC] hover:bg-[#BAE6FD] text-[#0A0D12] text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  Compose Song
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Secondary Grid */}
      <div className={`grid grid-cols-1 md:grid-cols-2 ${lead ? "lg:grid-cols-4" : "lg:grid-cols-3"} gap-5`}>
        {gridItems.map((tpl) => (
          <article
            key={tpl.id}
            className="flex flex-col rounded-xl overflow-hidden bg-[#10141C] border border-white/[0.07] hover:border-white/[0.15] transition-colors"
          >
            <div className="aspect-square w-full overflow-hidden">
              <CoverImage
                src={tpl.coverUrl}
                alt={tpl.title}
                className="w-full h-full rounded-none"
              />
            </div>
            <div className="p-4 flex flex-col flex-1 justify-between gap-4">
              <div className="space-y-1.5">
                <div className="text-[11px] text-slate-400 flex items-center gap-1.5 font-mono tabular-nums">
                  <span className="font-sans">{tpl.genre}</span>
                  <span aria-hidden="true">·</span>
                  <span>{tpl.bpm} BPM</span>
                </div>
                <h3 className="text-base font-display font-semibold text-[#E6ECF5]">
                  {tpl.title}
                </h3>
                <p className="text-xs text-slate-400 leading-relaxed line-clamp-2">
                  {tpl.description}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onUseTemplate(tpl)}
                  className="flex-1 py-2 px-3 rounded-md bg-white/[0.06] hover:bg-[#7DD3FC] hover:text-[#0A0D12] text-xs font-medium text-slate-200 transition-colors flex items-center justify-center gap-1 whitespace-nowrap"
                >
                  Compose Song
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
                {onStartInStudio && (
                  <button
                    type="button"
                    onClick={() => onStartInStudio(tpl)}
                    title="Open blueprint tempo & vibe in Multitrack Studio"
                    aria-label={`Arrange ${tpl.title} in Studio`}
                    className="p-2 rounded-md bg-white/[0.05] hover:bg-white/[0.14] text-slate-300 hover:text-[#7DD3FC] transition-colors shrink-0"
                  >
                    <Sliders className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
