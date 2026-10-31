import {
    AlertTriangle,
    ArrowLeft,
    CalendarDays,
    CheckCircle2,
    Clock3,
    MapPin,
    Star,
    Video
} from "lucide-react";
import { useContext, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import "../../App.css";
import {
    completeSession,
    confirmCompletion,
    disputeCompletion,
    getSessionById
} from "../../services/sessionService";
import { getConversationById } from "../../services/conversationService";
import {
    createReview,
    getMyReviewForSession
} from "../../services/reviewService";
import ReviewForm from "../reviews/ReviewForm";
import { AuthContext } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { formatDateTime, formatStatus, getErrorMessage } from "../../utils/format";

function hasReachedScheduledEnd(session) {
    if (session?.scheduledEnd) {
        return new Date(session.scheduledEnd).getTime() <= Date.now();
    }

    if (!session?.date || !session?.duration) {
        return false;
    }

    const end = new Date(session.date);
    end.setMinutes(end.getMinutes() + Number(session.duration));

    return end.getTime() <= Date.now();
}

function SessionDetails() {
    const { sessionId } = useParams();
    const { user } = useContext(AuthContext);
    const toast = useToast();

    const [session, setSession] = useState(null);
    const [reviewee, setReviewee] = useState(null);
    const [showReviewForm, setShowReviewForm] = useState(false);
    const [reviewSubmitted, setReviewSubmitted] = useState(false);
    const [hasReviewed, setHasReviewed] = useState(false);
    const [loadingReview, setLoadingReview] = useState(false);
    const [actionLoading, setActionLoading] = useState(false);

    useEffect(() => {
        getSessionById(sessionId)
            .then((data) => {
                setSession(data);
            })
            .catch((error) => {
                toast.error(getErrorMessage(error, "Could not load the session."));
            });
    }, [sessionId, toast]);

    useEffect(() => {
        if (!session || !user?.id || session.status !== "COMPLETED") return;

        let cancelled = false;

        setLoadingReview(true);

        getConversationById(session.conversationId, user.id)
            .then((conversation) => {
                if (cancelled) return;

                const isSender = String(conversation.senderId) === String(user.id);

                setReviewee({
                    id: isSender ? conversation.receiverId : conversation.senderId,
                    name: isSender ? conversation.receiverName : conversation.senderName
                });
            })
            .catch((error) => {
                console.error(error);
            });

        getMyReviewForSession(session.id)
            .then((review) => {
                if (!cancelled) {
                    setHasReviewed(Boolean(review));
                }
            })
            .catch((error) => {
                console.error(error);
            })
            .finally(() => {
                if (!cancelled) {
                    setLoadingReview(false);
                }
            });

        return () => {
            cancelled = true;
        };
    }, [session, user]);

    const updateSession = (updated) => {
        setSession(updated);
    };

    const handleComplete = async () => {
        setActionLoading(true);

        try {
            const updated = await completeSession(session.id, user.id);

            updateSession(updated);
            toast.success("Completion requested. The other participant must confirm.");
        } catch (error) {
            toast.error(getErrorMessage(error, "Could not request completion."));
        } finally {
            setActionLoading(false);
        }
    };

    const handleConfirm = async () => {
        setActionLoading(true);

        try {
            const updated = await confirmCompletion(session.id, user.id);

            updateSession(updated);
            toast.success("Session marked as completed.");
        } catch (error) {
            toast.error(getErrorMessage(error, "Could not confirm completion."));
        } finally {
            setActionLoading(false);
        }
    };

    const handleDispute = async () => {
        if (
            !window.confirm(
                "Dispute this completion request? The session will stay open."
            )
        ) {
            return;
        }

        setActionLoading(true);

        try {
            const updated = await disputeCompletion(session.id, user.id);

            updateSession(updated);
            toast.info("Completion disputed. The session was not marked as completed.");
        } catch (error) {
            toast.error(getErrorMessage(error, "Could not dispute completion."));
        } finally {
            setActionLoading(false);
        }
    };

    const handleReviewSubmit = async (data) => {
        try {
            await createReview(user.id, {
                ...data,
                revieweeId: reviewee.id,
                sessionId: session.id
            });

            setShowReviewForm(false);
            setReviewSubmitted(true);
            setHasReviewed(true);
            toast.success("Review submitted.");
        } catch (error) {
            toast.error(getErrorMessage(error, "Could not submit your review."));
        }
    };

    if (!session) {
        return <div className="session-details-page">Loading...</div>;
    }

    const date = new Date(session.date);

    const formattedDate = date.toLocaleDateString("en-US", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric"
    });

    const formattedTime = date.toLocaleTimeString("en-US", {
        hour: "2-digit",
        minute: "2-digit"
    });

    const canRequestCompletion = hasReachedScheduledEnd(session);
    const requestedByMe =
        session.completionRequestedById != null &&
        String(session.completionRequestedById) === String(user?.id);

    return (
        <div className="session-details-page">
            <Link
                to="/sessions"
                className="session-back-btn"
            >
                <ArrowLeft size={16} />
                Back to Sessions
            </Link>

            <div className="session-details-header">
                <div>
                    <span className="sessions-label">SESSION</span>
                    <h1>Session Details</h1>
                    <p>View all information about this session.</p>
                </div>

                <span
                    className={`session-status ${session.status.toLowerCase()}`}
                >
                    {formatStatus(session.status)}
                </span>
            </div>

            <div className="session-details-card">
                <div className="session-details-top">
                    <div className="session-details-icon">
                        <CalendarDays size={24} />
                    </div>

                    <div>
                        <h2>Skill Exchange Session</h2>
                        <p>Conversation #{session.conversationId}</p>
                    </div>
                </div>

                <div className="session-details-grid">
                    <div className="session-detail-item">
                        <CalendarDays size={18} />
                        <div>
                            <span>Date</span>
                            <strong>{formattedDate}</strong>
                        </div>
                    </div>

                    <div className="session-detail-item">
                        <Clock3 size={18} />
                        <div>
                            <span>Time</span>
                            <strong>{formattedTime}</strong>
                        </div>
                    </div>

                    <div className="session-detail-item">
                        <Clock3 size={18} />
                        <div>
                            <span>Duration</span>
                            <strong>{session.duration} minutes</strong>
                        </div>
                    </div>

                    <div className="session-detail-item">
                        {session.mode === "ONLINE" ? (
                            <Video size={18} />
                        ) : (
                            <MapPin size={18} />
                        )}

                        <div>
                            <span>Mode</span>
                            <strong>
                                {session.mode === "ONLINE"
                                    ? "Online"
                                    : "Presentiel"}
                            </strong>
                        </div>
                    </div>

                    <div className="session-detail-item">
                        <Clock3 size={18} />
                        <div>
                            <span>Scheduled end</span>
                            <strong>
                                {session.scheduledEnd
                                    ? formatDateTime(session.scheduledEnd)
                                    : "Not available"}
                            </strong>
                        </div>
                    </div>
                </div>

                {session.mode === "ONLINE" && session.meetingUrl && (
                    <div className="session-meeting-box">
                        <div>
                            <span>Google Meet</span>
                            <p>Join this session online.</p>
                        </div>

                        <a
                            href={session.meetingUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="session-join-btn"
                        >
                            <Video size={15} />
                            Join Session
                        </a>
                    </div>
                )}

                {session.status === "COMPLETION_REQUESTED" && (
                    <div className="session-completion-panel">
                        <div>
                            <h3>Completion requested</h3>
                            <p>
                                {requestedByMe
                                    ? "Waiting for the other participant to confirm or dispute this session."
                                    : `${session.completionRequestedByName || "The other participant"} requested completion. Confirm only if the session took place.`}
                            </p>
                        </div>

                        {!requestedByMe && (
                            <div className="session-completion-actions">
                                <button
                                    type="button"
                                    className="session-complete-btn"
                                    onClick={handleConfirm}
                                    disabled={actionLoading}
                                >
                                    <CheckCircle2 size={15} />
                                    Confirm completion
                                </button>

                                <button
                                    type="button"
                                    className="session-dispute-btn"
                                    onClick={handleDispute}
                                    disabled={actionLoading}
                                >
                                    <AlertTriangle size={15} />
                                    Dispute
                                </button>
                            </div>
                        )}
                    </div>
                )}

                {session.status === "COMPLETION_DISPUTED" && (
                    <div className="session-completion-panel disputed">
                        <div>
                            <h3>Completion disputed</h3>
                            <p>
                                This session is not completed. You can request
                                completion again once you and the other participant
                                have resolved the issue.
                            </p>
                        </div>
                    </div>
                )}

                {["CONFIRMED", "COMPLETION_DISPUTED"].includes(session.status) && (
                    <div className="session-completion-panel">
                        <div>
                            <h3>Session completion</h3>
                            <p>
                                {canRequestCompletion
                                    ? "The scheduled session has ended. Request completion so the other participant can confirm it."
                                    : `Completion can be requested after the scheduled end (${session.scheduledEnd ? formatDateTime(session.scheduledEnd) : "end of session"}).`}
                            </p>
                        </div>

                        <button
                            type="button"
                            className="session-complete-btn"
                            onClick={handleComplete}
                            disabled={!canRequestCompletion || actionLoading}
                        >
                            <CheckCircle2 size={15} />
                            {session.status === "COMPLETION_DISPUTED"
                                ? "Request completion again"
                                : "Request completion"}
                        </button>
                    </div>
                )}

                {session.status === "COMPLETED" && (
                    <div className="session-review-box">
                        {reviewSubmitted ? (
                            <p>Thanks for leaving a review!</p>
                        ) : loadingReview ? (
                            <p>Checking your review...</p>
                        ) : hasReviewed ? (
                            <p>You have already reviewed this session.</p>
                        ) : showReviewForm ? (
                            <ReviewForm
                                revieweeName={reviewee?.name}
                                onSubmit={handleReviewSubmit}
                                onCancel={() => setShowReviewForm(false)}
                            />
                        ) : (
                            <button
                                className="session-join-btn"
                                onClick={() => setShowReviewForm(true)}
                                disabled={!reviewee}
                            >
                                <Star size={15} />
                                Leave a Review
                            </button>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}

export default SessionDetails;
