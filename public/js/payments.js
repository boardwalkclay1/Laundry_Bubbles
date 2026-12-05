const Payments = {

    async init() {

        await Payments.loadSummary();

        await Payments.loadHistory();

    },

    async loadSummary() {

        const data =
            await API.get(
                "/api/payments/summary"
            );

        document
            .getElementById(
                "totalSpent"
            )
            .textContent =
                `$${data.total_spent || 0}`;

        document
            .getElementById(
                "completedPayments"
            )
            .textContent =
                data.completed || 0;

        document
            .getElementById(
                "pendingPayments"
            )
            .textContent =
                data.pending || 0;

    },

    async loadHistory() {

        const data =
            await API.get(
                "/api/payments/history"
            );

        const container =
            document.getElementById(
                "paymentHistoryList"
            );

        if(!container) return;

        container.innerHTML = "";

        data.payments.forEach(
            payment => {

                container.innerHTML += `

                <div class="client-card">

                    <h3>

                        $${payment.gross_amount}

                    </h3>

                    <p>

                        ${payment.status}

                    </p>

                    <p>

                        Platform Fee:
                        $${payment.platform_fee}

                    </p>

                    <small>

                        ${payment.created_at}

                    </small>

                </div>

                `;

            }
        );

    }

};

document.addEventListener(
    "DOMContentLoaded",
    () => Payments.init()
);
