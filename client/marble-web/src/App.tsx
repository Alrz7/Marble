import { useEffect, useState } from "react";
import "./app.css";
import SignupPage from "./components/auth/signUp/SignupMain";
import LoadingPage from "./components/auth/LoadingPage";
import ChatLayout from "./components/chat/ChatLayout";
import { AppUser } from "./logic/user/stateUser";
import { AppState } from "./logic/states/stateCommon";
import LoginScreen from "./components/auth/login/LoginScreen";
import { err, ok } from "@internal/golog";
import DayilyLoginScreen from "./components/auth/dailyLogin/dailyLogin";
import { getActiveUserIdFromDb } from "./logic/user/usrHellpers";
import { settingConfigurations } from "@states/stateSettings";
function App() {
  const { appState, setAppState } = AppState();
  const { confState } = settingConfigurations();
  const { currentUser, setUserData } = AppUser();
  const [actvUser_id, setActvUser_id] = useState<number | null>(null);

  useEffect(() => {
    async function hndlAutoLogin() {
      const actUser_id = await getActiveUserIdFromDb();
      if (!actUser_id.ok) {
        return err(actUser_id.error);
      }
      if (actUser_id.value == null) {
        return ok(undefined);
      }
      setActvUser_id(actUser_id.value);
      setAppState("dayilyLogin");
      return ok(undefined);
    }
    hndlAutoLogin();
  }, []);

  // Initialize app state after brief loading
  if (confState !== null) {
    return <LoginScreen setAppState={setAppState} />;
  } else if (currentUser) {
    return <ChatLayout />;
  } else {
    switch (appState) {
      case "loading":
        return <LoadingPage onLoadComplete={() => setAppState("login")} />;
      case "dayilyLogin":
        if (actvUser_id != null)
          return <DayilyLoginScreen user_id={actvUser_id} />;
        return;
      case "login":
        return <LoginScreen setAppState={setAppState} />;
      case "signup":
        return (
          <SignupPage setAppState={setAppState} setUserData={setUserData} />
        );
    }
  }
}

export default App;
