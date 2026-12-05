const Notifications = {

    async init() {

        await this.loadStats();
        await this.loadNotifications();

    },

    async loadStats() {

        try {

            const data =
                await API.get(
                    "/api/notifications/stats"
                );

            document.getElementById(
                "unreadCount"
            ).textContent =
                data.unread || 0;

            document.getElementById(
                "messageCount"
            ).textContent =
                data.messages || 0;

            document.getElementById(
                "orderNotificationCount"
            ).textContent =
                data.orders || 0;

            document.getElementById(
                "paymentNotificationCount"
            ).textContent =
                data.payments || 0;

        } catch(err){

            console.error(err);

        }

    },

    async loadNotifications() {

        try {

            const data =
                await API.get(
                    "/api/notifications"
                );

            const container =
                document.getElementById(
                    "notificationsList"
                );

            if(!container) return;

            container.innerHTML = "";

            data.notifications.forEach(
                notification => {

                    container.innerHTML += `

                    <div class="client-card">

                        <h3>
                            ${notification.title}
                        </h3>

                        <p>
                            ${notification.message}
                        </p>

                        <small>
                            ${notification.created_at}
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
    () => Notifications.init()
);
