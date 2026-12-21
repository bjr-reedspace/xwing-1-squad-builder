import React from 'react';
import { Check, X } from 'lucide-react';
import { OBSTACLES, imageUrl } from '../data/catalog';

interface ObstaclePickerProps {
  selected: string[];
  onChange: (next: string[]) => void;
}

export const ObstaclePicker: React.FC<ObstaclePickerProps> = ({ selected, onChange }) => {
  const toggle = (id: string) => {
    if (selected.includes(id)) {
      onChange(selected.filter((x) => x !== id));
    } else if (selected.length < 3) {
      onChange([...selected, id]);
    }
  };

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h3 className="font-display text-sm font-semibold uppercase text-slate-200">
            Obstacles ({selected.length}/3)
          </h3>
          <p className="text-xs text-slate-400">
            Select up to 3 asteroids or debris clouds for your squadron.
          </p>
        </div>
        {selected.length > 0 && (
          <button
            type="button"
            onClick={() => onChange([])}
            className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2 py-1 text-xs text-slate-300 hover:bg-slate-800"
          >
            <X className="h-3.5 w-3.5" />
            Clear
          </button>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {OBSTACLES.map((obs) => {
          const active = selected.includes(obs.id);
          const disabled = !active && selected.length >= 3;
          return (
            <button
              key={obs.id}
              type="button"
              disabled={disabled}
              onClick={() => toggle(obs.id)}
              title={`${obs.name} (${obs.source})`}
              className={`group relative flex flex-col items-center rounded-lg border p-2 text-center transition ${
                active
                  ? 'border-sky-400 bg-sky-500/15 ring-1 ring-sky-400/50'
                  : disabled
                    ? 'cursor-not-allowed border-slate-800/60 bg-slate-950/30 opacity-40'
                    : 'border-slate-800 bg-slate-950/60 hover:border-slate-600'
              }`}
            >
              {active && (
                <span className="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-sky-500 text-slate-950">
                  <Check className="h-3 w-3 stroke-[3]" />
                </span>
              )}
              <img
                src={imageUrl(obs.image)}
                alt={obs.name}
                className="h-14 w-14 object-contain"
              />
              <span className="mt-1 line-clamp-1 text-[10px] font-medium text-slate-300">
                {obs.name}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
