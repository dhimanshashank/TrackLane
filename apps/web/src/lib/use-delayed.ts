import { useEffect, useState } from "react";

// True only after `active` has been true for `ms`. A loading box that shows for 100 ms is a
// flash, not information: a fast answer should show no skeleton at all.
export function useDelayed(active: boolean, ms = 200) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!active) {
      setShown(false);
      return;
    }
    const timer = window.setTimeout(() => setShown(true), ms);
    return () => window.clearTimeout(timer);
  }, [active, ms]);
  return active && shown;
}
