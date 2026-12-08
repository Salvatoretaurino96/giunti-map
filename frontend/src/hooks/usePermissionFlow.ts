import { useCallback, useState } from "react";

type Perm = { granted: boolean; canAskAgain: boolean; status: string };

// check -> explain -> request -> (denied & cannot ask) -> open settings.
export function usePermissionFlow(getPerm: () => Promise<Perm>, requestPerm: () => Promise<Perm>) {
  const [sheet, setSheet] = useState<{ visible: boolean; blocked: boolean }>({ visible: false, blocked: false });
  const [pending, setPending] = useState<(() => void) | null>(null);

  const run = useCallback(
    async (action: () => void) => {
      const p = await getPerm();
      if (p.granted) return action();
      setPending(() => action);
      setSheet({ visible: true, blocked: !p.canAskAgain && p.status !== "undetermined" });
    },
    [getPerm],
  );

  const onContinue = useCallback(async () => {
    const r = await requestPerm();
    if (r.granted) {
      setSheet({ visible: false, blocked: false });
      pending?.();
    } else {
      setSheet({ visible: true, blocked: !r.canAskAgain });
      if (r.canAskAgain) setSheet({ visible: false, blocked: false });
    }
  }, [requestPerm, pending]);

  const onClose = useCallback(() => setSheet({ visible: false, blocked: false }), []);

  return { run, sheet, onContinue, onClose };
}
