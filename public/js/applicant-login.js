const form = document.getElementById("loginForm");
form.addEventListener("submit", async (e) => {

    e.preventDefault();


    const loginData = {

        email: document.getElementById("email").value,

        password: document.getElementById("password").value

    };

    const button = document.getElementById("loginBtn");
    button.disabled = true;
    button.textContent = "Logging in...";

    try {

    const response = await fetch("/api/applicants/login", {

        method: "POST",

        headers: {
            "Content-Type": "application/json"
        },

        body: JSON.stringify(loginData)

    });

    const text = await response.text();

    console.log(text);

    const data = JSON.parse(text);

    if (response.ok) {

        localStorage.removeItem("employerToken");
        localStorage.removeItem("employer");
        localStorage.setItem("applicantToken", data.token);
        localStorage.setItem("userType", "applicant");

        localStorage.setItem(
            "applicant",
            JSON.stringify(data.applicant)
        );

        alert("Login successful");

        window.location.href = "applicant-dashboard.html";

    } else {

        if (data.needsVerification) {
            localStorage.setItem("pendingVerificationEmail", data.email || loginData.email);
            window.location.href = "verify.html?email=" + encodeURIComponent(data.email || loginData.email);
            return;
        }

        button.disabled = false;
        button.textContent = "Login";
        const passwordField = document.getElementById("password");
        if (passwordField) { passwordField.value = ""; passwordField.focus(); }

        if (data.suspended) {
            if (window.showSuspensionLoginNotice) window.showSuspensionLoginNotice({ reason: data.reason, appealToken: data.appealToken, appealPending: data.appealPending });
            else alert(data.message || "Your account has been suspended.");
        } else alert(data.message);

    }

} catch (error) {

    button.disabled = false;
    button.textContent = "Login";

    alert("Login failed");

    console.error(error);

}
});

function togglePassword() {

    const password = document.getElementById("password");

    if (password.type === "password") {
        password.type = "text";
    } else {
        password.type = "password";
    }

}