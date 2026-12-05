const Settings = {

    async init() {

        await this.loadProfile();

        const saveBtn =
            document.getElementById(
                "saveSettingsButton"
            );

        if(saveBtn){

            saveBtn.addEventListener(
                "click",
                () =>
                    Settings.save()
            );

        }

    },

    async loadProfile() {

        try {

            const response =
                await API.get(
                    "/api/users/me"
                );

            const user =
                response.user;

            document.getElementById(
                "firstName"
            ).value =
                user.first_name || "";

            document.getElementById(
                "lastName"
            ).value =
                user.last_name || "";

            document.getElementById(
                "email"
            ).value =
                user.email || "";

            document.getElementById(
                "phone"
            ).value =
                user.phone || "";

            const status =
                document.getElementById(
                    "verificationStatus"
                );

            if(status){

                status.textContent =
                    user.verified
                    ? "Verified"
                    : "Pending Verification";

            }

        } catch(err){

            console.error(err);

        }

    },

    async save() {

        try {

            const payload = {

                first_name:
                document.getElementById(
                    "firstName"
                ).value,

                last_name:
                document.getElementById(
                    "lastName"
                ).value,

                email:
                document.getElementById(
                    "email"
                ).value,

                phone:
                document.getElementById(
                    "phone"
                ).value,

                paypal_email:
                document.getElementById(
                    "paypalEmail"
                )?.value || "",

                notifications:{

                    orders:
                    document.getElementById(
                        "orderAlerts"
                    )?.checked,

                    messages:
                    document.getElementById(
                        "messageAlerts"
                    )?.checked,

                    reviews:
                    document.getElementById(
                        "reviewAlerts"
                    )?.checked,

                    marketing:
                    document.getElementById(
                        "marketingAlerts"
                    )?.checked

                }

            };

            await API.patch(
                "/api/users/settings",
                payload
            );

            alert(
                "Settings Saved"
            );

        } catch(err){

            console.error(err);

        }

    },

    async logout() {

        localStorage.removeItem(
            "token"
        );

        localStorage.removeItem(
            "user"
        );

        window.location.href =
            "/";

    },

    async deleteAccount() {

        if(
            !confirm(
                "Delete account permanently?"
            )
        ){
            return;
        }

        try {

            await API.delete(
                "/api/users/account"
            );

            await Settings.logout();

        } catch(err){

            console.error(err);

        }

    }

};

document.addEventListener(
    "DOMContentLoaded",
    () => {

        Settings.init();

        const logoutButtons =
            document.querySelectorAll(
                ".logout-btn"
            );

        logoutButtons.forEach(
            btn => {

                btn.addEventListener(
                    "click",
                    Settings.logout
                );

            }
        );

        const deleteButtons =
            document.querySelectorAll(
                ".delete-account-btn"
            );

        deleteButtons.forEach(
            btn => {

                btn.addEventListener(
                    "click",
                    Settings.deleteAccount
                );

            }
        );

    }
);
