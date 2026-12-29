import type { Gitea } from "../api/gitea";
import type { Auth } from "../auth/oauth";
import { LoginPage } from "./LoginPage";
import { Shell } from "./Shell";

type Props = { auth: Auth; gitea: Gitea; giteaAddress: string; onLogOut: () => void; loginError?: string };

export function App({ auth, gitea, giteaAddress, onLogOut, loginError }: Props) {
  if (!auth.loggedIn()) return <LoginPage error={loginError} onLogIn={() => void auth.logIn()} />;
  return <Shell gitea={gitea} giteaAddress={giteaAddress} onLogOut={onLogOut} />;
}
