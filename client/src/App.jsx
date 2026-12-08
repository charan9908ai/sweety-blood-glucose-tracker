import { useCallback, useEffect, useState } from "react";
import ApiStatus from "./components/ApiStatus.jsx";
import Dashboard from "./components/Dashboard.jsx";
import LoginPage from "./components/LoginPage.jsx";
import RegisterPage from "./components/RegisterPage.jsx";
import { API_URL } from "./api/http.js";

function App() {
  const [apiStatus, setApiStatus] = useState("checking");
  const [session, setSession] = useState(null);
  const [authPage, setAuthPage] = useState(() =>
    window.location.hash === "#register" ? "register" : "login",
  );
  const [successMessage, setSuccessMessage] = useState("");
  const [sessionExpiredMessage, setSessionExpiredMessage] = useState("");

  const handleLogout = useCallback(() => {
    setSession(null);
    setSessionExpiredMessage("");
  }, []);

  const handleSessionExpired = useCallback(() => {
    setSession(null);
    setAuthPage("login");
    setSessionExpiredMessage("Your session expired. Please sign in again.");
    if (window.location.hash !== "#login") {
      window.location.hash = "login";
    }
  }, []);

  useEffect(() => {
    function syncAuthPage() {
      setAuthPage(window.location.hash === "#register" ? "register" : "login");
    }

    window.addEventListener("hashchange", syncAuthPage);
    return () => window.removeEventListener("hashchange", syncAuthPage);
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    async function checkApi() {
      try {
        const response = await fetch(`${API_URL}/health`, {
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error(`Health check failed with status ${response.status}`);
        }

        const result = await response.json();
        setApiStatus(result.status === "ok" ? "connected" : "unavailable");
      } catch (error) {
        if (error.name !== "AbortError") {
          setApiStatus("unavailable");
        }
      }
    }

    checkApi();
    return () => controller.abort();
  }, []);

  async function signIn(email, password) {
    const response = await fetch(`${API_URL}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const result = await response.json().catch(() => null);

    if (!response.ok) {
      throw new Error(result?.error || "Unable to sign in. Please try again.");
    }

    if (
      typeof result?.token !== "string" ||
      typeof result?.user?.name !== "string" ||
      typeof result.user.email !== "string"
    ) {
      throw new Error("The authentication service returned an invalid response.");
    }

    setSessionExpiredMessage("");
    setSession({ token: result.token, user: result.user });
  }

  async function register(name, email, password) {
    const response = await fetch(`${API_URL}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, email, password }),
    });
    const result = await response.json().catch(() => null);

    if (!response.ok) {
      throw new Error(
        result?.error || "Unable to create your account. Please try again.",
      );
    }

    setSuccessMessage("Account created successfully. Please sign in.");
    setAuthPage("login");
    window.location.hash = "login";
  }

  if (session?.token && session.user) {
    return (
      <Dashboard
        user={session.user}
        token={session.token}
        apiStatus={apiStatus}
        onLogout={handleLogout}
        onSessionExpired={handleSessionExpired}
      />
    );
  }

  if (authPage === "register") {
    return (
      <RegisterPage
        apiStatus={apiStatus}
        onRegister={register}
      />
    );
  }

  return (
    <LoginPage
      apiStatus={apiStatus}
      onSignIn={signIn}
      successMessage={successMessage}
      sessionExpiredMessage={sessionExpiredMessage}
    />
  );
}

export default App;
