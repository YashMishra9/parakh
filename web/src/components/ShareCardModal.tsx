import { useEffect } from "react";
import type { Diagnosis } from "../types.js";

export function ShareCardModal(props: {
  handle: string;
  diagnosisKind: Diagnosis["kind"];
  onClose: () => void;
}) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        props.onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [props.onClose]);

  const disabled =
    props.diagnosisKind === "empty" || props.diagnosisKind === "thin-history";
  const imageUrl = `/api/card/${encodeURIComponent(props.handle)}.png`;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-card-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          props.onClose();
        }
      }}
    >
      <div className="modal-panel">
        <h2 id="share-card-title" className="modal-title">
          Share card
        </h2>
        <p className="modal-sub">
          1080 x 1350. Your ability profile, your biggest gap, and your next prescribed problem.
        </p>

        <div className="modal-preview-wrap">
          <img
            src={imageUrl}
            alt={`Share card for ${props.handle}`}
            className="modal-preview"
          />
        </div>

        {disabled && (
          <p className="modal-disabled-note">
            There is not enough data to build a profile card yet.
          </p>
        )}

        <div className="modal-actions">
          {disabled ? (
            <button type="button" className="btn btn-primary" disabled>
              Download PNG
            </button>
          ) : (
            <a
              href={imageUrl}
              download={`${props.handle}-parakh.png`}
              className="btn btn-primary modal-download-link"
            >
              Download PNG
            </a>
          )}
          <button type="button" className="btn" onClick={props.onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
