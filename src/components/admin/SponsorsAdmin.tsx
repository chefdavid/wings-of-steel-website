import { useCallback, useEffect, useRef, useState } from 'react';
import { FaArrowDown, FaArrowUp, FaPlus, FaUpload } from 'react-icons/fa';
import { supabase } from '../../lib/supabaseClient';
import { sortSponsors, safeHttpUrl, type Sponsor } from '../../hooks/useSponsors';
import { SPONSOR_TIER_ORDER } from '../../data/sponsorshipLevels';

// Sponsors shown in the footer of every page and on /sponsors.
//
// Reads and writes go through the admin-sponsors Netlify function (service
// role). Saving needs the admin passcode (Netlify env SPONSORS_ADMIN_PASSCODE),
// asked for once and kept for this browser tab only.

const ENDPOINT = '/.netlify/functions/admin-sponsors';
const PASSCODE_KEY = 'wos-sponsors-passcode';
const LOGO_BUCKET = 'game-photos';

type Draft = {
  id?: string;
  name: string;
  website_url: string;
  logo_url: string;
  tier: string;
  blurb: string;
  sort_order: number;
  is_visible: boolean;
};

const blankDraft = (sortOrder: number): Draft => ({
  name: '',
  website_url: '',
  logo_url: '',
  tier: '',
  blurb: '',
  sort_order: sortOrder,
  is_visible: false,
});

const toDraft = (s: Sponsor): Draft => ({
  id: s.id,
  name: s.name,
  website_url: s.website_url || '',
  logo_url: s.logo_url || '',
  tier: s.tier || '',
  blurb: s.blurb || '',
  sort_order: s.sort_order ?? 0,
  is_visible: s.is_visible,
});

class WriteError extends Error {
  code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.code = code;
  }
}

const field = 'w-full px-3 py-2 border border-gray-300 rounded-md bg-white text-gray-900 focus:ring-2 focus:ring-steel-blue focus:border-transparent outline-none';
const label = 'block text-sm font-medium text-gray-800 mb-1';

const ShowOnSiteSwitch = ({ on, onChange, disabled }: { on: boolean; onChange: (next: boolean) => void; disabled?: boolean }) => (
  <button
    type="button"
    role="switch"
    aria-checked={on}
    disabled={disabled}
    onClick={() => onChange(!on)}
    className="inline-flex items-center gap-2 text-sm font-medium text-gray-900 disabled:opacity-50"
  >
    <span className={`relative inline-flex h-6 w-11 flex-shrink-0 rounded-full transition-colors ${on ? 'bg-green-600' : 'bg-gray-400'}`}>
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-5' : 'translate-x-0.5'}`} />
    </span>
    {on ? 'Showing on site' : 'Hidden'}
  </button>
);

const SponsorsAdmin = () => {
  const [sponsors, setSponsors] = useState<Sponsor[]>([]);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [needPasscode, setNeedPasscode] = useState(false);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [uploading, setUploading] = useState(false);
  const pendingRef = useRef<(() => Promise<void>) | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setLoadState('loading');
    try {
      const res = await fetch(ENDPOINT, { headers: { Accept: 'application/json' } });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !Array.isArray(body.sponsors)) throw new Error('load failed');
      setSponsors(sortSponsors(body.sponsors as Sponsor[]));
      setLoadState('ready');
    } catch {
      setLoadState('error');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const post = async (payload: Record<string, unknown>) => {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Passcode': sessionStorage.getItem(PASSCODE_KEY) || '',
      },
      body: JSON.stringify(payload),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new WriteError(body.error || 'Could not save. Please try again.', body.code);
    return body;
  };

  // Runs a change; if the passcode is missing or wrong, asks for it and
  // runs the same change again once it is entered.
  const run = async (change: () => Promise<void>, done?: string) => {
    setBusy(true);
    setMessage(null);
    try {
      await change();
      if (done) setMessage({ kind: 'ok', text: done });
    } catch (err) {
      if (err instanceof WriteError && err.code === 'passcode') {
        const triedOne = Boolean(sessionStorage.getItem(PASSCODE_KEY));
        sessionStorage.removeItem(PASSCODE_KEY);
        pendingRef.current = async () => run(change, done);
        setNeedPasscode(true);
        if (triedOne) setMessage({ kind: 'error', text: err.message });
      } else {
        setMessage({ kind: 'error', text: err instanceof Error ? err.message : 'Could not save. Please try again.' });
      }
    } finally {
      setBusy(false);
    }
  };

  const submitPasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passcodeInput.trim()) return;
    sessionStorage.setItem(PASSCODE_KEY, passcodeInput.trim());
    setNeedPasscode(false);
    const pending = pendingRef.current;
    pendingRef.current = null;
    if (pending) await pending();
    setPasscodeInput('');
  };

  const nextSortOrder = (tier: string) => {
    const same = sponsors.filter((s) => (s.tier || '') === tier);
    return same.length ? Math.max(...same.map((s) => s.sort_order ?? 0)) + 10 : 0;
  };

  const saveDraft = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    if (!draft.name.trim()) {
      setMessage({ kind: 'error', text: 'Please enter the business name.' });
      return;
    }
    const toSave = draft;
    run(async () => {
      const body = await post({ action: 'save', sponsor: toSave });
      const saved = body.sponsor as Sponsor;
      setSponsors((prev) => sortSponsors([...prev.filter((s) => s.id !== saved.id), saved]));
      setDraft(null);
    }, 'Saved.');
  };

  const toggleVisible = (s: Sponsor, next: boolean) =>
    run(async () => {
      const body = await post({ action: 'save', sponsor: { ...toDraft(s), is_visible: next } });
      const saved = body.sponsor as Sponsor;
      setSponsors((prev) => sortSponsors(prev.map((p) => (p.id === saved.id ? saved : p))));
    }, next ? `${s.name} is now showing on the site.` : `${s.name} is now hidden.`);

  const remove = (s: Sponsor) => {
    if (!window.confirm(`Remove ${s.name}? This cannot be undone. To take them off the site for now, switch off "Show on site" instead.`)) return;
    run(async () => {
      await post({ action: 'delete', id: s.id });
      setSponsors((prev) => prev.filter((p) => p.id !== s.id));
      if (draft?.id === s.id) setDraft(null);
    }, `${s.name} removed.`);
  };

  // Up/down moves a sponsor within its own level (levels are always shown
  // highest first). The level is renumbered 0, 10, 20... so swaps always work.
  const move = (s: Sponsor, direction: -1 | 1) => {
    const group = sponsors.filter((p) => (p.tier || '') === (s.tier || ''));
    const index = group.findIndex((p) => p.id === s.id);
    const target = index + direction;
    if (target < 0 || target >= group.length) return;
    const reordered = [...group];
    [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
    const items = reordered.map((p, i) => ({ id: p.id, sort_order: i * 10 }));
    run(async () => {
      await post({ action: 'reorder', items });
      const byId = new Map(items.map((i) => [i.id, i.sort_order]));
      setSponsors((prev) => sortSponsors(prev.map((p) => (byId.has(p.id) ? { ...p, sort_order: byId.get(p.id)! } : p))));
    });
  };

  // Logo upload uses the same storage bucket as player and story photos.
  // The original file is kept (no crop) so transparent logos stay transparent.
  const uploadLogo = async (file: File) => {
    if (!draft) return;
    if (!file.type.startsWith('image/')) {
      setMessage({ kind: 'error', text: 'Please choose an image file.' });
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setMessage({ kind: 'error', text: 'That file is too big. Please use an image under 2 MB.' });
      return;
    }
    setUploading(true);
    setMessage(null);
    try {
      const ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
      const path = `sponsors/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { error } = await supabase.storage
        .from(LOGO_BUCKET)
        .upload(path, file, { upsert: false, contentType: file.type, cacheControl: '31536000' });
      if (error) throw error;
      const { data } = supabase.storage.from(LOGO_BUCKET).getPublicUrl(path);
      setDraft((d) => (d ? { ...d, logo_url: data.publicUrl } : d));
    } catch (err) {
      console.error('Logo upload failed:', err);
      setMessage({ kind: 'error', text: 'The upload did not work. You can paste a link to the logo instead.' });
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const levelLabel = (tier: string | null) => tier || 'No level';
  const previewLogo = draft ? safeHttpUrl(draft.logo_url) : null;

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="bg-white rounded-lg shadow p-4 sm:p-6">
        <p className="text-gray-800">
          Sponsors you switch on appear at the bottom of every page and on the sponsors page.
          A new sponsor stays hidden until you switch on <strong>Show on site</strong>.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => {
              setMessage(null);
              setDraft(blankDraft(nextSortOrder('')));
            }}
            disabled={loadState !== 'ready'}
            className="inline-flex items-center gap-2 px-4 py-2 bg-steel-blue text-white rounded-md hover:bg-blue-600 disabled:opacity-50"
          >
            <FaPlus aria-hidden="true" /> Add a sponsor
          </button>
          <a href="/sponsors" target="_blank" rel="noopener" className="inline-flex items-center px-4 py-2 border border-gray-300 rounded-md text-gray-800 hover:bg-gray-50">
            View the sponsors page
          </a>
        </div>
      </div>

      {message && (
        <div
          role={message.kind === 'error' ? 'alert' : 'status'}
          className={`rounded-md px-4 py-3 ${message.kind === 'error' ? 'bg-red-50 border border-red-200 text-red-800' : 'bg-green-50 border border-green-200 text-green-800'}`}
        >
          {message.text}
        </div>
      )}

      {needPasscode && (
        <form onSubmit={submitPasscode} className="bg-yellow-50 border border-yellow-300 rounded-lg p-4 space-y-3">
          <label htmlFor="sponsor-passcode" className={label}>
            Enter the admin passcode to save changes
          </label>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              id="sponsor-passcode"
              type="password"
              autoComplete="current-password"
              value={passcodeInput}
              onChange={(e) => setPasscodeInput(e.target.value)}
              className={field}
            />
            <button type="submit" className="px-4 py-2 bg-steel-blue text-white rounded-md hover:bg-blue-600">
              Continue
            </button>
            <button
              type="button"
              onClick={() => {
                setNeedPasscode(false);
                pendingRef.current = null;
              }}
              className="px-4 py-2 border border-gray-300 rounded-md text-gray-800 hover:bg-gray-50"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {draft && (
        <form onSubmit={saveDraft} className="bg-white rounded-lg shadow p-4 sm:p-6 space-y-4">
          <h3 className="text-lg font-bold text-gray-900">{draft.id ? `Edit ${draft.name || 'sponsor'}` : 'New sponsor'}</h3>

          <div>
            <label htmlFor="sponsor-name" className={label}>Business name</label>
            <input id="sponsor-name" type="text" maxLength={120} required value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className={field} />
          </div>

          <div>
            <label htmlFor="sponsor-website" className={label}>Their website (optional)</label>
            <input id="sponsor-website" type="text" inputMode="url" placeholder="example.com" value={draft.website_url} onChange={(e) => setDraft({ ...draft, website_url: e.target.value })} className={field} />
          </div>

          <div>
            <span className={label}>Logo (optional)</span>
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="flex items-center justify-center h-16 w-40 rounded-md bg-gray-100 border border-gray-300">
                {previewLogo ? (
                  <img src={previewLogo} alt="" className="h-12 w-auto max-w-[9rem] object-contain [filter:drop-shadow(0_0_1px_rgba(15,23,42,0.6))]" />
                ) : (
                  <span className="text-xs text-gray-600">No logo: name shown</span>
                )}
              </div>
              <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml,image/gif" className="hidden" onChange={(e) => e.target.files?.[0] && uploadLogo(e.target.files[0])} />
              <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} className="inline-flex items-center gap-2 px-4 py-2 bg-steel-blue text-white rounded-md hover:bg-blue-600 disabled:opacity-50">
                <FaUpload aria-hidden="true" /> {uploading ? 'Uploading...' : 'Upload logo'}
              </button>
              {draft.logo_url && (
                <button type="button" onClick={() => setDraft({ ...draft, logo_url: '' })} className="text-sm text-red-700 underline">
                  Remove logo
                </button>
              )}
            </div>
            <label htmlFor="sponsor-logo" className="block text-sm text-gray-700 mt-3 mb-1">Or paste a link to the logo</label>
            <input id="sponsor-logo" type="text" inputMode="url" placeholder="https://..." value={draft.logo_url} onChange={(e) => setDraft({ ...draft, logo_url: e.target.value })} className={field} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="sponsor-tier" className={label}>Sponsor level</label>
              <select
                id="sponsor-tier"
                value={draft.tier}
                onChange={(e) => setDraft({ ...draft, tier: e.target.value, sort_order: draft.id ? draft.sort_order : nextSortOrder(e.target.value) })}
                className={field}
              >
                <option value="">No level</option>
                {SPONSOR_TIER_ORDER.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div className="flex items-end pb-1">
              <ShowOnSiteSwitch on={draft.is_visible} onChange={(next) => setDraft({ ...draft, is_visible: next })} />
            </div>
          </div>

          <div>
            <label htmlFor="sponsor-blurb" className={label}>A line about them (optional, shown on the sponsors page)</label>
            <textarea id="sponsor-blurb" rows={2} maxLength={300} value={draft.blurb} onChange={(e) => setDraft({ ...draft, blurb: e.target.value })} className={field} />
          </div>

          <div className="flex flex-wrap gap-3">
            <button type="submit" disabled={busy || uploading} className="px-5 py-2 bg-green-600 text-white rounded-md hover:bg-green-700 disabled:opacity-50">
              {busy ? 'Saving...' : 'Save'}
            </button>
            <button type="button" onClick={() => setDraft(null)} className="px-5 py-2 border border-gray-300 rounded-md text-gray-800 hover:bg-gray-50">
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="bg-white rounded-lg shadow">
        {loadState === 'loading' && <p className="p-6 text-gray-700">Loading sponsors...</p>}
        {loadState === 'error' && (
          <div className="p-6 space-y-3">
            <p className="text-gray-900">Could not load the sponsors.</p>
            <button type="button" onClick={load} className="px-4 py-2 border border-gray-300 rounded-md text-gray-800 hover:bg-gray-50">
              Try again
            </button>
          </div>
        )}
        {loadState === 'ready' && sponsors.length === 0 && (
          <p className="p-6 text-gray-700">No sponsors yet. Use "Add a sponsor" to add the first one.</p>
        )}
        {loadState === 'ready' && sponsors.length > 0 && (
          <ul className="divide-y divide-gray-200">
            {sponsors.map((s) => {
              const group = sponsors.filter((p) => (p.tier || '') === (s.tier || ''));
              const pos = group.findIndex((p) => p.id === s.id);
              const logo = safeHttpUrl(s.logo_url);
              return (
                <li key={s.id} className="p-4 flex flex-col md:flex-row md:items-center gap-3">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="flex items-center justify-center h-12 w-24 flex-shrink-0 rounded bg-gray-100 border border-gray-200">
                      {logo ? (
                        <img src={logo} alt="" className="h-9 w-auto max-w-[5.5rem] object-contain [filter:drop-shadow(0_0_1px_rgba(15,23,42,0.6))]" />
                      ) : (
                        <span className="text-[10px] text-gray-500">No logo</span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold text-gray-900 truncate">{s.name}</p>
                      <p className="text-sm text-gray-700">{levelLabel(s.tier)}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <ShowOnSiteSwitch on={s.is_visible} disabled={busy} onChange={(next) => toggleVisible(s, next)} />
                    <button type="button" aria-label={`Move ${s.name} up`} title="Move up" disabled={busy || pos <= 0} onClick={() => move(s, -1)} className="p-2 border border-gray-300 rounded-md text-gray-800 hover:bg-gray-50 disabled:opacity-40">
                      <FaArrowUp aria-hidden="true" />
                    </button>
                    <button type="button" aria-label={`Move ${s.name} down`} title="Move down" disabled={busy || pos >= group.length - 1} onClick={() => move(s, 1)} className="p-2 border border-gray-300 rounded-md text-gray-800 hover:bg-gray-50 disabled:opacity-40">
                      <FaArrowDown aria-hidden="true" />
                    </button>
                    <button type="button" onClick={() => { setMessage(null); setDraft(toDraft(s)); }} className="px-3 py-2 border border-gray-300 rounded-md text-gray-800 hover:bg-gray-50">
                      Edit
                    </button>
                    <button type="button" disabled={busy} onClick={() => remove(s)} className="px-3 py-2 border border-red-300 rounded-md text-red-700 hover:bg-red-50 disabled:opacity-40">
                      Remove
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
};

export default SponsorsAdmin;
