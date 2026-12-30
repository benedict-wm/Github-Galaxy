import { useEffect, useState } from 'react';
import { KeyRound, ShieldCheck, Trash2, X } from 'lucide-react';

interface TokenModalProps {
  open: boolean;
  initialToken: string;
  onSave: (token: string) => void;
  onClose: () => void;
}

export function TokenModal({ open, initialToken, onSave, onClose }: TokenModalProps) {
  const [draft, setDraft] = useState(initialToken);

  useEffect(() => {
    if (open) setDraft(initialToken);
  }, [open, initialToken]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Optional GitHub Token"
        className="glass-panel animate-panel-in w-full max-w-md rounded-2xl p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/[0.06]">
              <KeyRound className="h-4 w-4 text-violet-300" />
            </div>
            <div>
              <h2 className="text-[15px] font-semibold text-white">GitHub Token (Optional)</h2>
              <p className="text-[11.5px] text-white/48">Boost live search &amp; fresh repo API limits</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1 text-white/45 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-4 text-[12.5px] leading-relaxed text-white/68">
          Browsing GitHub Galaxy works 100% login-free. Unauthenticated GitHub API requests are limited to 60/hour (10 searches/min). Adding a classic read-only token lifts that limit to 5,000/hour.
        </p>

        <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-400/20 bg-emerald-400/[0.06] px-3 py-2 text-[11px] text-emerald-200/90">
          <ShieldCheck className="h-4 w-4 shrink-0" />
          <span>Stored strictly in your browser’s localStorage — never sent anywhere except api.github.com.</span>
        </div>

        <form
          className="mt-4"
          onSubmit={(e) => {
            e.preventDefault();
            onSave(draft.trim());
            onClose();
          }}
        >
          <label className="block text-[11px] font-medium uppercase tracking-wider text-white/45">
            Personal Access Token
          </label>
          <input
            type="password"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="ghp_... or github_pat_..."
            autoComplete="off"
            className="mt-1.5 w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 font-mono text-[12.5px] text-white placeholder:text-white/25 focus:border-violet-400/60 focus:outline-none"
          />

          <div className="mt-4 flex items-center justify-between gap-2">
            {initialToken ? (
              <button
                type="button"
                onClick={() => {
                  setDraft('');
                  onSave('');
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-[12px] text-rose-300 transition hover:bg-rose-400/10"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl px-3.5 py-2 text-[12px] text-white/65 transition hover:bg-white/10 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-white px-4 py-2 text-[12px] font-semibold text-[#06060b] transition hover:bg-white/90"
              >
                Save Token
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
