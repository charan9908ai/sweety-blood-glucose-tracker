import { useState } from "react";
import ApiStatus from "./ApiStatus.jsx";
import Brand from "./Brand.jsx";

function LoginPage({
  apiStatus,
  onSignIn,
  successMessage,
  sessionExpiredMessage,
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setErrorMessage("");
    setIsSubmitting(true);

    try {
      await onSignIn(email, password);
    } catch (error) {
      setErrorMessage(error.message);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="page login-page">
      <section className="welcome-card login-card" aria-labelledby="login-heading">
        <Brand />
        <p className="eyebrow">YOUR HEALTH, A LITTLE CLOSER</p>
        <h1 id="login-heading">Welcome back</h1>
        <p className="intro">
          Sign in to your Sweety account to view your glucose dashboard.
        </p>

        {sessionExpiredMessage && (
          <p className="form-error" role="alert">
            {sessionExpiredMessage}
          </p>
        )}

        <form className="login-form" onSubmit={handleSubmit}>
          <label className="field-label" htmlFor="login-email">
            Email address
          </label>
          <input
            id="login-email"
            autoComplete="email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            required
          />

          <label className="field-label" htmlFor="login-password">
            Password
          </label>
          <input
            id="login-password"
            autoComplete="current-password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Enter your password"
            required
          />

          {errorMessage && (
            <p className="form-error" role="alert">
              {errorMessage}
            </p>
          )}

          <button className="button button--primary login-submit" disabled={isSubmitting}>
            {isSubmitting ? "Signing in…" : "Sign in"}
          </button>
        </form>

        {successMessage && (
          <p className="form-success" role="status" aria-live="polite">
            {successMessage}
          </p>
        )}
        <p className="auth-switch">
          Don&apos;t have an account? <a href="#register">Sign up</a>
        </p>
        <ApiStatus status={apiStatus} />
        <p className="login-note">
          Sign-in uses your Sweety account. Your session is kept only while this
          page is open.
        </p>
      </section>
      <footer>Made with care for your everyday wellbeing.</footer>
    </main>
  );
}

export default LoginPage;
