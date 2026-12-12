import { useCallback, useState } from "react";

type Perm = { granted: boolean; canAskAgain: boolean; status: string };
type Pending = { action: () => void; onDenied?: () => void } | null;

// check -> explain -> request -> (denied & cannot ask) -> open settings.
// Optional onDenied lets a screen continue with reduced capability when the user says no.
export function usePermissionFlow(getPerm: () => Promise<Perm>, requestPerm: () => Promise<Perm>) {
  const [sheet, setSheet] = useState<{ visible: boolean; blocked: boolean }>({ visible: false, blocked: false });
  const [pending, setPending] = useState<Pending>(null);

  const run = useCallback(
    async (action: () => void, onDenied?: () => void) => {
      let p: Perm;
      try {
        p = await getPerm();
      } catch {
        p = { granted: false, canAskAgain: true, status: "undetermined" };
      }
      if (p.granted) return action();
      setPending({ action, onDenied });
      setSheet({ visible: true, blocked: !p.canAskAgain && p.status !== "undetermined" });
    },
    [getPerm],
  );

  const onContinue = useCallback(async () => {
    let r: Perm;
    try {
      r = await requestPerm();
    } catch {
      r = { granted: false, canAskAgain: false, status: "denied" };
    }
    if (r.granted) {
      setSheet({ visible: false, blocked: false });
      const a = pending?.action;
      setPending(null);
      a?.();
    } else if (!r.canAskAgain) {
      setSheet({ visible: true, blocked: true });
    } else {
      setSheet({ visible: false, blocked: false });
      const d = pending?.onDenied;
      setPending(null);
      d?.();
    }
  }, [requestPerm, pending]);

  const onClose = useCallback(() => {
    setSheet({ visible: false, blocked: false });
    const d = pending?.onDenied;
    setPending(null);
    d?.();
  }, [pending]);

  return { run, sheet, onContinue, onClose };
}
