import { Link } from "react-router-dom";
import {
    AlertTriangle,
    Check,
    Clock3,
    ExternalLink,
    MapPin,
    Video,
    X
} from "lucide-react";
import "../../App.css";
import { formatStatus } from "../../utils/format";

function hasReachedScheduledEnd(session) {
    if (session.scheduledEnd) {
        return new Date(session.scheduledEnd).getTime() <= Date.now();
    }

    if (!session.date || !session.duration) {
        return false;
    }

    const end = new Date(session.date);
    end.setMinutes(end.getMinutes() + Number(session.duration));

    return end.getTime() <= Date.now();
}

function SessionCard({
    session,
    currentUserId,
    onAccept,
    onCancel,
    onComplete,
    onConfirm,
    onDispute
}) {
    const status = session.status.toLowerCase();
    const canRequestCompletion = hasReachedScheduledEnd(session);
    const requestedByMe =
        session.completionRequestedById != null &&
        String(session.completionRequestedById) === String(currentUserId);

    const sessionDate = new Date(session.date);

    const month = sessionDate
        .toLocaleString("en-US", {
            month: "short"
        })
        .toUpperCase();

    const day = sessionDate.getDate();

    const time = sessionDate.toLocaleTimeString("en-US", {
        hour: "2-digit",
        minute: "2-digit"
    });

    return (
        <div className="session-card">
            <div className="session-card-top">
                <div className="session-date">
                    <span>{month}</span>
                    <strong>{day}</strong>
                </div>

                <div className="session-user">
                    <div className="session-avatar">
                        {session.userName?.charAt(0)}
                    </div>

                    <div>
                        <h3>
                            {session.skillName || "Skill Exchange"}
                        </h3>

                        <p>
                            with {session.userName || "User"}
                        </p>
                    </div>
                </div>

                <div className={`session-status ${status}`}>
                    {status === "confirmed" && (
                        <Check size={13} />
                    )}

                    {status === "proposed" && (
                        <Clock3 size={13} />
                    )}

                    {status === "completion_requested" && (
                        <Clock3 size={13} />
                    )}

                    {status === "completion_disputed" && (
                        <AlertTriangle size={13} />
                    )}

                    {status === "completed" && (
                        <Check size={13} />
                    )}

                    {status === "cancelled" && (
                        <X size={13} />
                    )}

                    {formatStatus(session.status)}
                </div>
            </div>

            <div className="session-meta">
                <span>
                    <Clock3 size={14} />
                    {time} · {session.duration} min
                </span>

                <span>
                    {session.mode === "ONLINE" ? (
                        <Video size={14} />
                    ) : (
                        <MapPin size={14} />
                    )}

                    {session.mode === "ONLINE"
                        ? "Online"
                        : "Presentiel"}
                </span>
            </div>

            {session.status === "COMPLETION_REQUESTED" && (
                <div className="session-completion-note">
                    <Clock3 size={15} />
                    {requestedByMe
                        ? "You requested completion. Waiting for the other participant to confirm or dispute."
                        : `${session.completionRequestedByName || "The other participant"} requested completion. Please confirm or dispute.`}
                </div>
            )}

            {session.status === "COMPLETION_DISPUTED" && (
                <div className="session-completion-note disputed">
                    <AlertTriangle size={15} />
                    Completion was disputed, so this session is not completed yet.
                </div>
            )}

            <div className="session-actions">
                <Link
                    to={`/sessions/${session.id}`}
                    className="session-view-btn"
                >
                    <ExternalLink size={14} />
                    View details
                </Link>

                {session.status === "PROPOSED" && (
                    <button
                        className="session-join-btn"
                        onClick={() => onAccept(session.id)}
                    >
                        <Check size={14} />
                        Accept
                    </button>
                )}

                {session.status === "CONFIRMED" &&
                    session.mode === "ONLINE" &&
                    session.meetingUrl && (
                        <a
                            href={session.meetingUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="session-join-btn"
                        >
                            <Video size={14} />
                            Join Session
                        </a>
                    )}

                {session.status !== "COMPLETED" &&
                    session.status !== "CANCELLED" && (
                        <button
                            className="session-cancel-btn"
                            onClick={() => onCancel(session.id)}
                        >
                            <X size={14} />
                            Cancel
                        </button>
                    )}

                {(session.status === "CONFIRMED" ||
                    session.status === "COMPLETION_DISPUTED") && (
                    <button
                        className="session-complete-btn"
                        onClick={() => onComplete(session.id)}
                        disabled={!canRequestCompletion}
                        title={
                            canRequestCompletion
                                ? "Request completion confirmation"
                                : "Available after the scheduled session ends"
                        }
                    >
                        <Check size={14} />
                        {session.status === "COMPLETION_DISPUTED"
                            ? "Request completion again"
                            : "Request completion"}
                    </button>
                )}

                {session.status === "COMPLETION_REQUESTED" &&
                    !requestedByMe && (
                        <>
                            <button
                                className="session-complete-btn"
                                onClick={() => onConfirm(session.id)}
                            >
                                <Check size={14} />
                                Confirm completion
                            </button>

                            <button
                                className="session-dispute-btn"
                                onClick={() => onDispute(session.id)}
                            >
                                <AlertTriangle size={14} />
                                Dispute
                            </button>
                        </>
                    )}
            </div>
        </div>
    );
}

export default SessionCard;
