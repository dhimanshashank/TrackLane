// The first-load screen (#boot) is plain HTML and CSS in index.html, outside React. So it shows
// before the code of the app has arrived, and its motion goes on while one waiting screen
// replaces another (session, then workspaces). React only says when it may go away.
let waiting = 0;
let started = false;

function sync() {
  const ready = started && waiting === 0;
  // "/" and "/privacy" arrive with their content (scripts/prerender.mjs). It stays on screen, in
  // the place of #boot, until React has drawn the page.
  const early = document.getElementById("prerender");
  if (early) {
    if (ready) early.remove();
    return;
  }
  const boot = document.getElementById("boot");
  if (boot) boot.hidden = ready;
}

// A screen that has nothing to show yet holds #boot open. Call the result when it goes away.
export function holdBoot() {
  waiting += 1;
  sync();
  return () => {
    waiting -= 1;
    sync();
  };
}

// Once, after the first draw of React. From then on #boot shows only while a screen holds it.
export function appStarted() {
  started = true;
  sync();
}
