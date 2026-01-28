export default function CollaborationTimeline({ events = [] }) {
  if (!events.length) {
    return (
      <div style={{ fontSize: 13, color: "#6b7280" }}>
        No collaboration activity yet.
      </div>
    );
  }

  return (
    <div style={{ marginTop: 12 }}>
      {events.map((evt, idx) => {
        const isClickable = typeof evt.onNavigate === "function";

        return (
          <div
            key={idx}
            onClick={() => {
              if (isClickable) evt.onNavigate();
            }}
            style={{
              display: "flex",
              gap: 12,
              padding: "10px 0",
              borderBottom: "1px solid #e5e7eb",
              cursor: isClickable ? "pointer" : "default",
              background: isClickable ? "#f8fafc" : "transparent",
            }}
          >
            {/* Timestamp */}
            <div
              style={{
                width: 140,
                fontSize: 12,
                color: "#6b7280",
                flexShrink: 0,
              }}
            >
              {new Date(evt.timestamp).toLocaleString()}
            </div>

            {/* Content */}
            <div style={{ flex: 1 }}>
              <div
                style={{
                  fontWeight: 600,
                  color: isClickable ? "#2563eb" : "#111827",
                }}
              >
                {evt.title}
              </div>

              {evt.description && (
                <div style={{ fontSize: 13, marginTop: 2 }}>
                  {evt.description}
                </div>
              )}

              {isClickable && (
                <div
                  style={{
                    fontSize: 12,
                    color: "#2563eb",
                    marginTop: 4,
                  }}
                >
                  Click to review in draft →
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
