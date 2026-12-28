"""Subscription plans, entitlements, and Nepal payment verification."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import logging
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any
from zoneinfo import ZoneInfo

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.db.models import Subscription

logger = logging.getLogger(__name__)

NEPAL_TZ = ZoneInfo("Asia/Kathmandu")

PLANS: dict[str, dict[str, Any]] = {
    "free": {
        "id": "free",
        "name": "Free",
        "amount_npr": 0,
        "currency": "NPR",
        "interval": "month",
        "monthly_scan_limit": None,
        "features": [
            "Unlimited basic URL, QR code, and payment screenshot analyses",
            "Access to existing basic analysis results",
            "Access to public Community Reports",
            "Access to public Scam DNA intelligence",
        ],
    },
    "premium_monthly": {
        "id": "premium_monthly",
        "name": "Premium Monthly",
        "amount_npr": 199,
        "currency": "NPR",
        "interval": "month",
        "duration_days": 30,
        "monthly_scan_limit": None,
        "features": [
            "Unlimited Scam Analyzer scans",
            "Full available technical and evidence breakdown",
            "Detailed Scam DNA matching information",
            "Complete personal analysis history",
        ],
    },
    "premium_yearly": {
        "id": "premium_yearly",
        "name": "Premium Yearly",
        "amount_npr": 1199,
        "currency": "NPR",
        "interval": "year",
        "duration_days": 365,
        "monthly_scan_limit": None,
        "monthly_equivalent_npr": 100,
        "annual_savings_npr": 1189,
        "recommended": True,
        "features": [
            "Everything included in Premium Monthly",
            "Unlimited Scam Analyzer scans",
            "Full available technical and evidence breakdown",
            "Detailed Scam DNA matching information",
            "Complete personal analysis history",
        ],
    },
}


def get_active_subscription(db: Session, username: str, now: datetime | None = None) -> Subscription | None:
    """Return active non-expired subscription; auto-marks expired rows as 'expired'."""
    ref_now = now or datetime.now(timezone.utc)
    subs = db.scalars(
        select(Subscription)
        .where(Subscription.username == username, Subscription.status == "active")
        .order_by(Subscription.expires_at.desc().nullslast())
    ).all()

    active_sub: Subscription | None = None
    dirty = False
    for sub in subs:
        if sub.expires_at is not None and sub.expires_at <= ref_now:
            sub.status = "expired"
            dirty = True
            continue
        if active_sub is None:
            active_sub = sub
    if dirty:
        db.commit()
    return active_sub


def get_billing_status(db: Session, username: str, now: datetime | None = None) -> dict[str, Any]:
    """Compute authoritative backend subscription entitlement for a user."""
    active_sub = get_active_subscription(db, username, now=now)

    if active_sub is not None:
        return {
            "username": username,
            "plan": active_sub.plan_type,
            "plan_name": PLANS.get(active_sub.plan_type, {}).get("name", "Premium"),
            "is_premium": True,
            "subscription_status": active_sub.status,
            "expires_at": active_sub.expires_at.isoformat() if active_sub.expires_at else None,
            "monthly_scan_limit": None,
            "scans_remaining": None,
            "timezone": "Asia/Kathmandu",
        }

    return {
        "username": username,
        "plan": "free",
        "plan_name": "Free",
        "is_premium": False,
        "subscription_status": "inactive",
        "expires_at": None,
        "monthly_scan_limit": None,
        "scans_remaining": None,
        "timezone": "Asia/Kathmandu",
    }


def provider_availability(settings: Settings) -> dict[str, dict[str, Any]]:
    esewa_ok = bool(settings.esewa_merchant_code.strip() and settings.esewa_secret_key.get_secret_value().strip())
    khalti_ok = bool(settings.khalti_secret_key.get_secret_value().strip())
    return {
        "esewa": {
            "provider": "esewa",
            "label": "eSewa",
            "configured": esewa_ok,
            "note": (
                "eSewa ePay v2 is configured."
                if esewa_ok
                else "Not configured. Set ESEWA_MERCHANT_CODE and ESEWA_SECRET_KEY in backend/.env."
            ),
        },
        "khalti": {
            "provider": "khalti",
            "label": "Khalti",
            "configured": khalti_ok,
            "note": (
                "Khalti ePayment v2 is configured."
                if khalti_ok
                else "Not configured. Set KHALTI_SECRET_KEY in backend/.env."
            ),
        },
    }


def _esewa_signature(message: str, secret: str) -> str:
    digest = hmac.new(secret.encode("utf-8"), message.encode("utf-8"), hashlib.sha256).digest()
    return base64.b64encode(digest).decode("ascii")


def initiate_nepal_checkout(
    db: Session,
    *,
    settings: Settings,
    username: str,
    plan_type: str,
    provider: str,
    idempotency_key: str | None = None,
) -> dict[str, Any]:
    """Initiate a real Nepal payment checkout; refuses honestly if credentials are missing."""
    if plan_type not in {"premium_monthly", "premium_yearly"}:
        raise ValueError("Choose a valid paid plan (premium_monthly or premium_yearly).")
    if provider not in {"esewa", "khalti"}:
        raise ValueError("Unsupported payment provider. Choose 'esewa' or 'khalti'.")

    avail = provider_availability(settings)
    if not avail[provider]["configured"]:
        raise RuntimeError(
            f"{avail[provider]['label']} payment gateway is not configured on the server yet. "
            "No payment was initiated and your plan has not changed."
        )

    plan = PLANS[plan_type]
    amount = int(plan["amount_npr"])

    if idempotency_key:
        existing = db.scalar(
            select(Subscription).where(
                Subscription.username == username,
                Subscription.idempotency_key == idempotency_key,
            )
        )
        if existing is not None:
            return {
                "subscription_id": str(existing.id),
                "payment_reference": existing.payment_reference,
                "provider": existing.payment_provider,
                "status": existing.status,
                "amount_npr": existing.amount_npr,
                "currency": existing.currency,
            }

    payment_ref = f"CC-{uuid.uuid4().hex[:16].upper()}"
    sub = Subscription(
        username=username,
        plan_type=plan_type,
        status="pending",
        payment_provider=provider,
        payment_reference=payment_ref,
        amount_npr=amount,
        currency="NPR",
        idempotency_key=idempotency_key,
        provider_payload={},
    )
    db.add(sub)
    db.commit()
    db.refresh(sub)

    base_fe = settings.frontend_base_url.rstrip("/")
    success_url = f"{base_fe}/business?payment=verify&provider={provider}&ref={payment_ref}"
    failure_url = f"{base_fe}/business?payment=failed&provider={provider}&ref={payment_ref}"

    if provider == "esewa":
        product_code = settings.esewa_merchant_code.strip()
        secret = settings.esewa_secret_key.get_secret_value().strip()
        total_amount = str(amount)
        msg = f"total_amount={total_amount},transaction_uuid={payment_ref},product_code={product_code}"
        sig = _esewa_signature(msg, secret)
        return {
            "subscription_id": str(sub.id),
            "payment_reference": payment_ref,
            "provider": "esewa",
            "status": "pending",
            "amount_npr": amount,
            "currency": "NPR",
            "checkout_url": f"{settings.esewa_base_url.rstrip('/')}/api/epay/main/v2/form",
            "method": "POST_FORM",
            "form_fields": {
                "amount": total_amount,
                "tax_amount": "0",
                "total_amount": total_amount,
                "transaction_uuid": payment_ref,
                "product_code": product_code,
                "product_service_charge": "0",
                "product_delivery_charge": "0",
                "success_url": success_url,
                "failure_url": failure_url,
                "signed_field_names": "total_amount,transaction_uuid,product_code",
                "signature": sig,
            },
        }

    # Khalti ePayment v2 initiate
    khalti_secret = settings.khalti_secret_key.get_secret_value().strip()
    try:
        with httpx.Client(timeout=10.0) as client:
            resp = client.post(
                f"{settings.khalti_base_url.rstrip('/')}/api/v2/epayment/initiate/",
                headers={"Authorization": f"Key {khalti_secret}", "Content-Type": "application/json"},
                json={
                    "return_url": success_url,
                    "website_url": base_fe,
                    "amount": amount * 100,  # paisa
                    "purchase_order_id": payment_ref,
                    "purchase_order_name": f"CYBERCHINO NEPAL {plan['name']}",
                },
            )
        if resp.status_code != 200:
            sub.status = "failed"
            sub.provider_payload = {"initiate_http_status": resp.status_code}
            db.commit()
            raise RuntimeError(f"Khalti checkout initiation failed (HTTP {resp.status_code}).")
        data = resp.json()
        sub.provider_payload = {"pidx": data.get("pidx")}
        db.commit()
        return {
            "subscription_id": str(sub.id),
            "payment_reference": payment_ref,
            "provider": "khalti",
            "status": "pending",
            "amount_npr": amount,
            "currency": "NPR",
            "checkout_url": data.get("payment_url"),
            "method": "REDIRECT",
            "pidx": data.get("pidx"),
        }
    except httpx.HTTPError as exc:
        sub.status = "failed"
        sub.provider_payload = {"error": type(exc).__name__}
        db.commit()
        raise RuntimeError(f"Could not reach Khalti payment service: {type(exc).__name__}")


def verify_nepal_payment(
    db: Session,
    *,
    settings: Settings,
    username: str,
    provider: str,
    payment_reference: str,
    encoded_data: str | None = None,
    pidx: str | None = None,
) -> dict[str, Any]:
    """Server-side idempotent payment verification. Never trusts frontend success flags."""
    sub = db.scalar(
        select(Subscription)
        .where(
            Subscription.payment_reference == payment_reference,
            Subscription.username == username,
        )
        .with_for_update()
    )
    if sub is None:
        raise ValueError("Subscription payment record not found for your account.")

    # Idempotency: already verified & active
    if sub.status == "active":
        return {"verified": True, "already_processed": True, "subscription_status": sub.status, "billing": get_billing_status(db, username)}

    if sub.payment_provider != provider:
        raise ValueError("Payment provider mismatch.")

    avail = provider_availability(settings)
    if not avail[provider]["configured"]:
        raise RuntimeError(f"{avail[provider]['label']} is not configured for server-side verification.")

    now = datetime.now(timezone.utc)
    plan = PLANS.get(sub.plan_type, {})
    duration_days = int(plan.get("duration_days", 30))

    if provider == "esewa":
        if not encoded_data:
            raise ValueError("Missing eSewa signed verification payload.")
        try:
            decoded = json.loads(base64.b64decode(encoded_data).decode("utf-8"))
        except Exception:
            sub.status = "failed"
            db.commit()
            raise ValueError("Invalid eSewa payload encoding.")

        signed_fields = [f.strip() for f in str(decoded.get("signed_field_names", "")).split(",") if f.strip()]
        msg = ",".join(f"{f}={decoded.get(f, '')}" for f in signed_fields)
        expected_sig = _esewa_signature(msg, settings.esewa_secret_key.get_secret_value().strip())
        if not hmac.compare_digest(expected_sig, str(decoded.get("signature", ""))):
            sub.status = "failed"
            db.commit()
            raise ValueError("eSewa signature verification failed.")

        if str(decoded.get("transaction_uuid")) != sub.payment_reference:
            sub.status = "failed"
            db.commit()
            raise ValueError("eSewa transaction reference mismatch.")

        paid_amount = int(float(decoded.get("total_amount", 0)))
        if paid_amount != sub.amount_npr:
            sub.status = "failed"
            db.commit()
            raise ValueError("eSewa payment amount mismatch.")

        if str(decoded.get("status", "")).upper() != "COMPLETE":
            sub.status = "failed"
            db.commit()
            return {"verified": False, "subscription_status": "failed", "billing": get_billing_status(db, username)}

        sub.provider_payload = {"esewa_ref": decoded.get("transaction_code"), "status": "COMPLETE"}
    else:
        lookup_pidx = pidx or (sub.provider_payload or {}).get("pidx")
        if not lookup_pidx:
            raise ValueError("Missing Khalti pidx for verification.")
        khalti_secret = settings.khalti_secret_key.get_secret_value().strip()
        try:
            with httpx.Client(timeout=10.0) as client:
                resp = client.post(
                    f"{settings.khalti_base_url.rstrip('/')}/api/v2/epayment/lookup/",
                    headers={"Authorization": f"Key {khalti_secret}", "Content-Type": "application/json"},
                    json={"pidx": lookup_pidx},
                )
            if resp.status_code != 200:
                raise RuntimeError(f"Khalti lookup returned HTTP {resp.status_code}.")
            data = resp.json()
        except httpx.HTTPError as exc:
            raise RuntimeError(f"Could not reach Khalti verification API: {type(exc).__name__}")

        if data.get("status") != "Completed" or int(data.get("total_amount", 0)) != sub.amount_npr * 100:
            sub.status = "failed" if data.get("status") in {"Expired", "User canceled", "Refunded"} else "pending"
            sub.provider_payload = {"pidx": lookup_pidx, "status": data.get("status")}
            db.commit()
            return {"verified": False, "subscription_status": sub.status, "billing": get_billing_status(db, username)}

        sub.provider_payload = {"pidx": lookup_pidx, "transaction_id": data.get("transaction_id"), "status": "Completed"}

    sub.status = "active"
    sub.starts_at = now
    sub.expires_at = now + timedelta(days=duration_days)
    db.commit()
    return {
        "verified": True,
        "already_processed": False,
        "subscription_status": "active",
        "billing": get_billing_status(db, username),
    }
