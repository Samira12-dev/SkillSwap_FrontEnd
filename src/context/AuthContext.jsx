import { createContext, useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { jwtDecode } from "jwt-decode";
import { getUserById } from "../services/userService";
import { logout as requestLogout } from "../services/authService";

export const AuthContext = createContext();

const getUserFromToken = (decodedToken) => ({
    id: decodedToken.id,
    role: decodedToken.role
});

const decodeValidToken = (token) => {
    if (typeof token !== "string" || !token.trim()) {
        return null;
    }

    try {
        const decodedToken = jwtDecode(token);

        if (
            !decodedToken.id
            || !["USER", "ADMIN"].includes(decodedToken.role)
            || !Number.isFinite(decodedToken.exp)
            || decodedToken.exp * 1000 <= Date.now()
        ) {
            return null;
        }

        return decodedToken;
    } catch {
        return null;
    }
};

export const AuthProvider = ({ children }) => {
    const [user, setUser] = useState(() => {
        const token = localStorage.getItem("token");

        if (!token) {
            return null;
        }

        const decodedToken = decodeValidToken(token);
        if (!decodedToken) {
            localStorage.removeItem("token");
            return null;
        }

        return getUserFromToken(decodedToken);
    });

    const [unreadMessages, setUnreadMessages] = useState(0);

    const navigate = useNavigate();
    const logoutTimerRef = useRef(null);

    const clearLogoutTimer = useCallback(() => {
        if (logoutTimerRef.current) {
            clearTimeout(logoutTimerRef.current);
            logoutTimerRef.current = null;
        }
    }, []);

    const logout = useCallback(({ revoke = true } = {}) => {
        clearLogoutTimer();

        const token = localStorage.getItem("token");
        if (revoke && token) {
            requestLogout(token).catch((error) => {
                console.error(
                    "Server-side logout failed.",
                    error.response?.status ?? error.message
                );
            });
        }

        localStorage.removeItem("token");
        localStorage.removeItem("user");
        setUser(null);
        setUnreadMessages(0);
        navigate("/login", { replace: true });
    }, [clearLogoutTimer, navigate]);

    const updateUserFromToken = useCallback((token) => {
        const decodedToken = decodeValidToken(token);
        if (!decodedToken) {
            localStorage.removeItem("token");
            setUser(null);
            return null;
        }

        setUser(getUserFromToken(decodedToken));

        const expiresInMs = decodedToken.exp * 1000 - Date.now();
        clearLogoutTimer();
        logoutTimerRef.current = setTimeout(() => {
            logout({ revoke: false });
        }, expiresInMs);

        return decodedToken;
    }, [clearLogoutTimer, logout]);

    const refreshUser = useCallback(async (userId) => {
        if (!userId) return null;

        const profile = await getUserById(userId);

        setUser((previous) =>
            previous ? { ...previous, ...profile } : previous
        );

        return profile;
    }, []);

    useEffect(() => {
        const token = localStorage.getItem("token");

        if (token) {
            const decodedToken = updateUserFromToken(token);

            if (decodedToken?.id) {
                refreshUser(decodedToken.id).catch(() => {});
            }
        }

        return () => clearLogoutTimer();
    }, [clearLogoutTimer, refreshUser, updateUserFromToken]);

    const login = (token) => {
        const decodedToken = decodeValidToken(token);
        if (!decodedToken) {
            throw new Error("The server did not return a valid sign-in token.");
        }

        localStorage.setItem("token", token);
        setUser(getUserFromToken(decodedToken));
        clearLogoutTimer();
        const expiresInMs = decodedToken.exp * 1000 - Date.now();
        logoutTimerRef.current = setTimeout(() => {
            logout({ revoke: false });
        }, expiresInMs);

        if (decodedToken?.id) {
            refreshUser(decodedToken.id).catch(() => {});
        }

        return decodedToken;
    };

    const updateUser = (updatedFields) => {
        setUser((prev) => ({ ...prev, ...updatedFields }));
    };

    return (
        <AuthContext.Provider
            value={{
                user,
                login,
                logout,
                updateUser,
                refreshUser,
                unreadMessages,
                setUnreadMessages
            }}
        >
            {children}
        </AuthContext.Provider>
    );
};
