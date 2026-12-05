const Maps = {

    async initClientMap(){

        const washers =
            await Maps.getNearbyWashers();

        Maps.renderWasherList(
            washers
        );

        if(
            window.google &&
            google.maps
        ){

            Maps.renderGoogleMap(
                washers
            );

        }else{

            Maps.renderFallback(
                washers
            );

        }

    },

    async getNearbyWashers(){

        try{

            const response =
                await fetch(
                    "/api/washers/nearby"
                );

            const data =
                await response.json();

            return data.washers || [];

        }catch(err){

            console.error(err);

            return [];

        }

    },

    renderGoogleMap(
        washers
    ){

        const map =
            new google.maps.Map(
                document.getElementById(
                    "map"
                ),
                {
                    zoom:11,
                    center:{
                        lat:33.7490,
                        lng:-84.3880
                    }
                }
            );

        washers.forEach(
            washer => {

                new google.maps.Marker({

                    map,

                    position:{
                        lat:washer.latitude,
                        lng:washer.longitude
                    }

                });

            }
        );

    },

    renderFallback(
        washers
    ){

        document
            .getElementById("map")
            .innerHTML =

            `
            <div
            class="glass-card">

                <h2>
                    Map Unavailable
                </h2>

                <p>

                Washer locations
                are still available
                below.

                </p>

            </div>
            `;

    },

    renderWasherList(
        washers
    ){

        const list =
            document.getElementById(
                "washerList"
            );

        document.getElementById(
            "washerCount"
        ).textContent =
            washers.length;

        list.innerHTML = "";

        washers.forEach(
            washer => {

                list.innerHTML +=

                `
                <div class="washer-card">

                    <h3>
                    ${washer.business_name}
                    </h3>

                    <p>
                    ${washer.city},
                    ${washer.state}
                    </p>

                    <button
                    onclick="
                    Maps.requestWasher(
                        '${washer.id}'
                    )">

                    Request

                    </button>

                    <button
                    onclick="
                    Maps.messageWasher(
                        '${washer.id}'
                    )">

                    Message

                    </button>

                </div>
                `;

            }
        );

    },

    messageWasher(id){

        location.href =
        `inbox.html?washer=${id}`;

    },

    requestWasher(id){

        location.href =
        `request-pickup.html?washer=${id}`;

    }

};
