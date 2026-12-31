import { useCallback } from "react";
import tippy from "tippy.js";
import "tippy.js/dist/tippy.css";

function attachTooltip(
  element: Element,
  content: () => string | HTMLElement | undefined,
  list = false,
) {
  const dismiss = (event: KeyboardEvent) => {
    if (event.key === "Escape") tooltip.hide();
  };
  const stopListening = () => document.removeEventListener("keydown", dismiss);
  const tooltip = tippy(element, {
    trigger: list ? "mouseenter focusin click" : "mouseenter focusin",
    ...(list && {
      interactive: true,
      aria: { content: "describedby" },
    }),
    appendTo: () => document.body,
    onShow(instance) {
      const value = content();
      if (!value) return false;
      instance.setContent(value);
      document.addEventListener("keydown", dismiss);
    },
    onHide: stopListening,
    onDestroy: stopListening,
  });
  return () => tooltip.destroy();
}

export function tooltipRef(element: Element | null) {
  if (element)
    return attachTooltip(
      element,
      () => element.getAttribute("data-tooltip") ?? undefined,
    );
}

export function useTooltip<T extends Element>(content: string | undefined) {
  return useCallback(
    (element: T | null) => {
      if (element && content) return attachTooltip(element, () => content);
    },
    [content],
  );
}

export function useListTooltip<T extends Element>(
  items: readonly string[] | undefined,
) {
  return useCallback(
    (element: T | null) => {
      if (!element || !items?.length) return;
      return attachTooltip(
        element,
        () => {
          const list = document.createElement("ul");
          list.className = "tooltip-list";
          for (const item of items) {
            const entry = document.createElement("li");
            entry.textContent = item;
            list.append(entry);
          }
          return list;
        },
        true,
      );
    },
    [items],
  );
}
