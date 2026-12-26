import { useEffect, useRef } from "react";

const DELAY = 400; // a pointer that only passes over a control shows nothing
const GAP = 8;

// The one tooltip of the app. An element asks for it with data-tip="…", and this shows the text for
// the pointer and for the keyboard focus. (title="" is slow, cannot be styled, and never shows for
// the keyboard.) Touch has no hover, so a tip may only add to what the screen says already.
export function Tips() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const tip = ref.current!;
    let owner: HTMLElement | null = null;
    let timer = 0;
    let hiddenAt = -Infinity;

    function hide() {
      window.clearTimeout(timer);
      if (!owner) return;
      if (owner.getAttribute("aria-describedby") === tip.id) {
        owner.removeAttribute("aria-describedby");
      }
      if (tip.dataset.open) {
        delete tip.dataset.open;
        tip.hidePopover?.();
        hiddenAt = performance.now();
      }
      owner = null;
    }

    function show() {
      const text = owner?.dataset.tip;
      if (!owner?.isConnected || !text) return hide();
      tip.textContent = text;
      tip.dataset.open = "true";
      // In the top layer, so it is over an open dialog and no scroll box cuts it.
      tip.showPopover?.();
      // Only when it adds something: the name of an icon button is read already.
      if (owner.getAttribute("aria-label") !== text && !owner.hasAttribute("aria-describedby")) {
        owner.setAttribute("aria-describedby", tip.id);
      }

      const at = owner.getBoundingClientRect();
      // Without the scrollbar, which innerWidth counts.
      const { clientWidth: roomX, clientHeight: roomY } = document.documentElement;
      const { offsetWidth: width, offsetHeight: height } = tip;
      const inside = (value: number, size: number, room: number) =>
        Math.max(GAP, Math.min(value, room - size - GAP));
      let left = at.left + (at.width - width) / 2;
      let top = at.bottom + GAP;
      if (owner.closest(".sidebar") && at.right + GAP + width < roomX) {
        left = at.right + GAP;
        top = at.top + (at.height - height) / 2;
      } else if (top + height > roomY - GAP) {
        top = at.top - height - GAP;
      }
      tip.style.left = `${inside(left, width, roomX)}px`;
      tip.style.top = `${inside(top, height, roomY)}px`;
    }

    const target = (event: Event) =>
      event.target instanceof Element ? event.target.closest<HTMLElement>("[data-tip]") : null;

    function onOver(event: PointerEvent) {
      if (event.pointerType === "touch") return;
      const next = target(event);
      if (next === owner) return;
      // An open menu is its own explanation.
      if (next?.getAttribute("aria-expanded") === "true") return hide();
      hide();
      if (!next) return;
      owner = next;
      // From one control to the next: no second wait.
      timer = window.setTimeout(show, performance.now() - hiddenAt < 300 ? 0 : DELAY);
    }
    function onFocus(event: FocusEvent) {
      const next = target(event);
      // Not for a click: the person knows what they just pressed.
      if (!next?.matches(":focus-visible")) return;
      hide();
      owner = next;
      show();
    }
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && hide();

    document.addEventListener("pointerover", onOver);
    document.addEventListener("focusin", onFocus);
    document.addEventListener("focusout", hide);
    document.addEventListener("pointerdown", hide);
    document.addEventListener("keydown", onKey);
    document.addEventListener("scroll", hide, true);
    document.documentElement.addEventListener("pointerleave", hide);
    return () => {
      hide();
      document.removeEventListener("pointerover", onOver);
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("focusout", hide);
      document.removeEventListener("pointerdown", hide);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("scroll", hide, true);
      document.documentElement.removeEventListener("pointerleave", hide);
    };
  }, []);

  return <div ref={ref} id="tip" className="tip" role="tooltip" popover="manual" />;
}
