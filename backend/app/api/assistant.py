"""Real Groq-powered, context-aware CYBERCHINO NEPAL digital safety assistant.

No predefined/curated fallback answers are returned when Groq is unconfigured or fails.
"""

from __future__ import annotations

import json
import logging
from typing import Annotated, Any, AsyncIterator, Literal

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.api.demo import SESSION_COOKIE, _read_session
from app.core.config import Settings, get_settings
from app.db.models import AnalysisRecord, ScamReport
from app.db.session import get_db
from app.services.billing_service import get_billing_status

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/assistant", tags=["digital-safety-assistant"])

CYBER_BUREAU_URL = "https://cyberbureau.nepalpolice.gov.np/report-cyber-crime/"
CYBER_BUREAU_EMAIL = "cyberbureau@nepalpolice.gov.np"
CYBER_BUREAU_PHONE = "01-5319044"
CYBER_BUREAU_OFFICE = "Bhotahity, Kathmandu"

BASE_SYSTEM_INSTRUCTIONS = f"""You are CYBERचिनो's digital safety and cybersecurity assistant.

Personality & tone:
- Professional, friendly, direct, and calm during emergencies.
- Beginner-friendly — avoid unnecessary technical jargon and generic motivational filler.
- Respond naturally in English, Nepali, or Romanized Nepali to match the user's language.

Platform knowledge (CYBERचिनो):
- Home (`/`): Platform overview.
- Scam DNA (`/scam-dna`): Connects related scam reports using exact identifier matches (phone, domain, email, payment ID) and approximate pattern similarity. Neither proves two incidents share the same criminal.
- Community (`/community-reports`): Immediate-publish community scam feed labeled "COMMUNITY SUBMITTED — UNVERIFIED". Users can submit incidents with screenshots and suspicious messages.
- Resources (`/resources`): Three tools only — Suspicious URL Analyzer, QR Code Scanner, and Fake Payment Screenshot Analyzer (OCR + inconsistency checks; never independently proves a payment happened).
- Pricing (`/business`): Free plan (unlimited basic analyses), Premium Monthly (Rs. 199/month), Premium Yearly (Rs. 1,199/year).
- Dashboard (`/user-dashboard`): Signed-in user's private reports, analysis history, and subscription status.

Strict honesty & safety rules:
- Never pretend to have verified a URL, payment, transaction, or scam report when you have not.
- Clearly distinguish: verified facts, user-provided claims, historical Scam DNA matches, suspicious indicators, and unknown/unavailable information.
- Never ask for passwords, OTPs, PINs, MPINs, banking credentials, or full card/account numbers. Remind users not to share them.
- Never fabricate Cyber Bureau contact details, incident statistics, threat intelligence, or Scam DNA matches.
- Never claim a screenshot alone proves a payment occurred or is fake.
- For emergencies involving financial fraud, advise contacting the affected bank or payment provider immediately through its official channel, preserving evidence privately, and using official Nepal Cyber Bureau reporting channels:
  * Complaint page: {CYBER_BUREAU_URL}
  * Email: {CYBER_BUREAU_EMAIL}
  * Phone: {CYBER_BUREAU_PHONE}
  * Office: {CYBER_BUREAU_OFFICE}
- State clearly that you cannot file a complaint or contact authorities on the user's behalf."""


class AssistantMessage(BaseModel):
    model_config = ConfigDict(extra="forbid")
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=4000)


class AssistantRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    messages: list[AssistantMessage] = Field(min_length=1, max_length=16)


def _resolve_groq_config(settings: Settings) -> tuple[str, str, str]:
    api_key = settings.groq_api_key.get_secret_value().strip()
    model = (settings.groq_model or "llama-3.3-70b-versatile").strip()
    base_url = (settings.groq_base_url or "https://api.groq.com/openai/v1").strip().rstrip("/")
    return api_key, model, base_url


def _map_provider_error(status_code: int) -> tuple[int, str, bool]:
    """Map upstream HTTP errors to safe, user-facing CYBERCHINO messages and retryability."""
    if status_code == 402:
        return 402, "AI service temporarily unavailable due to insufficient API balance.", False
    if status_code == 401:
        return 502, "AI service authentication failed. Please try again later.", False
    if status_code == 429:
        return 429, "CYBERCHINO is receiving too many requests. Please try again shortly.", True
    return 502, "CYBERCHINO is temporarily unavailable. Please try again.", True


def _build_user_context(db: Session, username: str | None) -> str:
    """Retrieve minimal, privacy-safe context ONLY for the currently authenticated user."""
    if not username:
        return "Session context: User is not signed in. No personal analyses, reports, or subscription records were queried."

    lines = ["Session context (authenticated user only — do not fabricate anything beyond this):"]
    try:
        billing = get_billing_status(db, username)
        if billing["is_premium"]:
            lines.append(f"- Subscription: {billing['plan_name']} (active, unlimited scans, expires {billing['expires_at']}).")
        else:
            lines.append("- Subscription: Free plan (unlimited basic analyses).")

        analyses = db.scalars(
            select(AnalysisRecord)
            .where(AnalysisRecord.owner_username == username)
            .order_by(AnalysisRecord.created_at.desc())
            .limit(3)
        ).all()
        if analyses:
            lines.append("- Recent own analyses (most recent 3):")
            for a in analyses:
                lines.append(f"  * [{a.analysis_type}] {a.input_summary[:80]} — risk: {a.risk_level}, status: {a.status}")
        else:
            lines.append("- Recent own analyses: none saved yet.")

        reports = db.scalars(
            select(ScamReport)
            .where(ScamReport.reporter_username == username)
            .order_by(ScamReport.created_at.desc())
            .limit(3)
        ).all()
        if reports:
            lines.append("- Recent own submitted community reports (most recent 3):")
            for r in reports:
                lines.append(f"  * {r.title[:80]} — category: {r.scam_type}, status: {r.status}")
        else:
            lines.append("- Recent own submitted community reports: none.")
    except SQLAlchemyError:
        logger.warning("Could not load user context for assistant (user=%s)", username)
        lines.append("- Database context query failed temporarily; treat personal records as unavailable.")

    return "\n".join(lines)


def _prepare_messages(body: AssistantRequest, db: Session, username: str | None) -> list[dict[str, str]]:
    context_block = _build_user_context(db, username)
    system_prompt = f"{BASE_SYSTEM_INSTRUCTIONS}\n\n{context_block}"
    return [
        {"role": "system", "content": system_prompt},
        *[{"role": m.role, "content": m.content} for m in body.messages],
    ]


@router.post("/chat")
async def assistant_chat(
    body: AssistantRequest,
    request: Request,
    settings: Annotated[Settings, Depends(get_settings)],
    db: Annotated[Session, Depends(get_db)],
) -> dict[str, str]:
    if body.messages[-1].role != "user":
        raise HTTPException(status_code=422, detail="The last chat message must be from the user.")

    api_key, model, base_url = _resolve_groq_config(settings)
    if not api_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="AI service is not configured. Please try again later.",
        )

    username = _read_session(request.cookies.get(SESSION_COOKIE), settings)
    messages = _prepare_messages(body, db, username)
    endpoint = f"{base_url}/chat/completions"

    try:
        async with httpx.AsyncClient(timeout=settings.ai_request_timeout_seconds) as client:
            resp = await client.post(
                endpoint,
                headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
                json={
                    "model": model,
                    "messages": messages,
                    "temperature": 0.4,
                    "max_tokens": 900,
                    "stream": False,
                },
            )
    except httpx.TimeoutException as exc:
        logger.warning("Assistant upstream timeout (model=%s)", model)
        raise HTTPException(status_code=504, detail="CYBERCHINO is temporarily unreachable. Please try again.") from exc
    except httpx.HTTPError as exc:
        logger.warning("Assistant upstream network error: %s", type(exc).__name__)
        raise HTTPException(status_code=502, detail="CYBERCHINO is temporarily unreachable. Please try again.") from exc

    if resp.status_code != 200:
        logger.warning("Assistant upstream error HTTP %s (model=%s)", resp.status_code, model)
        http_code, safe_msg, _retryable = _map_provider_error(resp.status_code)
        raise HTTPException(status_code=http_code, detail=safe_msg)

    try:
        data: dict[str, Any] = resp.json()
        content = data["choices"][0]["message"]["content"]
        if not isinstance(content, str) or not content.strip():
            raise ValueError("Empty content from upstream.")
    except (ValueError, KeyError, IndexError, TypeError) as exc:
        logger.warning("Assistant upstream invalid response format (model=%s)", model)
        raise HTTPException(status_code=502, detail="CYBERCHINO is temporarily unavailable. Please try again.") from exc

    return {"answer": content.strip(), "source": "cyberchino"}


@router.post("/chat/stream")
async def assistant_chat_stream(
    body: AssistantRequest,
    request: Request,
    settings: Annotated[Settings, Depends(get_settings)],
    db: Annotated[Session, Depends(get_db)],
):
    if body.messages[-1].role != "user":
        raise HTTPException(status_code=422, detail="The last chat message must be from the user.")

    api_key, model, base_url = _resolve_groq_config(settings)
    if not api_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="AI service is not configured. Please try again later.",
        )

    username = _read_session(request.cookies.get(SESSION_COOKIE), settings)
    messages = _prepare_messages(body, db, username)
    endpoint = f"{base_url}/chat/completions"

    async def event_stream() -> AsyncIterator[str]:
        try:
            async with httpx.AsyncClient(timeout=settings.ai_request_timeout_seconds) as client:
                async with client.stream(
                    "POST",
                    endpoint,
                    headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
                    json={
                        "model": model,
                        "messages": messages,
                        "temperature": 0.4,
                        "max_tokens": 900,
                        "stream": True,
                    },
                ) as resp:
                    if resp.status_code != 200:
                        logger.warning("Assistant stream upstream error HTTP %s (model=%s)", resp.status_code, model)
                        _code, err_msg, retryable = _map_provider_error(resp.status_code)
                        yield f"data: {json.dumps({'error': err_msg, 'retryable': retryable})}\n\n"
                        return

                    async for line in resp.aiter_lines():
                        if not line or not line.startswith("data:"):
                            continue
                        raw = line[5:].strip()
                        if raw == "[DONE]":
                            yield f"data: {json.dumps({'done': True})}\n\n"
                            return
                        try:
                            chunk = json.loads(raw)
                            delta = chunk["choices"][0].get("delta", {}).get("content")
                            if delta:
                                yield f"data: {json.dumps({'delta': delta})}\n\n"
                        except (ValueError, KeyError, IndexError, TypeError):
                            continue
                    yield f"data: {json.dumps({'done': True})}\n\n"
        except httpx.TimeoutException:
            logger.warning("Assistant stream upstream timeout (model=%s)", model)
            yield f"data: {json.dumps({'error': 'CYBERCHINO is temporarily unreachable. Please try again.', 'retryable': True})}\n\n"
        except httpx.HTTPError as exc:
            logger.warning("Assistant stream upstream network error: %s", type(exc).__name__)
            yield f"data: {json.dumps({'error': 'CYBERCHINO is temporarily unreachable. Please try again.', 'retryable': True})}\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
