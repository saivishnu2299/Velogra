"use client";

import { useRef, useState } from "react";
import {
  ArrowCounterClockwiseIcon,
  ArrowClockwiseIcon,
  ShuffleIcon,
  PlusIcon,
  XIcon,
  CheckIcon,
} from "@phosphor-icons/react";
import { DEFAULT_PARAMS } from "./projects";
import type { Template } from "./templates";
import {
  MAX_VARIATIONS,
  ranges,
  sameSettings,
  shuffleSettings,
  type Parameters,
} from "./variations";

function ParameterInput({
  label,
  name,
  value,
  change,
  commit,
}: {
  label: string;
  name: keyof Parameters;
  value: number;
  change: (next: number) => void;
  commit: () => void;
}) {
  const [min, max] = ranges[name];
  const [text, setText] = useState<string | null>(null);
  const hue = name === "hue";
  const percent = ((value - min) / (max - min)) * 100;
  return (
    <div className={`parameter ${hue ? "hue" : ""}`}>
      <label htmlFor={`slider-${name}`}>{label}</label>
      <input
        id={`slider-${name}`}
        type="range"
        min={min}
        max={max}
        value={value}
        aria-label={
          hue ? "Color hue" : name === "speed" ? "Motion speed" : label
        }
        style={
          { "--progress": percent + "%", "--hue": value } as React.CSSProperties
        }
        onChange={(e) => change(e.target.valueAsNumber)}
        onPointerUp={commit}
        onPointerCancel={commit}
        onKeyUp={commit}
        onBlur={commit}
      />
      <input
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        aria-label={label + " value"}
        value={text ?? value}
        onFocus={(e) => e.target.select()}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") {
            setText(null);
            e.preventDefault();
          }
        }}
        onBlur={(e) => {
          const next = e.target.valueAsNumber;
          if (Number.isFinite(next) && next !== value)
            change(Math.max(min, Math.min(max, Math.round(next))));
          setText(null);
          commit();
        }}
      />
    </div>
  );
}

export function VisualControls({
  params,
  variations,
  template,
  onChange,
  onSave,
  onClose,
  hidden,
}: {
  params: Parameters;
  variations: Parameters[];
  template?: Template;
  onChange: (value: Parameters) => void;
  onSave: (list: Parameters[]) => void;
  onClose: () => void;
  hidden: boolean;
}) {
  const [past, setPast] = useState<Parameters[]>([]);
  const [future, setFuture] = useState<Parameters[]>([]);
  // A continuous slider gesture is a single undo step, regardless of frame rate.
  const gesture = useRef<{ start: Parameters; end: Parameters } | null>(null);
  const change = (value: Parameters) => {
    gesture.current = { start: gesture.current?.start ?? params, end: value };
    onChange(value);
  };
  const commit = () => {
    const edit = gesture.current;
    gesture.current = null;
    if (!edit || sameSettings(edit.start, edit.end)) return;
    setPast((history) => [...history.slice(-49), edit.start]);
    setFuture([]);
  };
  const apply = (value: Parameters) => {
    change(value);
    commit();
  };
  const motion = !["brush", "blank", "sound"].includes(template?.id ?? "");
  const detailLabel =
    template?.id === "brush"
      ? "Brush size"
      : template?.id === "blank"
        ? "Size"
        : "Detail";
  const defaults = {
    ...DEFAULT_PARAMS,
    hue: template?.hue ?? DEFAULT_PARAMS.hue,
  };
  const saved = variations.some((item) => sameSettings(params, item));
  const full = variations.length >= MAX_VARIATIONS;
  return (
    <aside
      className="visual-controls"
      aria-label="Visual controls"
      hidden={hidden}
    >
      <div className="controls-title">
        <h2>Controls</h2>
        <button
          className="icon-button"
          disabled={!past.length}
          aria-label="Undo controls"
          title="Undo controls"
          onClick={() => {
            setPast(past.slice(0, -1));
            setFuture([...future, params]);
            onChange(past[past.length - 1]);
          }}
        >
          <ArrowCounterClockwiseIcon size={17} />
        </button>
        <button
          className="icon-button"
          disabled={!future.length}
          aria-label="Redo controls"
          title="Redo controls"
          onClick={() => {
            setFuture(future.slice(0, -1));
            setPast([...past, params]);
            onChange(future[future.length - 1]);
          }}
        >
          <ArrowClockwiseIcon size={17} />
        </button>
        <button
          className="icon-button"
          onClick={onClose}
          aria-label="Close controls"
          title="Close controls"
        >
          <XIcon size={16} />
        </button>
      </div>
      <div className="parameter-grid">
        {(["hue", "density", "speed"] as const).map((name) => {
          if (!motion && name === "speed") return null;
          const label =
            name === "hue"
              ? "Color"
              : name === "speed"
                ? "Motion"
                : detailLabel;
          return (
            <ParameterInput
              key={name}
              label={label}
              name={name}
              value={params[name]}
              change={(value) => change({ ...params, [name]: value })}
              commit={commit}
            />
          );
        })}
      </div>
      <div className="variation-actions">
        <button
          className="outline-button"
          onClick={() => apply(shuffleSettings(params, motion))}
        >
          <ShuffleIcon size={16} /> Shuffle
        </button>
        <button
          disabled={sameSettings(defaults, params)}
          onClick={() => apply(defaults)}
        >
          Reset
        </button>
      </div>
      <section className="variations">
        <div className="variations-title">
          <h3>Variations</h3>
          <button
            disabled={saved || full}
            onClick={() => onSave([...variations, params])}
            aria-label="Save variation"
            title="Save these settings"
          >
            {saved ? <CheckIcon size={15} /> : <PlusIcon size={15} />}{" "}
            {saved ? "Saved" : "Save"}
          </button>
        </div>
        {!variations.length && (
          <p>Save a set of controls to try it again later.</p>
        )}
        {!!variations.length && (
          <div className="variation-labels" aria-hidden="true">
            <span>Color</span>
            <span>{detailLabel}</span>
            {motion && <span>Motion</span>}
          </div>
        )}
        {variations.map((item, i) => (
          <div
            className="variation"
            key={`${item.hue}/${item.density}/${item.speed}`}
          >
            <button
              aria-pressed={sameSettings(item, params)}
              aria-label={`Apply variation ${i + 1}, color ${item.hue}, ${detailLabel.toLowerCase()} ${item.density}${motion ? ", motion " + item.speed : ""}`}
              onClick={() => apply(item)}
            >
              <i style={{ background: `hsl(${item.hue} 80% 62%)` }} />
              <span>{item.hue}°</span>
              <span>{item.density}</span>
              {motion && <span>{item.speed}</span>}
            </button>
            <button
              className="icon-button"
              aria-label={`Remove variation ${i + 1}`}
              title="Remove variation"
              onClick={() =>
                onSave(variations.filter((_, index) => index !== i))
              }
            >
              <XIcon size={14} />
            </button>
          </div>
        ))}
        {full && <p>Remove a variation to save another.</p>}
      </section>
      {template && <p className="control-hint">{template.tip}</p>}
    </aside>
  );
}
