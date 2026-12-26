import { BrowserRouter as Router, Routes, Route, Navigate } from "react-router-dom";
import { I18nProvider } from "./i18n/I18nContext";
import { AuthProvider } from "./hooks/AuthContext";
import { ProfileProvider } from "./hooks/ProfileContext";
import ProtectedRoute from "./components/ProtectedRoute";
import Navbar from "./components/Navbar";
import Login from "./pages/Login";
import Register from "./pages/Register";
import Dashboard from "./pages/Dashboard";
import Symptoms from "./pages/Symptoms";
import UploadNotes from "./pages/UploadNotes";
import CarePlan from "./pages/CarePlan";
import DoctorBrief from "./pages/DoctorBrief";
import Chat from "./pages/Chat";
import PublicShareView from "./pages/PublicShareView";

const ProtectedLayout = ({ children }) => (
  <ProtectedRoute>
    <Navbar />
    <main>{children}</main>
  </ProtectedRoute>
);

function App() {
  return (
    <I18nProvider>
      <AuthProvider>
        <ProfileProvider>
          <Router>
            <div className="min-h-screen">
              <Routes>
                {/* Public routes */}
                <Route path="/login" element={<Login />} />
                <Route path="/register" element={<Register />} />
                <Route path="/share/:token" element={<PublicShareView />} />

                {/* Protected patient-side routes */}
                <Route path="/" element={<ProtectedLayout><Dashboard /></ProtectedLayout>} />
                <Route path="/dashboard" element={<ProtectedLayout><Dashboard /></ProtectedLayout>} />
                <Route path="/symptoms" element={<ProtectedLayout><Symptoms /></ProtectedLayout>} />
                <Route path="/upload-notes" element={<ProtectedLayout><UploadNotes /></ProtectedLayout>} />
                <Route path="/care-plan" element={<ProtectedLayout><CarePlan /></ProtectedLayout>} />
                <Route path="/care-summary" element={<Navigate to="/care-plan" replace />} />
                <Route path="/doctor-brief" element={<ProtectedLayout><DoctorBrief /></ProtectedLayout>} />
                <Route path="/chat" element={<ProtectedLayout><Chat /></ProtectedLayout>} />

                <Route path="*" element={<Navigate to="/dashboard" replace />} />
              </Routes>
            </div>
          </Router>
        </ProfileProvider>
      </AuthProvider>
    </I18nProvider>
  );
}

export default App;
