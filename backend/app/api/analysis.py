"""Real Resources analysis endpoints (URL, QR, payment screenshot) integrated with Scam DNA."""

from __future__ import annotations

import logging
import re
import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.api.demo import SESSION_COOKIE, _read_session, require_demo_user
from app.core.config import Settings, get_settings
from app.db.models import AnalysisRecord, ScamDNA, ScamReport
from app.db.session import get_db
from app.services.image_security import validate_and_read_image
from app.services.ocr_service import analyze_payment_screenshot
from app.services.qr_service import decode_qr_image_bytes
from app.services.scam_dna_extractor import extract_scam_dna
from app.services.scam_dna_matcher import DnaRecord, assess_match_risk, build_dna_graph
from app.services.url_analyzer import analyze_url

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api", tags=["analysis"])

_ELIGIBLE_PUBLIC_STATUSES = ("published", "reviewed")


def _optional_user(request: Request, settings: Settings) -> str | None:
    return _read_session(request.cookies.get(SESSION_COOKIE), settings)


def _load_real_intelligence_pool(
    db: Session,
    *,
    owner_username: str | None = None,
    exclude_analysis_id: uuid.UUID | None = None,
) -> tuple[list[DnaRecord], int, int]:
    """Load ONLY eligible community reports with Scam DNA records.

    Personal analyzer results (AnalysisRecord) remain in the user's private history
    and never automatically enter the shared Scam DNA intelligence pool.
    """
    reviewed_rows = db.execute(
        select(ScamReport, ScamDNA)
        .join(ScamDNA, ScamDNA.report_id == ScamReport.id)
        .where(ScamReport.status.in_(_ELIGIBLE_PUBLIC_STATUSES))
        .order_by(ScamReport.created_at.desc())
    ).all()

    pool: list[DnaRecord] = []
    for report, dna in reviewed_rows:
        short_id = str(report.id).split("-")[0].upper()[:6]
        pool.append(
            DnaRecord(
                id=str(report.id),
                code=f"RPT-{short_id}",
                title=report.title,
                category=dna.category,
                platform=report.platform or "Other",
                district=report.district or "Unspecified",
                incident_date=report.created_at.strftime("%Y-%m-%d") if report.created_at else "",
                language=dna.language or "English",
                target_audience=dna.target_audience or "general_public",
                impersonation_type=dna.impersonation_type,
                manipulation_tactics=tuple(str(t) for t in (dna.manipulation_tactics or [])),
                extracted_indicators=dict(dna.extracted_indicators or {}),
                is_demo=False,
                summary="",
                source_kind="verified_incident" if report.status == "reviewed" else "community_unverified",
            )
        )

    return pool, len(reviewed_rows), 0


def _persist_and_match(
    db: Session,
    *,
    owner_username: str | None,
    analysis_type: str,
    input_summary: str,
    raw_evidence_text: str,
    result_payload: dict[str, Any],
    base_risk_level: str,
) -> dict[str, Any]:
    """Extract Scam DNA, match against real historical intelligence, and persist if signed in."""
    extracted = extract_scam_dna(
        title=f"{analysis_type.replace('_', ' ').title()} check",
        scam_type="",
        platform=analysis_type,
        description=raw_evidence_text or input_summary,
    )
    indicators = dict(extracted["extracted_indicators"])
    indicators["category"] = extracted["category"]
    indicators["language"] = extracted["language"]
    indicators["target_audience"] = extracted["target_audience"]
    indicators["impersonation_type"] = extracted["impersonation_type"]
    indicators["tactics"] = extracted["manipulation_tactics"]

    saved_id: str | None = None
    intel_error: str | None = None
    matches: list[dict[str, Any]] = []
    graph_data: dict[str, Any] = {"nodes": [], "edges": [], "summary": {"total_candidates_checked": 0, "connected_reports": 0, "identifier_nodes": 0, "exact_edges": 0, "similarity_edges": 0}}
    dna_risk = {
        "level": "none",
        "label": "No Match Found",
        "headline": "No matching incident found in our current scam intelligence database.",
        "explanation": "This does not guarantee safety. Our database may not contain every reported scam.",
        "matched_incident_count": 0,
        "exact_match_incident_count": 0,
        "similarity_only_incident_count": 0,
        "uses_synthetic_samples": False,
    }
    pool_counts = {"reviewed_reports_checked": 0, "own_analyses_checked": 0}

    try:
        pool, reviewed_cnt, own_cnt = _load_real_intelligence_pool(db, owner_username=owner_username)
        pool_counts = {"reviewed_reports_checked": reviewed_cnt, "own_analyses_checked": own_cnt}

        target_id = f"current:{analysis_type}"
        target = DnaRecord(
            id=target_id,
            code="CHECK",
            title=input_summary[:70],
            category=extracted["category"],
            platform=analysis_type.replace("_", " ").title(),
            district="Submitted analysis",
            incident_date="",
            language=extracted["language"],
            target_audience=extracted["target_audience"],
            impersonation_type=extracted["impersonation_type"],
            manipulation_tactics=tuple(extracted["manipulation_tactics"]),
            extracted_indicators=indicators,
            is_demo=False,
            summary="",
        )
        graph_data = build_dna_graph(target, pool, dataset="genuine", include_cross_links=False)
        dna_risk = assess_match_risk(graph_data["comparisons"])
        matches = [c for c in graph_data["comparisons"] if c["connected"]]

        # Combine base analyzer risk and Scam DNA match risk conservatively (never fake scores)
        # Clean HTTPS / 0 redirects never cancel strong malicious historical evidence.
        rank = {"unknown": 0, "none": 0, "low": 1, "medium": 2, "high": 3, "critical": 4}
        effective_risk = base_risk_level if rank.get(base_risk_level, 0) >= rank.get(dna_risk["level"], 0) else dna_risk["level"]
        if effective_risk == "none":
            effective_risk = "unknown"

        if owner_username:
            record = AnalysisRecord(
                owner_username=owner_username,
                source_type="resource_analysis",
                analysis_type=analysis_type,
                input_summary=input_summary[:500],
                result={
                    **result_payload,
                    "scam_dna_risk": dna_risk,
                    "matched_count": len(matches),
                },
                extracted_indicators=indicators,
                risk_level=effective_risk,
                status="completed",
            )
            db.add(record)
            db.commit()
            db.refresh(record)
            saved_id = str(record.id)
    except SQLAlchemyError:
        db.rollback()
        logger.exception("Scam DNA matching / persistence failed for type=%s", analysis_type)
        intel_error = "Historical Scam DNA database is temporarily unavailable. Matching could not be completed — do not treat this as safe."
        effective_risk = base_risk_level

    risk_breakdown = {
        "final_risk_level": effective_risk,
        "base_risk_level": base_risk_level,
        "scam_dna_risk_level": dna_risk.get("level", "none"),
        "scam_dna_match_basis": dna_risk.get("match_basis", "no_match"),
        "formula_explanation": (
            f"Final risk ({effective_risk}) = max(technical inspection: {base_risk_level}, "
            f"Scam DNA: {dna_risk.get('level', 'none')} via {dna_risk.get('match_basis', 'no_match')}). "
            "Clean HTTPS/redirects never cancel strong malicious historical evidence."
        ),
    }

    return {
        "analysis_id": saved_id,
        "saved_to_history": saved_id is not None,
        "analysis_type": analysis_type,
        "risk_level": effective_risk,
        "risk_breakdown": risk_breakdown,
        "extracted_indicators": {
            "phones": indicators["phones"],
            "domains": indicators["domains"],
            "emails": indicators["emails"],
            "payment_ids": indicators["payment_ids"],
            "payment_methods": indicators["payment_methods"],
            "tactics": indicators["tactics"],
        },
        "scam_dna": {
            "status": "unavailable" if intel_error else "completed",
            "error": intel_error,
            "risk": dna_risk,
            "pool_counts": pool_counts,
            "matches": matches,
            "graph": graph_data,
        },
    }


class UrlAnalyzeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    url: str = Field(min_length=4, max_length=2048)


@router.post("/analyze/url")
def analyze_url_endpoint(
    body: UrlAnalyzeRequest,
    request: Request,
    settings: Annotated[Settings, Depends(get_settings)],
    db: Annotated[Session, Depends(get_db)],
) -> dict[str, Any]:
    """Perform SSRF-safe real URL inspection + Scam DNA matching + history persistence."""
    owner = _optional_user(request, settings)

    try:
        url_result = analyze_url(body.url)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))

    evidence_text = f"{url_result['normalized_url']} {url_result['final_url']} {url_result.get('page_title') or ''}"
    dna_bundle = _persist_and_match(
        db,
        owner_username=owner,
        analysis_type="url",
        input_summary=url_result["hostname"],
        raw_evidence_text=evidence_text,
        result_payload=url_result,
        base_risk_level=url_result["risk_level"],
    )
    va = dict(url_result.get("visual_analytics") or {})
    dna_risk_lvl = (dna_bundle["scam_dna"].get("risk") or {}).get("level", "none")
    dna_status = dna_bundle["scam_dna"].get("status", "completed")
    dna_score: int | None = None if dna_status == "unavailable" else {"none": 0, "low": 25, "medium": 50, "high": 80, "critical": 100}.get(dna_risk_lvl, 0)
    radar = list(va.get("radar_axes") or [])
    radar.append({"axis": "Scam DNA", "value": dna_score or 0})
    bars = list(va.get("signal_bars") or [])
    bars.append({
        "label": "Scam DNA Match",
        "value": dna_score,
        "status": "unavailable" if dna_status == "unavailable" else ("signal_detected" if (dna_score or 0) > 0 else "no_evidence_found"),
        "detail": f"{len(dna_bundle['scam_dna']['matches'])} historical match(es) ({(dna_bundle['scam_dna'].get('risk') or {}).get('match_basis', 'no_match')})",
    })
    va["radar_axes"] = radar
    va["signal_bars"] = bars
    if dna_score and dna_score > 0:
        va["risk_index"] = min(100, max(va.get("risk_index") or 0, dna_score))
        va["risk_index_label"] = "Evidence Signal Index (not fraud probability)"

    return {**dna_bundle, "url_analysis": url_result, "visual_analytics": va}


def _classify_qr_payload(payload: str) -> str:
    lower = payload.strip().lower()
    if lower.startswith(("http://", "https://", "www.")):
        return "url"
    if any(k in lower for k in ("esewa", "khalti", "imepay", "fonepay", "upi://", "wallet", "account", "merchant")):
        return "payment"
    if re.fullmatch(r"[\+\d\s\-()]{7,20}", payload.strip()):
        return "phone"
    if "@" in payload and " " not in payload.strip():
        return "email"
    return "text"


@router.post("/analyze/qr")
async def analyze_qr_endpoint(
    request: Request,
    settings: Annotated[Settings, Depends(get_settings)],
    db: Annotated[Session, Depends(get_db)],
    file: Annotated[UploadFile | None, File()] = None,
    decoded_payload: Annotated[str, Form()] = "",
) -> dict[str, Any]:
    """Decode QR image on server (Pillow+zxing-cpp) or accept camera payload, then run URL & Scam DNA pipelines."""
    image_meta: dict[str, Any] | None = None
    payload = decoded_payload.replace("\x00", "").strip()
    owner = _optional_user(request, settings)

    if file is not None and file.filename:
        try:
            data, ext, content_type = await validate_and_read_image(file)
            image_meta = {"ext": ext, "content_type": content_type, "size_bytes": len(data)}
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))

        if not payload:
            decoded = decode_qr_image_bytes(data)
            if not decoded["decoded"]:
                if owner:
                    try:
                        db.add(AnalysisRecord(
                            owner_username=owner,
                            source_type="resource_analysis",
                            analysis_type="qr",
                            input_summary="Unreadable QR image",
                            result={"error": decoded["error"]},
                            extracted_indicators={},
                            risk_level="unknown",
                            status="failed",
                        ))
                        db.commit()
                    except SQLAlchemyError:
                        db.rollback()
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=decoded["error"])
            payload = decoded["payload"]

    if not payload:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Upload a QR image or scan a QR code with your camera.",
        )

    payload_type = _classify_qr_payload(payload)
    url_result: dict[str, Any] | None = None
    base_risk = "unknown"

    if payload_type == "url":
        candidate_url = payload if payload.lower().startswith(("http://", "https://")) else f"https://{payload}"
        try:
            url_result = analyze_url(candidate_url)
            base_risk = url_result["risk_level"]
        except ValueError:
            url_result = None

    dna_bundle = _persist_and_match(
        db,
        owner_username=owner,
        analysis_type="qr",
        input_summary=payload[:180],
        raw_evidence_text=payload,
        result_payload={"payload_type": payload_type, "payload": payload, "image": image_meta, "url_analysis": url_result},
        base_risk_level=base_risk,
    )

    dna_risk_lvl = (dna_bundle["scam_dna"].get("risk") or {}).get("level", "none")
    dna_score = {"none": 0, "low": 25, "medium": 50, "high": 80, "critical": 100}.get(dna_risk_lvl, 0)
    url_va = url_result.get("visual_analytics") if url_result else None
    ind = dna_bundle["extracted_indicators"]
    ind_cats = [
        {"label": "URLs / Domains", "count": len(ind["domains"])},
        {"label": "Phone Numbers", "count": len(ind["phones"])},
        {"label": "Payment IDs", "count": len(ind["payment_ids"])},
        {"label": "Emails", "count": len(ind["emails"])},
        {"label": "Tactics", "count": len(ind["tactics"])},
    ]
    qr_bars = list(url_va["signal_bars"]) if url_va else [
        {"label": "Payload Type Risk", "value": 30 if payload_type in {"url", "payment"} else 10, "detail": f"Decoded as {payload_type}"},
        {"label": "Payment Identifiers", "value": min(100, len(ind["payment_ids"]) * 45), "detail": f"{len(ind['payment_ids'])} payment ID(s) found"},
    ]
    qr_bars.append({"label": "Scam DNA Match", "value": dna_score, "detail": f"{len(dna_bundle['scam_dna']['matches'])} historical match(es)"})
    qr_index = url_va["risk_index"] if (url_va and url_va.get("risk_index") is not None) else (dna_score if dna_score > 0 else None)

    qr_response = {
        **dna_bundle,
        "qr_analysis": {
            "payload": payload,
            "payload_type": payload_type,
            "image": image_meta,
            "url_analysis": url_result,
            "note": "Never execute a QR link or confirm a payment blindly. Verify the destination before proceeding.",
        },
        "visual_analytics": {
            "risk_index": qr_index,
            "risk_index_label": "Evidence Signal Index (not fraud probability)" if qr_index is not None else "Insufficient data",
            "signal_bars": qr_bars,
            "indicator_categories": ind_cats,
        },
    }
    return qr_response


@router.post("/analyze/payment-screenshot")
async def analyze_payment_screenshot_endpoint(
    request: Request,
    settings: Annotated[Settings, Depends(get_settings)],
    db: Annotated[Session, Depends(get_db)],
    file: Annotated[UploadFile, File()],
) -> dict[str, Any]:
    """Validate uploaded screenshot bytes, run real OCR, check duplicate txn refs, and match Scam DNA."""
    owner = _optional_user(request, settings)

    try:
        data, ext, content_type = await validate_and_read_image(file)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))

    ocr_result = analyze_payment_screenshot(data, ext, content_type)
    extracted_text = ocr_result.get("extracted_text") or ""
    fields = ocr_result.get("fields")

    if ocr_result["ocr_status"] in ("unavailable", "error"):
        if owner:
            try:
                db.add(AnalysisRecord(
                    owner_username=owner,
                    source_type="resource_analysis",
                    analysis_type="payment_screenshot",
                    input_summary="Payment screenshot (OCR failed/unavailable)",
                    result={"ocr_status": ocr_result["ocr_status"], "error": ocr_result["error"]},
                    extracted_indicators={},
                    risk_level="unknown",
                    status="failed",
                ))
                db.commit()
            except SQLAlchemyError:
                db.rollback()
        return {
            "analysis_id": None,
            "saved_to_history": False,
            "analysis_type": "payment_screenshot",
            "risk_level": "unknown",
            "extracted_indicators": {"phones": [], "domains": [], "emails": [], "payment_ids": [], "payment_methods": [], "tactics": []},
            "ocr_analysis": ocr_result,
            "scam_dna": {
                "status": "incomplete",
                "error": ocr_result["error"],
                "risk": None,
                "pool_counts": {"reviewed_reports_checked": 0, "own_analyses_checked": 0},
                "matches": [],
                "graph": {"nodes": [], "edges": [], "summary": {"total_candidates_checked": 0, "connected_reports": 0, "identifier_nodes": 0, "exact_edges": 0, "similarity_edges": 0}},
            },
            "visual_analytics": {
                "ocr_confidence": None,
                "field_completeness_pct": 0,
                "risk_index": None,
                "risk_index_label": "Insufficient data",
                "signal_bars": [],
            },
        }

    duplicate_txn_refs: list[str] = []
    if fields and fields.get("transaction_ids"):
        try:
            pub_texts = db.scalars(
                select(ScamReport.description).where(ScamReport.status.in_(_ELIGIBLE_PUBLIC_STATUSES)).limit(100)
            ).all()
            joined_pub = "\n".join(pub_texts).lower()
            for tid in fields["transaction_ids"]:
                if tid.lower() in joined_pub:
                    duplicate_txn_refs.append(tid)
        except SQLAlchemyError:
            pass

    if fields and duplicate_txn_refs:
        fields["inconsistencies"].append(
            f"Transaction reference(s) {', '.join(duplicate_txn_refs)} also appear in published scam reports."
        )

    inconsistencies_count = len(fields.get("inconsistencies", [])) if fields else 0
    base_risk = "high" if duplicate_txn_refs else ("medium" if inconsistencies_count >= 2 else "low" if inconsistencies_count == 1 else "unknown")

    summary = f"Payment screenshot ({fields['provider'] if fields and fields.get('provider') else 'unknown provider'})"
    dna_bundle = _persist_and_match(
        db,
        owner_username=owner,
        analysis_type="payment_screenshot",
        input_summary=summary,
        raw_evidence_text=extracted_text,
        result_payload={"ocr_analysis": ocr_result, "duplicate_txn_refs": duplicate_txn_refs},
        base_risk_level=base_risk,
    )

    dna_risk_lvl = (dna_bundle["scam_dna"].get("risk") or {}).get("level", "none")
    dna_score = {"none": 0, "low": 25, "medium": 50, "high": 80, "critical": 100}.get(dna_risk_lvl, 0)
    inconsistency_score = min(100, inconsistencies_count * 25)
    dup_score = 100 if duplicate_txn_refs else 0
    completeness = fields["field_completeness_pct"] if fields else 0
    ocr_conf = ocr_result.get("ocr_confidence")

    signal_bars = [
        {"label": "Field Inconsistencies", "value": inconsistency_score, "detail": f"{inconsistencies_count} missing or conflicting field(s)"},
        {"label": "Duplicate Reference Check", "value": dup_score, "detail": f"{len(duplicate_txn_refs)} repeated reference(s)" if duplicate_txn_refs else "No duplicate transaction ID found"},
        {"label": "Scam DNA Match", "value": dna_score, "detail": f"{len(dna_bundle['scam_dna']['matches'])} historical match(es)"},
    ]
    risk_index = min(100, max(inconsistency_score, dup_score, dna_score)) if (ocr_conf is not None and (inconsistencies_count > 0 or dna_score > 0 or completeness > 0)) else None

    pay_response = {
        **dna_bundle,
        "ocr_analysis": ocr_result,
        "duplicate_txn_refs": duplicate_txn_refs,
        "visual_analytics": {
            "ocr_confidence": ocr_conf,
            "field_completeness_pct": completeness,
            "risk_index": risk_index,
            "risk_index_label": "Evidence Signal Index (not fraud probability)" if risk_index is not None else "Insufficient data",
            "signal_bars": signal_bars,
        },
    }
    return pay_response


@router.get("/analyses/my")
def my_analyses(
    username: Annotated[str, Depends(require_demo_user)],
    db: Annotated[Session, Depends(get_db)],
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> dict[str, Any]:
    """Return ONLY the authenticated user's own saved Resource analyses."""
    try:
        total = db.scalar(
            select(func.count()).select_from(AnalysisRecord).where(AnalysisRecord.owner_username == username)
        ) or 0
        rows = db.scalars(
            select(AnalysisRecord)
            .where(AnalysisRecord.owner_username == username)
            .order_by(AnalysisRecord.created_at.desc())
            .offset(offset)
            .limit(limit)
        ).all()
    except SQLAlchemyError:
        logger.exception("Failed to list analyses for user=%s", username)
        raise HTTPException(status_code=503, detail="Analysis history is temporarily unavailable.")

    return {
        "analyses": [
            {
                "id": str(r.id),
                "analysis_type": r.analysis_type,
                "input_summary": r.input_summary,
                "risk_level": r.risk_level,
                "status": r.status,
                "source_type": r.source_type,
                "extracted_indicators": dict(r.extracted_indicators or {}),
                "created_at": r.created_at.isoformat() if r.created_at else "",
            }
            for r in rows
        ],
        "total": total,
        "limit": limit,
        "offset": offset,
        "has_more": offset + len(rows) < total,
    }


@router.get("/analyses/{analysis_id}")
def get_my_analysis_detail(
    analysis_id: str,
    username: Annotated[str, Depends(require_demo_user)],
    db: Annotated[Session, Depends(get_db)],
) -> dict[str, Any]:
    try:
        aid = uuid.UUID(analysis_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid analysis ID.")

    row = db.scalar(
        select(AnalysisRecord).where(
            AnalysisRecord.id == aid,
            AnalysisRecord.owner_username == username,
        )
    )
    if row is None:
        raise HTTPException(status_code=404, detail="Analysis record not found.")

    return {
        "id": str(row.id),
        "analysis_type": row.analysis_type,
        "input_summary": row.input_summary,
        "risk_level": row.risk_level,
        "status": row.status,
        "source_type": row.source_type,
        "extracted_indicators": dict(row.extracted_indicators or {}),
        "result": row.result,
        "created_at": row.created_at.isoformat() if row.created_at else "",
    }
