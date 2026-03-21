import axios from 'axios';

// Ensure it points to your backend
const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
  headers: {
    'Content-Type': 'application/json',
  },
});

// The Interceptor: This runs before EVERY request sent to the backend
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    
    // Debugging line: Look for this in your browser console!
    console.log("API Interceptor running. Token found:", token ? "Yes" : "No");

    // If a token exists and isn't the string "undefined", attach it!
    if (token && token !== 'undefined') {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

export default api;