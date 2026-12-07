import React from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter,Navigate,Route,Routes} from 'react-router-dom';
import {ForgotPassword,Login,Register,ResetPassword,VerifyOtp} from './pages/Auth.jsx';
import Landing from './pages/Landing.jsx';
import {CreateProject,Dashboard,MyProjects,Profile,ProjectDetail,Projects} from './pages/AppPages.jsx';
import {RequestsPage,WorkspacePage} from './pages/Phase2Pages.jsx';
import {ProjectToolsPage} from './pages/ProjectTools.jsx';
import {AdminDashboardPage,ProjectAnalyticsPage,ProjectChatPage} from './pages/Phase4Pages.jsx';
import './styles.css'; import './project-tools.css'; import './phase4.css'; import './theme.css';
function Protected({children}) { return children; }
function App(){return <BrowserRouter><Routes>
<Route path="/" element={<Landing/>}/><Route path="/register" element={<Register/>}/><Route path="/login" element={<Login/>}/><Route path="/verify-otp" element={<VerifyOtp/>}/><Route path="/forgot-password" element={<ForgotPassword/>}/><Route path="/reset-password" element={<ResetPassword/>}/>
<Route path="/dashboard" element={<Protected><Dashboard/></Protected>}/><Route path="/requests" element={<Protected><RequestsPage/></Protected>}/><Route path="/profile" element={<Protected><Profile/></Protected>}/><Route path="/my-projects" element={<Protected><MyProjects/></Protected>}/><Route path="/projects" element={<Protected><Projects/></Protected>}/><Route path="/projects/new" element={<Protected><CreateProject/></Protected>}/>
<Route path="/admin" element={<Protected><AdminDashboardPage/></Protected>}/><Route path="/projects/:id/chat" element={<Protected><ProjectChatPage/></Protected>}/><Route path="/projects/:id/analytics" element={<Protected><ProjectAnalyticsPage/></Protected>}/><Route path="/projects/:id/workspace" element={<Protected><WorkspacePage/></Protected>}/><Route path="/projects/:id/tools" element={<Protected><ProjectToolsPage/></Protected>}/><Route path="/projects/:id" element={<Protected><ProjectDetail/></Protected>}/><Route path="*" element={<Navigate to="/" replace/>}/>
</Routes></BrowserRouter>}
createRoot(document.getElementById('root')).render(<React.StrictMode><App/></React.StrictMode>);
