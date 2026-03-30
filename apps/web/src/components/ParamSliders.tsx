"use client";

import { useCallback } from "react";
import type { GridParams, HalftoneParams, HalftoneShape } from "@repo/shared";

interface GridProps {
  style: "GRID";
  params: GridParams;
  onChange: (params: GridParams) => void;
}

interface HalftoneProps {
  style: "HALFTONE";
  params: HalftoneParams;
  onChange: (params: HalftoneParams) => void;
}

type Props = GridProps | HalftoneProps;

function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
  unit,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  unit?: string;
}) {
  const displayValue = step < 1 ? value.toFixed(1) : value;
  return (
    <div>
      <div className="flex items-center justify-between text-sm">
        <label className="font-medium text-gray-700">{label}</label>
        <span className="tabular-nums text-gray-500">
          {displayValue}
          {unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => {
          const raw = Number(e.target.value);
          // Round to step precision to avoid floating point issues
          const precision = step < 1 ? Math.ceil(-Math.log10(step)) : 0;
          const rounded = Number(raw.toFixed(precision));
          onChange(rounded);
        }}
        className="mt-1 w-full accent-brand-600"
      />
    </div>
  );
}

function ColorPicker({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  // Ensure value is always a valid 7-char hex string for the color input
  const safeValue = /^#[0-9a-fA-F]{6}$/.test(value) ? value : "#000000";
  return (
    <div className="flex items-center gap-2">
      <label className="text-sm font-medium text-gray-700">{label}</label>
      <input
        type="color"
        value={safeValue}
        onChange={(e) => onChange(e.target.value)}
        className="h-8 w-8 cursor-pointer rounded border-0"
      />
      <span className="text-xs text-gray-400">{value}</span>
    </div>
  );
}

function Toggle({
  label,
  value,
  onChange,
  description,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
  description?: string;
}) {
  return (
    <div className="flex items-center justify-between">
      <div>
        <label className="text-sm font-medium text-gray-700">{label}</label>
        {description && (
          <p className="text-xs text-gray-400">{description}</p>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={value}
        onClick={() => onChange(!value)}
        className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
          value ? "bg-brand-600" : "bg-gray-300"
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
            value ? "translate-x-6" : "translate-x-1"
          }`}
        />
      </button>
    </div>
  );
}

function ShapePicker<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string; icon: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div>
      <label className="text-sm font-medium text-gray-700">{label}</label>
      <div className="mt-1 flex gap-2">
        {options.map((opt) => (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`flex h-10 w-10 items-center justify-center rounded-lg border-2 text-lg transition-all ${
              value === opt.value
                ? "border-brand-600 bg-brand-50 text-brand-700"
                : "border-gray-200 bg-white text-gray-500 hover:border-gray-300"
            }`}
            title={opt.label}
          >
            {opt.icon}
          </button>
        ))}
      </div>
    </div>
  );
}

const HALFTONE_SHAPES: { value: HalftoneShape; label: string; icon: string }[] = [
  { value: "circle", label: "Circle", icon: "●" },
  { value: "square", label: "Square", icon: "■" },
  { value: "diamond", label: "Diamond", icon: "◆" },
];

export function ParamSliders(props: Props) {
  // Delegate to dedicated sub-components so hooks are never called
  // conditionally — each sub-component has its own stable hook lifecycle.
  if (props.style === "GRID") {
    return <GridSliders params={props.params} onChange={props.onChange} />;
  }
  return <HalftoneSliders params={props.params} onChange={props.onChange} />;
}

function GridSliders({
  params,
  onChange,
}: {
  params: GridParams;
  onChange: (p: GridParams) => void;
}) {
  const update = useCallback(
    (patch: Partial<GridParams>) => {
      onChange(Object.assign({}, params, patch));
    },
    [params, onChange]
  );

    return (
      <div className="card space-y-4">
        <h3 className="text-sm font-semibold text-gray-900">Grid Settings</h3>

        <Slider
          label="Grid Size"
          value={params.gridSize}
          min={4}
          max={30}
          step={2}
          unit="px"
          onChange={(v) => update({ gridSize: v })}
        />

        <Slider
          label="Line Width"
          value={params.lineWidth}
          min={0}
          max={5}
          step={1}
          unit="px"
          onChange={(v) => update({ lineWidth: v })}
        />

        <Slider
          label="Intensity"
          value={params.intensity}
          min={1}
          max={10}
          step={1}
          onChange={(v) => update({ intensity: v })}
        />

        <Slider
          label="Contrast"
          value={params.contrast}
          min={0.5}
          max={2.5}
          step={0.1}
          onChange={(v) => update({ contrast: v })}
        />

        <Slider
          label="Brightness"
          value={params.brightness}
          min={0.5}
          max={2.0}
          step={0.1}
          onChange={(v) => update({ brightness: v })}
        />

        <Toggle
          label="Color Mode"
          value={params.colorMode}
          onChange={(v) => update({ colorMode: v })}
          description="Use original image colours"
        />

        <div className="flex gap-6">
          <ColorPicker
            label="Background"
            value={params.backgroundColor}
            onChange={(v) => update({ backgroundColor: v })}
          />
          <ColorPicker
            label="Line Color"
            value={params.lineColor}
            onChange={(v) => update({ lineColor: v })}
          />
          {!params.colorMode && (
            <ColorPicker
              label="Fill"
              value={params.fillColor}
              onChange={(v) => update({ fillColor: v })}
            />
          )}
        </div>
      </div>
    );
}

function HalftoneSliders({
  params,
  onChange,
}: {
  params: HalftoneParams;
  onChange: (p: HalftoneParams) => void;
}) {
  const update = useCallback(
    (patch: Partial<HalftoneParams>) => {
      const next = Object.assign({}, params, patch);
      // Clamp maxRadius so it never exceeds half of dotSpacing
      if (next.maxRadius > Math.floor(next.dotSpacing / 2)) {
        next.maxRadius = Math.floor(next.dotSpacing / 2);
      }
      if (next.maxRadius < 1) {
        next.maxRadius = 1;
      }
      onChange(next);
    },
    [params, onChange]
  );

  const maxAllowedRadius = Math.floor(params.dotSpacing / 2);

  return (
    <div className="card space-y-4">
      <h3 className="text-sm font-semibold text-gray-900">
        Halftone Settings
      </h3>

      <Slider
        label="Dot Spacing"
        value={params.dotSpacing}
        min={4}
        max={20}
        step={1}
        unit="px"
        onChange={(v) => update({ dotSpacing: v })}
      />

      <Slider
        label="Max Radius"
        value={Math.min(params.maxRadius, maxAllowedRadius)}
        min={1}
        max={Math.max(maxAllowedRadius, 1)}
        step={1}
        unit="px"
        onChange={(v) => update({ maxRadius: v })}
      />

      <ShapePicker
        label="Dot Shape"
        options={HALFTONE_SHAPES}
        value={params.shape}
        onChange={(v) => update({ shape: v })}
      />

      <Slider
        label="Screen Angle"
        value={params.angle}
        min={0}
        max={90}
        step={5}
        unit="°"
        onChange={(v) => update({ angle: v })}
      />

      <Slider
        label="Gamma"
        value={params.gamma}
        min={0.5}
        max={3.0}
        step={0.1}
        onChange={(v) => update({ gamma: v })}
      />

      <Slider
        label="Contrast"
        value={params.contrast}
        min={0.5}
        max={2.5}
        step={0.1}
        onChange={(v) => update({ contrast: v })}
      />

      <Slider
        label="Brightness"
        value={params.brightness}
        min={0.5}
        max={2.0}
        step={0.1}
        onChange={(v) => update({ brightness: v })}
      />

      <Toggle
        label="Color Mode"
        value={params.colorMode}
        onChange={(v) => update({ colorMode: v })}
        description="Use original image colours"
      />

      <div className="flex gap-6">
        <ColorPicker
          label="Background"
          value={params.backgroundColor}
          onChange={(v) => update({ backgroundColor: v })}
        />
        {!params.colorMode && (
          <ColorPicker
            label="Dot Color"
            value={params.dotColor}
            onChange={(v) => update({ dotColor: v })}
          />
        )}
      </div>
    </div>
  );
}
