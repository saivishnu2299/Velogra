"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Image from "next/image";
import {
  ArrowUpRightIcon,
  ArrowsClockwiseIcon,
  CaretDownIcon,
  MagnifyingGlassIcon,
  PauseIcon,
  PlayIcon,
  XIcon,
} from "@phosphor-icons/react";
import { templates, makeStarterPreview, type Template } from "./templates";
import { DEFAULT_PARAMS } from "./projects";
import { solarWeave } from "./solar-weave";
import {
  categoryName,
  findStarters,
  nextFeaturedOffset,
} from "./featured-starters";
import { compileProject, prepareRuntime } from "./runtime";

function subscribeMotion(listener: () => void) {
  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  media.addEventListener("change", listener);
  const observer = new MutationObserver(listener);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class"],
  });
  return () => {
    media.removeEventListener("change", listener);
    observer.disconnect();
  };
}
function motionReduced() {
  return (
    window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
    document.documentElement.classList.contains("reduce-motion")
  );
}
function useReducedMotion() {
  return useSyncExternalStore(subscribeMotion, motionReduced, () => true);
}

type PreviewProps = {
  template: Template;
  featured?: boolean;
  paused?: boolean;
  hue?: number;
};

function StarterArt({
  active,
  ...preview
}: PreviewProps & { active: boolean }) {
  const { template, featured } = preview;
  return (
    <span className="starter-art">
      <Image
        src={`/starters/${template.id}.webp`}
        alt=""
        fill
        loading={featured ? "eager" : "lazy"}
        sizes={featured ? "65vw" : "(max-width: 820px) 50vw, 25vw"}
      />
      {active && <AnimatedArt {...preview} />}
    </span>
  );
}

// Unmounting also releases the compiled sketch and bundled p5 source.
function AnimatedArt({
  template,
  featured,
  paused,
  hue = DEFAULT_PARAMS.hue,
}: PreviewProps) {
  const [source, setSource] = useState("");
  const [ready, setReady] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const token = "starter-" + template.id;
  useEffect(() => {
    let alive = true;
    // Skim across several cards without compiling a sketch for every one.
    const timer = setTimeout(
      () => {
        const project = makeStarterPreview(template);
        prepareRuntime(project)
          .then(() => {
            if (alive) setSource(compileProject(project, token));
          })
          .catch(() => {});
      },
      featured ? 0 : 180,
    );
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [featured, template, token]);

  const sync = useCallback(() => {
    if (!featured) return;
    const target = frame.current?.contentWindow;
    target?.postMessage(
      { canvasStudio: token, action: "params", params: { hue } },
      "*",
    );
    target?.postMessage(
      { canvasStudio: token, action: paused ? "pause" : "resume" },
      "*",
    );
  }, [featured, hue, paused, token]);
  useEffect(sync, [sync]);
  if (!source) return null;
  return (
    <iframe
      ref={frame}
      title={`${template.name} animated preview`}
      srcDoc={source}
      sandbox="allow-scripts"
      tabIndex={-1}
      aria-hidden="true"
      style={{ opacity: ready ? 1 : 0 }}
      onLoad={() => {
        sync();
        setReady(true);
      }}
    />
  );
}

const palettes = [
  { name: "Solar", hue: 15, colors: "#ffbe48, #ff4751, #c340ff" },
  { name: "Ocean", hue: 222, colors: "#40f8be, #26bfff, #6945ff" },
  { name: "Orchid", hue: 308, colors: "#ff5ba7, #9856ff, #388eff" },
  { name: "Citrus", hue: 122, colors: "#41edce, #a1f543, #ffb937" },
];

export function FeaturedSketch({
  onRemix,
  busy,
}: {
  onRemix: (template: Template, hue: number) => void;
  busy: boolean;
}) {
  const reduced = useReducedMotion();
  const [playing, setPlaying] = useState<boolean | null>(null);
  const [visible, setVisible] = useState(false);
  const [hue, setHue] = useState(palettes[0].hue);
  const host = useRef<HTMLElement>(null);
  const paused = !(playing ?? !reduced);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) =>
      setVisible(entry.isIntersecting),
    );
    observer.observe(host.current!);
    return () => observer.disconnect();
  }, []);
  return (
    <section className="exhibit" ref={host} aria-label="Featured sketch">
      <div className="exhibit-art">
        <StarterArt
          template={solarWeave}
          featured
          active={visible}
          paused={paused}
          hue={hue}
        />
      </div>
      <div className="exhibit-copy">
        <span className="eyebrow">
          <i /> Featured sketch
        </span>
        <h1>{solarWeave.name}</h1>
        <p>{solarWeave.description}</p>
        <button
          className="remix"
          disabled={busy}
          onClick={() => onRemix(solarWeave, hue)}
        >
          Remix sketch <ArrowUpRightIcon size={17} weight="bold" />
        </button>
      </div>
      <div
        className="exhibit-tools"
        role="group"
        aria-label="Featured sketch controls"
      >
        {palettes.map((palette) => (
          <button
            key={palette.name}
            aria-label={palette.name + " palette"}
            title={palette.name}
            aria-pressed={palette.hue === hue}
            onClick={() => setHue(palette.hue)}
          >
            <span
              style={{
                background: `linear-gradient(135deg, ${palette.colors})`,
              }}
            />
          </button>
        ))}
        <button
          className="exhibit-play"
          aria-label={paused ? "Play preview" : "Pause preview"}
          title={paused ? "Play" : "Pause"}
          onClick={() => setPlaying(paused)}
        >
          {paused ? (
            <PlayIcon weight="fill" size={16} />
          ) : (
            <PauseIcon weight="fill" size={16} />
          )}
        </button>
      </div>
    </section>
  );
}

export function LibrarySearch({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const clear = () => {
    onChange("");
    input.current?.focus();
  };
  return (
    <div className="library-search">
      <MagnifyingGlassIcon size={17} aria-hidden="true" />
      <input
        ref={input}
        aria-label={label}
        placeholder={label + "…"}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && value) {
            e.stopPropagation();
            clear();
          }
        }}
      />
      {value && (
        <button aria-label="Clear search" onClick={clear}>
          <XIcon size={15} />
        </button>
      )}
    </div>
  );
}

export function StarterGallery({
  onSelect,
  busy = false,
  expanded = false,
}: {
  onSelect: (template: Template) => void;
  busy?: boolean;
  expanded?: boolean;
}) {
  const [category, setCategory] = useState("");
  const [search, setSearch] = useState("");
  const [active, setActive] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);
  const reduced = useReducedMotion();
  const visible = findStarters(search, category, offset);
  const filtered = search.trim() || category;
  return (
    <section className="starter-collection" aria-label="Starter sketches">
      <div className="collection-heading">
        {!expanded && (
          <h2>
            Starter sketches <span>{visible.length}</span>
          </h2>
        )}
        <div className="library-toolbar">
          <LibrarySearch
            label="Search starters"
            value={search}
            onChange={setSearch}
          />
          <label className="library-sort">
            <select
              aria-label="Filter starters"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
            >
              <option value="">All categories</option>
              {[...new Set(templates.map((t) => t.category))]
                .sort()
                .map((item) => (
                  <option key={item} value={item}>
                    {categoryName(item)}
                  </option>
                ))}
            </select>
            <CaretDownIcon size={13} />
          </label>
          {!filtered && (
            <button
              className="icon-button cycle-starters"
              title="Rotate featured starters"
              aria-label="More inspiration"
              onClick={() => setOffset(nextFeaturedOffset(offset))}
            >
              <ArrowsClockwiseIcon size={18} />
            </button>
          )}
        </div>
      </div>
      <span className="sr-only" role="status">
        {visible.length}{" "}
        {visible.length === 1 ? "starter sketch" : "starter sketches"}
      </span>
      {visible.length === 0 && (
        <div className="library-empty">
          <h2>No matching starters</h2>
          <button
            className="outline-button"
            onClick={() => {
              setCategory("");
              setSearch("");
            }}
          >
            Clear filters
          </button>
        </div>
      )}
      <div className="art-grid">
        {visible.map((template) => (
          <button
            className="starter-card"
            key={template.id}
            disabled={busy}
            onClick={() => onSelect(template)}
            onPointerEnter={(e) => {
              if (e.pointerType === "mouse") setActive(template.id);
            }}
            onPointerLeave={() => setActive(null)}
            onFocus={() => setActive(template.id)}
            onBlur={() => setActive(null)}
            aria-label={`Start ${template.name}`}
            aria-describedby={`description-${template.id}`}
          >
            <StarterArt
              template={template}
              active={!reduced && active === template.id}
            />
            <span className="starter-caption">
              <strong>{template.name}</strong>
              <ArrowUpRightIcon size={17} />
              <span
                className="starter-description"
                id={`description-${template.id}`}
              >
                {categoryName(template.category)} · {template.description}
              </span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
