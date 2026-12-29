import { useEffect, useState } from "react";

/**
 * Renders again when the user comes back to the app, so that dates and the reminder are right after a night
 * in the background. Only a re-render: an exercise, the week without power and typed text are left as they are.
 */
export function useRerenderOnReturn(): void {
  const [, setReturns] = useState(0);

  useEffect(() => {
    const rerender = () => {
      if (document.visibilityState !== "hidden") setReturns((n) => n + 1);
    };
    document.addEventListener("visibilitychange", rerender);
    window.addEventListener("focus", rerender);
    return () => {
      document.removeEventListener("visibilitychange", rerender);
      window.removeEventListener("focus", rerender);
    };
  }, []);
}
