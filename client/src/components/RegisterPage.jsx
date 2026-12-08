import { useRef, useState } from "react";
import ApiStatus from "./ApiStatus.jsx";
import Brand from "./Brand.jsx";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function RegisterPage({ apiStatus, onRegister }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submissionInProgress = useRef(false);

  async function handleSubmit(event) {
    event.preventDefault();
    if (submissionInProgress.current) return;

    setErrorMessage("");

    const normalizedName = name.trim();
    const normalizedEmail = email.trim();

    if (!normalizedName || !normalizedEmail || !password || !confirmPassword) {
      setErrorMessage("Please complete all fields.");
      return;
    }

    if (normalizedName.length > 100) {
      setErrorMessage("Name must be 100 characters or fewer.");
      return;
    }

    if (
      normalizedEmail.length > 255 ||
      !emailPattern.test(normalizedEmail)
    ) {
      setErrorMessage("Enter a valid email address.");
      return;
    }

    if (password.length < 8) {
      setErrorMessage("Password must contain at least 8 characters.");
      return;
    }

    if (new TextEncoder().encode(password).length > 72) {
      setErrorMessage("Password must be 72 UTF-8 bytes or fewer.");
      return;
    }

    if (password !== confirmPassword) {
      setErrorMessage("Passwords do not match.");
      return;
    }

    submissionInProgress.current = true;
    setIsSubmitting(true);

    try {
      await onRegister(normalizedName, normalizedEmail, password);
    } catch (error) {
      setErrorMessage(error.message);
    } finally {
      submissionInProgress.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <main className="page login-page">
      <section
        className="welcome-card login-card"
        aria-labelledby="register-heading"
      >
        <Brand />
        <p className="eyebrow">YOUR HEALTH, A LITTLE CLOSER</p>
        <h1 id="register-heading">Create your account</h1>
        <p className="intro">
          Start building a clearer picture of your blood glucose, one day at a
          time.
        </p>

        <form className="login-form" noValidate onSubmit={handleSubmit}>
          <label className="field-label" htmlFor="register-name">
            Name
          </label>
          <input
            id="register-name"
            autoComplete="name"
            type="text"
            maxLength={100}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Your name"
            required
          />

          <label className="field-label" htmlFor="register-email">
            Email address
          </label>
          <input
            id="register-email"
            autoComplete="email"
            type="email"
            maxLength={255}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            required
          />

          <label className="field-label" htmlFor="register-password">
            Password
          </label>
          <input
            id="register-password"
            autoComplete="new-password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="At least 8 characters"
            required
          />

          <label className="field-label" htmlFor="register-confirm-password">
            Confirm password
          </label>
          <input
            id="register-confirm-password"
            autoComplete="new-password"
            type="password"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            placeholder="Enter your password again"
            required
          />

          {errorMessage && (
            <p className="form-error" role="alert" aria-live="polite">
              {errorMessage}
            </p>
          )}

          <button
            className="button button--primary login-submit"
            type="submit"
            disabled={isSubmitting}
          >
            {isSubmitting ? "Creating account…" : "Create account"}
          </button>
        </form>

        <p className="auth-switch">
          Already have an account? <a href="#login">Sign in</a>
        </p>
        <ApiStatus status={apiStatus} />
        <p className="login-note">
          Your account details are securely handled by Sweety.
        </p>
      </section>
      <footer>Made with care for your everyday wellbeing.</footer>
    </main>
  );
}

export default RegisterPage;
