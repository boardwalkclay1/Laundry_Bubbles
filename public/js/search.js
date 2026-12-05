const Search = {

    async init() {

        document
            .getElementById(
                "searchInput"
            )
            ?.addEventListener(
                "input",
                Search.run
            );

    },

    async run() {

        const query =
            document
            .getElementById(
                "searchInput"
            )
            .value
            .trim();

        if(!query){

            document
                .getElementById(
                    "searchResults"
                )
                .innerHTML = "";

            return;

        }

        const data =
            await API.get(
                `/api/search?q=${encodeURIComponent(query)}`
            );

        const container =
            document.getElementById(
                "searchResults"
            );

        container.innerHTML = "";

        data.results.forEach(
            result => {

                container.innerHTML += `

                <div class="client-card">

                    <h3>

                        ${result.title}

                    </h3>

                    <p>

                        ${result.description}

                    </p>

                </div>

                `;

            }
        );

    }

};

document.addEventListener(
    "DOMContentLoaded",
    () => Search.init()
);
