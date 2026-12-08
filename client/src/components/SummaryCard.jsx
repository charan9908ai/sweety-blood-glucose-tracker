function SummaryCard({ label, unit, icon, tone, value }) {
  return (
    <article className="summary-card">
      <span className={`summary-icon summary-icon--${tone}`} aria-hidden="true">
        {icon}
      </span>
      <div>
        <p className="summary-label">{label}</p>
        <p className="summary-value">
          <span>{value}</span>
          <span className="summary-unit">{unit}</span>
        </p>
      </div>
    </article>
  );
}

export default SummaryCard;
