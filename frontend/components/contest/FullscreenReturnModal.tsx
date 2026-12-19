"use client";

import { useEffect, useState } from "react";
import { Maximize } from "lucide-react";
import { Button } from "../ui/button";
import { Modal, ModalFooter } from "../ui/modal";

/** Out of full screen: time to come back before it counts as a strike. */
export default function FullscreenReturnModal({ deadline, onReturn }: { deadline: number; onReturn: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(interval);
  }, []);
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));

  return (
    <Modal z="z-[9999]" className="max-w-sm">
      <div className="p-6">
        <h2 className="text-lg font-semibold tracking-tight text-foreground">You left full screen</h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          Return within <span className="font-medium tabular-nums text-warning">{seconds} s</span> and it doesn&apos;t count. After that it
          is a strike.
        </p>
      </div>
      <ModalFooter>
        <Button variant="primary" autoFocus onClick={onReturn}>
          <Maximize /> Return to full screen
        </Button>
      </ModalFooter>
    </Modal>
  );
}
