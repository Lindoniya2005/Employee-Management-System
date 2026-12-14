
const signupForm = document.getElementById("signupForm");
const message = document.getElementById("message");

document.getElementById("togglePassword").addEventListener("click", () => {
    const password = document.getElementById("password");
    const isHidden = password.type === "password";

    password.type = isHidden ? "text" : "password";

    document.getElementById("togglePassword").innerHTML =
        isHidden
        ? '<i class="fa-solid fa-eye-slash"></i>'
        : '<i class="fa-solid fa-eye"></i>';
});

signupForm.addEventListener("submit", function(event) {
    event.preventDefault();

    const name = document.getElementById("name").value.trim();
    const email = document.getElementById("email").value.trim().toLowerCase();
    const password = document.getElementById("password").value;
    const confirmPassword = document.getElementById("confirmPassword").value;

    message.style.color = "#dc2626";

    if (name.length < 2) {
        message.textContent = "Please enter your full name.";
        return;
    }

    if (password.length < 8) {
        message.textContent = "Password must contain at least 8 characters.";
        return;
    }

    if (password !== confirmPassword) {
        message.textContent = "Passwords do not match.";
        return;
    }

    const accounts = JSON.parse(
        localStorage.getItem("staffdeskAccounts") || "[]"
    );

    const existingAccount = accounts.find(account => account.email === email);

    if (existingAccount) {
        message.textContent = "This email is already registered.";
        return;
    }

    accounts.push({
        name: name,
        email: email,
        password: password
    });

    localStorage.setItem("staffdeskAccounts", JSON.stringify(accounts));

    message.style.color = "#16a34a";
    message.textContent = "Account created successfully! Redirecting to login...";

    signupForm.reset();

    setTimeout(() => {
        window.location.href = "login.html";
    }, 1500);
});
