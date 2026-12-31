import { useState } from 'react';

// Same session key as the Sponsors and Have My Back screens, so one entry of
// the passcode covers all three.
const PASSCODE_KEY = 'wos-sponsors-passcode';

/**
 * Hide or show one donor's note on the player's card, from Donation Details.
 * Saved through netlify/functions/admin-donation-note.js.
 */
const NoteVisibility = ({ donationId, shown, onChange }: { donationId: string; shown: boolean; onChange: (shown: boolean) => void }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [askPasscode, setAskPasscode] = useState(false);
  const [passcode, setPasscode] = useState('');

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (askPasscode) {
      if (!passcode.trim()) return;
      sessionStorage.setItem(PASSCODE_KEY, passcode.trim());
    }
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/.netlify/functions/admin-donation-note', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Admin-Passcode': sessionStorage.getItem(PASSCODE_KEY) || '' },
        body: JSON.stringify({ donationId, show: !shown }),
      });
      const result = await response.json().catch(() => null);
      if (response.ok) {
        setAskPasscode(false);
        setPasscode('');
        onChange(!shown);
        return;
      }
      if (result?.code === 'passcode') {
        sessionStorage.removeItem(PASSCODE_KEY);
        setAskPasscode(true);
      }
      setError(result?.error || 'That did not save. Please try again.');
    } catch {
      setError('That did not save. Check the connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="mt-2 flex flex-wrap items-center gap-3">
      <p className="text-sm text-gray-700">
        {shown ? "Can show on the player's card." : "Hidden from the player's card."}
      </p>
      {askPasscode && (
        <input
          type="password"
          autoComplete="off"
          aria-label="Admin passcode"
          placeholder="Admin passcode"
          value={passcode}
          onChange={(e) => setPasscode(e.target.value)}
          className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm"
        />
      )}
      <button
        type="submit"
        disabled={busy}
        className="rounded-lg border border-gray-400 px-3 py-1.5 text-sm font-semibold text-gray-800 hover:bg-gray-100 disabled:opacity-50"
      >
        {busy ? 'Saving…' : shown ? 'Hide this note' : 'Show this note'}
      </button>
      {error && <p role="alert" className="w-full text-sm text-red-700">{error}</p>}
    </form>
  );
};

export default NoteVisibility;
