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

// Production Workers reject PBKDF2 above 100,000 iterations (local dev does not).
const ITERATIONS = 100000;

export async function hashPassword(password) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
    const hash = await crypto.subtle.deriveBits(
        { name: "PBKDF2", hash: "SHA-256", salt, iterations: ITERATIONS }, key, 256
    );
    return `pbkdf2-sha256$${ITERATIONS}$${base64UrlEncode(salt)}$${base64UrlEncode(hash)}`;
}

export async function verifyPassword(
    password,
    hash
){

    if (typeof hash !== "string") return false;
    if (/^[0-9a-f]{64}$/.test(hash)) {
        const digest = await crypto.subtle.digest("SHA-256", encoder.encode(password));
        const legacy = Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, "0")).join("");
        return legacy === hash;
    }
    const [algorithm, iterations, salt, expected] = hash.split("$");
    if (algorithm !== "pbkdf2-sha256" || iterations !== String(ITERATIONS) || !salt || !expected) return false;
    try {
        const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
        const bytes = Uint8Array.from(base64UrlDecode(salt), c => c.charCodeAt(0));
        const derived = await crypto.subtle.deriveBits(
            { name: "PBKDF2", hash: "SHA-256", salt: bytes, iterations: ITERATIONS }, key, 256
        );
        return base64UrlEncode(derived) === expected;
    } catch {
        return false;
    }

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
            !Number.isFinite(decoded.exp) || decoded.exp <=
            Math.floor(Date.now()/1000)
        ){
            return null;
        }

        return decoded;

    }catch(err){

        return null;

    }

}
