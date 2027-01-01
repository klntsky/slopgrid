import { ChevronDown } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import tippy from "tippy.js";
import type { SkillRepository } from "../../shared/skills";
import type { ValidationAttributes } from "./validation-feedback";

// The current pstack and gstack branches exceed the checkout size limit.
const presets = [
  {
    name: "pstack",
    url: "https://github.com/cursor/plugins",
    revision: "3fe2823ce17c1656c222d4b7c59d3f82fbf20143",
    folder: "pstack/skills",
  },
  {
    name: "gstack",
    url: "https://github.com/garrytan/gstack",
    revision: "50a7cf8552c0101555b9552b5bd838ce67f8c52f",
    folder: "",
  },
  {
    name: "superpowers",
    url: "https://github.com/obra/superpowers",
    revision: "",
    folder: "skills",
  },
  {
    name: "icare.how skills",
    url: "https://github.com/klntsky/icare",
    revision: "",
    folder: "skills",
  },
];

export function SkillRepositoryUrl({
  url,
  validation,
  onChange,
}: {
  url: string;
  validation: ValidationAttributes;
  onChange: (change: Partial<SkillRepository>) => void;
}) {
  const id = useId();
  const listId = `${id}-list`;
  const field = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [active, setActive] = useState<number | null>(null);
  const [portal, setPortal] = useState<HTMLDivElement | null>(null);
  const open = active !== null;
  useLayoutEffect(() => {
    if (!open || !field.current) return;
    const content = document.createElement("div");
    const popup = tippy(field.current, {
      content,
      trigger: "manual",
      interactive: true,
      showOnCreate: true,
      placement: "bottom-start",
      offset: [0, 4],
      duration: 0,
      maxWidth: "none",
      arrow: false,
      role: "presentation",
      aria: { content: null, expanded: false },
      appendTo: () => document.body,
      theme: "skill-repository-picker",
      onClickOutside: () => setActive(null),
    });
    setPortal(content);
    return () => {
      popup.destroy();
      setPortal(null);
    };
  }, [open]);

  function choose(index: number) {
    const { url, revision, folder } = presets[index];
    onChange({ url, revision, folder, branch: undefined });
    setActive(null);
  }

  return (
    <div>
      <label htmlFor={id}>GitHub repository URL</label>
      <div className="skills-url-picker" ref={field}>
        <input
          id={id}
          ref={input}
          role="combobox"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          {...validation}
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-activedescendant={
            active !== null && active >= 0 ? `${listId}-${active}` : undefined
          }
          placeholder="https://github.com/owner/repository"
          value={url}
          onFocus={() => setActive(-1)}
          onClick={() => setActive((current) => current ?? -1)}
          onBlur={() => setActive(null)}
          onChange={(event) => {
            setActive(null);
            onChange({ url: event.target.value, branch: undefined });
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              const step = event.key === "ArrowDown" ? 1 : -1;
              const count = presets.length;
              setActive((current) => {
                if (current === null || current < 0)
                  return step === 1 ? 0 : count - 1;
                return (current + step + count) % count;
              });
            } else if (event.key === "Enter" && active !== null && active >= 0) {
              event.preventDefault();
              choose(active);
            } else if (event.key === "Escape" && open) {
              event.preventDefault();
              event.stopPropagation();
              setActive(null);
            }
          }}
        />
        <button
          type="button"
          className="skills-url-toggle"
          tabIndex={-1}
          aria-label="Skill repository presets"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            input.current?.focus();
            setActive(open ? null : -1);
          }}
        >
          <ChevronDown size={16} aria-hidden="true" />
        </button>
      </div>
      {open &&
        portal &&
        createPortal(
          <ul
            id={listId}
            className="skills-url-options"
            role="listbox"
            aria-label="Skill repository presets"
            style={{
              width: `min(${field.current?.offsetWidth ?? 0}px, calc(100vw - 16px))`,
            }}
            onMouseDown={(event) => event.preventDefault()}
          >
            {presets.map(({ name }, index) => (
              <li
                id={`${listId}-${index}`}
                key={name}
                role="option"
                aria-selected={index === active}
                onClick={() => choose(index)}
              >
                {name}
              </li>
            ))}
          </ul>,
          portal,
        )}
    </div>
  );
}
