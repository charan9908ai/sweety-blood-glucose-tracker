function ReadingSlotCard({ title, time, icon, reading, isLoading }) {
  return (
    <article className="reading-slot-card">
      <div className="reading-slot-heading">
        <span className="slot-icon" aria-hidden="true">
          {icon}
        </span>
        <div>
          <h3>{title}</h3>
          <p>{time}</p>
        </div>
      </div>
      <div className="reading-slot-value">
        <span>{reading ? reading.glucose_value : "—"}</span>
        <span>mg/dL</span>
      </div>
      <p className="reading-slot-empty">
        {isLoading
          ? "Loading readings…"
          : reading
            ? "Recorded today"
            : "No reading data available"}
      </p>
    </article>
  );
}

export default ReadingSlotCard;
