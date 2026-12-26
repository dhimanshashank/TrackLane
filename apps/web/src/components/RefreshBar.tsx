import { useIsFetching } from "@tanstack/react-query";
import { useDelayed } from "../lib/use-delayed";

// A thin line at the top while the data on the screen is being renewed. Only for data that is
// already there: a first load has a skeleton. A fast answer shows nothing.
export function RefreshBar() {
  const renewing = useIsFetching({ predicate: (query) => query.state.data !== undefined }) > 0;
  const shown = useDelayed(renewing, 400);
  return shown ? <div className="refresh-bar" aria-hidden="true" /> : null;
}
