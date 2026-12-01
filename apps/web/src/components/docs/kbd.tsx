import type { ReactNode } from "react";

export const Kbd = ({ children }: { readonly children: ReactNode }) => (
  <kbd className="bg-foreground/[0.06] text-muted-foreground text-fine inline-flex h-5 min-w-5 items-center justify-center rounded-md px-1.5 font-sans font-medium">
    {children}
  </kbd>
);
