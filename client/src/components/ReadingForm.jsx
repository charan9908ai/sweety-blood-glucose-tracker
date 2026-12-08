import { useEffect, useRef, useState } from "react";

const readingSlots = [
  { value: "morning", label: "Morning fasting" },
  { value: "after_breakfast", label: "After breakfast" },
  { value: "after_lunch", label: "After lunch" },
  { value: "after_dinner", label: "After dinner" },
];

function getUtcDateValue() {
  return new Date().toISOString().slice(0, 10);
}

function isValidCalendarDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }

  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(0, 0, 0, 0);
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function ReadingForm({
  open,
  reading,
  readings,
  isSaving,
  error,
  onClose,
  onSave,
}) {
  const dialogRef = useRef(null);
  const [date, setDate] = useState(getUtcDateValue);
  const [slot, setSlot] = useState("");
  const [glucoseValue, setGlucoseValue] = useState("");
  const [validationError, setValidationError] = useState("");

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      setDate(reading?.reading_date || getUtcDateValue());
      setSlot(reading?.slot || "");
      setGlucoseValue(
        reading ? String(reading.glucose_value) : "",
      );
      setValidationError("");
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, reading]);

  const occupiedSlots = readings
    .filter(
      (item) =>
        item.reading_date === date &&
        item.id !== reading?.id,
    )
    .map((item) => item.slot);

  function handleDateChange(event) {
    const nextDate = event.target.value;
    setDate(nextDate);
    setValidationError("");
    if (
      slot &&
      readings.some(
        (item) =>
          item.reading_date === nextDate &&
          item.slot === slot &&
          item.id !== reading?.id,
      )
    ) {
      setSlot("");
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setValidationError("");

    if (!isValidCalendarDate(date)) {
      setValidationError("Enter a valid reading date.");
      return;
    }
    if (date > getUtcDateValue()) {
      setValidationError("A reading date cannot be in the future (UTC).");
      return;
    }
    if (!slot) {
      setValidationError("Choose a reading slot.");
      return;
    }
    if (occupiedSlots.includes(slot)) {
      setValidationError("A reading already exists for this slot on this date.");
      return;
    }
    if (!/^\d+$/.test(glucoseValue)) {
      setValidationError("Enter a whole-number glucose value.");
      return;
    }

    const value = Number(glucoseValue);
    if (!Number.isInteger(value) || value < 40 || value > 600) {
      setValidationError("Glucose value must be an integer from 40 to 600 mg/dL.");
      return;
    }

    await onSave({
      reading_date: date,
      slot,
      glucose_value: value,
    });
  }

  return (
    <dialog
      ref={dialogRef}
      className="reading-dialog"
      aria-labelledby="reading-dialog-title"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="dialog-heading">
        <div>
          <p className="section-eyebrow">
            {reading ? "UPDATE YOUR LOG" : "ADD TO YOUR LOG"}
          </p>
          <h2 id="reading-dialog-title">
            {reading ? "Edit reading" : "Add a reading"}
          </h2>
        </div>
        <button
          className="icon-button"
          type="button"
          aria-label="Close form"
          onClick={onClose}
          disabled={isSaving}
        >
          <span aria-hidden="true">×</span>
        </button>
      </div>

      <form className="reading-form" onSubmit={handleSubmit}>
        <label className="field-label" htmlFor="reading-date">
          Date
        </label>
        <input
          id="reading-date"
          type="date"
          value={date}
          max={getUtcDateValue()}
          onChange={handleDateChange}
          required
        />

        <label className="field-label" htmlFor="reading-slot">
          Reading slot
        </label>
        <select
          id="reading-slot"
          value={slot}
          onChange={(event) => setSlot(event.target.value)}
          required
        >
          <option value="" disabled>
            Choose a time
          </option>
          {readingSlots.map((readingSlot) => (
            <option
              key={readingSlot.value}
              value={readingSlot.value}
              disabled={occupiedSlots.includes(readingSlot.value)}
            >
              {readingSlot.label}
            </option>
          ))}
        </select>

        <label className="field-label" htmlFor="glucose-value">
          Glucose value <span className="field-unit">(mg/dL)</span>
        </label>
        <input
          id="glucose-value"
          type="number"
          min="40"
          max="600"
          step="1"
          inputMode="numeric"
          value={glucoseValue}
          onChange={(event) => setGlucoseValue(event.target.value)}
          placeholder="For example, 105"
          required
        />

        {(validationError || error) && (
          <p className="form-error" role="alert">
            {error || validationError}
          </p>
        )}
        <div className="dialog-actions">
          <button
            className="button button--secondary"
            type="button"
            onClick={onClose}
            disabled={isSaving}
          >
            Cancel
          </button>
          <button
            className="button button--primary"
            type="submit"
            disabled={isSaving}
          >
            {isSaving
              ? "Saving…"
              : reading
                ? "Save changes"
                : "Save reading"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export default ReadingForm;
