
import { useContext, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
    MdArrowBack,
    MdLocationOn,
    MdStar,
    MdEmail,
    MdSchool,
    MdFlag
} from "react-icons/md";
import { getUserById } from "../services/userService";
import { getUserProfileSkills } from "../services/skillService";
import { getReviewsByUser, getAverageRating } from "../services/reviewService";
import ReviewList from "../components/reviews/ReviewList";
import ReportUserDialog from "../components/reports/ReportUserDialog";
import Avatar from "../components/ui/Avatar";
import { AuthContext } from "../context/AuthContext";
import "../App.css";

function UserProfile() {
    const { userId } = useParams();
    const { user: currentUser } = useContext(AuthContext);

    const [user, setUser] = useState(null);
    const [skills, setSkills] = useState([]);
    const [reviews, setReviews] = useState([]);
    const [averageRating, setAverageRating] = useState(0);
    const [loading, setLoading] = useState(true);
    const [showReportDialog, setShowReportDialog] = useState(false);

    useEffect(() => {
        const loadProfile = async () => {
            try {
                const userData = await getUserById(userId);
                setUser(userData);

                const skillsData = await getUserProfileSkills(userId);
                setSkills(skillsData?.content || []);

                const reviewsData = await getReviewsByUser(userId);
                setReviews(reviewsData?.content || []);

                const average = await getAverageRating(userId);
                setAverageRating(average || 0);
            } catch (error) {
                console.error(error);
                console.error(error.response?.status);
                console.error(error.response?.data);
            } finally {
                setLoading(false);
            }
        };

        loadProfile();
    }, [userId]);

    if (loading) {
        return <div className="user-profile-loading">Loading...</div>;
    }

    if (!user) {
        return (
            <div className="user-profile-empty">
                <p>User not found.</p>
                <Link to="/discover">Back to Discover</Link>
            </div>
        );
    }

    const offeredSkills = skills.filter(
        (skill) => String(skill.type).toUpperCase() === "OFFER"
    );

    const wantedSkills = skills.filter(
        (skill) => String(skill.type).toUpperCase() === "WANTED"
    );

    return (
        <div className="user-profile-page">
            <Link to="/discover" className="back-link">
                <MdArrowBack />
                Back to Discover
            </Link>

            <div className="user-profile-card">
                <div className="user-profile-header">
                    <div className="user-profile-avatar">
                        <Avatar user={user} size="xl" />
                    </div>

                    <div className="user-profile-info">
                        <h2>
                            {user.firstName} {user.lastName}
                        </h2>

                        <p className="user-profile-city">
                            <MdLocationOn />
                            {user.city || "No city"}
                        </p>

                        <div className="user-profile-rating">
                            <MdStar />
                            <span>{averageRating.toFixed(1)} ({reviews.length} reviews)</span>
                        </div>

                        {currentUser?.id &&
                            currentUser.role !== "ADMIN" &&
                            String(currentUser.id) !== String(user.id) && (
                                <button
                                    type="button"
                                    className="report-user-btn"
                                    onClick={() => setShowReportDialog(true)}
                                >
                                    <MdFlag />
                                    Report user
                                </button>
                            )}
                    </div>
                </div>

                <div className="user-profile-section">
                    <h3>About</h3>
                    <p>
                        {user.bio?.trim()
                            ? user.bio
                            : "This user has not added a bio yet."}
                    </p>
                </div>

                <div className="user-profile-section">
                    <h3>Contact & Information</h3>

                    <div className="user-profile-details">
                        {user.email && (
                            <div>
                                <span>Email</span>
                                <p>
                                    <MdEmail />
                                    {user.email}
                                </p>
                            </div>
                        )}

                        <div>
                            <span>Member since</span>
                            <p>
                                <MdSchool />
                                {user.createdAt
                                    ? new Date(user.createdAt).toLocaleDateString()
                                    : "-"}
                            </p>
                        </div>
                    </div>
                </div>

                <div className="user-profile-section">
                    <h3>Skills Offered</h3>

                    {offeredSkills.length === 0 ? (
                        <p>No skills offered.</p>
                    ) : (
                        <div className="profile-skills-list">
                            {offeredSkills.map((skill) => (
                                <div
                                    className="profile-skill-item"
                                    key={skill.id}
                                >
                                    <div>
                                        <span className="profile-skill-name">
                                            {skill.skillName}
                                        </span>

                                        <span className="profile-skill-category">
                                            {skill.category}
                                        </span>
                                    </div>

                                    <span className="profile-skill-level">
                                        {skill.level}
                                    </span>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                <div className="user-profile-section">
                    <h3>Skills Wanted</h3>

                    {wantedSkills.length === 0 ? (
                        <p>No skills wanted.</p>
                    ) : (
                        <div className="profile-skills-list">
                            {wantedSkills.map((skill) => (
                                <div
                                    className="profile-skill-item"
                                    key={skill.id}
                                >
                                    <div>
                                        <span className="profile-skill-name">
                                            {skill.skillName}
                                        </span>

                                        <span className="profile-skill-category">
                                            {skill.category}
                                        </span>
                                    </div>

                                    <span className="profile-skill-level">
                                        {skill.level}
                                    </span>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                <div className="user-profile-section">
                    <h3>Reviews</h3>
                    <ReviewList reviews={reviews} />
                </div>
            </div>

            {showReportDialog && (
                <ReportUserDialog
                    user={user}
                    onClose={() => setShowReportDialog(false)}
                />
            )}
        </div>
    );
}

export default UserProfile;

