import axios from "axios";

// Resume parsing and first-time database connections can take longer than a short
// request timeout. Keep requests alive long enough for the server to finish them.
export const API_BASE_URL = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000/api";
const api = axios.create({ baseURL: API_BASE_URL, timeout: 60000 });
let refreshPromise = null;
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("skilltrack-access-token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
api.interceptors.response.use((response) => {
  const method = (response.config.method || "get").toLowerCase();
  const path = (response.config.url || "").split("?")[0];
  const studentMutation = path === "/students/me" && method === "put";
  const studentRecordMutation = /^\/students\/me\/(skills|projects|certifications|work-experiences|achievements)(\/|$)/.test(path);
  const resumeReviewMutation = /^\/resumes\/\d+\/confirm$/.test(path);
  const aiResumeMutation = path === "/ai/analyze-resume";
  if (method !== "get" && (studentMutation || studentRecordMutation || resumeReviewMutation || aiResumeMutation)) {
    window.dispatchEvent(new Event("skilltrack:profile-updated"));
  }
  return response.data;
}, (error) => {
  const originalRequest = error.config;
  const refreshToken = localStorage.getItem("skilltrack-refresh-token");
  const isAuthMutation = /\/auth\/(login|register|refresh|logout)/.test(originalRequest?.url || "");
  if (error.response?.status === 401 && refreshToken && !originalRequest?._retried && !isAuthMutation) {
    originalRequest._retried = true;
    if (!refreshPromise) refreshPromise = axios.post(`${api.defaults.baseURL}/auth/refresh`, { refresh_token: refreshToken }).then(({ data }) => {
      localStorage.setItem("skilltrack-access-token", data.access_token);
      localStorage.setItem("skilltrack-refresh-token", data.refresh_token);
      return data.access_token;
    }).catch((refreshError) => {
      localStorage.removeItem("skilltrack-access-token");
      localStorage.removeItem("skilltrack-refresh-token");
      window.dispatchEvent(new Event("skilltrack:session-expired"));
      throw refreshError;
    }).finally(() => { refreshPromise = null; });
    return refreshPromise.then((accessToken) => {
      originalRequest.headers.Authorization = `Bearer ${accessToken}`;
      return api(originalRequest);
    }).catch(() => {
      return Promise.reject(new Error("Your session expired. Please sign in again."));
    });
  }
  const message = error.response?.data?.detail || (error.code === "ECONNABORTED"
    ? "The request took too long. Please try again."
    : !error.response
      ? `Cannot reach the SkillTrack API at ${API_BASE_URL}. Start the backend with .\\start-dev.ps1 and check that the API is running.`
      : error.message) || "The server could not be reached. Make sure the API is running.";
  const normalizedError = new Error(Array.isArray(message) ? message.map((item) => item.msg).join(", ") : message);
  normalizedError.statusCode = error.response?.status;
  return Promise.reject(normalizedError);
});

export default api;
