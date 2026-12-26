import { useLayoutEffect } from "react";
import { holdBoot } from "../lib/boot";
import { useDelayed } from "../lib/use-delayed";
import { Main } from "./Main";

// For a screen that can draw nothing yet. The picture is #boot in index.html; this holds it open
// and tells a screen reader what goes on. 5 s: the same moment as the line in #boot.
export function BootScreen() {
  // Before the browser paints, so there is no empty frame between two waiting screens.
  useLayoutEffect(holdBoot, []);
  const slow = useDelayed(true, 5000);

  return (
    <Main className="sr-only">
      <p role="status">{slow ? "Still loading. This can take up to a minute." : "Loading"}</p>
    </Main>
  );
}
