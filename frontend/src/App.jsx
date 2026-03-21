import AppRoutes from './routes/AppRoutes';
import Navbar from './components/common/Navbar'; // <-- Import the Navbar

function App() {
  return (
    <div className="flex flex-col min-h-screen font-sans bg-slate-50">
      <Navbar /> {/* <-- Place it above the routes */}
      <main className="flex-grow">
        <AppRoutes />
      </main>
    </div>
  );
}

export default App;