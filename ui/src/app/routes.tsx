import { useEffect, useRef, type ReactNode } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router";
import type { Gitea } from "../api/gitea";
import type { Auth } from "../auth/oauth";
import { LoginPage } from "./LoginPage";
import { Shell } from "./Shell";
import { FeaturePage } from "../views/FeaturePage";
import { Features } from "../views/Features";
import { Home } from "../views/Home";
import { Stories } from "../views/Stories";

type Props = {
  auth: Auth;
  gitea: Gitea;
  giteaAddress: string;
  onLogOut: () => void;
  loginError?: string;
  onLoginFailed: (message: string) => void;
};

// These ask when they are shown: the login changes while the app runs.
function LoggedOutOnly({ auth, children }: { auth: Auth; children: ReactNode }) {
  return auth.loggedIn() ? <Navigate to="/" replace /> : children;
}

function LoggedInOnly({ auth, children }: { auth: Auth; children: ReactNode }) {
  const { pathname, search, hash } = useLocation();
  if (auth.loggedIn()) return children;
  return <Navigate to="/login" replace state={{ page: pathname + search + hash }} />;
}

// Starts the login with no click, and shows nothing while the browser leaves
function LogInByItself({ auth }: { auth: Auth }) {
  const { state } = useLocation();
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void auth.logIn((state as { page?: string } | null)?.page);
  }, [auth, state]);
  return null;
}

// Gitea sends the browser back here after the login
function Callback({ auth, onFailed }: { auth: Auth; onFailed: (message: string) => void }) {
  const navigate = useNavigate();
  const handled = useRef(false);
  useEffect(() => {
    // the code is good only once
    if (handled.current) return;
    handled.current = true;
    auth.handleCallback(location.href).then(
      (page) => navigate(page, { replace: true }),
      (error: Error) => {
        onFailed(error.message);
        navigate("/login", { replace: true });
      },
    );
  }, [auth, navigate, onFailed]);
  return null;
}

export function App({ auth, gitea, giteaAddress, onLogOut, loginError, onLoginFailed }: Props) {
  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/login"
          element={
            <LoggedOutOnly auth={auth}>
              {/* not after a refusal: that would only be refused again */}
              {auth.logsInByItself() && !loginError ? (
                <LogInByItself auth={auth} />
              ) : (
                <LoginPage error={loginError} onLogIn={() => void auth.logIn()} />
              )}
            </LoggedOutOnly>
          }
        />
        <Route path="/callback" element={<Callback auth={auth} onFailed={onLoginFailed} />} />
        <Route
          path="/"
          element={
            <LoggedInOnly auth={auth}>
              <Shell gitea={gitea} onLogOut={onLogOut} />
            </LoggedInOnly>
          }
        >
          <Route index element={<Home gitea={gitea} giteaAddress={giteaAddress} />} />
          <Route path=":project" element={<Features gitea={gitea} giteaAddress={giteaAddress} />} />
          <Route
            path=":project/features/:n"
            element={<FeaturePage gitea={gitea} giteaAddress={giteaAddress} />}
          />
          <Route
            path=":project/stories"
            element={<Stories gitea={gitea} giteaAddress={giteaAddress} />}
          />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
