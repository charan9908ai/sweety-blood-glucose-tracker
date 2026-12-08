import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import ApiStatus from "./ApiStatus.jsx";
import Brand from "./Brand.jsx";
import ReadingForm from "./ReadingForm.jsx";
import ReadingSlotCard from "./ReadingSlotCard.jsx";
import SummaryCard from "./SummaryCard.jsx";
import {
  createReading,
  deleteReading,
  fetchReadings,
  updateReading,
} from "../api/readings.js";
import { fetchReport } from "../api/reports.js";

const summaryItems = [
  { key: "highest", label: "Highest", unit: "mg/dL", icon: "↑", tone: "rose" },
  { key: "lowest", label: "Lowest", unit: "mg/dL", icon: "↓", tone: "blue" },
  { key: "average", label: "Average", unit: "mg/dL", icon: "⌁", tone: "green" },
  {
    key: "total",
    label: "Total readings",
    unit: "readings",
    icon: "•",
    tone: "gold",
  },
];

const readingSlots = [
  {
    value: "morning",
    title: "Morning fasting",
    time: "Before breakfast",
    icon: "☀",
  },
  {
    value: "after_breakfast",
    title: "After breakfast",
    time: "After your first meal",
    icon: "◷",
  },
  {
    value: "after_lunch",
    title: "After lunch",
    time: "After your midday meal",
    icon: "◉",
  },
  {
    value: "after_dinner",
    title: "After dinner",
    time: "After your evening meal",
    icon: "☾",
  },
];

const reportPeriods = [
  { value: "daily", label: "Daily" },
  { value: "month_to_date", label: "Month to date" },
  { value: "previous_month", label: "Previous month" },
];

function getUtcDateValue() {
  return new Date().toISOString().slice(0, 10);
}

function isValidCalendarDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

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

function formatCalendarDate(value, options) {
  return new Intl.DateTimeFormat("en-US", {
    ...options,
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00.000Z`));
}

function getGreetingName(name) {
  return name?.trim().split(/\s+/)[0] || "there";
}

function getRequestErrorMessage(error) {
  if (error.status === 400) return error.message;
  if (error.status === 404) {
    return "That reading could not be found. It may have already been removed.";
  }
  if (error.status === 409) {
    return error.message || "A reading already exists for that date and slot.";
  }
  if (error.status === 500) {
    return "The readings service could not complete the request. Please try again.";
  }
  return error.message || "Unable to complete the reading request.";
}

function getReportErrorMessage(error) {
  if (error.status === 400) return error.message;
  if (error.status === 500) {
    return "The reports service could not complete the request. Please try again.";
  }
  return error.message || "Unable to load this report.";
}

function Dashboard({ user, token, apiStatus, onLogout, onSessionExpired }) {
  const [activeReport, setActiveReport] = useState("daily");
  const [dailyReportDate, setDailyReportDate] = useState(getUtcDateValue);
  const [report, setReport] = useState(null);
  const [isReportLoading, setIsReportLoading] = useState(true);
  const [reportError, setReportError] = useState("");
  const [isReadingFormOpen, setIsReadingFormOpen] = useState(false);
  const [editingReading, setEditingReading] = useState(null);
  const [readings, setReadings] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [formError, setFormError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [deletingReadingId, setDeletingReadingId] = useState(null);
  const [dashboardMessage, setDashboardMessage] = useState(null);
  const [historyDate, setHistoryDate] = useState("");
  const reportRequestId = useRef(0);
  const todayDate = getUtcDateValue();
  const today = formatCalendarDate(todayDate, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  const loadReadings = useCallback(async () => {
    setIsLoading(true);
    setLoadError("");

    try {
      setReadings(await fetchReadings(token));
      return true;
    } catch (error) {
      if (error.status === 401) {
        onSessionExpired();
        return false;
      }
      setLoadError(getRequestErrorMessage(error));
      return false;
    } finally {
      setIsLoading(false);
    }
  }, [onSessionExpired, token]);

  useEffect(() => {
    loadReadings();
  }, [loadReadings]);

  const loadReport = useCallback(
    async (period, date) => {
      const requestId = ++reportRequestId.current;
      setIsReportLoading(true);
      setReportError("");
      setReport(null);

      if (
        period === "daily" &&
        (!isValidCalendarDate(date) || date > getUtcDateValue())
      ) {
        setReportError("Choose a valid date no later than today (UTC).");
        setIsReportLoading(false);
        return false;
      }

      try {
        const result = await fetchReport(token, period, date);
        if (requestId !== reportRequestId.current) return false;
        setReport(result);
        return true;
      } catch (error) {
        if (requestId !== reportRequestId.current) return false;
        if (error.status === 401) {
          onSessionExpired();
          return false;
        }
        setReportError(getReportErrorMessage(error));
        return false;
      } finally {
        if (requestId === reportRequestId.current) {
          setIsReportLoading(false);
        }
      }
    },
    [onSessionExpired, token],
  );

  useEffect(() => {
    loadReport(activeReport, dailyReportDate);
    return () => {
      reportRequestId.current += 1;
    };
  }, [activeReport, dailyReportDate, loadReport]);

  const todayReadings = useMemo(
    () => readings.filter((reading) => reading.reading_date === todayDate),
    [readings, todayDate],
  );
  const visibleHistory = useMemo(
    () =>
      historyDate
        ? readings.filter((reading) => reading.reading_date === historyDate)
        : readings,
    [historyDate, readings],
  );

  const activeReportData =
    report &&
    report.period === activeReport &&
    (activeReport !== "daily" || report.start_date === dailyReportDate)
      ? report
      : null;
  const reportIsPending =
    isReportLoading || (!reportError && activeReportData === null);
  const reportStats = {
    highest: activeReportData?.highest_value ?? "—",
    lowest: activeReportData?.lowest_value ?? "—",
    average: activeReportData?.average_value ?? "—",
    total: activeReportData?.total_readings ?? "—",
  };
  const reportPeriodLabel =
    reportPeriods.find((period) => period.value === activeReport)?.label ||
    "Report";

  function closeReadingForm() {
    setIsReadingFormOpen(false);
    setEditingReading(null);
    setFormError("");
  }

  function openCreateForm() {
    setEditingReading(null);
    setFormError("");
    setDashboardMessage(null);
    setIsReadingFormOpen(true);
  }

  function openEditForm(reading) {
    setEditingReading(reading);
    setFormError("");
    setDashboardMessage(null);
    setIsReadingFormOpen(true);
  }

  async function handleSaveReading(readingData) {
    setIsSaving(true);
    setFormError("");
    setDashboardMessage(null);

    try {
      if (editingReading) {
        await updateReading(token, editingReading.id, readingData);
      } else {
        await createReading(token, readingData);
      }

      const message = editingReading
        ? "Reading updated successfully."
        : "Reading added successfully.";
      closeReadingForm();
      setDashboardMessage({ type: "success", text: message });
      await Promise.all([
        loadReadings(),
        loadReport(activeReport, dailyReportDate),
      ]);
    } catch (error) {
      if (error.status === 401) {
        onSessionExpired();
        return;
      }
      setFormError(getRequestErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDeleteReading(reading) {
    const slot = readingSlots.find((item) => item.value === reading.slot);
    const slotLabel = slot?.title || "this reading";
    if (
      !window.confirm(
        `Delete the ${slotLabel} reading from ${formatCalendarDate(reading.reading_date, {
          month: "long",
          day: "numeric",
          year: "numeric",
        })}? This cannot be undone.`,
      )
    ) {
      return;
    }

    setDeletingReadingId(reading.id);
    setDashboardMessage(null);
    try {
      await deleteReading(token, reading.id);
      setDashboardMessage({ type: "success", text: "Reading deleted." });
      await Promise.all([
        loadReadings(),
        loadReport(activeReport, dailyReportDate),
      ]);
    } catch (error) {
      if (error.status === 401) {
        onSessionExpired();
        return;
      }
      setDashboardMessage({
        type: "error",
        text: getRequestErrorMessage(error),
      });
    } finally {
      setDeletingReadingId(null);
    }
  }

  return (
    <div className="dashboard-page">
      <header className="topbar">
        <div className="topbar-inner">
          <Brand compact />
          <div className="topbar-actions">
            <ApiStatus status={apiStatus} />
            <button className="button button--logout" type="button" onClick={onLogout}>
              <span aria-hidden="true">↗</span>
              Log out
            </button>
          </div>
        </div>
      </header>

      <main className="dashboard-main">
        <section className="dashboard-welcome" aria-labelledby="dashboard-title">
          <div>
            <p className="eyebrow">YOUR DAILY OVERVIEW</p>
            <h1 id="dashboard-title">
              Welcome back, {getGreetingName(user.name)}
            </h1>
            <p className="dashboard-date">{today}</p>
          </div>
          <div className="welcome-note">
            <span className="welcome-note-icon" aria-hidden="true">
              ✦
            </span>
            <p>
              Every reading is a small step toward understanding your health.
            </p>
          </div>
        </section>

        <section className="dashboard-section" aria-labelledby="today-heading">
          <div className="section-heading">
            <div>
              <p className="section-eyebrow">YOUR DAILY LOG</p>
              <h2 id="today-heading">Today&apos;s readings</h2>
            </div>
            <button
              className="button button--primary"
              type="button"
              onClick={openCreateForm}
              disabled={isLoading}
            >
              <span className="button-plus" aria-hidden="true">
                +
              </span>
              Add reading
            </button>
          </div>

          <div className="reading-slots-grid">
            {readingSlots.map((slot) => (
              <ReadingSlotCard
                key={slot.value}
                {...slot}
                reading={todayReadings.find(
                  (reading) => reading.slot === slot.value,
                )}
                isLoading={isLoading}
              />
            ))}
          </div>

          {loadError && (
            <div className="data-message data-message--error" role="alert">
              <p>{loadError}</p>
              <button
                className="button button--secondary button--small"
                type="button"
                onClick={loadReadings}
                disabled={isLoading}
              >
                Try again
              </button>
            </div>
          )}
          {dashboardMessage && (
            <p
              className={`data-message data-message--${dashboardMessage.type}`}
              role={dashboardMessage.type === "error" ? "alert" : "status"}
            >
              {dashboardMessage.text}
            </p>
          )}
        </section>

        <section
          className="dashboard-section history-section"
          aria-labelledby="history-heading"
        >
          <div className="section-heading history-heading">
            <div>
              <p className="section-eyebrow">YOUR SAVED ENTRIES</p>
              <h2 id="history-heading">Reading history</h2>
            </div>
            <label className="history-filter">
              <span>Filter by date</span>
              <input
                type="date"
                value={historyDate}
                max={todayDate}
                onChange={(event) => setHistoryDate(event.target.value)}
              />
            </label>
          </div>

          {historyDate && (
            <button
              className="history-clear-filter"
              type="button"
              onClick={() => setHistoryDate("")}
            >
              Show all dates
            </button>
          )}

          {isLoading ? (
            <p className="history-empty" role="status">
              Loading reading history…
            </p>
          ) : loadError ? (
            <p className="history-empty" role="status">
              Reading history could not be loaded.
            </p>
          ) : visibleHistory.length > 0 ? (
            <div className="history-list">
              {visibleHistory.map((reading) => {
                const slot = readingSlots.find(
                  (item) => item.value === reading.slot,
                );
                return (
                  <article className="history-row" key={reading.id}>
                    <time
                      className="history-date"
                      dateTime={reading.reading_date}
                    >
                      {formatCalendarDate(reading.reading_date, {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </time>
                    <span className="history-slot">
                      {slot?.title || reading.slot}
                    </span>
                    <strong className="history-value">
                      {reading.glucose_value} <span>mg/dL</span>
                    </strong>
                    <div className="history-actions">
                      <button
                        className="button button--secondary button--small"
                        type="button"
                        onClick={() => openEditForm(reading)}
                        disabled={deletingReadingId !== null}
                      >
                        Edit
                      </button>
                      <button
                        className="button button--danger button--small"
                        type="button"
                        onClick={() => handleDeleteReading(reading)}
                        disabled={deletingReadingId !== null}
                      >
                        {deletingReadingId === reading.id
                          ? "Deleting…"
                          : "Delete"}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <p className="history-empty">
              {historyDate
                ? "No readings were saved for this date."
                : "No readings have been saved yet."}
            </p>
          )}
        </section>

        <section className="dashboard-section reports-section" aria-labelledby="reports-heading">
          <div className="section-heading report-heading">
            <div>
              <p className="section-eyebrow">NOTICE YOUR PATTERNS</p>
              <h2 id="reports-heading">Reports</h2>
            </div>
            <div className="report-controls">
              <div
                className="report-periods"
                role="group"
                aria-label="Report period"
              >
                {reportPeriods.map((period) => (
                  <button
                    className={`period-button${
                      activeReport === period.value ? " is-active" : ""
                    }`}
                    key={period.value}
                    type="button"
                    aria-pressed={activeReport === period.value}
                    onClick={() => setActiveReport(period.value)}
                  >
                    {period.label}
                  </button>
                ))}
              </div>
              {activeReport === "daily" && (
                <label className="report-date-filter">
                  <span>Daily report date (UTC)</span>
                  <input
                    type="date"
                    value={dailyReportDate}
                    max={todayDate}
                    onChange={(event) =>
                      setDailyReportDate(event.target.value)
                    }
                  />
                </label>
              )}
            </div>
          </div>

          {activeReportData && (
            <p className="report-range">
              {reportPeriodLabel}:{" "}
              <strong>
                {formatCalendarDate(activeReportData.start_date, {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                })}
                {" – "}
                {formatCalendarDate(activeReportData.end_date, {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                })}
              </strong>{" "}
              <span>(UTC)</span>
            </p>
          )}

          {reportError && (
            <div className="data-message data-message--error" role="alert">
              <p>{reportError}</p>
              <button
                className="button button--secondary button--small"
                type="button"
                onClick={() => loadReport(activeReport, dailyReportDate)}
                disabled={isReportLoading}
              >
                Try again
              </button>
            </div>
          )}

          <div className="summary-grid report-summary-grid">
            {summaryItems.map(({ key, ...item }) => (
              <SummaryCard
                key={key}
                {...item}
                value={reportIsPending ? "—" : reportStats[key]}
              />
            ))}
          </div>

          <section
            className="report-readings"
            aria-labelledby="report-readings-heading"
          >
            <div className="report-readings-heading">
              <div>
                <p className="section-eyebrow">SELECTED PERIOD</p>
                <h3 id="report-readings-heading">
                  {reportPeriodLabel} readings
                </h3>
              </div>
            </div>
            {reportIsPending ? (
              <p className="history-empty" role="status">
                Loading report…
              </p>
            ) : reportError ? (
              <p className="history-empty">
                This report could not be loaded.
              </p>
            ) : activeReportData?.readings.length ? (
              <div className="report-table-scroll">
                <table className="report-table">
                  <thead>
                    <tr>
                      <th scope="col">Reading date</th>
                      <th scope="col">Reading slot</th>
                      <th scope="col">Glucose value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeReportData.readings.map((reading) => (
                      <tr key={reading.id}>
                        <td>
                          {formatCalendarDate(reading.reading_date, {
                            month: "short",
                            day: "numeric",
                            year: "numeric",
                          })}
                        </td>
                        <td>
                          {readingSlots.find(
                            (slot) => slot.value === reading.slot,
                          )?.title || reading.slot}
                        </td>
                        <td>
                          <strong>{reading.glucose_value}</strong> mg/dL
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="report-empty-state report-empty-state--compact">
                <span className="report-empty-icon" aria-hidden="true">
                  <svg viewBox="0 0 48 48" fill="none">
                    <rect x="7.5" y="9.5" width="33" height="30" rx="7" />
                    <path d="M16 7v6M32 7v6M8 18h32M16 29l5 4 11-10" />
                  </svg>
                </span>
                <h3>No readings in this report period</h3>
                <p>Saved glucose readings for this period will appear here.</p>
              </div>
            )}
          </section>
        </section>

        <footer className="dashboard-footer">
          Made with care for your everyday wellbeing.
        </footer>
      </main>

      <ReadingForm
        open={isReadingFormOpen}
        reading={editingReading}
        readings={readings}
        isSaving={isSaving}
        error={formError}
        onClose={closeReadingForm}
        onSave={handleSaveReading}
      />
    </div>
  );
}

export default Dashboard;
