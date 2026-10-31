import { useCallback, useContext, useEffect, useState } from "react";
import {
    MdSearch,
    MdVisibility,
    MdDelete,
    MdClose,
    MdBlock,
    MdLockClock,
    MdCheckCircle
} from "react-icons/md";
import "../../App.css";
import {
    banUser,
    getUserDetails,
    searchUsers,
    suspendUser,
    unbanUser
} from "../../services/adminUserService";
import { deleteUser } from "../../services/userService";
import {
    ACCOUNT_STATUS_LABELS,
    REPORT_STATUS_LABELS,
    REPORT_STATUS_TONES
} from "../../utils/constants";
import { getErrorMessage } from "../../utils/format";
import { useToast } from "../../context/ToastContext";
import { AuthContext } from "../../context/AuthContext";

function AdminUsers() {
    const toast = useToast();
    const { user: currentUser } = useContext(AuthContext);

    const [search, setSearch] = useState("");
    const [query, setQuery] = useState("");
    const [status, setStatus] = useState("");
    const [users, setUsers] = useState([]);
    const [currentPage, setCurrentPage] = useState(0);
    const [totalPages, setTotalPages] = useState(0);
    const [size] = useState(10);
    const [loading, setLoading] = useState(true);

    const [selectedUser, setSelectedUser] = useState(null);
    const [showView, setShowView] = useState(false);
    const [action, setAction] = useState(null);
    const [actionReason, setActionReason] = useState("");
    const [durationDays, setDurationDays] = useState(7);
    const [actionError, setActionError] = useState("");
    const [savingAction, setSavingAction] = useState(false);

    useEffect(() => {
        const timer = window.setTimeout(() => {
            setQuery(search.trim());
            setCurrentPage(0);
        }, 300);

        return () => window.clearTimeout(timer);
    }, [search]);

    const getUsers = useCallback(async () => {
        setLoading(true);

        try {
            const data = await searchUsers({
                search: query || undefined,
                status: status || undefined,
                page: currentPage,
                size
            });

            setUsers(data.content || []);
            setTotalPages(data.totalPages || 0);
        } catch (error) {
            console.error(error);
            toast.error(getErrorMessage(error, "Could not load users."));
        } finally {
            setLoading(false);
        }
    }, [currentPage, query, size, status, toast]);

    useEffect(() => {
        getUsers();
    }, [getUsers]);

    const handleView = async (userId) => {
        try {
            const details = await getUserDetails(userId);
            setSelectedUser(details);
            setShowView(true);
        } catch (error) {
            toast.error(getErrorMessage(error, "Could not load user details."));
        }
    };

    const closeView = () => {
        setShowView(false);
        setSelectedUser(null);
    };

    const openAction = (type, targetUser) => {
        setAction({ type, user: targetUser });
        setActionReason("");
        setDurationDays(7);
        setActionError("");
    };

    const closeAction = () => {
        setAction(null);
        setActionError("");
    };

    const handleActionSubmit = async (event) => {
        event.preventDefault();
        setActionError("");
        setSavingAction(true);

        try {
            if (action.type === "suspend") {
                await suspendUser(action.user.id, {
                    reason: actionReason.trim(),
                    durationDays: Number(durationDays)
                });
                toast.success("User suspended.");
            } else if (action.type === "ban") {
                await banUser(action.user.id, {
                    reason: actionReason.trim()
                });
                toast.success("User banned.");
            } else {
                await unbanUser(action.user.id, {
                    reason: actionReason.trim() || null
                });
                toast.success("User reinstated.");
            }

            closeAction();
            getUsers();

            if (showView && selectedUser?.user?.id === action.user.id) {
                const details = await getUserDetails(action.user.id);
                setSelectedUser(details);
            }
        } catch (error) {
            const message = getErrorMessage(error, "Could not update this account.");
            setActionError(message);
            toast.error(message);
        } finally {
            setSavingAction(false);
        }
    };

    const handleDelete = async (userId) => {
        if (!window.confirm("Are you sure you want to delete this user?")) return;

        try {
            await deleteUser(userId);
            toast.success("User deleted.");
            getUsers();
        } catch (error) {
            toast.error(getErrorMessage(error, "Failed to delete user."));
        }
    };

    const actionTitle = action
        ? {
              suspend: `Suspend ${action.user.firstName} ${action.user.lastName}`,
              ban: `Ban ${action.user.firstName} ${action.user.lastName}`,
              unban: `Reinstate ${action.user.firstName} ${action.user.lastName}`
          }[action.type]
        : "";

    return (
        <div className="admin-page">
            <div className="admin-header">
                <h2>Users</h2>
                <p>Manage account access and review moderation history.</p>
            </div>

            <div className="admin-table-card">
                <div className="admin-table-header">
                    <h3>All Users</h3>

                    <div className="admin-table-tools">
                        <select
                            value={status}
                            onChange={(event) => {
                                setStatus(event.target.value);
                                setCurrentPage(0);
                            }}
                            aria-label="Filter by account status"
                        >
                            <option value="">All statuses</option>
                            <option value="ACTIVE">Active</option>
                            <option value="SUSPENDED">Suspended</option>
                            <option value="BANNED">Banned</option>
                        </select>

                        <div className="admin-search">
                            <MdSearch />

                            <input
                                type="text"
                                placeholder="Search users..."
                                value={search}
                                onChange={(event) => setSearch(event.target.value)}
                            />
                        </div>
                    </div>
                </div>

                {loading ? (
                    <p className="admin-table-message">Loading users...</p>
                ) : users.length === 0 ? (
                    <p className="admin-table-message">No users found.</p>
                ) : (
                    <table className="admin-table">
                        <thead>
                            <tr>
                                <th>Name</th>
                                <th>Email</th>
                                <th>Phone</th>
                                <th>Role</th>
                                <th>Status</th>
                                <th>Actions</th>
                            </tr>
                        </thead>

                        <tbody>
                            {users.map((user) => (
                                <tr key={user.id}>
                                    <td>
                                        {user.firstName} {user.lastName}
                                    </td>
                                    <td>{user.email}</td>
                                    <td>{user.phone || "—"}</td>
                                    <td>
                                        <span
                                            className={`admin-role ${user.role?.toLowerCase()}`}
                                        >
                                            {user.role}
                                        </span>
                                    </td>
                                    <td>
                                        <span
                                            className={`admin-status ${(
                                                user.accountStatus || "ACTIVE"
                                            ).toLowerCase()}`}
                                        >
                                            {ACCOUNT_STATUS_LABELS[user.accountStatus] ||
                                                user.accountStatus ||
                                                "Active"}
                                        </span>
                                    </td>
                                    <td>
                                        <div className="admin-actions-small">
                                            <button
                                                type="button"
                                                onClick={() => handleView(user.id)}
                                                title="View"
                                            >
                                                <MdVisibility />
                                            </button>

                                            {user.role !== "ADMIN" &&
                                                user.id !== currentUser?.id && (
                                                    <>
                                                        <button
                                                            type="button"
                                                            title="Suspend"
                                                            disabled={
                                                                user.accountStatus === "BANNED" ||
                                                                user.accountStatus === "SUSPENDED"
                                                            }
                                                            onClick={() =>
                                                                openAction("suspend", user)
                                                            }
                                                        >
                                                            <MdLockClock />
                                                        </button>

                                                        <button
                                                            type="button"
                                                            title="Ban"
                                                            disabled={
                                                                user.accountStatus === "BANNED"
                                                            }
                                                            onClick={() =>
                                                                openAction("ban", user)
                                                            }
                                                        >
                                                            <MdBlock />
                                                        </button>

                                                        {user.accountStatus &&
                                                            user.accountStatus !==
                                                                "ACTIVE" && (
                                                                <button
                                                                    type="button"
                                                                    title="Reinstate account"
                                                                    onClick={() =>
                                                                        openAction("unban", user)
                                                                    }
                                                                >
                                                                    <MdCheckCircle />
                                                                </button>
                                                            )}

                                                        <button
                                                            type="button"
                                                            title="Delete"
                                                            disabled={
                                                                user.accountStatus &&
                                                                user.accountStatus !== "ACTIVE"
                                                            }
                                                            onClick={() => handleDelete(user.id)}
                                                        >
                                                            <MdDelete />
                                                        </button>
                                                    </>
                                                )}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>

            <div className="pagination">
                <button
                    onClick={() => setCurrentPage(currentPage - 1)}
                    disabled={currentPage === 0}
                >
                    Previous
                </button>

                <span>
                    Page {currentPage + 1} of {Math.max(totalPages, 1)}
                </span>

                <button
                    onClick={() => setCurrentPage(currentPage + 1)}
                    disabled={currentPage + 1 >= totalPages}
                >
                    Next
                </button>
            </div>

            {showView && selectedUser && (
                <div className="admin-modal-overlay">
                    <div className="admin-modal admin-modal-wide">
                        <div className="admin-modal-header">
                            <h3>User Details</h3>
                            <button onClick={closeView} aria-label="Close">
                                <MdClose />
                            </button>
                        </div>

                        <div className="admin-user-details">
                            <p>
                                <strong>Name:</strong> {selectedUser.user.firstName}{" "}
                                {selectedUser.user.lastName}
                            </p>
                            <p>
                                <strong>Email:</strong> {selectedUser.user.email}
                            </p>
                            <p>
                                <strong>Phone:</strong> {selectedUser.user.phone || "—"}
                            </p>
                            <p>
                                <strong>City:</strong> {selectedUser.user.city || "—"}
                            </p>
                            <p>
                                <strong>Role:</strong> {selectedUser.user.role}
                            </p>
                            <p>
                                <strong>Status:</strong>{" "}
                                {ACCOUNT_STATUS_LABELS[
                                    selectedUser.user.accountStatus
                                ] || selectedUser.user.accountStatus}
                            </p>
                            <p>
                                <strong>Email verified:</strong>{" "}
                                {selectedUser.user.emailVerified ? "Yes" : "No"}
                            </p>
                            <p>
                                <strong>Phone verified:</strong>{" "}
                                {selectedUser.user.phoneVerified ? "Yes" : "No"}
                            </p>
                            <p>
                                <strong>Rating:</strong>{" "}
                                {selectedUser.user.rating ?? "No rating"}
                            </p>
                        </div>

                        <div className="admin-detail-section">
                            <h4>Reports against this user</h4>
                            {selectedUser.reports?.length ? (
                                <ul className="admin-detail-list">
                                    {selectedUser.reports.map((report) => (
                                        <li key={report.id}>
                                            <span
                                                className={`admin-reason-tag tone-${
                                                    REPORT_STATUS_TONES[
                                                        report.status
                                                    ] || "neutral"
                                                }`}
                                            >
                                                {REPORT_STATUS_LABELS[report.status] ||
                                                    report.status}
                                            </span>
                                            <div>
                                                <strong>
                                                    {report.reason?.replaceAll("_", " ")}
                                                </strong>
                                                <p>{report.description || "No details"}</p>
                                                <span>
                                                    By {report.reporterName} ·{" "}
                                                    {report.createdAt
                                                        ? new Date(
                                                              report.createdAt
                                                          ).toLocaleString()
                                                        : ""}
                                                </span>
                                            </div>
                                        </li>
                                    ))}
                                </ul>
                            ) : (
                                <p className="admin-muted">No reports.</p>
                            )}
                        </div>

                        <div className="admin-detail-section">
                            <h4>Moderation history</h4>
                            {selectedUser.banHistory?.length ? (
                                <ul className="admin-detail-list">
                                    {selectedUser.banHistory.map((ban) => (
                                        <li key={ban.id}>
                                            <span
                                                className={`admin-reason-tag ${
                                                    ban.active ? "tone-danger" : "tone-neutral"
                                                }`}
                                            >
                                                {ban.banType}
                                            </span>
                                            <div>
                                                <strong>{ban.reason}</strong>
                                                <p>
                                                    {ban.startDate
                                                        ? new Date(
                                                              ban.startDate
                                                          ).toLocaleString()
                                                        : ""}
                                                    {ban.endDate
                                                        ? ` → ${new Date(
                                                              ban.endDate
                                                          ).toLocaleString()}`
                                                        : ""}
                                                </p>
                                                <span>
                                                    By {ban.adminName}
                                                    {ban.liftedAt
                                                        ? ` · lifted by ${ban.liftedByName}`
                                                        : ""}
                                                </span>
                                            </div>
                                        </li>
                                    ))}
                                </ul>
                            ) : (
                                <p className="admin-muted">No moderation actions.</p>
                            )}
                        </div>

                        {selectedUser.user.role !== "ADMIN" &&
                            selectedUser.user.id !== currentUser?.id && (
                                <div className="admin-modal-actions">
                                    {selectedUser.user.accountStatus === "ACTIVE" ? (
                                        <>
                                            <button
                                                type="button"
                                                className="admin-secondary-btn"
                                                onClick={() =>
                                                    openAction("suspend", selectedUser.user)
                                                }
                                            >
                                                Suspend
                                            </button>
                                            <button
                                                type="button"
                                                className="admin-danger-btn"
                                                onClick={() =>
                                                    openAction("ban", selectedUser.user)
                                                }
                                            >
                                                Ban user
                                            </button>
                                        </>
                                    ) : (
                                        <button
                                            type="button"
                                            className="admin-primary-btn"
                                            onClick={() =>
                                                openAction("unban", selectedUser.user)
                                            }
                                        >
                                            Reinstate account
                                        </button>
                                    )}
                                </div>
                            )}
                    </div>
                </div>
            )}

            {action && (
                <div className="admin-modal-overlay">
                    <div className="admin-modal report-dialog">
                        <div className="admin-modal-header">
                            <h3>{actionTitle}</h3>
                            <button onClick={closeAction} aria-label="Close">
                                <MdClose />
                            </button>
                        </div>

                        <form onSubmit={handleActionSubmit}>
                            {actionError && <p className="form-error">{actionError}</p>}

                            {action.type === "suspend" && (
                                <div className="edit-form-group">
                                    <label>Duration (days)</label>
                                    <input
                                        type="number"
                                        min="1"
                                        max="3650"
                                        value={durationDays}
                                        onChange={(event) =>
                                            setDurationDays(event.target.value)
                                        }
                                        required
                                    />
                                </div>
                            )}

                            <div className="edit-form-group">
                                <label>
                                    Reason{" "}
                                    {action.type !== "unban" && (
                                        <span className="required">*</span>
                                    )}
                                </label>
                                <textarea
                                    value={actionReason}
                                    onChange={(event) =>
                                        setActionReason(event.target.value)
                                    }
                                    maxLength={1000}
                                    required={action.type !== "unban"}
                                    placeholder={
                                        action.type === "unban"
                                            ? "Optional note for the audit log"
                                            : "Explain the moderation action"
                                    }
                                />
                            </div>

                            <div className="report-dialog-actions">
                                <button
                                    type="button"
                                    className="cancel-btn"
                                    onClick={closeAction}
                                    disabled={savingAction}
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    className={
                                        action.type === "unban"
                                            ? "admin-primary-btn"
                                            : "admin-danger-btn"
                                    }
                                    disabled={savingAction}
                                >
                                    {savingAction ? "Saving..." : "Confirm"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}

export default AdminUsers;
