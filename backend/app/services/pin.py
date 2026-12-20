"""Attendance PIN hashing (Werkzeug). PINs are never stored in plaintext.

Production notes: enforce a minimum PIN length/policy, rate-limit attempts
and lock after repeated failures (employee_pins.failed_attempts /
locked_until in migration 002), and prefer WebAuthn biometrics where the
device supports it. Demo seed PIN is 1234 (see repository) — change it.
"""
from werkzeug.security import check_password_hash, generate_password_hash


def hash_pin(pin):
    pin = str(pin)
    if not pin.isdigit() or not 4 <= len(pin) <= 8:
        raise ValueError("PIN must be 4-8 digits")
    return generate_password_hash(pin)


def verify_pin(pin_hash, pin):
    if not pin_hash or pin is None:
        return False
    return check_password_hash(pin_hash, str(pin))
