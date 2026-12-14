
const loginForm = document.getElementById("loginForm");
const passwordInput = document.getElementById("password");
const togglePassword = document.getElementById("togglePassword");
const message = document.getElementById("message");
const loginButton = document.getElementById("loginButton");

togglePassword.addEventListener("click", () => {
    const isHidden = passwordInput.type === "password";

    passwordInput.type = isHidden ? "text" : "password";

    togglePassword.innerHTML = isHidden
        ? '<i class="fa-solid fa-eye-slash"></i>'
        : '<i class="fa-solid fa-eye"></i>';
});

loginForm.addEventListener("submit", (event) => {
    event.preventDefault();

    const email = document.getElementById("email").value.trim().toLowerCase();
    const password = passwordInput.value;
    const remember = document.getElementById("remember").checked;

    message.style.color = "#dc2626";
    message.textContent = "";

    const accounts = JSON.parse(
        localStorage.getItem("staffdeskAccounts") || "[]"
    );

    const user = accounts.find(account =>
        account.email === email && account.password === password
    );

    if (!user) {
        message.textContent = "Invalid email or password.";
        return;
    }

    const storage = remember ? localStorage : sessionStorage;

    storage.setItem("staffdeskLoggedIn", "true");
    storage.setItem("staffdeskUser", JSON.stringify({
        name: user.name,
        email: user.email
    }));

    loginButton.disabled = true;
    loginButton.querySelector("span").textContent = "Signing In...";

    window.location.href = "index.html";
});
