import "@/index.css";
import { lazy, Suspense, useCallback, useState } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { Toaster } from "sonner";
import { isAuthed } from "@/lib/api";

const IntroLoader = lazy(() => import("@/components/IntroLoader"));
const AppShell = lazy(() => import("@/components/AppShell"));
const Landing = lazy(() => import("@/pages/Landing"));
const Login = lazy(() => import("@/pages/Login"));
const Dashboard = lazy(() => import("@/pages/Dashboard"));
const ScanIntake = lazy(() => import("@/pages/ScanIntake"));
const Marking = lazy(() => import("@/pages/Marking"));
const Audit = lazy(() => import("@/pages/Audit"));
const HistoryPage = lazy(() => import("@/pages/History"));
const SettingsPage = lazy(() => import("@/pages/Settings"));
const Answers = lazy(() => import("@/pages/Answers"));
const Evaluations = lazy(() => import("@/pages/Evaluations"));
const Moderation = lazy(() => import("@/pages/Moderation"));
const Guardian = lazy(() => import("@/pages/Guardian"));
const RubricLab = lazy(() => import("@/pages/RubricLab"));
const CandidatePassport = lazy(() => import("@/pages/CandidatePassport"));

function Guard({ children }) {
  return isAuthed() ? children : <Navigate to="/login" replace />;
}

function App() {
  const [intro, setIntro] = useState(true);
  const finishIntro = useCallback(() => setIntro(false), []);

  if (intro) return (
    <Suspense fallback={<div className="fixed inset-0 z-[100] grid place-items-center bg-[#050a0e]"><div className="brutal-label text-accent animate-pulse">Initialising WebGL field</div></div>}>
      <IntroLoader onComplete={finishIntro} />
    </Suspense>
  );
  return (
    <BrowserRouter>
      <Toaster position="top-right" theme="dark" toastOptions={{
        style: { background: "#0b141a", border: "2px solid rgba(255,255,255,0.22)", color: "#f5f7ef", fontFamily: "Space Grotesk, system-ui, sans-serif" },
      }} />
      <Suspense fallback={<div className="min-h-screen grid place-items-center bg-background app-grid"><div className="brutal-label text-accent animate-pulse">Loading Drishti OSM</div></div>}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<Login />} />
        <Route path="/dashboard" element={<Guard><AppShell /></Guard>}>
          <Route index element={<Dashboard />} />
          <Route path="scan" element={<ScanIntake />} />
          <Route path="marking" element={<Marking />} />
          <Route path="moderation" element={<Moderation />} />
          <Route path="guardian" element={<Guardian />} />
          <Route path="rubrics" element={<RubricLab />} />
          <Route path="passport" element={<CandidatePassport />} />
          <Route path="audit" element={<Audit />} />
          <Route path="history" element={<HistoryPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="answers" element={<Answers />} />
          <Route path="evaluations" element={<Evaluations />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </Suspense>
    </BrowserRouter>
  );
}

export default App;
