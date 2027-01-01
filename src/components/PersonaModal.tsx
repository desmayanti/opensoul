"use client";

import { useEffect, useState } from "react";
import { Upload, X } from "lucide-react";
import type { UserPersona } from "@/types";
import { Avatar } from "@/components/Avatar";
import { compressImageFile } from "@/lib/utils";
import { useToast } from "@/context/ToastContext";

interface PersonaModalProps {
  open: boolean;
  editingPersona: UserPersona | null;
  onClose: () => void;
  onSave: (persona: {
    id?: string;
    name: string;
    pronouns: string;
    description: string;
    avatarUrl: string;
    isDefault: boolean;
  }) => void;
}

export function PersonaModal({
  open,
  editingPersona,
  onClose,
  onSave,
}: PersonaModalProps) {
  const { showToast } = useToast();
  const [name, setName] = useState("");
  const [pronouns, setPronouns] = useState("");
  const [description, setDescription] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [isDefault, setIsDefault] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingPersona) {
      setName(editingPersona.name);
      setPronouns(editingPersona.pronouns);
      setDescription(editingPersona.description);
      setAvatarUrl(editingPersona.avatarUrl);
      setIsDefault(Boolean(editingPersona.isDefault));
    } else {
      setName("");
      setPronouns("she/her");
      setDescription("");
      setAvatarUrl("");
      setIsDefault(false);
    }
  }, [open, editingPersona]);

  if (!open) return null;

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 512, 0.85);
      setAvatarUrl(compressed);
      showToast("Persona avatar loaded", "success");
    } catch {
      showToast("Could not load that image", "error");
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      showToast("Persona name is required", "error");
      return;
    }
    onSave({
      id: editingPersona?.id,
      name: name.trim(),
      pronouns: pronouns.trim(),
      description: description.trim(),
      avatarUrl: avatarUrl.trim(),
      isDefault,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-60 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-t-3xl border border-white/10 bg-surface p-5 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl sm:pb-5"
      >
        <div className="mb-4 flex items-center justify-between">
          <h3 className="font-display text-lg font-bold text-white">
            {editingPersona ? "Edit Persona" : "New User Persona"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/6 text-zinc-300 hover:bg-white/12"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-4 flex items-center gap-3.5">
          <Avatar
            src={avatarUrl}
            alt={name || "Persona"}
            className="h-16 w-16 shrink-0 rounded-2xl border border-white/10"
            fallbackClassName="text-lg"
          />
          <div className="flex-1 space-y-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/12 bg-white/5 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-white/10">
              <Upload className="h-3.5 w-3.5 text-accent-hover" />
              <span>Upload Photo</span>
              <input type="file" accept="image/*" className="hidden" onChange={handleUpload} />
            </label>
            <input
              type="url"
              placeholder="Or paste image URL..."
              value={avatarUrl.startsWith("data:") ? "" : avatarUrl}
              onChange={(e) => setAvatarUrl(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-surface px-3 py-1.5 text-xs text-white placeholder-zinc-500 outline-none focus:border-accent/60"
            />
          </div>
        </div>

        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2.5">
            <div className="col-span-2">
              <label className="mb-1 block text-xs font-medium text-zinc-400">
                Name *
              </label>
              <input
                type="text"
                maxLength={40}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Zoe Natio"
                className="w-full rounded-xl border border-white/10 bg-surface px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 outline-none focus:border-accent/60"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-400">
                Pronouns
              </label>
              <input
                type="text"
                maxLength={24}
                value={pronouns}
                onChange={(e) => setPronouns(e.target.value)}
                placeholder="she/her"
                className="w-full rounded-xl border border-white/10 bg-surface px-3 py-2.5 text-sm text-white placeholder-zinc-500 outline-none focus:border-accent/60"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-400">
              Backstory / Traits (injected into AI prompt)
            </label>
            <textarea
              rows={4}
              maxLength={1000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Appearance, personality, relationship to the character..."
              className="w-full resize-none rounded-xl border border-white/10 bg-surface px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 outline-none focus:border-accent/60"
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-white/8 bg-white/3 px-3.5 py-2.5 text-sm text-zinc-200">
            <input
              type="checkbox"
              checked={isDefault}
              onChange={(e) => setIsDefault(e.target.checked)}
              className="h-4 w-4 accent-accent"
            />
            <span>Set as default persona for new chats</span>
          </label>
        </div>

        <div className="mt-5 flex gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-2xl border border-white/10 bg-white/4 py-2.5 text-sm font-medium text-zinc-300 hover:bg-white/8"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="flex-1 rounded-2xl bg-linear-to-r from-accent-primary to-accent py-2.5 text-sm font-semibold text-white shadow-lg shadow-accent-primary/20 hover:brightness-110"
          >
            Save Persona
          </button>
        </div>
      </form>
    </div>
  );
}
