import { Search as SearchIcon } from "lucide-react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";

import { Kbd } from "#/components/docs/kbd.tsx";
import { m } from "#/paraglide/messages.js";

// The dialog, its combobox, and the docs index load once the pointer or focus reaches the trigger, or the
// shortcut is pressed, so a page that never searches skips them.
const SearchDialog = lazy(async () => {
  const { SearchDialog: Dialog } =
    await import("#/components/docs/search-dialog.tsx");

  return { default: Dialog };
});

const isMac = () => /Mac|iPhone|iPad/u.test(navigator.userAgent);

export const Search = () => {
  const [open, setOpen] = useState(false);
  const [requested, setRequested] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);

  const request = () => {
    setRequested(true);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const typing =
        event.target instanceof HTMLElement &&
        (event.target.isContentEditable ||
          ["INPUT", "SELECT", "TEXTAREA"].includes(event.target.tagName));

      const shortcut =
        (event.key === "k" && (event.metaKey || event.ctrlKey)) ||
        (event.key === "/" && !typing);

      if (shortcut) {
        event.preventDefault();
        setRequested(true);
        setOpen((current) => !current);
      }
    };

    window.addEventListener("keydown", onKey);

    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <>
      <button
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={m.search_docs()}
        className="bg-card text-muted-foreground shadow-rest hover:text-foreground focus-visible:ring-foreground/30 flex h-8 items-center gap-2 rounded-full px-2 text-sm transition-colors outline-none focus-visible:ring-2 sm:w-52 sm:pr-1.5 sm:pl-3"
        onClick={() => {
          request();
          setOpen(true);
        }}
        onFocus={request}
        onPointerEnter={request}
        ref={trigger}
        type="button"
      >
        <SearchIcon className="size-4 shrink-0" strokeWidth={2} />
        <span className="hidden flex-1 text-left sm:inline">
          {m.search_placeholder_short()}
        </span>
        <span className="hidden items-center gap-0.5 sm:flex">
          <Kbd>{isMac() ? "⌘" : "Ctrl"}</Kbd>
          <Kbd>K</Kbd>
        </span>
      </button>
      {requested && (
        <Suspense>
          <SearchDialog
            finalFocus={trigger}
            onOpenChange={setOpen}
            open={open}
          />
        </Suspense>
      )}
    </>
  );
};
