const encoder = new TextEncoder();

function base64UrlEncode(buffer) {
    return btoa(
        String.fromCharCode(...new Uint8Array(buffer))
    )
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=/g, "");
}

function base64UrlDecode(str) {
    str = str
        .replace(/-/g, "+")
        .replace(/_/g, "/");

    while (str.length % 4) {
        str += "=";
    }

    return atob(str);
}

export async function hashPassword(password) {

    const hashBuffer =
        await crypto.subtle.digest(
            "SHA-256",
            encoder.encode(password)
        );

    return Array
        .from(new Uint8Array(hashBuffer))
        .map(b =>
            b.toString(16).padStart(2, "0")
        )
        .join("");

}

export async function verifyPassword(
    password,
    hash
){

    const newHash =
        await hashPassword(password);

    return newHash === hash;

}

export async function createToken(
    user,
    secret
){

    const header = {
        alg: "HS256",
        typ: "JWT"
    };

    const payload = {
        id: user.id,
        email: user.email,
        role: user.role,

        exp:
            Math.floor(
                Date.now() / 1000
            ) +
            (60 * 60 * 24 * 7)
    };

    const encodedHeader =
        btoa(JSON.stringify(header))
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=/g, "");

    const encodedPayload =
        btoa(JSON.stringify(payload))
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=/g, "");

    const data =
        `${encodedHeader}.${encodedPayload}`;

    const key =
        await crypto.subtle.importKey(
            "raw",
            encoder.encode(secret),
            {
                name:"HMAC",
                hash:"SHA-256"
            },
            false,
            ["sign"]
        );

    const signature =
        await crypto.subtle.sign(
            "HMAC",
            key,
            encoder.encode(data)
        );

    const encodedSignature =
        base64UrlEncode(signature);

    return `${data}.${encodedSignature}`;

}

export async function verifyToken(
    token,
    secret
){

    try{

        const parts =
            token.split(".");

        if(parts.length !== 3){
            return null;
        }

        const [
            header,
            payload,
            signature
        ] = parts;

        const key =
            await crypto.subtle.importKey(
                "raw",
                encoder.encode(secret),
                {
                    name:"HMAC",
                    hash:"SHA-256"
                },
                false,
                ["verify"]
            );

        const valid =
            await crypto.subtle.verify(
                "HMAC",
                key,
                Uint8Array.from(
                    atob(
                        signature
                            .replace(/-/g,"+")
                            .replace(/_/g,"/")
                    ),
                    c => c.charCodeAt(0)
                ),
                encoder.encode(
                    `${header}.${payload}`
                )
            );

        if(!valid){
            return null;
        }

        const decoded =
            JSON.parse(
                base64UrlDecode(payload)
            );

        if(
            decoded.exp <
            Math.floor(Date.now()/1000)
        ){
            return null;
        }

        return decoded;

    }catch(err){

        return null;

    }

}
