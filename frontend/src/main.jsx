import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { Provider } from 'react-redux';
import App from './App.jsx';
import store from './store';
import './index.css';
import PhoneSessionGate from './components/auth/PhoneSessionGate';
import { configurePhoneSession } from './services/phoneSession';
import { setPhoneCredentials, logout } from './store/slices/authSlice';

configurePhoneSession({
  onRefresh: data => store.dispatch(setPhoneCredentials(data)),
  onExpired: () => store.dispatch(logout()),
});

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Provider store={store}>
      <BrowserRouter>
        <PhoneSessionGate><App /></PhoneSessionGate>
      </BrowserRouter>
    </Provider>
  </React.StrictMode>
);
