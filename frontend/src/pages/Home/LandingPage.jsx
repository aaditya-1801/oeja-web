import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { 
  HeartPulse, Activity, Stethoscope, ShieldCheck, 
  ArrowRight, CheckCircle2, Syringe, Truck, 
  Brain, Baby, Calendar 
} from 'lucide-react';
import Footer from '../../components/common/Footer';

const LandingPage = () => {
  const [activeTab, setActiveTab] = useState('mission');
  const { isAuthenticated, role } = useSelector((state) => state.auth);

  if (isAuthenticated) {
    let dashboardLink = '/';
    switch (role) {
      case 'Patient': dashboardLink = '/patient/dashboard'; break;
      case 'Doctor': dashboardLink = '/doctor/dashboard'; break;
      case 'Admin': dashboardLink = '/admin/dashboard'; break;
      case 'Partner': dashboardLink = '/partner/dashboard'; break;
    }
    return <Navigate to={dashboardLink} replace />;
  }

  // Smooth scroll for hero buttons
  const scrollToSection = (id) => {
    const element = document.getElementById(id);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 font-sans selection:bg-indigo-100 selection:text-indigo-900">
      
      {/* ══ HERO SECTION ══ */}
      {/* pt-32 ensures content starts below the global fixed Navbar */}
      <section id="home" className="relative pt-32 pb-20 lg:pt-48 lg:pb-32 overflow-hidden bg-slate-900">
        <div className="absolute inset-0 bg-gradient-to-br from-indigo-900 via-indigo-800 to-cyan-700 opacity-90"></div>
        
        {/* Decorative background blur elements */}
        <div className="absolute top-0 left-0 w-[500px] h-[500px] bg-cyan-500/20 rounded-full blur-3xl -translate-x-1/2 -translate-y-1/2"></div>
        <div className="absolute bottom-0 right-0 w-[600px] h-[600px] bg-indigo-500/20 rounded-full blur-3xl translate-x-1/3 translate-y-1/3"></div>

        <div className="max-w-7xl mx-auto px-6 relative z-10 grid lg:grid-cols-2 gap-16 items-center">
          
          <div className="animate-in fade-in slide-in-from-bottom-8 duration-1000">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/10 border border-white/20 backdrop-blur-md text-white/90 text-sm font-medium mb-8">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
              Trusted Healthcare Since 2025
            </div>
            
            <h1 className="text-5xl lg:text-7xl font-bold text-white leading-tight font-serif mb-6">
              Your Health,<br/>
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-300 to-cyan-100 italic">Our Priority.</span>
            </h1>
            
            <p className="text-lg text-indigo-100 mb-10 max-w-lg leading-relaxed">
              Oeja Swasthsetu brings world-class medical care to your doorstep. Expert doctors, modern diagnostics, and compassionate support — all in one place.
            </p>
            
            <div className="flex flex-col sm:flex-row gap-4">
              <Link to="/register" className="px-8 py-4 rounded-xl font-bold text-indigo-900 bg-white shadow-xl hover:bg-slate-50 hover:-translate-y-1 transition-all flex items-center justify-center gap-2">
                <Calendar className="w-5 h-5" /> Book Appointment
              </Link>
              <button onClick={() => scrollToSection('services')} className="px-8 py-4 rounded-xl font-bold text-white bg-white/10 border border-white/20 backdrop-blur-md hover:bg-white/20 transition-all flex items-center justify-center gap-2">
                Our Services <ArrowRight className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-8 mt-16 pt-8 border-t border-white/10">
              <div>
                <h4 className="text-3xl font-bold text-white font-serif">10K+</h4>
                <p className="text-indigo-200 text-sm mt-1">Happy Patients</p>
              </div>
              <div>
                <h4 className="text-3xl font-bold text-white font-serif">50+</h4>
                <p className="text-indigo-200 text-sm mt-1">Expert Doctors</p>
              </div>
              <div>
                <h4 className="text-3xl font-bold text-white font-serif">15+</h4>
                <p className="text-indigo-200 text-sm mt-1">Years Service</p>
              </div>
            </div>
          </div>

          {/* Hero Visual Stack */}
          <div className="hidden lg:flex justify-center relative animate-in fade-in zoom-in duration-1000 delay-300">
            <div className="relative w-80 h-96 bg-white/10 backdrop-blur-xl border border-white/20 rounded-[2rem] p-8 flex flex-col items-center justify-center text-center shadow-2xl animate-[bounce_4s_infinite_alternate]">
              <div className="w-24 h-24 rounded-full bg-white/20 border-2 border-white/30 flex items-center justify-center mb-6">
                <Stethoscope className="w-12 h-12 text-white" />
              </div>
              <h3 className="text-2xl font-bold text-white font-serif">Oeja Swasthsetu</h3>
              <p className="text-indigo-100 mt-2">Comprehensive Healthcare</p>
              
              {/* Floating Interaction Chips */}
              <div className="absolute -top-6 -right-12 bg-white rounded-2xl p-4 shadow-xl flex items-center gap-4 animate-[bounce_3s_infinite_alternate-reverse]">
                <div className="w-10 h-10 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-600">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div className="text-left">
                  <p className="text-sm font-bold text-slate-900">Appointment Confirmed</p>
                  <p className="text-xs text-slate-500">Dr. Mehta • 10:30 AM</p>
                </div>
              </div>

              <div className="absolute -bottom-8 -left-12 bg-white rounded-2xl p-4 shadow-xl flex items-center gap-4 animate-[bounce_5s_infinite_alternate]">
                <div className="w-10 h-10 rounded-full bg-cyan-100 flex items-center justify-center text-cyan-600">
                  <Activity className="w-6 h-6" />
                </div>
                <div className="text-left">
                  <p className="text-sm font-bold text-slate-900">24/7 Emergency</p>
                  <p className="text-xs text-slate-500">Always available</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ══ SERVICES SECTION ══ */}
      <section id="services" className="py-24 bg-slate-50">
        <div className="max-w-7xl mx-auto px-6">
          <div className="text-center mb-16 max-w-2xl mx-auto">
            <span className="text-cyan-600 font-bold tracking-widest uppercase text-sm">What We Offer</span>
            <h2 className="text-4xl font-bold text-slate-900 mt-2 font-serif">Comprehensive Care Under One Roof</h2>
            <p className="text-slate-600 mt-4">From routine check-ups to specialised treatments, we offer a full spectrum of healthcare services tailored to your needs.</p>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
            {[
              { icon: <Stethoscope />, title: "General Consultation", desc: "Comprehensive evaluation by experienced physicians for any health concern.", color: "text-indigo-600", bg: "bg-indigo-50" },
              { icon: <Syringe />, title: "Lab & Diagnostics", desc: "State-of-the-art laboratory equipped for blood work and 200+ diagnostic tests.", color: "text-cyan-600", bg: "bg-cyan-50" },
              { icon: <Truck />, title: "Emergency Care", desc: "Round-the-clock emergency services with a dedicated trauma team.", color: "text-rose-600", bg: "bg-rose-50" },
              { icon: <Brain />, title: "Mental Health", desc: "Confidential counselling and therapy programmes for mental wellness.", color: "text-purple-600", bg: "bg-purple-50" },
              { icon: <HeartPulse />, title: "Cardiology", desc: "Advanced cardiac diagnostics and preventive cardiology programmes.", color: "text-emerald-600", bg: "bg-emerald-50" },
              { icon: <Baby />, title: "Paediatric Care", desc: "A child-friendly environment providing complete child health services.", color: "text-amber-600", bg: "bg-amber-50" }
            ].map((service, idx) => (
              <div key={idx} className="bg-white border border-slate-200 rounded-2xl p-8 hover:shadow-xl hover:-translate-y-1 transition-all group">
                <div className={`w-14 h-14 rounded-xl flex items-center justify-center mb-6 ${service.bg} ${service.color} group-hover:scale-110 transition-transform`}>
                  {service.icon}
                </div>
                <h3 className="text-xl font-bold text-slate-900 mb-3 font-serif">{service.title}</h3>
                <p className="text-slate-600 mb-6 leading-relaxed">{service.desc}</p>
                <Link to="/register" className={`font-bold text-sm ${service.color} flex items-center gap-1 group-hover:gap-3 transition-all`}>
                  Learn more <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ══ ABOUT SECTION ══ */}
      <section id="about" className="py-24 bg-white border-t border-slate-100">
        <div className="max-w-7xl mx-auto px-6 grid lg:grid-cols-2 gap-16 items-center">
          <div className="relative">
            <div className="aspect-[4/3] rounded-3xl bg-gradient-to-tr from-indigo-600 to-cyan-400 flex items-center justify-center overflow-hidden shadow-2xl">
              <ShieldCheck className="w-40 h-40 text-white/20" />
            </div>
            <div className="absolute -bottom-8 -right-8 bg-white border border-slate-200 rounded-2xl p-6 shadow-xl text-center">
              <h4 className="text-4xl font-bold text-indigo-600 font-serif">15+</h4>
              <p className="text-sm font-bold text-slate-500 uppercase tracking-wider mt-1">Years Excellence</p>
            </div>
          </div>

          <div>
            <span className="text-cyan-600 font-bold tracking-widest uppercase text-sm">About Us</span>
            <h2 className="text-4xl font-bold text-slate-900 mt-2 mb-6 font-serif">Healing Lives with Heart & Science</h2>
            <p className="text-slate-600 leading-relaxed mb-8">
              Founded in 2025, Oeja Swasthsetu is a beacon of compassionate healthcare in the heart of India, committed to bridging the gap between patients and world-class medical expertise.
            </p>

            <div className="flex bg-slate-100 p-1 rounded-xl mb-6">
              {['mission', 'vision', 'history'].map((tab) => (
                <button 
                  key={tab}
                  onClick={() => setActiveTab(tab)}
                  className={`flex-1 py-2.5 text-sm font-bold rounded-lg capitalize transition-all ${activeTab === tab ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                >
                  {tab}
                </button>
              ))}
            </div>

            <div className="min-h-[100px] text-slate-600 leading-relaxed">
              {activeTab === 'mission' && <p className="animate-in fade-in">To bridge the gap between patients and quality healthcare using AI — making accurate diagnosis accessible to every person in India.</p>}
              {activeTab === 'vision' && <p className="animate-in fade-in">We envision a healthier India where every person has access to preventive care, timely treatment, and holistic wellness support.</p>}
              {activeTab === 'history' && <p className="animate-in fade-in">Began as a 20-bed clinic. Today we have grown into a multi-speciality hospital serving over 10,000 patients annually.</p>}
            </div>
          </div>
        </div>
      </section>

      {/* ══ DYNAMIC FOOTER ══ */}
      <Footer />
    </div>
  );
};

export default LandingPage;