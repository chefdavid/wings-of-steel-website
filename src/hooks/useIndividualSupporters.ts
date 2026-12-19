import { useEffect, useState } from 'react';

/** Short names ("Sue M.") of people who gave as themselves. Empty if the lookup fails. */
export function useIndividualSupporters(): string[] {
  const [names, setNames] = useState<string[]>([]);

  useEffect(() => {
    let live = true;
    fetch('/.netlify/functions/individual-supporters')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (live && Array.isArray(data?.names)) setNames(data.names);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  return names;
}
