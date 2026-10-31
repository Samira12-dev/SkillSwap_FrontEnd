import { useState } from "react";
import { X } from "lucide-react";
import { createReport } from "../../services/reportService";
import { REPORT_REASONS } from "../../utils/constants";
import { getErrorMessage } from "../../utils/format";
import { useToast } from "../../context/ToastContext";
import "../../App.css";

function ReportUserDialog({ user, onClose }) {
    const toast = useToast();
    const [reason, setReason] = useState("");
    const [description, setDescription] = useState("");
    const [error, setError] = useState("");
    const [submitting, setSubmitting] = useState(false);

    const handleSubmit = async (event) => {
        event.preventDefault();
        setError("");
        setSubmitting(true);

        try {
            await createReport(user.id, {
                reason,
                description: description.trim() || null
            });

            toast.success("Report submitted. An administrator will review it.");
            onClose();
        } catch (err) {
            const message = getErrorMessage(
                err,
                "Could not submit your report. Please try again."
            );

            setError(message);
            toast.error(message);
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="admin-modal-overlay" role="presentation">
            <div
                className="admin-modal report-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="report-dialog-title"
            >
                <div className="admin-modal-header">
                    <h3 id="report-dialog-title">
                        Report {user.firstName} {user.lastName}
                    </h3>

                    <button type="button" onClick={onClose} aria-label="Close">
                        <X size={18} />
                    </button>
                </div>

                <form onSubmit={handleSubmit}>
                    <p className="report-dialog-intro">
                        Reports are private. The reported user will not be told
                        who submitted the report.
                    </p>

                    {error && <p className="form-error">{error}</p>}

                    <div className="edit-form-group">
                        <label>Reason</label>
                        <select
                            value={reason}
                            onChange={(event) => setReason(event.target.value)}
                            required
                        >
                            <option value="">Select a reason</option>
                            {REPORT_REASONS.map((option) => (
                                <option key={option.value} value={option.value}>
                                    {option.label}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div className="edit-form-group">
                        <label>Details</label>
                        <textarea
                            value={description}
                            onChange={(event) => setDescription(event.target.value)}
                            maxLength={1000}
                            placeholder="Describe what happened (optional)."
                        />
                        <span className="edit-field-count">
                            {description.length}/1000
                        </span>
                    </div>

                    <div className="report-dialog-actions">
                        <button
                            type="button"
                            className="cancel-btn"
                            onClick={onClose}
                            disabled={submitting}
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            className="admin-danger-btn"
                            disabled={submitting || !reason}
                        >
                            {submitting ? "Submitting..." : "Submit report"}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}

export default ReportUserDialog;
