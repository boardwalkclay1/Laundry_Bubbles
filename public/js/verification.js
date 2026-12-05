const Verification = {

    async init() {

        await Verification.loadStatus();

        document
            .getElementById(
                "submitVerificationButton"
            )
            ?.addEventListener(
                "click",
                Verification.submit
            );

    },

    async loadStatus() {

        const data =
            await API.get(
                "/api/verification"
            );

        document
            .getElementById(
                "verificationStatus"
            )
            .textContent =
                data.status ||
                "Not Submitted";

    },

    async submit() {

        const idFile =
            document
            .getElementById(
                "idUpload"
            )
            .files[0];

        const selfieFile =
            document
            .getElementById(
                "selfieUpload"
            )
            .files[0];

        const form =
            new FormData();

        if(idFile){

            form.append(
                "id",
                idFile
            );

        }

        if(selfieFile){

            form.append(
                "selfie",
                selfieFile
            );

        }

        await fetch(
            "/api/verification/upload",
            {
                method:"POST",
                body:form
            }
        );

        alert(
            "Verification Submitted"
        );

        await Verification.loadStatus();

    }

};

document.addEventListener(
    "DOMContentLoaded",
    () => Verification.init()
);
