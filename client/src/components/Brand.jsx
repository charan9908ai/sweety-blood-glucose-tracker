function Brand({ compact = false }) {
  return (
    <div className={`brand${compact ? " brand--compact" : ""}`}>
      <span className="brand-mark" aria-hidden="true">
        S
      </span>
      <span className="brand-name">Sweety</span>
    </div>
  );
}

export default Brand;
