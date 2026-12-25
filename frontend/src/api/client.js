import axios from 'axios';

const isLocalHost =
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1');

// Use VITE_API_URL when configured; otherwise use localhost in dev/Docker
// and the deployed Render backend on production hosts (e.g. Vercel).
const API_BASE_URL =
  import.meta.env.VITE_API_URL ||
  (isLocalHost
    ? 'http://localhost:5000/api'
    : 'https://student-group-and-assignment-management.onrender.com/api');

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor: automatically attaches the JWT token to every API call
// so individual components don't have to manually pass the Authorization header.
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('joineazy_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

/**
 * Extracts a clean, user-friendly error message from an Axios error object.
 */
export function getApiError(err, fallback = 'Something went wrong. Please try again.') {
  return err?.response?.data?.error || fallback;
}

export default api;
