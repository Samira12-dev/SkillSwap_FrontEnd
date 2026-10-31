import api from "./api";

export const searchUsers = async ({ search, status, page = 0, size = 10 } = {}) => {
    const response = await api.get("/admin/users", {
        params: { search, status, page, size }
    });
    return response.data;
};

export const getUserDetails = async (userId) => {
    const response = await api.get(`/admin/users/${userId}`);
    return response.data;
};

export const suspendUser = async (userId, data) => {
    const response = await api.post(`/admin/users/${userId}/suspend`, data);
    return response.data;
};

export const banUser = async (userId, data) => {
    const response = await api.post(`/admin/users/${userId}/ban`, data);
    return response.data;
};

export const unbanUser = async (userId, data) => {
    const response = await api.post(`/admin/users/${userId}/unban`, data);
    return response.data;
};

export const getBanHistory = async (userId) => {
    const response = await api.get(`/admin/users/${userId}/bans`);
    return response.data;
};
