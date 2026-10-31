export const SKILL_LEVELS = [
    { value: "BEGINNER", label: "Beginner" },
    { value: "INTERMEDIATE", label: "Intermediate" },
    { value: "ADVANCED", label: "Advanced" }
];

export const SKILL_TYPES = [
    { value: "OFFER", label: "I can offer" },
    { value: "WANTED", label: "I want to learn" }
];

export const SESSION_MODES = [
    { value: "ONLINE", label: "Online" },
    { value: "PRESENTIEL", label: "In person" }
];

export const SWAP_STATUS_TONES = {
    PENDING: "warning",
    ACCEPTED: "success",
    REJECTED: "danger",
    COMPLETED: "info",
    CANCELLED: "neutral"
};

export const SESSION_STATUS_TONES = {
    PROPOSED: "warning",
    CONFIRMED: "success",
    COMPLETION_REQUESTED: "warning",
    COMPLETION_DISPUTED: "danger",
    COMPLETED: "info",
    CANCELLED: "neutral"
};

export const REPORT_REASONS = [
    { value: "HARASSMENT", label: "Harassment or bullying" },
    { value: "SPAM", label: "Spam or scam" },
    { value: "INAPPROPRIATE_BEHAVIOR", label: "Inappropriate behavior" },
    { value: "ABUSIVE_MESSAGES", label: "Abusive messages" },
    { value: "FAKE_PROFILE", label: "Fake profile" },
    { value: "FAKE_SKILLS", label: "Misrepresented skills" },
    { value: "NO_SHOW", label: "Repeated no-shows" },
    { value: "OTHER", label: "Other" }
];

export const REPORT_STATUS_TONES = {
    PENDING: "warning",
    UNDER_REVIEW: "info",
    RESOLVED: "success",
    DISMISSED: "neutral"
};

export const REPORT_STATUS_LABELS = {
    PENDING: "Pending",
    UNDER_REVIEW: "Under review",
    RESOLVED: "Resolved",
    DISMISSED: "Dismissed"
};

export const ACCOUNT_STATUS_LABELS = {
    ACTIVE: "Active",
    SUSPENDED: "Suspended",
    BANNED: "Banned"
};

export const NOTIFICATION_ROUTES = {
    NEW_SWAP_REQUEST: "/swap-requests",
    REQUEST_ACCEPTED: "/swap-requests",
    REQUEST_REJECTED: "/swap-requests",
    NEW_MESSAGE: "/messages",
    SESSION_REMINDER: "/sessions",
    SESSION_PROPOSED: "/sessions",
    SESSION_CONFIRMED: "/sessions",
    SESSION_CANCELLED: "/sessions",
    SESSION_COMPLETION_REQUEST: "/sessions",
    SESSION_COMPLETION_DISPUTED: "/sessions",
    SESSION_COMPLETED: "/sessions",
    NEW_REVIEW: "/sessions",
    REPORT_STATUS_UPDATE: "/notifications",
    ACCOUNT_SUSPENDED: "/notifications",
    ACCOUNT_BANNED: "/notifications",
    ACCOUNT_UNBANNED: "/notifications"
};
