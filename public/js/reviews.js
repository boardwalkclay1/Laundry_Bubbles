const Reviews = {

    async init() {

        await Reviews.loadHistory();

        const form =
            document.getElementById(
                "reviewForm"
            );

        if(form){

            form.addEventListener(
                "submit",
                Reviews.submitReview
            );

        }

    },

    async submitReview(
        event
    ){

        event.preventDefault();

        try {

            const rating =
                document.getElementById(
                    "reviewRating"
                ).value;

            const review =
                document.getElementById(
                    "reviewNotes"
                ).value;

            const params =
                new URLSearchParams(
                    location.search
                );

            const orderId =
                params.get(
                    "order"
                );

            await API.post(
                "/api/reviews",
                {
                    order_id:orderId,
                    rating,
                    review
                }
            );

            alert(
                "Review Submitted"
            );

            location.reload();

        } catch(err){

            console.error(err);

        }

    },

    async loadHistory() {

        try {

            const data =
                await API.get(
                    "/api/reviews/history"
                );

            const container =
                document.getElementById(
                    "reviewHistory"
                );

            if(!container) return;

            container.innerHTML = "";

            data.reviews.forEach(
                review => {

                    container.innerHTML += `

                    <div class="client-card">

                        <h3>
                            ${review.rating} ★
                        </h3>

                        <p>
                            ${review.review}
                        </p>

                        <small>
                            ${review.created_at}
                        </small>

                    </div>

                    `;

                }
            );

        } catch(err){

            console.error(err);

        }

    }

};

document.addEventListener(
    "DOMContentLoaded",
    () => Reviews.init()
);
