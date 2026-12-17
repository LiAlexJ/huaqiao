import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { UiLangFromUrl } from "./i18n/UiLangFromUrl";
import { Conversation } from "./screens/Conversation";
import { Home } from "./screens/Home";
import { Invite } from "./screens/Invite";
import { Join } from "./screens/Join";
import { ConversationProvider } from "./session/ConversationProvider";

export function AppRoutes() {
  return (
    <UiLangFromUrl>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route element={<ConversationProvider />}>
          <Route path="/conversation/new" element={<Invite />} />
          <Route path="/join/:token" element={<Join />} />
          <Route path="/conversation/:sessionId" element={<Conversation />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </UiLangFromUrl>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
