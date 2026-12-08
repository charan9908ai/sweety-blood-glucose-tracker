function ApiStatus({ status }) {
  const messages = {
    checking: "Connecting to the API…",
    connected: "API connected",
    unavailable: "API unavailable",
  };

  return (
    <div
      className={`api-status api-status--${status}`}
      role="status"
      aria-live="polite"
    >
      <span className="status-dot" aria-hidden="true" />
      {messages[status] || messages.unavailable}
    </div>
  );
}

export default ApiStatus;
