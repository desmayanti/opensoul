"use client";

import { useState } from "react";
import { CheckCircle2, MapPin, Pin, Plus, Trash2 } from "lucide-react";
import type {
  ActiveSceneState,
  AutonomousCharacterState,
  CharacterPromise,
  RelationshipMemoryRecord,
  StoryMemoryEvent,
  WorldEntityCategory,
  WorldMemoryEntity,
} from "@/types";
import { extractKeywords, formatRelativeAge } from "@/lib/memoryEngine";
import { cn, uid } from "@/lib/utils";

interface MemoryInspectorProps {
  storyEvents: StoryMemoryEvent[];
  worldEntities: WorldMemoryEntity[];
  relationship: RelationshipMemoryRecord;
  scene: ActiveSceneState;
  autonomy: AutonomousCharacterState;
  onUpdateStory: (next: StoryMemoryEvent[]) => void;
  onUpdateWorld: (next: WorldMemoryEntity[]) => void;
  onUpdateRelationship: (next: RelationshipMemoryRecord) => void;
  onUpdateScene: (next: ActiveSceneState) => void;
  onUpdateAutonomy: (next: AutonomousCharacterState) => void;
}

export function MemoryInspector({
  storyEvents,
  worldEntities,
  relationship,
  scene,
  autonomy,
  onUpdateStory,
  onUpdateWorld,
  onUpdateRelationship,
  onUpdateScene,
  onUpdateAutonomy,
}: MemoryInspectorProps) {
  const [tab, setTab] = useState<"memory" | "scene">("memory");
  const [newStory, setNewStory] = useState("");
  const [newWorldName, setNewWorldName] = useState("");
  const [newWorldDetails, setNewWorldDetails] = useState("");
  const [newWorldCat, setNewWorldCat] = useState<WorldEntityCategory>("place");
  const [newRelNote, setNewRelNote] = useState("");
  const [newKnows, setNewKnows] = useState("");
  const [newDoesNotKnow, setNewDoesNotKnow] = useState("");
  const [newPromise, setNewPromise] = useState("");

  const addStory = () => {
    const clean = newStory.trim();
    if (!clean) return;
    const now = new Date().toISOString();
    onUpdateStory([
      {
        id: uid("evt"),
        summary: clean,
        keywords: extractKeywords(clean),
        importance: 4,
        createdAt: now,
        updatedAt: now,
        status: "active",
        pinned: true,
      },
      ...storyEvents,
    ]);
    setNewStory("");
  };

  const addWorld = () => {
    const name = newWorldName.trim();
    const details = newWorldDetails.trim();
    if (!name || !details) return;
    onUpdateWorld([
      {
        id: uid("wld"),
        category: newWorldCat,
        name,
        details,
        keywords: extractKeywords(`${name} ${details}`),
        updatedAt: new Date().toISOString(),
        pinned: true,
      },
      ...worldEntities,
    ]);
    setNewWorldName("");
    setNewWorldDetails("");
  };

  const addRelNote = () => {
    const clean = newRelNote.trim();
    if (!clean) return;
    const now = new Date().toISOString();
    onUpdateRelationship({
      ...relationship,
      notes: [
        {
          id: uid("reln"),
          category: "milestone",
          text: clean,
          importance: 4,
          status: "active",
          pinned: true,
          createdAt: now,
          updatedAt: now,
        },
        ...relationship.notes,
      ],
    });
    setNewRelNote("");
  };

  const addPromise = () => {
    const clean = newPromise.trim();
    if (!clean) return;
    onUpdateAutonomy({
      ...autonomy,
      pendingPromises: [
        { id: uid("prm"), text: clean, status: "open" },
        ...autonomy.pendingPromises,
      ],
    });
    setNewPromise("");
  };

  return (
    <div className="space-y-3 rounded-2xl border border-white/10 bg-surface-elevated p-3">
      {/* Sub-tabs */}
      <div className="grid grid-cols-2 gap-1 rounded-xl border border-white/8 bg-surface p-1">
        <button
          type="button"
          onClick={() => setTab("memory")}
          className={cn(
            "rounded-lg py-1.5 text-[11px] font-semibold transition",
            tab === "memory"
              ? "bg-accent-burgundy/60 text-slate-50"
              : "text-zinc-400 hover:text-zinc-200"
          )}
        >
          5-Layer Memory
        </button>
        <button
          type="button"
          onClick={() => setTab("scene")}
          className={cn(
            "rounded-lg py-1.5 text-[11px] font-semibold transition",
            tab === "scene"
              ? "bg-accent-burgundy/60 text-slate-50"
              : "text-zinc-400 hover:text-zinc-200"
          )}
        >
          Active Scene &amp; Promises
        </button>
      </div>

      {tab === "memory" ? (
        <div className="space-y-3 text-xs">
          {/* Relationship Layer */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10.5px] font-semibold uppercase tracking-wider text-zinc-400">
                Relationship
              </span>
              <span className="text-[10px] text-[#E2B8B8]">
                {relationship.label} · T:{relationship.trust} A:{relationship.affection}
              </span>
            </div>
            <div className="space-y-1">
              {relationship.notes.map((n) => (
                <div
                  key={n.id}
                  className="flex items-start justify-between gap-2 rounded-lg border border-white/8 bg-surface px-2.5 py-1.5"
                >
                  <span className={cn("min-w-0 flex-1 text-[11px]", n.status === "resolved" ? "line-through text-zinc-500" : "text-zinc-200")}>
                    {n.text}
                  </span>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      aria-label="Pin note"
                      onClick={() =>
                        onUpdateRelationship({
                          ...relationship,
                          notes: relationship.notes.map((item) =>
                            item.id === n.id ? { ...item, pinned: !item.pinned } : item
                          ),
                        })
                      }
                      className={cn("p-0.5", n.pinned ? "text-accent-hover" : "text-zinc-500 hover:text-zinc-200")}
                    >
                      <Pin className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      aria-label="Delete note"
                      onClick={() =>
                        onUpdateRelationship({
                          ...relationship,
                          notes: relationship.notes.filter((item) => item.id !== n.id),
                        })
                      }
                      className="p-0.5 text-zinc-500 hover:text-accent-hover"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={newRelNote}
                onChange={(e) => setNewRelNote(e.target.value)}
                placeholder="Add relationship note / nickname..."
                className="min-w-0 flex-1 rounded-lg border border-white/10 bg-surface px-2.5 py-1.5 text-[11px] text-slate-50 placeholder-zinc-500 outline-none focus:border-accent"
              />
              <button
                type="button"
                onClick={addRelNote}
                aria-label="Add relationship note"
                className="rounded-lg border border-white/12 bg-surface px-2 text-zinc-200 hover:border-accent"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Story Events Layer */}
          <div className="space-y-1.5 border-t border-white/8 pt-2.5">
            <span className="block text-[10.5px] font-semibold uppercase tracking-wider text-zinc-400">
              Story Events ({storyEvents.length}/20)
            </span>
            <div className="space-y-1">
              {storyEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="flex items-start justify-between gap-2 rounded-lg border border-white/8 bg-surface px-2.5 py-1.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className={cn("text-[11px]", ev.status === "resolved" ? "line-through text-zinc-500" : "text-zinc-200")}>
                      {ev.summary}
                    </p>
                    <span className="text-[9.5px] text-zinc-500">
                      imp {ev.importance}/5 · {formatRelativeAge(ev.createdAt)}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      aria-label="Toggle pin"
                      onClick={() =>
                        onUpdateStory(
                          storyEvents.map((item) =>
                            item.id === ev.id ? { ...item, pinned: !item.pinned } : item
                          )
                        )
                      }
                      className={cn("p-0.5", ev.pinned ? "text-accent-hover" : "text-zinc-500 hover:text-zinc-200")}
                    >
                      <Pin className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      aria-label="Toggle resolved"
                      onClick={() =>
                        onUpdateStory(
                          storyEvents.map((item) =>
                            item.id === ev.id
                              ? {
                                  ...item,
                                  status: item.status === "active" ? "resolved" : "active",
                                }
                              : item
                          )
                        )
                      }
                      className={cn("p-0.5", ev.status === "resolved" ? "text-emerald-400" : "text-zinc-500 hover:text-emerald-300")}
                    >
                      <CheckCircle2 className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      aria-label="Delete event"
                      onClick={() =>
                        onUpdateStory(storyEvents.filter((item) => item.id !== ev.id))
                      }
                      className="p-0.5 text-zinc-500 hover:text-accent-hover"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={newStory}
                onChange={(e) => setNewStory(e.target.value)}
                placeholder="Add plot event..."
                className="min-w-0 flex-1 rounded-lg border border-white/10 bg-surface px-2.5 py-1.5 text-[11px] text-slate-50 placeholder-zinc-500 outline-none focus:border-accent"
              />
              <button
                type="button"
                onClick={addStory}
                aria-label="Add story event"
                className="rounded-lg border border-white/12 bg-surface px-2 text-zinc-200 hover:border-accent"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* World Entities Layer */}
          <div className="space-y-1.5 border-t border-white/8 pt-2.5">
            <span className="block text-[10.5px] font-semibold uppercase tracking-wider text-zinc-400">
              World Entities ({worldEntities.length}/20)
            </span>
            <div className="space-y-1">
              {worldEntities.map((w) => (
                <div
                  key={w.id}
                  className="flex items-start justify-between gap-2 rounded-lg border border-white/8 bg-surface px-2.5 py-1.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-semibold text-zinc-200">
                      {w.name}{" "}
                      <span className="font-normal text-[10px] text-zinc-500">
                        ({w.category.replace("_", "/")})
                      </span>
                    </p>
                    <p className="text-[10.5px] text-zinc-400">{w.details}</p>
                  </div>
                  <button
                    type="button"
                    aria-label="Delete entity"
                    onClick={() =>
                      onUpdateWorld(worldEntities.filter((item) => item.id !== w.id))
                    }
                    className="p-0.5 text-zinc-500 hover:text-accent-hover"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-1">
              <select
                value={newWorldCat}
                onChange={(e) => setNewWorldCat(e.target.value as WorldEntityCategory)}
                className="rounded-lg border border-white/10 bg-surface px-1.5 py-1.5 text-[10.5px] text-slate-50 outline-none"
              >
                <option value="place">Place</option>
                <option value="job_school">Job/School</option>
                <option value="family">Family</option>
                <option value="npc">NPC</option>
                <option value="rule">Rule</option>
              </select>
              <input
                type="text"
                value={newWorldName}
                onChange={(e) => setNewWorldName(e.target.value)}
                placeholder="Name"
                className="col-span-2 rounded-lg border border-white/10 bg-surface px-2 py-1.5 text-[11px] text-slate-50 placeholder-zinc-500 outline-none"
              />
            </div>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={newWorldDetails}
                onChange={(e) => setNewWorldDetails(e.target.value)}
                placeholder="Details..."
                className="min-w-0 flex-1 rounded-lg border border-white/10 bg-surface px-2.5 py-1.5 text-[11px] text-slate-50 placeholder-zinc-500 outline-none"
              />
              <button
                type="button"
                onClick={addWorld}
                aria-label="Add world entity"
                className="rounded-lg border border-white/12 bg-surface px-2 text-zinc-200 hover:border-accent"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-3 text-xs">
          {/* Scene Location & Time */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-0.5 flex items-center gap-1 text-[10px] font-semibold uppercase text-zinc-500">
                <MapPin className="h-3 w-3 text-accent-hover" />
                Location
              </label>
              <input
                type="text"
                value={scene.location}
                onChange={(e) => onUpdateScene({ ...scene, location: e.target.value })}
                placeholder="kitchen, bedroom..."
                className="w-full rounded-lg border border-white/10 bg-surface px-2.5 py-1.5 text-[11px] text-slate-50 outline-none focus:border-accent"
              />
            </div>
            <div>
              <label className="mb-0.5 block text-[10px] font-semibold uppercase text-zinc-500">
                Time / Vibe
              </label>
              <input
                type="text"
                value={scene.timeOfDay}
                onChange={(e) => onUpdateScene({ ...scene, timeOfDay: e.target.value })}
                placeholder="late night, rainy..."
                className="w-full rounded-lg border border-white/10 bg-surface px-2.5 py-1.5 text-[11px] text-slate-50 outline-none focus:border-accent"
              />
            </div>
          </div>

          <div>
            <label className="mb-0.5 block text-[10px] font-semibold uppercase text-zinc-500">
              Current Situation
            </label>
            <input
              type="text"
              value={scene.currentSituation}
              onChange={(e) => onUpdateScene({ ...scene, currentSituation: e.target.value })}
              placeholder="1-line summary of what's happening..."
              className="w-full rounded-lg border border-white/10 bg-surface px-2.5 py-1.5 text-[11px] text-slate-50 outline-none focus:border-accent"
            />
          </div>

          {/* Knowledge Boundaries */}
          <div className="space-y-2 border-t border-white/8 pt-2">
            <span className="block text-[10px] font-semibold uppercase text-zinc-400">
              Knowledge Boundaries
            </span>
            <div className="space-y-1">
              {scene.knowledgeBoundaries.charKnows.map((fact, idx) => (
                <div key={`k-${idx}`} className="flex items-center justify-between gap-2 rounded-lg bg-emerald-500/10 px-2 py-1 text-[10.5px] text-emerald-200">
                  <span className="truncate">Knows: {fact}</span>
                  <button
                    type="button"
                    aria-label="Remove known fact"
                    onClick={() =>
                      onUpdateScene({
                        ...scene,
                        knowledgeBoundaries: {
                          ...scene.knowledgeBoundaries,
                          charKnows: scene.knowledgeBoundaries.charKnows.filter((_, i) => i !== idx),
                        },
                      })
                    }
                    className="text-emerald-300/70 hover:text-white"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
              <div className="flex gap-1">
                <input
                  type="text"
                  value={newKnows}
                  onChange={(e) => setNewKnows(e.target.value)}
                  placeholder="Add fact char knows..."
                  className="min-w-0 flex-1 rounded-lg border border-white/10 bg-surface px-2 py-1 text-[10.5px] text-slate-50 outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newKnows.trim()) return;
                    onUpdateScene({
                      ...scene,
                      knowledgeBoundaries: {
                        ...scene.knowledgeBoundaries,
                        charKnows: [...scene.knowledgeBoundaries.charKnows, newKnows.trim()],
                      },
                    });
                    setNewKnows("");
                  }}
                  className="rounded-lg border border-white/12 bg-surface px-2 text-emerald-300"
                >
                  <Plus className="h-3 w-3" />
                </button>
              </div>
            </div>

            <div className="space-y-1">
              {scene.knowledgeBoundaries.charDoesNotKnow.map((secret, idx) => (
                <div key={`u-${idx}`} className="flex items-center justify-between gap-2 rounded-lg bg-accent-burgundy/40 px-2 py-1 text-[10.5px] text-[#EFE0E0]">
                  <span className="truncate">Hidden: {secret}</span>
                  <button
                    type="button"
                    aria-label="Remove hidden secret"
                    onClick={() =>
                      onUpdateScene({
                        ...scene,
                        knowledgeBoundaries: {
                          ...scene.knowledgeBoundaries,
                          charDoesNotKnow: scene.knowledgeBoundaries.charDoesNotKnow.filter((_, i) => i !== idx),
                        },
                      })
                    }
                    className="text-[#E2B8B8] hover:text-white"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
              <div className="flex gap-1">
                <input
                  type="text"
                  value={newDoesNotKnow}
                  onChange={(e) => setNewDoesNotKnow(e.target.value)}
                  placeholder="Add secret char doesn't know..."
                  className="min-w-0 flex-1 rounded-lg border border-white/10 bg-surface px-2 py-1 text-[10.5px] text-slate-50 outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newDoesNotKnow.trim()) return;
                    onUpdateScene({
                      ...scene,
                      knowledgeBoundaries: {
                        ...scene.knowledgeBoundaries,
                        charDoesNotKnow: [
                          ...scene.knowledgeBoundaries.charDoesNotKnow,
                          newDoesNotKnow.trim(),
                        ],
                      },
                    });
                    setNewDoesNotKnow("");
                  }}
                  className="rounded-lg border border-white/12 bg-surface px-2 text-[#E2B8B8]"
                >
                  <Plus className="h-3 w-3" />
                </button>
              </div>
            </div>
          </div>

          {/* Autonomous Mood, Activity & Promises */}
          <div className="space-y-2 border-t border-white/8 pt-2">
            <span className="block text-[10px] font-semibold uppercase text-zinc-400">
              Autonomous Live State
            </span>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={autonomy.currentMood}
                onChange={(e) => onUpdateAutonomy({ ...autonomy, currentMood: e.target.value })}
                placeholder="Mood (curious...)"
                className="rounded-lg border border-white/10 bg-surface px-2 py-1.5 text-[11px] text-slate-50 outline-none"
              />
              <input
                type="text"
                value={autonomy.currentActivity}
                onChange={(e) => onUpdateAutonomy({ ...autonomy, currentActivity: e.target.value })}
                placeholder="Activity..."
                className="rounded-lg border border-white/10 bg-surface px-2 py-1.5 text-[11px] text-slate-50 outline-none"
              />
            </div>

            <div className="space-y-1">
              {autonomy.pendingPromises.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-white/8 bg-surface px-2 py-1 text-[10.5px]"
                >
                  <span className={cn("min-w-0 flex-1 truncate", p.status !== "open" ? "line-through text-zinc-500" : "text-zinc-200")}>
                    {p.text}
                  </span>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        const nextStatus: CharacterPromise["status"] =
                          p.status === "open" ? "kept" : p.status === "kept" ? "broken" : "open";
                        onUpdateAutonomy({
                          ...autonomy,
                          pendingPromises: autonomy.pendingPromises.map((item) =>
                            item.id === p.id ? { ...item, status: nextStatus } : item
                          ),
                        });
                      }}
                      className="rounded bg-white/8 px-1.5 py-0.5 text-[9.5px] uppercase text-zinc-300"
                    >
                      {p.status}
                    </button>
                    <button
                      type="button"
                      aria-label="Delete promise"
                      onClick={() =>
                        onUpdateAutonomy({
                          ...autonomy,
                          pendingPromises: autonomy.pendingPromises.filter((item) => item.id !== p.id),
                        })
                      }
                      className="p-0.5 text-zinc-500 hover:text-accent-hover"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
              <div className="flex gap-1">
                <input
                  type="text"
                  value={newPromise}
                  onChange={(e) => setNewPromise(e.target.value)}
                  placeholder="Add pending promise..."
                  className="min-w-0 flex-1 rounded-lg border border-white/10 bg-surface px-2 py-1 text-[10.5px] text-slate-50 outline-none"
                />
                <button
                  type="button"
                  onClick={addPromise}
                  aria-label="Add promise"
                  className="rounded-lg border border-white/12 bg-surface px-2 text-zinc-200"
                >
                  <Plus className="h-3 w-3" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
