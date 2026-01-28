export default function DisabledHint({ show, children }) {
  if (!show) return null;

  return (
    <div
      style={{
        fontSize: 12,
        color: "#6b7280",
        marginTop: 4,
      }}
    >
      {children}
    </div>
  );
}
