import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { SessionProvider, useSession } from "./lib/session";
import { ThemeProvider } from "./lib/theme";
import { UpdateProvider } from "./lib/updates";
import { ToastProvider, PageLoader } from "./components/ui";
import { CreditPromptProvider } from "./components/CreditPrompt";
import { Shell } from "./components/Shell";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Brands from "./pages/Brands";
import BrandDetail from "./pages/brand/BrandDetail";
import Agency from "./pages/Agency";
import Admin from "./pages/Admin";
import Settings from "./pages/Settings";
import WebDesigner from "./pages/WebDesigner";

function Routed() {
  const { user, ready } = useSession();
  if (!ready) return <div style={{ height: "100%", display: "grid", placeItems: "center" }}><PageLoader /></div>;
  if (!user) return <Login />;
  return (
    <Routes>
      <Route element={<Shell />}>
        <Route index element={<Dashboard />} />
        <Route path="brands" element={<Brands />} />
        <Route path="brands/:id" element={<BrandDetail />} />
        {(user.role === "admin" || user.role === "staff") && <Route path="admin" element={<Admin />} />}
        <Route path="agency" element={<Agency />} />
        <Route path="web-designer" element={<WebDesigner />} />
        <Route path="settings" element={<Settings />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <SessionProvider>
          <UpdateProvider>
            <CreditPromptProvider>
              <HashRouter>
                <Routed />
              </HashRouter>
            </CreditPromptProvider>
          </UpdateProvider>
        </SessionProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
