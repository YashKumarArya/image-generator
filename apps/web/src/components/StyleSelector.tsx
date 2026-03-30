"use client";

interface Props {
  selected: "GRID" | "HALFTONE";
  onChange: (style: "GRID" | "HALFTONE") => void;
}

const styles = [
  {
    id: "GRID" as const,
    label: "Grid Portrait",
    description: "Pixelated grid of squares sized by brightness",
    icon: "🔲",
  },
  {
    id: "HALFTONE" as const,
    label: "Halftone",
    description: "Classic halftone dots pattern",
    icon: "⚫",
  },
];

export function StyleSelector({ selected, onChange }: Props) {
  return (
    <div className="grid grid-cols-2 gap-3">
      {styles.map((s) => (
        <button
          key={s.id}
          type="button"
          onClick={() => onChange(s.id)}
          className={`card text-left transition-all ${
            selected === s.id
              ? "ring-2 ring-brand-500 border-brand-200"
              : "hover:border-gray-200"
          }`}
        >
          <span className="text-2xl">{s.icon}</span>
          <p className="mt-2 text-sm font-semibold text-gray-900">{s.label}</p>
          <p className="mt-0.5 text-xs text-gray-500">{s.description}</p>
        </button>
      ))}
    </div>
  );
}
