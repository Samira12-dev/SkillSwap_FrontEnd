import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { MdVisibility, MdClose, MdFlag } from "react-icons/md";
import "../../App.css";
import {
    searchReports,
    updateReportStatus
} from "../../services/reportService";
import {
    REPORT_REASONS,
    REPORT_STATUS_LABELS,
    REPORT_STATUS_TONES
} from "../../utils/constants";
import { getErrorMessage } from "../../utils/format";
import { useToast } from "../../context/ToastContext";

function AdminReports() {
    const toast = useToast();

    const [status, setStatus] = useState("");
    const [reason, setReason] = useState("");
    const [reports, setReports] = useState([]);
    const [currentPage, setCurrentPage] = useState(0);
    const [totalPages, setTotalPages] = useState(0);
    const [size] = useState(10);
    const [loading, setLoading] = useState(true);

    const [selectedReport, setSelectedReport] = useState(null);
    const [nextStatus, setNextStatus] = useState("UNDER_REVIEW");
    const [adminNote, setAdminNote] = useState("");
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    const loadReports = useCallback(async () => {
        setLoading(true);

        try {
            const data = await searchReports({
                status: status || undefined,
                reason: reason || undefined,
                page: currentPage,
                size
            });

            setReports(data.content || []);
            setTotalPages(data.totalPages || 0);
        } catch (err) {
            toast.error(getErrorMessage(err, "Could not load reports."));
        } finally {
            setLoading(false);
        }
    }, [currentPage, reason, size, status, toast]);

    useEffect(() => {
        loadReports();
    }, [loadReports]);

    const openReport = (report) => {
        setSelectedReport(report);
        setNextStatus(
            report.status === "PENDING" ? "UNDER_REVIEW" : "RESOLVED"
        );
        setAdminNote(report.adminNote || "");
        setError("");
    };

    const closeReport = () => {
        setSelectedReport(null);
        setError("");
    };

    const handleUpdate = async (event) => {
        event.preventDefault();
        setError("");
        setSaving(true);

        try {
            const updated = await updateReportStatus(selectedReport.id, {
                status: nextStatus,
                adminNote: adminNote.trim() || null
            });

            setSelectedReport(updated);
            toast.success("Report updated.");
            loadReports();
        } catch (err) {
            const message = getErrorMessage(err, "Could not update this report.");
            setError(message);
            toast.error(message);
        } finally {
            setSaving(false);
        }
    };

    const resetFilters = (setter, value) => {
        setter(value);
        setCurrentPage(0);
    };

    return (
        <div className="admin-page">
            <div className="admin-header">
                <h2>Reports</h2>
                <p>Review reports submitted by the community.</p>
            </div>

            <div className="admin-table-card">
                <div className="admin-table-header">
                    <h3>Moderation queue</h3>

                    <div className="admin-table-tools">
                        <select
                            value={reason}
                            onChange={(event) =>
                                resetFilters(setReason, event.target.value)
                            }
                            aria-label="Filter reports by reason"
                        >
                            <option value="">All reasons</option>
                            {REPORT_REASONS.map((option) => (
                                <option key={option.value} value={option.value}>
                                    {option.label}
                                </option>
                            ))}
                        </select>

                        <select
                            value={status}
                            onChange={(event) =>
                                resetFilters(setStatus, event.target.value)
                            }
                            aria-label="Filter reports by status"
                        >
                            <option value="">All statuses</option>
                            <option value="PENDING">Pending</option>
                            <option value="UNDER_REVIEW">Under review</option>
                            <option value="RESOLVED">Resolved</option>
                            <option value="DISMISSED">Dismissed</option>
                        </select>
                    </div>
                </div>

                {loading ? (
                    <p className="admin-table-message">Loading reports...</p>
                ) : reports.length === 0 ? (
                    <div className="admin-empty-state">
                        <MdFlag size={28} />
                        <p>No reports match these filters.</p>
                    </div>
                ) : (
                    <table className="admin-table">
                        <thead>
                            <tr>
                                <th>#</th>
                                <th>Reported user</th>
                                <th>Reporter</th>
                                <th>Reason</th>
                                <th>Status</th>
                                <th>Submitted</th>
                                <th>Actions</th>
                            </tr>
                        </thead>

                        <tbody>
                            {reports.map((report) => (
                                <tr key={report.id}>
                                    <td>{report.id}</td>
                                    <td>
                                        <Link
                                            to={`/admin/profile/${report.reportedUserId}`}
                                            className="admin-user-link"
                                        >
                                            {report.reportedUserName}
                                        </Link>
                                    </td>
                                    <td>{report.reporterName}</td>
                                    <td>
                                        {report.reason?.replaceAll("_", " ")}
                                    </td>
                                    <td>
                                        <span
                                            className={`admin-status tone-${
                                                REPORT_STATUS_TONES[
                                                    report.status
                                                ] || "neutral"
                                            }`}
                                        >
                                            {REPORT_STATUS_LABELS[report.status] ||
                                                report.status}
                                        </span>
                                    </td>
                                    <td>
                                        {report.createdAt
                                            ? new Date(
                                                  report.createdAt
                                              ).toLocaleDateString()
                                            : "—"}
                                    </td>
                                    <td>
                                        <div className="admin-actions-small">
                                            <button
                                                type="button"
                                                title="Review report"
                                                onClick={() => openReport(report)}
                                            >
                                                <MdVisibility />
                                            </button>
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

            {selectedReport && (
                <div className="admin-modal-overlay">
                    <div className="admin-modal report-dialog">
                        <div className="admin-modal-header">
                            <h3>Report #{selectedReport.id}</h3>
                            <button onClick={closeReport} aria-label="Close">
                                <MdClose />
                            </button>
                        </div>

                        <div className="report-summary">
                            <p>
                                <strong>Reported user:</strong>{" "}
                                <Link
                                    to={`/admin/profile/${selectedReport.reportedUserId}`}
                                    className="admin-user-link"
                                >
                                    {selectedReport.reportedUserName}
                                </Link>{" "}
                                ({selectedReport.reportedUserEmail})
                            </p>
                            <p>
                                <strong>Reporter:</strong>{" "}
                                {selectedReport.reporterName} (
                                {selectedReport.reporterEmail})
                            </p>
                            <p>
                                <strong>Reason:</strong>{" "}
                                {selectedReport.reason?.replaceAll("_", " ")}
                            </p>
                            <p>
                                <strong>Details:</strong>{" "}
                                {selectedReport.description || "No details provided."}
                            </p>
                            <p>
                                <strong>Current status:</strong>{" "}
                                {REPORT_STATUS_LABELS[selectedReport.status] ||
                                    selectedReport.status}
                            </p>
                        </div>

                        {["RESOLVED", "DISMISSED"].includes(
                            selectedReport.status
                        ) ? (
                            <div className="admin-closed-note">
                                <p>
                                    This report was closed by{" "}
                                    {selectedReport.handledByName || "an administrator"}
                                    {selectedReport.handledAt
                                        ? ` on ${new Date(
                                              selectedReport.handledAt
                                          ).toLocaleString()}`
                                        : ""}.
                                </p>
                                {selectedReport.adminNote && (
                                    <p>
                                        <strong>Note:</strong>{" "}
                                        {selectedReport.adminNote}
                                    </p>
                                )}
                            </div>
                        ) : (
                            <form onSubmit={handleUpdate}>
                                {error && <p className="form-error">{error}</p>}

                                <div className="edit-form-group">
                                    <label>Update status</label>
                                    <select
                                        value={nextStatus}
                                        onChange={(event) =>
                                            setNextStatus(event.target.value)
                                        }
                                    >
                                        {selectedReport.status !==
                                            "UNDER_REVIEW" && (
                                            <option value="UNDER_REVIEW">
                                                Under review
                                            </option>
                                        )}
                                        <option value="RESOLVED">Resolved</option>
                                        <option value="DISMISSED">Dismissed</option>
                                    </select>
                                </div>

                                <div className="edit-form-group">
                                    <label>Admin note</label>
                                    <textarea
                                        value={adminNote}
                                        onChange={(event) =>
                                            setAdminNote(event.target.value)
                                        }
                                        maxLength={1000}
                                        placeholder="Add context for this decision"
                                    />
                                </div>

                                <div className="report-dialog-actions">
                                    <button
                                        type="button"
                                        className="cancel-btn"
                                        onClick={closeReport}
                                        disabled={saving}
                                    >
                                        Close
                                    </button>
                                    <button
                                        type="submit"
                                        className="admin-primary-btn"
                                        disabled={saving}
                                    >
                                        {saving ? "Saving..." : "Save decision"}
                                    </button>
                                </div>
                            </form>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}

export default AdminReports;
