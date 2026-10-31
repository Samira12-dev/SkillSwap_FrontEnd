import { Bell, Check } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { NOTIFICATION_ROUTES } from "../../utils/constants";
import "../../App.css";

function NotificationCard({ notification, onRead }) {
    const navigate = useNavigate();
    const target = NOTIFICATION_ROUTES[notification.type];

    const handleOpen = () => {
        if (!notification.isRead) {
            onRead(notification.id);
        }

        if (target) {
            navigate(target);
        }
    };

    return (
        <div
            className={`notification-card ${
                notification.isRead ? "read" : "unread"
            } ${target ? "clickable" : ""}`}
            onClick={handleOpen}
            onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    handleOpen();
                }
            }}
            role={target ? "button" : undefined}
            tabIndex={target ? 0 : undefined}
        >
            <div className="notification-icon">
                <Bell size={20} />
            </div>

            <div className="notification-content">
                <p>{notification.message}</p>
                <span>{notification.createdAt}</span>
            </div>

            {!notification.isRead && (
                <button
                    className="notification-read-btn"
                    onClick={(event) => {
                        event.stopPropagation();
                        onRead(notification.id);
                    }}
                >
                    <Check size={17} />
                    Mark as read
                </button>
            )}
        </div>
    );
}

export default NotificationCard;
