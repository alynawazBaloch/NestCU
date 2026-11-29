import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import io from 'socket.io-client';
import { useAuthStore } from '../store/authStore';
import { getToken } from '../utils/secureStore';
import Constants from 'expo-constants';
import { API_URL } from '../utils/api';

export const SocketContext = createContext(null);

export const SocketProvider = ({ children }) => {
  const socketRef = useRef(null);
  const [isConnected, setIsConnected] = useState(false);
  const userId = useAuthStore(state => state.user?._id || state.user?.id || null);
  const activeRoomRef = useRef({ type: null, id: null }); // tracks { type: 'conversation'|'studyGroup', id }

  useEffect(() => {
    if (!userId) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
        setIsConnected(false);
      }
      return;
    }

    const connectSocket = async () => {
      const token = await getToken('nestcu_access_token');
      // Derive socket url cleanly from API url (using Render fallback in non-dev builds)
      const fallbackOrigin = (Constants.expoConfig?.extra?.apiUrl || 'https://nestcu.onrender.com')
        .trim()
        .replace(/\/api\/?$/, '')
        .replace(/\/+$/, '');
      const derivedOrigin = API_URL.replace(/\/api\/?$/, '').replace(/\/+$/, '');
      const isLocalOrigin = /^https?:\/\/(localhost|127\.0\.0\.1|\d{1,3}(?:\.\d{1,3}){3})(:\d+)?$/i.test(derivedOrigin);
      const SOCKET_URL = !__DEV__ && isLocalOrigin ? fallbackOrigin : derivedOrigin;

      if (socketRef.current) {
        socketRef.current.disconnect();
      }

      socketRef.current = io(SOCKET_URL, {
        auth: { token },
        transports: ['polling', 'websocket'],
        reconnection: true,
        reconnectionAttempts: Infinity,
        reconnectionDelay: 1000,
      });

      socketRef.current.on('connect', () => {
        setIsConnected(true);
        console.log('Socket connected successfully');
        
        // Re-join active room on reconnect
        const { type, id } = activeRoomRef.current;
        if (type && id) {
          socketRef.current.emit(`${type}:join`, { [`${type}Id`]: id });
          console.log(`Re-joined room ${type}:${id}`);
        }
      });

      socketRef.current.on('disconnect', () => {
        setIsConnected(false);
        console.log('Socket disconnected');
      });
    };

    connectSocket();

    return () => {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
        setIsConnected(false);
      }
    };
  }, [userId]);

  const joinRoom = (type, id) => {
    activeRoomRef.current = { type, id };
    if (socketRef.current && socketRef.current.connected) {
      socketRef.current.emit(`${type}:join`, { [`${type}Id`]: id });
      console.log(`Joined room ${type}:${id}`);
    }
  };

  const leaveRoom = (type, id) => {
    if (activeRoomRef.current.type === type && activeRoomRef.current.id === id) {
      activeRoomRef.current = { type: null, id: null };
    }
    // Socket.io room joins leave other rooms implicitly on room switches, 
    // but the backend will handle room cleanup as well.
  };

  const emit = (event, data) => {
    if (socketRef.current && socketRef.current.connected) {
      socketRef.current.emit(event, data);
    } else {
      // Safely ignore cleanup events if socket is already disconnected
      if (event && !event.includes(':leave')) {
        console.log(`[Socket] Offline or reconnecting, skipped emit: ${event}`);
      }
    }
  };

  const on = (event, callback) => {
    if (socketRef.current) {
      socketRef.current.on(event, callback);
    }
  };

  const off = (event, callback) => {
    if (socketRef.current) {
      socketRef.current.off(event, callback);
    }
  };

  return (
    <SocketContext.Provider value={{ socket: socketRef.current, isConnected, joinRoom, leaveRoom, emit, on, off }}>
      {children}
    </SocketContext.Provider>
  );
};

export const useSocket = () => {
  const context = useContext(SocketContext);
  if (!context) {
    throw new Error('useSocket must be used within a SocketProvider');
  }
  return context;
};
