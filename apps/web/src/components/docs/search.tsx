import { Search as SearchIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { Kbd } from "#/components/docs/kbd.tsx";
import { m } from "#/paraglide/messages.js";

const loadDialog = async () =>
  await import("#/components/docs/search-dialog.tsx");

type SearchDialog = Awaited<ReturnType<typeof loadDialog>>["SearchDialog"];

const isMac = () => /Mac|iPhone|iPad/u.test(navigator.userAgent);

export const Search = () => {
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<SearchDialog>();
  const Dialog = dialog;
  const [failed, setFailed] = useState(false);
  const requested = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);

  const request = useCallback(() => {
    if (requested.current) {
      return;
    }

    const load = async () => {
      try {
        const { SearchDialog } = await loadDialog();
        setFailed(false);
        setDialog(() => SearchDialog);
      } catch {
        requested.current = false;
        setFailed(true);
      }
    };

    requested.current = true;
    void load();
  }, []);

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
        request();
        setOpen((current) => Dialog === undefined || !current);
      } else if (event.key === "Escape" && Dialog === undefined) {
        setOpen(false);
      }
    };

    window.addEventListener("keydown", onKey);

    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [Dialog, request]);

  return (
    <div className="relative">
      <button
        aria-expanded={open && Dialog !== undefined}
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
      {Dialog !== undefined && (
        <Dialog finalFocus={trigger} onOpenChange={setOpen} open={open} />
      )}
      {open && failed && (
        <output className="bg-card shadow-pop absolute top-full right-0 z-50 mt-2 w-56 rounded-lg p-3 text-sm">
          {m.search_load_error()}
        </output>
      )}
    </div>
  );
};
