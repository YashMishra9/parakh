import type { PrescriptionItem } from "../types.js";

export function Prescription(props: {
  items: PrescriptionItem[];
  provisional?: boolean;
}) {
  if (props.provisional) {
    return null;
  }

  return (
    <section className="block" id="prescription">
      <div className="block-header">
        <div>
          <h2 className="block-title">The prescription</h2>
          <p className="block-note next-sub">
            {props.items.length > 0
              ? `${props.items.length} unsolved problems in the 0.55 to 0.78 window, weakest tag first`
              : "no unsolved problems currently fit the 0.55 to 0.78 window"}
          </p>
        </div>
      </div>

      {props.items.length === 0 ? (
        <p className="state-body">
          Nothing to prescribe right now. Every measured tag is either at your rating or already solved fast.
        </p>
      ) : (
        <ol className="rx-list">
          {props.items.map((item, idx) => (
            <li key={`${item.contestId}/${item.index}`} className="rx-row">
              <span className="rx-num">{String(idx + 1).padStart(2, "0")}</span>
              <div className="rx-main">
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rx-name"
                >
                  {item.index}. {item.name}
                </a>
                <p className="rx-reason">{item.reason}</p>
              </div>
              <div className="rx-right">
                <span className="rx-rating">{item.rating}</span>
                <span className="rx-tag">{item.tag}</span>
              </div>
            </li>
          ))}
        </ol>
      )}
      {props.items.length > 0 && props.items.length < 10 && (
        <p className="list-footnote">
          Only {props.items.length} of 10 unsolved problems fit the 0.55 to 0.78 window.
        </p>
      )}
    </section>
  );
}
