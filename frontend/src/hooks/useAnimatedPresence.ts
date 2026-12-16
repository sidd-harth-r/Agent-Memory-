import { useEffect, useState } from 'react';

/**
 * Keeps an overlay mounted during its exit animation so closing modals, drawers,
 * popovers, and mobile sidebars animate out smoothly instead of snapping away.
 */
export function useAnimatedPresence(open: boolean, exitMs = 170) {
  const [rendered, setRendered] = useState(open);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (open) {
      setRendered(true);
      setLeaving(false);
      return;
    }
    if (!rendered) return;
    setLeaving(true);
    const id = window.setTimeout(() => {
      setRendered(false);
      setLeaving(false);
    }, exitMs);
    return () => window.clearTimeout(id);
  }, [open, rendered, exitMs]);

  return { rendered, leaving };
}
