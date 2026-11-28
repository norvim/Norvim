require("dotenv").config();

const express = require("express");
const mongoose = require("mongoose");
const Application = require("./models/Application");
const Job = require("./models/Job");
const path = require("path");
const fs = require("fs");
const multer = require("multer");
const transporter = require("./email");
const Employer = require("./models/Employer");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const Applicant = require("./models/Applicant");
const SavedJob = require("./models/SavedJob");
const Notification = require("./models/Notification");
const Activity = require("./models/Activity");
const crypto = require("crypto");
const Admin = require("./models/Admin");
const console = require("console");
const Feedback = require("./models/Feedback");
const WorkerProfile = require("./models/workerProfile");
const ServiceCategory = require("./models/serviceCategory");
const LabourRequest = require("./models/LabourRequest");
const LabourBooking = require("./models/LabourBooking");
const MarketplaceCall = require("./models/MarketplaceCall");
const CancellationReport = require("./models/CancellationReport");
const AccountTransaction = require("./models/AccountTransaction");
const PublicComment = require("./models/PublicComment");
const PremiumSubscription = require("./models/PremiumSubscription");
const PaymentTransaction = require("./models/PaymentTransaction");
const HomepageMedia = require("./models/HomepageMedia");
const Advertisement = require("./models/Advertisement");
const AdvertisementPayment = require("./models/AdvertisementPayment");
const PushSubscription = require("./models/PushSubscription");
const Conversation = require("./models/Conversation");
const Message = require("./models/Message");
const Review = require("./models/Review");
const JobReport = require("./models/JobReport");
const ProblemReport = require("./models/ProblemReport");
const SuspensionAppeal = require("./models/SuspensionAppeal");
const NorvimSetting = require("./models/NorvimSetting");
const AppInstallation = require("./models/AppInstallation");
let webPush = null;
try { webPush = require("web-push"); } catch (_) { console.warn("Web Push is not installed. Run npm install before enabling background push notifications."); }
const { v2: cloudinary } = require("cloudinary");

cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET
});

/*const JWT_SECRET = "your_secret_key";*/
const JWT_SECRET = process.env.JWT_SECRET;


console.log("I AM USING THE CORRECT SERVER.JS");

const app = express();

app.use(express.json({ verify: (req, res, buf) => { req.rawBody = buf.toString(); } }));
app.use(express.urlencoded({ extended: true }));
app.disable("x-powered-by");
app.use((req,res,next)=>{ res.setHeader("X-Content-Type-Options","nosniff"); res.setHeader("Referrer-Policy","strict-origin-when-cross-origin"); next(); });

console.log("NEW SERVER IS RUNNING");

// CV upload setup
const uploadCV = multer({
    storage: multer.memoryStorage(),
    fileFilter: function(req, file, cb) {
        if (file.mimetype === "application/pdf") {
            cb(null, true);
        } else {
            cb(new Error("Only PDF files are allowed."));
        }
    }
});

const uploadLogo = multer({
    storage: multer.memoryStorage(),
    fileFilter: function(req, file, cb) {
        if (
            file.mimetype === "image/jpeg" ||
            file.mimetype === "image/png" ||
            file.mimetype === "image/jpg"
        ) {
            cb(null, true);
        } else {
            cb(new Error("Only JPG, PNG, and JPEG files are allowed."));
        }
    }
});

const uploadHomepageMedia = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 50 * 1024 * 1024 },
    fileFilter: function(req, file, cb) {
        const allowedImages = ["image/jpeg", "image/png", "image/jpg", "image/webp"];
        const allowedVideos = ["video/mp4", "video/webm", "video/quicktime", "video/mov"];
        if (allowedImages.includes(file.mimetype) || allowedVideos.includes(file.mimetype)) {
            cb(null, true);
        } else {
            cb(new Error("Only JPG, PNG, WEBP images and MP4, WEBM, MOV videos are allowed."));
        }
    }
});

const uploadAdvertisementMedia = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 80 * 1024 * 1024 },
    fileFilter: function(req, file, cb) {
        const allowed = ["image/jpeg", "image/png", "image/jpg", "image/webp", "video/mp4", "video/webm", "video/quicktime", "video/mov"];
        if (allowed.includes(file.mimetype)) cb(null, true);
        else cb(new Error("Only JPG, PNG, WEBP images and MP4, WEBM, MOV videos are allowed."));
    }
});

const uploadProfilePhoto = multer({
    storage: multer.memoryStorage(),
    fileFilter: function(req, file, cb) {
        if (
            file.mimetype === "image/jpeg" ||
            file.mimetype === "image/png" ||
            file.mimetype === "image/jpg"
        ) {
            cb(null, true);
        } else {
            cb(new Error("Only JPG, JPEG, and PNG files are allowed."));
        }
    }
});


// Save application
app.post("/apply", verifyApplicant, (req, res, next) => {
    uploadCV.single("cv")(req, res, (err) => {
        if (err) return res.status(400).json({ message: "PDF CV files only. Please upload your CV as a PDF file." });
        next();
    });
}, async (req, res) => {
    console.log("APPLY ROUTE HIT");

    try {

        let cvUrl = null;

if (req.file) {
    const result = await new Promise((resolve, reject) => {
        const uploadStream = cloudinary.uploader.upload_stream(
            {
                folder: "norvim/cvs",
                resource_type: "image",
                format: "pdf"
            },
            (error, result) => {
                if (error) {
                    reject(error);
                } else {
                    resolve(result);
                }
            }
        );

        uploadStream.end(req.file.buffer);
    });

    cvUrl = result.secure_url;
}

        const application = new Application({
            name: req.body.name,
            email: req.body.email,
            phone: req.body.phone,
            job: req.body.job,
            jobTitle: req.body.jobTitle,
            cv: cvUrl,
            applicantId: req.applicantId,
            jobId: req.body.jobId,
        });

        await application.save();
        try {
            const appliedJob = await Job.findById(application.job || application.jobId).select("title employerId");
            if (appliedJob?.employerId) await notifyRecipient(appliedJob.employerId, "employer", `${application.name} applied for ${application.jobTitle}.`, { title: "New job application", url: "/employer-dashboard.html", dedupeKey: `application-${application._id}-created` });
            if (application.applicantId) await notifyApplicant(application.applicantId, `Your application for ${application.jobTitle} was submitted successfully.`, { title: "Application received", dedupeKey: `application-${application._id}-received` });
        } catch (notificationError) { console.error("Application notification dispatch failed:", notificationError.message); }

        await Activity.create({
            message: `${application.name} applied for ${application.jobTitle}.`,
            kind: "general"
        });

       await transporter({
    to: "pmax53725@gmail.com",
    subject: "New Job Application",
    html: `
        <p>A new application has been received.</p>

        <p><strong>Name:</strong> ${application.name}</p>
        <p><strong>Email:</strong> ${application.email}</p>
        <p><strong>Phone:</strong> ${application.phone}</p>
        <p><strong>Job:</strong> ${application.jobTitle}</p>
    `
});


  await transporter({
    to: application.email,
    subject: "Application Received",
    html: `
        <p>Dear ${application.name},</p>

        <p>Thank you for applying for the <strong>${application.jobTitle}</strong> position.</p>

        <p>We have successfully received your application and CV.</p>

        <p>Our recruitment team will review your application and contact you if you are shortlisted.</p>

        <p>Best regards,<br>
        Norvim</p>
    `
});


        console.log("APPLICATION SAVED");
        console.log(application);

        res.json({
            message: "Application submitted successfully!"
        });

    } catch (error) {
        console.error(error);

        res.status(400).json({
            message: error.message || "Failed to save application."
        });
    }
});


// Get applications for the logged-in employer
app.get("/api/applications", employerAuth, async (req, res) => {

    try {

        // Find jobs belonging to this employer
        const employerJobs = await Job.find({
            employerId: req.employer.employerId
        }).select("_id");

        const jobIds = employerJobs.map(job => job._id);

        // Find applications for those jobs
        const applications = await Application.find({
            jobId: { $in: jobIds }
        }).populate("applicantId");

        res.json(applications);

    } catch (error) {

        console.error(error);

        res.status(500).json({
            message: "Failed to fetch applications."
        });

    }

});


// Update application status
app.put("/api/applications/:id", employerAuth, async (req, res) => {

    console.log("=== STATUS UPDATE ROUTE REACHED ===");

    try {

        const application = await Application.findById(
            req.params.id
        ).populate("applicantId");

        if (!application) {
            return res.status(404).json({
                message: "Application not found"
            });
        }

        // Make sure this application belongs to a job
        // posted by the logged-in employer
        const job = await Job.findOne({
            _id: application.jobId,
            employerId: req.employer.employerId
        });

        if (!job) {
            return res.status(403).json({
                message: "You do not have permission to update this application."
            });
        }

        // Update status
        application.status = req.body.status;

        await application.save();

        console.log("Status saved:", application.status);

        // Create notification for applicant
        if (application.applicantId) {

            try {

                const statusMessage = `Your application for ${application.jobTitle} has been ${application.status}.`;
                const notification = await Notification.create({ applicantId: application.applicantId._id, message: statusMessage });
                await sendPushToApplicant(application.applicantId._id, statusMessage, { title: "Application status updated", url: "/applicant-dashboard.html", tag: `application-status-${application._id}-${application.status}` });
                console.log("Notification created:", notification);

            } catch (notificationError) {

                console.log("NOTIFICATION CREATION ERROR:");
                console.log(notificationError.message);

            }

        }

        // Shortlisted email
        if (application.status === "Shortlisted") {

            try {

                await transporter({
    to: application.email,
    subject: "Congratulations! You have been Shortlisted",
    html: `
        <p>Dear ${application.name},</p>

        <p><strong>Congratulations!</strong></p>

        <p>
            We are pleased to inform you that you have been shortlisted
            for the <strong>${application.jobTitle}</strong> position.
        </p>

        <p>
            Our recruitment team will contact you soon with the next steps.
        </p>

        <p>Best regards,<br>
        Norvim</p>
    `
});

                console.log("Shortlisted email sent successfully");

            } catch (emailError) {

                console.log("SHORTLISTED EMAIL ERROR:");
                console.log(emailError);

            }

        }

        // Rejected email
        if (application.status === "Rejected") {

            try {

                await transporter({
    to: application.email,
    subject: "Update on your job application",
    html: `
        <p>Dear ${application.name},</p>

        <p>
            Thank you for taking the time to apply for the
            <strong>${application.jobTitle}</strong> position.
        </p>

        <p>
            After careful consideration, we regret to inform you that
            you have not been selected for this role.
        </p>

        <p>
            We appreciate your interest in our company and encourage you
            to apply for future opportunities.
        </p>

        <p>We wish you all the best.</p>

        <p>Norvim</p>
    `
});

            } catch (emailError) {

                console.log("REJECTED EMAIL ERROR:");
                console.log(emailError);

            }

        }

        res.json(application);

    } catch (error) {

        console.error(error);

        res.status(500).json({
            message: "Failed to update status"
        });

    }

});


// Delete application
app.delete("/api/admin/applications/:id", adminAuth, async (req, res) => {

    try {

        const application = await Application.findById(req.params.id);

        if (!application) {

            return res.status(404).json({
                message: "Application not found"
            });

        }

        await Application.findByIdAndDelete(req.params.id);

        res.json({
            message: "Application deleted successfully"
        });

    } catch (error) {

        console.error(error);

        res.status(500).json({
            message: "Failed to delete application"
        });

    }

});
async function employerAuth(req, res, next) {

    const token = req.headers.authorization;

    if (!token) {
        return res.status(401).json({
            message: "No token provided"
        });
    }

    try {

        const decoded = jwt.verify(
            token.replace("Bearer ", ""),
            JWT_SECRET
        );

        if (decoded.role !== "employer" || !decoded.employerId) {
            return res.status(403).json({ message: "This login session is not an employer account." });
        }

        const employer = await Employer.findById(decoded.employerId);

        if (!employer) {
            return res.status(401).json({
                message: "Employer account not found"
            });
        }

        // Check email verification
        if (!employer.isVerified) {
            return res.status(403).json({
                message: "Please verify your email before accessing your employer account."
            });
        }

        // Check account suspension
        if (employer.status === "Suspended") {

            return res.status(403).json({
                message: "Your account has been suspended by the administrator."
            });

        }

        req.employer = decoded;

        next();

    } catch (error) {

        res.status(401).json({
            message: "Invalid token"
        });

    }

}
async function adminAuth(req, res, next) {

    try {

        const token = req.headers.authorization?.split(" ")[1];


        if (!token) {

            return res.status(401).json({
                message: "No admin token"
            });

        }


        const decoded = jwt.verify(
            token,
            JWT_SECRET
        );

     console.log("ADMIN AUTH TOKEN VERIFIED");
     console.log("ADMIN DECODED:", decoded);
     console.log("ADMIN ROLE:", decoded.role);


        if (decoded.role !== "admin" || !decoded.adminId) {
            return res.status(403).json({ message: "Access denied" });
        }

        // Reject sessions issued before an administrator changed their password.
        const adminRecord = await Admin.findById(decoded.adminId).select("passwordChangedAt").lean();
        if (!adminRecord) return res.status(401).json({ message: "Admin account no longer exists." });
        if (adminRecord.passwordChangedAt && decoded.iat * 1000 < new Date(adminRecord.passwordChangedAt).getTime()) {
            return res.status(401).json({ message: "Your admin session has been revoked. Please sign in again." });
        }

        req.admin = decoded;
        next();


    } catch (error) {

        res.status(401).json({
            message: "Invalid admin token"
        });

    }

}

/*async function adminAuth(req, res, next) {

    try {

        console.log("Authorization Header:", req.headers.authorization);

        const token = req.headers.authorization?.split(" ")[1];

        console.log("Extracted Token:", token);

        const decoded = jwt.verify(token, JWT_SECRET);

        console.log("Decoded Token:", decoded);

        req.admin = decoded;

        next();

    } catch (error) {

        console.log("Admin Auth Error:", error.message);

        return res.status(401).json({
            message: "Invalid admin token"
        });

    }

}
*/


// Employer job-posting plan: first 15 lifetime posts are free; afterwards a
// KSh 1,000 subscription unlocks posting for 30 days. Payment activation is
// idempotent and runs from wallet checkout, payment verification and webhooks.
async function activateEmployerJobPostingFromPayment(payment) {
  if (!payment || payment.type !== "premium" || payment.metadata?.purpose !== "employer_job_posting" || payment.status !== "success" || payment.metadata?.activatedAt) return;
  const employer = await Employer.findById(payment.employerId); if (!employer) return;
  const alreadyApplied = await PaymentTransaction.findOne({ employerId: employer._id, type: "premium", "metadata.purpose": "employer_job_posting", "metadata.activatedReference": payment.reference, _id: { $ne: payment._id } }).lean();
  const current = employer.jobPostingPaidUntil && employer.jobPostingPaidUntil > new Date() ? employer.jobPostingPaidUntil : new Date();
  employer.jobPostingPaidUntil = new Date(current.getTime() + 30 * 24 * 60 * 60 * 1000); await employer.save();
  payment.metadata = { ...(payment.metadata || {}), activatedAt: new Date().toISOString() }; await payment.save();
  await upsertPaymentActivity(payment, `Employer job-posting plan activated: KSh 1,000 for 30 days · ${employer.companyName}.`);
  await Activity.create({ message: `Employer job-posting subscription paid: KSh 1,000 · ${employer.companyName}.`, kind: "payment", reference: payment.reference });
}

app.get("/api/employer/job-posting/plan", employerAuth, async (req, res) => {
  try { const employer = await Employer.findById(req.employer.employerId).select("jobPostingPaidUntil balance companyName jobPostsCreated").lean(); if (!employer) return res.status(404).json({ message: "Employer account not found." }); const liveJobCount = await Job.countDocuments({ employerId: req.employer.employerId }); const count = Math.max(Number(employer.jobPostsCreated || 0), liveJobCount); if (count > Number(employer.jobPostsCreated || 0)) await Employer.updateOne({ _id: req.employer.employerId }, { $max: { jobPostsCreated: count } }); const active = !!(employer.jobPostingPaidUntil && new Date(employer.jobPostingPaidUntil) > new Date()); res.json({ freeLimit: 15, jobsPosted: count, freeRemaining: Math.max(0,15-count), paidUntil: employer.jobPostingPaidUntil, subscriptionActive: active, needsSubscription: count >= 15 && !active, monthlyPrice: 1000, walletBalance: Number(employer.balance || 0) }); } catch (e) { res.status(500).json({ message: "Unable to load job-posting plan." }); }
});

app.post("/api/employer/job-posting/subscribe", employerAuth, async (req, res) => {
  try {
    const employer = await Employer.findById(req.employer.employerId); if (!employer) return res.status(404).json({ message: "Employer account not found." });
    const count = Math.max(Number(employer.jobPostsCreated || 0), await Job.countDocuments({ employerId: employer._id })); if (count < 15) return res.status(409).json({ message: `Your first 15 job posts are free. You have ${15-count} free post(s) remaining.` });
    if (employer.jobPostingPaidUntil && employer.jobPostingPaidUntil > new Date()) return res.status(409).json({ message: `Your plan is active until ${employer.jobPostingPaidUntil.toLocaleDateString()}.` });
    const reference = `norvim-employer-job-plan-${Date.now()}-${crypto.randomBytes(5).toString("hex")}`.toLowerCase();
    const mode = String(req.body.paymentMode || "mpesa").toLowerCase();
    if (mode === "wallet") {
      const updated = await debitEmployerWallet(employer._id, 1000, "Employer job-posting subscription · 30 days", reference);
      const payment = await PaymentTransaction.create({ employerId: employer._id, type: "premium", product: "jobs", amount: 1000, reference, status: "success", metadata: { purpose: "employer_job_posting", paymentMode: "wallet" } });
      await activateEmployerJobPostingFromPayment(payment);
      return res.json({ message: "KSh 1,000 paid from your Norvim wallet. Job posting is unlocked for 30 days.", status: "success", paidUntil: updated.jobPostingPaidUntil });
    }
    if (!paystackConfigured()) return res.status(503).json({ message: "M-PESA payment is not configured yet. Top up your Norvim wallet or contact Norvim support." });
    const phone = normalizeKenyanPhone(req.body.phone || employer.phone); if (!/^\+2547\d{8}$/.test(phone)) return res.status(400).json({ message: "Add a valid Kenyan M-PESA number to your employer profile." });
    const payment = await PaymentTransaction.create({ employerId: employer._id, type: "premium", product: "jobs", amount: 1000, reference, metadata: { purpose: "employer_job_posting", phone, paymentMode: "mpesa" } });
    const charge = await (await createMpesaCharge({ email: employer.email, amount: 1000, phone, reference, metadata: { norvimType: "premium", purpose: "employer_job_posting", employerId: String(employer._id) } })).charge;
    payment.providerResponse = charge.data || charge; await payment.save();
    await upsertPaymentActivity(payment, `Employer job-posting subscription payment started: KSh 1,000 · ${employer.companyName}.`);
    res.json({ message: charge.data?.display_text || `Complete the KSh 1,000 M-PESA prompt on ${phone}.`, reference, status: charge.data?.status || "pending", amount: 1000, phone });
  } catch (e) { res.status(400).json({ message: e.message || "Unable to start job-posting subscription payment." }); }
});

app.get("/api/employer/job-posting/verify/:reference", employerAuth, async (req, res) => {
  try { const payment = await PaymentTransaction.findOne({ reference: req.params.reference, employerId: req.employer.employerId, type: "premium", "metadata.purpose": "employer_job_posting" }); if (!payment) return res.status(404).json({ message: "Subscription payment not found." });
    if (paystackConfigured() && payment.status === "pending") { try { const result = await paystackRequest(`/transaction/verify/${encodeURIComponent(payment.reference)}`); if (result.data?.status === "success") { payment.status = "success"; payment.providerResponse = result.data; await payment.save(); await activateEmployerJobPostingFromPayment(payment); } else if (["failed","reversed"].includes(String(result.data?.status || "").toLowerCase())) { payment.status = "failed"; payment.providerResponse = result.data; await payment.save(); } } catch (_) {} }
    const fresh = await PaymentTransaction.findById(payment._id).lean(); const employer = await Employer.findById(req.employer.employerId).select("jobPostingPaidUntil").lean(); res.json({ reference: fresh.reference, status: fresh.status, amount: fresh.amount, paidUntil: employer?.jobPostingPaidUntil || null });
  } catch (e) { res.status(500).json({ message: "Unable to verify subscription payment." }); }
});

// Create a new job
app.post("/api/jobs", employerAuth, uploadLogo.single("logo"), async (req, res) => {
    try {
        const employerRecord = await Employer.findById(req.employer.employerId).select("jobPostingPaidUntil companyName jobPostsCreated");
        if (!employerRecord) return res.status(404).json({ success: false, message: "Employer account not found." });
        const existingJobCount = Math.max(Number(employerRecord.jobPostsCreated || 0), await Job.countDocuments({ employerId: employerRecord._id }));
        const subscriptionActive = employerRecord.jobPostingPaidUntil && employerRecord.jobPostingPaidUntil > new Date();
        if (existingJobCount >= 15 && !subscriptionActive) return res.status(402).json({ success: false, code: "JOB_POSTING_SUBSCRIPTION_REQUIRED", message: "Your first 15 job posts are free. Pay KSh 1,000 for 30 days to continue posting.", freeLimit: 15, jobsPosted: existingJobCount, monthlyPrice: 1000 });

        let logoUrl = null;

        if (req.file) {
            const result = await new Promise((resolve, reject) => {
                const uploadStream = cloudinary.uploader.upload_stream(
                    {
                        folder: "norvim/logos",
                        resource_type: "image"
                    },
                    (error, result) => {
                        if (error) {
                            reject(error);
                        } else {
                            resolve(result);
                        }
                    }
                );

                uploadStream.end(req.file.buffer);
            });

            logoUrl = result.secure_url;
        }

        const jobTextForSafety = `${req.body.title || ""} ${req.body.description || ""}`.toLowerCase();
        const suspiciousPaymentLanguage = /\b(registration fee|application fee|pay to apply|pay before interview|interview fee|training fee|processing fee|send money to|mpesa fee|m-pesa fee)\b/i.test(jobTextForSafety);
        const job = new Job({
            title: req.body.title,
            company: req.body.company,
            category: req.body.category,
            location: req.body.location,
            salary: req.body.salary,
            description: req.body.description,
            status: suspiciousPaymentLanguage ? "Under Review" : "Active",
            logo: logoUrl,
            employerId: req.employer.employerId
        });

        await job.save();
        await Employer.updateOne({ _id: employerRecord._id }, { $inc: { jobPostsCreated: 1 } });

        if (suspiciousPaymentLanguage) {
            await Activity.create({ message: `Job “${job.title}” was automatically flagged for admin review because its wording may request applicant payments.`, kind: "general" });
            return res.json({ success: true, message: "Your job was received and placed under admin review because its wording may suggest an applicant fee. It will not appear publicly until reviewed." });
        }
        const applicants = await Applicant.find({}, "_id");

        const notifications = applicants.map(applicant => ({
            applicantId: applicant._id,
            message: `📢 New job posted: ${job.title} at ${job.company}.`
        }));

        await Notification.insertMany(notifications);
        // Send operating-system notifications to applicants who enabled background push.
        // The database notification remains available even if push is not configured.
        await Promise.all(applicants.map(applicant => sendPushToApplicant(
            applicant._id,
            `New job posted: ${job.title} at ${job.company}.`,
            { title: "New Norvim job", url: "/index.html", tag: `norvim-job-${job._id}` }
        )));

        // Create the admin activity BEFORE sending the response. Anything after
        // res.json() is unreachable, which previously caused job-posted
        // notifications to disappear from the Admin dashboard.
        await Activity.create({
            message: `${job.company} posted a new job: ${job.title}.`,
            kind: "general"
        });

        res.json({
            success: true,
            message: "Job posted successfully"
        });

    } catch (error) {
        console.error(error);

        res.status(500).json({
            success: false,
            message: "Failed to post job"
        });
    }
});


// Get all jobs
app.get("/api/jobs", async (req, res) => {

    try {

        const page = parseInt(req.query.page) || 1;

        const limit = 10;

        const skip = (page - 1) * limit;

       const activeFilter = {
    $or: [
        { status: "Active" },
        { status: { $exists: false } }
    ]
};

const totalJobs = await Job.countDocuments(activeFilter);

const jobs = await Job.find(activeFilter)
    .populate(
        "employerId",
        "companyName logo companyDescription industry website companySize foundedYear location"
    )
    .skip(skip)
    .limit(limit);

        res.json({

            jobs,

            currentPage: page,

            totalPages: Math.ceil(totalJobs / limit)

        });

    } catch (error) {

        console.error(error);

        res.status(500).json({
            message: "Failed to load jobs"
        });

    }

});

// Dashboard statistics
app.get("/api/dashboard/stats", async (req, res) => {
    try {

        const totalJobs = await Job.countDocuments();
const totalApplications = await Application.countDocuments();
const totalApplicants = await Applicant.countDocuments();
const totalEmployers = await Employer.countDocuments();

res.json({
    totalJobs,
    totalApplications,
    totalApplicants,
    totalEmployers
});

    } catch (error) {

        console.error(error);

        res.status(500).json({
            message: "Failed to load dashboard statistics"
        });

    }
});

// Get single job
app.get("/api/jobs/:id", async (req, res) => {

    try {

        const job = await Job.findById(req.params.id);

        if (!job) {
            return res.status(404).json({
                message: "Job not found"
            });
        }

        res.json(job);

    } catch (error) {

        console.error(error);

        res.status(500).json({
            message: "Failed to load job"
        });

    }

});
/*
app.get("/api/jobs/:id", async (req, res) => {
    try {
        const job = await Job.findById(req.params.id);

        if (!job) {
            return res.status(404).json({
                message: "Job not found"
            });
        }

        res.json(job);

    } catch (error) {
        res.status(500).json({
            message: "Failed to load job"
        });
    }
});*/

// Get company profile and its jobs
app.get("/api/company/:id", async (req, res) => {

    try {

        const company = await Employer.findById(req.params.id);

        if (!company) {
            return res.status(404).json({
                message: "Company not found"
            });
        }

        const jobs = await Job.find({
            employerId: req.params.id,
            $or: [
                { status: "Active" },
                { status: { $exists: false } }
            ]
        });

        res.json({
            company,
            jobs
        });

    } catch (error) {

        console.error(error);

        res.status(500).json({
            message: "Failed to load company profile"
        });

    }

});

//delete job
app.delete("/api/jobs/:id", employerAuth, async (req, res) => {

    try {

        const job = await Job.findOne({
            _id: req.params.id,
            employerId: req.employer.employerId
        });

        if (!job) {

            return res.status(404).json({
                success: false,
                message: "Job not found or you don't have permission to delete it."
            });

        }

        // Persist the historical post count BEFORE deletion so a deleted post never restores a free slot.
        const postedCountBeforeDelete = await Job.countDocuments({ employerId: req.employer.employerId });
        await Employer.updateOne({ _id: req.employer.employerId }, { $max: { jobPostsCreated: postedCountBeforeDelete } });
        await Job.findByIdAndDelete(req.params.id);

        res.json({
            success: true,
            message: "Job deleted successfully. Your free-post count is unchanged."
        });

    } catch (error) {

        console.error(error);

        res.status(500).json({
            success: false,
            message: "Failed to delete job"
        });

    }

});


// Admin delete job
app.delete("/api/admin/jobs/:id", adminAuth, async (req, res) => {

    try {

        const jobToDelete = await Job.findById(req.params.id).select("employerId").lean();
        if (jobToDelete?.employerId) {
            const postedCountBeforeDelete = await Job.countDocuments({ employerId: jobToDelete.employerId });
            await Employer.updateOne({ _id: jobToDelete.employerId }, { $max: { jobPostsCreated: postedCountBeforeDelete } });
        }
        await Job.findByIdAndDelete(req.params.id);

        res.json({
            success: true,
            message: "Job deleted successfully. The employer's free-post count is unchanged."
        });

    } catch (error) {

        console.error(error);

        res.status(500).json({
            success: false,
            message: "Failed to delete job"
        });

    }

});

// Admin update job
app.put("/api/admin/jobs/:id", adminAuth, async (req, res) => {

    try {

        const job = await Job.findByIdAndUpdate(
            req.params.id,
            {
                title: req.body.title,
                company: req.body.company,
                location: req.body.location,
                salary: req.body.salary,
                description: req.body.description
            },
            {
                new: true
            }
        );

        res.json({
            success: true,
            job
        });

    } catch (error) {

        console.error(error);

        res.status(500).json({
            success: false,
            message: "Failed to update job"
        });

    }

});

app.get("/api/admin/applicants", adminAuth, async (req, res) => {

    try {

        const applicants = await Applicant.find().select("-password");

        res.json(applicants);

    } catch (error) {

        console.error(error);

        res.status(500).json({
            message: "Failed to load applicants"
        });

    }

});

// Admin applicant moderation: only unverified accounts may be deleted from this panel.
// Admin-triggered verification reminders for all unverified applicant and employer accounts.
app.post("/api/admin/verification-reminders", adminAuth, async (req, res) => {
  try {
    const [applicants, employers] = await Promise.all([
      Applicant.find({ isVerified: { $ne: true } }).select("name email isVerified" ).lean(),
      Employer.find({ isVerified: { $ne: true } }).select("companyName email isVerified").lean()
    ]);
    const recipients = [
      ...applicants.map(a => ({ email: a.email, name: a.name || "there", role: "applicant" })),
      ...employers.map(e => ({ email: e.email, name: e.companyName || "there", role: "employer" }))
    ].filter(r => r.email && /.+@.+\..+/.test(r.email));
    if (!recipients.length) return res.json({ message: "There are no unverified accounts to remind.", total: 0, sent: 0, failed: 0 });
    const base = String(process.env.APP_BASE_URL || "https://norvim.com").replace(/\/$/, "");
    let sent = 0; const failed = [];
    // Sequential delivery avoids bursting the provider; this route only sends when an admin explicitly confirms.
    for (const recipient of recipients) {
      try {
        await transporter({
          to: recipient.email,
          subject: "Complete your Norvim registration — verify your email",
          html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#17243b;line-height:1.6"><h2 style="color:#087f8c">Finish setting up your Norvim account</h2><p>Hello ${String(recipient.name).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))},</p><p>Your ${recipient.role === "employer" ? "employer" : "applicant/worker"} registration is not complete because your email address has not been verified yet.</p><p>To finish registration, open Norvim and request a fresh verification code if your previous code has expired.</p><p><a href="${base}/${recipient.role === "employer" ? "employer-verify.html" : "verify.html"}" style="display:inline-block;background:#087f8c;color:#fff;text-decoration:none;padding:12px 18px;border-radius:8px;font-weight:bold">Verify my email</a></p><p>If you have already verified your account, you can ignore this reminder.</p><p>— Norvim Team</p></div>`
        });
        sent++;
      } catch (e) { failed.push({ email: recipient.email, reason: e.message || "Email delivery failed" }); }
    }
    await Activity.create({ message: `Admin sent verification reminders: ${sent} sent, ${failed.length} failed, ${recipients.length} unverified accounts found.`, kind: "general" });
    res.json({ message: `Verification reminder run complete: ${sent} email(s) accepted, ${failed.length} failed.`, total: recipients.length, sent, failed: failed.length, failures: failed.slice(0, 10) });
  } catch (error) {
    console.error("Verification reminder run failed:", error.message);
    res.status(500).json({ message: "Could not send verification reminders. Check email configuration and try again." });
  }
});

app.delete("/api/admin/applicants/:id", adminAuth, async (req, res) => {
    try {
        const applicant = await Applicant.findById(req.params.id);
        if (!applicant) return res.status(404).json({ message: "Applicant account not found." });
        if (applicant.isVerified) return res.status(400).json({ message: "Verified accounts cannot be deleted from the unverified accounts panel." });
        await Applicant.deleteOne({ _id: applicant._id, isVerified: false });
        await Activity.create({ message: `Unverified applicant account ${applicant.email} was deleted by an administrator.`, kind: "general" });
        res.json({ message: "Unverified applicant account deleted." });
    } catch (error) {
        res.status(400).json({ message: "Failed to delete unverified applicant account." });
    }
});

app.put("/api/admin/applicants/:id/suspension", adminAuth, async (req, res) => {
    try {
        const applicant = await Applicant.findById(req.params.id);
        if (!applicant) return res.status(404).json({ message: "Applicant account not found." });
        if (!applicant.isVerified) return res.status(400).json({ message: "Only verified accounts can be suspended from this panel." });
        const isSuspended = req.body.isSuspended === true;
        const reason = String(req.body.reason || "").trim();
        if (isSuspended && reason.length < 5) return res.status(400).json({ message: "Enter a clear suspension reason (at least 5 characters)." });
        applicant.isSuspended = isSuspended;
        applicant.suspensionReason = isSuspended ? reason.slice(0, 1200) : "";
        await applicant.save();
        if (!isSuspended) await SuspensionAppeal.updateMany({ accountType: "applicant", accountId: applicant._id, status: "pending" }, { $set: { status: "approved", adminResponse: "Account restored by an administrator.", reviewedAt: new Date() } });
        try { await Activity.create({ message: `Applicant ${applicant.email} was ${isSuspended ? "suspended" : "reactivated"} by an administrator.`, kind: "general" }); }
        catch (activityError) { console.warn("Applicant suspension activity log failed:", activityError.message); }
        try { await notifyApplicant(applicant._id, isSuspended ? `Your Norvim account has been suspended. Reason: ${reason}. If you believe this is a mistake, log in and request a suspension review.` : "Your Norvim account suspension has been lifted."); }
        catch (notificationError) { console.warn("Applicant suspension notice could not be delivered:", notificationError.message); }
        res.json({ success: true, message: isSuspended ? "Applicant suspended with reason." : "Applicant reactivated.", applicant: { _id: applicant._id, isVerified: applicant.isVerified, isSuspended: applicant.isSuspended } });
    } catch (error) {
        console.error("Applicant suspension update failed:", error);
        res.status(500).json({ message: error.message || "Failed to update applicant suspension." });
    }
});

// Get all applications for admin
app.get("/api/admin/applications", adminAuth, async (req, res) => {

    try {

        const applications = await Application.find()
            .populate("applicantId")
            .populate("jobId");

        res.json(applications);

    } catch (error) {

        console.error(error);

        res.status(500).json({
            message: "Failed to load applications"
        });

    }

});

// Admin update application status
app.put("/api/admin/applications/:id", adminAuth, async (req, res) => {

    try {

        const application = await Application.findById(
            req.params.id
        ).populate("applicantId");

        if (!application) {

            return res.status(404).json({
                message: "Application not found"
            });

        }

        application.status = req.body.status;

        await application.save();

        // Create notification for applicant
        if (application.applicantId) {

            const statusMessage = `Your application for ${application.jobTitle} has been ${application.status}.`;
            await Notification.create({ applicantId: application.applicantId._id, message: statusMessage });
            await sendPushToApplicant(application.applicantId._id, statusMessage, { title: "Application status updated", url: "/applicant-dashboard.html", tag: `application-status-${application._id}-${application.status}` });

        }

        // Shortlisted email
        if (application.status === "Shortlisted") {

            try {

                await transporter({
    to: application.email,
    subject: "Congratulations! You have been Shortlisted",
    html: `
        <p>Dear ${application.name},</p>

        <p><strong>Congratulations!</strong></p>

        <p>
            We are pleased to inform you that you have been shortlisted
            for the <strong>${application.jobTitle}</strong> position.
        </p>

        <p>
            Our recruitment team will contact you soon with the next steps.
        </p>

        <p>Best regards,<br>
        Norvim</p>
    `
});
            } catch (emailError) {

                console.log("SHORTLISTED EMAIL ERROR:", emailError);

            }

        }

        // Rejected email
        if (application.status === "Rejected") {

            try {

               await transporter({
    to: application.email,
    subject: "Update on your job application",
    html: `
        <p>Dear ${application.name},</p>

        <p>
            Thank you for taking the time to apply for the
            <strong>${application.jobTitle}</strong> position.
        </p>

        <p>
            After careful consideration, we regret to inform you that
            you have not been selected for this role.
        </p>

        <p>
            We appreciate your interest in our company and encourage you
            to apply for future opportunities.
        </p>

        <p>We wish you all the best.</p>

        <p>Norvim</p>
    `
});
            } catch (emailError) {

                console.log("REJECTED EMAIL ERROR:", emailError);

            }

        }

        res.json(application);

    } catch (error) {

        console.error(error);

        res.status(500).json({
            message: "Failed to update application"
        });

    }

});


app.get("/api/admin/employers", adminAuth, async (req, res) => {

    try {

        const employers = await Employer.find().select("-password");

        // 👇 Put the new block here
        const employersWithJobs = await Promise.all(

            employers.map(async (employer) => {

                const jobsPosted = await Job.countDocuments({
                    employerId: employer._id
                });

                const activeJobs = await Job.countDocuments({
                    employerId: employer._id,
                    status: "Active"
                });

                const closedJobs = await Job.countDocuments({
                    employerId: employer._id,
                    status: "Closed"
                });

                return {
                    ...employer.toObject(),
                    jobsPosted,
                    activeJobs,
                    closedJobs
                };

            })

        );

        res.json(employersWithJobs);

    } catch (error) {

        console.error(error);

        res.status(500).json({
            message: "Failed to load employers"
        });

    }

});

app.delete("/api/admin/employers/:id", adminAuth, async (req, res) => {
    try {
        const employer = await Employer.findById(req.params.id);
        if (!employer) return res.status(404).json({ message: "Employer not found." });
        if (employer.isVerified === true) return res.status(403).json({ message: "Verified employers cannot be deleted from this control. Suspend the account instead." });
        const deleted = await Employer.deleteOne({ _id: employer._id, isVerified: { $ne: true } });
        if (!deleted.deletedCount) return res.status(409).json({ message: "This employer is now verified and was not deleted." });
        res.json({ message: "Unverified employer account deleted." });
    } catch (error) {
        res.status(400).json({ message: error.message || "Failed to delete unverified employer." });
    }
});

app.put("/api/admin/employers/:id/status", adminAuth, async (req, res) => {

    try {

        const employer = await Employer.findById(req.params.id);

        if (!employer) {
            return res.status(404).json({
                message: "Employer not found"
            });
        }

        const suspend = req.body.isSuspended === undefined ? employer.status !== "Suspended" : req.body.isSuspended === true;
        const reason = String(req.body.reason || "").trim();
        if (suspend && reason.length < 5) return res.status(400).json({ message: "Enter a clear suspension reason (at least 5 characters)." });
        employer.status = suspend ? "Suspended" : "Active";
        employer.suspensionReason = suspend ? reason.slice(0, 1200) : "";
        await employer.save();
        if (!suspend) await SuspensionAppeal.updateMany({ accountType: "employer", accountId: employer._id, status: "pending" }, { $set: { status: "approved", adminResponse: "Account restored by an administrator.", reviewedAt: new Date() } });
        try {
            await notifyRecipient(employer._id, "employer", suspend ? `Your Norvim employer account has been suspended. Reason: ${reason}. You may request a review if you believe this is a mistake.` : "Your Norvim employer account suspension has been lifted.", { title: "Account status update", url: "/employer-dashboard.html", dedupeKey: `employer-status-${employer._id}-${employer.status}-${Date.now()}` });
        } catch (notificationError) { console.warn("Employer suspension notice could not be delivered:", notificationError.message); }

        res.json({ success: true, message: `Employer ${employer.status} successfully`, employer: { _id: employer._id, status: employer.status, suspensionReason: employer.suspensionReason } });

    } catch (error) {

        console.error(error);

        res.status(500).json({
            message: error.message
        });

    }

});

app.get("/api/admin/activities", adminAuth, async (req, res) => {

    try {

        const activityFilter = {};
        if (["general", "payment"].includes(String(req.query.kind || ""))) activityFilter.kind = String(req.query.kind);
        const activities = await Activity.find(activityFilter)
            .sort({ createdAt: -1 })
            .limit(500);

        res.json(activities);

    } catch (error) {

        console.error(error);

        res.status(500).json({
            message: error.message
        });

    }

});

app.put("/api/admin/activities/:id", adminAuth, async (req, res) => {

    try {

        await Activity.findByIdAndUpdate(
            req.params.id,
            { read: true }
        );

        res.json({
            message: "Activity marked as read"
        });

    } catch (error) {

        console.error(error);

        res.status(500).json({
            message: error.message
        });

    }

});

app.put("/api/admin/activities/read-all", adminAuth, async (req, res) => {

    try {

        await Activity.updateMany(
            { read: false },
            { read: true }
        );

        res.json({
            message: "All activities marked as read"
        });

    } catch (error) {

        console.error(error);

        res.status(500).json({
            message: error.message
        });

    }

});

app.delete("/api/admin/activities/:id", adminAuth, async (req, res) => {

    try {

        await Activity.findByIdAndDelete(req.params.id);

        res.json({
            message: "Activity deleted"
        });

    } catch (error) {

        console.error(error);

        res.status(500).json({
            message: error.message
        });

    }

});

app.delete("/api/admin/activities", adminAuth, async (req, res) => {

    try {

        await Activity.deleteMany({});

        res.json({
            message: "All activities deleted"
        });

    } catch (error) {

        console.error(error);

        res.status(500).json({
            message: error.message
        });

    }

});



// Admin browser session cookie protects dashboard HTML from direct unauthenticated URL access.
function readCookie(req, name) {
    const raw = req.headers.cookie || "";
    const item = raw.split(";").map(v => v.trim()).find(v => v.startsWith(name + "="));
    return item ? decodeURIComponent(item.slice(name.length + 1)) : "";
}
function adminPageAuth(req, res, next) {
    try {
        const token = readCookie(req, "norvim_admin_session");
        if (!token) return res.redirect(302, "/norvim-control");
        const decoded = jwt.verify(token, JWT_SECRET);
        if (decoded.role !== "admin" || !decoded.adminId) return res.redirect(302, "/norvim-control");
        req.adminPageSession = decoded;
        res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
        res.setHeader("Pragma", "no-cache");
        res.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive");
        next();
    } catch (_) {
        res.clearCookie("norvim_admin_session", { path: "/", sameSite: "strict", secure: process.env.NODE_ENV === "production" });
        return res.redirect(302, "/norvim-control");
    }
}
const adminHtmlFiles = ["admin.html", "admin-applicants.html", "admin-employers.html"];
for (const page of adminHtmlFiles) {
    app.get("/" + page, adminPageAuth, (req, res) => res.sendFile(path.join(__dirname, "public", page)));
}
app.get("/norvim-private-admin-7f3c91", (req, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
    res.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive");
    res.sendFile(path.join(__dirname, "public", "admin-login.html"));
});
app.get("/norvim-control", (req, res) => res.redirect(302, "/norvim-private-admin-7f3c91"));
app.get("/admin-login.html", (req, res) => res.redirect(302, "/norvim-private-admin-7f3c91"));

app.post("/api/admin/logout", (req, res) => {
    res.clearCookie("norvim_admin_session", { path: "/", sameSite: "strict", secure: process.env.NODE_ENV === "production" });
    res.json({ success: true });
});

app.get("/api/admin/session", adminAuth, (req, res) => res.json({ authenticated: true, adminId: req.admin.adminId }));

app.put("/api/admin/change-password", adminAuth, async (req, res) => {
    try {
        const currentPassword = String(req.body.currentPassword || "");
        const newPassword = String(req.body.newPassword || "");
        if (newPassword.length < 12) return res.status(400).json({ message: "Use at least 12 characters for your new password." });
        if (!/[A-Za-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) return res.status(400).json({ message: "Your new password must contain letters and numbers." });
        const admin = await Admin.findById(req.admin.adminId);
        if (!admin) return res.status(404).json({ message: "Admin account not found." });
        const matches = await bcrypt.compare(currentPassword, admin.password);
        if (!matches) return res.status(400).json({ message: "Current password is incorrect." });
        admin.password = await bcrypt.hash(newPassword, 12);
        admin.passwordChangedAt = new Date();
        await admin.save();
        res.clearCookie("norvim_admin_session", { path: "/", sameSite: "strict", secure: process.env.NODE_ENV === "production" });
        return res.json({ success: true, message: "Password changed. Please sign in again." });
    } catch (error) {
        console.error("Admin password change failed:", error);
        res.status(500).json({ message: "Could not change admin password." });
    }
});

const adminLoginAttempts = new Map();
app.post("/api/admin/login", async (req, res) => {

    try {
        const ip = req.ip || req.socket.remoteAddress || "unknown";
        const now = Date.now();
        const attempt = adminLoginAttempts.get(ip) || { count: 0, firstAt: now, blockedUntil: 0 };
        if (attempt.blockedUntil > now) return res.status(429).json({ message: "Too many failed admin login attempts. Try again in 15 minutes." });

        const { email, password } = req.body;


        const admin = await Admin.findOne({
            email: String(email || "").trim().toLowerCase()
        });


        if (!admin) {
            attempt.count += 1;
            if (attempt.count >= 5) attempt.blockedUntil = now + 15 * 60 * 1000;
            adminLoginAttempts.set(ip, attempt);
            return res.status(401).json({ message: "Invalid email or password" });
        }


        const isMatch = await bcrypt.compare(
            password,
            admin.password
        );


        if (!isMatch) {
            attempt.count += 1;
            if (attempt.count >= 5) attempt.blockedUntil = now + 15 * 60 * 1000;
            adminLoginAttempts.set(ip, attempt);
            return res.status(401).json({ message: "Invalid email or password" });
        }
        adminLoginAttempts.delete(ip);


        const token = jwt.sign(

    {
        adminId: admin._id,
        role: "admin"
    },

    JWT_SECRET,

    {
        expiresIn: "8h"
    }

);

        res.cookie("norvim_admin_session", token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "strict",
            path: "/",
            maxAge: 8 * 60 * 60 * 1000
        });

        res.json({ token, message: "Login successful" });


    } catch (error) {

        console.error(error);

        res.status(500).json({
            message: error.message
        });

    }

});


// update job
app.put("/api/jobs/:id", employerAuth, async (req, res) => {

    try {

        const job = await Job.findOne({
            _id: req.params.id,
            employerId: req.employer.employerId
        });

        if (!job) {

            return res.status(404).json({
                success: false,
                message: "Job not found or you don't have permission to edit it."
            });

        }

        job.title = req.body.title;
        job.company = req.body.company;
        job.location = req.body.location;
        job.salary = req.body.salary;
        job.description = req.body.description;

        await job.save();
        await Activity.create({ message: `${job.company} updated job: ${job.title}.`, kind: "general" });

        res.json({
            success: true,
            job
        });

    } catch (error) {

        console.error(error);

        res.status(500).json({
            success: false,
            message: "Failed to update job"
        });

    }

});

app.post("/api/employers/register", uploadLogo.single("logo"), async (req, res) => {

    try {

        const { companyName, email, password } = req.body;

        const existingEmployer = await Employer.findOne({ email });

        if (existingEmployer) {
            return res.status(400).json({
                message: "Email already registered"
            });
        }

        // Upload logo to Cloudinary
        let logoUrl = "";

        if (req.file) {
            const result = await new Promise((resolve, reject) => {

                const uploadStream = cloudinary.uploader.upload_stream(
                    {
                        folder: "norvim/logos",
                        resource_type: "image"
                    },
                    (error, result) => {
                        if (error) {
                            reject(error);
                        } else {
                            resolve(result);
                        }
                    }
                );

                uploadStream.end(req.file.buffer);

            });

            logoUrl = result.secure_url;
        }

        // Hash password
        const hashedPassword = await bcrypt.hash(password, 10);

        // Generate 6-digit verification code
        const verificationCode =
            Math.floor(100000 + Math.random() * 900000).toString();

        // Code expires in 10 minutes
        const verificationCodeExpires =
            new Date(Date.now() + 10 * 60 * 1000);

        // Create employer
        const employer = new Employer({

            companyName,
            email,
            password: hashedPassword,
            logo: logoUrl,

            isVerified: false,
            verificationCode,
            verificationCodeExpires,
            verificationLastSentAt: new Date(),
            verificationResendCount: 0

        });

        await employer.save();

        await Activity.create({
            message: `${employer.companyName} registered as an employer.`,
            kind: "general"
        });

        // Send verification email
        await transporter({
    to: email,
    subject: "Verify your Norvim employer account",
    html: `
        <p>Hello ${companyName},</p>

        <p>Your Norvim employer verification code is:</p>

        <h2>${verificationCode}</h2>

        <p>This code expires in 10 minutes.</p>

        <p>
            If you did not create this employer account, you can ignore this email.
        </p>

        <p>Thank you,<br>
        Norvim</p>
    `
});
        res.status(201).json({

            message:
                "Employer registration successful. Please check your email for the verification code."

        });

    } catch (error) {

        console.error(error);

        res.status(500).json({

            message: "Registration failed"

        });

    }

});

app.post("/api/employers/verify", async (req, res) => {

    try {

        const { email, verificationCode } = req.body;

        const employer = await Employer.findOne({ email });

        if (!employer) {
            return res.status(404).json({
                message: "Employer not found"
            });
        }

        if (employer.isVerified) {
            return res.status(400).json({
                message: "Account is already verified"
            });
        }

        if (
            !employer.verificationCode ||
            employer.verificationCode !== verificationCode
        ) {
            return res.status(400).json({
                message: "Invalid verification code"
            });
        }

        if (
            !employer.verificationCodeExpires ||
            new Date() > employer.verificationCodeExpires
        ) {
            return res.status(400).json({
                message: "Verification code has expired"
            });
        }

        // Verify employer
        employer.isVerified = true;

        // Remove verification code after successful verification
        employer.verificationCode = undefined;
        employer.verificationCodeExpires = undefined;
        employer.verificationLastSentAt = undefined;
        employer.verificationResendCount = 0;

        await employer.save();

        res.json({
            message: "Email verified successfully. You can now log in."
        });

    } catch (error) {

        console.error(error);

        res.status(500).json({
            message: error.message
        });

    }

});

app.post("/api/employers/login", async (req, res) => {

    try {

        const { email, password } = req.body;

        const employer = await Employer.findOne({ email });

        if (!employer) {

            return res.status(400).json({
                message: "Invalid email or password"
            });

        }

        const passwordMatch =
            await bcrypt.compare(password, employer.password);

        if (!passwordMatch) {

            return res.status(400).json({
                message: "Invalid email or password"
            });

        }

        // Check email verification
        if (!employer.isVerified) {
            return res.status(403).json({
                message: "Please verify your email before logging in.",
                needsVerification: true,
                email: employer.email
            });
        }
        if (employer.status === "Suspended") {
            const pendingAppeal = await SuspensionAppeal.findOne({ accountType: "employer", accountId: employer._id, status: "pending" }).lean();
            const appealToken = pendingAppeal ? null : jwt.sign({ employerId: employer._id, role: "employer" }, JWT_SECRET, { expiresIn: "30m" });
            return res.status(403).json({ suspended: true, appealPending: !!pendingAppeal, appealToken, reason: employer.suspensionReason || "No reason was recorded.", message: pendingAppeal ? "Your appeal is under review. Your account remains suspended until a decision is made." : "Your employer account has been suspended." });
        }

        const token = jwt.sign(

            {
                employerId: employer._id,
                role: "employer"
            },

            JWT_SECRET,

            {
                expiresIn: "7d"
            }

        );

        res.json({

            message: "Login successful",

            token,

            employer: {

                id: employer._id,

                companyName: employer.companyName,

                email: employer.email,

                logo: employer.logo

            }

        });

    } catch (error) {

        console.error(error);

        res.status(500).json({

            message: "Login failed"

        });

    }

});

app.post("/api/employers/forgot-password", async (req, res) => {

    try {

        const employer = await Employer.findOne({
            email: req.body.email
        });

        if (!employer) {
            return res.status(404).json({
                message: "No account found with that email."
            });
        }

        const resetToken = crypto.randomBytes(32).toString("hex");

        employer.resetToken = resetToken;

        employer.resetTokenExpires =
            Date.now() + 15 * 60 * 1000;

        await employer.save();


        const resetLink =
            `https://norvim.onrender.com/employer-reset-password.html?token=${resetToken}`;

await transporter({
    to: employer.email,
    subject: "Employer Password Reset",
    html: `
        <p>Hello ${employer.companyName},</p>

        <p>You requested to reset your password.</p>

        <p>
            Click the link below:
        </p>

        <p>
            <a href="${resetLink}">Reset your password</a>
        </p>

        <p>This link expires in 15 minutes.</p>

        <p>If you did not request this, you can ignore this email.</p>
    `
});
        res.json({
            message: "Password reset link sent."
        });


    } catch (error) {

        console.error(error);

        res.status(500).json({
            message: error.message
        });

    }

});

app.post("/api/employers/reset-password", async (req, res) => {

    try {

        const { token, password } = req.body;


        const employer = await Employer.findOne({

            resetToken: token,

            resetTokenExpires: {
                $gt: Date.now()
            }

        });


        if (!employer) {

            return res.status(400).json({

                message: "Invalid or expired reset link."

            });

        }


        const hashedPassword = await bcrypt.hash(password, 10);


        employer.password = hashedPassword;


        employer.resetToken = undefined;

        employer.resetTokenExpires = undefined;


        await employer.save();


        res.json({

            message: "Password reset successfully."

        });


    } catch (error) {

        console.error(error);


        res.status(500).json({

            message: error.message

        });

    }

});

app.delete("/api/employers/account", employerAuth, async (req, res) => {

    try {

        const employerId = req.employer.employerId;


        // Find employer jobs
        const jobs = await Job.find({
            employerId: employerId
        });


        const jobIds = jobs.map(job => job._id);


        // Delete applications for those jobs
        await Application.deleteMany({
            job: {
                $in: jobIds
            }
        });


        // Delete employer jobs
        await Job.deleteMany({
            employerId: employerId
        });


        // Delete employer account
        await Employer.findByIdAndDelete(employerId);


        res.json({
            message: "Employer account deleted successfully."
        });


    } catch (error) {

        console.error(error);

        res.status(500).json({
            message: error.message
        });

    }

});

app.put("/api/employers/company-profile", employerAuth, async (req, res) => {

    try {

        const employer = await Employer.findByIdAndUpdate(

            req.employer.employerId,

            {
                companyDescription: req.body.companyDescription,
                industry: req.body.industry,
                website: req.body.website,
                location: req.body.location,
                companySize: req.body.companySize,
                foundedYear: req.body.foundedYear
            },

            {
                new: true
            }

        );

        res.json({
            message: "Company profile updated successfully.",
            employer
        });

    } catch (error) {

        console.error(error);

        res.status(500).json({
            message: error.message
        });

    }

});

app.get("/api/employers/profile", employerAuth, async (req, res) => {

    try {

        const employer = await Employer.findById(
            req.employer.employerId
        );

        res.json(employer);

    } catch (error) {

        console.error(error);

        res.status(500).json({
            message: error.message
        });

    }

});

// Resend employer verification code with cooldown and rate limiting.
app.post("/api/employers/resend-verification", async (req, res) => {
    try {
        const email = String(req.body.email || "").trim().toLowerCase();
        if (!email) return res.status(400).json({ message: "Email is required." });
        const employer = await Employer.findOne({ email });
        if (!employer) return res.status(200).json({ message: "If the account exists and is not verified, a new code has been sent." });
        if (employer.isVerified) return res.status(400).json({ message: "This account is already verified." });
        const now = Date.now();
        const last = employer.verificationLastSentAt ? new Date(employer.verificationLastSentAt).getTime() : 0;
        if (last && now - last < 60 * 1000) return res.status(429).json({ message: `Please wait ${Math.ceil((60 * 1000 - (now-last))/1000)} seconds before requesting another code.` });
        const count = Number(employer.verificationResendCount || 0);
        if (count >= 5 && last && now - last < 60 * 60 * 1000) return res.status(429).json({ message: "Too many verification code requests. Please try again later." });
        const code = Math.floor(100000 + Math.random() * 900000).toString();
        employer.verificationCode = code;
        employer.verificationCodeExpires = new Date(now + 10 * 60 * 1000);
        employer.verificationLastSentAt = new Date(now);
        employer.verificationResendCount = count + 1;
        if (last && now - last >= 60 * 60 * 1000) employer.verificationResendCount = 1;
        await employer.save();
        await transporter({ to: email, subject: "Your new Norvim employer verification code", html: `<p>Hello ${employer.companyName},</p><p>Your new Norvim verification code is:</p><h2 style="letter-spacing:6px">${code}</h2><p>This code expires in 10 minutes. Your previous code is no longer valid.</p><p>Thank you,<br>Norvim</p>` });
        res.json({ message: "A new verification code has been sent to your email.", cooldownSeconds: 60 });
    } catch (error) { console.error(error); res.status(500).json({ message: "Unable to resend verification code." }); }
});

// Applicant Registration
app.post("/api/applicants/register", async (req, res) => {

    try {

        const { name, email, phone, password } = req.body;

        const normalizedPhone = normalizeKenyanPhone(phone);
        if (!normalizedPhone) return res.status(400).json({ message: "That phone number format is not valid. Please check the number and try again." });
        // Check if applicant already exists
        const existingApplicant = await Applicant.findOne({ email });
        const existingPhone = await Applicant.findOne({ phone: normalizedPhone });
        if (existingPhone) return res.status(400).json({ message: "This phone number is already linked to another Norvim applicant account. Use your own registered number." });

        if (existingApplicant) {
            return res.status(400).json({
                message: "Email already registered"
            });
        }

        // Hash password
        const hashedPassword = await bcrypt.hash(password, 10);

        // Generate 6-digit verification code
        const verificationCode =
            Math.floor(100000 + Math.random() * 900000).toString();

        // Code expires in 10 minutes
        const verificationCodeExpires =
            new Date(Date.now() + 10 * 60 * 1000);

        // Create applicant
        const applicant = new Applicant({
            name,
            email,
            phone: normalizedPhone,
            password: hashedPassword,
            isVerified: false,
            verificationCode,
            verificationCodeExpires,
            verificationLastSentAt: new Date(),
            verificationResendCount: 0
        });

        await applicant.save();

        await Activity.create({
            message: `${applicant.name} registered as an applicant.`,
            kind: "general"
        });

        // Send verification email
        await transporter({
    to: email,
    subject: "Verify your Norvim account",
    html: `
        <p>Hello ${name},</p>

        <p>Your Norvim verification code is:</p>

        <h2>${verificationCode}</h2>

        <p>This code expires in 10 minutes.</p>

        <p>
            If you did not create this account, you can ignore this email.
        </p>

        <p>Thank you,<br>
        Norvim</p>
    `
});
        res.status(201).json({
            message: "Registration successful. Please check your email for the verification code."
        });

    } catch (error) {

        console.error(error);

        res.status(500).json({
            message: error.message
        });

    }

});

app.post("/api/applicants/resend-verification", async (req, res) => {
    try {
        const email = String(req.body.email || "").trim().toLowerCase();
        if (!email) return res.status(400).json({ message: "Email is required." });
        const applicant = await Applicant.findOne({ email });
        if (!applicant) return res.status(200).json({ message: "If the account exists and is not verified, a new code has been sent." });
        if (applicant.isVerified) return res.status(400).json({ message: "This account is already verified." });
        const now = Date.now();
        const last = applicant.verificationLastSentAt ? new Date(applicant.verificationLastSentAt).getTime() : 0;
        if (last && now - last < 60 * 1000) return res.status(429).json({ message: `Please wait ${Math.ceil((60 * 1000 - (now-last))/1000)} seconds before requesting another code.` });
        const count = Number(applicant.verificationResendCount || 0);
        if (count >= 5 && last && now - last < 60 * 60 * 1000) return res.status(429).json({ message: "Too many verification code requests. Please try again later." });
        const code = Math.floor(100000 + Math.random() * 900000).toString();
        applicant.verificationCode = code;
        applicant.verificationCodeExpires = new Date(now + 10 * 60 * 1000);
        applicant.verificationLastSentAt = new Date(now);
        applicant.verificationResendCount = (last && now - last >= 60 * 60 * 1000) ? 1 : count + 1;
        await applicant.save();
        await transporter({ to: email, subject: "Your new Norvim verification code", html: `<p>Hello ${applicant.name},</p><p>Your new Norvim verification code is:</p><h2 style="letter-spacing:6px">${code}</h2><p>This code expires in 10 minutes. Your previous code is no longer valid.</p><p>Thank you,<br>Norvim</p>` });
        res.json({ message: "A new verification code has been sent to your email.", cooldownSeconds: 60 });
    } catch (error) { console.error(error); res.status(500).json({ message: "Unable to resend verification code." }); }
});

app.post("/api/applicants/verify", async (req, res) => {
    try {
        const { email, verificationCode } = req.body;

        const applicant = await Applicant.findOne({ email });

        if (!applicant) {
            return res.status(404).json({
                message: "Applicant not found"
            });
        }

        if (applicant.isVerified) {
            return res.status(400).json({
                message: "Account is already verified"
            });
        }

        if (!applicant.verificationCode ||
            applicant.verificationCode !== verificationCode) {
            return res.status(400).json({
                message: "Invalid verification code"
            });
        }

        if (new Date() > applicant.verificationCodeExpires) {
            return res.status(400).json({
                message: "Verification code has expired"
            });
        }

        applicant.isVerified = true;
        applicant.verificationCode = undefined;
        applicant.verificationCodeExpires = undefined;
        applicant.verificationLastSentAt = undefined;
        applicant.verificationResendCount = 0;

        await applicant.save();

        res.json({
            message: "Email verified successfully. You can now log in."
        });

    } catch (error) {
        console.error(error);

        res.status(500).json({
            message: error.message
        });
    }
});


// Applicant Login
app.post("/api/applicants/login", async (req, res) => {

    try {

        const { email, password } = req.body;


        const applicant = await Applicant.findOne({ email });


        if (!applicant) {
            return res.status(400).json({
                message: "Invalid email or password"
            });
        }


        const isMatch = await bcrypt.compare(password, applicant.password);


        if (!isMatch) {
            return res.status(400).json({
                message: "Invalid email or password"
            });
        }

        if (applicant.isSuspended) {
            const pendingAppeal = await SuspensionAppeal.findOne({ accountType: "applicant", accountId: applicant._id, status: "pending" }).lean();
            const appealToken = pendingAppeal ? null : jwt.sign({ id: applicant._id, role: "suspension-appeal" }, JWT_SECRET, { expiresIn: "30m" });
            return res.status(403).json({ suspended: true, appealPending: !!pendingAppeal, appealToken,
                reason: applicant.suspensionReason || "No reason was recorded. Please contact Norvim support for clarification.",
                message: pendingAppeal ? "Your appeal is under review. Your account remains suspended until a decision is made." : "Your Norvim account has been suspended. You cannot log in while this suspension is active." });
        }

        if (!applicant.isVerified) {
            return res.status(403).json({
                message: "Your account is not verified. Please verify your email to continue.",
                needsVerification: true,
                email: applicant.email
            });
        }

        const token = jwt.sign(
            { id: applicant._id, role: "applicant" },
            JWT_SECRET,
            { expiresIn: "7d" }
        );


        res.json({

            message: "Login successful",

            token,

            applicant: {
                id: applicant._id,
                name: applicant.name,
                email: applicant.email
            }

        });


    } catch (error) {

        res.status(500).json({
            message: error.message
        });

    }

});

app.post("/api/applicants/forgot-password", async (req, res) => {

    try {

        const applicant = await Applicant.findOne({
            email: req.body.email
        });

        if (!applicant) {
            return res.status(404).json({
                message: "No account found with that email."
            });
        }

        const resetToken = crypto.randomBytes(32).toString("hex");

        applicant.resetToken = resetToken;
        applicant.resetTokenExpires = Date.now() + 15 * 60 * 1000;

        await applicant.save();

        const resetLink =
    `https://norvim.onrender.com/reset-password.html?token=${resetToken}`;

await transporter({
    to: applicant.email,
    subject: "Password Reset",
    html: `
        <p>Hello ${applicant.name},</p>

        <p>You requested to reset your password.</p>

        <p>Click the link below to reset it:</p>

        <p>
            <a href="${resetLink}">Reset your password</a>
        </p>

        <p>This link will expire in 15 minutes.</p>

        <p>If you did not request this, please ignore this email.</p>
    `
});

        res.json({
            message: "Password reset link sent successfully."
        });

    } catch (error) {

        console.error(error);

        res.status(500).json({
            message: error.message
        });

    }

});

app.post("/api/applicants/reset-password", async (req, res) => {

    try {

        const { token, password } = req.body;

        const applicant = await Applicant.findOne({

            resetToken: token,

            resetTokenExpires: {
                $gt: Date.now()
            }

        });

        if (!applicant) {

            return res.status(400).json({
                message: "Invalid or expired reset link."
            });

        }

        const hashedPassword = await bcrypt.hash(password, 10);

        applicant.password = hashedPassword;

        applicant.resetToken = undefined;
        applicant.resetTokenExpires = undefined;

        await applicant.save();

        res.json({
            message: "Password reset successfully."
        });

    } catch (error) {

        console.error(error);

        res.status(500).json({
            message: error.message
        });

    }

});

app.get("/api/applicants/applications", verifyApplicant, async (req, res) => {

    try {

        const applications = await Application.find({
            applicantId: req.applicantId
        }).populate("jobId");

        res.json(applications);

    } catch(error) {

        res.status(500).json({
            message: error.message
        });

    }

});
async function verifyApplicant(req, res, next) {

    const token = req.headers.authorization?.split(" ")[1];

    if (!token) {
        return res.status(401).json({
            message: "No token provided"
        });
    }

    try {

        const decoded = jwt.verify(
            token,
            process.env.JWT_SECRET
        );

        if (decoded.role !== "applicant" || !decoded.id) {
            return res.status(403).json({ message: "This login session is not an applicant account." });
        }

        const applicant = await Applicant.findById(decoded.id);

        if (!applicant) {
            return res.status(401).json({
                message: "Applicant account not found"
            });
        }

        if (applicant.isSuspended) {
            return res.status(403).json({ message: "Your Norvim account has been suspended. Please contact support." });
        }

        // Check email verification
        if (!applicant.isVerified) {
            return res.status(403).json({
                message: "Please verify your email before accessing your applicant account."
            });
        }

        req.applicantId = decoded.id;

        next();

    } catch (error) {

        res.status(401).json({
            message: "Invalid token"
        });

    }

}
// ==================== BACKGROUND WEB PUSH NOTIFICATIONS ====================
function getPushPublicKey() {
    return String(process.env.VAPID_PUBLIC_KEY || "").trim();
}
function pushConfigured() {
    return !!(webPush && getPushPublicKey() && process.env.VAPID_PRIVATE_KEY && process.env.VAPID_SUBJECT);
}
if (pushConfigured()) {
    try { webPush.setVapidDetails(process.env.VAPID_SUBJECT, process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY); }
    catch (error) { console.error("Invalid Web Push VAPID configuration:", error.message); }
}
async function sendPushToRecipient(recipientId, recipientType, message, options = {}) {
    if (!pushConfigured() || !recipientId) return;
    try {
        const query = recipientType === "employer" ? { $or: [{ employerId: recipientId }, { recipientId, recipientType: "employer" }] } : { $or: [{ applicantId: recipientId }, { recipientId, recipientType: "applicant" }] };
        const subscriptions = await PushSubscription.find(query).lean();
        if (!subscriptions.length) return;
        let premium = false, sound = "bell", premiumProducts = [];
        if (recipientType === "applicant") {
            const activePremiums = await PremiumSubscription.find({ applicantId: recipientId, product: { $in: ["jobs", "marketplace"] }, status: "active", $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] }).select("product notificationSound updatedAt").sort({ updatedAt: -1 }).lean();
            premium = activePremiums.length > 0;
            premiumProducts = activePremiums.map(item => item.product);
            if (activePremiums[0]) sound = activePremiums[0].notificationSound || "bell";
        }
        const payload = JSON.stringify({
            title: options.title || "Norvim",
            body: String(message || "You have a new update on Norvim."),
            url: options.url || (recipientType === "employer" ? "/employer-dashboard.html" : "/applicant-dashboard.html"),
            tag: options.tag || "norvim-update",
            premium,
            premiumProducts,
            sound,
            vibrate: premium ? [180, 90, 180, 90, 300] : []
        });
        await Promise.all(subscriptions.map(async item => {
            try {
                await webPush.sendNotification({ endpoint: item.endpoint, keys: item.keys }, payload, { TTL: 300, urgency: "high" });
            } catch (error) {
                if (error.statusCode === 404 || error.statusCode === 410) await PushSubscription.deleteOne({ _id: item._id }).catch(() => {});
                else console.error("Web Push delivery failed:", error.statusCode || error.message);
            }
        }));
    } catch (error) { console.error("Web Push dispatch failed:", error.message); }
}
async function sendPushToApplicant(applicantId, message, options = {}) { return sendPushToRecipient(applicantId, "applicant", message, options); }
app.get("/api/push/public-key", (req, res) => {
    if (!pushConfigured()) return res.status(503).json({ enabled: false, message: "Background push notifications are not configured yet. The server needs web-push and VAPID keys." });
    res.json({ enabled: true, publicKey: getPushPublicKey() });
});
app.post("/api/push/subscribe", identifyMessagingActor, async (req, res) => {
    try {
        if (!pushConfigured()) return res.status(503).json({ message: "Background notifications are not configured on the server yet. Check the server VAPID settings." });
        const sub = req.body?.subscription;
        if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) return res.status(400).json({ message: "A valid browser push subscription is required." });
        const actor = req.actor;
        await PushSubscription.findOneAndUpdate({ endpoint: sub.endpoint }, { $set: { applicantId: actor.type === "applicant" ? actor.id : null, employerId: actor.type === "employer" ? actor.id : null, recipientId: actor.id, recipientType: actor.type, endpoint: sub.endpoint, keys: sub.keys, userAgent: String(req.headers["user-agent"] || "").slice(0, 300), updatedAt: new Date() }, $setOnInsert: { createdAt: new Date() } }, { upsert: true, new: true, runValidators: true });
        await sendPushToRecipient(actor.id, actor.type, "Background alerts are connected on this device. Important Norvim updates can now reach you when the site is closed.", { title: "Norvim notifications enabled", url: actor.type === "employer" ? "/employer-dashboard.html" : "/worker-dashboard.html", tag: `norvim-push-test-${actor.type}-${actor.id}-${Date.now()}` });
        res.json({ success: true, message: "Background notifications enabled. A test alert has been sent to this device." });
    } catch (error) { console.error("Push subscription save failed:", error); res.status(500).json({ message: "Could not save notification subscription." }); }
});
app.delete("/api/push/subscribe", identifyMessagingActor, async (req, res) => {
    try {
        const endpoint = String(req.body?.endpoint || "");
        if (!endpoint) return res.status(400).json({ message: "Subscription endpoint is required." });
        await PushSubscription.deleteOne({ endpoint, recipientId: req.actor.id, recipientType: req.actor.type });
        res.json({ success: true, message: "Background notifications disabled on this device." });
    } catch (error) { res.status(500).json({ message: "Could not disable notifications." }); }
});

app.delete("/api/applicants/account", verifyApplicant, async (req, res) => {

    try {

        const applicantId = req.applicantId;


        // Delete applicant notifications
        await Notification.deleteMany({
            applicantId: applicantId
        });


        // Delete applicant applications
        await Application.deleteMany({
            applicantId: applicantId
        });


        // Delete saved jobs (if you have SavedJob model)
        // await SavedJob.deleteMany({
        //     applicantId: applicantId
        // });


        // Delete applicant account
        await Applicant.findByIdAndDelete(applicantId);


        res.json({
            message: "Account deleted successfully."
        });


    } catch (error) {

        console.error(error);

        res.status(500).json({
            message: error.message
        });

    }

});

// Get employer profile (legacy route kept for compatibility but still role-bound)
app.get("/api/employers/profile", employerAuth, async (req, res) => {

    try {

        const token = req.headers.authorization.split(" ")[1];

        const decoded = jwt.verify(token, JWT_SECRET);

        const employer = await Employer.findById(decoded.employerId).select("-password");

        res.json(employer);

    } catch (error) {

        res.status(401).json({
            message: "Unauthorized"
        });

    }

});

// Update employer profile (legacy route kept for compatibility but still role-bound)
app.put("/api/employers/profile", employerAuth, uploadLogo.single("logo"), async (req, res) => {

    try {

        const token = req.headers.authorization.split(" ")[1];

        const decoded = jwt.verify(token, JWT_SECRET);

        const { companyName, email, phone } = req.body;

        const updateData = {
            companyName,
            email,
            phone
        };

        // Upload new logo to Cloudinary
        if (req.file) {

            const result = await new Promise((resolve, reject) => {

                const uploadStream = cloudinary.uploader.upload_stream(
                    {
                        folder: "norvim/logos",
                        resource_type: "image"
                    },
                    (error, result) => {

                        if (error) {
                            reject(error);
                        } else {
                            resolve(result);
                        }

                    }
                );

                uploadStream.end(req.file.buffer);

            });

            updateData.logo = result.secure_url;
        }

        const employer = await Employer.findByIdAndUpdate(
            decoded.employerId,
            updateData,
            {
                new: true
            }
        ).select("-password");

        res.json({

            message: "Profile updated successfully",

            employer

        });

    } catch (error) {

        console.error(error);

        res.status(500).json({

            message: "Failed to update profile"

        });

    }

});

// Change employer password (legacy route kept for compatibility but still role-bound)
app.put("/api/employers/change-password", employerAuth, async (req, res) => {

    try {

        const token = req.headers.authorization.split(" ")[1];

        const decoded = jwt.verify(token, JWT_SECRET);

        const { currentPassword, newPassword } = req.body;

        const employer = await Employer.findById(decoded.employerId);

        if (!employer) {
            return res.status(404).json({
                message: "Employer not found"
            });
        }

        const passwordMatch = await bcrypt.compare(
            currentPassword,
            employer.password
        );

        if (!passwordMatch) {
            return res.status(400).json({
                message: "Current password is incorrect"
            });
        }

        const hashedPassword = await bcrypt.hash(newPassword, 10);

        employer.password = hashedPassword;

        await employer.save();

        res.json({
            message: "Password changed successfully"
        });

    } catch (error) {

        console.error(error);

        res.status(500).json({
            message: "Failed to change password"
        });

    }

});

// Update job status
app.put("/api/jobs/:id/status", async (req, res) => {

    try {

        const { status } = req.body;

        const job = await Job.findByIdAndUpdate(

            req.params.id,

            {
                status
            },

            {
                new: true
            }

        );

        if (!job) {
            return res.status(404).json({
                message: "Job not found"
            });
        }

        res.json({
            message: `Job status changed to ${status}`,
            job
        });

    } catch (error) {

        console.error(error);

        res.status(500).json({
            message: "Failed to update job status"
        });

    }

});



// Get jobs posted by logged-in employer
app.get("/api/employer/jobs", employerAuth, async (req, res) => {

    try {

        const jobs = await Job.find({
            employerId: req.employer.employerId
        });

        res.json(jobs);

    } catch (error) {

        console.error(error);

        res.status(500).json({
            message: "Failed to load employer jobs"
        });

    }

});

app.get("/api/employer/applications", employerAuth, async (req, res) => {
    try {

        const jobs = await Job.find({
            employerId: req.employer.employerId
        });

        const jobIds = jobs.map(job => job._id);

        const applications = await Application.find({
    job: { $in: jobIds }
})
.populate("job")
.populate("applicantId", "-password");

        res.json(applications);

    } catch (error) {

        console.error(error);

        res.status(500).json({
            message: "Failed to load applications"
        });

    }
});

app.put("/api/employer/applications/:id/status", employerAuth, async (req, res) => {

    try {

        const application = await Application.findById(req.params.id).populate("job");

        if (!application) {
            return res.status(404).json({
                message: "Application not found"
            });
        }

        if (
            application.job.employerId.toString() !==
            req.employer.employerId
        ) {
            return res.status(403).json({
                message: "You are not allowed to update this application."
            });
        }

        application.status = req.body.status;

        await application.save();

        await Activity.create({
            message: `${application.name} was ${application.status} for ${application.jobTitle}.`,
            kind: "general"
        });

        const statusMessage = `Your application for ${application.jobTitle} has been ${req.body.status}.`;
        await Notification.create({ applicantId: application.applicantId, message: statusMessage });
        await sendPushToApplicant(application.applicantId, statusMessage, { title: "Application status updated", url: "/applicant-dashboard.html", tag: `application-status-${application._id}-${application.status}` });

        if (application.status === "Shortlisted") {

           await transporter({
    to: application.email,
    subject: "Congratulations! You have been Shortlisted",
    html: `
        <p>Dear ${application.name},</p>

        <p><strong>Congratulations!</strong></p>

        <p>
            We are pleased to inform you that you have been shortlisted
            for the <strong>${application.jobTitle}</strong> position.
        </p>

        <p>
            Our recruitment team will contact you soon with the next steps.
        </p>

        <p>Best regards,<br>
        Norvim</p>
    `
});

        }

        if (application.status === "Rejected") {

           await transporter({
    to: application.email,
    subject: "Update on your job application",
    html: `
        <p>Dear ${application.name},</p>

        <p>
            Thank you for taking the time to apply for the
            <strong>${application.jobTitle}</strong> position.
        </p>

        <p>
            After careful consideration, we regret to inform you that
            you have not been selected.
        </p>

        <p>
            We appreciate your interest and wish you all the best.
        </p>

        <p>Norvim</p>
    `
});
        }

        res.json({
            message: "Status updated successfully."
        });

    } catch (error) {

        console.error(error);

        res.status(500).json({
            message: "Failed to update application status"
        });

    }

});

app.get("/api/applicants/profile", verifyApplicant, async (req, res) => {

    try {

        const applicant = await Applicant.findById(req.applicantId).select("-password");

        if (!applicant) {
            return res.status(404).json({
                message: "Applicant not found"
            });
        }

        res.json(applicant);

    } catch (error) {

        res.status(500).json({
            message: error.message
        });

    }

});

app.get("/api/applicants/:id", async (req, res) => {

    try {

        const applicant = await Applicant.findById(req.params.id)
        .select("-password");


        if (!applicant) {

            return res.status(404).json({
                message: "Applicant not found"
            });

        }


        res.json(applicant);


    } catch (error) {

        res.status(500).json({
            message: error.message
        });

    }

});


app.put("/api/applicants/profile", verifyApplicant, uploadProfilePhoto.single("profilePhoto"), async (req, res) => {

    console.log("I AM INSIDE APPLICANT PROFILE UPDATE");

    try {

        const {
            name,
            email,
            phone,
            about,
            skills,
            education,
            experience,
            linkedin,
            portfolio
        } = req.body;

        const updateData = {
            name,
            email,
            phone,
            about,
            skills,
            education,
            experience,
            linkedin,
            portfolio
        };

        // Upload profile photo to Cloudinary
        if (req.file) {

            const result = await new Promise((resolve, reject) => {

                const uploadStream = cloudinary.uploader.upload_stream(
                    {
                        folder: "norvim/profiles",
                        resource_type: "image"
                    },
                    (error, result) => {

                        if (error) {
                            reject(error);
                        } else {
                            resolve(result);
                        }
                    }
                );

                uploadStream.end(req.file.buffer);

            });

            updateData.profilePhoto = result.secure_url;
        }

        const applicant = await Applicant.findByIdAndUpdate(
            req.applicantId,
            updateData,
            {
                new: true,
                runValidators: true
            }
        ).select("-password");

        res.json({
            message: "Profile updated successfully",
            applicant
        });

    } catch (error) {

        console.error(error);

        res.status(500).json({
            message: error.message
        });

    }

});


app.put("/api/applicants/change-password", verifyApplicant, async (req, res) => {

    try {

        const { currentPassword, newPassword } = req.body;

        const applicant = await Applicant.findById(req.applicantId);

        if (!applicant) {
            return res.status(404).json({
                message: "Applicant not found"
            });
        }

        const isMatch = await bcrypt.compare(
            currentPassword,
            applicant.password
        );

        if (!isMatch) {
            return res.status(400).json({
                message: "Current password is incorrect"
            });
        }

        applicant.password = await bcrypt.hash(newPassword, 10);

        await applicant.save();

        res.json({
            message: "Password changed successfully"
        });

    } catch (error) {

        res.status(500).json({
            message: error.message
        });

    }

});

app.put("/api/applicants/applications/:id/withdraw", verifyApplicant, async (req, res) => {

    try {

        const application = await Application.findOne({
            _id: req.params.id,
            applicantId: req.applicantId
        });

        if (!application) {
            return res.status(404).json({
                message: "Application not found"
            });
        }

        application.status = "Withdrawn";

        await application.save();

        res.json({
            message: "Application withdrawn successfully"
        });

    } catch (error) {

        console.error(error);

        res.status(500).json({
            message: error.message
        });

    }

});

app.post("/api/saved-jobs", verifyApplicant, async (req, res) => {

    try {

        const { jobId } = req.body;


        const existing = await SavedJob.findOne({

            applicantId: req.applicantId,

            jobId: jobId

        });


        if (existing) {

            return res.json({

                message: "You have already saved this job."

            });

        }


        const savedJob = new SavedJob({

            applicantId: req.applicantId,

            jobId: jobId

        });


        await savedJob.save();


        res.json({

            message: "Job saved successfully!"

        });


    } catch (error) {

        res.status(500).json({

            message: error.message

        });

    }

});

app.get("/api/saved-jobs", verifyApplicant, async (req, res) => {

    try {

        const savedJobs = await SavedJob.find({
            applicantId: req.applicantId
        }).populate("jobId");


        res.json(savedJobs);


    } catch (error) {

        res.status(500).json({
            message: error.message
        });

    }

});

app.delete("/api/saved-jobs/:id", verifyApplicant, async (req, res) => {

    try {

        await SavedJob.findOneAndDelete({

            _id: req.params.id,

            applicantId: req.applicantId

        });


        res.json({

            message: "Saved job removed"

        });


    } catch (error) {

        res.status(500).json({
            message: error.message
        });

    }

});

app.get("/api/notifications", verifyApplicant, async (req, res) => {

    try {

        const notifications = await Notification.find({
            applicantId: req.applicantId
        })
        .sort({ createdAt: -1 });

        res.json(notifications);

    } catch (error) {

        res.status(500).json({
            message: error.message
        });

    }

});

app.put("/api/notifications/read-all", verifyApplicant, async (req, res) => {

    try {

        await Notification.updateMany(
            {
                applicantId: req.applicantId,
                read: false
            },
            {
                read: true
            }
        );

        res.json({
            message: "All notifications marked as read"
        });

    } catch (error) {

        console.error(error);

        res.status(500).json({
            message: error.message
        });

    }

});

app.put("/api/notifications/:id", verifyApplicant, async (req, res) => {

    try {

        const notification = await Notification.findOneAndUpdate(
            {
                _id: req.params.id,
                applicantId: req.applicantId
            },
            {
                read: true
            },
            {
                new: true
            }
        );

        if (!notification) {
            return res.status(404).json({
                message: "Notification not found"
            });
        }

        res.json(notification);

    } catch (error) {

        console.error(error);

        res.status(500).json({
            message: error.message
        });

    }

});

app.delete("/api/notifications/:id", verifyApplicant, async (req, res) => {

    try {

        const notification = await Notification.findOneAndDelete({
            _id: req.params.id,
            applicantId: req.applicantId
        });

        if (!notification) {
            return res.status(404).json({
                message: "Notification not found"
            });
        }

        res.json({
            message: "Notification deleted successfully"
        });

    } catch (error) {

        console.error(error);

        res.status(500).json({
            message: error.message
        });

    }

});

app.post("/api/feedback", async (req, res) => {

    try {

        const { name, email, role, message } = req.body;

        const feedback = new Feedback({
            name,
            email,
            role,
            message
        });

        await feedback.save();

        res.json({
            message: "Thank you for your feedback!"
        });

    } catch (error) {

        console.error(error);

        res.status(500).json({
            message: "Failed to send feedback."
        });

    }

});

app.get("/api/admin/feedback", adminAuth, async (req, res) => {

    try {

        const feedback = await Feedback.find()
            .sort({ createdAt: -1 });

        res.json(feedback);

    } catch (error) {

        console.error(error);

        res.status(500).json({
            message: error.message
        });

    }

});

app.delete("/api/admin/feedback/:id", adminAuth, async (req, res) => {

    try {

        await Feedback.findByIdAndDelete(req.params.id);

        res.json({
            message: "Feedback deleted successfully."
        });

    } catch (error) {

        console.error(error);

        res.status(500).json({
            message: error.message
        });

    }

});



// Unified notifications for applicant and employer accounts.
async function identifyMessagingActor(req, res, next) {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) return res.status(401).json({ message: "Login required." });
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role === "applicant" && decoded.id) {
      const account = await Applicant.findById(decoded.id).select("name isVerified isSuspended");
      if (!account || !account.isVerified || account.isSuspended) return res.status(403).json({ message: "A verified, active account is required." });
      req.actor = { id: account._id, type: "applicant", name: account.name };
    } else if (decoded.role === "employer" && decoded.employerId) {
      const account = await Employer.findById(decoded.employerId).select("companyName isVerified status");
      if (!account || !account.isVerified || account.status === "Suspended") return res.status(403).json({ message: "A verified, active account is required." });
      req.actor = { id: account._id, type: "employer", name: account.companyName };
    } else return res.status(403).json({ message: "Unsupported account role." });
    next();
  } catch (_) { return res.status(401).json({ message: "Invalid login session." }); }
}
app.get("/api/notifications/inbox", identifyMessagingActor, async (req,res) => {
  const notes = await Notification.find({ recipientId: req.actor.id, recipientType: req.actor.type }).sort({ createdAt: -1 }).limit(200).lean();
  res.json({ notifications: notes, unread: notes.filter(n => !n.read).length });
});
app.put("/api/notifications/inbox/:id/read", identifyMessagingActor, async (req,res) => {
  const note = await Notification.findOneAndUpdate({ _id:req.params.id, recipientId:req.actor.id, recipientType:req.actor.type }, { $set:{ read:true } }, { new:true });
  if (!note) return res.status(404).json({message:"Notification not found."}); res.json(note);
});

// Authorized messaging contacts are returned by registered name and opportunity title.
app.get("/api/messages/available-contexts", identifyMessagingActor, async (req,res) => {
 try {
  const contexts=[];
  if(req.actor.type==="applicant") {
   const apps=await Application.find({applicantId:req.actor.id}).sort({createdAt:-1}).limit(200).lean();
   for(const a of apps){const job=await Job.findById(a.job).select("title company employerId").lean();if(!job)continue;const emp=await Employer.findById(job.employerId).select("companyName").lean();if(emp)contexts.push({type:"job",contextId:String(job._id),participantId:String(emp._id),title:job.title,otherName:emp.companyName,label:`${emp.companyName} · ${job.title}`});}
   const workerIds=await WorkerProfile.find({applicantId:req.actor.id}).distinct("_id");
   const bs=await LabourBooking.find({$or:[{requesterId:req.actor.id},{workerId:{$in:workerIds}}]}).populate({path:"workerId",populate:{path:"applicantId",select:"name"}}).populate("requesterId","name").populate("requestId","title").lean();
   for(const b of bs){const requester=String(b.requesterId?._id||b.requesterId)===String(req.actor.id);const other=requester?(b.workerId?.applicantId?.name||b.workerId?.displayName||"Worker"):(b.requesterId?.name||"Customer");contexts.push({type:"marketplace",contextId:String(b._id),title:b.requestId?.title||"Marketplace job",otherName:other,label:`${other} · ${b.requestId?.title||"Marketplace job"}`});}
  } else {
   const jobs=await Job.find({employerId:req.actor.id}).select("title").sort({postedAt:-1}).limit(200).lean();
   for(const job of jobs){const apps=await Application.find({job:job._id}).select("applicantId").lean();for(const a of apps){const ap=await Applicant.findById(a.applicantId).select("name").lean();if(ap)contexts.push({type:"job",contextId:String(job._id),participantId:String(ap._id),title:job.title,otherName:ap.name,label:`${ap.name} · ${job.title}`});}}
  }
  const seen=new Set();res.json(contexts.filter(c=>{const k=`${c.type}:${c.contextId}:${c.participantId||""}`;if(seen.has(k))return false;seen.add(k);return true;}));
 } catch(e){console.error("Available messaging contexts failed:",e.message);res.status(500).json({message:"Could not load your messaging contacts."});}
});

// Conversations are only created for an existing marketplace booking or a job application.
app.post("/api/messages/conversations", identifyMessagingActor, async (req,res) => {
 try {
  const contextType = String(req.body.contextType || ""); const contextId = req.body.contextId;
  if (!["job","marketplace"].includes(contextType) || !mongoose.isValidObjectId(contextId)) return res.status(400).json({message:"Choose a valid job or marketplace booking."});
  let pair;
  if (contextType === "marketplace") {
   const booking = await LabourBooking.findById(contextId).populate("workerId", "applicantId");
   if (!booking) return res.status(404).json({message:"Booking not found."});
   const workerApplicantId = booking.workerId?.applicantId;
   if (![String(booking.requesterId), String(workerApplicantId)].includes(String(req.actor.id)) || req.actor.type !== "applicant") return res.status(403).json({message:"Only the requester and assigned worker can message in this booking."});
   pair = [{id:booking.requesterId,type:"applicant"},{id:workerApplicantId,type:"applicant"}];
  } else {
   const job = await Job.findById(contextId); if (!job) return res.status(404).json({message:"Job not found."});
   const employerId = job.employerId || job.employer;
   if (req.actor.type === "employer") {
    const targetApplicantId = req.body.participantId && mongoose.isValidObjectId(req.body.participantId) ? req.body.participantId : null;
    const application = await Application.findOne({ job:job._id, ...(targetApplicantId ? {applicantId:targetApplicantId} : {}) }); if (!application) return res.status(403).json({message:"Messaging becomes available after the selected candidate applies."});
    const applicantId = application.applicantId; if (!applicantId) return res.status(409).json({message:"This application is not linked to a Norvim applicant account."});
    pair = [{id:req.actor.id,type:"employer"},{id:applicantId,type:"applicant"}];
   } else {
    const application = await Application.findOne({ job:job._id, applicantId:req.actor.id });
    if (!application) return res.status(403).json({message:"Apply for this job before messaging its employer."});
    const employer = employerId ? await Employer.findById(employerId).select("companyName") : await Employer.findOne({companyName:job.company}).select("companyName");
    if (!employer) return res.status(409).json({message:"Employer account could not be identified for this job."});
    pair = [{id:req.actor.id,type:"applicant"},{id:employer._id,type:"employer"}];
   }
  }
  if (pair.some(p => !p.id)) return res.status(409).json({message:"A conversation participant is not linked to an account."});
  const participantNames = await Promise.all(pair.map(async p => {
    if (p.type === "employer") { const x = await Employer.findById(p.id).select("companyName").lean(); return x?.companyName || "Employer"; }
    const x = await Applicant.findById(p.id).select("name").lean(); return x?.name || "Norvim member";
  }));
  let convo = await Conversation.findOne({contextType,contextId,participants:{$all:pair.map(p=>p.id)},participantTypes:{$all:pair.map(p=>p.type)}});
  if (!convo) convo = await Conversation.create({contextType,contextId,participants:pair.map(p=>p.id),participantTypes:pair.map(p=>p.type),participantNames});
  else if (!convo.participantNames || convo.participantNames.some(n => !n || n === "Norvim member")) { convo.participantNames = participantNames; await convo.save(); }
  res.json({conversation:convo, participantNames});
 } catch(e) { console.error("Conversation creation failed:",e.message); res.status(400).json({message:"Could not open conversation."}); }
});
app.get("/api/messages/conversations", identifyMessagingActor, async (req,res) => {
 try {
  const list = await Conversation.find({participants:req.actor.id, participantTypes:req.actor.type}).sort({lastMessageAt:-1}).limit(100).lean();
  const results = await Promise.all(list.map(async c => {
   const otherIndex = c.participants.findIndex((id,i)=>String(id)!==String(req.actor.id));
   const otherId = otherIndex >= 0 ? c.participants[otherIndex] : req.actor.id;
   const otherType = otherIndex >= 0 ? c.participantTypes[otherIndex] : req.actor.type;
   const [unread,last,other,context] = await Promise.all([
    Message.countDocuments({conversationId:c._id,senderId:{$ne:req.actor.id},readBy:{$ne:req.actor.id},hiddenFor:{$ne:req.actor.id}}),
    Message.findOne({conversationId:c._id,hiddenFor:{$ne:req.actor.id}}).sort({createdAt:-1}).select("body createdAt senderId senderType").lean(),
    otherType === "employer" ? Employer.findById(otherId).select("companyName").lean() : Applicant.findById(otherId).select("name").lean(),
    c.contextType === "marketplace" ? LabourBooking.findById(c.contextId).populate("requestId","title").select("requestId").lean() : Job.findById(c.contextId).select("title").lean()
   ]);
   const otherName = otherType === "employer" ? other?.companyName : other?.name;
   const contextTitle = c.contextType === "marketplace" ? (context?.requestId?.title || "Marketplace booking") : (context?.title || "Job application");
   return {...c,otherName:otherName || c.participantNames?.[otherIndex] || "Norvim member",contextTitle,unread,lastMessage:last};
  }));
  res.json(results);
 } catch (error) { console.error("Conversation list failed:", error.message); res.status(500).json({message:"Could not load your conversations."}); }
});
app.get("/api/messages/conversations/:id", identifyMessagingActor, async (req,res) => {
 const c = await Conversation.findOne({_id:req.params.id,participants:req.actor.id,participantTypes:req.actor.type}); if(!c) return res.status(404).json({message:"Conversation not found."});
 const messages = await Message.find({conversationId:c._id, hiddenFor: { $ne: req.actor.id }}).sort({createdAt:-1}).limit(100).lean(); messages.reverse();
 const otherIndex = c.participants.findIndex((id,i)=>String(id)!==String(req.actor.id));
 const otherId = otherIndex >= 0 ? c.participants[otherIndex] : req.actor.id;
 const otherType = otherIndex >= 0 ? c.participantTypes[otherIndex] : req.actor.type;
 const otherName = otherType === "employer" ? (await Employer.findById(otherId).select("companyName").lean())?.companyName : (await Applicant.findById(otherId).select("name").lean())?.name;
 let contextTitle = "";
 if (c.contextType === "marketplace") { const b = await LabourBooking.findById(c.contextId).populate("requestId","title").lean(); contextTitle = b?.requestId?.title || "Marketplace booking"; }
 else { const j = await Job.findById(c.contextId).select("title").lean(); contextTitle = j?.title || "Job application"; }
 await Message.updateMany({conversationId:c._id,senderId:{$ne:req.actor.id},readBy:{$ne:req.actor.id},hiddenFor:{$ne:req.actor.id}},{$addToSet:{readBy:req.actor.id}}); res.json({conversation:c,messages,otherName:otherName || c.participantNames?.[otherIndex] || "Norvim member",contextTitle});
});
app.post("/api/messages/conversations/:id", identifyMessagingActor, async (req,res) => {
 try { const body=String(req.body.body||"").trim(); if(!body||body.length>4000) return res.status(400).json({message:"Message must contain 1–4000 characters."});
 const c=await Conversation.findOne({_id:req.params.id,participants:req.actor.id,participantTypes:req.actor.type}); if(!c) return res.status(404).json({message:"Conversation not found."});
 const msg=await Message.create({conversationId:c._id,senderId:req.actor.id,senderType:req.actor.type,body,readBy:[req.actor.id]}); c.lastMessageAt=new Date(); await c.save();
 for(let i=0;i<c.participants.length;i++) if(String(c.participants[i])!==String(req.actor.id)) await notifyRecipient(c.participants[i],c.participantTypes[i],`New message from ${req.actor.name}: ${body.slice(0,140)}`,{title:"New Norvim message",url:"/messages.html",dedupeKey:null});
 res.status(201).json(msg);
 } catch(e){res.status(400).json({message:"Message could not be sent."});}
});

// Delete for me: hide the message only for this participant; never delete it for the other side.
app.delete("/api/messages/:messageId", identifyMessagingActor, async (req,res) => {
 try {
  if (!mongoose.isValidObjectId(req.params.messageId)) return res.status(400).json({message:"Invalid message."});
  const message = await Message.findById(req.params.messageId);
  if (!message) return res.status(404).json({message:"Message not found."});
  const conversation = await Conversation.findOne({_id:message.conversationId,participants:req.actor.id,participantTypes:req.actor.type});
  if (!conversation) return res.status(403).json({message:"You cannot access this conversation."});
  await Message.updateOne({ _id: message._id }, { $addToSet: { hiddenFor: req.actor.id } });
  res.json({message:"Message cleared from your account only. Other participants can still see it."});
 } catch(e) { res.status(500).json({message:"Could not clear this message from your account."}); }
});

// Mutual ratings are allowed once per participant only after a marketplace booking is completed.
app.post("/api/reviews", verifyApplicant, async (req,res) => {
 try {
  const {bookingId,rating,comment=""}=req.body; if(!mongoose.isValidObjectId(bookingId)) return res.status(400).json({message:"Valid completed booking is required."});
  const score=Number(rating); if(!Number.isInteger(score)||score<1||score>5) return res.status(400).json({message:"Rating must be an integer from 1 to 5."});
  const booking=await LabourBooking.findById(bookingId).populate("workerId","applicantId").populate("requestId","title"); if(!booking) return res.status(404).json({message:"Booking not found."}); if(booking.status!=="completed") return res.status(400).json({message:"Reviews are only available after work is completed."});
  const requester=String(booking.requesterId)===String(req.applicantId); const worker=String(booking.workerId?.applicantId)===String(req.applicantId); if(!requester&&!worker) return res.status(403).json({message:"You were not a participant in this booking."});
  const revieweeId=requester?booking.workerId?.applicantId:booking.requesterId; if(!revieweeId) return res.status(409).json({message:"The other participant account could not be found."});
  const reviewTitle = booking.requestId?.title || "Completed marketplace job";
  const review=await Review.create({bookingId,bookingTitle:reviewTitle,reviewerId:req.applicantId,revieweeId,reviewerRole:requester?"requester":"worker",rating:score,comment:String(comment).trim().slice(0,1000)});
  await notifyApplicant(revieweeId,`You received a ${score}-star Norvim review.`,{url:"/applicant-profile.html"}); res.status(201).json({message:"Review submitted.",review});
 } catch(e){ if(e.code===11000)return res.status(409).json({message:"You have already reviewed this completed job."}); console.error("Review failed:",e.message); res.status(400).json({message:"Could not submit review."}); }
});
app.get("/api/reviews/profile/:id", async (req,res) => {
 if(!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({message:"Invalid profile."});
 const reviews=await Review.find({revieweeId:req.params.id}).populate("reviewerId","name profilePhoto").sort({createdAt:-1}).limit(100).lean();
 for(const r of reviews){if(!r.bookingTitle||r.bookingTitle==="Completed marketplace job"){const b=await LabourBooking.findById(r.bookingId).populate("requestId","title").lean();r.bookingTitle=b?.requestId?.title||"Completed marketplace job";}r.reviewerName=r.reviewerId?.name||"Norvim member";}
 const avg=reviews.length?reviews.reduce((a,r)=>a+r.rating,0)/reviews.length:0; res.json({average:Number(avg.toFixed(2)),count:reviews.length,reviews});
});
app.get("/api/reviews/booking/:id/details", verifyApplicant, async (req,res) => {
 try { if(!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({message:"Invalid booking."}); const booking=await LabourBooking.findById(req.params.id).populate("requestId","title").populate({path:"workerId",populate:{path:"applicantId",select:"name"}}).populate("requesterId","name").lean(); if(!booking) return res.status(404).json({message:"Booking not found."}); const isRequester=String(booking.requesterId?._id||booking.requesterId)===String(req.applicantId); const isWorker=String(booking.workerId?.applicantId?._id||booking.workerId?.applicantId)===String(req.applicantId); if(!isRequester&&!isWorker) return res.status(403).json({message:"This booking is not linked to your account."}); if(booking.status!=="completed") return res.status(400).json({message:"Only completed jobs can be reviewed."}); const review=await Review.findOne({bookingId:booking._id,reviewerId:req.applicantId}).lean(); res.json({bookingId:String(booking._id),jobName:booking.requestId?.title||"Completed marketplace job",otherParticipant:isRequester?(booking.workerId?.applicantId?.name||booking.workerId?.displayName||"Worker"):(booking.requesterId?.name||"Employer"),reviewed:!!review,review}); } catch(e) { res.status(500).json({message:"Could not load booking details."}); }
});
app.get("/api/reviews/booking/:id/mine", verifyApplicant, async (req,res) => { const review=await Review.findOne({bookingId:req.params.id,reviewerId:req.applicantId}).lean(); res.json({reviewed:!!review,review}); });

// Android Trusted Web Activity domain verification.
// Serve this explicitly because .well-known is a hidden directory.
app.get("/.well-known/assetlinks.json", (req, res) => {
    try {
        const assetLinksPath = path.join(__dirname, "public", ".well-known", "assetlinks.json");
        const assetLinksJson = fs.readFileSync(assetLinksPath, "utf8");
        // Return the file contents directly so hidden-directory/static-file handling
        // cannot interfere with Android Digital Asset Links verification.
        res.status(200);
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
        res.send(assetLinksJson);
    } catch (error) {
        console.error("Could not read Android assetlinks.json:", error.message);
        res.status(500).json({ error: "Android domain verification file is unavailable." });
    }
});

app.use(express.static(path.join(__dirname, "public"), {
    maxAge: "1d",
    etag: true,
    lastModified: true,
    setHeaders: (res, filePath) => {
        if (filePath.endsWith(".html") || filePath.endsWith(".js")) {
            res.setHeader("Cache-Control", "no-cache, must-revalidate");
        }
    }
}));

// Make uploads folder accessible
app.use("/uploads", express.static("uploads", {
    maxAge: "7d",
    etag: true,
    lastModified: true
}));


const PORT = process.env.PORT || 3000;



// ==================== LABOUR MARKETPLACE API ====================
// Full marketplace MVP: worker discovery, requests, matching and work lifecycle.

function normaliseCoords(value) {
    let raw = null;
    if (Array.isArray(value)) raw = value;
    else if (value && Array.isArray(value.coordinates)) raw = value.coordinates;
    else if (value?.coordinates && Array.isArray(value.coordinates.coordinates)) raw = value.coordinates.coordinates;
    else if (value && (value.lng !== undefined || value.lon !== undefined || value.longitude !== undefined) && value.lat !== undefined) raw = [value.lng ?? value.lon ?? value.longitude, value.lat];
    if (!raw || raw.length !== 2) return null;
    const lng = Number(raw[0]);
    const lat = Number(raw[1]);
    if (!Number.isFinite(lng) || !Number.isFinite(lat) || lng < -180 || lng > 180 || lat < -90 || lat > 90) return null;
    return [lng, lat];
}

function buildLocation(body) {
    const location = body && typeof body === "object" ? body : {};
    const coordinates = normaliseCoords(location.coordinates || location);
    return {
        country: String(location.country || "Kenya").trim(),
        county: String(location.county || "").trim(),
        area: String(location.area || "").trim(),
        ...(coordinates ? { coordinates: { type: "Point", coordinates } } : {})
    };
}

async function cleanMarketplaceGeoData() {
    // Older marketplace documents may have a GeoJSON `type: Point` without
    // the required coordinate array. Remove that malformed field so the
    // 2dsphere indexes can be built safely.
    for (const Model of [WorkerProfile, LabourRequest]) {
        const docs = await Model.find({ $or: [{ "location.coordinates": { $exists: true } }, { "location.town": { $exists: true } }] }).select("_id location.coordinates location.town").lean();
        for (const doc of docs) {
            const coords = doc.location?.coordinates;
            const valid = coords && coords.type === "Point" && Array.isArray(coords.coordinates) && coords.coordinates.length === 2 &&
                Number.isFinite(Number(coords.coordinates[0])) && Number.isFinite(Number(coords.coordinates[1])) &&
                Number(coords.coordinates[0]) >= -180 && Number(coords.coordinates[0]) <= 180 &&
                Number(coords.coordinates[1]) >= -90 && Number(coords.coordinates[1]) <= 90;
            const update = {};
            if (!valid && coords !== undefined) update.$unset = { "location.coordinates": 1 };
            if (doc.location?.town) update.$unset = { ...(update.$unset || {}), "location.town": 1 };
            if (Object.keys(update).length) {
                await Model.updateOne({ _id: doc._id }, update);
                console.log(`Cleaned marketplace location fields in ${Model.modelName}: ${doc._id}`);
            }
        }
    }
    await WorkerProfile.createIndexes();
    await LabourRequest.createIndexes();
    await LabourBooking.createIndexes();
    await MarketplaceCall.createIndexes();
    await CancellationReport.createIndexes();
    await AccountTransaction.createIndexes();
    await PublicComment.createIndexes();
    await PremiumSubscription.createIndexes();
}


async function notifyRecipient(recipientId, recipientType, message, options = {}) {
    if (!recipientId || !message) return null;
    const url = options.url || (recipientType === "employer" ? "/employer-dashboard.html" : (/marketplace|labour|worker/i.test(String(message)) ? "/marketplace.html" : "/applicant-dashboard.html"));
    const filter = options.dedupeKey ? { recipientType, recipientId, dedupeKey: options.dedupeKey } : null;
    try {
        let note;
        if (filter) note = await Notification.findOneAndUpdate(filter, { $setOnInsert: { recipientId, recipientType, ...(recipientType === "applicant" ? { applicantId: recipientId } : {}), message: String(message).slice(0,1000), title: options.title || "Norvim", url, read: false, dedupeKey: options.dedupeKey, createdAt: new Date() } }, { upsert: true, new: true, setDefaultsOnInsert: true });
        else note = await Notification.create({ recipientId, recipientType, ...(recipientType === "applicant" ? { applicantId: recipientId } : {}), message: String(message).slice(0,1000), title: options.title || "Norvim", url });
        await sendPushToRecipient(recipientId, recipientType, message, { title: options.title || "Norvim update", url, tag: options.dedupeKey || `norvim-${note?._id || Date.now()}` });
        return note;
    } catch (error) { if (error.code !== 11000) console.error("Notification delivery error:", error.message); return null; }
}
async function notifyApplicant(applicantId, message, options = {}) { return notifyRecipient(applicantId, "applicant", message, options); }


async function applyCancellationFine(report) {
    const FINE_AMOUNT = 100;
    if (report.status === "fine_applied") throw new Error("This report has already been fined.");
    const applicant = await Applicant.findById(report.reportedApplicantId);
    if (!applicant) throw new Error("Responsible account not found.");

    const newBalance = Number(applicant.balance || 0) - FINE_AMOUNT;
    applicant.balance = newBalance;
    await applicant.save();

    const transaction = await AccountTransaction.create({
        applicantId: applicant._id,
        type: "cancellation_fine",
        amount: -FINE_AMOUNT,
        balanceAfter: newBalance,
        description: "Fixed KSh 100 cancellation fine",
        bookingId: report.bookingId,
        reportId: report._id
    });

    report.status = "fine_applied";
    report.fineAmount = FINE_AMOUNT;
    report.decidedAt = new Date();
    report.finedAt = new Date();
    await report.save();

    const admin = await Admin.findOne({}).select("balance");
    if (admin) { admin.balance = Number(admin.balance || 0) + FINE_AMOUNT; await admin.save(); }
    await PaymentTransaction.create({ applicantId: applicant._id, type: "marketplace_fine", product: null, amount: FINE_AMOUNT, reference: `norvim-fine-${report._id}-${Date.now()}`.toLowerCase(), status: "success", metadata: { reportId: String(report._id), bookingId: String(report.bookingId), platformEarnings: FINE_AMOUNT } });
    await notifyApplicant(applicant._id, `Cancellation Fine: You were found guilty in connection with the cancellation of your request. A fixed cancellation fine of KSh 100 has been applied to your Norvim account. Your balance is ${newBalance < 0 ? `negative by KSh ${Math.abs(newBalance).toLocaleString()}` : `KSh ${newBalance.toLocaleString()}`}.`);
    await Activity.create({ message: `A KSh 100 cancellation fine was applied to ${applicant.name || "an applicant"} for marketplace booking #${String(report.bookingId).slice(-6)}.`, kind:"payment", reference:String(report._id) });
    return { applicant, transaction };
}

const PREMIUM_PRICES = { jobs: 100, marketplace: 100 };
const PREMIUM_BENEFITS = {
  jobs: ["Premium profile visibility", "Premium badge", "Priority presentation where applicable"],
  marketplace: ["Premium worker profile presentation", "Premium badge", "Priority presentation where applicable"]
};

function containsProblematicComment(text) {
  const lower = String(text || "").toLowerCase();
  const blocked = ["spam", "scam", "fuck", "bitch", "nigger", "whore", "kill yourself"];
  return blocked.some(word => lower.includes(word));
}

async function getApplicantPremium(applicantId, product) {
  const sub = await PremiumSubscription.findOne({ applicantId, product, status: "active", $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] }).sort({ expiresAt: -1 });
  return sub;
}

async function getEmployerPremium(employerId, product) {
  const sub = await PremiumSubscription.findOne({ employerId, product, status: "active", $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] }).sort({ expiresAt: -1 });
  return sub;
}

const DEFAULT_MARKETPLACE_CATEGORIES = [
    ["Electrician", "Electrical installation, repair and maintenance"],
    ["Plumber", "Plumbing installation and repair"],
    ["Mason", "Masonry and building work"],
    ["Carpenter", "Carpentry, furniture and woodwork"],
    ["Painter", "Painting and finishing work"],
    ["Welder", "Metal fabrication and welding"],
    ["Tiler", "Floor and wall tiling"],
    ["Cleaner", "Home, office and commercial cleaning"],
    ["Gardener", "Gardening and landscaping"],
    ["Mechanic", "Vehicle repair and maintenance"],
    ["Driver", "Driving and transport services"],
    ["Daily Chef", "Daily cooking and private chef services"],
    ["Cook", "Home cooking and meal preparation"],
    ["Laundry", "Laundry and ironing services"],
    ["Hairdresser / Barber", "Hair styling, barbering and grooming"],
    ["Beauty Services", "Beauty and personal care services"],
    ["Tutor", "Private tutoring and academic support"],
    ["Personal Assistant", "Personal and household assistance"],
    ["Farm Worker", "Farming and agricultural labour"],
    ["Decoration", "Event, home and venue decoration"],
    ["CCTV Installation", "CCTV camera installation, setup and maintenance"],
    ["Solar Installation", "Solar power installation and maintenance"]
];

async function ensureMarketplaceCategories() {
    await ServiceCategory.updateOne({ name: "Babysitter" }, { $set: { isActive: false } });
    for (const [name, description] of DEFAULT_MARKETPLACE_CATEGORIES) {
        await ServiceCategory.updateOne(
            { name },
            { $setOnInsert: { name, description, isActive: true } },
            { upsert: true }
        );
    }
}

// Public: list active service categories.
app.get("/api/marketplace/categories", async (req, res) => {
    try {
        let categories = await ServiceCategory.find({ isActive: true }).sort({ name: 1 }).lean();
        // Self-heal an empty category collection so a fresh deployment does not
        // show a broken Marketplace while waiting for the startup seed.
        if (!categories.length) {
            await ensureMarketplaceCategories();
            categories = await ServiceCategory.find({ isActive: true }).sort({ name: 1 }).lean();
        }
        res.json(categories);
    } catch (error) {
        console.error("Marketplace categories error:", error);
        res.status(500).json({ message: "Failed to load service categories.", error: process.env.NODE_ENV === "production" ? undefined : error.message });
    }
});

// Public: discover active workers. Supports category, county/area and radius search.
app.get("/api/marketplace/workers", async (req, res) => {
    try {
        // Only show workers whose GPS heartbeat is recent. A saved/old profile
        // location is not proof that the worker is still there.
        const liveSince = new Date(Date.now() - 5 * 60 * 1000);
        const filter = { isActive: true, locationSharingEnabled: true, "availability.status": "Available", "location.coordinates.type": "Point", locationUpdatedAt: { $gte: liveSince } };
        if (req.query.category) filter.services = req.query.category;

        const lng = Number(req.query.lng);
        const lat = Number(req.query.lat);
        const requestedRadius = Number(req.query.radiusKm);
        const radiusKm = Math.min(Math.max(Number.isFinite(requestedRadius) && requestedRadius > 0 ? requestedRadius : 25, 1), 50);
        if (!(Number.isFinite(lng) && Number.isFinite(lat) && lng >= -180 && lng <= 180 && lat >= -90 && lat <= 90)) {
            return res.status(400).json({ message: "Your location is required to find nearby workers." });
        }
        if (Number.isFinite(lng) && Number.isFinite(lat) && lng >= -180 && lng <= 180 && lat >= -90 && lat <= 90) {
            filter["location.coordinates"] = {
                $near: {
                    $geometry: { type: "Point", coordinates: [lng, lat] },
                    $maxDistance: radiusKm * 1000
                }
            };
        }

        const workers = await WorkerProfile.find(filter)
            .populate("applicantId", "name phone profilePhoto")
            .populate("services", "name description")
            .limit(50)
            .lean();

        res.json(workers);
    } catch (error) {
        console.error("Marketplace workers error:", error);
        res.status(500).json({ message: "Failed to find workers." });
    }
});

// Public: view one worker profile.
app.get("/api/marketplace/workers/:id", async (req, res) => {
    try {
        const profile = await WorkerProfile.findOne({ _id: req.params.id, isActive: true, "availability.status": "Available", locationSharingEnabled: { $ne: false } })
            .populate("applicantId", "name phone profilePhoto")
            .populate("services", "name description")
            .lean();
        if (!profile) return res.status(404).json({ message: "Worker not found." });
        if (profile.applicantId?.profilePhoto) profile.profilePhoto = profile.applicantId.profilePhoto;
        res.json(profile);
    } catch (error) {
        res.status(400).json({ message: "Invalid worker ID." });
    }
});

// Record a worker call before opening the device dialer. This gives the administrator an audit trail of who called whom.
app.post("/api/marketplace/workers/:id/call", verifyApplicant, async (req, res) => {
    try {
        const worker = await WorkerProfile.findById(req.params.id).populate("applicantId", "name phone email");
        if (!worker || !worker.isActive) return res.status(404).json({ message: "Worker not found or unavailable." });
        if (!worker.applicantId?.phone) return res.status(400).json({ message: "This worker has no phone number." });
        if (String(worker.applicantId._id) === String(req.applicantId)) return res.status(400).json({ message: "You cannot call yourself." });
        const caller = await Applicant.findById(req.applicantId).select("name email phone").lean();
        if (!caller) return res.status(404).json({ message: "Caller account not found." });
        const call = await MarketplaceCall.create({
            workerId: worker._id, callerId: caller._id, workerApplicantId: worker.applicantId._id,
            phone: worker.applicantId.phone, source: String(req.body.source || "worker_card") === "worker_profile" ? "worker_profile" : "worker_card"
        });
        await Activity.create({
            message: `Marketplace call: ${caller.name || "Applicant"} called worker ${worker.applicantId.name || worker.displayName || "Worker"}.`,
            kind: "general", reference: String(call._id)
        });
        res.json({ message: "Call recorded.", phone: worker.applicantId.phone, callId: call._id });
    } catch (error) {
        console.error("Marketplace call tracking error:", error);
        res.status(400).json({ message: error.message || "Unable to record call." });
    }
});

// Applicant: create or update marketplace worker profile.
app.get("/api/marketplace/worker-profile", verifyApplicant, async (req, res) => {
    try {
        const profile = await WorkerProfile.findOne({ applicantId: req.applicantId })
            .populate("services")
            .populate("applicantId", "name phone profilePhoto")
            .lean();
        if (!profile) return res.status(404).json({ message: "Worker profile not found." });
        if (profile.applicantId?.profilePhoto) profile.profilePhoto = profile.applicantId.profilePhoto;
        res.json(profile);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: "Failed to load worker profile." });
    }
});

app.post("/api/marketplace/worker-profile", verifyApplicant, async (req, res) => {
    try {
        if (await WorkerProfile.exists({ applicantId: req.applicantId })) {
            return res.status(409).json({ message: "Worker profile already exists." });
        }
        const applicant = await Applicant.findById(req.applicantId).lean();
        if (!applicant) return res.status(404).json({ message: "Applicant account not found." });

        const services = Array.isArray(req.body.services) ? req.body.services : [];
        const gender = String(req.body.gender || "").trim();
        if (!["Male", "Female", "Other", "Prefer not to say"].includes(gender)) return res.status(400).json({ message: "Please select your gender." });
        const validServices = await ServiceCategory.countDocuments({ _id: { $in: services }, isActive: true });
        if (services.length && validServices !== services.length) return res.status(400).json({ message: "One or more selected services are invalid." });

        if (req.body.phone !== undefined) await Applicant.findByIdAndUpdate(req.applicantId, { phone: String(req.body.phone).trim() });

        // Active worker profiles must have current GPS coordinates. County/area are descriptive only;
        // nearby discovery is based on live GPS distance, never the registration area.
        const workerLocation = buildLocation(req.body.location);
        const workerCoords = workerLocation.coordinates?.coordinates;
        const locationSharingEnabled = req.body.locationSharingEnabled !== false;
        if (locationSharingEnabled && (!Array.isArray(workerCoords) || workerCoords.length !== 2)) return res.status(400).json({ message: "Allow current GPS location to create an active worker profile." });

        const profile = await WorkerProfile.create({
            applicantId: req.applicantId,
            displayName: String(req.body.displayName || applicant.name || "").trim(),
            gender,
            bio: req.body.bio,
            // Worker profiles use the applicant's Norvim profile photo automatically.
            profilePhoto: applicant.profilePhoto || undefined,
            services,
            customServices: Array.isArray(req.body.customServices) ? req.body.customServices.map(v => String(v).trim()).filter(Boolean).slice(0, 20) : [],
            skills: Array.isArray(req.body.skills) ? req.body.skills : [],
            experience: req.body.experience,
            location: workerLocation,
            locationSharingEnabled,
            locationUpdatedAt: Array.isArray(workerCoords) ? new Date() : null,
            availability: { ...(req.body.availability || {}), status: !locationSharingEnabled ? "Offline" : (req.body.availability?.status === "Busy" ? "Busy" : "Available") },
            pricing: req.body.pricing || undefined
        });
        await profile.populate("services");
        await Activity.create({
            message: `New marketplace worker profile created: ${profile.displayName || applicant.name || "Worker"}.`,
            kind: "general"
        });
        res.status(201).json({ message: "Worker profile created successfully.", profile });
    } catch (error) {
        console.error(error);
        res.status(400).json({ message: error.message || "Failed to create worker profile." });
    }
});

app.put("/api/marketplace/worker-profile", verifyApplicant, async (req, res) => {
    try {
        const updates = {};
        if (req.body.phone !== undefined) await Applicant.findByIdAndUpdate(req.applicantId, { phone: String(req.body.phone).trim() });
        ["displayName", "gender", "bio", "skills", "customServices", "experience", "availability", "pricing", "isActive"].forEach(field => {
            if (req.body[field] !== undefined) updates[field] = req.body[field];
        });
        const existingWorkerProfile = await WorkerProfile.findOne({ applicantId: req.applicantId }).select("isSuspended").lean();
        if (existingWorkerProfile?.isSuspended) { updates.isActive = false; return res.status(403).json({ message: "Your worker profile is suspended. You must request a review and receive admin approval before it can be reactivated." }); }
        if (req.body.gender !== undefined) {
            const gender = String(req.body.gender || "").trim();
            if (!["Male", "Female", "Other", "Prefer not to say"].includes(gender)) return res.status(400).json({ message: "Please select a valid gender." });
            updates.gender = gender;
        }
        if (req.body.locationSharingEnabled !== undefined) {
            updates.locationSharingEnabled = Boolean(req.body.locationSharingEnabled);
            if (!updates.locationSharingEnabled) {
                updates.location = buildLocation({});
                updates.locationUpdatedAt = null;
                updates["availability.status"] = "Offline";
            } else {
                const currentProfile = await WorkerProfile.findOne({ applicantId: req.applicantId }).select("availability.status").lean();
                if (currentProfile?.availability?.status === "Offline" && req.body.availability?.status !== "Busy") updates["availability.status"] = "Available";
            }
        }
        if (req.body.location !== undefined && req.body.locationSharingEnabled !== false) {
            updates.location = buildLocation(req.body.location);
            updates.locationUpdatedAt = new Date();
        }
        const applicant = await Applicant.findById(req.applicantId).select("profilePhoto").lean();
        if (!applicant) return res.status(404).json({ message: "Applicant account not found." });
        updates.profilePhoto = applicant.profilePhoto || null;
        if (req.body.services !== undefined) {
            if (!Array.isArray(req.body.services)) return res.status(400).json({ message: "Services must be an array." });
            const valid = await ServiceCategory.countDocuments({ _id: { $in: req.body.services }, isActive: true });
            if (valid !== req.body.services.length) return res.status(400).json({ message: "One or more selected services are invalid." });
            updates.services = req.body.services;
        }
        const profile = await WorkerProfile.findOneAndUpdate({ applicantId: req.applicantId }, { $set: updates }, { new: true, runValidators: true }).populate("services");
        if (!profile) return res.status(404).json({ message: "Worker profile not found." });
        res.json({ message: "Worker profile updated successfully.", profile });
    } catch (error) {
        console.error(error);
        res.status(400).json({ message: error.message || "Failed to update worker profile." });
    }
});

// Live worker location heartbeat. Location sharing is opt-in and can be
// switched off from the worker profile at any time.
app.get("/api/marketplace/location", verifyApplicant, async (req, res) => {
    try {
        const profile = await WorkerProfile.findOne({ applicantId: req.applicantId }).select("location locationSharingEnabled locationUpdatedAt availability.status").lean();
        if (!profile) return res.status(404).json({ message: "Worker profile not found." });
        res.json({ enabled: profile.locationSharingEnabled !== false, location: profile.location || {}, locationUpdatedAt: profile.locationUpdatedAt || null, availability: profile.availability || {} });
    } catch (error) {
        res.status(500).json({ message: "Unable to load location sharing status." });
    }
});

app.put("/api/marketplace/location", verifyApplicant, async (req, res) => {
    try {
        const profile = await WorkerProfile.findOne({ applicantId: req.applicantId });
        if (!profile) return res.status(404).json({ message: "Create a worker profile first." });
        const enabled = req.body.enabled !== false;
        if (!enabled) {
            profile.locationSharingEnabled = false;
            profile.location.coordinates = undefined;
            profile.locationUpdatedAt = null;
            profile.availability.status = "Offline";
            await profile.save();
            return res.json({ message: "Location sharing is off.", enabled: false });
        }
        const coords = normaliseCoords(req.body.coordinates || req.body);
        if (!coords) return res.status(400).json({ message: "A valid current GPS location is required." });
        profile.locationSharingEnabled = true;
        profile.location.coordinates = { type: "Point", coordinates: coords };
        if (profile.availability?.status === "Offline") profile.availability.status = "Available";
        if (req.body.county !== undefined) profile.location.county = String(req.body.county || "").trim();
        if (req.body.area !== undefined) profile.location.area = String(req.body.area || "").trim();
        profile.locationUpdatedAt = new Date();
        await profile.save();
        res.json({ message: "Location updated.", enabled: true, locationUpdatedAt: profile.locationUpdatedAt });
    } catch (error) {
        console.error("Marketplace location update error:", error);
        res.status(400).json({ message: error.message || "Unable to update location." });
    }
});

// Marketplace requests remain active for 30 days unless completed/cancelled/otherwise closed.
async function expireOldLabourRequests() {
    const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    try {
        await LabourRequest.updateMany(
            { status: "pending", createdAt: { $lt: cutoff } },
            { $set: { status: "expired" } }
        );
    } catch (error) {
        console.error("Labour request expiry check failed:", error);
    }
}

// Applicant: create a labour request.
app.post("/api/marketplace/requests", verifyApplicant, async (req, res) => {
    try {
        if (!req.body.title || !req.body.description) {
            return res.status(400).json({ message: "Title and description are required." });
        }

        await expireOldLabourRequests();
        const workerProfileForLock = await WorkerProfile.findOne({ applicantId: req.applicantId }).select("_id").lean();
        const activeBookingFilter = [{ requesterId: req.applicantId }];
        if (workerProfileForLock) activeBookingFilter.push({ workerId: workerProfileForLock._id });
        const unfinishedBooking = await LabourBooking.findOne({
            status: { $in: ["accepted", "in_progress"] },
            $or: activeBookingFilter
        }).populate("requestId", "title status").lean();
        if (unfinishedBooking) return res.status(409).json({ message: `You already have an accepted or in-progress labour job. Complete it before posting a new job.`, previousRequestId: unfinishedBooking.requestId?._id, previousTitle: unfinishedBooking.requestId?.title, previousStatus: unfinishedBooking.status, actionUrl: "applicant-dashboard.html#marketplaceBookings" });

        let requestedWorkerId = null;
        if (req.body.workerId) {
            const worker = await WorkerProfile.findOne({ _id: req.body.workerId, isActive: true, "availability.status": "Available", locationSharingEnabled: { $ne: false } });
            if (!worker) return res.status(400).json({ message: "Selected worker is unavailable." });
            requestedWorkerId = worker._id;
        }

        let serviceCategoryId = null;
        if (req.body.serviceCategoryId) {
            const category = await ServiceCategory.findOne({ _id: req.body.serviceCategoryId, isActive: true }).select("_id").lean();
            if (!category) return res.status(400).json({ message: "Selected service category is invalid." });
            serviceCategoryId = category._id;
        }

        const requestLocation = buildLocation(req.body.location);
        const requestCoords = requestLocation.coordinates?.coordinates;
        // A general labour request must have GPS so nearby matching is accurate.
        // A request for a specifically selected worker may proceed with county/area
        // fallback when GPS is temporarily unavailable; the selected worker is
        // notified directly and the request is never exposed as a nearby job.
        if (!Array.isArray(requestCoords) || requestCoords.length !== 2) {
            if (!requestedWorkerId) {
                return res.status(400).json({ message: "Use your current location before posting a labour request." });
            }
        }

        let budget = undefined;
        if (req.body.budget && typeof req.body.budget === "object") {
            const budgetType = String(req.body.budget.type || "negotiable").trim().toLowerCase();
            const allowedBudgetTypes = ["fixed", "hourly", "negotiable"];
            if (!allowedBudgetTypes.includes(budgetType)) return res.status(400).json({ message: "Budget type must be Fixed, Hourly or Negotiable." });
            const amountRaw = req.body.budget.amount;
            const amount = amountRaw === "" || amountRaw === null || amountRaw === undefined ? undefined : Number(amountRaw);
            if (amount !== undefined && (!Number.isFinite(amount) || amount < 0)) return res.status(400).json({ message: "Budget amount must be a valid non-negative amount." });
            if (budgetType !== "negotiable" && amount === undefined) return res.status(400).json({ message: "Enter a budget amount or choose Negotiable." });
            budget = { type: budgetType, ...(amount !== undefined ? { amount } : {}) };
        }

        const request = await LabourRequest.create({
            requesterId: req.applicantId,
            requestedWorkerId,
            serviceCategoryId,
            title: String(req.body.title).trim(),
            description: String(req.body.description).trim(),
            location: requestLocation,
            budget
        });
        await Activity.create({ message: `New marketplace labour request: ${request.title}`, kind: "general" });
        try {
            // If a customer selected a worker directly, notify only that worker.
            if (requestedWorkerId) {
                const selected = await WorkerProfile.findOne({ _id: requestedWorkerId, isActive: true }).select("applicantId").lean();
                if (selected?.applicantId) await notifyApplicant(selected.applicantId, `🔔 You were selected for a labour request: ${request.title}. Open your Worker Dashboard to review it.`);
            }
            const workers = await WorkerProfile.find({ applicantId: { $ne: req.applicantId }, isActive: true, locationSharingEnabled: { $ne: false }, "availability.status": "Available" }).select("applicantId availability location services").lean();
            if (workers.length && requestCoords) {
                const rc = request.location?.coordinates?.coordinates;
                const rLng = Number(rc?.[0]), rLat = Number(rc?.[1]);
                const rad = v => v * Math.PI / 180;
                const distanceKm = (a,b,c,d) => { const y=rad(d-b), x=rad(c-a), z=Math.sin(y/2)**2+Math.cos(rad(b))*Math.cos(rad(d))*Math.sin(x/2)**2; return 6371*2*Math.atan2(Math.sqrt(z),Math.sqrt(1-z)); };
                for (const worker of workers) {
                    const wc = worker.location?.coordinates?.coordinates;
                    const wLng = Number(wc?.[0]), wLat = Number(wc?.[1]);
                    if (![rLng,rLat,wLng,wLat].every(Number.isFinite)) continue;
                    const distance = distanceKm(wLng,wLat,rLng,rLat);
                    if (distance <= Number(worker.availability?.serviceRadiusKm || 10)) await notifyApplicant(worker.applicantId, `🔔 New marketplace opportunity: ${request.title} · ${distance.toFixed(1)} km away.`);
                }
            }
        } catch (notificationError) { console.error("Premium opportunity notification error:", notificationError.message); }
        res.status(201).json({ message: "Labour request posted successfully.", request });
    } catch (error) {
        console.error(error);
        res.status(400).json({ message: error.message || "Failed to post labour request." });
    }
});

// The owner may cancel a pending post only when no worker has requested it.
app.post("/api/marketplace/my-requests/:id/cancel", verifyApplicant, async (req, res) => {
  try {
    const request = await LabourRequest.findOne({ _id: req.params.id, requesterId: req.applicantId });
    if (!request) return res.status(404).json({ message: "Marketplace job not found." });
    if (request.status !== "pending" || (request.interestedWorkerIds || []).length) return res.status(409).json({ message: "You can cancel this post only while it is open and no worker has requested it." });
    const booking = await LabourBooking.exists({ requestId: request._id });
    if (booking) return res.status(409).json({ message: "This post already has a booking and cannot be cancelled this way." });
    request.status = "cancelled"; await request.save();
    res.json({ message: "Marketplace post cancelled." });
  } catch (error) { res.status(400).json({ message: error.message || "Unable to cancel marketplace post." }); }
});

// Applicant: delete their own marketplace work post. Only open/closed-without-work posts can be removed.
app.delete("/api/marketplace/my-requests/:id", verifyApplicant, async (req, res) => {
    try {
        const request = await LabourRequest.findOne({ _id: req.params.id, requesterId: req.applicantId });
        if (!request) return res.status(404).json({ message: "Marketplace job not found." });
        const cancellationReport = await CancellationReport.findOne({ requestId: request._id }).sort({ createdAt: -1 }).lean();
        const cancellationSolved = !!cancellationReport && ["cleared", "fine_applied"].includes(cancellationReport.status);
        const canDeleteCompleted = request.status === "completed";
        const canDeleteAccidental = ["pending", "cancelled"].includes(request.status) && (request.interestedWorkerIds || []).length === 0;
        const canDeleteCancelled = request.status === "cancelled" && cancellationSolved;
        if (!canDeleteCompleted && !canDeleteCancelled && !canDeleteAccidental && request.status !== "expired") {
            if (request.status === "cancelled") {
                return res.status(409).json({ message: "This cancelled marketplace job cannot be deleted until an administrator decides the cancellation report." });
            }
            return res.status(409).json({ message: "This marketplace job cannot be deleted until it is completed or its cancellation dispute is solved." });
        }
        const booking = await LabourBooking.findOne({ requestId: request._id }).select("_id status").lean();
        if (booking && !["cancelled", "completed"].includes(booking.status)) return res.status(409).json({ message: "This marketplace job has an active booking and cannot be deleted yet." });
        // Cancellation reports are retained until the admin has resolved the dispute.
        if (cancellationReport && !cancellationSolved) return res.status(409).json({ message: "The cancellation report is still awaiting an administrator decision." });
        await CancellationReport.deleteMany({ requestId: request._id });
        if (booking && ["cancelled", "completed"].includes(booking.status)) await LabourBooking.deleteOne({ _id: booking._id });
        await LabourRequest.deleteOne({ _id: request._id });
        await Activity.create({ message: `Applicant deleted marketplace job #${String(request._id).slice(-6)}.`, kind: "general" });
        res.json({ message: "Marketplace job deleted." });
    } catch (error) {
        res.status(400).json({ message: error.message || "Failed to delete marketplace job." });
    }
});

// Worker: request an open labour job immediately. The worker's existing profile is attached.
app.post("/api/marketplace/requests/:id/request", verifyApplicant, async (req, res) => {
    try {
        const worker = await WorkerProfile.findOne({ applicantId: req.applicantId, isActive: true });
        if (!worker) return res.status(404).json({ message: "Create a worker profile first." });
        const targetRequest = await LabourRequest.findById(req.params.id).select("requesterId status");
        if (targetRequest && String(targetRequest.requesterId) === String(req.applicantId)) return res.status(403).json({ message: "You cannot request a job you posted." });
        const activeBooking = await LabourBooking.exists({ workerId: worker._id, status: { $in: ["accepted", "in_progress"] } });
        if (activeBooking) return res.status(409).json({ message: "You already have an accepted or in-progress labour job. Complete it before requesting another job." });
        if (worker.availability?.status !== "Available") return res.status(400).json({ message: "Set your worker status to Available first." });
        const request = await LabourRequest.findOne({ _id: req.params.id, status: "pending" });
        if (!request) return res.status(404).json({ message: "This labour request is no longer available." });
        if (String(request.requesterId) === String(req.applicantId)) return res.status(400).json({ message: "You cannot request your own labour post." });
        if (request.interestedWorkerIds?.some(id => String(id) === String(worker._id))) return res.status(409).json({ message: "You have already requested this job." });
        await LabourRequest.updateOne({ _id: request._id, status: "pending" }, { $addToSet: { interestedWorkerIds: worker._id } });
        await notifyApplicant(request.requesterId, `A worker has requested your labour job: ${request.title}`, { title: "Worker requested your job", url: "/marketplace.html", tag: `market-request-${request._id}-${worker._id}` });
        res.json({ message: "You have requested this job successfully.", requested: true, requestId: request._id });
    } catch (error) {
        console.error("Labour job request error:", error);
        res.status(400).json({ message: error.message || "Failed to request this job." });
    }
});

// Worker: cancel their request for an open labour job.
app.delete("/api/marketplace/requests/:id/request", verifyApplicant, async (req, res) => {
    try {
        const worker = await WorkerProfile.findOne({ applicantId: req.applicantId, isActive: true });
        if (!worker) return res.status(404).json({ message: "Worker profile not found." });
        const request = await LabourRequest.findOneAndUpdate(
            { _id: req.params.id, status: "pending", interestedWorkerIds: worker._id },
            { $pull: { interestedWorkerIds: worker._id } },
            { new: true }
        );
        if (!request) return res.status(404).json({ message: "Your job request was not found or is no longer open." });
        res.json({ message: "Job request cancelled.", requested: false });
    } catch (error) {
        res.status(400).json({ message: "Failed to cancel job request." });
    }
});

// Marketplace labour requests are visible only to logged-in, available workers.
// Customers manage their own requests from the applicant dashboard.
app.get("/api/marketplace/requests", async (req, res) => {
    try {
        await expireOldLabourRequests();
        const token = req.headers.authorization?.split(" ")[1];
        if (!token) return res.json([]);
        let decoded;
        try { decoded = jwt.verify(token, JWT_SECRET); } catch (_) { return res.json([]); }
        if (decoded.role !== "applicant" || !decoded.id) return res.json([]);

        const worker = await WorkerProfile.findOne({ applicantId: decoded.id, isActive: true }).lean();
        if (!worker || worker.locationSharingEnabled === false || worker.availability?.status !== "Available") return res.json([]);
        // Prefer the browser's current location (if supplied); otherwise use the saved worker profile location.
        const liveLng = Number(req.query.lng), liveLat = Number(req.query.lat);
        const hasLiveCoords = Number.isFinite(liveLng) && Number.isFinite(liveLat) && liveLng >= -180 && liveLng <= 180 && liveLat >= -90 && liveLat <= 90;
        const savedCoords = worker.location?.coordinates?.coordinates;
        const coords = hasLiveCoords ? [liveLng, liveLat] : savedCoords;
        if (!(Array.isArray(coords) && coords.length === 2 && coords.every(v => Number.isFinite(Number(v))))) return res.json([]);
        if (!Array.isArray(worker.services) || !worker.services.length) return res.json([]);

        const radiusKm = Math.min(Math.max(Number(req.query.radiusKm) || Number(worker.availability?.serviceRadiusKm) || 25, 1), 500);
        const filter = {
            status: "pending",
            requesterId: { $ne: decoded.id },
            $or: [
                { requestedWorkerId: worker._id },
                { requestedWorkerId: null, serviceCategoryId: { $in: worker.services } },
                // Legacy requests without a category remain visible to available workers nearby.
                { requestedWorkerId: null, serviceCategoryId: null }
            ],
            "location.coordinates": {
                $near: {
                    $geometry: { type: "Point", coordinates: [Number(coords[0]), Number(coords[1])] },
                    $maxDistance: radiusKm * 1000
                }
            }
        };

        const requests = await LabourRequest.find(filter)
            .populate("serviceCategoryId", "name")
            .select("title description location.area location.county location.coordinates budget status createdAt requestedWorkerId interestedWorkerIds serviceCategoryId")
            .limit(50)
            .lean();

        const toRad = value => value * Math.PI / 180;
        const distanceKm = (lng1, lat1, lng2, lat2) => {
            const dLat = toRad(lat2 - lat1), dLng = toRad(lng2 - lng1);
            const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
            return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        };
        for (const request of requests) {
            const rc = request.location?.coordinates?.coordinates;
            const lng = Number(rc?.[0]), lat = Number(rc?.[1]);
            request.distanceKm = Number.isFinite(lng) && Number.isFinite(lat)
                ? Math.round(distanceKm(Number(coords[0]), Number(coords[1]), lng, lat) * 10) / 10
                : null;
            request.requested = String(request.requestedWorkerId || "") === String(worker._id) || (Array.isArray(request.interestedWorkerIds) && request.interestedWorkerIds.some(id => String(id) === String(worker._id)));
            delete request.requestedWorkerId;
            delete request.interestedWorkerIds;
            if (request.location?.coordinates) delete request.location.coordinates;
        }
        requests.sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity));
        res.json(requests);
    } catch (error) {
        console.error("Marketplace worker-only labour requests error:", error);
        res.status(500).json({ message: "Failed to load nearby labour requests." });
    }
});

// Worker: check whether the logged-in worker has already requested a job.
app.get("/api/marketplace/requests/:id/request-status", verifyApplicant, async (req, res) => {
    try {
        const worker = await WorkerProfile.findOne({ applicantId: req.applicantId, isActive: true }).select("_id").lean();
        if (!worker) return res.json({ requested: false, hasProfile: false });
        const request = await LabourRequest.findOne({ _id: req.params.id, status: "pending", interestedWorkerIds: worker._id }).select("_id").lean();
        res.json({ requested: !!request, hasProfile: true });
    } catch (error) {
        res.status(400).json({ message: "Unable to check request status." });
    }
});

// Applicant: own labour requests.
app.get("/api/marketplace/my-requests", verifyApplicant, async (req, res) => {
    try {
        await expireOldLabourRequests();
        const requests = await LabourRequest.find({ requesterId: req.applicantId })
            .populate("serviceCategoryId", "name")
            .populate({ path: "workerId", populate: [{ path: "services", select: "name" }, { path: "applicantId", select: "name phone" }] })
            .populate({ path: "interestedWorkerIds", populate: [{ path: "services", select: "name" }, { path: "applicantId", select: "name phone profilePhoto" }] })
            .sort({ createdAt: -1 })
            .lean();
        const requestIds = requests.map(r => r._id);
        const reports = requestIds.length ? await CancellationReport.find({ requestId: { $in: requestIds } })
            .select("requestId status fineAmount decidedAt adminNote")
            .sort({ createdAt: -1 }).lean() : [];
        const reportByRequest = new Map();
        for (const report of reports) { if (!reportByRequest.has(String(report.requestId))) reportByRequest.set(String(report.requestId), report); }
        const enriched = requests.map(request => {
            const cancellationReport = reportByRequest.get(String(request._id)) || null;
            const cancellationSolved = !!cancellationReport && ["cleared", "fine_applied"].includes(cancellationReport.status);
            return { ...request, cancellationReport, cancellationSolved, solved: request.status === "completed" || cancellationSolved };
        });
        res.json(enriched);
    } catch (error) {
        res.status(500).json({ message: "Failed to load your labour requests." });
    }
});

// Worker: nearby open requests matching one of their services.
app.get("/api/marketplace/worker-requests", verifyApplicant, async (req, res) => {
    try {
        await expireOldLabourRequests();
        const worker = await WorkerProfile.findOne({ applicantId: req.applicantId, isActive: true });
        if (!worker) return res.status(404).json({ message: "Create a worker profile first." });
        const activeWorkerBooking = await LabourBooking.exists({ workerId: worker._id, status: { $in: ["accepted", "in_progress"] } });
        if (activeWorkerBooking) return res.json([]);
        if (worker.locationSharingEnabled === false) return res.json([]);
        if (!worker.services.length) return res.json([]);

        const filter = {
            status: "pending",
            requesterId: { $ne: req.applicantId },
            $or: [
                { requestedWorkerId: worker._id },
                { requestedWorkerId: null, serviceCategoryId: { $in: worker.services } },
                { requestedWorkerId: null, serviceCategoryId: null }
            ]
        };
        const coords = worker.location?.coordinates?.coordinates;
        if (!(Array.isArray(coords) && coords.length === 2 && Number.isFinite(Number(coords[0])) && Number.isFinite(Number(coords[1])))) {
            return res.status(400).json({ message: "Your current location is required before nearby labour requests can be shown." });
        }
        if (Array.isArray(coords) && coords.length === 2) {
            filter["location.coordinates"] = {
                $near: {
                    $geometry: { type: "Point", coordinates: coords },
                    $maxDistance: (worker.availability?.serviceRadiusKm || 10) * 1000
                }
            };
        }
        const requests = await LabourRequest.find(filter)
            .populate("serviceCategoryId", "name")
            .populate("requesterId", "name phone profilePhoto")
            .select("title description location budget status createdAt requestedWorkerId interestedWorkerIds")
            .limit(50)
            .sort({ createdAt: -1 })
            .lean();

        // Distance is calculated automatically from the worker's saved GPS point
        // and each request's saved GPS point. It is never entered manually.
        const workerLng = Number(coords?.[0]);
        const workerLat = Number(coords?.[1]);
        const hasWorkerCoords = Number.isFinite(workerLng) && Number.isFinite(workerLat);
        const toRad = value => value * Math.PI / 180;
        const distanceKm = (lng1, lat1, lng2, lat2) => {
            const dLat = toRad(lat2 - lat1);
            const dLng = toRad(lng2 - lng1);
            const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
            return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        };
        for (const request of requests) {
            const rc = request.location?.coordinates?.coordinates;
            const lng = Number(rc?.[0]);
            const lat = Number(rc?.[1]);
            if (hasWorkerCoords && Number.isFinite(lng) && Number.isFinite(lat)) {
                request.distanceKm = Math.round(distanceKm(workerLng, workerLat, lng, lat) * 10) / 10;
            } else {
                request.distanceKm = null;
            }
        }
        requests.sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity));
        res.json(requests);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: "Failed to load nearby labour requests." });
    }
});

// Requester: choose one worker who requested the job.
app.put("/api/marketplace/requests/:id/accept-worker", verifyApplicant, async (req, res) => {
    try {
        const request = await LabourRequest.findOne({ _id: req.params.id, requesterId: req.applicantId, status: "pending" });
        if (!request) return res.status(404).json({ message: "Labour request not found or no longer pending." });
        const worker = await WorkerProfile.findOne({ _id: req.body.workerId, isActive: true }).populate("applicantId", "name phone");
        if (!worker || !request.interestedWorkerIds.some(id => String(id) === String(worker._id))) return res.status(400).json({ message: "That worker has not requested this labour job." });
        const booking = await LabourBooking.create({ requestId: request._id, requesterId: request.requesterId, workerId: worker._id });
        request.workerId = worker._id; request.requestedWorkerId = worker._id; request.status = "accepted"; request.interestedWorkerIds = []; await request.save();
        worker.availability.status = "Busy"; await worker.save();
        await notifyApplicant(worker.applicantId?._id, `You have been selected for the labour request: ${request.title}. Open your Worker Dashboard to accept and start the job.`);
        await notifyApplicant(request.requesterId, `Worker ${worker.applicantId?.name || "selected worker"} has been selected. Waiting for the worker to accept the assignment.`);
        res.json({ message: "Worker selected successfully.", request, booking });
    } catch (error) { res.status(400).json({ message: error.message || "Failed to select worker." }); }
});

// Worker: accept a pending request assigned atomically to this worker.
app.put("/api/marketplace/requests/:id/accept", verifyApplicant, async (req, res) => {
    try {
        const worker = await WorkerProfile.findOne({ applicantId: req.applicantId, isActive: true });
        if (!worker) return res.status(404).json({ message: "Worker profile not found." });
        if (worker.availability.status !== "Available") return res.status(400).json({ message: "Set your worker status to Available first." });

        const request = await LabourRequest.findOneAndUpdate(
            { _id: req.params.id, status: "pending", $or: [{ requestedWorkerId: worker._id }, { interestedWorkerIds: worker._id }] },
            { $set: { workerId: worker._id, requestedWorkerId: worker._id, status: "accepted" }, $pull: { interestedWorkerIds: worker._id } },
            { new: true }
        );
        if (!request) return res.status(409).json({ message: "This request is no longer available." });

        const booking = await LabourBooking.findOneAndUpdate({ requestId: request._id }, { $setOnInsert: { requesterId: request.requesterId, workerId: worker._id, status: "accepted" } }, { upsert: true, new: true });
        worker.availability.status = "Busy"; await worker.save();
        await notifyApplicant(request.requesterId, "A worker has accepted your labour request.");
        res.json({ message: "Request accepted.", request, booking });
    } catch (error) {
        console.error(error);
        res.status(400).json({ message: error.message || "Failed to accept request." });
    }
});

// Worker: decline a request (it remains available to other workers).
app.put("/api/marketplace/requests/:id/decline", verifyApplicant, async (req, res) => {
    try {
        const worker = await WorkerProfile.findOne({ applicantId: req.applicantId, isActive: true });
        if (!worker) return res.status(404).json({ message: "Worker profile not found." });
        const request = await LabourRequest.findOne({ _id: req.params.id, status: "pending", $or: [{ requestedWorkerId: null }, { requestedWorkerId: worker._id }] });
        if (!request) return res.status(404).json({ message: "Request not found or already assigned." });
        res.json({ message: "Request declined for you." });
    } catch (error) {
        res.status(400).json({ message: "Invalid request ID." });
    }
});

// Worker/customer: advance a booking through its lifecycle, with ownership checks.

app.post("/api/marketplace/bookings/:id/pay", verifyApplicant, async (req, res) => {
  try {
    if (!paystackConfigured()) return res.status(503).json({ message: "Payments are not configured yet." });
    const booking = await LabourBooking.findById(req.params.id);
    if (!booking) return res.status(404).json({ message: "Booking not found." });
    if (String(booking.requesterId) !== String(req.applicantId)) return res.status(403).json({ message: "Only the customer can pay for this booking." });
    if (booking.status !== "in_progress") return res.status(400).json({ message: "The worker must start the work before you can pay." });
    if (["paid", "outside_norvim", "pending"].includes(booking.paymentStatus)) return res.status(409).json({ message: booking.paymentStatus === "pending" ? "A payment is already being processed for this booking." : "This booking has already been paid or recorded." });
    const amount = Number(req.body.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000) return res.status(400).json({ message: "Enter a valid agreed job amount." });
    const commissionPercent = Number(process.env.NORVIM_COMMISSION_PERCENT || 10);
    const commissionAmount = Math.round(amount * commissionPercent) / 100;
    const workerEarnings = Math.round((amount - commissionAmount) * 100) / 100;
    const applicant = await Applicant.findById(req.applicantId).select("name email phone");
    const reference = `norvim-job-${booking._id}-${Date.now()}`.toLowerCase();
    booking.agreedAmount = amount; booking.commissionPercent = commissionPercent; booking.commissionAmount = commissionAmount; booking.workerEarnings = workerEarnings; booking.paymentStatus = "pending"; booking.paymentReference = reference;
    await booking.save();
    const payment = await PaymentTransaction.create({ applicantId: applicant._id, type: "marketplace_payment", product: "booking", bookingId: booking._id, amount, reference, metadata: { commissionPercent, commissionAmount, workerEarnings } });
    try {
      const { charge, chargePhone } = await createMpesaCharge({ email: applicant.email, amount, phone: applicant.phone, reference, metadata: { norvimType: "marketplace_payment", bookingId: String(booking._id), applicantId: String(applicant._id) } });
      payment.providerResponse = charge.data || charge; await payment.save();
      res.json({ message: charge.data?.display_text || "Complete the M-PESA authorization on your phone.", reference, amount, commissionAmount, workerEarnings, status: charge.data?.status || "pending", paystackMode: paystackMode(), chargedPhone: chargePhone });
    } catch (chargeError) {
      payment.status = "failed"; payment.providerResponse = { message: chargeError.message }; await payment.save();
      booking.paymentStatus = "failed"; await booking.save();
      await upsertPaymentActivity(payment, `Marketplace payment initiation failed: KSh ${amount.toLocaleString()} · ${chargeError.message}`);
      throw chargeError;
    }
  } catch (error) { res.status(400).json({ message: error.message || "Unable to start payment." }); }
});

app.post("/api/marketplace/bookings/:id/paid-outside-norvim", verifyApplicant, async (req, res) => {
    try {
        const booking = await LabourBooking.findById(req.params.id);
        if (!booking) return res.status(404).json({ message: "Booking not found." });
        if (String(booking.requesterId) !== String(req.applicantId)) return res.status(403).json({ message: "Only the person who posted the labour request can use this option." });
        if (booking.status !== "in_progress") return res.status(400).json({ message: "The worker must start the work before payment can be recorded." });
        if (["paid", "outside_norvim", "pending"].includes(booking.paymentStatus)) return res.status(409).json({ message: booking.paymentStatus === "pending" ? "A Norvim payment is already being processed for this booking." : "This booking has already been paid or recorded." });
        if (booking.paymentStatus === "outside_norvim") return res.status(409).json({ message: "Outside-Norvim payment has already been recorded for this booking." });

        const FINE_AMOUNT = 150;
        const reference = `norvim-outside-payment-fine-${booking._id}-${Date.now()}`.toLowerCase();
        const applicant = await Applicant.findById(req.applicantId);
        if (!applicant) return res.status(404).json({ message: "Applicant account not found." });

        applicant.balance = Number(applicant.balance || 0) - FINE_AMOUNT;
        await applicant.save();
        booking.paymentStatus = "outside_norvim";
        booking.outsideNorvimFineAmount = FINE_AMOUNT;
        booking.outsideNorvimFineReference = reference;
        booking.paymentReference = reference;
        await booking.save();

        await AccountTransaction.create({
            applicantId: applicant._id,
            type: "cancellation_fine",
            amount: -FINE_AMOUNT,
            balanceAfter: applicant.balance,
            description: "KSh 150 fine for reporting that the worker was paid outside Norvim",
            bookingId: booking._id,
            paymentReference: reference
        });
        await PaymentTransaction.create({
            applicantId: applicant._id,
            type: "marketplace_fine",
            product: "norvim_revenue",
            bookingId: booking._id,
            amount: FINE_AMOUNT,
            reference,
            status: "success",
            metadata: { reason: "paid_outside_norvim", bookingId: String(booking._id), platformEarnings: FINE_AMOUNT }
        });
        const admin = await Admin.findOne().sort({ createdAt: 1 });
        if (admin) { admin.balance = Number(admin.balance || 0) + FINE_AMOUNT; await admin.save(); }
        await Activity.create({ message: `KSh 150 outside-Norvim payment fine applied to ${applicant.name || "an applicant"} for marketplace booking #${String(booking._id).slice(-6)}.`, kind: "payment", reference });
        await notifyApplicant(booking.workerId ? (await WorkerProfile.findById(booking.workerId))?.applicantId : null, `The customer reported paying you outside Norvim. A KSh 150 Norvim fine was applied to the customer account.`);
        res.json({ message: "Outside-Norvim payment recorded. A KSh 150 fine has been applied. You can now mark the job complete.", fineAmount: FINE_AMOUNT, balance: applicant.balance, booking });
    } catch (error) {
        console.error("Outside-Norvim payment error:", error);
        res.status(400).json({ message: error.message || "Unable to record outside-Norvim payment." });
    }
});

app.put("/api/marketplace/bookings/:id/status", verifyApplicant, async (req, res) => {
    try {
        const allowed = ["in_progress", "completed", "cancelled"];
        const nextStatus = String(req.body.status || "");
        if (!allowed.includes(nextStatus)) return res.status(400).json({ message: "Invalid booking status." });

        const booking = await LabourBooking.findById(req.params.id);
        if (!booking) return res.status(404).json({ message: "Booking not found." });

        const worker = await WorkerProfile.findOne({ _id: booking.workerId, applicantId: req.applicantId });
        const isRequester = String(booking.requesterId) === String(req.applicantId);
        if (!worker && !isRequester) return res.status(403).json({ message: "You do not have access to this booking." });
        if (booking.status === "completed" || booking.status === "cancelled") return res.status(400).json({ message: `This booking is already ${booking.status}.` });
        if (nextStatus === "in_progress" && !worker) return res.status(403).json({ message: "Only the worker can start the work." });
        if (nextStatus === "completed" && !isRequester) return res.status(403).json({ message: "Only the person who posted the labour request can mark the work as completed." });
        if (nextStatus === "completed" && booking.status !== "in_progress") return res.status(400).json({ message: "The worker must start the work before it can be marked completed." });
        if (nextStatus === "completed" && !["paid", "outside_norvim"].includes(booking.paymentStatus)) return res.status(400).json({ message: "Payment must be completed before you can mark this labour job as complete." });

        if (nextStatus === "cancelled") {
            const reason = String(req.body.cancellationReason || "").trim();
            if (reason.length < 5) return res.status(400).json({ message: "Please provide a cancellation reason (at least 5 characters)." });
            // Make cancellation atomic so two participants cannot both successfully cancel
            // the same booking at the same time. Either participant may cancel an active booking.
            const cancelled = await LabourBooking.findOneAndUpdate(
                { _id: booking._id, status: { $in: ["accepted", "in_progress"] } },
                { $set: { status: "cancelled", cancellationReason: reason.slice(0, 500), cancelledBy: req.applicantId, cancelledAt: new Date() } },
                { new: true }
            );
            if (!cancelled) return res.status(409).json({ message: "This booking has already been cancelled or completed. Refresh the page and try again." });
            await LabourRequest.findByIdAndUpdate(booking.requestId, { $set: { status: "cancelled" } });
            if (worker) { worker.availability.status = "Available"; await worker.save(); }
            else { const bookedWorker = await WorkerProfile.findById(booking.workerId); if (bookedWorker) { bookedWorker.availability.status = "Available"; await bookedWorker.save(); } }
            const otherParty = worker ? cancelled.requesterId : (await WorkerProfile.findById(cancelled.workerId))?.applicantId;
            if (otherParty) await notifyApplicant(otherParty, `Your labour booking was cancelled. Reason: ${cancelled.cancellationReason}`);
            return res.json({ message: "Booking cancelled and the reason has been recorded.", booking: cancelled });
        }

        booking.status = nextStatus;
        if (nextStatus === "in_progress") {
            booking.startedAt = new Date();
            await LabourRequest.findByIdAndUpdate(booking.requestId, { status: "in_progress" });
        }
        if (nextStatus === "completed") {
            booking.completedAt = new Date();
            await LabourRequest.findByIdAndUpdate(booking.requestId, { status: "completed" });
            const bookedWorker = await WorkerProfile.findById(booking.workerId);
            if (bookedWorker) { bookedWorker.availability.status = "Available"; await bookedWorker.save(); }
        }
        await booking.save();
        if (nextStatus === "completed" && booking.paymentStatus === "paid") {
            try { await payoutWorkerForBooking(booking); }
            catch (payoutError) { console.error("Worker wallet credit pending:", payoutError.message); }
            await booking.populate({ path: "workerId", populate: { path: "applicantId", select: "name balance" } });
        }
        const otherParty = worker ? booking.requesterId : (await WorkerProfile.findById(booking.workerId))?.applicantId;
        await notifyApplicant(otherParty, `Labour booking status changed to ${nextStatus.replace("_", " ")}.`);
        res.json({ message: "Booking status updated.", booking });
    } catch (error) {
        console.error(error);
        res.status(400).json({ message: error.message || "Failed to update booking." });
    }
});

// Report a cancelled booking. Only the party who did not cancel can report it.
app.post("/api/marketplace/bookings/:id/report-cancellation", verifyApplicant, async (req, res) => {
    try {
        const message = String(req.body.message || "").trim();
        if (message.length < 5) return res.status(400).json({ message: "Please explain why you are reporting this cancellation." });
        const booking = await LabourBooking.findById(req.params.id);
        if (!booking || booking.status !== "cancelled") return res.status(404).json({ message: "Cancelled booking not found." });
        const requesterIsReporter = String(booking.requesterId) === String(req.applicantId);
        const workerProfile = await WorkerProfile.findById(booking.workerId).select("applicantId").lean();
        const workerApplicantId = workerProfile?.applicantId ? String(workerProfile.applicantId) : null;
        if (!requesterIsReporter && workerApplicantId !== String(req.applicantId)) return res.status(403).json({ message: "You are not a participant in this booking." });
        const existing = await CancellationReport.findOne({ bookingId: booking._id });
        if (existing) return res.status(409).json({ message: "This cancellation has already been reported." });
        // Normally the report concerns the person who cancelled. If the job owner is
        // reporting an issue after cancelling their own job, the report is addressed to
        // the worker so the administrator can still review the dispute.
        let reportedApplicantId = String(booking.cancelledBy || "");
        if (reportedApplicantId === String(req.applicantId) || !reportedApplicantId) {
            reportedApplicantId = workerApplicantId;
        }
        if (!reportedApplicantId) return res.status(400).json({ message: "The other participant could not be identified for this report." });
        const report = await CancellationReport.create({
            bookingId: booking._id, requestId: booking.requestId, reporterId: req.applicantId,
            reportedApplicantId, message: message.slice(0, 1500)
        });
        await Activity.create({ message: `A marketplace cancellation was reported for booking #${String(booking._id).slice(-6)}.` });
        res.status(201).json({ message: "Cancellation report submitted for review.", report });
    } catch (error) {
        res.status(400).json({ message: error.message || "Failed to submit cancellation report." });
    }
});

app.get("/api/marketplace/bookings/:id/cancellation-report", verifyApplicant, async (req, res) => {
    try {
        const booking = await LabourBooking.findById(req.params.id);
        if (!booking) return res.status(404).json({ message: "Booking not found." });
        if (String(booking.requesterId) !== String(req.applicantId) && String((await WorkerProfile.findById(booking.workerId))?.applicantId) !== String(req.applicantId)) return res.status(403).json({ message: "Not authorized." });
        const report = await CancellationReport.findOne({ bookingId: booking._id }).lean();
        res.json({ report });
    } catch (error) { res.status(500).json({ message: "Failed to load cancellation report." }); }
});

app.delete("/api/marketplace/bookings/:id", verifyApplicant, async (req, res) => {
  try {
    const worker = await WorkerProfile.findOne({ applicantId: req.applicantId }).select("_id").lean();
    const booking = await LabourBooking.findOne({ _id: req.params.id, $or: [{ requesterId: req.applicantId }, ...(worker ? [{ workerId: worker._id }] : [])] });
    if (!booking) return res.status(404).json({ message: "Booking not found in your account." });
    if (!["cancelled", "completed"].includes(booking.status)) return res.status(409).json({ message: "Only completed or cancelled bookings can be deleted." });
    const report = await CancellationReport.findOne({ bookingId: booking._id }).lean();
    if (report && !["cleared", "fine_applied"].includes(report.status)) return res.status(409).json({ message: "This booking cannot be deleted while its cancellation dispute is under review." });
    await CancellationReport.deleteMany({ bookingId: booking._id });
    await LabourBooking.deleteOne({ _id: booking._id });
    res.json({ message: "Booking deleted from your dashboard." });
  } catch (error) { res.status(400).json({ message: error.message || "Unable to delete booking." }); }
});

app.get("/api/marketplace/bookings", verifyApplicant, async (req, res) => {
    try {
        const worker = await WorkerProfile.findOne({ applicantId: req.applicantId });
        const workerIds = worker ? [worker._id] : [];
        const bookings = await LabourBooking.find({ $or: [{ requesterId: req.applicantId }, { workerId: { $in: workerIds } }] })
            .populate("requestId")
            .populate("workerId")
            .populate("requesterId", "name phone")
            .sort({ createdAt: -1 })
            .lean();
        const reportIds = bookings.map(b => b._id);
        const reports = reportIds.length ? await CancellationReport.find({ bookingId: { $in: reportIds } }).select("bookingId status fineAmount").lean() : [];
        const reportMap = new Map(reports.map(r => [String(r.bookingId), r]));
        for (const b of bookings) {
            b.cancelledByMe = String(b.cancelledBy || "") === String(req.applicantId);
            b.isRequester = String(b.requesterId?._id || b.requesterId || "") === String(req.applicantId);
            b.cancellationReport = reportMap.get(String(b._id)) || null;
        }
        res.json(bookings);
    } catch (error) {
        res.status(500).json({ message: "Failed to load bookings." });
    }
});

// =============================================================
// Norvim homepage media (admin-managed; stored on Cloudinary)

app.get("/api/homepage-media", async (req, res) => {
  try {
    const media = await HomepageMedia.find({ status: "published" })
      .sort({ featured: -1, sortOrder: 1, createdAt: -1 })
      .limit(30)
      .lean();
    res.json(media);
  } catch (error) {
    res.status(500).json({ message: "Failed to load homepage media." });
  }
});

app.get("/api/admin/homepage-media", adminAuth, async (req, res) => {
  try {
    const media = await HomepageMedia.find({})
      .sort({ featured: -1, sortOrder: 1, createdAt: -1 })
      .limit(500)
      .lean();
    res.json(media);
  } catch (error) {
    res.status(500).json({ message: "Failed to load homepage media." });
  }
});

app.post("/api/admin/homepage-media", adminAuth, uploadHomepageMedia.single("media"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ message: "Please choose a picture or video." });

    const isVideo = req.file.mimetype.startsWith("video/");
    const resourceType = isVideo ? "video" : "image";
    const folder = "norvim/homepage";

    const result = await new Promise((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
        { folder, resource_type: resourceType },
        (error, uploaded) => error ? reject(error) : resolve(uploaded)
      );
      uploadStream.end(req.file.buffer);
    });

    const media = await HomepageMedia.create({
      type: isVideo ? "video" : "image",
      title: String(req.body.title || "").trim().slice(0, 160),
      caption: String(req.body.caption || "").trim().slice(0, 1000),
      url: result.secure_url,
      publicId: result.public_id,
      status: req.body.status === "hidden" ? "hidden" : "published",
      featured: String(req.body.featured) === "true",
      sortOrder: Number.isFinite(Number(req.body.sortOrder)) ? Number(req.body.sortOrder) : 0
    });

    await Activity.create({ message: `Homepage ${isVideo ? "video" : "image"} was added by an admin.` });
    res.status(201).json({ message: "Homepage media uploaded successfully.", media });
  } catch (error) {
    res.status(400).json({ message: error.message || "Failed to upload homepage media." });
  }
});

app.put("/api/admin/homepage-media/:id", adminAuth, async (req, res) => {
  try {
    const update = {};
    if (req.body.title !== undefined) update.title = String(req.body.title).trim().slice(0, 160);
    if (req.body.caption !== undefined) update.caption = String(req.body.caption).trim().slice(0, 1000);
    if (["published", "hidden"].includes(req.body.status)) update.status = req.body.status;
    if (req.body.featured !== undefined) update.featured = Boolean(req.body.featured);
    if (req.body.sortOrder !== undefined && Number.isFinite(Number(req.body.sortOrder))) update.sortOrder = Number(req.body.sortOrder);

    const media = await HomepageMedia.findByIdAndUpdate(req.params.id, { $set: update }, { new: true }).lean();
    if (!media) return res.status(404).json({ message: "Homepage media not found." });
    await Activity.create({ message: `Homepage media ${media._id} was updated by an admin.` });
    res.json({ message: "Homepage media updated.", media });
  } catch (error) {
    res.status(400).json({ message: "Failed to update homepage media." });
  }
});

app.delete("/api/admin/homepage-media/:id", adminAuth, async (req, res) => {
  try {
    const media = await HomepageMedia.findById(req.params.id);
    if (!media) return res.status(404).json({ message: "Homepage media not found." });

    try {
      await cloudinary.uploader.destroy(media.publicId, { resource_type: media.type, invalidate: true });
    } catch (cloudError) {
      console.error("Cloudinary homepage media delete failed:", cloudError.message);
    }

    await media.deleteOne();
    await Activity.create({ message: `Homepage media ${media._id} was deleted by an admin.` });
    res.json({ message: "Homepage media deleted." });
  } catch (error) {
    res.status(400).json({ message: "Failed to delete homepage media." });
  }
});

// =============================================================
// Norvim public comments, Premium and account wallet

app.get("/api/marketplace/comments", async (req, res) => {
  try {
    const comments = await PublicComment.find({ status: "approved" }).sort({ createdAt: -1 }).limit(50).lean();
    res.json(comments);
  } catch (error) { res.status(500).json({ message: "Failed to load comments." }); }
});

app.post("/api/marketplace/comments", verifyApplicant, async (req, res) => {
  try {
    const message = String(req.body.message || "").trim();
    if (message.length < 3) return res.status(400).json({ message: "Please write a comment." });
    const applicant = await Applicant.findById(req.applicantId).select("name");
    if (!applicant) return res.status(404).json({ message: "Account not found." });
    const flagged = containsProblematicComment(message);
    const comment = await PublicComment.create({ applicantId: applicant._id, name: applicant.name, message, status: flagged ? "pending" : "approved", flagged, moderationReason: flagged ? "Automatic moderation flag" : "" });
    res.status(201).json({ message: flagged ? "Your comment was sent for moderation." : "Your comment is now visible.", comment });
  } catch (error) { res.status(400).json({ message: error.message || "Failed to submit comment." }); }
});


// Paystack payment integration (Kenya / M-PESA). The same code accepts both sk_test_ and sk_live_ keys.
// Switch keys through the environment only; no source-code edit is required.
const PAYSTACK_BASE = "https://api.paystack.co";
const NORVIM_COMMISSION_PERCENT = Number(process.env.NORVIM_COMMISSION_PERCENT || 10);
function getPaystackSecretKey() { return String(process.env.PAYSTACK_SECRET_KEY || "").trim(); }
function getPaystackWebhookSecret() { return String(process.env.PAYSTACK_WEBHOOK_SECRET || getPaystackSecretKey()).trim(); }
function paystackMode() { const key = getPaystackSecretKey(); return key.startsWith("sk_test_") ? "test" : key.startsWith("sk_live_") ? "live" : "configured"; }
function paystackConfigured() { return Boolean(getPaystackSecretKey()); }
function paystackTestPhone() { return normalizeKenyanPhone(process.env.PAYSTACK_TEST_MPESA_PHONE || "+254710000000"); }
function mobileMoneyChargePhone(phone) {
  const normalized = normalizeKenyanPhone(phone);
  // Paystack test mode does not send a real STK prompt. Their documented Kenya test M-PESA number is +254710000000.
  return paystackMode() === "test" ? paystackTestPhone() : normalized;
}
async function createMpesaCharge({ email, amount, phone, reference, metadata = {} }) {
  const chargePhone = mobileMoneyChargePhone(phone);
  const charge = await paystackRequest("/charge", "POST", {
    email, amount: Math.round(Number(amount) * 100), currency: "KES",
    mobile_money: { phone: chargePhone, provider: "mpesa" }, reference, metadata
  });
  return { charge, chargePhone };
}
function normalizeKenyanPhone(phone) {
  // Accept common ways people enter a Kenyan mobile number and store one canonical format.
  // Examples supported by the parser include local, country-code and spaced/punctuated input.
  let raw = String(phone || "").trim().replace(/[\s().-]/g, "");
  raw = raw.replace(/[^0-9+]/g, "");
  if (raw.startsWith("+254")) raw = raw.slice(4);
  else if (raw.startsWith("254")) raw = raw.slice(3);
  else if (raw.startsWith("0")) raw = raw.slice(1);
  if (/^(?:7|1)\d{8}$/.test(raw)) return `+254${raw}`;
  return "";
}
async function paystackRequest(pathname, method = "GET", body = undefined) {
  const secret = getPaystackSecretKey();
  if (!secret) throw new Error("Paystack is not configured yet.");
  const response = await fetch(`${PAYSTACK_BASE}${pathname}`, {
    method,
    headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.status === false) throw new Error(data.message || "Payment provider request failed.");
  return data;
}
function verifyPaystackSignature(req) {
  const webhookSecret = getPaystackWebhookSecret();
  if (!webhookSecret || !req.rawBody) return false;
  const expected = crypto.createHmac("sha512", webhookSecret).update(req.rawBody).digest("hex");
  const received = String(req.headers["x-paystack-signature"] || "");
  return received.length === expected.length && crypto.timingSafeEqual(Buffer.from(received), Buffer.from(expected));
}
async function creditAdminWalletFromPayment(payment) {
  if (!payment || payment.type !== "admin_topup" || payment.status !== "success") return;
  const adminId = payment.metadata?.adminId; if (!adminId) return;
  const exists = await AccountTransaction.findOne({ paymentReference: payment.reference }); if (exists) return;
  const admin = await Admin.findById(adminId); if (!admin) return; const amount=Number(payment.amount||0); if(amount<=0)return;
  admin.balance=Number(admin.balance||0)+amount; await admin.save();
  await upsertPaymentActivity(payment, `Norvim admin wallet top-up successful: KSh ${amount.toLocaleString()}.`);
}
async function debitApplicantWallet(applicantId, amount, description, paymentReference = "") {
  const n = Number(amount); if (!Number.isFinite(n) || n <= 0) throw new Error("Invalid wallet amount.");
  const applicant = await Applicant.findOneAndUpdate({ _id: applicantId, balance: { $gte: n } }, { $inc: { balance: -n } }, { new: true });
  if (!applicant) { const current = await Applicant.findById(applicantId).select("balance").lean(); const balance = Number(current?.balance || 0); throw new Error(`Insufficient Norvim wallet balance. Available: KSh ${balance.toLocaleString()}; required: KSh ${n.toLocaleString()}; short by: KSh ${Math.max(0,n-balance).toLocaleString()}. Please top up your wallet or choose M-PESA where available.`); }
  await AccountTransaction.create({ applicantId: applicant._id, type: "debit", amount: -n, balanceAfter: applicant.balance, description, paymentReference }); return applicant;
}
async function debitEmployerWallet(employerId, amount, description, paymentReference = "") {
  const n = Number(amount); if (!Number.isFinite(n) || n <= 0) throw new Error("Invalid wallet amount.");
  const employer = await Employer.findOneAndUpdate({ _id: employerId, balance: { $gte: n } }, { $inc: { balance: -n } }, { new: true });
  if (!employer) { const current = await Employer.findById(employerId).select("balance").lean(); const balance = Number(current?.balance || 0); throw new Error(`Insufficient Norvim wallet balance. Available: KSh ${balance.toLocaleString()}; required: KSh ${n.toLocaleString()}; short by: KSh ${Math.max(0,n-balance).toLocaleString()}. Please top up your wallet or choose M-PESA where available.`); }
  await AccountTransaction.create({ employerId: employer._id, type: "debit", amount: -n, balanceAfter: employer.balance, description, paymentReference }); return employer;
}
async function fundAdvertisementFromPayment(payment) {
  if (!payment || payment.type !== "advertisement_budget" || payment.status !== "success") return;
  const ad = await Advertisement.findById(payment.metadata?.advertisementId); if (!ad) return;
  const existing = await AdvertisementPayment.findOne({ reference: payment.reference }); if (existing?.status === "success") return;
  const amount = Number(payment.amount || 0); if (amount <= 0) return;
  ad.budget = Number(ad.budget || 0) + amount; ad.remainingBudget = Number(ad.remainingBudget || 0) + amount;
  if (ad.status === "draft" || ad.status === "completed") ad.status = "active"; await ad.save();
  if (existing) { existing.status = "success"; existing.providerResponse = payment.providerResponse; await existing.save(); }
  else await AdvertisementPayment.create({ advertisementId: ad._id, applicantId: ad.applicantId || null, employerId: ad.employerId || null, amount, reference: payment.reference, email: payment.metadata?.email || "", phone: payment.metadata?.phone || "", status: "success", providerResponse: payment.providerResponse });
  await upsertPaymentActivity(payment, `Advertising budget funded: KSh ${amount.toLocaleString()} for ${ad.title}.`);
  if (ad.applicantId) await notifyApplicant(ad.applicantId, `Your advert "${ad.title}" is funded and is now active.`);
}

async function upsertPaymentActivity(payment, message) {
  if (!payment?.reference) return;
  await Activity.findOneAndUpdate(
    { reference: payment.reference, kind: "payment" },
    { $set: { message, read: false, kind: "payment", reference: payment.reference, paymentType: payment.type || "" } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
}

async function creditWalletFromPayment(payment) {
  if (!payment || payment.type !== "wallet_topup" || payment.status !== "success") return;
  const existing = await AccountTransaction.findOne({ paymentReference: payment.reference }); if (existing) return;
  const amount = Number(payment.amount || 0); if (amount <= 0) return;
  if (payment.applicantId) {
    const applicant = await Applicant.findById(payment.applicantId); if (!applicant) return;
    applicant.balance = Number(applicant.balance || 0) + amount; await applicant.save();
    await AccountTransaction.create({ applicantId: applicant._id, type: "credit", amount, balanceAfter: applicant.balance, description: `Wallet top-up via M-PESA · ${payment.reference}`, paymentReference: payment.reference });
    await notifyApplicant(applicant._id, `Wallet top-up successful: KSh ${amount.toLocaleString()} has been added to your Norvim wallet.`);
    await upsertPaymentActivity(payment, `Applicant wallet top-up successful: KSh ${amount.toLocaleString()} for ${applicant.name}.`);
  } else if (payment.employerId) {
    const employer = await Employer.findById(payment.employerId); if (!employer) return;
    employer.balance = Number(employer.balance || 0) + amount; await employer.save();
    await AccountTransaction.create({ employerId: employer._id, type: "credit", amount, balanceAfter: employer.balance, description: `Employer wallet top-up via M-PESA · ${payment.reference}`, paymentReference: payment.reference });
    await notifyRecipient(employer._id, "employer", `Wallet top-up successful: KSh ${amount.toLocaleString()} has been added to your Norvim wallet.`, { title: "Employer wallet funded", url: "/employer-dashboard.html", dedupeKey: `wallet-topup-${payment.reference}` });
    await upsertPaymentActivity(payment, `Employer wallet top-up successful: KSh ${amount.toLocaleString()} for ${employer.companyName}.`);
  }
}

async function activatePremiumFromPayment(payment) {
  if (!payment || payment.status === "success" && payment.type !== "premium") return;
  const product = payment.product;
  if (!product || !["jobs", "marketplace"].includes(product)) return;
  const existing = await PremiumSubscription.findOne({ applicantId: payment.applicantId, product, paymentReference: payment.reference });
  if (existing) return existing;
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  const sub = await PremiumSubscription.create({ applicantId: payment.applicantId, product, status: "active", amount: payment.amount, startsAt: new Date(), expiresAt, notificationSound: payment.metadata?.notificationSound || "bell", paymentReference: payment.reference });
  await notifyApplicant(payment.applicantId, `Norvim Premium: ${product === "jobs" ? "Jobs" : "Marketplace"} Premium is now active until ${expiresAt.toLocaleDateString()}.`);
  await Activity.create({ message: `Premium payment ${payment.reference} activated ${product} Premium.`, kind:"payment", reference: payment.reference });
  return sub;
}


async function payoutWorkerForBooking(booking) {
  // Marketplace money is credited to the worker's Norvim wallet, not silently
  // left in the provider balance or marked paid without a recipient credit.
  if (!booking || booking.paymentStatus !== "paid" || booking.payoutStatus === "paid") return null;
  const workerProfile = await WorkerProfile.findById(booking.workerId).select("applicantId");
  if (!workerProfile) throw new Error("Worker profile not found.");
  const worker = await Applicant.findById(workerProfile.applicantId);
  if (!worker) throw new Error("Worker account not found.");
  const earnings = Math.round(Number(booking.workerEarnings || 0) * 100) / 100;
  if (!Number.isFinite(earnings) || earnings <= 0) throw new Error("Worker earnings are not available for payout.");
  const reference = `norvim-worker-wallet-${booking._id}-${booking.paymentReference || "payment"}`.toLowerCase();
  const existing = await AccountTransaction.findOne({ applicantId: worker._id, type: "credit", paymentReference: reference });
  if (!existing) {
    worker.balance = Math.round((Number(worker.balance || 0) + earnings) * 100) / 100;
    await worker.save();
    await AccountTransaction.create({ applicantId: worker._id, type: "credit", amount: earnings, balanceAfter: worker.balance, description: `Marketplace worker earnings for booking #${String(booking._id).slice(-8)} (after Norvim commission)`, bookingId: booking._id, paymentReference: reference });
  }
  booking.payoutReference = reference;
  booking.payoutStatus = "paid";
  await booking.save();
  await PaymentTransaction.findOneAndUpdate(
    { reference, type: "payout" },
    { $setOnInsert: { applicantId: worker._id, type: "payout", product: "booking", bookingId: booking._id, amount: earnings, status: "payout_success", metadata: { payoutMode: "norvim_wallet", paymentReference: booking.paymentReference } } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  await notifyApplicant(worker._id, `Marketplace earnings received: KSh ${earnings.toLocaleString()} has been credited directly to your Norvim wallet for booking #${String(booking._id).slice(-8)}. No administrator release is required.`);
  return { amount: earnings, reference, status: "payout_success" };
}

// Provider webhook. Never trust the browser to mark a payment successful.
app.post("/api/payments/paystack/webhook", async (req, res) => {
  try {
    if (!verifyPaystackSignature(req)) return res.status(401).send("Invalid signature");
    const event = req.body || {};
    if (event.event === "charge.success") {
      const reference = event.data?.reference;
      if (reference) {
        const payment = await PaymentTransaction.findOne({ reference });
        if (payment && payment.status !== "success") {
          payment.status = "success";
          payment.providerResponse = event.data;
          await payment.save();
          if (payment.type === "premium" && payment.metadata?.purpose === "employer_job_posting") await activateEmployerJobPostingFromPayment(payment);
          else if (payment.type === "premium") await activatePremiumFromPayment(payment);
          if (payment.type === "wallet_topup") await creditWalletFromPayment(payment);
          if (payment.type === "advertisement_budget") await fundAdvertisementFromPayment(payment);
          if (payment.type === "admin_topup") await creditAdminWalletFromPayment(payment);
          if (payment.type === "marketplace_payment" && payment.bookingId) {
            const booking = await LabourBooking.findById(payment.bookingId);
            if (booking) {
              booking.paymentStatus = "paid";
              booking.paymentReference = payment.reference;
              await booking.save();
              const commissionAmount = Math.round(Number(booking.commissionAmount || payment.metadata?.commissionAmount || 0) * 100) / 100;
              if (commissionAmount > 0 && !(await AccountTransaction.exists({ type: "commission", paymentReference: payment.reference }))) {
                const priorCommission = await AccountTransaction.aggregate([{ $match: { type: "commission" } }, { $group: { _id: null, total: { $sum: "$amount" } } }]);
                await AccountTransaction.create({ type: "commission", amount: commissionAmount, balanceAfter: Math.round((Number(priorCommission[0]?.total || 0) + commissionAmount) * 100) / 100, description: `Norvim commission (${Number(booking.commissionPercent || NORVIM_COMMISSION_PERCENT)}%) for marketplace booking #${String(booking._id).slice(-8)}`, bookingId: booking._id, paymentReference: payment.reference });
              }
              await Activity.create({ message: `Marketplace payment received: KSh ${Number(payment.amount || 0).toLocaleString()} for booking #${String(booking._id).slice(-8)}. Norvim commission: KSh ${commissionAmount.toLocaleString()}; worker share: KSh ${Number(booking.workerEarnings || 0).toLocaleString()}.`, kind: "payment", reference: payment.reference });
              try { await payoutWorkerForBooking(booking); } catch (payoutError) { console.error("Worker wallet credit pending:", payoutError.message); }
            }
          }
        }
      }
    }
    if (event.event === "charge.failed") {
      const reference = event.data?.reference;
      if (reference) {
        const payment = await PaymentTransaction.findOne({ reference });
        if (payment && payment.status === "pending") {
          payment.status = "failed"; payment.providerResponse = event.data; await payment.save();
          await upsertPaymentActivity(payment, `Payment failed: KSh ${Number(payment.amount||0).toLocaleString()} · ${payment.reference}.`);
          if (payment.bookingId) await LabourBooking.findByIdAndUpdate(payment.bookingId, { paymentStatus: "failed" });
        }
      }
    }
    if (event.event === "transfer.success" || event.event === "transfer.failed" || event.event === "transfer.reversed") {
      const reference = event.data?.reference;
      const payment = reference ? await PaymentTransaction.findOne({ reference }) : null;
      if (payment) {
        payment.status = event.event === "transfer.success" ? "payout_success" : "payout_failed";
        payment.providerResponse = event.data;
        await payment.save();
        if (payment.bookingId) await LabourBooking.findByIdAndUpdate(payment.bookingId, { payoutStatus: event.event === "transfer.success" ? "paid" : "failed", payoutReference: reference });
      }
    }
    res.sendStatus(200);
  } catch (error) {
    console.error("Paystack webhook error:", error.message);
    res.sendStatus(200);
  }
});


app.get("/api/payments/verify/:reference", verifyApplicant, async (req, res) => {
  try {
    const payment = await PaymentTransaction.findOne({ reference: req.params.reference, applicantId: req.applicantId }).lean();
    if (!payment) return res.status(404).json({ message: "Payment not found." });
    if (paystackConfigured() && payment.status === "pending") {
      try {
        let result = await paystackRequest(`/transaction/verify/${encodeURIComponent(payment.reference)}`);
        if (["pending", "pay_offline"].includes(String(result.data?.status || "").toLowerCase())) {
          try { result = await paystackRequest(`/charge/${encodeURIComponent(payment.reference)}`); } catch (_) {}
        }
        if (result.data?.status === "success") {
          const updated = await PaymentTransaction.findOneAndUpdate({ _id: payment._id, status: { $ne: "success" } }, { $set: { status: "success", providerResponse: result.data } }, { new: true });
          if (updated?.type === "premium" && updated.metadata?.purpose === "employer_job_posting") await activateEmployerJobPostingFromPayment(updated);
          else if (updated?.type === "premium") await activatePremiumFromPayment(updated);
          if (updated?.type === "wallet_topup") await creditWalletFromPayment(updated);
          if (updated?.type === "advertisement_budget") await fundAdvertisementFromPayment(updated);
          if (updated?.type === "admin_topup") await creditAdminWalletFromPayment(updated);
          if (updated?.type === "marketplace_payment" && updated.bookingId) {
            const booking = await LabourBooking.findByIdAndUpdate(updated.bookingId, { paymentStatus: "paid", paymentReference: updated.reference }, { new: true });
            if (booking) {
              const commissionAmount = Math.round(Number(booking.commissionAmount || updated.metadata?.commissionAmount || 0) * 100) / 100;
              if (commissionAmount > 0 && !(await AccountTransaction.exists({ type: "commission", paymentReference: updated.reference }))) {
                const priorCommission = await AccountTransaction.aggregate([{ $match: { type: "commission" } }, { $group: { _id: null, total: { $sum: "$amount" } } }]);
                await AccountTransaction.create({ type: "commission", amount: commissionAmount, balanceAfter: Math.round((Number(priorCommission[0]?.total || 0) + commissionAmount) * 100) / 100, description: `Norvim commission (${Number(booking.commissionPercent || NORVIM_COMMISSION_PERCENT)}%) for marketplace booking #${String(booking._id).slice(-8)}`, bookingId: booking._id, paymentReference: updated.reference });
              }
              try { await payoutWorkerForBooking(booking); } catch (e) { console.error("Worker wallet credit pending:", e.message); }
              await notifyApplicant(booking.requesterId, `Your marketplace payment of KSh ${Number(updated.amount||0).toLocaleString()} was successful for booking #${String(booking._id).slice(-8)}.`, { title: "Marketplace payment successful", dedupeKey: `marketplace-payment-${updated.reference}` });
            }
          }
        } else if (["failed", "reversed"].includes(String(result.data?.status || "").toLowerCase())) {
          const failed = await PaymentTransaction.findOneAndUpdate({ _id: payment._id, status: "pending" }, { $set: { status: "failed", providerResponse: result.data } }, { new: true });
          if (failed) {
            await upsertPaymentActivity(failed, `Payment failed: ${failed.type} · KSh ${Number(failed.amount||0).toLocaleString()} · ${result.data?.gateway_response || result.data?.message || "provider reported a failure"}.`);
            if (failed.applicantId) await notifyApplicant(failed.applicantId, `Your payment of KSh ${Number(failed.amount||0).toLocaleString()} failed or was reversed. No successful payment was recorded. You may retry after checking your wallet or M-PESA message.`, { title: "Payment update", dedupeKey: `payment-failed-${failed.reference}` });
            if (failed.type === "marketplace_payment" && failed.bookingId) await LabourBooking.updateOne({ _id: failed.bookingId, paymentReference: failed.reference, paymentStatus: "pending" }, { $set: { paymentStatus: "failed" } });
          }
        }
      } catch (_) {}
    }
    const fresh = await PaymentTransaction.findById(payment._id).lean();
    res.json({ reference: fresh.reference, status: fresh.status, amount: fresh.amount, type: fresh.type, product: fresh.product, bookingId: fresh.bookingId });
  } catch (error) { res.status(500).json({ message: "Unable to verify payment." }); }
});

app.post("/api/account/wallet/topup", verifyApplicant, async (req,res)=>{
 try{if(!paystackConfigured())return res.status(503).json({message:"Paystack is not configured yet."});const amount=Number(req.body.amount);if(!Number.isFinite(amount)||amount<10||amount>100000)return res.status(400).json({message:"Enter a wallet top-up between KSh 10 and KSh 100,000."});const applicant=await Applicant.findById(req.applicantId).select("name email phone balance");if(!applicant)return res.status(404).json({message:"Account not found."});const phone=normalizeKenyanPhone(req.body.phone||applicant.phone);if(!/^\+2547\d{8}$/.test(phone))return res.status(400).json({message:"Add a valid Kenyan M-PESA number."});const reference=`norvim-wallet-${Date.now()}-${crypto.randomBytes(5).toString("hex")}`.toLowerCase();const payment=await PaymentTransaction.create({applicantId:applicant._id,type:"wallet_topup",amount,reference,metadata:{purpose:"wallet_topup",phone}});await upsertPaymentActivity(payment, `Applicant wallet top-up started: KSh ${amount.toLocaleString()} · ${applicant.name}.`);try{const charge=await (await createMpesaCharge({email:applicant.email,amount,phone,reference,metadata:{norvimType:"wallet_topup",applicantId:String(applicant._id)}})).charge;payment.providerResponse=charge.data||charge;await payment.save();res.json({message:charge.data?.display_text||"Complete the M-PESA prompt on your phone.",reference,status:charge.data?.status||"pending",amount,phone,paystackMode:paystackMode(), chargedPhone: mobileMoneyChargePhone(phone)});}catch(e){payment.status="failed";payment.providerResponse={message:e.message};await payment.save();await upsertPaymentActivity(payment, `Wallet top-up failed: KSh ${amount.toLocaleString()} · ${e.message}.`);throw e;}}catch(error){res.status(400).json({message:error.message||"Unable to start wallet top-up."});}
});
app.post("/api/employer/wallet/topup", employerAuth, async(req,res)=>{try{if(!paystackConfigured())return res.status(503).json({message:"Paystack is not configured yet."});const amount=Number(req.body.amount);if(!Number.isFinite(amount)||amount<10||amount>1000000)return res.status(400).json({message:"Enter a wallet top-up between KSh 10 and KSh 1,000,000."});const employer=await Employer.findById(req.employer.employerId).select("companyName email phone balance");if(!employer)return res.status(404).json({message:"Employer account not found."});const phone=normalizeKenyanPhone(req.body.phone||employer.phone);if(!/^\+2547\d{8}$/.test(phone))return res.status(400).json({message:"Add a valid Kenyan M-PESA number."});const reference=`norvim-employer-wallet-${Date.now()}-${crypto.randomBytes(5).toString("hex")}`.toLowerCase();const payment=await PaymentTransaction.create({employerId:employer._id,type:"wallet_topup",amount,reference,metadata:{purpose:"employer_wallet_topup",phone}});await upsertPaymentActivity(payment, `Employer wallet top-up started: KSh ${amount.toLocaleString()} · ${employer.companyName}.`);try{const charge=await (await createMpesaCharge({email:employer.email,amount,phone,reference,metadata:{norvimType:"wallet_topup",employerId:String(employer._id)}})).charge;payment.providerResponse=charge.data||charge;await payment.save();res.json({message:charge.data?.display_text||"Complete the M-PESA prompt on your phone.",reference,status:charge.data?.status||"pending",amount,phone,paystackMode:paystackMode(), chargedPhone: mobileMoneyChargePhone(phone)});}catch(e){payment.status="failed";payment.providerResponse={message:e.message};await payment.save();await upsertPaymentActivity(payment, `Wallet top-up failed: KSh ${amount.toLocaleString()} · ${e.message}.`);throw e;}}catch(error){res.status(400).json({message:error.message||"Unable to start employer wallet top-up."});}});
app.post("/api/account/wallet/withdraw", verifyApplicant, async(req,res)=>{try{if(!paystackConfigured())return res.status(503).json({message:"Paystack is not configured yet."});const amount=Number(req.body.amount);if(!Number.isFinite(amount)||amount<10||amount>100000)return res.status(400).json({message:"Enter a withdrawal between KSh 10 and KSh 100,000."});const applicant=await Applicant.findById(req.applicantId).select("name email phone balance");if(!applicant)return res.status(404).json({message:"Account not found."});const phone=normalizeKenyanPhone(req.body.phone||applicant.phone);if(!/^\+2547\d{8}$/.test(phone))return res.status(400).json({message:"Add a valid Kenyan M-PESA withdrawal number."});if(Number(applicant.balance||0)<amount)return res.status(400).json({message:`Insufficient available balance. Your current balance is KSh ${Number(applicant.balance||0).toLocaleString()}.`});const pending=await PaymentTransaction.findOne({applicantId:applicant._id,type:"payout",status:"payout_pending","metadata.walletWithdrawal":true});if(pending)return res.status(409).json({message:"You already have a withdrawal being processed. Please wait for it to complete."});const reference=`norvim-withdraw-${Date.now()}-${crypto.randomBytes(5).toString("hex")}`.toLowerCase();const payment=await PaymentTransaction.create({applicantId:applicant._id,type:"payout",product:"booking",amount,reference,status:"payout_pending",metadata:{walletWithdrawal:true,phone}});await upsertPaymentActivity(payment, `Applicant wallet withdrawal started: KSh ${amount.toLocaleString()} · ${applicant.name} · ${phone}.`);try{const recipient=await paystackRequest("/transferrecipient","POST",{type:"mobile_money",name:applicant.name,account_number:phone.replace(/^\+/,""),bank_code:"MPESA",currency:"KES"});const transfer=await paystackRequest("/transfer","POST",{source:"balance",amount:Math.round(amount*100),recipient:recipient.data.recipient_code,reason:`Norvim wallet withdrawal for ${applicant.name}`,reference,currency:"KES"});payment.providerResponse=transfer.data||transfer;payment.metadata={...(payment.metadata||{}),recipientCode:recipient.data.recipient_code};payment.status=transfer.data?.status==="success"?"payout_success":"payout_pending";await payment.save();if(payment.status==="payout_success"){applicant.balance-=amount;await applicant.save();await AccountTransaction.create({applicantId:applicant._id,type:"payout",amount:-amount,balanceAfter:applicant.balance,description:`Wallet withdrawal to M-PESA · ${phone}`,paymentReference:reference});}await upsertPaymentActivity(payment, `Applicant wallet withdrawal ${payment.status==="payout_success"?"successful":"submitted"}: KSh ${amount.toLocaleString()} · ${applicant.name} · ${phone}.`);res.json({message:payment.status==="payout_success"?"Withdrawal sent to the selected M-PESA number.":"Withdrawal submitted and is being processed.",reference,status:payment.status,amount,phone});}catch(e){payment.status="payout_failed";payment.providerResponse={message:e.message};await payment.save();await upsertPaymentActivity(payment, `Applicant wallet withdrawal failed: KSh ${amount.toLocaleString()} · ${e.message}.`);throw e;}}catch(error){res.status(400).json({message:error.message||"Unable to process withdrawal."});}});
app.post("/api/employer/wallet/withdraw", employerAuth, async(req,res)=>{try{if(!paystackConfigured())return res.status(503).json({message:"Paystack is not configured yet."});const amount=Number(req.body.amount);if(!Number.isFinite(amount)||amount<10||amount>1000000)return res.status(400).json({message:"Enter a withdrawal between KSh 10 and KSh 1,000,000."});const employer=await Employer.findById(req.employer.employerId).select("companyName email phone balance");if(!employer)return res.status(404).json({message:"Employer account not found."});const phone=normalizeKenyanPhone(req.body.phone||employer.phone);if(!/^\+2547\d{8}$/.test(phone))return res.status(400).json({message:"Add a valid Kenyan M-PESA withdrawal number."});if(Number(employer.balance||0)<amount)return res.status(400).json({message:`Insufficient available balance. Your current balance is KSh ${Number(employer.balance||0).toLocaleString()}.`});const pending=await PaymentTransaction.findOne({employerId:employer._id,type:"payout",status:"payout_pending","metadata.walletWithdrawal":true});if(pending)return res.status(409).json({message:"You already have a withdrawal being processed."});const reference=`norvim-employer-withdraw-${Date.now()}-${crypto.randomBytes(5).toString("hex")}`.toLowerCase();const payment=await PaymentTransaction.create({employerId:employer._id,type:"payout",product:"booking",amount,reference,status:"payout_pending",metadata:{walletWithdrawal:true,phone,employerWallet:true}});await upsertPaymentActivity(payment, `Employer wallet withdrawal started: KSh ${amount.toLocaleString()} · ${employer.companyName} · ${phone}.`);try{const recipient=await paystackRequest("/transferrecipient","POST",{type:"mobile_money",name:employer.companyName,account_number:phone.replace(/^\+/,""),bank_code:"MPESA",currency:"KES"});const transfer=await paystackRequest("/transfer","POST",{source:"balance",amount:Math.round(amount*100),recipient:recipient.data.recipient_code,reason:`Norvim employer wallet withdrawal for ${employer.companyName}`,reference,currency:"KES"});payment.providerResponse=transfer.data||transfer;payment.metadata={...(payment.metadata||{}),recipientCode:recipient.data.recipient_code};payment.status=transfer.data?.status==="success"?"payout_success":"payout_pending";await payment.save();if(payment.status==="payout_success"){employer.balance-=amount;await employer.save();await AccountTransaction.create({employerId:employer._id,type:"payout",amount:-amount,balanceAfter:employer.balance,description:`Employer wallet withdrawal to M-PESA · ${phone}`,paymentReference:reference});}await upsertPaymentActivity(payment, `Employer wallet withdrawal ${payment.status==="payout_success"?"successful":"submitted"}: KSh ${amount.toLocaleString()} · ${employer.companyName} · ${phone}.`);res.json({message:payment.status==="payout_success"?"Withdrawal sent to the selected M-PESA number.":"Withdrawal submitted and is being processed.",reference,status:payment.status,amount,phone});}catch(e){payment.status="payout_failed";payment.providerResponse={message:e.message};await payment.save();await upsertPaymentActivity(payment, `Employer wallet withdrawal failed: KSh ${amount.toLocaleString()} · ${e.message}.`);throw e;}}catch(error){res.status(400).json({message:error.message||"Unable to process employer withdrawal."});}});
app.get("/api/payments/verify-admin/:reference", adminAuth, async(req,res)=>{try{const payment=await PaymentTransaction.findOne({reference:req.params.reference,type:"admin_topup","metadata.adminId":req.admin.adminId});if(!payment)return res.status(404).json({message:"Payment not found."});if(paystackConfigured()&&payment.status==="pending"){try{let result=await paystackRequest(`/transaction/verify/${encodeURIComponent(payment.reference)}`);if(["pending","pay_offline"].includes(String(result.data?.status||"").toLowerCase())){try{result=await paystackRequest(`/charge/${encodeURIComponent(payment.reference)}`);}catch(_){}}if(result.data?.status==="success"){const updated=await PaymentTransaction.findOneAndUpdate({_id:payment._id,status:{$ne:"success"}},{$set:{status:"success",providerResponse:result.data}},{new:true});if(updated)await creditAdminWalletFromPayment(updated);}else if(["failed","reversed"].includes(String(result.data?.status||"").toLowerCase())){await PaymentTransaction.findOneAndUpdate({_id:payment._id,status:"pending"},{$set:{status:"failed",providerResponse:result.data}});}}catch(_){} }const fresh=await PaymentTransaction.findById(payment._id).lean();res.json({reference:fresh.reference,status:fresh.status,amount:fresh.amount});}catch(e){res.status(500).json({message:"Unable to verify admin payment."});}});
app.get("/api/payments/verify-employer/:reference", employerAuth, async(req,res)=>{try{const payment=await PaymentTransaction.findOne({reference:req.params.reference,employerId:req.employer.employerId});if(!payment)return res.status(404).json({message:"Payment not found."});if(paystackConfigured()&&payment.status==="pending"){try{let result=await paystackRequest(`/transaction/verify/${encodeURIComponent(payment.reference)}`);if(["pending","pay_offline"].includes(String(result.data?.status||"").toLowerCase())){try{result=await paystackRequest(`/charge/${encodeURIComponent(payment.reference)}`);}catch(_){}}if(result.data?.status==="success"){const updated=await PaymentTransaction.findOneAndUpdate({_id:payment._id,status:{$ne:"success"}},{$set:{status:"success",providerResponse:result.data}},{new:true});if(updated?.type==="wallet_topup")await creditWalletFromPayment(updated);if(updated?.type==="advertisement_budget")await fundAdvertisementFromPayment(updated);if(updated?.type==="premium"&&updated.metadata?.purpose==="employer_job_posting")await activateEmployerJobPostingFromPayment(updated);}else if(["failed","reversed"].includes(String(result.data?.status||"").toLowerCase())){await PaymentTransaction.findOneAndUpdate({_id:payment._id,status:"pending"},{$set:{status:"failed",providerResponse:result.data}});}}catch(_){}}const fresh=await PaymentTransaction.findById(payment._id).lean();res.json({reference:fresh.reference,status:fresh.status,amount:fresh.amount});}catch(e){res.status(500).json({message:"Unable to verify employer payment."});}});
app.delete("/api/employer/account/transactions/:id", employerAuth, async (req, res) => {
    try {
        const transaction = await AccountTransaction.findOneAndDelete({ _id: req.params.id, employerId: req.employer.employerId });
        if (!transaction) return res.status(404).json({ message: "Transaction history entry not found in this account." });
        res.json({ message: "Transaction history entry deleted. Your wallet balance and payment status were not changed." });
    } catch (error) { res.status(400).json({ message: "Unable to delete this transaction history entry." }); }
});

app.get("/api/employer/account/summary", employerAuth, async(req,res)=>{try{const employer=await Employer.findById(req.employer.employerId).select("companyName email phone balance").lean();if(!employer)return res.status(404).json({message:"Employer account not found."});const transactions=await AccountTransaction.find({employerId:employer._id}).sort({createdAt:-1}).limit(100).lean();res.json({employer,balance:Number(employer.balance||0),transactions,paystackMode:paystackMode()});}catch(error){res.status(500).json({message:"Failed to load employer wallet."});}});
app.post("/api/admin/wallet/topup", adminAuth, async(req,res)=>{try{if(!paystackConfigured())return res.status(503).json({message:"Paystack is not configured yet."});const amount=Number(req.body.amount),phone=normalizeKenyanPhone(req.body.phone),email=String(req.body.email||"").trim().toLowerCase();if(!Number.isFinite(amount)||amount<10||amount>1000000)return res.status(400).json({message:"Enter a top-up between KSh 10 and KSh 1,000,000."});if(!/^\+2547\d{8}$/.test(phone))return res.status(400).json({message:"Add a valid Kenyan M-PESA number."});if(!email)return res.status(400).json({message:"Add an email for the Paystack payment."});const reference=`norvim-admin-topup-${Date.now()}-${crypto.randomBytes(5).toString("hex")}`.toLowerCase();const payment=await PaymentTransaction.create({type:"admin_topup",product:"norvim_revenue",amount,reference,metadata:{phone,email,adminId:req.admin.adminId}});await upsertPaymentActivity(payment, `Norvim admin wallet top-up started: KSh ${amount.toLocaleString()} · ${phone}.`);try{const charge=await (await createMpesaCharge({email,amount,phone,reference,metadata:{norvimType:"admin_topup"}})).charge;payment.providerResponse=charge.data||charge;await payment.save();res.json({message:charge.data?.display_text||"Complete the M-PESA prompt on the phone.",reference,status:charge.data?.status||"pending",amount,paystackMode:paystackMode(), chargedPhone: mobileMoneyChargePhone(phone)});}catch(e){payment.status="failed";payment.providerResponse={message:e.message};await payment.save();await upsertPaymentActivity(payment, `Norvim admin wallet top-up failed: KSh ${amount.toLocaleString()} · ${e.message}.`);throw e;}}catch(error){res.status(400).json({message:error.message||"Unable to start admin top-up."});}});
app.delete("/api/account/transactions/:id", verifyApplicant, async (req, res) => {
    try {
        const transaction = await AccountTransaction.findOneAndDelete({ _id: req.params.id, applicantId: req.applicantId });
        if (!transaction) return res.status(404).json({ message: "Transaction history entry not found in this account." });
        res.json({ message: "Transaction history entry deleted. Your wallet balance and payment status were not changed." });
    } catch (error) {
        res.status(400).json({ message: "Unable to delete this transaction history entry." });
    }
});

app.get("/api/account/summary", verifyApplicant, async (req, res) => {
  try {
    const applicant = await Applicant.findById(req.applicantId).select("name email balance").lean();
    const transactions = await AccountTransaction.find({ applicantId: req.applicantId }).sort({ createdAt: -1 }).limit(100).lean();
    const [jobsPremium, marketplacePremium] = await Promise.all([getApplicantPremium(req.applicantId, "jobs"), getApplicantPremium(req.applicantId, "marketplace")]);
    res.json({ applicant, balance: Number(applicant.balance || 0), transactions, premium: { jobs: jobsPremium, marketplace: marketplacePremium }, premiumPrices: PREMIUM_PRICES, premiumBenefits: PREMIUM_BENEFITS });
  } catch (error) { res.status(500).json({ message: "Failed to load account summary." }); }
});

app.get("/api/premium", verifyApplicant, async (req, res) => {
  try {
    const subscriptions = await PremiumSubscription.find({ applicantId: req.applicantId }).sort({ createdAt: -1 }).lean();
    res.json({ subscriptions, prices: PREMIUM_PRICES, benefits: PREMIUM_BENEFITS });
  } catch (error) { res.status(500).json({ message: "Failed to load Premium status." }); }
});

app.put("/api/premium/notification-sound", verifyApplicant, async (req, res) => {
  try {
    const sound = String(req.body?.notificationSound || "");
    if (!["bell", "chime", "soft", "alert", "none", "custom"].includes(sound)) return res.status(400).json({ message: "Choose a valid notification sound." });
    const active = await PremiumSubscription.updateMany({ applicantId: req.applicantId, product: { $in: ["jobs", "marketplace"] }, status: "active", $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] }, { $set: { notificationSound: sound } });
    if (!active.modifiedCount && !active.matchedCount) return res.status(403).json({ message: "An active Jobs or Marketplace Premium subscription is required to save notification preferences." });
    res.json({ success: true, notificationSound: sound, message: "Your Premium notification sound preference has been saved." });
  } catch (error) { res.status(500).json({ message: "Could not save your notification sound preference." }); }
});

app.post("/api/premium/request", verifyApplicant, async (req,res)=>{
  try{const product=String(req.body.product||"").trim();if(!["jobs","marketplace"].includes(product))return res.status(400).json({message:"Choose Jobs or Marketplace Premium."});const applicant=await Applicant.findById(req.applicantId).select("name email phone balance");if(!applicant)return res.status(404).json({message:"Account not found."});
    const now = new Date();
    const activeSubscription = await PremiumSubscription.findOne({ applicantId: applicant._id, product, status: "active", $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }] }).lean();
    if (activeSubscription) return res.status(409).json({ message: `Your ${product === "jobs" ? "Jobs" : "Marketplace"} Premium is already active${activeSubscription.expiresAt ? ` until ${new Date(activeSubscription.expiresAt).toLocaleDateString()}` : ""}. You can purchase again after it expires; no payment has been taken.` });
    const pendingPayment = await PaymentTransaction.findOne({ applicantId: applicant._id, type: "premium", product, status: "pending", createdAt: { $gte: new Date(Date.now() - 30 * 60 * 1000) } }).lean();
    if (pendingPayment) return res.status(409).json({ message: "A Premium payment is already pending for this plan. Complete or verify that payment before starting another; no second payment was started.", reference: pendingPayment.reference, status: "pending" });
    const amount=PREMIUM_PRICES[product];const notificationSound=["bell","chime","soft","alert","none","custom"].includes(String(req.body.notificationSound||""))?String(req.body.notificationSound):"bell";const balance=Number(applicant.balance||0);
    if(balance>=amount){const reference=`norvim-premium-wallet-${Date.now()}-${crypto.randomBytes(5).toString("hex")}`;await debitApplicantWallet(applicant._id,amount,`Purchase ${product} Premium · 30 days`,reference);const walletPayment=await PaymentTransaction.create({applicantId:applicant._id,type:"premium",product,amount,reference,status:"success",metadata:{paymentMode:"wallet",notificationSound}});await activatePremiumFromPayment(walletPayment);return res.json({message:`KSh ${amount.toLocaleString()} was paid from your Norvim wallet. Premium is now active.`,status:"success",amount,product,paymentMode:"wallet"});}
    if(!paystackConfigured())return res.status(503).json({message:`Your wallet has KSh ${balance.toLocaleString()}. You need KSh ${amount.toLocaleString()} for Premium. Top up first or configure Paystack for M-PESA.`});const deficit=amount;const phone=normalizeKenyanPhone(applicant.phone);if(!/^\+2547\d{8}$/.test(phone))return res.status(400).json({message:"Your profile does not have a valid Kenyan M-PESA number. Update your profile first."});const reference=`norvim-premium-${Date.now()}-${crypto.randomBytes(5).toString("hex")}`.toLowerCase();const payment=await PaymentTransaction.create({applicantId:applicant._id,type:"premium",product,amount:deficit,reference,metadata:{product,applicantId:String(applicant._id),walletBalance:balance,totalPrice:amount,phone,notificationSound}});const charge=await (await createMpesaCharge({email:applicant.email,amount:deficit,phone,reference,metadata:{norvimType:"premium",product,applicantId:String(applicant._id)}})).charge;payment.providerResponse=charge.data||charge;await payment.save();res.json({message:charge.data?.display_text||`Complete the M-PESA prompt on ${phone}. KSh ${deficit.toLocaleString()} will cover the remaining Premium amount.`,reference,status:charge.data?.status||"pending",amount,product,paymentMode:"mpesa",chargedAmount:deficit,phone,chargedPhone:mobileMoneyChargePhone(phone),paystackMode:paystackMode(),benefits:PREMIUM_BENEFITS[product]});
  }catch(error){res.status(400).json({message:error.message||"Unable to start Premium payment."});}
});

// =============================================================
// Norvim Advertising: image/video campaigns with prepaid budgets and
// automatic per-view billing. The public page only renders active ads;
// if none qualify, the slot stays hidden so there is no blank gap.
function isAdLive(ad) {
  const now = new Date();
  return ad && ad.status === "active" && Number(ad.remainingBudget || 0) >= Number(ad.costPerView || 0.01) &&
    (!ad.startAt || new Date(ad.startAt) <= now) && (!ad.endAt || new Date(ad.endAt) >= now);
}

async function uploadAdvertisementBuffer(buffer, mimetype) {
  return await new Promise((resolve,reject)=>{const stream=cloudinary.uploader.upload_stream({folder:"norvim/advertisements",resource_type:"auto"},(error,result)=>error?reject(error):resolve(result));stream.end(buffer);});
}

async function createSelfServeAdvertisement(req, res, ownerType) {
  try {
    const budget=Number(req.body.budget), costPerView=Number(req.body.costPerView||0.50), title=String(req.body.title||"").trim(), description=String(req.body.description||"").trim(), destinationUrl=String(req.body.destinationUrl||"").trim();
    if(!req.file)return res.status(400).json({message:"Choose an image or video for the advert."});
    if(!Number.isFinite(budget)||budget<10)return res.status(400).json({message:"Advertising budget must be at least KSh 10."});
    if(!Number.isFinite(costPerView)||costPerView<0.01)return res.status(400).json({message:"Cost per qualified view must be at least KSh 0.01."});
    if(!title)return res.status(400).json({message:"Advert title is required."});
    let owner,name,email,phone,balance;
    if(ownerType==="applicant"){owner=await Applicant.findById(req.applicantId).select("name email phone balance");name=owner?.name;email=owner?.email;phone=owner?.phone;balance=Number(owner?.balance||0);}else{owner=await Employer.findById(req.employer.employerId).select("companyName email phone balance");name=owner?.companyName;email=owner?.email;phone=owner?.phone;balance=Number(owner?.balance||0);}
    if(!owner)return res.status(404).json({message:"Account not found."});
    const result=await uploadAdvertisementBuffer(req.file.buffer,req.file.mimetype); const mediaType=req.file.mimetype.startsWith("video/")?"video":"image";
    const canUseWallet=balance>=budget;
    const ad=await Advertisement.create({applicantId:ownerType==="applicant"?owner._id:null,employerId:ownerType==="employer"?owner._id:null,advertiserName:name||"Norvim Advertiser",advertiserEmail:email,advertiserPhone:phone,title,description,mediaUrl:result.secure_url,mediaType,destinationUrl,status:canUseWallet?"active":"draft",startAt:new Date(),budget:canUseWallet?budget:0,remainingBudget:canUseWallet?budget:0,costPerView,costPerClick:0});
    if(canUseWallet){try{if(ownerType==="applicant")await debitApplicantWallet(owner._id,budget,`Advertising budget · ${title}`);else await debitEmployerWallet(owner._id,budget,`Advertising budget · ${title}`);}catch(walletError){await Advertisement.findByIdAndDelete(ad._id).catch(()=>{});throw walletError;}await Activity.create({message:`${ownerType==='applicant'?'Applicant':'Employer'} advert created: ${title} with KSh ${budget.toLocaleString()} budget.`});return res.status(201).json({message:`Advert posted successfully. KSh ${budget.toLocaleString()} was deducted from your Norvim wallet.`,ad,paymentMode:"wallet",balanceAfter:balance-budget});}
    if(!paystackConfigured())return res.status(503).json({message:`Your balance is KSh ${balance.toLocaleString()}, but this advert needs KSh ${budget.toLocaleString()}. Top up your wallet first or configure Paystack for an M-PESA prompt.`});
    const payPhone=normalizeKenyanPhone(phone);if(!/^\+2547\d{8}$/.test(payPhone))return res.status(400).json({message:"Your profile does not have a valid Kenyan M-PESA number. Update your profile first."});
    const reference=`norvim-ad-${Date.now()}-${crypto.randomBytes(5).toString("hex")}`.toLowerCase();const payment=await PaymentTransaction.create({applicantId:ownerType==="applicant"?owner._id:null,employerId:ownerType==="employer"?owner._id:null,type:"advertisement_budget",amount:budget,reference,status:"pending",metadata:{advertisementId:String(ad._id),ownerType,phone:payPhone,totalPrice:budget}});const charge=await (await createMpesaCharge({email,amount:budget,phone:payPhone,reference,metadata:{norvimType:"advertisement_budget",advertisementId:String(ad._id),ownerType}})).charge;payment.providerResponse=charge.data||charge;await payment.save();await AdvertisementPayment.create({advertisementId:ad._id,applicantId:ownerType==="applicant"?owner._id:null,employerId:ownerType==="employer"?owner._id:null,amount:budget,reference,status:"pending"});return res.status(201).json({message:charge.data?.display_text||`Complete the M-PESA prompt on ${payPhone} to fund your advert.`,ad,reference,status:charge.data?.status||"pending",paymentMode:"mpesa",phone:payPhone,paystackMode:paystackMode(), chargedPhone: mobileMoneyChargePhone(phone)});
  }catch(error){console.error("SELF SERVE AD ERROR",error);return res.status(400).json({message:error.message||"Unable to post advertisement."});}
}
app.post("/api/applicant/advertising",verifyApplicant,uploadAdvertisementMedia.single("media"),(req,res)=>createSelfServeAdvertisement(req,res,"applicant"));
app.post("/api/employer/advertising",employerAuth,uploadAdvertisementMedia.single("media"),(req,res)=>createSelfServeAdvertisement(req,res,"employer"));
app.get("/api/applicant/advertising",verifyApplicant,async(req,res)=>{try{res.json(await Advertisement.find({applicantId:req.applicantId}).sort({createdAt:-1}).limit(100).lean());}catch(e){res.status(500).json({message:"Failed to load your adverts."});}});
app.get("/api/employer/advertising",employerAuth,async(req,res)=>{try{res.json(await Advertisement.find({employerId:req.employer.employerId}).sort({createdAt:-1}).limit(100).lean());}catch(e){res.status(500).json({message:"Failed to load your adverts."});}});
app.get("/api/advertising/payment/verify/:reference",async(req,res)=>{try{const token=req.headers.authorization?.split(" ")[1];if(!token)return res.status(401).json({message:"No token provided."});const decoded=jwt.verify(token,JWT_SECRET);let query;if(decoded.role==="applicant"&&decoded.id) query={reference:req.params.reference,applicantId:decoded.id};else if(decoded.role==="employer"&&decoded.employerId) query={reference:req.params.reference,employerId:decoded.employerId};else return res.status(403).json({message:"This payment does not belong to this account type."});const payment=await PaymentTransaction.findOne(query);if(!payment)return res.status(404).json({message:"Advertising payment not found."});if(paystackConfigured()&&payment.status==="pending"){try{let result=await paystackRequest(`/transaction/verify/${encodeURIComponent(payment.reference)}`);if(["pending","pay_offline"].includes(String(result.data?.status||"").toLowerCase())){try{result=await paystackRequest(`/charge/${encodeURIComponent(payment.reference)}`);}catch(_){}}if(result.data?.status==="success"){const updated=await PaymentTransaction.findOneAndUpdate({_id:payment._id,status:{$ne:"success"}},{$set:{status:"success",providerResponse:result.data}},{new:true});if(updated)await fundAdvertisementFromPayment(updated);}else if(["failed","reversed"].includes(String(result.data?.status||"").toLowerCase())){await PaymentTransaction.findOneAndUpdate({_id:payment._id,status:"pending"},{$set:{status:"failed",providerResponse:result.data}});}}catch(_){} }const fresh=await PaymentTransaction.findById(payment._id).lean();res.json({reference:fresh.reference,status:fresh.status,amount:fresh.amount});}catch(e){res.status(401).json({message:"Unable to verify advertising payment."});}});

app.get("/api/advertising/active", async (req, res) => {
  try {
    const ads = await Advertisement.find({ status: "active", remainingBudget: { $gt: 0 }, $or: [{ startAt: null }, { startAt: { $lte: new Date() } }], $and: [{ $or: [{ endAt: null }, { endAt: { $gte: new Date() } }] }] }).sort({ createdAt: -1 }).limit(500).lean();
    const liveAds = ads.filter(isAdLive);
    if (!liveAds.length) return res.status(204).end();
    // Rotate a maximum of two sponsored cards per 10-minute window instead of
    // rendering every active advertisement on every page at once.
    const bucket = Math.floor(Date.now() / (10 * 60 * 1000));
    const start = (bucket * 2) % liveAds.length;
    const rotatingAds = liveAds.length <= 2 ? liveAds : [liveAds[start], liveAds[(start + 1) % liveAds.length]];
    res.set("Cache-Control", "no-store");
    res.json(rotatingAds.map(ad => ({ _id: ad._id, title: ad.title, description: ad.description, mediaUrl: ad.mediaUrl, mediaType: ad.mediaType, destinationUrl: ad.destinationUrl, advertiserName: ad.advertiserName })));
  } catch (error) { res.status(500).json({ message: "Failed to load adverts." }); }
});

app.post("/api/advertising/:id/view", async (req, res) => {
  try {
    const cost = 0; // determined from the database below; never trust the browser.
    const ad = await Advertisement.findOneAndUpdate(
      { _id: req.params.id, status: "active", remainingBudget: { $gte: 0.01 }, $or: [{ startAt: null }, { startAt: { $lte: new Date() } }], $and: [{ $or: [{ endAt: null }, { endAt: { $gte: new Date() } }] }] },
      { $inc: { impressions: 1 } }, { new: true }
    );
    if (!ad) return res.status(204).end();
    const amount = Number(ad.costPerView || 0.01);
    const charged = await Advertisement.findOneAndUpdate({ _id: ad._id, status: "active", remainingBudget: { $gte: amount } }, { $inc: { remainingBudget: -amount, amountSpent: amount, qualifiedViews: 1 } }, { new: true });
    if (!charged) return res.status(204).end();
    if (charged.remainingBudget < charged.costPerView) { charged.status = "completed"; await charged.save(); }
    res.json({ charged: amount });
  } catch (error) { res.status(400).json({ message: "Unable to record advert view." }); }
});

app.post("/api/advertising/:id/click", async (req, res) => {
  try { await Advertisement.updateOne({ _id: req.params.id, status: { $in: ["active"] } }, { $inc: { clicks: 1 } }); res.json({ ok: true }); }
  catch (error) { res.status(400).json({ message: "Unable to record advert click." }); }
});

async function fundOwnedAdvertisement(req, res, ownerType) {
  try {
    const amount = Number(req.body.amount);
    if (!Number.isFinite(amount) || amount < 10 || amount > 1000000) return res.status(400).json({ message: "Recharge amount must be between KSh 10 and KSh 1,000,000." });
    const ownerId = ownerType === "applicant" ? req.applicantId : req.employer.employerId;
    const owner = ownerType === "applicant"
      ? await Applicant.findById(ownerId).select("name email phone balance")
      : await Employer.findById(ownerId).select("companyName email phone balance");
    if (!owner) return res.status(404).json({ message: "Account not found." });
    const ownerFilter = ownerType === "applicant" ? { applicantId: owner._id } : { employerId: owner._id };
    const ad = await Advertisement.findOne({ _id: req.params.id, ...ownerFilter });
    if (!ad) return res.status(404).json({ message: "Advertisement not found in your account." });

    const balance = Number(owner.balance || 0);
    const ownerName = ownerType === "applicant" ? owner.name : owner.companyName;
    if (balance >= amount) {
      const reference = `norvim-ad-wallet-${Date.now()}-${crypto.randomBytes(5).toString("hex")}`.toLowerCase();
      if (ownerType === "applicant") await debitApplicantWallet(owner._id, amount, `Advert budget recharge · ${ad.title}`, reference);
      else await debitEmployerWallet(owner._id, amount, `Advert budget recharge · ${ad.title}`, reference);
      const payment = await PaymentTransaction.create({
        applicantId: ownerType === "applicant" ? owner._id : null,
        employerId: ownerType === "employer" ? owner._id : null,
        type: "advertisement_budget", amount, reference, status: "success",
        metadata: { advertisementId: String(ad._id), ownerType, paymentMode: "wallet" }
      });
      ad.budget = Number(ad.budget || 0) + amount;
      ad.remainingBudget = Number(ad.remainingBudget || 0) + amount;
      if (["draft", "completed"].includes(ad.status)) ad.status = "active";
      await ad.save();
      await upsertPaymentActivity(payment, `Advert budget recharge successful: KSh ${amount.toLocaleString()} for ${ad.title} · ${ownerName}.`);
      return res.json({ message: `KSh ${amount.toLocaleString()} was added to your advert budget from your Norvim wallet.`, ad, status: "success", paymentMode: "wallet", balanceAfter: balance - amount });
    }

    if (!paystackConfigured()) return res.status(503).json({ message: `Your wallet has KSh ${balance.toLocaleString()}, but you need KSh ${amount.toLocaleString()}. Top up your wallet first or configure Paystack for M-PESA.` });
    const phone = normalizeKenyanPhone(req.body.phone || owner.phone);
    if (!/^\+2547\d{8}$/.test(phone)) return res.status(400).json({ message: "Add a valid Kenyan M-PESA number in your profile or recharge form." });
    const email = String(owner.email || "").trim().toLowerCase();
    if (!email) return res.status(400).json({ message: "Your account email is required for the M-PESA payment." });
    const reference = `norvim-ad-recharge-${Date.now()}-${crypto.randomBytes(5).toString("hex")}`.toLowerCase();
    const payment = await PaymentTransaction.create({
      applicantId: ownerType === "applicant" ? owner._id : null,
      employerId: ownerType === "employer" ? owner._id : null,
      type: "advertisement_budget", amount, reference, status: "pending",
      metadata: { advertisementId: String(ad._id), ownerType, paymentMode: "mpesa", phone, email }
    });
    await AdvertisementPayment.create({ advertisementId: ad._id, applicantId: ownerType === "applicant" ? owner._id : null, employerId: ownerType === "employer" ? owner._id : null, amount, reference, email, phone, status: "pending" });
    await upsertPaymentActivity(payment, `Advert budget recharge started: KSh ${amount.toLocaleString()} for ${ad.title} · ${ownerName}.`);
    try {
      const charge = await (await createMpesaCharge({ email, amount, phone, reference, metadata: { norvimType: "advertisement_budget", advertisementId: String(ad._id), ownerType } })).charge;
      payment.providerResponse = charge.data || charge;
      await payment.save();
      return res.json({ message: charge.data?.display_text || `Complete the M-PESA prompt on ${phone} to recharge your advert.`, reference, status: charge.data?.status || "pending", amount, ad, paystackMode: paystackMode(), chargedPhone: mobileMoneyChargePhone(phone) });
    } catch (e) {
      payment.status = "failed"; payment.providerResponse = { message: e.message }; await payment.save();
      await AdvertisementPayment.updateOne({ reference }, { $set: { status: "failed", providerResponse: { message: e.message } } });
      await upsertPaymentActivity(payment, `Advert budget recharge failed: KSh ${amount.toLocaleString()} for ${ad.title} · ${e.message}.`);
      throw e;
    }
  } catch (error) {
    console.error("OWNER AD RECHARGE ERROR", error);
    return res.status(400).json({ message: error.message || "Unable to recharge advert budget." });
  }
}

app.post("/api/applicant/advertising/:id/fund", verifyApplicant, (req, res) => fundOwnedAdvertisement(req, res, "applicant"));
app.post("/api/employer/advertising/:id/fund", employerAuth, (req, res) => fundOwnedAdvertisement(req, res, "employer"));

app.get("/api/admin/advertising", adminAuth, async (req, res) => {
  try { res.json(await Advertisement.find({}).sort({ createdAt: -1 }).limit(500).lean()); }
  catch (error) { res.status(500).json({ message: "Failed to load adverts." }); }
});

app.post("/api/admin/advertising", adminAuth, uploadAdvertisementMedia.single("media"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ message: "Choose an image or video." });
    const isVideo = String(req.file.mimetype).startsWith("video/");
    const result = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream({ folder: "norvim/advertisements", resource_type: "auto" }, (error, uploaded) => error ? reject(error) : resolve(uploaded));
      stream.end(req.file.buffer);
    });
    const budget = Math.max(0, Number(req.body.budget || 0));
    const costPerView = Math.max(0.01, Number(req.body.costPerView || 0.50));
    const ad = await Advertisement.create({ advertiserName: String(req.body.advertiserName || "Norvim Advertiser").trim(), advertiserEmail: String(req.body.advertiserEmail || "").trim(), advertiserPhone: String(req.body.advertiserPhone || "").trim(), title: String(req.body.title || "Sponsored advert").trim(), description: String(req.body.description || "").trim(), mediaUrl: result.secure_url, mediaType: isVideo ? "video" : "image", destinationUrl: String(req.body.destinationUrl || "").trim(), status: budget >= costPerView ? "active" : "draft", startAt: req.body.startAt ? new Date(req.body.startAt) : new Date(), endAt: req.body.endAt ? new Date(req.body.endAt) : undefined, budget, remainingBudget: budget, costPerView, costPerClick: Math.max(0, Number(req.body.costPerClick || 0)) });
    await Activity.create({ message: `Advertisement created for ${ad.advertiserName}: ${ad.title}.` });
    res.status(201).json({ message: "Advertisement created.", ad });
  } catch (error) { console.error(error); res.status(400).json({ message: error.message || "Failed to create advertisement." }); }
});

app.put("/api/admin/advertising/:id", adminAuth, async (req, res) => {
  try { const allowed = {}; ["status","title","description","destinationUrl","endAt","costPerView","costPerClick"].forEach(k => { if (req.body[k] !== undefined) allowed[k] = req.body[k]; }); const ad = await Advertisement.findByIdAndUpdate(req.params.id, { $set: allowed }, { new: true, runValidators: true }); if (!ad) return res.status(404).json({ message: "Advertisement not found." }); res.json({ message: "Advertisement updated.", ad }); }
  catch (error) { res.status(400).json({ message: error.message || "Failed to update advertisement." }); }
});

app.delete("/api/admin/advertising/:id", adminAuth, async (req, res) => {
  try {
    const ad = await Advertisement.findByIdAndDelete(req.params.id);
    if (!ad) return res.status(404).json({ message: "Advertisement not found." });
    await AdvertisementPayment.deleteMany({ advertisementId: ad._id }).catch(() => {});
    await Activity.create({ message: `Advertisement deleted: ${ad.title}.` });
    res.json({ message: "Advertisement deleted." });
  } catch (error) { res.status(400).json({ message: error.message || "Failed to delete advertisement." }); }
});

app.post("/api/admin/advertising/:id/pay", adminAuth, async (req, res) => {
  try {
    if (!paystackConfigured()) return res.status(503).json({ message: "Advertising payments are not configured. Add PAYSTACK_SECRET_KEY first." });
    const ad = await Advertisement.findById(req.params.id);
    if (!ad) return res.status(404).json({ message: "Advertisement not found." });
    const amount = Number(req.body.amount);
    const email = String(req.body.email || ad.advertiserEmail || "").trim().toLowerCase();
    const phone = normalizeKenyanPhone(req.body.phone || ad.advertiserPhone);
    if (!Number.isFinite(amount) || amount < 10 || amount > 1000000) return res.status(400).json({ message: "Advertising payment must be between KSh 10 and KSh 1,000,000." });
    if (!email) return res.status(400).json({ message: "Advertiser email is required for payment." });
    if (!/^\+2547\d{8}$/.test(phone)) return res.status(400).json({ message: "A valid Kenyan M-PESA number is required for advertising payment." });
    const reference = `norvim-ad-${ad._id}-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`.toLowerCase();
    const payment = await AdvertisementPayment.create({ advertisementId: ad._id, amount, reference, email, phone, status: "pending" });
    const providerPayment = await PaymentTransaction.create({ type: "advertisement_budget", product: "norvim_revenue", amount, reference, status: "pending", metadata: { advertisementId: String(ad._id), ownerType: "admin", phone, email } });
    try {
      const charge = await (await createMpesaCharge({email,amount,phone,reference,metadata:{norvimType:"advertisement_budget",advertisementId:String(ad._id)}})).charge;
      payment.providerResponse = charge.data || charge;
      providerPayment.providerResponse = charge.data || charge;
      await providerPayment.save();
      payment.status = charge.data?.status === "success" ? "success" : "pending";
      await payment.save();
      if (payment.status === "success") { providerPayment.status = "success"; await providerPayment.save(); ad.budget += amount; ad.remainingBudget += amount; if (["draft","completed"].includes(ad.status)) ad.status = "active"; await ad.save(); }
      res.json({ message: payment.status === "success" ? "Advertising budget funded successfully." : (charge.data?.display_text || "Complete the M-PESA authorization on the advertiser's phone."), reference, status: payment.status, amount });
    } catch (providerError) { payment.status = "failed"; payment.providerResponse = { message: providerError.message }; await payment.save(); providerPayment.status = "failed"; providerPayment.providerResponse = { message: providerError.message }; await providerPayment.save(); throw providerError; }
  } catch (error) { res.status(400).json({ message: error.message || "Unable to process advertising payment." }); }
});

app.post("/api/admin/advertising/:id/fund", adminAuth, async (req, res) => {
  try { const amount = Number(req.body.amount); if (!Number.isFinite(amount) || amount < 10) return res.status(400).json({ message: "Funding amount must be at least KSh 10." }); const ad = await Advertisement.findById(req.params.id); if (!ad) return res.status(404).json({ message: "Advertisement not found." }); ad.budget += amount; ad.remainingBudget += amount; if (ad.status === "completed" || ad.status === "draft") ad.status = "active"; await ad.save(); res.json({ message: "Advertising balance funded.", ad }); }
  catch (error) { res.status(400).json({ message: error.message || "Failed to fund advert." }); }
});

app.get("/api/admin/marketplace/comments", adminAuth, async (req, res) => {
  try { res.json(await PublicComment.find({}).populate("applicantId", "name email").sort({ createdAt: -1 }).limit(500).lean()); }
  catch (error) { res.status(500).json({ message: "Failed to load comments." }); }
});

app.put("/api/admin/marketplace/comments/:id", adminAuth, async (req, res) => {
  try {
    const status = String(req.body.status || "").trim();
    if (!["approved", "hidden", "rejected"].includes(status)) return res.status(400).json({ message: "Invalid comment status." });
    const comment = await PublicComment.findByIdAndUpdate(req.params.id, { $set: { status, moderationReason: String(req.body.reason || "").trim().slice(0, 300) } }, { new: true });
    if (!comment) return res.status(404).json({ message: "Comment not found." });
    await Activity.create({ message: `Marketplace public comment ${comment._id} was ${status}.` });
    res.json({ message: "Comment updated.", comment });
  } catch (error) { res.status(400).json({ message: "Failed to update comment." }); }
});

app.delete("/api/admin/marketplace/comments/:id", adminAuth, async (req, res) => {
  try {
    const comment = await PublicComment.findByIdAndDelete(req.params.id);
    if (!comment) return res.status(404).json({ message: "Comment not found." });
    await Activity.create({ message: `Marketplace public comment ${comment._id} was deleted by an administrator.` });
    res.json({ message: "Comment deleted." });
  } catch (error) { res.status(400).json({ message: "Failed to delete comment." }); }
});

app.post("/api/admin/bookings/:id/payout", adminAuth, async (req, res) => {
  try {
    if (!paystackConfigured()) return res.status(503).json({ message: "Payments are not configured." });
    const booking = await LabourBooking.findById(req.params.id);
    if (!booking) return res.status(404).json({ message: "Booking not found." });
    if (booking.paymentStatus !== "paid") return res.status(400).json({ message: "The booking payment has not been confirmed." });
    if (booking.payoutStatus === "paid") return res.status(409).json({ message: "Worker payout has already been released." });
    const pending = await PaymentTransaction.findOne({ bookingId: booking._id, type: "payout", status: "payout_pending" });
    if (pending || booking.payoutStatus === "pending") return res.status(409).json({ message: "A worker payout is already being processed." });
    const payout = await payoutWorkerForBooking(booking);
    if (!payout) return res.status(400).json({ message: "Worker payout could not be started." });
    if (payout?.reference) {
      await upsertPaymentActivity({ reference: payout.reference, type: "payout" }, `Worker payout ${payout.status === "payout_success" ? "successful" : "submitted"}: KSh ${Number(payout.amount || 0).toLocaleString()} for booking #${String(booking._id).slice(-8)}.`);
    } else {
      await Activity.create({ message: `Administrator released worker payout for booking #${String(booking._id).slice(-8)}.`, kind: "payment" });
    }
    res.json({ message: payout.status === "payout_success" ? "Worker payout sent successfully." : "Worker payout submitted and is being processed.", payout });
  } catch (error) { res.status(400).json({ message: error.message || "Worker payout failed." }); }
});

app.post("/api/admin/wallet/withdraw", adminAuth, async (req, res) => {
  try {
    if (!paystackConfigured()) return res.status(503).json({ message: "Withdrawals are not configured. Add PAYSTACK_SECRET_KEY first." });
    const amount = Number(req.body.amount);
    if (!Number.isFinite(amount) || amount < 10 || amount > 1000000) return res.status(400).json({ message: "Enter a withdrawal between KSh 10 and KSh 1,000,000." });
    const phone = normalizeKenyanPhone(req.body.phone || process.env.ADMIN_PAYOUT_PHONE);
    if (!/^\+2547\d{8}$/.test(phone)) return res.status(400).json({ message: "Add a valid Kenyan M-PESA number for the Norvim payout." });

    const [commAgg, premiumAgg, adAgg, fineAgg, adminPayoutAgg] = await Promise.all([
      AccountTransaction.aggregate([{ $match: { type: "commission" } }, { $group: { _id: null, total: { $sum: "$amount" } } }]),
      PaymentTransaction.aggregate([{ $match: { type: "premium", status: "success" } }, { $group: { _id: null, total: { $sum: "$amount" } } }]),
      Advertisement.aggregate([{ $group: { _id: null, total: { $sum: "$amountSpent" } } }]),
      PaymentTransaction.aggregate([{ $match: { type: "marketplace_fine", status: "success" } }, { $group: { _id: null, total: { $sum: "$amount" } } }]),
      PaymentTransaction.aggregate([{ $match: { type: "admin_payout", status: "payout_success" } }, { $group: { _id: null, total: { $sum: "$amount" } } }])
    ]);
    const n = a => Number(a?.[0]?.total || 0);
    const available = Math.max(0, n(commAgg) + n(premiumAgg) + n(adAgg) + n(fineAgg) - n(adminPayoutAgg));
    if (amount > available) return res.status(400).json({ message: `Insufficient Norvim earnings. Available for withdrawal: KSh ${available.toLocaleString()}.` });

    const pending = await PaymentTransaction.findOne({ type: "admin_payout", status: "payout_pending" });
    if (pending) return res.status(409).json({ message: "A Norvim withdrawal is already being processed." });
    const reference = `norvim-admin-withdraw-${Date.now()}-${crypto.randomBytes(5).toString("hex")}`.toLowerCase();
    const payment = await PaymentTransaction.create({ type: "admin_payout", product: "norvim_revenue", amount, reference, status: "payout_pending", metadata: { phone } });
    await upsertPaymentActivity(payment, `Norvim wallet withdrawal started: KSh ${amount.toLocaleString()} · ${phone}.`);
    try {
      const recipient = await paystackRequest("/transferrecipient", "POST", { type: "mobile_money", name: "Norvim", account_number: phone.replace(/^\+/, ""), bank_code: "MPESA", currency: "KES" });
      const transfer = await paystackRequest("/transfer", "POST", { source: "balance", amount: Math.round(amount * 100), recipient: recipient.data.recipient_code, reason: `Norvim platform earnings withdrawal`, reference, currency: "KES" });
      payment.providerResponse = transfer.data || transfer;
      payment.metadata = { ...(payment.metadata || {}), recipientCode: recipient.data.recipient_code };
      payment.status = transfer.data?.status === "success" ? "payout_success" : "payout_pending";
      await payment.save();
      await upsertPaymentActivity(payment, `Norvim platform withdrawal ${payment.status === "payout_success" ? "successful" : "submitted"}: KSh ${amount.toLocaleString()} · ${phone}.`);
      return res.json({ message: payment.status === "payout_success" ? "Norvim funds sent to the M-PESA number." : "Norvim withdrawal submitted and is being processed.", reference, status: payment.status, amount, availableBefore: available });
    } catch (providerError) {
      payment.status = "payout_failed"; payment.providerResponse = { message: providerError.message }; await payment.save(); await upsertPaymentActivity(payment, `Norvim wallet withdrawal failed: KSh ${amount.toLocaleString()} · ${providerError.message}.`); throw providerError;
    }
  } catch (error) { console.error("[ADMIN WITHDRAWAL]", error); res.status(400).json({ message: error.message || "Unable to process Norvim withdrawal." }); }
});

app.get("/api/admin/finance-summary", adminAuth, async (req, res) => {
  try {
    const [balanceAgg, employerBalanceAgg, adminBalanceAgg, topups, adminTopups, marketplace, premium, payouts, commissions, adRevenue, fines, adminPayouts] = await Promise.all([
      Applicant.aggregate([{ $group: { _id: null, total: { $sum: { $ifNull: ["$balance", 0] } }, accounts: { $sum: 1 } } }]),
      Employer.aggregate([{ $group: { _id: null, total: { $sum: { $ifNull: ["$balance", 0] } }, accounts: { $sum: 1 } } }]),
      Admin.aggregate([{ $group: { _id: null, total: { $sum: { $ifNull: ["$balance", 0] } } } }]),
      PaymentTransaction.aggregate([{ $match: { type: "wallet_topup", status: "success" } }, { $group: { _id: null, total: { $sum: "$amount" } } }]),
      PaymentTransaction.aggregate([{ $match: { type: "admin_topup", status: "success" } }, { $group: { _id: null, total: { $sum: "$amount" } } }]),
      PaymentTransaction.aggregate([{ $match: { type: "marketplace_payment", status: "success" } }, { $group: { _id: null, total: { $sum: "$amount" } } }]),
      PaymentTransaction.aggregate([{ $match: { type: "premium", status: "success" } }, { $group: { _id: null, total: { $sum: "$amount" } } }]),
      PaymentTransaction.aggregate([{ $match: { type: "payout", status: "payout_success" } }, { $group: { _id: null, total: { $sum: "$amount" } } }]),
      AccountTransaction.aggregate([{ $match: { type: "commission" } }, { $group: { _id: null, total: { $sum: "$amount" } } }]),
      Advertisement.aggregate([{ $group: { _id: null, total: { $sum: "$amountSpent" } } }]),
      PaymentTransaction.aggregate([{ $match: { type: "marketplace_fine", status: "success" } }, { $group: { _id: null, total: { $sum: "$amount" } } }]),
      PaymentTransaction.aggregate([{ $match: { type: "admin_payout", status: "payout_success" } }, { $group: { _id: null, total: { $sum: "$amount" } } }])
    ]);
    const n = a => Number(a?.[0]?.total || 0);
    const norvimEarnings = Math.max(0, n(commissions) + n(premium) + n(adRevenue) + n(fines));
    res.json({ totalPlatformBalance: Number(balanceAgg?.[0]?.total || 0) + Number(employerBalanceAgg?.[0]?.total || 0) + Number(adminBalanceAgg?.[0]?.total || 0), applicantWalletBalance: Number(balanceAgg?.[0]?.total || 0), employerWalletBalance: Number(employerBalanceAgg?.[0]?.total || 0), adminWalletBalance: Number(adminBalanceAgg?.[0]?.total || 0), accounts: Number(balanceAgg?.[0]?.accounts || 0) + Number(employerBalanceAgg?.[0]?.accounts || 0), walletTopups: n(topups), adminTopups: n(adminTopups), marketplacePayments: n(marketplace), premiumRevenue: n(premium), payouts: n(payouts), commissionRevenue: n(commissions), advertisingRevenue: n(adRevenue), marketplaceFines: n(fines), adminWithdrawals: n(adminPayouts), availableNorvimEarnings: Math.max(0, norvimEarnings - n(adminPayouts)) });
  } catch (error) { res.status(500).json({ message: "Failed to load financial summary." }); }
});

app.get("/api/admin/payments/by-reference/:reference", adminAuth, async (req, res) => {
  try {
    const payment = await PaymentTransaction.findOne({ reference: req.params.reference }).lean();
    if (!payment) return res.status(404).json({ message: "Payment record not found." });
    res.json(payment);
  } catch (error) { res.status(400).json({ message: "Unable to load payment record." }); }
});

app.get("/api/admin/payments", adminAuth, async (req, res) => {
  try {
    const payments = await PaymentTransaction.find({}).populate("applicantId", "name email phone balance").populate("employerId", "companyName email phone balance").populate("bookingId", "status payoutStatus payoutReference").sort({ createdAt: -1 }).limit(1000).lean();
    res.json(payments);
  } catch (error) { res.status(500).json({ message: "Failed to load payment records." }); }
});

app.delete("/api/admin/payments/:id", adminAuth, async (req, res) => {
  try {
    const payment = await PaymentTransaction.findById(req.params.id);
    if (!payment) return res.status(404).json({ message: "Transaction record not found." });
    // Deleting from this audit list never reverses provider activity or changes wallet balances.
    await PaymentTransaction.deleteOne({ _id: payment._id });
    res.json({ message: "Transaction record deleted. No payment or wallet balance was changed." });
  } catch (error) { res.status(400).json({ message: error.message || "Unable to delete transaction record." }); }
});

app.post("/api/admin/payments/:id/refund", adminAuth, async (req, res) => {
  try {
    if (!paystackConfigured()) return res.status(503).json({ message: "Payments are not configured." });
    const payment = await PaymentTransaction.findById(req.params.id);
    if (!payment || payment.status !== "success" || payment.type === "payout") return res.status(400).json({ message: "Only successful customer payments can be refunded." });
    if (payment.status === "refunded") return res.status(409).json({ message: "Payment is already refunded." });
    const result = await paystackRequest("/refund", "POST", { transaction: payment.reference });
    payment.status = "refunded"; payment.providerResponse = result.data || result; await payment.save();
    if (payment.bookingId) await LabourBooking.findByIdAndUpdate(payment.bookingId, { paymentStatus: "refunded" });
    await Activity.create({ message: `Payment ${payment.reference} was refunded by an administrator.`, kind:"payment", reference: payment.reference });
    res.json({ message: "Refund submitted successfully.", payment });
  } catch (error) { res.status(400).json({ message: error.message || "Refund failed." }); }
});

app.get("/api/admin/premium", adminAuth, async (req, res) => {
  try { res.json(await PremiumSubscription.find({}).populate("applicantId", "name email balance").populate("employerId", "companyName email").sort({ createdAt: -1 }).limit(500).lean()); }
  catch (error) { res.status(500).json({ message: "Failed to load Premium subscriptions." }); }
});

app.delete("/api/admin/premium/:id", adminAuth, async (req, res) => {
  try { const sub = await PremiumSubscription.findByIdAndDelete(req.params.id); if (!sub) return res.status(404).json({ message: "Premium subscription not found." }); await Activity.create({ message: `Admin deleted ${sub.product} Premium subscription ${sub._id}.`, kind: "general" }); res.json({ message: "Premium subscription deleted." }); }
  catch (error) { res.status(400).json({ message: error.message || "Unable to delete Premium subscription." }); }
});

app.post("/api/admin/premium/grant", adminAuth, async (req, res) => {
  try {
    const product = String(req.body.product || "").trim();
    const applicantId = req.body.applicantId || null;
    const employerId = req.body.employerId || null;
    if (!["jobs", "marketplace"].includes(product) || (!applicantId && !employerId) || (applicantId && employerId)) return res.status(400).json({ message: "Provide one account and a valid Premium product." });
    const expiresAt = req.body.expiresAt ? new Date(req.body.expiresAt) : null;
    if (expiresAt && Number.isNaN(expiresAt.getTime())) return res.status(400).json({ message: "Invalid expiry date." });
    const sub = await PremiumSubscription.create({ applicantId, employerId, product, status: "active", amount: 0, expiresAt });
    if (applicantId) await notifyApplicant(applicantId, `Norvim Premium: ${product === "jobs" ? "Jobs" : "Marketplace"} Premium has been activated on your account.`);
    res.status(201).json({ message: "Premium activated.", subscription: sub });
  } catch (error) { res.status(400).json({ message: error.message || "Failed to grant Premium." }); }
});

app.put("/api/admin/premium/:id/status", adminAuth, async (req, res) => {
  try {
    const status = String(req.body.status || "").trim();
    if (!["active", "expired", "cancelled"].includes(status)) return res.status(400).json({ message: "Invalid Premium status." });
    const sub = await PremiumSubscription.findByIdAndUpdate(req.params.id, { $set: { status } }, { new: true });
    if (!sub) return res.status(404).json({ message: "Premium subscription not found." });
    if (sub.applicantId) await notifyApplicant(sub.applicantId, `Norvim Premium status: ${status}.`);
    res.json({ message: "Premium status updated.", subscription: sub });
  } catch (error) { res.status(400).json({ message: "Failed to update Premium." }); }
});

async function applyApplicantBalanceAdjustment(identifier, amount, description) {
    const value = String(identifier || "").trim();
    if (!value) throw new Error("Enter the applicant phone number or registered name.");
    const normalized = value.replace(/[^0-9+]/g, "");
    let applicant = null;
    if (normalized) {
        const phoneCandidates = [value, normalized];
        if (!normalized.startsWith("+")) phoneCandidates.push("+" + normalized);
        applicant = await Applicant.findOne({ phone: { $in: phoneCandidates } });
    }
    if (!applicant) {
        const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        applicant = await Applicant.findOne({ name: new RegExp(`^${escaped}$`, "i") });
    }
    if (!applicant) throw new Error("Applicant account not found. Use the registered phone number or exact registered name.");
    applicant.balance = Number(applicant.balance || 0) + amount;
    await applicant.save();
    const tx = await AccountTransaction.create({ applicantId: applicant._id, type: amount > 0 ? "credit" : "debit", amount, balanceAfter: applicant.balance, description });
    await notifyApplicant(applicant._id, `Account balance updated by KSh ${amount.toLocaleString()}. New balance: KSh ${applicant.balance.toLocaleString()}.`);
    return { applicant, tx };
}

app.post("/api/admin/accounts/adjust-balance", adminAuth, async (req, res) => {
  try {
    const amount = Number(req.body.amount);
    const description = String(req.body.description || "Admin account adjustment").trim().slice(0, 500);
    if (!Number.isFinite(amount) || amount === 0) return res.status(400).json({ message: "Enter a non-zero amount." });
    const result = await applyApplicantBalanceAdjustment(req.body.identifier, amount, description);
    res.json({ message: "Balance updated.", balance: result.applicant.balance, transaction: result.tx, applicant: { name: result.applicant.name, phone: result.applicant.phone } });
  } catch (error) { res.status(400).json({ message: error.message || "Failed to adjust balance." }); }
});

app.post("/api/admin/accounts/:id/adjust-balance", adminAuth, async (req, res) => {
  try {
    const amount = Number(req.body.amount);
    const description = String(req.body.description || "Admin account adjustment").trim().slice(0, 500);
    if (!Number.isFinite(amount) || amount === 0) return res.status(400).json({ message: "Enter a non-zero amount." });
    const applicant = await Applicant.findById(req.params.id);
    if (!applicant) return res.status(404).json({ message: "Applicant account not found." });
    const result = await applyApplicantBalanceAdjustment(applicant.phone || applicant.name, amount, description);
    res.json({ message: "Balance updated.", balance: result.applicant.balance, transaction: result.tx, applicant: { name: result.applicant.name, phone: result.applicant.phone } });
  } catch (error) { res.status(400).json({ message: error.message || "Failed to adjust balance." }); }
});

// Admin: create categories.
app.post("/api/marketplace/categories", adminAuth, async (req, res) => {
    try {
        const name = String(req.body.name || "").trim();
        if (!name) return res.status(400).json({ message: "Category name is required." });
        const category = await ServiceCategory.create({ name, description: String(req.body.description || "").trim() });
        res.status(201).json({ message: "Service category created successfully.", category });
    } catch (error) {
        if (error.code === 11000) return res.status(409).json({ message: "That service category already exists." });
        res.status(400).json({ message: error.message || "Failed to create service category." });
    }
});

// Admin: enable/disable a category.
app.put("/api/marketplace/categories/:id", adminAuth, async (req, res) => {
    try {
        const category = await ServiceCategory.findByIdAndUpdate(req.params.id, { $set: { isActive: Boolean(req.body.isActive) } }, { new: true, runValidators: true });
        if (!category) return res.status(404).json({ message: "Category not found." });
        res.json({ message: "Category updated.", category });
    } catch (error) {
        res.status(400).json({ message: "Invalid category ID." });
    }
});

// Admin marketplace management: overview, requests, workers and moderation.
app.get("/api/admin/marketplace/cancellation-reports", adminAuth, async (req, res) => {
    try {
        const reports = await CancellationReport.find({})
            .populate("requestId", "title status location budget")
            .populate("bookingId", "cancellationReason status agreedAmount paymentStatus")
            .populate("reporterId", "name email phone profilePhoto")
            .populate("reportedApplicantId", "name email phone profilePhoto balance")
            .sort({ createdAt: -1 }).limit(500).lean();
        res.json(reports);
    } catch (error) { res.status(500).json({ message: "Failed to load cancellation reports." }); }
});

app.put("/api/admin/marketplace/cancellation-reports/:id/decision", adminAuth, async (req, res) => {
    try {
        const decision = String(req.body.decision || "").trim().toLowerCase();
        if (!["cleared", "guilty"].includes(decision)) return res.status(400).json({ message: "Choose cleared or guilty." });
        const adminNote = String(req.body.adminNote || "").trim().slice(0, 1500);
        const report = await CancellationReport.findById(req.params.id);
        if (!report) return res.status(404).json({ message: "Cancellation report not found." });
        if (report.status === "fine_applied") return res.status(409).json({ message: "This report has already been finalized and the fine has already been applied." });
        if (report.status === "cleared") return res.status(409).json({ message: "This report has already been finalized as Not Guilty." });

        if (decision === "cleared") {
            report.status = "cleared";
            report.adminNote = adminNote;
            report.decidedAt = new Date();
            await report.save();
            await notifyApplicant(report.reportedApplicantId, "Cancellation Decision: Your marketplace cancellation report was reviewed. You were found not guilty and no cancellation fine was applied.");
            await notifyApplicant(report.reporterId, "Cancellation Decision: Your marketplace cancellation report was reviewed. The other party was found not guilty and no cancellation fine was applied.");
            return res.json({ message: "Not guilty. No cancellation fine was applied.", report, fineApplied: false, solved: true });
        }

        // Found Guilty: apply the fine first. The helper writes a valid PaymentTransaction
        // with product=null (marketplace_fine is the transaction type, not a product).
        const result = await applyCancellationFine(report);
        report.adminNote = adminNote;
        await report.save();
        await notifyApplicant(report.reporterId, "Cancellation Decision: Your marketplace cancellation report was reviewed. The other party was found guilty and the KSh 100 cancellation fine has been applied immediately.");
        return res.json({ message: "Found guilty. KSh 100 fine applied immediately and the responsible person has been notified.", report, balance: result.applicant.balance, fineApplied: true, solved: true });
    } catch (error) {
        console.error("Cancellation decision error:", error);
        res.status(400).json({ message: error.message || "Failed to decide cancellation report." });
    }
});

app.post("/api/admin/marketplace/cancellation-reports/:id/fine", adminAuth, async (req, res) => {
    try {
        const report = await CancellationReport.findById(req.params.id);
        if (!report) return res.status(404).json({ message: "Cancellation report not found." });
        if (report.status !== "guilty") return res.status(400).json({ message: "Only a guilty report can receive a fine." });
        const result = await applyCancellationFine(report);
        res.json({ message: "KSh 100 cancellation fine applied.", balance: result.applicant.balance, report });
    } catch (error) { res.status(400).json({ message: error.message || "Failed to apply fine." }); }
});

app.delete("/api/admin/marketplace/cancellation-reports/:id", adminAuth, async (req, res) => {
    try {
        const report = await CancellationReport.findByIdAndDelete(req.params.id);
        if (!report) return res.status(404).json({ message: "Cancellation report not found." });
        res.json({ message: "Cancellation report deleted." });
    } catch (error) { res.status(400).json({ message: "Failed to delete cancellation report." }); }
});

app.get("/api/admin/marketplace/bookings", adminAuth, async (req, res) => {
    try {
        const bookings = await LabourBooking.find({})
            .populate("requestId", "title description status location budget")
            .populate("requesterId", "name email phone profilePhoto")
            .populate({ path: "workerId", populate: { path: "applicantId", select: "name email phone profilePhoto" } })
            .sort({ createdAt: -1 }).limit(500).lean();
        res.json(bookings);
    } catch (error) { res.status(500).json({ message: "Failed to load marketplace bookings." }); }
});

app.delete("/api/admin/marketplace/bookings/:id", adminAuth, async (req, res) => {
    try {
        const booking = await LabourBooking.findById(req.params.id);
        if (!booking) return res.status(404).json({ message: "Booking record not found." });

        const originalStatus = booking.status;
        const worker = await WorkerProfile.findById(booking.workerId);
        const request = booking.requestId ? await LabourRequest.findById(booking.requestId) : null;

        // This is an audit-record deletion only. Never delete or reverse payment records here.
        await CancellationReport.deleteOne({ bookingId: booking._id });
        await LabourBooking.deleteOne({ _id: booking._id });

        // Keep the labour request consistent with the state that existed before the booking
        // record was deleted. Active bookings reopen the request; completed/cancelled jobs stay closed.
        if (request) {
            if (["accepted", "in_progress"].includes(originalStatus)) {
                request.status = "pending";
                request.workerId = null;
                request.requestedWorkerId = null;
                await request.save();
                if (worker) { worker.availability.status = "Available"; await worker.save(); }
            } else if (originalStatus === "completed") {
                request.status = "completed";
                await request.save();
            } else if (originalStatus === "cancelled") {
                request.status = "cancelled";
                await request.save();
                if (worker) { worker.availability.status = "Available"; await worker.save(); }
            }
        }
        await Activity.create({ message: `Marketplace booking #${String(booking._id).slice(-6)} record deleted by administrator.`, kind: "general" });
        res.json({ message: "Booking record deleted successfully. Payment transactions and wallet balances were preserved.", deletedBookingId: String(booking._id), originalStatus });
    } catch (error) {
        console.error("Admin booking delete error:", error);
        res.status(400).json({ message: error.message || "Failed to delete booking record." });
    }
});

app.get("/api/admin/marketplace/calls", adminAuth, async (req, res) => {
    try {
        const calls = await MarketplaceCall.find({})
            .populate("callerId", "name email phone")
            .populate("workerApplicantId", "name email phone")
            .populate("workerId", "displayName")
            .sort({ createdAt: -1 }).limit(500).lean();
        res.json(calls);
    } catch (error) { res.status(500).json({ message: "Failed to load marketplace call records." }); }
});

app.delete("/api/admin/marketplace/calls/:id", adminAuth, async (req, res) => {
    try {
        const call = await MarketplaceCall.findByIdAndDelete(req.params.id);
        if (!call) return res.status(404).json({ message: "Worker call record not found." });
        res.json({ message: "Worker call record deleted." });
    } catch (error) { res.status(400).json({ message: "Failed to delete worker call record." }); }
});

app.get("/api/admin/marketplace/summary", adminAuth, async (req, res) => {
    try {
        await expireOldLabourRequests();
        const [totalRequests, openRequests, acceptedRequests, inProgressRequests, completedRequests, expiredRequests, cancelledRequests, totalWorkers, activeWorkers, availableWorkers, suspendedWorkers, totalBookings, activeBookings, completedBookings, cancelledBookings, outsidePayments, paidBookings, pendingPayments, cancellationReports, pendingReports, guiltyReports, finedReports, totalCalls] = await Promise.all([
            LabourRequest.countDocuments({}),
            LabourRequest.countDocuments({ status: "pending" }),
            LabourRequest.countDocuments({ status: "accepted" }),
            LabourRequest.countDocuments({ status: "in_progress" }),
            LabourRequest.countDocuments({ status: "completed" }),
            LabourRequest.countDocuments({ status: "expired" }),
            LabourRequest.countDocuments({ status: "cancelled" }),
            WorkerProfile.countDocuments({}),
            WorkerProfile.countDocuments({ isActive: true }),
            WorkerProfile.countDocuments({ isActive: true, "availability.status": "Available" }),
            WorkerProfile.countDocuments({ isActive: false }),
            LabourBooking.countDocuments({}),
            LabourBooking.countDocuments({ status: { $in: ["accepted", "in_progress"] } }),
            LabourBooking.countDocuments({ status: "completed" }),
            LabourBooking.countDocuments({ status: "cancelled" }),
            LabourBooking.countDocuments({ paymentStatus: "outside_norvim" }),
            LabourBooking.countDocuments({ paymentStatus: "paid" }),
            LabourBooking.countDocuments({ paymentStatus: "pending" }),
            CancellationReport.countDocuments({}),
            CancellationReport.countDocuments({ status: "pending" }),
            CancellationReport.countDocuments({ status: "guilty" }),
            CancellationReport.countDocuments({ status: "fine_applied" }),
            MarketplaceCall.countDocuments({})
        ]);
        const fineAgg = await PaymentTransaction.aggregate([{ $match: { type: "marketplace_fine", status: "success" } }, { $group: { _id: null, total: { $sum: "$amount" } } }]);
        const commissionAgg = await AccountTransaction.aggregate([{ $match: { type: "commission" } }, { $group: { _id: null, total: { $sum: "$amount" } } }]);
        res.json({ totalRequests, openRequests, acceptedRequests, inProgressRequests, completedRequests, expiredRequests, cancelledRequests, totalWorkers, activeWorkers, availableWorkers, suspendedWorkers, totalBookings, activeBookings, completedBookings, cancelledBookings, outsidePayments, paidBookings, pendingPayments, cancellationReports, pendingReports, guiltyReports, finedReports, totalCalls, cancellationFineRevenue: fineAgg[0]?.total || 0, commissionRevenue: commissionAgg[0]?.total || 0 });
    } catch (error) { console.error("Admin marketplace summary error:", error); res.status(500).json({ message: "Failed to load marketplace summary.", error: process.env.NODE_ENV === "production" ? undefined : error.message }); }
});

app.get("/api/admin/marketplace/requests", adminAuth, async (req, res) => {
    try {
        await expireOldLabourRequests();
        const requests = await LabourRequest.find({})
            .populate("requesterId", "name email phone profilePhoto")
            .populate({ path: "workerId", populate: { path: "applicantId", select: "name phone email profilePhoto" } })
            .sort({ createdAt: -1 }).limit(500).lean();
        res.json(requests);
    } catch (error) { res.status(500).json({ message: "Failed to load marketplace requests." }); }
});

app.put("/api/admin/marketplace/requests/:id/status", adminAuth, async (req, res) => {
    try {
        const allowed = ["pending", "accepted", "in_progress", "completed", "cancelled", "expired"];
        const status = String(req.body.status || "").trim();
        if (!allowed.includes(status)) return res.status(400).json({ message: "Invalid request status." });
        const request = await LabourRequest.findByIdAndUpdate(req.params.id, { $set: { status } }, { new: true, runValidators: true }).populate("requesterId", "name email phone");
        if (!request) return res.status(404).json({ message: "Labour request not found." });
        await Activity.create({ message: `Marketplace request #${String(request._id).slice(-6)} status changed to ${status.replace("_", " ")}.` });
        if (request.requesterId?._id) await notifyApplicant(request.requesterId._id, `Your labour request status is now ${status.replace("_", " ")}.`);
        res.json({ message: "Request status updated.", request });
    } catch (error) { res.status(400).json({ message: "Failed to update request status." }); }
});

app.delete("/api/admin/marketplace/requests/:id", adminAuth, async (req, res) => {
    try {
        const request = await LabourRequest.findByIdAndDelete(req.params.id);
        if (!request) return res.status(404).json({ message: "Labour request not found." });
        await Activity.create({ message: `Marketplace request #${String(request._id).slice(-6)} was deleted by an administrator.` });
        res.json({ message: "Labour request deleted." });
    } catch (error) { res.status(400).json({ message: "Failed to delete labour request." }); }
});

app.get("/api/admin/marketplace/workers", adminAuth, async (req, res) => {
    try {
        const workers = await WorkerProfile.find({})
            .populate("applicantId", "name email phone profilePhoto")
            .populate("services", "name")
            .sort({ createdAt: -1 }).limit(500).lean();
        res.json(workers);
    } catch (error) { res.status(500).json({ message: "Failed to load marketplace workers." }); }
});

app.delete("/api/admin/marketplace/workers/:id", adminAuth, async (req, res) => {
    try {
        const worker = await WorkerProfile.findByIdAndDelete(req.params.id);
        if (!worker) return res.status(404).json({ message: "Worker profile not found." });
        await Activity.create({ message: `Marketplace worker profile #${String(worker._id).slice(-6)} deleted by administrator.`, kind: "general" });
        res.json({ message: "Worker profile deleted. The applicant account itself was not deleted." });
    } catch (error) { res.status(400).json({ message: "Failed to delete worker profile." }); }
});

app.put("/api/admin/marketplace/workers/:id/status", adminAuth, async (req, res) => {
    try {
        const wantsActive = req.body.isActive === true || req.body.isSuspended === false;
        const isActive = wantsActive;
        const reason = String(req.body.reason || "").trim();
        if (!isActive && reason.length < 5) return res.status(400).json({ message: "Enter a clear suspension reason (at least 5 characters)." });
        const worker = await WorkerProfile.findById(req.params.id).populate("applicantId", "name email phone");
        if (!worker) return res.status(404).json({ message: "Worker profile not found." });
        worker.isActive = isActive;
        worker.isSuspended = !isActive;
        worker.suspensionReason = isActive ? "" : reason.slice(0, 1200);
        await worker.save();
        if (isActive) await SuspensionAppeal.updateMany({ accountType: "worker", accountId: worker._id, status: "pending" }, { $set: { status: "approved", adminResponse: "Worker profile restored by an administrator.", reviewedAt: new Date() } });
        try { await Activity.create({ message: `Marketplace worker ${worker.applicantId?.name || "worker"} was ${isActive ? "reactivated" : "suspended"}.`, kind: "general" }); }
        catch (activityError) { console.warn("Worker suspension activity log failed:", activityError.message); }
        if (worker.applicantId?._id) {
            try { await notifyApplicant(worker.applicantId._id, isActive ? "Your worker profile has been reactivated." : `Your worker profile has been suspended. Reason: ${reason}. You may request a review from your worker dashboard.`); }
            catch (notificationError) { console.warn("Worker suspension notice could not be delivered:", notificationError.message); }
        }
        return res.json({ success: true, message: isActive ? "Worker profile reactivated." : "Worker profile suspended with reason.", worker: { _id: worker._id, isActive: worker.isActive, isSuspended: worker.isSuspended, suspensionReason: worker.suspensionReason } });
    } catch (error) { console.error("Worker suspension update failed:", error); return res.status(500).json({ message: error.message || "Failed to update worker status." }); }
});

// =============================================================


// Unified admin suspension endpoint. All account types use one verified server path.
app.put("/api/admin/accounts/:accountType/:id/suspension", adminAuth, async (req, res) => {
  const accountType = String(req.params.accountType || "").toLowerCase();
  const id = String(req.params.id || "");
  const suspend = req.body?.isSuspended === true;
  const reason = String(req.body?.reason || "").trim();
  try {
    if (!mongoose.isValidObjectId(id)) return res.status(400).json({ success: false, message: "Invalid account ID. Refresh the admin list and try again." });
    if (!['applicant', 'employer', 'worker'].includes(accountType)) return res.status(400).json({ success: false, message: "Unsupported account type." });
    if (suspend && reason.length < 5) return res.status(400).json({ success: false, message: "Enter a suspension reason of at least 5 characters." });

    let account, accountId, recipientId = null, statusMessage;
    if (accountType === 'applicant') {
      account = await Applicant.findByIdAndUpdate(id, { $set: { isSuspended: suspend, suspensionReason: suspend ? reason.slice(0, 1200) : "" } }, { new: true, runValidators: true }).select("name email isVerified isSuspended suspensionReason");
      if (!account) return res.status(404).json({ success: false, message: "Applicant account not found." });
      accountId = account._id;
      statusMessage = suspend ? "Applicant account suspended." : "Applicant account reactivated.";
    } else if (accountType === 'employer') {
      account = await Employer.findByIdAndUpdate(id, { $set: { status: suspend ? "Suspended" : "Active", suspensionReason: suspend ? reason.slice(0, 1200) : "" } }, { new: true, runValidators: true }).select("companyName email status suspensionReason");
      if (!account) return res.status(404).json({ success: false, message: "Employer account not found." });
      accountId = account._id;
      statusMessage = suspend ? "Employer account suspended." : "Employer account reactivated.";
    } else {
      account = await WorkerProfile.findByIdAndUpdate(id, { $set: { isActive: !suspend, isSuspended: suspend, suspensionReason: suspend ? reason.slice(0, 1200) : "" } }, { new: true, runValidators: true }).populate("applicantId", "name email phone");
      if (!account) return res.status(404).json({ success: false, message: "Worker profile not found." });
      accountId = account._id;
      recipientId = account.applicantId?._id;
      statusMessage = suspend ? "Worker profile suspended." : "Worker profile reactivated.";
    }

    if (!suspend) {
      try { await SuspensionAppeal.updateMany({ accountType, accountId, status: "pending" }, { $set: { status: "approved", adminResponse: "Account restored by an administrator.", reviewedAt: new Date() } }); }
      catch (appealError) { console.error("Could not close pending suspension appeal:", appealError.message); }
    }
    try { await Activity.create({ message: `${accountType} ${account.email || account.companyName || account.applicantId?.name || id} was ${suspend ? "suspended" : "reactivated"} by an administrator.`, kind: "general" }); }
    catch (activityError) { console.warn("Suspension activity log failed:", activityError.message); }
    try {
      const notice = suspend ? `Your Norvim ${accountType} ${accountType === 'worker' ? 'profile' : 'account'} has been suspended. Reason: ${reason}. You may request a review if you believe this is a mistake.` : `Your Norvim ${accountType} ${accountType === 'worker' ? 'profile' : 'account'} suspension has been lifted.`;
      if (accountType === 'employer') await notifyRecipient(account._id, "employer", notice, { title: "Account status update", url: "/employer-dashboard.html", dedupeKey: `admin-suspension-${accountType}-${account._id}-${suspend}-${Date.now()}` });
      else if (accountType === 'applicant') await notifyApplicant(account._id, notice);
      else if (recipientId) await notifyApplicant(recipientId, notice);
    } catch (notificationError) { console.warn("Suspension notification failed after status was saved:", notificationError.message); }

    return res.json({ success: true, message: statusMessage, accountType, account: accountType === 'employer' ? { _id: account._id, status: account.status, suspensionReason: account.suspensionReason } : { _id: account._id, isSuspended: account.isSuspended, isActive: account.isActive, suspensionReason: account.suspensionReason } });
  } catch (error) {
    console.error(`Admin ${accountType} suspension failed:`, error);
    return res.status(500).json({ success: false, message: error.message || `Could not update ${accountType} suspension status.` });
  }
});

// ===== Norvim Muff: job safety, suspension appeals and controlled app distribution =====
app.get("/api/admin/jobs/under-review", adminAuth, async (req, res) => {
  try { res.json(await Job.find({ status: "Under Review" }).populate("employerId", "companyName email phone").sort({ postedAt: -1 }).limit(300).lean()); }
  catch (_) { res.status(500).json({ message: "Could not load jobs awaiting safety review." }); }
});
app.put("/api/admin/jobs/:id/review-status", adminAuth, async (req, res) => {
  try { const status = String(req.body.status || ""); if (!["Active", "Closed", "Under Review"].includes(status)) return res.status(400).json({ message: "Invalid job review status." }); const job = await Job.findByIdAndUpdate(req.params.id, { $set: { status } }, { new: true }); if (!job) return res.status(404).json({ message: "Job not found." }); await Activity.create({ message: `Job “${job.title}” safety review status set to ${status}.`, kind: "general" }); res.json({ message: status === "Active" ? "Job approved and published." : `Job marked ${status}.` }); }
  catch (_) { res.status(500).json({ message: "Could not update job review status." }); }
});

app.post("/api/jobs/:id/report", async (req, res) => {
  try {
    const job = await Job.findById(req.params.id).select("_id title employerId");
    if (!job) return res.status(404).json({ message: "Job not found." });
    const reason = String(req.body.reason || "");
    const allowed = ["Fake job", "Requests payment", "Suspicious employer", "Misleading salary", "Fraudulent contact details", "Other"];
    if (!allowed.includes(reason)) return res.status(400).json({ message: "Choose a valid report reason." });
    const email = String(req.body.email || "").trim().toLowerCase().slice(0, 180);
    const details = String(req.body.details || "").trim().slice(0, 1200);
    const report = await JobReport.create({ jobId: job._id, reporterEmail: email, reason, details });
    await Activity.create({ message: `A job report was submitted for “${job.title}” (${reason}).`, kind: "general" });
    res.status(201).json({ message: "Thank you. Your report has been sent to Norvim administrators for review.", reportId: report._id });
  } catch (e) { res.status(500).json({ message: "Could not submit the job report." }); }
});
app.get("/api/admin/job-reports", adminAuth, async (req, res) => {
  try { res.json(await JobReport.find().populate("jobId", "title company location status employerId").sort({ createdAt: -1 }).limit(500).lean()); }
  catch (_) { res.status(500).json({ message: "Could not load job reports." }); }
});
app.put("/api/admin/job-reports/:id", adminAuth, async (req, res) => {
  try {
    const status = String(req.body.status || "");
    if (!["reviewed", "dismissed", "confirmed"].includes(status)) return res.status(400).json({ message: "Invalid report decision." });
    const report = await JobReport.findByIdAndUpdate(req.params.id, { $set: { status, adminNote: String(req.body.adminNote || "").trim().slice(0, 1200) } }, { new: true }).populate("jobId", "title employerId");
    if (!report) return res.status(404).json({ message: "Report not found." });
    if (status === "confirmed" && report.jobId?._id) await Job.findByIdAndUpdate(report.jobId._id, { $set: { status: "Under Review" } });
    await Activity.create({ message: `Job report ${report._id} marked ${status} by admin.`, kind: "general" });
    res.json({ message: "Job report decision saved. Confirmed reports place the job under review.", report });
  } catch (_) { res.status(500).json({ message: "Could not update job report." }); }
});

app.post("/api/problem-reports", async (req, res) => {
  try {
    const categories = ['Fake job','Request for payment','Suspicious employer','Misleading salary','Fraudulent contact details','Suspicious worker or service provider','Payment or transaction issue','Harassment or abuse','Account problem','Other'];
    const email = String(req.body.email || '').trim().toLowerCase();
    const category = String(req.body.category || '');
    const details = String(req.body.details || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ message: 'Enter a valid email address.' });
    if (!categories.includes(category)) return res.status(400).json({ message: 'Choose a valid report category.' });
    if (details.length < 10 || details.length > 2000) return res.status(400).json({ message: 'Details must be between 10 and 2,000 characters.' });
    const report = await ProblemReport.create({ name: String(req.body.name || '').trim().slice(0,120), email, category, details, history: [{ status: 'new', note: 'Report submitted', at: new Date() }] });
    await Activity.create({ message: `A problem report was submitted (${category}).`, kind: 'general' });
    res.status(201).json({ message: 'Your report has been sent securely to Norvim administrators.', reportId: String(report._id) });
  } catch (error) { console.error('Problem report submission failed:', error); res.status(500).json({ message: 'Could not submit your report. Please try again.' }); }
});
app.get('/api/admin/problem-reports', adminAuth, async (req, res) => {
  try { res.json(await ProblemReport.find().sort({ createdAt: -1 }).limit(500).lean()); }
  catch (_) { res.status(500).json({ message: 'Could not load problem reports.' }); }
});
app.put('/api/admin/problem-reports/:id', adminAuth, async (req, res) => {
  try {
    const status = String(req.body.status || '');
    if (!['reviewing','resolved','dismissed'].includes(status)) return res.status(400).json({ message: 'Choose a valid report status.' });
    const report = await ProblemReport.findById(req.params.id);
    if (!report) return res.status(404).json({ message: 'Report not found.' });
    const note = String(req.body.adminNote || '').trim().slice(0,1500);
    report.status = status; report.adminNote = note; report.history.push({ status, note, at: new Date() }); await report.save();
    await Activity.create({ message: `Problem report ${report._id} marked ${status}.`, kind: 'general' });
    res.json({ message: 'Report updated.', report });
  } catch (_) { res.status(500).json({ message: 'Could not update report.' }); }
});

app.post("/api/account/suspension-appeals", async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) return res.status(401).json({ message: "Please log in to request a review." });
    const decoded = jwt.verify(token, JWT_SECRET);
    const explanation = String(req.body.explanation || "").trim();
    if (explanation.length < 10) return res.status(400).json({ message: "Please explain the situation in at least 10 characters." });
    let accountType, accountId, applicantId, reason;
    if ((decoded.role === "applicant" || decoded.role === "suspension-appeal") && decoded.id) {
      const a = await Applicant.findById(decoded.id);
      if (!a || !a.isSuspended) return res.status(400).json({ message: "There is no suspended applicant account to appeal." });
      accountType = "applicant"; accountId = a._id; applicantId = a._id; reason = a.suspensionReason || "No reason was recorded.";
    } else if (decoded.role === "employer" && decoded.employerId) {
      const e = await Employer.findById(decoded.employerId);
      if (!e || e.status !== "Suspended") return res.status(400).json({ message: "There is no suspended employer account to appeal." });
      accountType = "employer"; accountId = e._id; reason = e.suspensionReason || "No reason was recorded.";
    } else return res.status(403).json({ message: "Unsupported account session." });
    const pending = await SuspensionAppeal.findOne({ accountType, accountId, status: "pending" });
    if (pending) return res.status(409).json({ message: "You already have a pending suspension review." });
    const appeal = await SuspensionAppeal.create({ accountType, accountId, applicantId, reason, explanation });
    await Activity.create({ message: `A ${accountType} suspension appeal was submitted for admin review.`, kind: "general" });
    res.status(201).json({ message: "Your review request has been sent to Norvim administrators." , appealId: appeal._id });
  } catch (e) { res.status(401).json({ message: "Please log in again before requesting a review." }); }
});
app.post("/api/worker/suspension-appeals", async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    const decoded = jwt.verify(token || "", JWT_SECRET);
    if (decoded.role !== "applicant" || !decoded.id) return res.status(403).json({ message: "Applicant login required." });
    const worker = await WorkerProfile.findOne({ applicantId: decoded.id });
    if (!worker || !worker.isSuspended) return res.status(400).json({ message: "There is no suspended worker profile to appeal." });
    const explanation = String(req.body.explanation || "").trim();
    if (explanation.length < 10) return res.status(400).json({ message: "Please explain the situation in at least 10 characters." });
    const pending = await SuspensionAppeal.findOne({ accountType: "worker", accountId: worker._id, status: "pending" });
    if (pending) return res.status(409).json({ message: "You already have a pending worker-profile review." });
    const appeal = await SuspensionAppeal.create({ accountType: "worker", accountId: worker._id, applicantId: decoded.id, reason: worker.suspensionReason || "No reason was recorded.", explanation });
    await Activity.create({ message: `A worker-profile suspension appeal was submitted for admin review.`, kind: "general" });
    res.status(201).json({ message: "Your worker-profile review request has been sent to Norvim administrators.", appealId: appeal._id });
  } catch (_) { res.status(401).json({ message: "Please log in again before requesting a review." }); }
});
app.get("/api/admin/suspension-appeals", adminAuth, async (req, res) => {
  try { res.json(await SuspensionAppeal.find().sort({ createdAt: -1 }).limit(500).lean()); }
  catch (_) { res.status(500).json({ message: "Could not load suspension appeals." }); }
});
app.put("/api/admin/suspension-appeals/:id", adminAuth, async (req, res) => {
  try {
    const decision = String(req.body.status || "");
    if (!["approved", "rejected"].includes(decision)) return res.status(400).json({ message: "Choose approve or reject." });
    const appeal = await SuspensionAppeal.findById(req.params.id);
    if (!appeal) return res.status(404).json({ message: "Appeal not found." });
    if (appeal.status !== "pending") return res.status(409).json({ message: "This appeal has already been reviewed." });
    const adminResponse = String(req.body.adminResponse || "").trim().slice(0, 1200);
    if (decision === "rejected" && adminResponse.length < 5) return res.status(400).json({ message: "Add a short explanation when rejecting an appeal." });
    appeal.status = decision; appeal.adminResponse = adminResponse; appeal.reviewedAt = new Date(); await appeal.save();
    if (decision === "approved") {
      if (appeal.accountType === "applicant") await Applicant.findByIdAndUpdate(appeal.accountId, { $set: { isSuspended: false, suspensionReason: "" } });
      if (appeal.accountType === "employer") await Employer.findByIdAndUpdate(appeal.accountId, { $set: { status: "Active", suspensionReason: "" } });
      if (appeal.accountType === "worker") await WorkerProfile.findByIdAndUpdate(appeal.accountId, { $set: { isActive: true, isSuspended: false, suspensionReason: "" } });
    }
    const reviewMessage = decision === "approved" ? "Your suspension review was approved. Your account/profile has been restored." : `Your suspension review was not approved. ${adminResponse}`;
    if (appeal.applicantId) await notifyApplicant(appeal.applicantId, reviewMessage);
    if (appeal.accountType === "employer") await notifyRecipient(appeal.accountId, "employer", reviewMessage, { title: "Suspension review decision", url: "/employer-login.html" });
    await Activity.create({ message: `${appeal.accountType} suspension appeal ${decision}.`, kind: "general" });
    res.json({ message: decision === "approved" ? "Appeal approved and account/profile restored." : "Appeal rejected.", appeal });
  } catch (_) { res.status(500).json({ message: "Could not process the appeal." }); }
});

app.get("/api/app-distribution", async (req, res) => {
  try { const setting = await NorvimSetting.findOne({ key: "appDownloadsEnabled" }).lean(); res.json({ enabled: setting?.value === true }); }
  catch (_) { res.json({ enabled: false }); }
});
app.put("/api/admin/app-distribution", adminAuth, async (req, res) => {
  try { const enabled = req.body.enabled === true; await NorvimSetting.findOneAndUpdate({ key: "appDownloadsEnabled" }, { $set: { value: enabled } }, { upsert: true, new: true }); await Activity.create({ message: `Public Norvim app downloads ${enabled ? "activated" : "hidden"} by admin.`, kind: "general" }); res.json({ enabled, message: enabled ? "Public app downloads activated." : "Public app downloads hidden." }); }
  catch (_) { res.status(500).json({ message: "Could not update app distribution setting." }); }
});
app.post("/api/app-installations/activate", async (req, res) => {
  try {
    const installId = String(req.body.installId || "").trim();
    if (!/^[a-f0-9-]{20,80}$/i.test(installId)) return res.status(400).json({ message: "Invalid installation identifier." });
    await AppInstallation.findOneAndUpdate({ installId }, { $setOnInsert: { installId, firstSeenAt: new Date() }, $set: { lastSeenAt: new Date(), platform: /android/i.test(req.headers["user-agent"] || "") ? "Android" : "Web", userAgent: String(req.headers["user-agent"] || "").slice(0, 500) } }, { upsert: true, new: true });
    res.json({ ok: true });
  } catch (_) { res.status(500).json({ message: "Could not record app activation." }); }
});
app.get("/api/admin/app-installations", adminAuth, async (req, res) => {
  try { const [total, android, recent, rows] = await Promise.all([AppInstallation.countDocuments(), AppInstallation.countDocuments({ platform: "Android" }), AppInstallation.countDocuments({ firstSeenAt: { $gte: new Date(Date.now() - 30*86400000) } }), AppInstallation.find().sort({ firstSeenAt: -1 }).limit(100).lean()]); res.json({ total, android, recent, rows }); }
  catch (_) { res.status(500).json({ message: "Could not load installation statistics." }); }
});


mongoose.connect(process.env.MONGO_URI)
.then(async () => {
    console.log("MongoDB connected successfully");
    await ensureMarketplaceCategories();
    console.log("Marketplace service categories ready");
    await cleanMarketplaceGeoData();
    console.log("Marketplace geospatial indexes ready");
})
.catch((error) => {
    console.log("MongoDB connection error:", error);
});

app.listen(PORT, () => {
    console.log(`Server is running at http://localhost:${PORT}`);
});

setInterval(expireOldLabourRequests, 60 * 60 * 1000);
