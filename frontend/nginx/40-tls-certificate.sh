#!/bin/sh
# Runs from the nginx image entrypoint before nginx starts.
# Installs the certificate nginx serves and keeps it up to date:
#   - the Let's Encrypt certificate from the certbot container, when it exists
#   - otherwise a self-signed certificate generated here (local runs)
# The private key is generated at runtime, never baked into the image.
set -eu

SSL_DIR=/etc/nginx/ssl
LE_DIR=/etc/letsencrypt/live/p2p
SELF_DIR="$SSL_DIR/self-signed"

umask 077
mkdir -p "$SELF_DIR"

if [ ! -f "$SELF_DIR/fullchain.pem" ]; then
    openssl req -x509 -nodes -newkey rsa:2048 -days 365 \
        -subj "/CN=localhost" \
        -addext "subjectAltName=DNS:localhost,IP:127.0.0.1" \
        -keyout "$SELF_DIR/privkey.pem" -out "$SELF_DIR/fullchain.pem" 2>/dev/null
    echo "tls: generated a self-signed certificate for localhost"
fi

# Copies the preferred certificate into place. Returns 0 only when it changed.
install_certificate() {
    if [ -f "$LE_DIR/fullchain.pem" ]; then src="$LE_DIR"; else src="$SELF_DIR"; fi
    if cmp -s "$src/fullchain.pem" "$SSL_DIR/fullchain.pem"; then
        return 1
    fi
    if ! cp -L "$src/fullchain.pem" "$SSL_DIR/fullchain.pem" || ! cp -L "$src/privkey.pem" "$SSL_DIR/privkey.pem"; then
        echo "tls: failed to install the certificate from $src" >&2
        return 1
    fi
    echo "tls: serving the certificate from $src"
}

install_certificate || true

# Picks up certificates issued or renewed by the certbot container
(
    while sleep 60; do
        if install_certificate; then
            nginx -s reload || echo "tls: nginx reload failed" >&2
        fi
    done
) &
