export default function Loading() {
  return (
    <div
      style={{
        minHeight: "40vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <div className="loading-spinner__icon" role="status" aria-label="Загрузка" />
    </div>
  );
}
