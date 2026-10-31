import api from "./api";

export const createReport = async (reportedUserId, data) => {
    const response = await api.post(`/reports/${reportedUserId}`, data);
    return response.data;
};

export const getMyReports = async (page = 0, size = 10) => {
    const response = await api.get("/reports/my", {
        params: { page, size }
    });
    return response.data;
};

export const searchReports = async ({ status, reason, page = 0, size = 10 } = {}) => {
    const response = await api.get("/reports", {
        params: { status, reason, page, size }
    });
    return response.data;
};

export const getReportsForUser = async (userId, page = 0, size = 10) => {
    const response = await api.get(`/reports/user/${userId}`, {
        params: { page, size }
    });
    return response.data;
};

export const getReportById = async (reportId) => {
    const response = await api.get(`/reports/${reportId}`);
    return response.data;
};

export const updateReportStatus = async (reportId, data) => {
    const response = await api.patch(`/reports/${reportId}/status`, data);
    return response.data;
};
