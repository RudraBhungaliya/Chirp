import { useState } from "react";
import { attempt, setState, useStore } from "@/state/store";
import Modal, { Button } from "./Modal";

// confirm({ title, body, actions: [{ label, danger, run }] })
// eslint-disable-next-line react-refresh/only-export-components
export const confirm = (options) => setState({ confirm: options });

export function ConfirmHost() {
  const options = useStore((s) => s.confirm);
  const [busy, setBusy] = useState(false);
  if (!options) return null;
  const close = () => setState({ confirm: null });
  return (
    <Modal title={options.title} onClose={close} className="max-w-sm">
      <div className="px-5 pb-5">
        {options.body && <p className="text-sm text-dim mb-5">{options.body}</p>}
        <div className="flex flex-col items-end gap-2">
          {options.actions.map((action) => (
            <Button
              key={action.label}
              disabled={busy}
              variant={action.danger ? "danger" : "primary"}
              onClick={async () => {
                setBusy(true);
                await attempt(Promise.resolve(action.run()));
                setBusy(false);
                close();
              }}
            >
              {action.label}
            </Button>
          ))}
          <Button variant="ghost" onClick={close}>Cancel</Button>
        </div>
      </div>
    </Modal>
  );
}
