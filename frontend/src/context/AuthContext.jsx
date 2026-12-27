
import React, {
  createContext,
  useState,
  useEffect,
  useContext,
  useRef
} from 'react';
import axios from 'axios';

const AuthContext = createContext(null);

// Connect frontend to deployed backend
axios.defaults.baseURL = import.meta.env.VITE_API_URL;
axios.defaults.withCredentials = true;

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [accessToken, setAccessToken] = useState(null);
  const [loading, setLoading] = useState(true);

  // Refresh Mutex / Promise Queue
  const refreshPromiseRef = useRef(null);

  useEffect(() => {
    if (accessToken) {
      axios.defaults.headers.common['Authorization'] =
        `Bearer ${accessToken}`;
    } else {
      delete axios.defaults.headers.common['Authorization'];
    }
  }, [accessToken]);

  const performSingleRefresh = async () => {
    if (!refreshPromiseRef.current) {
      refreshPromiseRef.current = axios
        .post('/api/auth/refresh')
        .then((res) => {
          if (res.data?.success && res.data.accessToken) {
            setAccessToken(res.data.accessToken);
            return res.data.accessToken;
          }
          throw new Error('Refresh failed');
        })
        .finally(() => {
          refreshPromiseRef.current = null;
        });
    }

    return refreshPromiseRef.current;
  };

  // Silent proactive refresh every 14 minutes
  useEffect(() => {
    if (!accessToken) return;

    const interval = setInterval(async () => {
      try {
        await performSingleRefresh();
      } catch {
        logout();
      }
    }, 14 * 60 * 1000);

    return () => clearInterval(interval);
  }, [accessToken]);

  const checkAuthStatus = async () => {
    try {
      const token = await performSingleRefresh();

      const userRes = await axios.get('/api/auth/me', {
        headers: {
          Authorization: `Bearer ${token}`
        }
      });

      if (userRes.data.success) {
        setUser(userRes.data.user);
      }
    } catch {
      // No active session cookie on boot
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    checkAuthStatus();
  }, []);

  const register = async (email, password) => {
    setLoading(true);

    try {
      const res = await axios.post('/api/auth/register', {
        email,
        password
      });

      if (res.data.success) {
        setAccessToken(res.data.accessToken);
        setUser(res.data.user);
        return { success: true };
      }

      return {
        success: false,
        message: res.data?.message || 'Registration failed.'
      };
    } catch (err) {
      console.error('Registration error:', err.response?.data || err.message);

      return {
        success: false,
        message:
          err.response?.data?.message ||
          'Failed to register. Please try again.'
      };
    } finally {
      setLoading(false);
    }
  };

  const login = async (email, password) => {
    setLoading(true);

    try {
      const res = await axios.post('/api/auth/login', {
        email,
        password
      });

      if (res.data.success) {
        setAccessToken(res.data.accessToken);
        setUser(res.data.user);
        return { success: true };
      }

      return {
        success: false,
        message: res.data?.message || 'Login failed.'
      };
    } catch (err) {
      console.error('Login error:', err.response?.data || err.message);

      return {
        success: false,
        message:
          err.response?.data?.message ||
          'Invalid email or password.'
      };
    } finally {
      setLoading(false);
    }
  };

  const logout = async () => {
    try {
      await axios.post('/api/auth/logout');
    } catch {
      // Ignore network failure on logout
    } finally {
      setAccessToken(null);
      setUser(null);
      delete axios.defaults.headers.common['Authorization'];
    }
  };

  // Single-flight 401 interceptor queue
  useEffect(() => {
    const interceptor = axios.interceptors.response.use(
      (response) => response,
      async (error) => {
        const originalRequest = error.config;

        const isRefreshCall =
          originalRequest?.url?.includes('/api/auth/refresh');

        const isLoginCall =
          originalRequest?.url?.includes('/api/auth/login');

        const isShareVerify =
          originalRequest?.url?.includes('/api/shares/verify');

        if (
          error.response?.status === 401 &&
          originalRequest &&
          !originalRequest._retry &&
          !isRefreshCall &&
          !isLoginCall &&
          !isShareVerify
        ) {
          originalRequest._retry = true;

          try {
            const newToken = await performSingleRefresh();

            originalRequest.headers['Authorization'] =
              `Bearer ${newToken}`;

            return axios(originalRequest);
          } catch (refreshErr) {
            logout();
            return Promise.reject(refreshErr);
          }
        }

        return Promise.reject(error);
      }
    );

    return () => {
      axios.interceptors.response.eject(interceptor);
    };
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        accessToken,
        loading,
        register,
        login,
        logout,
        checkAuthStatus
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
