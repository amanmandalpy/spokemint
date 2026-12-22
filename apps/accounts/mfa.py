from __future__ import annotations

import base64
import hashlib
import hmac
import secrets
import struct
import time


def generate_totp_secret() -> str:
    return base64.b32encode(secrets.token_bytes(20)).decode("ascii").rstrip("=")


def _hotp(secret_b32: str, counter: int, digits: int = 6) -> str:
    pad = "=" * ((8 - len(secret_b32) % 8) % 8)
    key = base64.b32decode(secret_b32.upper() + pad, casefold=True)
    msg = struct.pack(">Q", counter)
    digest = hmac.new(key, msg, hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    code_int = struct.unpack(">I", digest[offset : offset + 4])[0] & 0x7FFFFFFF
    return str(code_int % (10**digits)).zfill(digits)


def verify_totp_code(secret_b32: str, code: str, window: int = 1) -> bool:
    cleaned = (code or "").strip().replace(" ", "")
    if not secret_b32 or not cleaned.isdigit() or len(cleaned) != 6:
        return False
    current_step = int(time.time() // 30)
    for drift in range(-window, window + 1):
        if hmac.compare_digest(_hotp(secret_b32, current_step + drift), cleaned):
            return True
    return False


def build_otpauth_uri(email: str, secret_b32: str, issuer: str = "Spokemint") -> str:
    from urllib.parse import quote
    return f"otpauth://totp/{quote(issuer)}:{quote(email)}?secret={secret_b32}&issuer={quote(issuer)}"
