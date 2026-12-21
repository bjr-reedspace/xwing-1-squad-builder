import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  ChevronDown,
  ChevronUp,
  FolderOpen,
  Plus,
  Printer,
  RotateCcw,
  Share2,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import {
  FACTION_META,
  GAME_MODE_META,
  PILOTS_BY_ID,
  SHIPS_BY_NAME,
  getPilotsForShip,
  getShipsForFaction,
} from '../data/catalog';
import {
  computeEpicPoints,
  computeSquadPoints,
  createEmptySquad,
  getEquippedUpgrades,
  validateSquad,
} from '../engine/rules';
import { trackAuditEvent } from '../engine/api';
import {
  MAX_NOTES_LEN,
  MAX_POINTS,
  MAX_SQUAD_NAME_LEN,
  MIN_POINTS,
  clampPoints,
} from '../engine/sanitize';
import type { CollectionCounts, GameMode, Squad, SquadShip } from '../types/xwing';
import { CardPreviewPane, type PreviewTarget } from './CardPreviewPane';
import { ObstaclePicker } from './ObstaclePicker';
import { ShipCard } from './ShipCard';
import { XwsShareModal } from './XwsShareModal';

interface SquadBuilderViewProps {
  squad: Squad;
  savedSquads: Squad[];
  collection: CollectionCounts;
  canEdit: boolean;
  onChangeSquad: (next: Squad) => void;
  onSaveSquad: (squad: Squad) => Promise<{ ok: boolean; error?: string }>;
  onLoadSquad: (squad: Squad) => void;
  onDeleteSavedSquad: (id: string) => void;
}

export const SquadBuilderView: React.FC<SquadBuilderViewProps> = ({
  squad,
  savedSquads,
  collection,
  canEdit,
  onChangeSquad,
  onSaveSquad,
  onLoadSquad,
  onDeleteSavedSquad,
}) => {
  const [preview, setPreview] = useState<PreviewTarget>(null);
  const [showObstacles, setShowObstacles] = useState(false);
  const [showShare, setShowShare] = useState(false);
  const [showSavedDrawer, setShowSavedDrawer] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [shipFilter, setShipFilter] = useState('');

  const modeMeta = GAME_MODE_META[squad.mode];
  const factionMeta = FACTION_META[squad.faction];
  const availableShips = useMemo(
    () => getShipsForFaction(squad.faction, modeMeta.allowHuge),
    [squad.faction, modeMeta.allowHuge],
  );
  const filteredShips = useMemo(() => {
    const q = shipFilter.trim().toLowerCase();
    if (!q) return availableShips;
    return availableShips.filter((s) => s.name.toLowerCase().includes(q));
  }, [availableShips, shipFilter]);

  const totalPoints = computeSquadPoints(squad);
  const remainingPoints = squad.maxPoints - totalPoints;
  const epicPoints = computeEpicPoints(squad);
  const issues = useMemo(() => validateSquad(squad, collection), [squad, collection]);
  const errors = issues.filter((i) => i.severity === 'error');
  const warnings = issues.filter((i) => i.severity === 'warning');

  const addShip = (shipName: string) => {
    const pilots = getPilotsForShip(shipName, squad.faction);
    const defaultPilot = pilots[0] ?? null;
    const ship = SHIPS_BY_NAME.get(shipName);
    const newShip: SquadShip = {
      uid: `ship-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      shipName,
      pilotId: defaultPilot ? defaultPilot.id : null,
      upgrades: {},
    };
    onChangeSquad({
      ...squad,
      ships: [...squad.ships, newShip],
      updatedAt: new Date().toISOString(),
    });
    if (ship && defaultPilot) {
      setPreview({ kind: 'pilot', ship, pilot: defaultPilot, equipped: [] });
    }
  };

  const updateShip = (uid: string, updated: SquadShip) => {
    onChangeSquad({
      ...squad,
      ships: squad.ships.map((s) => (s.uid === uid ? updated : s)),
      updatedAt: new Date().toISOString(),
    });
  };

  const cloneShip = (ss: SquadShip) => {
    const copy: SquadShip = {
      ...ss,
      uid: `ship-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      upgrades: { ...ss.upgrades },
    };
    onChangeSquad({
      ...squad,
      ships: [...squad.ships, copy],
      updatedAt: new Date().toISOString(),
    });
  };

  const removeShip = (uid: string) => {
    onChangeSquad({
      ...squad,
      ships: squad.ships.filter((s) => s.uid !== uid),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleModeChange = (mode: GameMode) => {
    onChangeSquad({
      ...squad,
      mode,
      maxPoints: GAME_MODE_META[mode].defaultPoints,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleSave = async () => {
    const res = await onSaveSquad({ ...squad, updatedAt: new Date().toISOString() });
    if (res.ok) {
      setSaveError(null);
      setJustSaved(true);
      window.setTimeout(() => setJustSaved(false), 1600);
    } else {
      setSaveError(res.error ?? 'Unable to save squadron.');
    }
  };

  const progressPct = Math.min(100, squad.maxPoints > 0 ? (totalPoints / squad.maxPoints) * 100 : 0);

  return (
    <div className="space-y-4">
      {/* Squad Command Header */}
      <div className={`rounded-2xl border bg-slate-900/80 p-4 shadow-lg ${factionMeta.border}`}>
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-[200px] flex-1">
            <input
              type="text"
              aria-label="Squadron Name"
              maxLength={MAX_SQUAD_NAME_LEN}
              value={squad.name}
              onChange={(e) =>
                onChangeSquad({ ...squad, name: e.target.value.slice(0, MAX_SQUAD_NAME_LEN) })
              }
              placeholder="Name your squadron..."
              className="font-display w-full rounded-lg border border-transparent bg-transparent px-2 py-1 text-xl font-bold uppercase text-white transition hover:border-slate-700 focus:border-sky-500 focus:bg-slate-950 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Game Mode"
              value={squad.mode}
              onChange={(e) => handleModeChange(e.target.value as GameMode)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-semibold text-slate-200 focus:border-sky-500 focus:outline-none"
            >
              {Object.entries(GAME_MODE_META).map(([key, meta]) => (
                <option key={key} value={key}>
                  {meta.label}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1">
              <span
                className={`font-mono text-base font-bold ${
                  remainingPoints < 0 ? 'text-rose-400' : 'text-amber-300'
                }`}
              >
                {totalPoints}
              </span>
              <span className="text-xs text-slate-500">/</span>
              <input
                type="number"
                aria-label="Max Points"
                min={MIN_POINTS}
                max={MAX_POINTS}
                value={squad.maxPoints}
                onChange={(e) =>
                  onChangeSquad({
                    ...squad,
                    maxPoints: clampPoints(Number(e.target.value), 100),
                  })
                }
                className="w-14 bg-transparent font-mono text-sm font-semibold text-slate-200 focus:outline-none"
              />
              <span className="text-[11px] text-slate-400">
                ({remainingPoints >= 0 ? `${remainingPoints} left` : `${Math.abs(remainingPoints)} over`})
              </span>
            </div>

            {modeMeta.allowHuge && (
              <span className="rounded-lg border border-purple-500/40 bg-purple-950/40 px-2.5 py-1 font-mono text-xs font-semibold text-purple-300">
                Epic {epicPoints}/{modeMeta.maxEpicPoints}
              </span>
            )}
          </div>
        </div>

        {/* Points Progress Bar */}
        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
          <div
            className={`h-full transition-all ${
              remainingPoints < 0
                ? 'bg-rose-500'
                : remainingPoints === 0
                  ? 'bg-emerald-400'
                  : 'bg-sky-400'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Action Toolbar */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!canEdit}
            title={canEdit ? 'Save squadron to your account' : 'Viewer role is read-only'}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Bookmark className="h-3.5 w-3.5" />
            {justSaved ? 'Saved!' : 'Save Squad'}
          </button>
          <button
            type="button"
            onClick={() => setShowSavedDrawer((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            Saved ({savedSquads.length})
          </button>
          <button
            type="button"
            onClick={() => setShowShare(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
          >
            <Share2 className="h-3.5 w-3.5" />
            Share / XWS
          </button>
          <button
            type="button"
            onClick={() => {
              trackAuditEvent('squad.print', squad.name);
              window.print();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </button>
          <button
            type="button"
            onClick={() => setShowObstacles((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
          >
            Obstacles ({squad.obstacles.length}/3)
            {showObstacles ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => {
              trackAuditEvent('squad.new', squad.faction);
              onChangeSquad(createEmptySquad(squad.faction));
            }}
            className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-950/40 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-900/50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            New Squad
          </button>
        </div>

        {/* Saved Squads Inline Drawer */}
        {showSavedDrawer && (
          <div className="mt-3 rounded-xl border border-slate-800 bg-slate-950/80 p-3">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
              Saved Squadrons (Account Storage)
            </div>
            {savedSquads.length === 0 ? (
              <p className="text-xs text-slate-500">No saved squadrons yet. Click “Save Squad” to store your current list.</p>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {savedSquads.map((sq) => (
                  <div
                    key={sq.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900 px-3 py-2"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onLoadSquad(sq);
                        setShowSavedDrawer(false);
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="truncate text-xs font-bold text-slate-100 hover:text-sky-300">
                        {sq.name}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {FACTION_META[sq.faction].short} • {computeSquadPoints(sq)}/{sq.maxPoints} pts •{' '}
                        {sq.ships.length} ships
                      </div>
                    </button>
                    {canEdit && (
                      <button
                        type="button"
                        title="Delete saved squad"
                        onClick={() => onDeleteSavedSquad(sq.id)}
                        className="rounded p-1 text-slate-500 hover:bg-rose-950 hover:text-rose-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Validation Alerts */}
        {(saveError || errors.length > 0 || warnings.length > 0) && (
          <div className="mt-3 space-y-1.5">
            {saveError && (
              <div className="flex items-center gap-2 rounded-lg border border-rose-500/40 bg-rose-950/50 px-3 py-1.5 text-xs text-rose-200">
                <ShieldAlert className="h-4 w-4 shrink-0 text-rose-400" />
                {saveError}
              </div>
            )}
            {errors.map((err, i) => (
              <div
                key={`err-${i}`}
                className="flex items-center gap-2 rounded-lg border border-rose-500/40 bg-rose-950/50 px-3 py-1.5 text-xs text-rose-200"
              >
                <ShieldAlert className="h-4 w-4 shrink-0 text-rose-400" />
                {err.message}
              </div>
            ))}
            {warnings.map((warn, i) => (
              <div
                key={`warn-${i}`}
                className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-950/40 px-3 py-1.5 text-xs text-amber-200"
              >
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
                {warn.message}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Main 2-column Builder Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          {/* Quick Ship Adder */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="font-display text-xs font-semibold uppercase tracking-wider text-slate-400">
                Add Ship to {squad.faction}
              </span>
              <input
                type="text"
                value={shipFilter}
                onChange={(e) => setShipFilter(e.target.value)}
                placeholder="Filter ships..."
                className="w-40 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {filteredShips.map((ship) => (
                <button
                  key={ship.id}
                  type="button"
                  onClick={() => addShip(ship.name)}
                  onMouseEnter={() => setPreview({ kind: 'ship', ship })}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-950/80 px-2.5 py-1 text-xs font-medium text-slate-200 transition hover:border-sky-500/60 hover:bg-slate-800 hover:text-white"
                >
                  <Plus className="h-3 w-3 text-sky-400" />
                  {ship.name}
                </button>
              ))}
            </div>
          </div>

          {/* Active Ships */}
          {squad.ships.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 bg-slate-900/30 p-10 text-center">
              <p className="font-display text-sm uppercase text-slate-400">
                Squadron Bay Empty
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Pick a ship above to deploy your first pilot, or import an XWS list via Share / XWS.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {squad.ships.map((ss) => (
                <ShipCard
                  key={ss.uid}
                  squadShip={ss}
                  faction={squad.faction}
                  allowHuge={modeMeta.allowHuge}
                  onUpdate={(updated) => updateShip(ss.uid, updated)}
                  onClone={() => cloneShip(ss)}
                  onRemove={() => removeShip(ss.uid)}
                  onPreview={setPreview}
                />
              ))}
            </div>
          )}

          {showObstacles && (
            <ObstaclePicker
              selected={squad.obstacles}
              onChange={(obstacles) => onChangeSquad({ ...squad, obstacles })}
            />
          )}

          {/* Squad Notes */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3">
            <label className="mb-1.5 block font-display text-xs font-semibold uppercase text-slate-400">
              Squadron Notes &amp; Strategy
            </label>
            <textarea
              rows={2}
              maxLength={MAX_NOTES_LEN}
              value={squad.notes}
              onChange={(e) =>
                onChangeSquad({ ...squad, notes: e.target.value.slice(0, MAX_NOTES_LEN) })
              }
              placeholder="Deployment formation, target priority, combo reminders..."
              className="w-full rounded-lg border border-slate-800 bg-slate-950/80 p-2 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
            />
          </div>
        </div>

        {/* Sticky Inspector Column */}
        <div className="lg:col-span-4">
          <div className="sticky top-20">
            <CardPreviewPane
              target={
                preview ??
                (() => {
                  const first = squad.ships[0];
                  if (!first || first.pilotId === null) return null;
                  const ship = SHIPS_BY_NAME.get(first.shipName);
                  const pilot = PILOTS_BY_ID.get(first.pilotId);
                  if (!ship || !pilot) return null;
                  return {
                    kind: 'pilot',
                    ship,
                    pilot,
                    equipped: getEquippedUpgrades(first),
                  };
                })()
              }
            />
          </div>
        </div>
      </div>

      {showShare && (
        <XwsShareModal
          squad={squad}
          onClose={() => setShowShare(false)}
          onImport={(imported) => onChangeSquad(imported)}
        />
      )}
    </div>
  );
};
