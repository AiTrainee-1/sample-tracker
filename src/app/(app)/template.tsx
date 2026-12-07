import type { ReactNode } from "react";

/** Pages fade in on navigation (opacity only, so full-screen views inside still cover the window). */
export default function Template({ children }: { children: ReactNode }) {
  return <div className="page-in">{children}</div>;
}
