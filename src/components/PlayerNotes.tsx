import type { PlayerNote } from '../hooks';

/**
 * The notes donors left for one player, at the bottom of their profile popup
 * and their own page. Draws nothing when there are none. Sits on white.
 *
 * Text is what the donor typed; which messages qualify and how they are signed
 * is decided in netlify/functions/player-supporters.js.
 */
const PlayerNotes = ({ firstName, notes }: { firstName: string; notes?: PlayerNote[] }) => {
  if (!notes?.length) return null;
  return (
    <section aria-label={`Notes for ${firstName}`} className="mt-8 border-t border-gray-200 pt-6">
      <h3 className="font-sport text-2xl tracking-wide text-dark-steel">Notes for {firstName}</h3>
      <p className="text-sm text-gray-600">From people who donated in {firstName}'s honor</p>
      <ul className="mt-4 space-y-3">
        {notes.map((note, index) => (
          <li key={index} className="rounded-lg border-l-4 border-yellow-400 bg-[#F8F1DC] px-4 py-3">
            <p className="break-words text-base leading-relaxed text-gray-900">{note.text}</p>
            <p className="mt-1 text-sm font-semibold text-[#14267F]">{note.from || 'A supporter'}</p>
          </li>
        ))}
      </ul>
    </section>
  );
};

export default PlayerNotes;
