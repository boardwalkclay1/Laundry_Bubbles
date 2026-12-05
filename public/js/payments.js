const Payments = {

    async createPayment(
        orderId
    ){

        const response =
            await API.post(
                "/api/payments/create",
                {
                    order_id:
                        orderId
                }
            );

        return response;

    },

    async openPaypalLink(
        orderId
    ){

        const payment =
            await Payments
                .createPayment(
                    orderId
                );

        if (
            payment.approval_url
        ){

            window.location.href =
                payment.approval_url;

        }

    },

    async completePayment(
        paymentId,
        payerId
    ){

        return API.post(
            "/api/payments/complete",
            {
                paymentId,
                payerId
            }
        );

    },

    async getHistory(){

        return API.get(
            "/api/payments/history"
        );

    },

    async getReceipt(
        paymentId
    ){

        return API.get(
            `/api/payments/${paymentId}`
        );

    }

};
