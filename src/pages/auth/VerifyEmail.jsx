import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { MdSwapHoriz } from "react-icons/md";
import { verifyEmail } from "../../services/authService";
import { getErrorMessage } from "../../utils/format";
import "../../App.css";

function VerifyEmail() {
    const [searchParams] = useSearchParams();
    const token = searchParams.get("token");
    const requested = useRef(false);

    const [status, setStatus] = useState("loading");
    const [message, setMessage] = useState("Verifying your email...");

    useEffect(() => {
        if (requested.current) {
            return;
        }

        requested.current = true;

        if (!token) {
            setStatus("error");
            setMessage("This verification link is missing a token.");
            return;
        }

        verifyEmail(token)
            .then((data) => {
                setStatus("success");
                setMessage(data.message || "Email verified. You can now sign in.");
            })
            .catch((error) => {
                setStatus("error");
                setMessage(
                    getErrorMessage(
                        error,
                        "This verification link is invalid or has expired."
                    )
                );
            });
    }, [token]);

    return (
        <div className="login-page">
            <div className="login-left">
                <div className="login-logo">
                    <div className="login-logo-icon">
                        <MdSwapHoriz />
                    </div>
                    SkillSwap
                </div>

                <div className="login-left-content">
                    <h1>
                        Verify your email.
                        <br />
                        Start swapping skills.
                    </h1>

                    <p>
                        Email verification keeps your account and
                        conversations protected.
                    </p>
                </div>
            </div>

            <div className="login-right">
                <div className="login-form-container">
                    <div className="login-header">
                        <h2>Email verification</h2>
                        <p>{message}</p>
                    </div>

                    {status !== "loading" && (
                        <Link to="/login" className="login-btn">
                            {status === "success" ? "Return to Login" : "Back to Login"}
                        </Link>
                    )}
                </div>
            </div>
        </div>
    );
}

export default VerifyEmail;
