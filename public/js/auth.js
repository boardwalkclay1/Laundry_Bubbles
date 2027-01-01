const authForm = document.querySelector("#loginForm, #registerForm");
if (authForm) {
  authForm.addEventListener("submit", async event => {
    event.preventDefault();
    const register = authForm.id === "registerForm";
    const message = document.querySelector(register ? "#errorBox" : "#loginMessage");
    const button = authForm.querySelector("button");
    button.disabled = true;
    message.textContent = "";
    try {
      const body = {
        email: document.querySelector("#email").value.trim(),
        password: document.querySelector("#password").value
      };
      if (register) {
        body.first_name = document.querySelector("#firstName").value.trim();
        body.last_name = document.querySelector("#lastName").value.trim();
        body.role = document.querySelector("#role").value;
      }
      const response = await fetch(`/api/auth/${register ? "register" : "login"}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Unable to sign in");
      localStorage.setItem("token", result.token);
      location.href = "/pages/marketplace.html";
    } catch (error) {
      message.textContent = error.message || "Unable to contact the server.";
    } finally {
      button.disabled = false;
    }
  });
}
