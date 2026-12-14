import { useEffect } from "react";

type Props = {
  title: string;
  text: string;
  confirm: string;
  cancel: string;
  onConfirm: () => void;
  onCancel: () => void;
};

// A question over the screen that needs a yes or no, such as "Resign?".
// Escape or the backdrop says no; the safe answer has the focus.
export default function ConfirmDialog({ title, text, confirm, cancel, onConfirm, onCancel }: Props) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  return (
    <div className="dialog-backdrop" onClick={(event) => event.target === event.currentTarget && onCancel()}>
      <div className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-text">
        <h2 id="confirm-title">{title}</h2>
        <p id="confirm-text" className="dialog-text">{text}</p>
        <div className="dialog-actions">
          <button type="button" className="btn" autoFocus onClick={onCancel}>
            {cancel}
          </button>
          <button type="button" className="btn btn-gold" onClick={onConfirm}>
            {confirm}
          </button>
        </div>
      </div>
    </div>
  );
}
